using System;

namespace IRTS.Physics
{
    public readonly struct PhysicsStepInput
    {
        public double TractiveEffortN { get; }
        public double BrakeForceN { get; }
        public double TotalMassKg { get; }
        public double RollingResistanceCoeff { get; }
        public double AeroDragCoeff { get; }
        public double GradientPerMille { get; }
        public int ReverserDirection { get; } // -1 reverse, 0 neutral, +1 forward

        public PhysicsStepInput(
            double tractiveEffortN,
            double brakeForceN,
            double totalMassKg,
            double rollingResistanceCoeff,
            double aeroDragCoeff,
            double gradientPerMille,
            int reverserDirection)
        {
            TractiveEffortN = tractiveEffortN;
            BrakeForceN = brakeForceN;
            TotalMassKg = totalMassKg;
            RollingResistanceCoeff = rollingResistanceCoeff;
            AeroDragCoeff = aeroDragCoeff;
            GradientPerMille = gradientPerMille;
            ReverserDirection = reverserDirection;
        }
    }

    public readonly struct PhysicsStepResult
    {
        public double NetForceN { get; }
        public double AccelerationMps2 { get; }
        public double NextVelocityMps { get; }
        public double DeltaDistanceMeters { get; }

        public PhysicsStepResult(
            double netForceN,
            double accelerationMps2,
            double nextVelocityMps,
            double deltaDistanceMeters)
        {
            NetForceN = netForceN;
            AccelerationMps2 = accelerationMps2;
            NextVelocityMps = nextVelocityMps;
            DeltaDistanceMeters = deltaDistanceMeters;
        }
    }

    /// <summary>
    /// Section 5.1 & 5.2: Deterministic fixed-timestep longitudinal train dynamics.
    /// F_net = F_traction - F_brake - F_rolling - F_aero - F_grade
    /// a = F_net / total_train_mass
    /// v_next = max(0, v + a * dt)
    /// ds = v * dt + 0.5 * a * dt * dt
    /// </summary>
    public sealed class TrainPhysicsController
    {
        private const double GravityMps2 = 9.80665;
        public const double FixedDtSeconds = 0.02; // 50 Hz deterministic simulation step

        public double VelocityMps { get; private set; }
        public double TotalDistanceMeters { get; private set; }

        public void Reset(double initialVelocityMps = 0.0, double initialDistanceMeters = 0.0)
        {
            VelocityMps = Math.Max(0.0, initialVelocityMps);
            TotalDistanceMeters = Math.Max(0.0, initialDistanceMeters);
        }

        public PhysicsStepResult Step(in PhysicsStepInput input, double dt = FixedDtSeconds)
        {
            if (dt <= 0) throw new ArgumentOutOfRangeException(nameof(dt));
            if (input.TotalMassKg <= 0) throw new ArgumentOutOfRangeException(nameof(input.TotalMassKg));

            double v = VelocityMps;
            double fTraction = input.ReverserDirection == 0 ? 0.0 : Math.Max(0.0, input.TractiveEffortN);

            // Rolling & aerodynamic resistance oppose motion; when stationary, static resistance prevents drift
            double fRolling = v > 0.001 ? input.RollingResistanceCoeff * input.TotalMassKg * GravityMps2 : 0.0;
            double fAero = input.AeroDragCoeff * v * v;
            double fGrade = input.TotalMassKg * GravityMps2 * (input.GradientPerMille / 1000.0);
            double fBrake = v > 0.001 ? Math.Max(0.0, input.BrakeForceN) : 0.0;

            double fNet = fTraction - fBrake - fRolling - fAero - fGrade;
            if (v <= 0.001 && fTraction <= 0.0 && fNet < 0.0)
            {
                // Holding brake / level friction keeps stationary train from sliding backward in MVP model
                fNet = 0.0;
            }

            double acceleration = fNet / input.TotalMassKg;
            double vNext = Math.Max(0.0, v + acceleration * dt);

            // Clamp displacement if train came to rest mid-step
            double effectiveAccel = (vNext - v) / dt;
            double ds = Math.Max(0.0, v * dt + 0.5 * effectiveAccel * dt * dt);

            VelocityMps = vNext;
            TotalDistanceMeters += ds;

            return new PhysicsStepResult(fNet, acceleration, vNext, ds);
        }
    }
}
