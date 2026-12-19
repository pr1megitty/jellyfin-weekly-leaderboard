namespace Jellyfin.Plugin.WeeklyLeaderboard;

/// <summary>Pure watch-time arithmetic, kept free of Jellyfin types so it can be unit tested.</summary>
public static class WatchMath
{
    /// <summary>Slack for clients whose position runs slightly ahead of the wall clock between reports.</summary>
    public const double SeekToleranceSeconds = 3;

    /// <summary>
    /// Seconds of real watching between two playback reports.
    /// Paused before this report: nothing. Position moved about as much as the clock (normal play, buffering,
    /// slow motion, fast playback): the smaller of the two. Position jumped (a seek, either way): the clock.
    /// Never more than <paramref name="capSeconds"/>, so a client that stops reporting adds nothing.
    /// </summary>
    public static double Credit(double wallSeconds, double positionDeltaSeconds, bool wasPaused, double capSeconds)
    {
        if (wasPaused || wallSeconds <= 0)
        {
            return 0;
        }

        bool steady = positionDeltaSeconds >= 0 && positionDeltaSeconds <= wallSeconds + SeekToleranceSeconds;
        double credit = steady ? Math.Min(wallSeconds, positionDeltaSeconds) : wallSeconds;
        return Math.Min(credit, capSeconds);
    }

    /// <summary>Midnight of the most recent <paramref name="firstDay"/> on or before <paramref name="local"/>.</summary>
    public static DateTime WeekStart(DateTime local, DayOfWeek firstDay)
    {
        int back = ((int)local.DayOfWeek - (int)firstDay + 7) % 7;
        return local.Date.AddDays(-back);
    }

    /// <summary>
    /// The part of the interval [end - seconds, end] that falls after <paramref name="creditedUntil"/>.
    /// Two streams by the same user at once therefore count once.
    /// </summary>
    public static double Unoverlapped(DateTime end, double seconds, DateTime creditedUntil)
    {
        DateTime start = end.AddSeconds(-seconds);
        if (creditedUntil > start)
        {
            start = creditedUntil;
        }

        return Math.Max(0, (end - start).TotalSeconds);
    }
}
