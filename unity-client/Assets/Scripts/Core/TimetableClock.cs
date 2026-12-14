using System;

namespace IRTS.Core
{
    /// <summary>
    /// Section 11.3: Single authoritative simulation clock shared across physics,
    /// timetable targets, AI traffic and signal evaluation.
    /// </summary>
    public sealed class TimetableClock
    {
        public double ElapsedSeconds { get; private set; }
        public double StartTimeOfDaySeconds { get; }
        public double TimeScale { get; set; } = 1.0;
        public bool IsPaused { get; set; }

        public TimetableClock(string startHhMm = "06:35")
        {
            StartTimeOfDaySeconds = ParseHhMmToSeconds(startHhMm);
        }

        public void Advance(double dtSeconds)
        {
            if (IsPaused || dtSeconds <= 0) return;
            ElapsedSeconds += dtSeconds * Math.Max(0.0, TimeScale);
        }

        public double CurrentTimeOfDaySeconds => (StartTimeOfDaySeconds + ElapsedSeconds) % 86400.0;

        public string FormatCurrentTime()
        {
            int totalSec = (int)Math.Floor(CurrentTimeOfDaySeconds);
            int hours = (totalSec / 3600) % 24;
            int minutes = (totalSec % 3600) / 60;
            int seconds = totalSec % 60;
            return $"{hours:D2}:{minutes:D2}:{seconds:D2}";
        }

        public static double ParseHhMmToSeconds(string hhmm)
        {
            if (string.IsNullOrWhiteSpace(hhmm)) return 0.0;
            var parts = hhmm.Split(':');
            if (parts.Length < 2) return 0.0;
            if (!int.TryParse(parts[0], out int h) || !int.TryParse(parts[1], out int m)) return 0.0;
            return h * 3600.0 + m * 60.0;
        }
    }
}
