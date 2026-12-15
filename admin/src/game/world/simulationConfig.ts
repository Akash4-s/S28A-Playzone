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

export type SignallingRegime = 'IR_4_ASPECT_MACLS' | 'IR_3_ASPECT_MACLS' | 'TWO_ASPECT_ABSOLUTE';

export interface SignalRulesConfig {
  /** Configurable signalling regime:
   * - IR_4_ASPECT_MACLS: Red, Yellow, Double Yellow (preliminary caution), Flashing Yellow (turnout), Green.
   * - IR_3_ASPECT_MACLS: Red, Yellow, Green.
   * - TWO_ASPECT_ABSOLUTE: Red, Green (home/starter absolute block).
   */
  regime: SignallingRegime;
  supportDoubleYellow: boolean;
  supportFlashingYellow: boolean;
  blockSpacingM: number;
  overlapClearanceM: number;
  redOccupancyThresholdM: number;
  yellowOccupancyThresholdM: number;
  turnoutCautionWindowM: number;
  cautionSpeedKmh: number;
  prelimCautionSpeedKmh: number;
  flashingYellowTurnoutSpeedKmh: number;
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
    regime: 'IR_4_ASPECT_MACLS',
    supportDoubleYellow: true,
    supportFlashingYellow: true,
    blockSpacingM: 1200,
    overlapClearanceM: 120,
    redOccupancyThresholdM: 900,
    yellowOccupancyThresholdM: 1850,
    turnoutCautionWindowM: 900,
    cautionSpeedKmh: 55,
    prelimCautionSpeedKmh: 85,
    flashingYellowTurnoutSpeedKmh: 30,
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
