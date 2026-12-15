import { DEFAULT_SIM_CONFIG, type RailwaySimulationConfig, type SignallingRegime } from './simulationConfig';
import type {
  BlockSectionState,
  CollisionWarningStatus,
  PlatformSelection,
  PointPosition,
  RailwaySignalState,
  RouteStatus,
  SignalAspect,
  SignalInspectionSnapshot,
  SignalRole,
  TrackLineId,
} from './signalTypes';
import { TrackNetworkManager, trackNetworkManager } from './trackNetwork';

export interface StopAnchor {
  stationCode: string;
  stationName?: string;
  distanceMeters: number;
  platform: PlatformSelection;
  scheduledStop: boolean;
}

export interface SingleLineRange {
  id: string;
  name: string;
  startMeters: number;
  endMeters: number;
}

export interface TrackedTrainSnapshot {
  id: string;
  name: string;
  trackId: TrackLineId;
  /** Physical direction the train is travelling along route km (+1 forward UP, -1 backward/DN). */
  direction: 1 | -1;
  /** Leading front position in route metres. */
  headMeters: number;
  /** Trailing rear position in route metres. */
  tailMeters: number;
  speedMps: number;
  lengthMeters: number;
  targetPlatform?: PlatformSelection;
  /** Simulation timestamp (sec) when position was last sampled, used for fail-safe staleness check. */
  timestampSec: number;
}

export interface SignalEvaluationInput {
  simTimeSec: number;
  distanceMeters: number;
  visualDistanceMeters: number;
  velocityMps: number;
  travelDirection: 1 | -1;
  playerTrackId: TrackLineId;
  playerLengthMeters: number;
  playerTargetPlatform: PlatformSelection;
  nextStopStationCode: string | null;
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
  trains: TrackedTrainSnapshot[];
  sharedTrackObstacleDistM?: number | null;
  obstructedBlockIds?: string[];
  pointMismatchStationCodes?: string[];
  doorsOpen?: boolean;
  forceDirty?: boolean;
}

export interface SignalAndWarningResult {
  aspect: SignalAspect;
  signalDistanceMeters: number;
  instruction: string;
  targetSpeedKmh: number;
  occupiedAheadMeters: number | null;
  relativeApproachSpeedMps: number;
  inspection: SignalInspectionSnapshot;
  aiSignals: Record<string, { aspect: SignalAspect; stopDistanceM: number | null; reason: string }>;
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
 * Manages discrete track block sections across UP, DN, loops, and single-line corridors.
 * Accurately tracks multi-block occupancy by full train length (head-to-tail) and direction locking.
 */
export class BlockOccupancyManager {
  public readonly blocks: BlockSectionState[] = [];
  private readonly blockMap = new Map<string, BlockSectionState>();

  constructor(
    public readonly totalRouteMeters: number,
    private readonly stops: StopAnchor[],
    private readonly singleLineRanges: SingleLineRange[],
    private readonly blockSpacingM: number,
  ) {
    this.buildTopology();
  }

  private isInSingleLine(m: number): SingleLineRange | undefined {
    return this.singleLineRanges.find((r) => m >= r.startMeters && m < r.endMeters);
  }

  private addBlock(b: BlockSectionState): void {
    this.blocks.push(b);
    this.blockMap.set(b.blockId, b);
  }

  private buildTopology(): void {
    this.blocks.length = 0;
    this.blockMap.clear();

    const maxM = Math.max(2400, this.totalRouteMeters);
    // Split open lines into consistent block sections + station yard interlocking blocks
    const breakpoints = new Set<number>([0, maxM]);
    for (const s of this.stops) {
      const m = Math.max(0, Math.min(maxM, s.distanceMeters));
      if (m - 440 > 0) breakpoints.add(Math.round(m - 440)); // Home entry
      if (m + 80 > 0 && m + 80 < maxM) breakpoints.add(Math.round(m + 80)); // Starter exit
      if (m + 380 > 0 && m + 380 < maxM) breakpoints.add(Math.round(m + 380)); // Adv starter
    }
    for (const sl of this.singleLineRanges) {
      breakpoints.add(Math.max(0, Math.round(sl.startMeters)));
      breakpoints.add(Math.min(maxM, Math.round(sl.endMeters)));
    }

    const sortedBase = [...breakpoints].sort((a, b) => a - b);
    const cuts: number[] = [];
    for (let i = 0; i < sortedBase.length - 1; i++) {
      const a = sortedBase[i];
      const b = sortedBase[i + 1];
      cuts.push(a);
      const span = b - a;
      // Use wider physical route block steps so compressed 10x corridors map to ~1.2km visual blocks
      const step = span > 10000 ? Math.max(4000, this.blockSpacingM * 4) : Math.max(450, this.blockSpacingM);
      if (span > step * 1.35) {
        const count = Math.max(2, Math.round(span / step));
        for (let k = 1; k < count; k++) {
          cuts.push(Math.round(a + (span * k) / count));
        }
      }
    }
    cuts.push(maxM);

    let seq = 0;
    for (let i = 0; i < cuts.length - 1; i++) {
      const sM = cuts[i];
      const eM = cuts[i + 1];
      if (eM - sM < 40) continue;
      const mid = (sM + eM) * 0.5;
      const sl = this.isInSingleLine(mid);
      const nearStop = this.stops.find((st) => Math.abs(mid - st.distanceMeters) < 460);
      const tag = String(++seq).padStart(3, '0');

      if (sl) {
        this.addBlock({
          blockId: `BLK_SINGLE_${tag}`,
          name: `${sl.name} Single-Line Section`,
          trackId: 'SINGLE',
          startMeters: sM,
          endMeters: eM,
          isSingleLine: true,
          isJunctionBlock: Boolean(nearStop),
          occupiedByTrainIds: [],
          lockedForDirection: null,
          obstructed: false,
          obstructionReason: null,
        });
      } else {
        this.addBlock({
          blockId: `BLK_UP_${tag}`,
          name: nearStop ? `${nearStop.stationCode} UP Main Block` : `UP Block ${tag}`,
          trackId: 'UP',
          startMeters: sM,
          endMeters: eM,
          isSingleLine: false,
          isJunctionBlock: Boolean(nearStop),
          occupiedByTrainIds: [],
          lockedForDirection: null,
          obstructed: false,
          obstructionReason: null,
        });
        this.addBlock({
          blockId: `BLK_DN_${tag}`,
          name: nearStop ? `${nearStop.stationCode} DN Main Block` : `DN Block ${tag}`,
          trackId: 'DN',
          startMeters: sM,
          endMeters: eM,
          isSingleLine: false,
          isJunctionBlock: Boolean(nearStop),
          occupiedByTrainIds: [],
          lockedForDirection: null,
          obstructed: false,
          obstructionReason: null,
        });
      }
    }

    // Dedicated station loop blocks for platforms off the mainline
    for (const st of this.stops) {
      const sM = Math.max(0, st.distanceMeters - 360);
      const eM = Math.min(maxM, st.distanceMeters + 220);
      for (const loopId of ['LOOP_W', 'LOOP_E1', 'LOOP_E2'] as const) {
        this.addBlock({
          blockId: `BLK_${st.stationCode}_${loopId}`,
          name: `${st.stationCode} ${loopId}`,
          trackId: loopId,
          startMeters: sM,
          endMeters: eM,
          isSingleLine: false,
          isJunctionBlock: true,
          occupiedByTrainIds: [],
          lockedForDirection: null,
          obstructed: false,
          obstructionReason: null,
        });
      }
    }
  }

  public getBlock(id: string | null): BlockSectionState | undefined {
    return id ? this.blockMap.get(id) : undefined;
  }

  public blocksForTrack(trackId: TrackLineId): BlockSectionState[] {
    return this.blocks.filter((b) => b.trackId === trackId || b.trackId === 'SINGLE');
  }

  public updateOccupancy(
    trains: TrackedTrainSnapshot[],
    obstructedBlockIds: Set<string>,
    crossingBlockDistM: number | null,
    simTimeSec: number,
  ): { hasStaleData: boolean; staleTrainIds: string[] } {
    const staleTrainIds: string[] = [];

    for (const b of this.blocks) {
      b.occupiedByTrainIds.length = 0;
      b.lockedForDirection = null;
      b.obstructed = obstructedBlockIds.has(b.blockId);
      b.obstructionReason = b.obstructed ? 'Track obstruction / maintenance block' : null;
    }

    for (const tr of trains) {
      if (Math.abs(simTimeSec - tr.timestampSec) > 5.0) {
        staleTrainIds.push(tr.id);
      }
      const minM = Math.min(tr.headMeters, tr.tailMeters);
      const maxM = Math.max(tr.headMeters, tr.tailMeters);

      for (const b of this.blocks) {
        if (b.endMeters < minM || b.startMeters > maxM) continue;
        // Single-line block catches trains regardless of whether they came from UP or DN
        const sameTrack = b.trackId === 'SINGLE' || b.trackId === tr.trackId;
        if (!sameTrack) continue;
        b.occupiedByTrainIds.push(tr.id);
        if (b.isSingleLine && b.lockedForDirection === null) {
          b.lockedForDirection = tr.direction;
        }
      }

      // Single-line token reservation when a moving train approaches entry within 1400m
      if (tr.speedMps > 0.2) {
        for (const b of this.blocks) {
          if (!b.isSingleLine) continue;
          const distToEntry =
            tr.direction === 1 ? b.startMeters - tr.headMeters : tr.headMeters - b.endMeters;
          if (distToEntry >= 0 && distToEntry <= 1400 && b.lockedForDirection === null) {
            b.lockedForDirection = tr.direction;
          }
        }
      }
    }

    // Mark block containing an unclosed level crossing ahead of train (< 280m) as obstructed
    if (crossingBlockDistM !== null && crossingBlockDistM >= 0 && crossingBlockDistM < 280) {
      const player = trains.find((t) => t.id === 'PLAYER');
      if (player) {
        const crossM = player.headMeters + player.direction * crossingBlockDistM;
        for (const b of this.blocks) {
          if ((b.trackId === player.trackId || b.trackId === 'SINGLE') && crossM >= b.startMeters && crossM <= b.endMeters) {
            b.obstructed = true;
            b.obstructionReason = 'Level crossing barrier not closed';
          }
        }
      }
    }

    return { hasStaleData: staleTrainIds.length > 0, staleTrainIds };
  }
}

/**
 * Pure railway signal aspect calculator obeying fail-safe rules and multi-regime signalling.
 */
export class SignalAspectController {
  public static computeLamps(
    aspect: SignalAspect,
    routeFeather: boolean,
  ): RailwaySignalState['lamps'] {
    return {
      red: aspect === 'STOP',
      yellow: aspect === 'CAUTION' || aspect === 'PRELIM_CAUTION' || aspect === 'FLASHING_YELLOW',
      yellowTop: aspect === 'PRELIM_CAUTION',
      green: aspect === 'PROCEED',
      flashing: aspect === 'FLASHING_YELLOW',
      routeFeather,
    };
  }

  public static evaluateAspect(params: {
    signal: RailwaySignalState;
    protectedBlock: BlockSectionState | undefined;
    nextBlock: BlockSectionState | undefined;
    nextSignalAspect: SignalAspect | null;
    trains: TrackedTrainSnapshot[];
    approachingTrain: TrackedTrainSnapshot | null;
    routeValidation: {
      valid: boolean;
      pointPosition: PointPosition;
      routeLocked: boolean;
      reason?: string;
    };
    temporarySpeedLimitKmh: number | null;
    staleTelemetry: boolean;
    config: RailwaySimulationConfig;
  }): {
    aspect: SignalAspect;
    routeStatus: RouteStatus;
    pointPosition: PointPosition;
    routeLocked: boolean;
    reason: string;
  } {
    const {
      signal,
      protectedBlock,
      nextBlock,
      nextSignalAspect,
      trains,
      approachingTrain,
      routeValidation,
      temporarySpeedLimitKmh,
      staleTelemetry,
      config,
    } = params;
    const regime = config.signals.regime;

    // 1. Fail-safe: stale telemetry or missing block definition MUST hold RED
    if (staleTelemetry) {
      return {
        aspect: 'STOP',
        routeStatus: 'UNVERIFIED',
        pointPosition: routeValidation.pointPosition,
        routeLocked: false,
        reason: 'Fail-safe STOP: stale train position telemetry',
      };
    }

    if (!protectedBlock) {
      return {
        aspect: 'STOP',
        routeStatus: 'UNVERIFIED',
        pointPosition: 'MISMATCH',
        routeLocked: false,
        reason: `Fail-safe STOP: missing protected block (${signal.protectedBlockId})`,
      };
    }

    // 2. Junction point mismatch or unverified route MUST hold RED
    if (!routeValidation.valid || routeValidation.pointPosition === 'MISMATCH') {
      return {
        aspect: 'STOP',
        routeStatus: 'POINT_MISMATCH',
        pointPosition: 'MISMATCH',
        routeLocked: false,
        reason: routeValidation.reason ?? 'Fail-safe STOP: points misaligned or unverified route',
      };
    }

    // 3. Direct obstruction in protected block (LC barrier open, work possession, manual block)
    if (protectedBlock.obstructed) {
      return {
        aspect: 'STOP',
        routeStatus: 'BLOCKED',
        pointPosition: routeValidation.pointPosition,
        routeLocked: false,
        reason: protectedBlock.obstructionReason ?? `Block ${protectedBlock.blockId} obstructed`,
      };
    }

    // 4. Opposite direction lock or oncoming traffic conflict on single-line / shared crossover block
    if (
      protectedBlock.isSingleLine &&
      protectedBlock.lockedForDirection !== null &&
      protectedBlock.lockedForDirection !== signal.direction
    ) {
      return {
        aspect: 'STOP',
        routeStatus: 'CONFLICT',
        pointPosition: routeValidation.pointPosition,
        routeLocked: false,
        reason: `Single-line token held for opposite direction on ${protectedBlock.name}`,
      };
    }

    // Also block if an opposing train is actively entering or occupying the protected single-line block
    if (protectedBlock.isSingleLine) {
      const opposingEntering = trains.find(
        (t) =>
          t.direction !== signal.direction &&
          ((signal.direction === 1 && t.headMeters <= protectedBlock.endMeters + 600 && t.tailMeters >= protectedBlock.startMeters) ||
            (signal.direction === -1 && t.headMeters >= protectedBlock.startMeters - 600 && t.tailMeters <= protectedBlock.endMeters)),
      );
      if (opposingEntering) {
        return {
          aspect: 'STOP',
          routeStatus: 'CONFLICT',
          pointPosition: routeValidation.pointPosition,
          routeLocked: false,
          reason: `Head-on conflict prevented: ${opposingEntering.name} approaching single line`,
        };
      }
    }

    // 5. Block occupancy check (ignore only trains on parallel non-conflicting tracks — already isolated per trackId!)
    const blockers = protectedBlock.occupiedByTrainIds.filter((id) => {
      if (!approachingTrain || id !== approachingTrain.id) return true;
      // If the approaching train's head is behind this signal, it shouldn't block its own entry signal;
      // if it is ALREADY inside this protected block, keep protecting!
      return signal.direction === 1
        ? approachingTrain.headMeters > signal.distanceMeters + 5
        : approachingTrain.headMeters < signal.distanceMeters - 5;
    });

    if (blockers.length > 0) {
      return {
        aspect: 'STOP',
        routeStatus: 'OCCUPIED',
        pointPosition: routeValidation.pointPosition,
        routeLocked: false,
        reason: `Protected block ${protectedBlock.blockId} occupied by ${blockers.join(', ')}`,
      };
    }

    const baseRouteStatus: RouteStatus = routeValidation.routeLocked
      ? 'CLEAR_LOCKED'
      : routeValidation.pointPosition === 'REVERSE'
        ? 'CLEAR_LOCKED'
        : 'CLEAR_MAIN';

    // 6. Regime-specific aspect clearing
    if (regime === 'TWO_ASPECT_ABSOLUTE') {
      return {
        aspect: 'PROCEED',
        routeStatus: baseRouteStatus,
        pointPosition: routeValidation.pointPosition,
        routeLocked: routeValidation.routeLocked || routeValidation.pointPosition === 'REVERSE',
        reason: `2-Aspect Clear: ${protectedBlock.name} unoccupied`,
      };
    }

    // Junction diverging onto clear platform loop (Point = REVERSE)
    if (routeValidation.pointPosition === 'REVERSE' && signal.role === 'JUNCTION') {
      if (regime === 'IR_4_ASPECT_MACLS' && config.signals.supportFlashingYellow) {
        return {
          aspect: 'FLASHING_YELLOW',
          routeStatus: 'CLEAR_LOCKED',
          pointPosition: 'REVERSE',
          routeLocked: true,
          reason: `Diverging route locked onto loop track (<= ${config.signals.flashingYellowTurnoutSpeedKmh} km/h)`,
        };
      }
      return {
        aspect: 'CAUTION',
        routeStatus: 'CLEAR_LOCKED',
        pointPosition: 'REVERSE',
        routeLocked: true,
        reason: `Diverging route locked onto loop track (Caution <= 30 km/h)`,
      };
    }

    // Check next block & downstream signal aspect
    const nextOccupied =
      nextBlock !== undefined &&
      (nextBlock.occupiedByTrainIds.length > 0 ||
        nextBlock.obstructed ||
        (nextBlock.isSingleLine && nextBlock.lockedForDirection !== null && nextBlock.lockedForDirection !== signal.direction));

    if (nextSignalAspect === 'STOP' || nextOccupied) {
      return {
        aspect: 'CAUTION',
        routeStatus: baseRouteStatus,
        pointPosition: routeValidation.pointPosition,
        routeLocked: routeValidation.routeLocked,
        reason: nextOccupied && nextBlock
          ? `Next block ${nextBlock.blockId} occupied — prepare to stop at next signal`
          : 'Next signal at STOP — proceed with caution',
      };
    }

    if (temporarySpeedLimitKmh !== null && temporarySpeedLimitKmh <= 70) {
      return {
        aspect: 'CAUTION',
        routeStatus: baseRouteStatus,
        pointPosition: routeValidation.pointPosition,
        routeLocked: routeValidation.routeLocked,
        reason: `Temporary speed restriction (${temporarySpeedLimitKmh} km/h) active in section`,
      };
    }

    // 4-Aspect MACLS Double Yellow (Preliminary Caution when next signal is CAUTION / FLASHING_YELLOW)
    if (
      regime === 'IR_4_ASPECT_MACLS' &&
      config.signals.supportDoubleYellow &&
      (nextSignalAspect === 'CAUTION' || nextSignalAspect === 'FLASHING_YELLOW')
    ) {
      return {
        aspect: 'PRELIM_CAUTION',
        routeStatus: baseRouteStatus,
        pointPosition: routeValidation.pointPosition,
        routeLocked: routeValidation.routeLocked,
        reason: `Preliminary Caution (Double Yellow): next signal (${signal.nextSignalId ?? 'ahead'}) at Caution`,
      };
    }

    return {
      aspect: 'PROCEED',
      routeStatus: baseRouteStatus,
      pointPosition: routeValidation.pointPosition,
      routeLocked: routeValidation.routeLocked,
      reason: `Route clear (${protectedBlock.name}${nextBlock ? ` & ${nextBlock.blockId}` : ''} free)`,
    };
  }
}

interface CachedEvalKey {
  sigKey: string;
  simTimeSec: number;
  result: SignalAndWarningResult;
}

/**
 * Unified `BlockOccupancyManager`, `RailwaySignalManager`, `SignalAspectController`,
 * `TrainBrakingSystem`, and 4-Tier `CollisionWarningSystem`.
 */
export class RailwaySignalAndWarningController {
  public readonly occupancy: BlockOccupancyManager;
  public readonly signals: RailwaySignalState[] = [];
  private readonly upSignals: RailwaySignalState[] = [];
  private readonly dnSignals: RailwaySignalState[] = [];
  private readonly stopMap = new Map<string, StopAnchor>();
  private lastCache: CachedEvalKey | null = null;

  constructor(
    public config: RailwaySimulationConfig = {
      braking: { ...DEFAULT_SIM_CONFIG.braking },
      signals: { ...DEFAULT_SIM_CONFIG.signals },
      coaches: { ...DEFAULT_SIM_CONFIG.coaches },
    },
    public readonly trackNetwork: TrackNetworkManager = trackNetworkManager,
    totalRouteMeters = 120_000,
    stops: StopAnchor[] = [],
    singleLineRanges: SingleLineRange[] = [],
  ) {
    for (const s of stops) this.stopMap.set(s.stationCode, s);
    this.occupancy = new BlockOccupancyManager(totalRouteMeters, stops, singleLineRanges, config.signals.blockSpacingM);
    this.buildSignals(totalRouteMeters, stops, singleLineRanges);
  }

  /** Stations whose STARTER (departure) signals are held at danger while boarding / door operations are still in progress. */
  private departureHolds = new Set<string>();

  public setDepartureHolds(codes: string[]): void {
    const next = new Set(codes);
    const changed = next.size !== this.departureHolds.size || [...next].some((c) => !this.departureHolds.has(c));
    this.departureHolds = next;
    if (changed) this.lastCache = null;
  }

  public setSignallingRegime(regime: SignallingRegime): void {
    this.config.signals.regime = regime;
    this.config.signals.supportDoubleYellow = regime === 'IR_4_ASPECT_MACLS';
    this.config.signals.supportFlashingYellow = regime === 'IR_4_ASPECT_MACLS';
    this.lastCache = null;
  }

  public resetAll(): void {
    this.trackNetwork.clearAllLocks();
    this.lastCache = null;
  }

  private findBlockAt(trackId: TrackLineId, distM: number): BlockSectionState | undefined {
    const exact = this.occupancy.blocks.find(
      (b) => (b.trackId === trackId || b.trackId === 'SINGLE') && distM >= b.startMeters && distM < b.endMeters,
    );
    if (exact) return exact;
    return this.occupancy.blocks.find(
      (b) => (b.trackId === trackId || b.trackId === 'SINGLE') && Math.abs(distM - b.endMeters) < 5,
    );
  }

  private buildSignals(totalRouteMeters: number, stops: StopAnchor[], singleLineRanges: SingleLineRange[]): void {
    this.signals.length = 0;
    this.upSignals.length = 0;
    this.dnSignals.length = 0;

    const maxM = Math.max(2400, totalRouteMeters);
    const upRaw: Array<{ id: string; role: SignalRole; m: number; trackId: TrackLineId; stationCode: string | null }> = [];
    const dnRaw: Array<{ id: string; role: SignalRole; m: number; trackId: TrackLineId; stationCode: string | null }> = [];

    for (const st of stops) {
      const m = Math.max(0, Math.min(maxM, st.distanceMeters));
      const code = st.stationCode;
      if (m > 1100) {
        upRaw.push({ id: `SIG_${code}_UP_DIST`, role: 'DISTANT', m: m - 1020, trackId: 'UP', stationCode: code });
      }
      if (m > 480) {
        upRaw.push({ id: `SIG_${code}_UP_HOME`, role: 'JUNCTION', m: m - 445, trackId: 'UP', stationCode: code });
      }
      if (m + 80 < maxM) {
        upRaw.push({ id: `SIG_${code}_UP_STRT`, role: 'STARTER', m: m + 85, trackId: 'UP', stationCode: code });
      }
      if (m + 420 < maxM) {
        upRaw.push({ id: `SIG_${code}_UP_ADV`, role: 'ADV_STARTER', m: m + 420, trackId: 'UP', stationCode: code });
      }

      // Opposite direction signals (DN line & reversing UP backing protection)
      if (m + 460 < maxM) {
        dnRaw.push({ id: `SIG_${code}_DN_HOME`, role: 'HOME', m: m + 445, trackId: 'DN', stationCode: code });
      }
      if (m - 90 > 0) {
        dnRaw.push({ id: `SIG_${code}_DN_STRT`, role: 'STARTER', m: m - 85, trackId: 'DN', stationCode: code });
      }
    }

    // Add single-line entry signals protecting single-line corridors from both ends
    for (const sl of singleLineRanges) {
      upRaw.push({ id: `SIG_${sl.id}_ENT_UP`, role: 'HOME', m: Math.max(50, sl.startMeters - 20), trackId: 'UP', stationCode: null });
      dnRaw.push({ id: `SIG_${sl.id}_ENT_DN`, role: 'HOME', m: Math.min(maxM - 50, sl.endMeters + 20), trackId: 'UP', stationCode: null });
    }

    // Add Intermediate Block Signals (IBS) cleanly spaced along UP and DN blocks
    let ibsSeq = 0;
    for (const b of this.occupancy.blocks) {
      if (b.isJunctionBlock) continue;
      if (b.trackId === 'UP' && !upRaw.some((s) => Math.abs(s.m - b.startMeters) < 220)) {
        upRaw.push({
          id: `SIG_IBS_UP_${String(++ibsSeq).padStart(3, '0')}`,
          role: 'IBS',
          m: b.startMeters,
          trackId: b.trackId,
          stationCode: null,
        });
      }
      if (b.trackId === 'DN' && !dnRaw.some((s) => Math.abs(s.m - b.endMeters) < 220)) {
        dnRaw.push({
          id: `SIG_IBS_DN_${String(ibsSeq).padStart(3, '0')}`,
          role: 'IBS',
          m: b.endMeters,
          trackId: b.trackId,
          stationCode: null,
        });
      }
    }

    upRaw.sort((a, b) => a.m - b.m);
    dnRaw.sort((a, b) => b.m - a.m);

    const materialize = (
      arr: typeof upRaw,
      direction: 1 | -1,
      out: RailwaySignalState[],
    ) => {
      for (let i = 0; i < arr.length; i++) {
        const cur = arr[i];
        const next = arr[i + 1] ?? null;
        const probeM = cur.m + direction * 25;
        const protBlock = this.findBlockAt(cur.trackId, probeM);
        const nextBlock = next ? this.findBlockAt(next.trackId, next.m + direction * 25) : undefined;
        const sig: RailwaySignalState = {
          id: cur.id,
          role: cur.role,
          trackId: protBlock?.isSingleLine ? 'SINGLE' : cur.trackId,
          direction,
          distanceMeters: cur.m,
          protectedBlockId: protBlock?.blockId ?? `MISSING_${cur.id}`,
          nextBlockId: nextBlock?.blockId ?? null,
          nextSignalId: next?.id ?? null,
          stationCode: cur.stationCode,
          aspect: 'STOP',
          lamps: SignalAspectController.computeLamps('STOP', false),
          routeLocked: false,
          routeStatus: 'UNVERIFIED',
          pointPosition: 'NONE',
          approachingTrainId: null,
          currentBlockOccupancy: 'CLEAR',
          nextBlockStatus: 'UNKNOWN',
          reason: 'Initial fail-safe state',
        };
        out.push(sig);
        this.signals.push(sig);
      }
    };

    materialize(upRaw, 1, this.upSignals);
    materialize(dnRaw, -1, this.dnSignals);
  }

  private findClosestApproachingTrain(sig: RailwaySignalState, trains: TrackedTrainSnapshot[]): TrackedTrainSnapshot | null {
    let best: TrackedTrainSnapshot | null = null;
    let bestDist = Infinity;
    for (const t of trains) {
      if (t.direction !== sig.direction) continue;
      if (sig.trackId !== 'SINGLE' && t.trackId !== 'SINGLE' && t.trackId !== sig.trackId && !t.trackId.startsWith('LOOP')) {
        // Player on UP approaching station Junction signal for a loop still reads UP signal
        continue;
      }
      const distAhead = sig.direction === 1 ? sig.distanceMeters - t.headMeters : t.headMeters - sig.distanceMeters;
      if (distAhead >= -30 && distAhead < bestDist) {
        bestDist = distAhead;
        best = t;
      }
    }
    return best;
  }

  public evaluate(input: SignalEvaluationInput): SignalAndWarningResult {
    const cfg = this.config;
    const scale = Math.max(1, input.routeScale);

    // Performance: only recompute full block/signal graph if state changed meaningfully or > 0.12s elapsed
    const dirtyKey = [
      Math.round(input.distanceMeters / 2),
      input.travelDirection,
      input.playerTrackId,
      input.playerTargetPlatform,
      Math.round(input.velocityMps * 2),
      input.temporarySpeedLimitKmh ?? 'N',
      input.activeCrossingOpenDistM !== null ? Math.round(input.activeCrossingOpenDistM / 5) : 'C',
      input.sharedTrackObstacleDistM !== undefined && input.sharedTrackObstacleDistM !== null ? Math.round(input.sharedTrackObstacleDistM / 5) : 'S',
      (input.obstructedBlockIds ?? []).join(','),
      (input.pointMismatchStationCodes ?? []).join(','),
      input.trains.map((t) => `${t.id}:${Math.round(t.headMeters / 4)}:${t.direction}:${t.trackId}`).join('|'),
      cfg.signals.regime,
    ].join(';');

    if (
      !input.forceDirty &&
      this.lastCache &&
      this.lastCache.sigKey === dirtyKey &&
      Math.abs(input.simTimeSec - this.lastCache.simTimeSec) < 0.12
    ) {
      return this.lastCache.result;
    }

    const obstructedSet = new Set(input.obstructedBlockIds ?? []);
    if (input.pointMismatchStationCodes) {
      for (const stCode of input.pointMismatchStationCodes) {
        this.trackNetwork.setPointMismatch(stCode, true);
      }
    }

    // 1. Update block occupancy from ALL trains (player + same-dir AI + oncoming DN)
    const { hasStaleData } = this.occupancy.updateOccupancy(
      input.trains,
      obstructedSet,
      input.activeCrossingOpenDistM,
      input.simTimeSec,
    );

    const playerTrain = input.trains.find((t) => t.id === 'PLAYER') ?? null;

    // 2. Cascade-evaluate signals BACKWARD from downstream -> upstream so Double Yellow/Caution propagates cleanly!
    const evaluateChain = (chain: RailwaySignalState[]) => {
      for (let i = chain.length - 1; i >= 0; i--) {
        const sig = chain[i];
        const protBlock = this.occupancy.getBlock(sig.protectedBlockId);
        const nextBlock = this.occupancy.getBlock(sig.nextBlockId);
        const nextSig = i + 1 < chain.length ? chain[i + 1] : null;
        const approaching = this.findClosestApproachingTrain(sig, input.trains);

        let routeValidation: {
          valid: boolean;
          pointPosition: PointPosition;
          routeLocked: boolean;
          reason?: string;
        } = {
          valid: true,
          pointPosition: sig.role === 'JUNCTION' ? 'NORMAL' : 'NONE',
          routeLocked: false,
        };

        if (sig.stationCode && (sig.role === 'JUNCTION' || sig.role === 'HOME' || sig.role === 'STARTER')) {
          const targetPf: PlatformSelection =
            approaching?.id === 'PLAYER'
              ? input.playerTargetPlatform
              : approaching?.targetPlatform ?? this.stopMap.get(sig.stationCode)?.platform ?? 2;
          const v = this.trackNetwork.verifyJunctionRoute(sig.stationCode, targetPf);
          routeValidation = {
            valid: v.valid,
            pointPosition: sig.role === 'JUNCTION' ? v.pointPosition : v.valid ? 'NORMAL' : 'MISMATCH',
            routeLocked: v.routeLocked,
            reason: v.reason,
          };

          // Auto-lock route ahead of an approaching cleared train, release after tail passes exit!
          const distToSt = approaching
            ? Math.abs(approaching.headMeters - sig.distanceMeters)
            : 99999;
          if (v.valid && approaching && distToSt < 900 && (!protBlock || protBlock.occupiedByTrainIds.length === 0)) {
            this.trackNetwork.lockRoute(sig.stationCode, targetPf, approaching.id, sig.direction);
            routeValidation.routeLocked = true;
          }
        }

        const evalRes = SignalAspectController.evaluateAspect({
          signal: sig,
          protectedBlock: protBlock,
          nextBlock,
          nextSignalAspect: nextSig ? nextSig.aspect : null,
          trains: input.trains,
          approachingTrain: approaching,
          routeValidation,
          temporarySpeedLimitKmh:
            approaching?.id === 'PLAYER' ? input.temporarySpeedLimitKmh : null,
          staleTelemetry: hasStaleData,
          config: cfg,
        });

        sig.aspect = evalRes.aspect;
        const departureHeld = sig.role === 'STARTER' && !!sig.stationCode && this.departureHolds.has(sig.stationCode);
        if (departureHeld) sig.aspect = 'STOP';
        sig.routeStatus = evalRes.routeStatus;
        sig.pointPosition = evalRes.pointPosition;
        sig.routeLocked = evalRes.routeLocked;
        sig.approachingTrainId = approaching ? approaching.name : null;
        sig.currentBlockOccupancy = protBlock
          ? protBlock.occupiedByTrainIds.length > 0
            ? `OCCUPIED (${protBlock.occupiedByTrainIds.join(', ')})`
            : protBlock.obstructed
              ? 'OBSTRUCTED'
              : 'CLEAR'
          : 'UNAVAILABLE';
        sig.nextBlockStatus = nextBlock
          ? nextBlock.occupiedByTrainIds.length > 0
            ? `OCCUPIED (${nextBlock.occupiedByTrainIds.join(', ')})`
            : nextBlock.obstructed
              ? 'OBSTRUCTED'
              : 'CLEAR'
          : 'END OF CORRIDOR';
        sig.reason = departureHeld ? 'Departure signal held at danger — boarding in progress, wait for right-of-way' : evalRes.reason;
        sig.lamps = SignalAspectController.computeLamps(
          sig.aspect,
          sig.routeLocked && sig.pointPosition === 'REVERSE',
        );
      }
    };

    evaluateChain(this.upSignals);
    evaluateChain(this.dnSignals);

    // 3. Pick active signal ahead of the player in their ACTUAL travelDirection (+1 or -1)
    const dir = input.travelDirection;
    const activeChain = dir === 1 ? this.upSignals : this.dnSignals;
    let activeSig: RailwaySignalState | undefined = activeChain.find((s) =>
      dir === 1 ? s.distanceMeters > input.distanceMeters + 4 : s.distanceMeters < input.distanceMeters - 4,
    );

    // Fall back to synthetic fail-safe signal if beyond route ends or backing up on UP
    if (!activeSig) {
      const nearBlock = this.findBlockAt(input.playerTrackId, input.distanceMeters);
      activeSig = {
        id: dir === -1 ? 'SIG_REV_BACK_001' : 'SIG_TERM_END',
        role: dir === -1 ? 'SHUNT' : 'HOME',
        trackId: input.playerTrackId,
        direction: dir,
        distanceMeters: dir === -1 ? Math.max(0, input.distanceMeters - 450) : this.occupancy.totalRouteMeters,
        protectedBlockId: nearBlock?.blockId ?? 'BLK_END',
        nextBlockId: null,
        nextSignalId: null,
        stationCode: null,
        aspect: dir === -1 ? 'CAUTION' : 'STOP',
        lamps: SignalAspectController.computeLamps(dir === -1 ? 'CAUTION' : 'STOP', false),
        routeLocked: false,
        routeStatus: nearBlock && nearBlock.occupiedByTrainIds.filter((x) => x !== 'PLAYER').length > 0 ? 'OCCUPIED' : 'CLEAR_MAIN',
        pointPosition: 'NONE',
        approachingTrainId: 'PLAYER',
        currentBlockOccupancy: nearBlock?.occupiedByTrainIds.join(', ') || 'CLEAR',
        nextBlockStatus: 'END OF ROUTE',
        reason: dir === -1 ? 'Reversing movement under Shunt Caution (<= 25 km/h)' : 'Approaching terminal dead-end buffer',
      };
    }

    const activeIdx = activeChain.indexOf(activeSig);
    const upcomingSignals = activeIdx >= 0 ? activeChain.slice(activeIdx, activeIdx + 3) : [activeSig];

    // Convert route gap ahead to visual metres accurately
    const routeDistToActive = Math.max(15, Math.abs(activeSig.distanceMeters - input.distanceMeters));
    let signalDistanceMeters = Math.min(2400, routeDistToActive / scale);

    // Calculate nearest conflicting or same-track train gap ahead along connected route
    let closestTrainGapVisual = 99999;
    let closestTrainObj: TrackedTrainSnapshot | null = null;
    for (const tr of input.trains) {
      if (tr.id === 'PLAYER') continue;
      // Only consider trains sharing player's line OR inside the same single-line / crossover block!
      const playerBlk = this.findBlockAt(input.playerTrackId, input.distanceMeters);
      const trBlk = this.findBlockAt(tr.trackId, tr.headMeters);
      const sameLine =
        tr.trackId === input.playerTrackId ||
        tr.trackId === 'SINGLE' ||
        input.playerTrackId === 'SINGLE' ||
        (playerBlk?.isSingleLine && trBlk?.blockId === playerBlk.blockId);
      if (!sameLine) continue;

      const trNearestM = dir === 1 ? Math.min(tr.headMeters, tr.tailMeters) : Math.max(tr.headMeters, tr.tailMeters);
      const routeGap = dir === 1 ? trNearestM - input.distanceMeters : input.distanceMeters - trNearestM;
      if (routeGap > -10) {
        const visGap = Math.max(0, routeGap / scale);
        if (visGap < closestTrainGapVisual) {
          closestTrainGapVisual = visGap;
          closestTrainObj = tr;
        }
      }
    }

    // Pre-compute TrainBrakingSystem envelopes so signal clearing adapts to speed & guarantees E-Brake stopping margin!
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
      0.4,
    );

    const occupiedAheadMeters =
      Math.min(closestTrainGapVisual, input.sharedTrackObstacleDistM ?? 99999) < 6000
        ? Math.min(closestTrainGapVisual, input.sharedTrackObstacleDistM ?? 99999)
        : null;
    const relativeApproachSpeedMps = closestTrainObj
      ? closestTrainObj.direction === dir
        ? Math.max(0, input.velocityMps - closestTrainObj.speedMps / scale)
        : input.velocityMps + closestTrainObj.speedMps / scale
      : input.velocityMps;

    const sharedDist = input.sharedTrackObstacleDistM ?? 99999;
    const effectiveConflictDist = Math.min(closestTrainGapVisual, sharedDist);
    const oncomingClosingExtraM =
      sharedDist <= closestTrainGapVisual || (closestTrainObj && closestTrainObj.direction !== dir)
        ? 28 * Math.min(emg.stoppingTimeSec, 10) * 0.45
        : 0;
    // Guarantee Red triggers while remaining distance still exceeds E-brake stopping distance + 280m buffer!
    const dynamicRedDistM = Math.max(
      cfg.signals.redOccupancyThresholdM,
      emg.stoppingDistanceM + oncomingClosingExtraM + 280,
    );
    const dynamicYellowDistM = Math.max(
      cfg.signals.yellowOccupancyThresholdM,
      svc.stoppingDistanceM + dynamicRedDistM + 350,
    );

    // Escalate active signal to STOP / CAUTION if another train is ahead or approaching inside dynamic safe envelope
    if (effectiveConflictDist < dynamicRedDistM && activeSig.aspect !== 'STOP') {
      const conflictTrainName = closestTrainObj?.name ?? 'Approaching train on shared track';
      const emgStopTxt = `${Math.round(emg.stoppingDistanceM)}m E-stop`;
      activeSig = {
        ...activeSig,
        aspect: 'STOP',
        routeLocked: false,
        routeStatus: sharedDist <= closestTrainGapVisual ? 'CONFLICT' : 'OCCUPIED',
        currentBlockOccupancy: `OCCUPIED (${conflictTrainName})`,
        reason:
          sharedDist <= closestTrainGapVisual
            ? `Conflict ahead (${Math.round(sharedDist)}m) — STOP (${emgStopTxt} margin preserved)`
            : `Train ahead: ${conflictTrainName} (${Math.round(closestTrainGapVisual)}m) — STOP (${emgStopTxt})`,
        lamps: SignalAspectController.computeLamps('STOP', false),
      };
    } else if (
      effectiveConflictDist < dynamicYellowDistM &&
      (activeSig.aspect === 'PROCEED' || activeSig.aspect === 'PRELIM_CAUTION')
    ) {
      activeSig = {
        ...activeSig,
        aspect: 'CAUTION',
        reason: `Other train ahead at ${Math.round(effectiveConflictDist)}m — reduce speed (${Math.round(svc.stoppingDistanceM)}m svc stop)`,
        lamps: SignalAspectController.computeLamps('CAUTION', activeSig.routeLocked && activeSig.pointPosition === 'REVERSE'),
      };
    }

    const aspect = activeSig.aspect;
    if (aspect === 'STOP' && effectiveConflictDist < 2000) {
      signalDistanceMeters = Math.min(signalDistanceMeters, Math.max(25, effectiveConflictDist - cfg.braking.redSignalBufferM));
    }

    let targetSpeedKmh = input.postedSpeedLimitKmh;
    if (aspect === 'STOP') targetSpeedKmh = 0;
    else if (aspect === 'FLASHING_YELLOW') targetSpeedKmh = Math.min(input.postedSpeedLimitKmh, cfg.signals.flashingYellowTurnoutSpeedKmh);
    else if (aspect === 'CAUTION') targetSpeedKmh = Math.min(input.postedSpeedLimitKmh, cfg.signals.cautionSpeedKmh);
    else if (aspect === 'PRELIM_CAUTION') targetSpeedKmh = Math.min(input.postedSpeedLimitKmh, cfg.signals.prelimCautionSpeedKmh);

    const instruction =
      aspect === 'STOP'
        ? activeSig.reason
        : aspect === 'FLASHING_YELLOW'
          ? `Turnout to PF ${input.playerTargetPlatform}: keep <= ${Math.round(targetSpeedKmh)} km/h`
          : aspect === 'CAUTION'
            ? `Caution (${activeSig.id}): prepare to stop <= ${Math.round(targetSpeedKmh)} km/h`
            : aspect === 'PRELIM_CAUTION'
              ? `Double Yellow (${activeSig.id}): next signal at Caution <= ${Math.round(targetSpeedKmh)} km/h`
              : `Proceed up to ${Math.round(targetSpeedKmh)} km/h`;

    // 4. Compute AI train signal states so AI traffic obeys Red/Caution/Double Yellow signals AND same-block trains ahead
    const aiSignals: Record<string, { aspect: SignalAspect; stopDistanceM: number | null; reason: string }> = {};
    for (const tr of input.trains) {
      if (tr.id === 'PLAYER') continue;
      // Check if another train is already ahead of tr's nose on the same/single track
      let sameLineGapM: number | null = null;
      let blockerName = '';
      for (const other of input.trains) {
        if (other.id === tr.id) continue;
        const shared = other.trackId === tr.trackId || other.trackId === 'SINGLE' || tr.trackId === 'SINGLE';
        if (!shared) continue;
        const otherRear = tr.direction === 1 ? Math.min(other.headMeters, other.tailMeters) : Math.max(other.headMeters, other.tailMeters);
        const gap = tr.direction === 1 ? otherRear - tr.headMeters : tr.headMeters - otherRear;
        if (gap >= 0 && (sameLineGapM === null || gap < sameLineGapM)) {
          sameLineGapM = gap;
          blockerName = other.name;
        }
      }

      const chain = tr.direction === 1 ? this.upSignals : this.dnSignals;
      const ahead = chain.find((s) =>
        tr.direction === 1 ? s.distanceMeters > tr.headMeters + 5 : s.distanceMeters < tr.headMeters - 5,
      );
      if (sameLineGapM !== null && sameLineGapM < 1200) {
        aiSignals[tr.id] = {
          aspect: 'STOP',
          stopDistanceM: Math.max(0, sameLineGapM - 80),
          reason: `Same-block train ahead: ${blockerName} (${Math.round(sameLineGapM)}m)`,
        };
      } else if (sameLineGapM !== null && sameLineGapM < 2400) {
        aiSignals[tr.id] = {
          aspect: 'CAUTION',
          stopDistanceM: null,
          reason: `Train ahead in next section: ${blockerName}`,
        };
      } else if (!ahead) {
        aiSignals[tr.id] = { aspect: 'PROCEED', stopDistanceM: null, reason: 'Open corridor' };
      } else {
        const stopD = Math.max(0, Math.abs(ahead.distanceMeters - tr.headMeters));
        aiSignals[tr.id] = {
          aspect: ahead.aspect,
          stopDistanceM: ahead.aspect === 'STOP' ? stopD : null,
          reason: ahead.reason,
        };
      }
    }

    // 5. 4-Tier CollisionWarningSystem along connected track route
    let obstacleKind: CollisionWarningStatus['obstacleKind'] = 'NONE';
    let distToHazard: number | null = null;
    if (sharedDist < 2500 && sharedDist <= closestTrainGapVisual) {
      obstacleKind = 'ONCOMING_CONFLICT';
      distToHazard = sharedDist;
    } else if (closestTrainObj && closestTrainObj.direction !== dir && closestTrainGapVisual < 2500) {
      obstacleKind = 'ONCOMING_CONFLICT';
      distToHazard = closestTrainGapVisual;
    } else if (closestTrainObj && closestTrainGapVisual < 2800) {
      obstacleKind = 'TRAIN_AHEAD';
      distToHazard = Math.max(0, closestTrainGapVisual - 25);
    } else if (aspect === 'STOP') {
      obstacleKind = activeSig.id === 'SIG_TERM_END' ? 'BUFFER' : activeSig.pointPosition === 'MISMATCH' ? 'JUNCTION' : 'RED_SIGNAL';
      distToHazard = signalDistanceMeters;
    } else if (aspect === 'CAUTION' || aspect === 'FLASHING_YELLOW' || aspect === 'PRELIM_CAUTION') {
      obstacleKind =
        input.trackChangeDistanceMeters !== null && input.trackChangeDistanceMeters < 900 ? 'JUNCTION' : 'YELLOW_SIGNAL';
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
      const isActualCollisionHazard =
        obstacleKind === 'TRAIN_AHEAD' ||
        obstacleKind === 'ONCOMING_CONFLICT' ||
        obstacleKind === 'RED_SIGNAL' ||
        obstacleKind === 'JUNCTION' ||
        obstacleKind === 'BUFFER';

      if (isActualCollisionHazard && emg.stoppingDistanceM + cfg.braking.emergencyBrakeClearMarginM > rem && closingSpeed > 2) {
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
        warning = {
          ...warning,
          level: 3,
          label: 'EMERGENCY BRAKE AVAILABLE',
          instruction: `Apply E-BRAKE (Space)! Stops in ${Math.round(emg.stoppingDistanceM)}m (${Math.round(rem)}m left)`,
          emergencyCanPrevent: true,
        };
      } else if (isActualCollisionHazard && svc.stoppingDistanceM + 160 > rem && closingSpeed > 1.2) {
        warning = {
          ...warning,
          level: 2,
          label: 'BRAKE WARNING',
          instruction: `Apply Service Brake (X) · Stopping dist ${Math.round(svc.stoppingDistanceM)}m for ${Math.round(rem)}m`,
          emergencyCanPrevent: true,
        };
      } else if (aspect !== 'PROCEED') {
        warning = {
          ...warning,
          level: 1,
          label: aspect === 'STOP' ? 'HOLD / RED SIGNAL' : 'CAUTION',
          instruction: `${instruction} (${Math.round(rem)}m)`,
          emergencyCanPrevent: true,
        };
      }
    } else if (aspect === 'STOP' || aspect === 'CAUTION' || aspect === 'FLASHING_YELLOW') {
      warning = {
        ...warning,
        level: 1,
        label: aspect === 'STOP' ? 'HOLD / RED SIGNAL' : 'CAUTION',
        instruction,
        emergencyCanPrevent: true,
      };
    }

    const occupiedBlocksCount = this.occupancy.blocks.filter(
      (b) => b.occupiedByTrainIds.length > 0 || b.obstructed,
    ).length;

    const result: SignalAndWarningResult = {
      aspect,
      signalDistanceMeters,
      instruction,
      targetSpeedKmh,
      occupiedAheadMeters,
      relativeApproachSpeedMps,
      inspection: {
        regime: cfg.signals.regime,
        activeSignal: { ...activeSig, lamps: { ...activeSig.lamps } },
        upcomingSignals: upcomingSignals.map((s) => ({ ...s, lamps: { ...s.lamps } })),
        occupiedBlocksCount,
        totalBlocksCount: this.occupancy.blocks.length,
        lastUpdatedAtSec: input.simTimeSec,
      },
      aiSignals,
      warning,
    };

    void playerTrain;
    this.lastCache = { sigKey: dirtyKey, simTimeSec: input.simTimeSec, result };
    return result;
  }
}
