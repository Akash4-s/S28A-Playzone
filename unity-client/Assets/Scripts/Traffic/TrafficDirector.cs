using System.Collections.Generic;
using IRTS.Signals;

namespace IRTS.Traffic
{
    public sealed class AiTrainAgent
    {
        public string ServiceId { get; }
        public string CurrentBlockId { get; set; }
        public string NextBlockId { get; set; }
        public double SpeedMps { get; set; }
        public string OperatingState { get; set; } = "RUNNING"; // RUNNING, APPROACHING, STOPPED, HELD

        public AiTrainAgent(string serviceId, string initialBlockId)
        {
            ServiceId = serviceId;
            CurrentBlockId = initialBlockId;
        }
    }

    /// <summary>
    /// Section 9 & 11.3: Manages simulated AI train population with block reservation
    /// conflict avoidance so two trains never occupy conflicting blocks simultaneously.
    /// </summary>
    public sealed class TrafficDirector
    {
        private readonly BlockReservationManager _blocks;
        private readonly SignalController _signals;
        private readonly List<AiTrainAgent> _agents = new List<AiTrainAgent>();

        public IReadOnlyList<AiTrainAgent> Agents => _agents;

        public TrafficDirector(BlockReservationManager blocks, SignalController signals)
        {
            _blocks = blocks;
            _signals = signals;
        }

        public bool RegisterAgent(AiTrainAgent agent)
        {
            if (!_blocks.TryReserveBlock(agent.CurrentBlockId, agent.ServiceId))
            {
                agent.OperatingState = "HELD";
                agent.SpeedMps = 0.0;
                return false;
            }
            _agents.Add(agent);
            return true;
        }

        public void EvaluateMovementPermissions()
        {
            foreach (var agent in _agents)
            {
                if (string.IsNullOrEmpty(agent.NextBlockId)) continue;
                var aspect = _signals.EvaluateSignal(agent.NextBlockId, null, agent.ServiceId);
                if (aspect == SignalAspect.Stop || aspect == SignalAspect.Unknown)
                {
                    agent.OperatingState = "HELD";
                    agent.SpeedMps = 0.0;
                }
                else
                {
                    agent.OperatingState = "RUNNING";
                }
            }
        }
    }
}
