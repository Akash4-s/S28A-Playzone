using System;
using IRTS.Data;

namespace IRTS.Stations
{
    public enum StopState
    {
        EnRoute,
        Approaching,
        StoppedInZone,
        DoorsOpen,
        ReadyToDepart,
        Overshot
    }

    /// <summary>
    /// Section 5.5: Platform-specific stopping marker, configurable tolerance zone,
    /// door opening rule and minimum simulated dwell enforcement.
    /// </summary>
    public sealed class StopApproachController
    {
        public double StoppingToleranceMeters { get; }
        public double MinimumDwellSeconds { get; }

        public StopState State { get; private set; } = StopState.EnRoute;
        public double DwellElapsedSeconds { get; private set; }
        public bool DoorsOpenLeft { get; private set; }
        public bool DoorsOpenRight { get; private set; }

        public StopApproachController(double stoppingToleranceMeters = 25.0, double minimumDwellSeconds = 20.0)
        {
            StoppingToleranceMeters = Math.Max(2.0, stoppingToleranceMeters);
            MinimumDwellSeconds = Math.Max(5.0, minimumDwellSeconds);
        }

        public void ResetForNextStop()
        {
            State = StopState.EnRoute;
            DwellElapsedSeconds = 0.0;
            DoorsOpenLeft = false;
            DoorsOpenRight = false;
        }

        public StopState Evaluate(
            double trainFrontMeters,
            double platformStoppingMarkerMeters,
            double velocityMps,
            string platformSide,
            double dtSeconds)
        {
            double signedDelta = trainFrontMeters - platformStoppingMarkerMeters;
            double absDelta = Math.Abs(signedDelta);

            if (signedDelta > StoppingToleranceMeters)
            {
                State = StopState.Overshot;
                return State;
            }

            if (absDelta <= 1000.0 && State == StopState.EnRoute)
            {
                State = StopState.Approaching;
            }

            bool isStationary = velocityMps <= 0.05;
            if (isStationary && absDelta <= StoppingToleranceMeters)
            {
                if (State == StopState.EnRoute || State == StopState.Approaching)
                {
                    State = StopState.StoppedInZone;
                }

                if (State == StopState.StoppedInZone)
                {
                    OpenDoors(platformSide);
                    State = StopState.DoorsOpen;
                }

                if (State == StopState.DoorsOpen)
                {
                    DwellElapsedSeconds += dtSeconds;
                    if (DwellElapsedSeconds >= MinimumDwellSeconds)
                    {
                        CloseDoors();
                        State = StopState.ReadyToDepart;
                    }
                }
            }

            return State;
        }

        private void OpenDoors(string platformSide)
        {
            if (string.Equals(platformSide, "RIGHT", StringComparison.OrdinalIgnoreCase))
            {
                DoorsOpenRight = true;
                DoorsOpenLeft = false;
            }
            else
            {
                // Default/fallback left side when verified platform-side data is unavailable (Section 5.5)
                DoorsOpenLeft = true;
                DoorsOpenRight = false;
            }
        }

        private void CloseDoors()
        {
            DoorsOpenLeft = false;
            DoorsOpenRight = false;
        }
    }
}
