using System;
using System.Collections.Generic;
using IRTS.Data;

namespace IRTS.Track
{
    public sealed class TrackEdge
    {
        public string EdgeId { get; }
        public string StartNodeId { get; }
        public string EndNodeId { get; }
        public double LengthMeters { get; }
        public double MaxSpeedKmh { get; }
        public double GradientPerMille { get; }
        public IReadOnlyList<TrackWaypointDto> Waypoints { get; }

        public TrackEdge(RailwayTrackEdgeDto dto)
        {
            EdgeId = dto.edgeId ?? throw new ArgumentNullException(nameof(dto.edgeId));
            StartNodeId = dto.startNodeId ?? throw new ArgumentNullException(nameof(dto.startNodeId));
            EndNodeId = dto.endNodeId ?? throw new ArgumentNullException(nameof(dto.endNodeId));
            LengthMeters = Math.Max(1.0, dto.lengthMeters);
            MaxSpeedKmh = Math.Max(10.0, dto.maxSpeedKmh);
            GradientPerMille = dto.gradientPerMille;
            Waypoints = dto.waypoints ?? new List<TrackWaypointDto>();
        }
    }

    public readonly struct TrackPosition
    {
        public string EdgeId { get; }
        public double DistanceAlongEdgeMeters { get; }

        public TrackPosition(string edgeId, double distanceAlongEdgeMeters)
        {
            EdgeId = edgeId;
            DistanceAlongEdgeMeters = distanceAlongEdgeMeters;
        }
    }

    /// <summary>
    /// Section 3.3 / 11.3: Graph of track nodes and directed edges for route traversal
    /// and continuous distance advancement without teleportation.
    /// </summary>
    public sealed class TrackGraph
    {
        private readonly Dictionary<string, TrackEdge> _edges = new Dictionary<string, TrackEdge>();
        private readonly Dictionary<string, List<TrackEdge>> _outgoing = new Dictionary<string, List<TrackEdge>>();

        public IReadOnlyDictionary<string, TrackEdge> Edges => _edges;

        public static TrackGraph FromDto(RouteGraphDto dto)
        {
            var graph = new TrackGraph();
            if (dto?.edges == null) return graph;
            foreach (var edgeDto in dto.edges)
            {
                graph.AddEdge(new TrackEdge(edgeDto));
            }
            return graph;
        }

        public void AddEdge(TrackEdge edge)
        {
            _edges[edge.EdgeId] = edge;
            if (!_outgoing.TryGetValue(edge.StartNodeId, out var list))
            {
                list = new List<TrackEdge>();
                _outgoing[edge.StartNodeId] = list;
            }
            list.Add(edge);
        }

        public bool TryGetEdge(string edgeId, out TrackEdge edge) => _edges.TryGetValue(edgeId, out edge);

        public IReadOnlyList<TrackEdge> GetOutgoingEdges(string nodeId)
        {
            return _outgoing.TryGetValue(nodeId, out var list) ? list : Array.Empty<TrackEdge>();
        }

        public TrackPosition AdvancePosition(TrackPosition current, double deltaMeters, IReadOnlyList<string> orderedRouteEdgeIds)
        {
            if (deltaMeters <= 0) return current;
            if (!_edges.TryGetValue(current.EdgeId, out var edge))
            {
                throw new InvalidOperationException($"Unknown track edge '{current.EdgeId}'.");
            }

            double remaining = current.DistanceAlongEdgeMeters + deltaMeters;
            int routeIndex = FindEdgeIndex(orderedRouteEdgeIds, edge.EdgeId);

            while (remaining > edge.LengthMeters)
            {
                double overshoot = remaining - edge.LengthMeters;
                TrackEdge nextEdge = null;
                if (routeIndex >= 0 && routeIndex + 1 < orderedRouteEdgeIds.Count)
                {
                    _edges.TryGetValue(orderedRouteEdgeIds[routeIndex + 1], out nextEdge);
                    routeIndex++;
                }
                else
                {
                    var outgoing = GetOutgoingEdges(edge.EndNodeId);
                    if (outgoing.Count > 0) nextEdge = outgoing[0];
                }

                if (nextEdge == null)
                {
                    return new TrackPosition(edge.EdgeId, edge.LengthMeters);
                }

                edge = nextEdge;
                remaining = overshoot;
            }

            return new TrackPosition(edge.EdgeId, remaining);
        }

        private static int FindEdgeIndex(IReadOnlyList<string> orderedRouteEdgeIds, string edgeId)
        {
            if (orderedRouteEdgeIds == null) return -1;
            for (int i = 0; i < orderedRouteEdgeIds.Count; i++)
            {
                if (orderedRouteEdgeIds[i] == edgeId) return i;
            }
            return -1;
        }
    }
}
