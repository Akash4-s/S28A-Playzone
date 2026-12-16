export type PlatformSelection = 1 | 2 | 3 | 4 | 5;

export type SignalAspect = 'PROCEED' | 'PRELIM_CAUTION' | 'CAUTION' | 'FLASHING_YELLOW' | 'STOP';

export type SignalRole =
  | 'DISTANT'
  | 'HOME'
  | 'STARTER'
  | 'ADV_STARTER'
  | 'IBS'
  | 'JUNCTION'
  | 'SHUNT';

export type TrackLineId = 'UP' | 'DN' | 'LOOP_W' | 'LOOP_E1' | 'LOOP_E2' | 'SINGLE';

export type PointPosition = 'NORMAL' | 'REVERSE' | 'MISMATCH' | 'NONE';

export type RouteStatus = 'CLEAR_LOCKED' | 'CLEAR_MAIN' | 'OCCUPIED' | 'CONFLICT' | 'POINT_MISMATCH' | 'UNVERIFIED' | 'BLOCKED';

export interface BlockSectionState {
  blockId: string;
  name: string;
  trackId: TrackLineId;
  startMeters: number;
  endMeters: number;
  isSingleLine: boolean;
  isJunctionBlock: boolean;
  occupiedByTrainIds: string[];
  lockedForDirection: 1 | -1 | null;
  obstructed: boolean;
  obstructionReason: string | null;
}

export interface RailwaySignalState {
  id: string;
  role: SignalRole;
  trackId: TrackLineId;
  direction: 1 | -1;
  distanceMeters: number;
  protectedBlockId: string;
  nextBlockId: string | null;
  nextSignalId: string | null;
  stationCode: string | null;
  aspect: SignalAspect;
  lamps: {
    red: boolean;
    yellow: boolean;
    yellowTop: boolean;
    green: boolean;
    flashing: boolean;
    routeFeather: boolean;
  };
  routeLocked: boolean;
  routeStatus: RouteStatus;
  pointPosition: PointPosition;
  approachingTrainId: string | null;
  currentBlockOccupancy: string;
  nextBlockStatus: string;
  reason: string;
}

export interface SignalInspectionSnapshot {
  regime: 'IR_4_ASPECT_MACLS' | 'IR_3_ASPECT_MACLS' | 'TWO_ASPECT_ABSOLUTE';
  activeSignal: RailwaySignalState;
  upcomingSignals: RailwaySignalState[];
  occupiedBlocksCount: number;
  totalBlocksCount: number;
  lastUpdatedAtSec: number;
}

export type CollisionWarningLevel = 0 | 1 | 2 | 3 | 4;

export interface CollisionWarningStatus {
  level: CollisionWarningLevel;
  label: string;
  instruction: string;
  obstacleKind: 'NONE' | 'RED_SIGNAL' | 'YELLOW_SIGNAL' | 'TRAIN_AHEAD' | 'ONCOMING_CONFLICT' | 'JUNCTION' | 'BUFFER';
  distanceToObstacleM: number | null;
  relativeSpeedMps: number;
  serviceStoppingDistanceM: number;
  emergencyStoppingDistanceM: number;
  estimatedStoppingTimeSec: number;
  emergencyCanPrevent: boolean;
}
