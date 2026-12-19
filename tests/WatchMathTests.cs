using Jellyfin.Plugin.WeeklyLeaderboard;
using Xunit;

public class WatchMathTests
{
    private const double Cap = 60;

    [Fact]
    public void NormalPlaybackCountsTheClock() => Assert.Equal(10, WatchMath.Credit(10, 10, false, Cap));

    [Fact]
    public void PausedTimeCountsNothing() => Assert.Equal(0, WatchMath.Credit(300, 0, true, Cap));

    [Fact]
    public void BufferingCountsOnlyWhatPlayed() => Assert.Equal(2, WatchMath.Credit(10, 2, false, Cap));

    [Fact]
    public void DoubleSpeedCountsRealTime() => Assert.Equal(10, WatchMath.Credit(10, 20, false, Cap));

    [Fact]
    public void SeekBackwardCountsTheClock() => Assert.Equal(10, WatchMath.Credit(10, -600, false, Cap));

    [Fact]
    public void SilentClientIsCapped() => Assert.Equal(Cap, WatchMath.Credit(3600, 3600, false, Cap));

    [Fact]
    public void SkipToTheMiddleAndWatchOneMinuteCountsOneMinute()
    {
        // Start at 0, jump to 1:00:00 within 5 s, then normal 10 s reports, stop 65 s after start.
        double total = WatchMath.Credit(5, 3600, false, Cap);
        for (int i = 0; i < 6; i++)
        {
            total += WatchMath.Credit(10, 10, false, Cap);
        }

        Assert.InRange(total, 60, 66);
    }

    [Fact]
    public void TwoStreamsAtOnceCountOnce()
    {
        var t0 = new DateTime(2026, 12, 19, 20, 0, 0, DateTimeKind.Utc);
        double first = WatchMath.Unoverlapped(t0, 10, DateTime.MinValue);
        double second = WatchMath.Unoverlapped(t0.AddSeconds(2), 10, t0);
        Assert.Equal(10, first);
        Assert.Equal(2, second);
    }

    [Fact]
    public void WeekStartsOnTheConfiguredDay()
    {
        var saturday = new DateTime(2026, 12, 19, 23, 30, 0);
        Assert.Equal(new DateTime(2026, 12, 14), WatchMath.WeekStart(saturday, DayOfWeek.Monday));
        Assert.Equal(new DateTime(2026, 12, 13), WatchMath.WeekStart(saturday, DayOfWeek.Sunday));
        Assert.Equal(new DateTime(2026, 12, 19), WatchMath.WeekStart(saturday, DayOfWeek.Saturday));
    }
}
