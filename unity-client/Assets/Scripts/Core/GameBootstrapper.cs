using System;
using System.Collections.Generic;
using IRTS.Physics;
using IRTS.Signals;
using IRTS.Stations;
using IRTS.Track;
using IRTS.Train;
using UnityEngine;

namespace IRTS.Core
{
    /// <summary>
    /// Section 11.3 & 11.4: Scene bootstrapper and deterministic simulation update coordinator.
    /// Runs fixed-timestep longitudinal physics decoupled from render frame rate.
    /// </summary>
    public sealed class GameBootstrapper : MonoBehaviour
    {
        [Header("Backend Configuration")]
        [SerializeField] private string apiBaseUrl = "http://localhost:3001/api/v1";
        [SerializeField] private string trainNumber = "12497";
        [SerializeField] private string routeId = "DELHI_AMRITSAR_V1";

        private double _accumulator;
        public TimetableClock Clock { get; private set; }
        public TrainPhysicsController Physics { get; private set; }
        public LocomotiveController Locomotive { get; private set; }
        public BlockReservationManager Blocks { get; private set; }
        public SignalController Signals { get; private set; }
        public StopApproachController StopController { get; private set; }

        private void Awake()
        {
            Clock = new TimetableClock("06:35");
            Physics = new TrainPhysicsController();
            Locomotive = new LocomotiveController();
            Blocks = new BlockReservationManager();
            Signals = new SignalController(Blocks);
            StopController = new StopApproachController();
        }

        private void Update()
        {
            if (Clock == null || Clock.IsPaused) return;
            _accumulator += Time.deltaTime;
            while (_accumulator >= TrainPhysicsController.FixedDtSeconds)
            {
                Clock.Advance(TrainPhysicsController.FixedDtSeconds);
                _accumulator -= TrainPhysicsController.FixedDtSeconds;
            }
        }

        public string GetApiBaseUrl() => apiBaseUrl;
        public string GetTrainNumber() => trainNumber;
        public string GetRouteId() => routeId;
    }
}
