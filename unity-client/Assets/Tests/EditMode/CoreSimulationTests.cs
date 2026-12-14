using NUnit.Framework;
using IRTS.Core;
using IRTS.Data;
using IRTS.Physics;
using IRTS.Signals;
using IRTS.Stations;
using IRTS.Track;
using IRTS.Train;
using System.Collections.Generic;

namespace IRTS.Tests
{
    public class CoreSimulationTests
    {
        [Test]
        public void Physics_FixedTimestep_AcceleratesAndBrakesDeterministically()
        {
            var physicsA = new TrainPhysicsController();
            var physicsB = new TrainPhysicsController();

            var accelInput = new PhysicsStepInput(
                tractiveEffortN: 250000,
                brakeForceN: 0,
                totalMassKg: 500000,
                rollingResistanceCoeff: 0.0014,
                aeroDragCoeff: 2.8,
                gradientPerMille: 0.0,
                reverserDirection: 1);

            for (int i = 0; i < 250; i++) // 5 seconds at 50 Hz
            {
                physicsA.Step(in accelInput, TrainPhysicsController.FixedDtSeconds);
                physicsB.Step(in accelInput, TrainPhysicsController.FixedDtSeconds);
            }

            Assert.AreEqual(physicsA.VelocityMps, physicsB.VelocityMps, 1e-9);
            Assert.Greater(physicsA.VelocityMps, 2.0);
            Assert.Greater(physicsA.TotalDistanceMeters, 5.0);

            var brakeInput = new PhysicsStepInput(
                tractiveEffortN: 0,
                brakeForceN: 300000,
                totalMassKg: 500000,
                rollingResistanceCoeff: 0.0014,
                aeroDragCoeff: 2.8,
                gradientPerMille: 0.0,
                reverserDirection: 1);

            for (int i = 0; i < 500; i++)
            {
                physicsA.Step(in brakeInput, TrainPhysicsController.FixedDtSeconds);
            }

            Assert.AreEqual(0.0, physicsA.VelocityMps, 1e-6);
        }

        [Test]
        public void TrackGraph_AdvancesAcrossConnectedEdgesWithoutTeleporting()
        {
            var graph = new TrackGraph();
            graph.AddEdge(new TrackEdge(new RailwayTrackEdgeDto
            {
                edgeId = "E1",
                startNodeId = "N1",
                endNodeId = "N2",
                lengthMeters = 1000,
                maxSpeedKmh = 110
            }));
            graph.AddEdge(new TrackEdge(new RailwayTrackEdgeDto
            {
                edgeId = "E2",
                startNodeId = "N2",
                endNodeId = "N3",
                lengthMeters = 1000,
                maxSpeedKmh = 130
            }));

            var pos = new TrackPosition("E1", 900);
            var next = graph.AdvancePosition(pos, 250, new List<string> { "E1", "E2" });

            Assert.AreEqual("E2", next.EdgeId);
            Assert.AreEqual(150.0, next.DistanceAlongEdgeMeters, 1e-6);
        }

        [Test]
        public void BlockReservationManager_PreventsConflictingBlockOwnershipAndReleasesOnClear()
        {
            var blocks = new BlockReservationManager();
            var signals = new SignalController(blocks);

            Assert.IsTrue(blocks.TryReserveBlock("BLK_1", "TRAIN_12497"));
            Assert.IsFalse(blocks.TryReserveBlock("BLK_1", "AI_TRAIN_2"));
            Assert.AreEqual(SignalAspect.Stop, signals.EvaluateSignal("BLK_1", "BLK_2", "AI_TRAIN_2"));

            // Rear not yet cleared
            blocks.ReleaseBlockIfRearCleared("BLK_1", "TRAIN_12497", rearPositionMeters: 950, blockEndMeters: 1000);
            Assert.IsFalse(blocks.TryReserveBlock("BLK_1", "AI_TRAIN_2"));

            // Rear cleared
            blocks.ReleaseBlockIfRearCleared("BLK_1", "TRAIN_12497", rearPositionMeters: 1010, blockEndMeters: 1000);
            Assert.IsTrue(blocks.TryReserveBlock("BLK_1", "AI_TRAIN_2"));
            Assert.AreEqual(SignalAspect.Proceed, signals.EvaluateSignal("BLK_1", "BLK_2", "AI_TRAIN_2"));
        }

        [Test]
        public void StopApproachController_OpensDoorsInZoneAndEnforcesDwellBeforeDeparture()
        {
            var stop = new StopApproachController(stoppingToleranceMeters: 25.0, minimumDwellSeconds: 10.0);

            var s1 = stop.Evaluate(44940, 44950, velocityMps: 0.0, platformSide: "LEFT", dtSeconds: 1.0);
            Assert.AreEqual(StopState.DoorsOpen, s1);
            Assert.IsTrue(stop.DoorsOpenLeft);
            Assert.IsFalse(stop.DoorsOpenRight);

            for (int i = 0; i < 10; i++)
            {
                s1 = stop.Evaluate(44940, 44950, velocityMps: 0.0, platformSide: "LEFT", dtSeconds: 1.0);
            }

            Assert.AreEqual(StopState.ReadyToDepart, s1);
            Assert.IsFalse(stop.DoorsOpenLeft);
        }

        [Test]
        public void LocomotiveController_InterlocksReverserWhileMovingAndCutsThrottleOnEmergency()
        {
            var loco = new LocomotiveController();
            Assert.IsTrue(loco.TrySetReverser(ReverserState.Forward, 0.0));
            loco.SetThrottle(0.8);
            Assert.IsFalse(loco.TrySetReverser(ReverserState.Reverse, 10.0));

            loco.EngageEmergencyBrake();
            Assert.IsTrue(loco.EmergencyBrakeActive);
            Assert.AreEqual(0.0, loco.ThrottleNormalized, 1e-9);
        }
    }
}
