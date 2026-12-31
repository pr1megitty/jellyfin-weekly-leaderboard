using MediaBrowser.Model.Plugins;

namespace Jellyfin.Plugin.WeeklyLeaderboard;

public class PluginConfiguration : BasePluginConfiguration
{
    /// <summary>0 = Sunday ... 6 = Saturday. The week resets at midnight (server time) on this day.</summary>
    public int WeekStartDay { get; set; } = 1;

    /// <summary>Show the green "watching now" dot and count to everyone.</summary>
    public bool ShowLive { get; set; } = true;

    /// <summary>Most hours one user can earn per day. 0 = no cap.</summary>
    public double DailyCapHours { get; set; }

    /// <summary>Comma-separated user ids hidden from the leaderboard.</summary>
    public string ExcludedUserIds { get; set; } = string.Empty;

    /// <summary>Comma-separated user ids who cannot open the leaderboard. They are still ranked.</summary>
    public string BlockedUserIds { get; set; } = string.Empty;

    public HashSet<Guid> ExcludedIds() => ParseIds(ExcludedUserIds);

    public HashSet<Guid> BlockedIds() => ParseIds(BlockedUserIds);

    private static HashSet<Guid> ParseIds(string list)
    {
        HashSet<Guid> ids = new();
        foreach (string part in list.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (Guid.TryParse(part, out Guid id))
            {
                ids.Add(id);
            }
        }

        return ids;
    }
}
