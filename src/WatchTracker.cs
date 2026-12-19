using System.Globalization;
using System.Text.Json;
using MediaBrowser.Controller.Entities;
using MediaBrowser.Controller.Library;
using MediaBrowser.Controller.Session;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.WeeklyLeaderboard;

/// <summary>
/// Listens to playback reports from every client and adds up real watching time per user per week.
/// Totals are saved to the plugin's data folder every 30 seconds and on shutdown.
/// </summary>
public sealed class WatchTracker : IHostedService, IDisposable
{
    private const double CapSeconds = 60;
    private const double LiveWindowSeconds = 90;
    private const int WeeksKept = 12;

    private readonly ISessionManager _sessions;
    private readonly ILogger<WatchTracker> _log;
    private readonly object _lock = new();
    private readonly Dictionary<string, Track> _tracks = new();
    private readonly Dictionary<Guid, DateTime> _creditedUntil = new();
    private Store _store = new();
    private string _path = string.Empty;
    private bool _dirty;
    private Timer? _timer;

    public WatchTracker(ISessionManager sessions, ILogger<WatchTracker> log)
    {
        _sessions = sessions;
        _log = log;
    }

    public Task StartAsync(CancellationToken cancellationToken)
    {
        string folder = Plugin.Instance!.DataFolderPath;
        Directory.CreateDirectory(folder);
        _path = Path.Combine(folder, "leaderboard.json");
        Load();

        _sessions.PlaybackStart += OnProgress;
        _sessions.PlaybackProgress += OnProgress;
        _sessions.PlaybackStopped += OnStopped;
        _timer = new Timer(_ => Housekeep(), null, TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(30));
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        _sessions.PlaybackStart -= OnProgress;
        _sessions.PlaybackProgress -= OnProgress;
        _sessions.PlaybackStopped -= OnStopped;
        _timer?.Dispose();
        _timer = null;
        Save();
        return Task.CompletedTask;
    }

    public void Dispose() => _timer?.Dispose();

    public Snapshot GetSnapshot()
    {
        DateTime now = DateTime.UtcNow;
        DateTime weekStart = CurrentWeekStart(now);
        lock (_lock)
        {
            HashSet<Guid> live = _tracks.Values
                .Where(t => !t.Paused && (now - t.At).TotalSeconds < LiveWindowSeconds)
                .Select(t => t.UserId)
                .ToHashSet();

            return new Snapshot(
                Copy(Key(weekStart)),
                Copy(Key(weekStart.AddDays(-7))),
                live,
                weekStart);
        }
    }

    private void OnProgress(object? sender, PlaybackProgressEventArgs e) => Report(e, false);

    private void OnStopped(object? sender, PlaybackStopEventArgs e) => Report(e, true);

    private void Report(PlaybackProgressEventArgs e, bool stopped)
    {
        // Videos only: movies, episodes, music videos. Music and audiobooks are left out.
        if (e.Item is not Video || e.Users is null || e.Users.Count == 0)
        {
            return;
        }

        try
        {
            DateTime now = DateTime.UtcNow;
            lock (_lock)
            {
                foreach (var user in e.Users)
                {
                    string key = (e.Session?.Id ?? e.DeviceId) + "|" + e.Item.Id.ToString("N") + "|" + user.Id.ToString("N");
                    _tracks.TryGetValue(key, out Track? last);
                    long position;

                    if (last != null)
                    {
                        double wall = (now - last.At).TotalSeconds;
                        // A report without a position (some stop events) is trusted to the clock.
                        position = e.PlaybackPositionTicks ?? last.Position + (long)(wall * TimeSpan.TicksPerSecond);
                        double moved = (position - last.Position) / (double)TimeSpan.TicksPerSecond;
                        Add(user.Id, now, WatchMath.Credit(wall, moved, last.Paused, CapSeconds));
                    }
                    else
                    {
                        position = e.PlaybackPositionTicks ?? 0;
                    }

                    if (stopped)
                    {
                        _tracks.Remove(key);
                    }
                    else
                    {
                        _tracks[key] = new Track(user.Id, now, position, e.IsPaused);
                    }
                }
            }
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Weekly Leaderboard could not record a playback report.");
        }
    }

    // Caller holds _lock.
    private void Add(Guid userId, DateTime now, double credit)
    {
        _creditedUntil.TryGetValue(userId, out DateTime until);
        credit = WatchMath.Unoverlapped(now, credit, until);
        if (credit <= 0)
        {
            return;
        }

        _creditedUntil[userId] = now;

        PluginConfiguration config = Plugin.Instance!.Configuration;
        DateTime local = now.ToLocalTime();
        string day = local.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (_store.Day != day)
        {
            _store.Day = day;
            _store.DayTotals.Clear();
        }

        _store.DayTotals.TryGetValue(userId, out double today);
        if (config.DailyCapHours > 0)
        {
            credit = Math.Min(credit, Math.Max(0, (config.DailyCapHours * 3600) - today));
            if (credit <= 0)
            {
                return;
            }
        }

        _store.DayTotals[userId] = today + credit;

        // Split the credit at the weekly reset when a stream runs across it.
        DateTime weekStart = WatchMath.WeekStart(local, (DayOfWeek)config.WeekStartDay);
        double thisWeek = Math.Min(credit, (local - weekStart).TotalSeconds);
        Bump(Key(weekStart), userId, thisWeek);
        if (credit > thisWeek)
        {
            Bump(Key(weekStart.AddDays(-7)), userId, credit - thisWeek);
        }

        _dirty = true;
    }

    private void Bump(string week, Guid userId, double seconds)
    {
        if (!_store.Weeks.TryGetValue(week, out var totals))
        {
            totals = new Dictionary<Guid, double>();
            _store.Weeks[week] = totals;
            foreach (string old in _store.Weeks.Keys.OrderByDescending(k => k, StringComparer.Ordinal).Skip(WeeksKept).ToList())
            {
                _store.Weeks.Remove(old);
            }
        }

        totals.TryGetValue(userId, out double current);
        totals[userId] = current + seconds;
    }

    private void Housekeep()
    {
        DateTime now = DateTime.UtcNow;
        lock (_lock)
        {
            // Streams that went quiet without a stop event (app killed, network gone).
            foreach (string key in _tracks.Where(kv => (now - kv.Value.At).TotalMinutes > 5).Select(kv => kv.Key).ToList())
            {
                _tracks.Remove(key);
            }
        }

        Save();
    }

    private void Load()
    {
        try
        {
            if (File.Exists(_path))
            {
                _store = JsonSerializer.Deserialize<Store>(File.ReadAllText(_path)) ?? new Store();
            }
        }
        catch (Exception ex)
        {
            // Keep the unreadable file for inspection instead of overwriting it.
            string backup = _path + ".broken-" + DateTime.UtcNow.ToString("yyyyMMddHHmmss", CultureInfo.InvariantCulture);
            _log.LogError(ex, "Weekly Leaderboard could not read {Path}; moved it to {Backup} and started fresh.", _path, backup);
            try
            {
                File.Move(_path, backup);
            }
            catch (IOException)
            {
            }

            _store = new Store();
        }
    }

    private void Save()
    {
        string json;
        lock (_lock)
        {
            if (!_dirty)
            {
                return;
            }

            json = JsonSerializer.Serialize(_store);
            _dirty = false;
        }

        try
        {
            string temp = _path + ".tmp";
            File.WriteAllText(temp, json);
            File.Move(temp, _path, true);
        }
        catch (Exception ex)
        {
            _log.LogError(ex, "Weekly Leaderboard could not save {Path}.", _path);
            lock (_lock)
            {
                _dirty = true;
            }
        }
    }

    private static DateTime CurrentWeekStart(DateTime utcNow)
        => WatchMath.WeekStart(utcNow.ToLocalTime(), (DayOfWeek)Plugin.Instance!.Configuration.WeekStartDay);

    private static string Key(DateTime weekStart) => weekStart.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private Dictionary<Guid, double> Copy(string week)
        => _store.Weeks.TryGetValue(week, out var totals) ? new Dictionary<Guid, double>(totals) : new Dictionary<Guid, double>();

    private sealed record Track(Guid UserId, DateTime At, long Position, bool Paused);

    public sealed class Store
    {
        public Dictionary<string, Dictionary<Guid, double>> Weeks { get; set; } = new();

        public string Day { get; set; } = string.Empty;

        public Dictionary<Guid, double> DayTotals { get; set; } = new();
    }
}

public sealed record Snapshot(
    Dictionary<Guid, double> ThisWeek,
    Dictionary<Guid, double> LastWeek,
    HashSet<Guid> Live,
    DateTime WeekStartLocal);
