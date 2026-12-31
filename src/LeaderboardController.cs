using System.Text.Json;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using JUser = Jellyfin.Database.Implementations.Entities.User;

namespace Jellyfin.Plugin.WeeklyLeaderboard;

[ApiController]
[Authorize]
[Route("WeeklyLeaderboard")]
public class LeaderboardController : ControllerBase
{
    private const int TopCount = 5;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly WatchTracker _tracker;
    private readonly IUserManager _users;

    public LeaderboardController(WatchTracker tracker, IUserManager users)
    {
        _tracker = tracker;
        _users = users;
    }

    /// <summary>The top five of this week, plus the calling user's own place.</summary>
    [HttpGet]
    public ActionResult Get()
    {
        JUser? me = CurrentUser();
        if (me == null)
        {
            return Unauthorized();
        }

        PluginConfiguration config = Plugin.Instance!.Configuration;
        if (config.BlockedIds().Contains(me.Id))
        {
            return Content(JsonSerializer.Serialize(new { blocked = true }, Json), "application/json");
        }

        HashSet<Guid> excluded = config.ExcludedIds();
        Snapshot snap = _tracker.GetSnapshot();

        var ranked = Rank(snap.ThisWeek, excluded);
        bool Live(Guid id) => config.ShowLive && snap.Live.Contains(id);
        object Entry(int i) => new
        {
            rank = i + 1,
            id = ranked[i].User.Id.ToString("N"),
            name = ranked[i].User.Username,
            seconds = Math.Floor(ranked[i].Seconds),
            live = Live(ranked[i].User.Id),
            image = ranked[i].User.ProfileImage != null
        };

        int myIndex = ranked.FindIndex(r => r.User.Id == me.Id);
        snap.ThisWeek.TryGetValue(me.Id, out double mySeconds);
        object? gap = null;
        if (myIndex > 0)
        {
            var target = ranked[myIndex - 1];
            gap = new { kind = "behind", seconds = Math.Ceiling(target.Seconds - mySeconds), rank = myIndex, name = target.User.Username, live = Live(target.User.Id) };
        }
        else if (myIndex == 0 && ranked.Count > 1)
        {
            gap = new { kind = "ahead", seconds = Math.Floor(mySeconds - ranked[1].Seconds), rank = 2, name = ranked[1].User.Username, live = Live(ranked[1].User.Id) };
        }

        var lastWeek = Rank(snap.LastWeek, excluded);
        DateTimeOffset resetsAt = new(snap.WeekStartLocal.AddDays(7));

        var body = new
        {
            now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            resetsAt = resetsAt.ToUnixTimeMilliseconds(),
            showLive = config.ShowLive,
            watchingNow = config.ShowLive ? ranked.Count(r => snap.Live.Contains(r.User.Id)) : 0,
            top = Enumerable.Range(0, Math.Min(TopCount, ranked.Count)).Select(Entry).ToList(),
            me = new
            {
                rank = myIndex >= 0 ? myIndex + 1 : (int?)null,
                hidden = excluded.Contains(me.Id),
                id = me.Id.ToString("N"),
                name = me.Username,
                seconds = Math.Floor(mySeconds),
                live = snap.Live.Contains(me.Id),
                image = me.ProfileImage != null,
                gap
            },
            champion = lastWeek.Count == 0 ? null : new
            {
                id = lastWeek[0].User.Id.ToString("N"),
                name = lastWeek[0].User.Username,
                seconds = Math.Floor(lastWeek[0].Seconds)
            }
        };

        return Content(JsonSerializer.Serialize(body, Json), "application/json");
    }

    private List<(JUser User, double Seconds)> Rank(Dictionary<Guid, double> totals, HashSet<Guid> excluded)
    {
        var list = new List<(JUser User, double Seconds)>();
        foreach (var (id, seconds) in totals)
        {
            // Under a minute does not put anyone on the board.
            if (seconds < 60 || excluded.Contains(id))
            {
                continue;
            }

            JUser? user = _users.GetUserById(id);
            if (user != null)
            {
                list.Add((user, seconds));
            }
        }

        return list
            .OrderByDescending(r => r.Seconds)
            .ThenBy(r => r.User.Username, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    private JUser? CurrentUser()
    {
        string? claim = User.Claims.FirstOrDefault(c => c.Type == "Jellyfin-UserId")?.Value;
        if (Guid.TryParse(claim, out Guid id))
        {
            return _users.GetUserById(id);
        }

        string? name = User.Identity?.Name;
        return string.IsNullOrEmpty(name) ? null : _users.GetUserByName(name);
    }
}
