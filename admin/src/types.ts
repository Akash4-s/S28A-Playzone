export interface DashboardResponse {
  counts: {
    trains: number;
    routes: number;
    stations: number;
    trackEdges: number;
    assets: number;
    timetableVersions: number;
    pendingVerification: number;
  };
  storageMode: string;
}

export interface TrainStop {
  sequence: number;
  stationCode: string;
  arrival: string | null;
  departure: string | null;
  dayOffset: number;
  distanceFromOriginKm: number;
  haltMinutes: number;
  platformAssignment: {
    value: string | null;
    status: string;
  };
}

export interface TimetableResponse {
  trainNumber: string;
  officialName: string;
  requestedDate: string;
  datasetVersion: string;
  effectiveFrom: string;
  timezone: string;
  status: string;
  totalDistanceKm: number;
  durationMinutes: number;
  sourceReference: string;
  stops: TrainStop[];
}

export interface RouteGraphResponse {
  routeId: string;
  version: string;
  nodeCount: number;
  edgeCount: number;
  edges: Array<{
    edgeId: string;
    startNodeId: string;
    endNodeId: string;
    lengthMeters: number;
    maxSpeedKmh: number;
    gradientPerMille: number;
    confidenceScore: number;
    dataStatus: string;
  }>;
  signals: Array<{
    signalId: string;
    trackEdgeId: string;
    offsetMeters: number;
    defaultState: string;
  }>;
}

export interface VerificationQueueResponse {
  trains: Array<{ trainNumber: string; officialName: string; dataStatus: string }>;
  stations: Array<{
    stationCode: string;
    officialName: string;
    platformCount: number | null;
    stationCategory: string;
    dataStatus: string;
  }>;
  timetableVersions: Array<{
    timetableVersionId: string;
    trainNumber: string;
    effectiveFrom: string;
    status: string;
  }>;
}

export interface ImportTimetableResponse {
  stage: string;
  acceptedForReview: boolean;
  timetableVersion?: {
    timetableVersionId: string;
    trainNumber: string;
    effectiveFrom: string;
    status: string;
  };
  issues: Array<{
    code: string;
    severity: string;
    message: string;
    sequence?: number;
    stationCode?: string;
  }>;
  diff: Array<{
    sequence: number;
    stationCode: string;
    change: string;
  }>;
}

export interface TrainSummary {
  trainNumber: string;
  officialName: string;
  category: string;
  sourceStationCode: string;
  destinationStationCode: string;
  dataStatus: string;
}

export interface VehicleSpec {
  assetId: string;
  massKg: number;
  lengthMeters: number;
  maxTractiveEffortN: number;
  maxPowerW: number;
  maxServiceBrakeForceN: number;
  maxEmergencyBrakeForceN?: number;
  maxDesignSpeedKmh?: number;
  rollingResistanceCoeff?: number;
  aeroDragCoeff?: number;
}

export interface TrainFormationResponse {
  formationId: string;
  trainNumber: string;
  verificationStatus: string;
  vehicles: Array<{
    sequence: number;
    assetId: string;
    role: string;
    spec: VehicleSpec | null;
  }>;
}

export interface ScenarioItem {
  scenarioId: string;
  title: string;
  routeId: string;
  trainNumber: string;
  startTime: string;
  weather: string;
  trafficDensity: string;
  difficulty: string;
  simulatedAiTrafficCount: number;
}

export interface GameSessionRecord {
  sessionId: string;
  userId: string;
  trainNumber: string;
  routeId: string;
  scenarioId: string;
  status: string;
}

export interface GameResultRecord {
  resultId: string;
  sessionId: string;
  trainNumber: string;
  score: number;
  onTimeStops: number;
  totalStops: number;
  overspeedViolations: number;
  signalViolations: number;
  completedAt: string;
}

export interface StationMeta {
  stationCode: string;
  name: string;
  state: string;
  zone: string;
  latitude: number | null;
  longitude: number | null;
  platformCount: number;
  platformCountSource: 'WIKIDATA' | 'ESTIMATED_FROM_TRAFFIC';
}

export interface IndiaTrainItem {
  trainNumber: string;
  name: string;
  type: string;
  zone: string;
  boardingTime?: string;
  arrivalTime?: string;
  durationMinutes?: number;
  distanceKm: number;
  halts?: number;
  dayOffset?: number;
}

export interface IndiaJourney {
  train: { trainNumber: string; officialName: string; type: string; zone: string };
  routeId: string;
  boardingStation: StationMeta;
  destinationStation: StationMeta;
  startTimeHhMm: string;
  timetable: TimetableResponse;
  graph: RouteGraphResponse;
  formation: TrainFormationResponse;
  stations: Record<string, StationMeta>;
}
