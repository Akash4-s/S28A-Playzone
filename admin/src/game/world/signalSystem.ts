import type { AiTrainEntity, SignalAspect } from '../simulation';
import { DEFAULT_SIM_CONFIG, type RailwaySimulationConfig } from './simulationConfig';
import type { CollisionWarningStatus } from './signalTypes';

export interface SignalEvaluationInput {
  distanceMeters: number;
  visualDistanceMeters: number;
  velocityMps: number;
  gradientPerMille: number;
  postedSpeedLimitKmh: number;
  temporarySpeedLimitKmh: number | null;
  trackChangeDistanceMeters: number | null;
  activeCrossingOpenDistM: number | null;
  nextStopDistanceMeters: number | null;
  currentEdgeDistIntoMeters: number;
  routeScale: number;
  totalMassKg: number;
  maxServiceBrakeN: number;
  maxEmergencyBrakeN: number;
  rollingCoeff: number;
  aiTrains: AiTrainEntity[];
  sharedTrackObstacleDistM: number | null;
}

export interface SignalAndWarningResult {
  aspect: SignalAspect;
  signalDistanceMeters: number;
  instruction: string;
  targetSpeedKmh: number;
  occupiedAheadMeters: number | null;
  relativeApproachSpeedMps: number;
  warning: CollisionWarningStatus;
}

/**
 * Computes exact physical stopping distance in metres using consistent SI units (m/s, s, m):
 *   Stopping Distance = v * t_react + v^2 / (2 * a_eff)
 */
export function computeBrakingMetrics(
  speedMps: number,
  brakeForceN: number,
  massKg: number,
  gradientPerMille: number,
  rollingCoeff: number,
  reactionDelaySec: number,
): { stoppingDistanceM: number; decelMps2: number; stoppingTimeSec: number } {
  const v = Math.max(0, speedMps);
  const gGrade = 9.80665 * (gradientPerMille / 1000);
  const decelMps2 = Math.max(0.25, brakeForceN / Math.max(1000, massKg) + rollingCoeff * 9.80665 + gGrade);
  const stoppingDistanceM = v <= 0.05 ? 0 : v * reactionDelaySec + (v * v) / (2 * decelMps2);
  const stoppingTimeSec = v <= 0.05 ? 0 : reactionDelaySec + v / decelMps2;
  return { stoppingDistanceM, decelMps2, stoppingTimeSec };
}

/**
 * Combined `BlockOccupancyManager`, `SignalAspectController`, `RailwaySignalManager`,
 * `TrainBrakingSystem`, and 4-Tier `CollisionWarningSystem`.
 */
export class RailwaySignalAndWarningController {
  constructor(public readonly config: RailwaySimulationConfig = DEFAULT_SIM_CONFIG) {}

  public evaluate(input: SignalEvaluationInput): SignalAndWarningResult {
    const cfg = this.config;
    const scale = Math.max(1, input.routeScale);

    // 1. BlockOccupancyManager: find closest train or shared-route obstacle ahead on connected route
    const sameDirAhead = input.aiTrains
      .filter((a) => a.direction === 1 && a.distanceMeters > input.distanceMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)[0];

    const aiGapVisual = sameDirAhead ? (sameDirAhead.distanceMeters - input.distanceMeters) / scale : 99999;
    const sharedGap = input.sharedTrackObstacleDistM ?? 99999;
    const crossingGap = input.activeCrossingOpenDistM ?? 99999;

    const closestTrainDistM = Math.min(aiGapVisual, sharedGap);
    const occupiedAheadMeters = closestTrainDistM < 6000 ? closestTrainDistM : null;
    const relativeApproachSpeedMps =
      aiGapVisual <= sharedGap && sameDirAhead
        ? Math.max(0, input.velocityMps - sameDirAhead.speedMps / scale)
        : input.velocityMps;

    // 2. SignalAspectController (3-aspect Indian Railways MACLS rules)
    let aspect: SignalAspect = 'PROCEED';
    let signalDistanceMeters = Math.max(150, cfg.signals.blockSpacingM - (input.currentEdgeDistIntoMeters % cfg.signals.blockSpacingM));
    let instruction = `Proceed up to ${Math.round(input.postedSpeedLimitKmh)} km/h`;
    let targetSpeedKmh = input.postedSpeedLimitKmh;

    const redStopDist = Math.min(aiGapVisual, sharedGap);
    if (redStopDist < cfg.signals.redOccupancyThresholdM || crossingGap < 260) {
      aspect = 'STOP';
      signalDistanceMeters = Math.max(
        25,
        Math.min(redStopDist - cfg.braking.redSignalBufferM, crossingGap - 45),
      );
      targetSpeedKmh = 0;
      instruction = crossingGap < 260 ? 'STOP: Level crossing not closed' : 'STOP DEAD before Red signal';
    } else if (
      redStopDist < cfg.signals.yellowOccupancyThresholdM ||
      input.temporarySpeedLimitKmh !== null ||
      (input.trackChangeDistanceMeters !== null && input.trackChangeDistanceMeters < cfg.signals.turnoutCautionWindowM) ||
      (input.nextStopDistanceMeters !== null && input.nextStopDistanceMeters < 1100 && input.nextStopDistanceMeters > 20)
    ) {
      aspect = 'CAUTION';
      const cand = [
        redStopDist < cfg.signals.yellowOccupancyThresholdM ? redStopDist - cfg.signals.redOccupancyThresholdM : 99999,
        input.trackChangeDistanceMeters ?? 99999,
        input.nextStopDistanceMeters ?? 99999,
      ];
      signalDistanceMeters = Math.max(85, Math.min(...cand));
      targetSpeedKmh = Math.min(input.postedSpeedLimitKmh, cfg.braking.cautionRecommendedSpeedKmh);
      instruction =
        input.trackChangeDistanceMeters !== null && input.trackChangeDistanceMeters < 900
          ? `Turnout ahead: slow to ${Math.min(30, targetSpeedKmh)} km/h`
          : `Prepare to stop: keep <= ${Math.round(targetSpeedKmh)} km/h`;
    }

    // 3. TrainBrakingSystem + 4-Level CollisionWarningSystem along connected track route
    const svc = computeBrakingMetrics(
      input.velocityMps,
      input.maxServiceBrakeN,
      input.totalMassKg,
      input.gradientPerMille,
      input.rollingCoeff,
      cfg.braking.reactionDelaySec,
    );
    const emg = computeBrakingMetrics(
      input.velocityMps,
      input.maxEmergencyBrakeN,
      input.totalMassKg,
      input.gradientPerMille,
      input.rollingCoeff,
      0.4, // Emergency brake reaction is immediate mechanical/valve dump
    );

    // Determine primary hazard obstacle along connected route
    let obstacleKind: CollisionWarningStatus['obstacleKind'] = 'NONE';
    let distToHazard: number | null = null;
    if (sharedGap < aiGapVisual && sharedGap < 2500) {
      obstacleKind = 'ONCOMING_CONFLICT';
      distToHazard = sharedGap;
    } else if (aiGapVisual < 2800) {
      obstacleKind = 'TRAIN_AHEAD';
      distToHazard = Math.max(0, aiGapVisual - 25);
    } else if (aspect === 'STOP') {
      obstacleKind = 'RED_SIGNAL';
      distToHazard = signalDistanceMeters;
    } else if (aspect === 'CAUTION') {
      obstacleKind = input.trackChangeDistanceMeters !== null && input.trackChangeDistanceMeters < 900 ? 'JUNCTION' : 'YELLOW_SIGNAL';
      distToHazard = signalDistanceMeters;
    }

    let warning: CollisionWarningStatus = {
      level: 0,
      label: 'CLEAR',
      instruction: 'Connected route ahead is clear',
      obstacleKind,
      distanceToObstacleM: distToHazard,
      relativeSpeedMps: relativeApproachSpeedMps,
      serviceStoppingDistanceM: svc.stoppingDistanceM,
      emergencyStoppingDistanceM: emg.stoppingDistanceM,
      estimatedStoppingTimeSec: svc.stoppingTimeSec,
      emergencyCanPrevent: true,
    };

    const closingSpeed = Math.max(input.velocityMps, relativeApproachSpeedMps);
    const moving = input.velocityMps > 0.6;

    if (distToHazard !== null && moving) {
      const rem = distToHazard;
      const hazardKinds: ReadonlyArray<CollisionWarningStatus['obstacleKind']> = [
        'TRAIN_AHEAD',
        'ONCOMING_CONFLICT',
        'RED_SIGNAL',
        'BUFFER',
      ];
      const isActualCollisionHazard = hazardKinds.includes(obstacleKind);

      if (isActualCollisionHazard && emg.stoppingDistanceM + cfg.braking.emergencyBrakeClearMarginM > rem && closingSpeed > 2) {
        // LEVEL 4: Collision risk exceeds Emergency Braking distance
        warning = {
          ...warning,
          level: 4,
          label: 'COLLISION UNAVOIDABLE RISK',
          instruction: `E-Brake distance (${Math.round(emg.stoppingDistanceM)}m) exceeds ${Math.round(rem)}m! Maximum braking active!`,
          emergencyCanPrevent: false,
        };
      } else if (
        isActualCollisionHazard &&
        svc.stoppingDistanceM + cfg.braking.serviceBrakeSafetyMarginM > rem &&
        emg.stoppingDistanceM <= rem &&
        closingSpeed > 1.5
      ) {
        // LEVEL 3: Imminent collision risk — Emergency Brake can still stop in time!
        warning = {
          ...warning,
          level: 3,
          label: 'EMERGENCY BRAKE AVAILABLE',
          instruction: `Apply E-BRAKE (Space)! Stops in ${Math.round(emg.stoppingDistanceM)}m (${Math.round(rem)}m left)`,
          emergencyCanPrevent: true,
        };
      } else if (isActualCollisionHazard && svc.stoppingDistanceM + 160 > rem && closingSpeed > 1.2) {
        // LEVEL 2: Brake warning — normal service brake needed
        warning = {
          ...warning,
          level: 2,
          label: 'BRAKE WARNING',
          instruction: `Apply Service Brake (X) · Stopping dist ${Math.round(svc.stoppingDistanceM)}m for ${Math.round(rem)}m`,
          emergencyCanPrevent: true,
        };
      } else if (aspect === 'CAUTION' || aspect === 'STOP') {
        // LEVEL 1: Caution
        warning = {
          ...warning,
          level: 1,
          label: 'CAUTION',
          instruction: `${instruction} (${Math.round(rem)}m)`,
          emergencyCanPrevent: true,
        };
      }
    } else if (aspect === 'STOP' || aspect === 'CAUTION') {
      warning = {
        ...warning,
        level: 1,
        label: aspect === 'STOP' ? 'HOLD / RED SIGNAL' : 'CAUTION',
        instruction,
        emergencyCanPrevent: true,
      };
    }

    return {
      aspect,
      signalDistanceMeters,
      instruction,
      targetSpeedKmh,
      occupiedAheadMeters,
      relativeApproachSpeedMps,
      warning,
    };
  }
}
