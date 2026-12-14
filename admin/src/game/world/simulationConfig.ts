/**
 * Central Railway Simulation Configuration (`SimulationConfig`).
 * Configurable parameters equivalent to physics / signalling ScriptableObjects:
 * locomotive traction, braking deceleration, driver reaction delay, warning thresholds,
 * and simplified 3-Aspect MACLS signalling rules.
 */
export interface BrakingConfig {
  reactionDelaySec: number;
  serviceBrakeSafetyMarginM: number;
  emergencyBrakeClearMarginM: number;
  redSignalBufferM: number;
  cautionRecommendedSpeedKmh: number;
}

export interface SignalRulesConfig {
  /** Simplified Indian Railways 3-Aspect Multiple-Aspect Colour Light Signalling (MACLS):
   * - PROCEED (Green): Track block & turnout route ahead are clear.
   * - CAUTION (Yellow): Next block/turnout restricted, TSR active, or train 1–2 blocks ahead; reduce to <= 55 km/h.
   * - STOP (Red): Occupied track ahead or route locked/blocked; train must halt cleanly before signal.
   */
  redOccupancyThresholdM: number;
  yellowOccupancyThresholdM: number;
  turnoutCautionWindowM: number;
  blockSpacingM: number;
}

export interface CoachPhysicsConfig {
  bogieHalfWheelbaseM: number;
  wheelRadiusM: number;
  maxCouplerSlackM: number;
  couplerStiffness: number;
  couplerDamping: number;
  curveBankFactor: number;
}

export interface RailwaySimulationConfig {
  braking: BrakingConfig;
  signals: SignalRulesConfig;
  coaches: CoachPhysicsConfig;
}

export const DEFAULT_SIM_CONFIG: RailwaySimulationConfig = {
  braking: {
    reactionDelaySec: 1.2,
    serviceBrakeSafetyMarginM: 45,
    emergencyBrakeClearMarginM: 12,
    redSignalBufferM: 120,
    cautionRecommendedSpeedKmh: 55,
  },
  signals: {
    redOccupancyThresholdM: 900,
    yellowOccupancyThresholdM: 1850,
    turnoutCautionWindowM: 900,
    blockSpacingM: 2000,
  },
  coaches: {
    bogieHalfWheelbaseM: 7.6,
    wheelRadiusM: 0.45,
    maxCouplerSlackM: 0.28,
    couplerStiffness: 18,
    couplerDamping: 7.5,
    curveBankFactor: 0.45,
  },
};
