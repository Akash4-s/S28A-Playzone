using System;
using System.Collections.Generic;
using IRTS.Track;

namespace IRTS.Signals
{
    public enum SignalAspect
    {
        Unknown = 0, // Fail-safe: treat as hold/reduce speed (Section 9.3)
        Stop = 1,    // Red
        Caution = 2, // Yellow
        Proceed = 3  // Green
    }

    /// <summary>
    /// Section 9.4: Track block and junction mutual exclusion reservation manager.
    /// Prevents two trains from reserving conflicting blocks and releases blocks
    /// only after the rear of the consist clears the block.
    /// </summary>
    public sealed class BlockReservationManager
    {
        private readonly Dictionary<string, string> _blockOwners = new Dictionary<string, string>();
        private readonly Dictionary<string, string> _junctionLocks = new Dictionary<string, string>();

        public bool TryReserveBlock(string blockId, string trainId)
        {
            if (string.IsNullOrWhiteSpace(blockId) || string.IsNullOrWhiteSpace(trainId))
                return false;

            if (_blockOwners.TryGetValue(blockId, out var currentOwner))
            {
                return currentOwner == trainId;
            }
            _blockOwners[blockId] = trainId;
            return true;
        }

        public bool IsBlockOccupiedByOther(string blockId, string trainId)
        {
            return _blockOwners.TryGetValue(blockId, out var owner) && owner != trainId;
        }

        public void ReleaseBlockIfRearCleared(string blockId, string trainId, double rearPositionMeters, double blockEndMeters)
        {
            if (rearPositionMeters < blockEndMeters) return;
            if (_blockOwners.TryGetValue(blockId, out var owner) && owner == trainId)
            {
                _blockOwners.Remove(blockId);
            }
        }

        public bool TryLockJunction(string junctionId, string trainId)
        {
            if (_junctionLocks.TryGetValue(junctionId, out var owner))
            {
                return owner == trainId;
            }
            _junctionLocks[junctionId] = trainId;
            return true;
        }

        public void ReleaseJunction(string junctionId, string trainId)
        {
            if (_junctionLocks.TryGetValue(junctionId, out var owner) && owner == trainId)
            {
                _junctionLocks.Remove(junctionId);
            }
        }

        public string GetBlockOwner(string blockId) =>
            _blockOwners.TryGetValue(blockId, out var owner) ? owner : null;
    }

    /// <summary>
    /// Section 9.3: Simplified 3-aspect MVP signal evaluator with fail-safe Unknown state.
    /// </summary>
    public sealed class SignalController
    {
        private readonly BlockReservationManager _blocks;

        public SignalController(BlockReservationManager blocks)
        {
            _blocks = blocks ?? throw new ArgumentNullException(nameof(blocks));
        }

        public SignalAspect EvaluateSignal(
            string currentBlockId,
            string nextBlockId,
            string trainId,
            bool signalAvailable = true)
        {
            if (!signalAvailable || string.IsNullOrEmpty(currentBlockId))
                return SignalAspect.Unknown;

            if (_blocks.IsBlockOccupiedByOther(currentBlockId, trainId))
                return SignalAspect.Stop;

            if (!string.IsNullOrEmpty(nextBlockId) && _blocks.IsBlockOccupiedByOther(nextBlockId, trainId))
                return SignalAspect.Caution;

            return SignalAspect.Proceed;
        }

        public double GetPermittedSpeedKmh(SignalAspect aspect, TrackEdge edge)
        {
            double edgeMax = edge?.MaxSpeedKmh ?? 110.0;
            return aspect switch
            {
                SignalAspect.Proceed => edgeMax,
                SignalAspect.Caution => Math.Min(edgeMax, 45.0),
                SignalAspect.Stop => 0.0,
                _ => Math.Min(edgeMax, 15.0) // Unknown / fail-safe restricted movement
            };
        }
    }
}
