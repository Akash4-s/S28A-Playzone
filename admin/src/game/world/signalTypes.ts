export type PlatformSelection = 1 | 2 | 3 | 4 | 5;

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
