using System;
using System.Collections.Generic;
using IRTS.Data;

namespace IRTS.Train
{
    public enum ReverserState
    {
        Reverse = -1,
        Neutral = 0,
        Forward = 1
    }

    public sealed class TrainConsist
    {
        private readonly List<FormationVehicleDto> _vehicles = new List<FormationVehicleDto>();

        public IReadOnlyList<FormationVehicleDto> Vehicles => _vehicles;
        public double TotalMassKg { get; private set; }
        public double TotalLengthMeters { get; private set; }
        public double MaxServiceBrakeForceN { get; private set; }
        public double MaxEmergencyBrakeForceN { get; private set; }
        public VehicleSpecDto LeadLocomotiveSpec { get; private set; }

        public static TrainConsist FromFormation(TrainFormationResponseDto formation)
        {
            var consist = new TrainConsist();
            if (formation?.vehicles == null) return consist;

            var sorted = new List<FormationVehicleDto>(formation.vehicles);
            sorted.Sort((a, b) => a.sequence.CompareTo(b.sequence));

            foreach (var v in sorted)
            {
                consist._vehicles.Add(v);
                if (v.spec == null) continue;
                consist.TotalMassKg += v.spec.massKg;
                consist.TotalLengthMeters += v.spec.lengthMeters;
                consist.MaxServiceBrakeForceN += v.spec.maxServiceBrakeForceN;
                consist.MaxEmergencyBrakeForceN += v.spec.maxEmergencyBrakeForceN > 0
                    ? v.spec.maxEmergencyBrakeForceN
                    : v.spec.maxServiceBrakeForceN * 1.4;

                if (consist.LeadLocomotiveSpec == null && v.role == "LOCOMOTIVE")
                {
                    consist.LeadLocomotiveSpec = v.spec;
                }
            }
            return consist;
        }
    }

    /// <summary>
    /// Section 5.4: Locomotive throttle, reverser, brake, horn and headlight state.
    /// Prevents simultaneous traction and emergency brake application.
    /// </summary>
    public sealed class LocomotiveController
    {
        public double ThrottleNormalized { get; private set; } // 0..1
        public double ServiceBrakeNormalized { get; private set; } // 0..1
        public bool EmergencyBrakeActive { get; private set; }
        public ReverserState Reverser { get; private set; } = ReverserState.Neutral;
        public bool HeadlightsHighBeam { get; private set; }
        public bool HornActive { get; private set; }

        public void SetThrottle(double value)
        {
            if (EmergencyBrakeActive)
            {
                ThrottleNormalized = 0.0;
                return;
            }
            ThrottleNormalized = Clamp01(value);
        }

        public void StepThrottle(double delta) => SetThrottle(ThrottleNormalized + delta);

        public void SetServiceBrake(double value)
        {
            ServiceBrakeNormalized = Clamp01(value);
        }

        public void EngageEmergencyBrake()
        {
            EmergencyBrakeActive = true;
            ThrottleNormalized = 0.0;
            ServiceBrakeNormalized = 1.0;
        }

        public void ReleaseEmergencyBrake()
        {
            EmergencyBrakeActive = false;
        }

        public bool TrySetReverser(ReverserState target, double currentVelocityMps)
        {
            if (currentVelocityMps > 0.25 && target != Reverser)
            {
                return false; // Safety interlock: cannot flip reverser while moving
            }
            Reverser = target;
            return true;
        }

        public void ToggleHeadlights() => HeadlightsHighBeam = !HeadlightsHighBeam;
        public void SetHorn(bool active) => HornActive = active;

        public double ComputeTractiveEffortN(VehicleSpecDto locoSpec, double velocityMps)
        {
            if (locoSpec == null || Reverser == ReverserState.Neutral || EmergencyBrakeActive)
                return 0.0;

            double maxEffort = locoSpec.maxTractiveEffortN * ThrottleNormalized;
            if (velocityMps > 0.5 && locoSpec.maxPowerW > 0)
            {
                double powerLimited = (locoSpec.maxPowerW * ThrottleNormalized) / velocityMps;
                return Math.Min(maxEffort, powerLimited);
            }
            return maxEffort;
        }

        public double ComputeBrakeForceN(TrainConsist consist)
        {
            if (consist == null) return 0.0;
            if (EmergencyBrakeActive) return consist.MaxEmergencyBrakeForceN;
            return consist.MaxServiceBrakeForceN * ServiceBrakeNormalized;
        }

        private static double Clamp01(double value) => value < 0.0 ? 0.0 : (value > 1.0 ? 1.0 : value);
    }
}
