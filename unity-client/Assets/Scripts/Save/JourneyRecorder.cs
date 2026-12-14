using System;
using System.Collections.Generic;

namespace IRTS.Save
{
    [Serializable]
    public sealed class JourneyEvent
    {
        public double simulationTimeSec;
        public string eventType;
        public string detail;
    }

    /// <summary>
    /// Section 11.3: Records journey events, overspeed/signal violations,
    /// station stop accuracy and computes final score.
    /// </summary>
    public sealed class JourneyRecorder
    {
        private readonly List<JourneyEvent> _events = new List<JourneyEvent>();
        public int OverspeedViolations { get; private set; }
        public int SignalViolations { get; private set; }
        public int OnTimeStops { get; private set; }
        public int TotalCompletedStops { get; private set; }

        public IReadOnlyList<JourneyEvent> Events => _events;

        public void RecordStopCompletion(double simTimeSec, string stationCode, bool onTime)
        {
            TotalCompletedStops++;
            if (onTime) OnTimeStops++;
            _events.Add(new JourneyEvent
            {
                simulationTimeSec = simTimeSec,
                eventType = onTime ? "STOP_ON_TIME" : "STOP_LATE",
                detail = stationCode
            });
        }

        public void RecordOverspeed(double simTimeSec, double speedKmh, double limitKmh)
        {
            OverspeedViolations++;
            _events.Add(new JourneyEvent
            {
                simulationTimeSec = simTimeSec,
                eventType = "OVERSPEED",
                detail = $"{speedKmh:F1} km/h > {limitKmh:F1} km/h"
            });
        }

        public void RecordSignalViolation(double simTimeSec, string signalId)
        {
            SignalViolations++;
            _events.Add(new JourneyEvent
            {
                simulationTimeSec = simTimeSec,
                eventType = "SIGNAL_SPAD",
                detail = signalId
            });
        }

        public int CalculateScore()
        {
            int baseScore = OnTimeStops * 100;
            int penalty = OverspeedViolations * 50 + SignalViolations * 200;
            return Math.Max(0, baseScore - penalty);
        }
    }
}
