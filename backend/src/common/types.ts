export type DataStatus =
  | 'VERIFIED'
  | 'PENDING_VERIFICATION'
  | 'UNVERIFIED'
  | 'SIMULATED'
  | 'REPRESENTATIVE_REFERENCE';

export type RunningDay = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';

export interface TrainRecord {
  trainNumber: string;
  officialName: string;
  category: string;
  corridorId: string;
  sourceStationCode: string;
  destinationStationCode: string;
  runningDays: RunningDay[];
  active: boolean;
  dataStatus: DataStatus;
  sourceReferences: string[];
  notes?: string;
  lastVerifiedAt: string | null;
}

export interface RouteRecord {
  routeId: string;
  corridorId: string;
  name: string;
  originStationCode: string;
  destinationStationCode: string;
  nominalDistanceKm: number;
  distanceNote?: string;
  version: string;
  electrified: boolean;
  trackGaugeMm: number;
  dataStatus: DataStatus;
  chunkBoundsStationCodes: string[];
  lastVerifiedAt: string | null;
}

export interface StationRecord {
  stationCode: string;
  officialName: string;
  aliases: string[];
  latitude: number;
  longitude: number;
  zone: string;
  division: string;
  platformCount: number | null;
  stationCategory: string;
  facilities: string[];
  dataStatus: DataStatus;
  dataSource: string;
  verifiedAt: string | null;
}

export interface PlatformRecord {
  platformId: string;
  stationId: string;
  platformCode: string;
  displayName: string;
  connectedEdgeId: string;
  trackPositionMeters: number;
  usableLengthMeters: number;
  stoppingMarkerMeters: number;
  platformSide: 'LEFT' | 'RIGHT';
  dataStatus: DataStatus;
}

export interface TrackWaypoint {
  x: number;
  y: number;
  z: number;
}

export interface RailwayTrackEdge {
  edgeId: string;
  routeId: string;
  startNodeId: string;
  endNodeId: string;
  lengthMeters: number;
  maxSpeedKmh: number;
  gradientPerMille: number;
  electrified: boolean;
  confidenceScore: number;
  dataStatus: DataStatus;
  waypoints: TrackWaypoint[];
}

export interface TimetableVersionRecord {
  timetableVersionId: string;
  trainNumber: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  timezone: 'Asia/Kolkata';
  runningDays: RunningDay[];
  totalDistanceKm: number;
  durationMinutes: number;
  status: 'DRAFT' | 'PENDING_VERIFICATION' | 'PUBLISHED' | 'ARCHIVED';
  sourceReference: string;
  publishedAt: string | null;
}

export interface TrainStopRecord {
  timetableVersionId: string;
  sequence: number;
  stationCode: string;
  arrival: string | null;
  departure: string | null;
  dayOffset: number;
  distanceFromOriginKm: number;
  haltMinutes: number;
  isScheduledStop: boolean;
  platformAssignment: {
    value: string | null;
    status: DataStatus;
  };
}

export interface FormationVehicle {
  sequence: number;
  assetId: string;
  role: string;
}

export interface TrainFormationRecord {
  formationId: string;
  trainNumber: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  source: string;
  verificationStatus: string;
  vehicles: FormationVehicle[];
}

export interface LocomotiveRecord {
  assetId: string;
  modelCode: string;
  tractionType: string;
  role: string;
  massKg: number;
  lengthMeters: number;
  maxTractiveEffortN: number;
  maxPowerW: number;
  maxServiceBrakeForceN: number;
  maxEmergencyBrakeForceN: number;
  maxDesignSpeedKmh: number;
  rollingResistanceCoeff: number;
  aeroDragCoeff: number;
  dataStatus: DataStatus;
}

export interface CoachRecord {
  assetId: string;
  coachType: string;
  massKg: number;
  lengthMeters: number;
  maxServiceBrakeForceN: number;
  doorCountPerSide: number;
  dataStatus: DataStatus;
}

export interface SignalRecord {
  signalId: string;
  trackEdgeId: string;
  offsetMeters: number;
  aspectModel: string;
  defaultState: 'STOP' | 'CAUTION' | 'PROCEED' | 'UNKNOWN';
  dataStatus: DataStatus;
}

export interface JunctionRecord {
  junctionId: string;
  stationCode: string;
  connectedEdgeIds: string[];
  conflictZoneRadiusMeters: number;
  dataStatus: DataStatus;
}

export interface ScenarioRecord {
  scenarioId: string;
  title: string;
  routeId: string;
  trainNumber: string;
  mode: string;
  startTime: string;
  weather: string;
  trafficDensity: string;
  difficulty: string;
  simulatedAiTrafficCount: number;
  dataStatus: DataStatus;
}

export interface AssetLibraryRecord {
  assetId: string;
  category: string;
  version: string;
  status: string;
  addressableKey: string;
  licenseNote: string;
}

export interface GameSessionCheckpoint {
  simulationTimeSec: number;
  currentEdgeId: string;
  distanceAlongEdgeMeters: number;
  speedMps: number;
  nextStopSequence: number;
  savedAt: string;
}

export interface GameSessionRecord {
  sessionId: string;
  userId: string;
  trainNumber: string;
  routeId: string;
  scenarioId: string;
  timetableVersionId: string;
  operatingDate: string;
  status: 'ACTIVE' | 'COMPLETED';
  missionId?: string;
  createdAt: string;
  lastCheckpoint: GameSessionCheckpoint | null;
}

export interface GameResultRecord {
  resultId: string;
  sessionId: string;
  userId: string;
  trainNumber: string;
  routeId: string;
  score: number;
  onTimeStops: number;
  totalStops: number;
  overspeedViolations: number;
  signalViolations: number;
  completedAt: string;
}
