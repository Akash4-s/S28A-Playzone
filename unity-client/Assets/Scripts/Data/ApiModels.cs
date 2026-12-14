using System;
using System.Collections.Generic;

namespace IRTS.Data
{
    [Serializable]
    public struct TrackWaypointDto
    {
        public float x;
        public float y;
        public float z;
    }

    [Serializable]
    public class RailwayTrackEdgeDto
    {
        public string edgeId;
        public string routeId;
        public string startNodeId;
        public string endNodeId;
        public double lengthMeters;
        public double maxSpeedKmh;
        public double gradientPerMille;
        public bool electrified;
        public string dataStatus;
        public List<TrackWaypointDto> waypoints = new List<TrackWaypointDto>();
    }

    [Serializable]
    public class RouteGraphDto
    {
        public string routeId;
        public string version;
        public List<string> nodes = new List<string>();
        public List<RailwayTrackEdgeDto> edges = new List<RailwayTrackEdgeDto>();
    }

    [Serializable]
    public class PlatformAssignmentDto
    {
        public string value;
        public string status;
    }

    [Serializable]
    public class TrainStopDto
    {
        public int sequence;
        public string stationCode;
        public string arrival;
        public string departure;
        public int dayOffset;
        public double distanceFromOriginKm;
        public int haltMinutes;
        public bool isScheduledStop;
        public PlatformAssignmentDto platformAssignment;
    }

    [Serializable]
    public class TimetableResponseDto
    {
        public string trainNumber;
        public string officialName;
        public string requestedDate;
        public string datasetVersion;
        public string timezone;
        public string status;
        public List<TrainStopDto> stops = new List<TrainStopDto>();
    }

    [Serializable]
    public class VehicleSpecDto
    {
        public string assetId;
        public double massKg;
        public double lengthMeters;
        public double maxTractiveEffortN;
        public double maxPowerW;
        public double maxServiceBrakeForceN;
        public double maxEmergencyBrakeForceN;
        public double maxDesignSpeedKmh;
        public double rollingResistanceCoeff;
        public double aeroDragCoeff;
    }

    [Serializable]
    public class FormationVehicleDto
    {
        public int sequence;
        public string assetId;
        public string role;
        public VehicleSpecDto spec;
    }

    [Serializable]
    public class TrainFormationResponseDto
    {
        public string formationId;
        public string trainNumber;
        public string verificationStatus;
        public List<FormationVehicleDto> vehicles = new List<FormationVehicleDto>();
    }
}
