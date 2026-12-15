import type { RouteGraphResponse, StationMeta, TimetableResponse, TrainFormationResponse } from '../types';
import { biomeForChunkIndex, type WorldBiome } from './world/routeWorldData';
import { queryLiveGeoContext } from './world/geoProjection';
import type { LiveGeoContext } from './world/geoTypes';
import { PassengerSimulationEngine, type PassengerHudSnapshot } from './world/passengerSimulation';
import { RailwaySignalAndWarningController, type StopAnchor, type TrackedTrainSnapshot } from './world/signalSystem';
import { DEFAULT_SIM_CONFIG, type SignallingRegime } from './world/simulationConfig';
import type {
  CollisionWarningStatus,
  PlatformSelection,
  SignalAspect as WorldSignalAspect,
  SignalInspectionSnapshot,
  TrackLineId,
} from './world/signalTypes';

export type ReverserMode = -1 | 0 | 1;
export type CameraMode =
  | 'CAB'
  | 'FRONT'
  | 'SIDE'
  | 'REAR'
  | 'TOP'
  | 'FREE'
  | 'COACH'
  | 'CHASE'
  | 'TRACKSIDE'
  | 'DRONE'
  | 'WALK';
export type SignalAspect = WorldSignalAspect;
export type { SignallingRegime, SignalInspectionSnapshot, TrackLineId };
export type StopPhase = 'EN_ROUTE' | 'APPROACHING' | 'IN_ZONE' | 'DOORS_OPEN' | 'READY' | 'OVERSHOT';

/** Real Indian Railways services (numbers/names from the IR timetable dataset) used for background traffic. */
export type AiTrainKind = 'SHTB' | 'SF' | 'MAIL';
export const AI_UP_TRAINS: Array<{ no: string; name: string; kind: AiTrainKind }> = [
  { no: '12013', name: 'New Delhi-Amritsar Shatabdi Express', kind: 'SHTB' },
  { no: '12903', name: 'Golden Temple Mail', kind: 'SF' },
  { no: '12925', name: 'Paschim Express', kind: 'SF' },
  { no: '13005', name: 'Howrah-Amritsar Mail', kind: 'MAIL' },
  { no: '12715', name: 'Sachkhand Express', kind: 'SF' },
  { no: '12459', name: 'New Delhi-Amritsar Intercity Express', kind: 'SF' },
];
export const AI_DN_TRAINS: Array<{ no: string; name: string; kind: AiTrainKind }> = [
  { no: '12014', name: 'Amritsar-New Delhi Shatabdi', kind: 'SHTB' },
  { no: '12030', name: 'Amritsar-New Delhi Swarna Shatabdi Express', kind: 'SHTB' },
  { no: '12904', name: 'Golden Temple Mail', kind: 'SF' },
  { no: '12926', name: 'Paschim Express', kind: 'SF' },
  { no: '13006', name: 'Amritsar-Howrah Mail', kind: 'MAIL' },
  { no: '12460', name: 'Amritsar-New Delhi Intercity Express', kind: 'SF' },
];

export interface AiTrainEntity {
  id: string;
  name: string;
  trainNumber: string;
  kind: AiTrainKind;
  trackId: TrackLineId;
  direction: 1 | -1; // +1 same direction (UP), -1 opposite direction (DN)
  distanceMeters: number;
  speedMps: number;
  baseSpeedMps: number;
  lengthMeters: number;
  aspect: SignalAspect;
  signalReason?: string;
}

export type DriveMode = 'NORMAL' | 'FAST' | 'SLOW' | 'CRUISE';

export type EnvironmentZone = WorldBiome;

export interface SimulationState {
  driveMode: DriveMode;
  cruiseTargetKmh: number;
  autoStop: boolean;
  autoStopTarget: 'NONE' | 'STATION' | 'HALT';
  simTimeSec: number;
  clockHhMmSs: string;
  distanceMeters: number; // 0 .. route length (compressed 10x in open run, 1x near stations)
  visualDistanceMeters: number; // true 1x visual world distance traveled at current speed
  environmentZone: EnvironmentZone;
  environmentLabel: string;
  geo: LiveGeoContext;
  nextBridgeDistanceMeters: number | null;
  velocityMps: number;
  speedKmh: number;
  accelerationMps2: number;
  throttle: number; // 0..1
  serviceBrake: number; // 0..1
  emergencyBrake: boolean;
  reverser: ReverserMode;
  headlights: boolean;
  cabLight: boolean;
  wipersOn: boolean;
  hornActive: boolean;
  timeScale: number;
  currentEdgeIndex: number;
  currentSpeedLimitKmh: number;
  postedSpeedLimitKmh: number;
  nextSpeedLimitKmh: number;
  nextSpeedLimitDistanceMeters: number;
  temporarySpeedLimitKmh: number | null;
  trackChangeDistanceMeters: number | null;
  passingStation: {
    code: string;
    name: string;
    platforms: number;
    assignedTrack: 1 | 2;
    distanceMeters: number;
  } | null;
  activeCrossing: {
    name: string;
    distanceMeters: number;
    gateClosed: boolean;
  } | null;
  activeWorkZone: {
    title: string;
    distanceMeters: number;
    speedLimitKmh: number;
  } | null;
  activeBridge: {
    name: string;
    kind: string;
    distanceMeters: number;
  } | null;
  weatherLabel: string;
  currentGradientPerMille: number;
  signallingRegime: SignallingRegime;
  playerTrackId: TrackLineId;
  playerTargetPlatform: PlatformSelection;
  nextSignalAspect: SignalAspect;
  nextSignalDistanceMeters: number;
  signalInstruction: string;
  signalTargetSpeedKmh: number;
  sharedTrackObstacleDistM: number | null;
  sharedTrackClosingMps: number;
  sharedTrackImpactZone: 'FRONT' | 'REAR';
  signalInspection: SignalInspectionSnapshot;
  warning: CollisionWarningStatus;
  bpPressureBar: number;
  mrPressureBar: number;
  wheelAngleRad: number;
  coachCouplerOffsets: number[];
  collisionImpactSpeedKmh: number;
  collisionSeverity: 'NONE' | 'MINOR' | 'MODERATE' | 'SEVERE';
  collisionImpactZone: 'NONE' | 'FRONT' | 'REAR';
  collisionCoachJoltYaw: number[];
  collisionShake: number;
  nextStopIndex: number;
  stopPhase: StopPhase;
  dwellSecondsRemaining: number;
  doorsOpen: boolean;
  overspeedViolations: number;
  signalViolations: number;
  onTimeStops: number;
  completedStops: number;
  score: number;
  journeyFinished: boolean;
  aiTrains: AiTrainEntity[];
  statusMessage: string;
  routeScale: number; // route metres per visual metre at the current position
  accident: boolean;
  accidentInfo: string | null;
  atpActive: boolean; // automatic train protection is supervising (auto-stop / cruise)
  autoHoldReason: string | null;
  trainAheadGapMeters: number | null; // visual metres to the train ahead on our line
  passengers: PassengerHudSnapshot;
}

const GRAVITY = 9.80665;
const HOLD_BUFFER_M = 120;
/** Serialisable, render-free journey state used for refresh recovery. */
export interface EngineSnapshot {
  distanceMeters: number;
  visualDistanceMeters: number;
  simTimeSec: number;
  nextStopIndex: number;
  completedStops: number;
  onTimeStops: number;
  score: number;
  overspeedViolations: number;
  signalViolations: number;
  reverser: ReverserMode;
  headlights: boolean;
  timeScale: number;
  speedKmh: number;
  savedAt: number;
}

export const TOP_SPEED_KMH = 130;
export const HIGH_SPEED_WARN_KMH = 115;
export const HIGH_SPEED_CRITICAL_KMH = 130;
export const OPEN_RUN_SCALE = 10; // 80 km route compressed to 8 km real-time while visual speed stays 80 km/h
export const FIXED_DT = 0.02; // 50 Hz deterministic step (Section 5.1)

function parseHhMmToSec(hhmm: string | null, dayOffset = 0): number {
  if (!hhmm) return 6 * 3600 + 35 * 60;
  const [h, m] = hhmm.split(':').map(Number);
  return dayOffset * 86400 + h * 3600 + m * 60;
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds)) % 86400;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export class TrainSimulatorEngine {
  public readonly state: SimulationState;
  private readonly totalMassKg: number;
  private readonly maxTractiveEffortN: number;
  private readonly maxPowerW: number;
  private readonly maxServiceBrakeN: number;
  private readonly maxEmergencyBrakeN: number;
  private readonly rollingCoeff: number;
  private readonly aeroCoeff: number;
  private readonly edgeCumStartMeters: number[] = [];
  private readonly totalRouteMeters: number;
  private readonly signalController: RailwaySignalAndWarningController;
  private readonly playerLengthMeters: number;
  private readonly obstructedBlockIds: Set<string> = new Set();
  private externalTraffic: TrackedTrainSnapshot[] = [];
  private readonly coachCouplerVels: number[] = Array(8).fill(0);
  private overspeedCooldown = 0;
  private spadCooldown = 0;
  /** Real seconds the player has been held at a red signal because of an AI train in the block ahead. */
  private redHoldSec = 0;
  private wasDepartureHeld = false;
  /** AI train id -> sim time until which the control room is clearing it out of the way. */
  private readonly clearUntil = new Map<string, number>();
  private readonly passengerSim: PassengerSimulationEngine;
  private passengerSnapAccum = 0;
  private stopDwellTotalSec = 12;

  constructor(
    public readonly timetable: TimetableResponse,
    public readonly graph: RouteGraphResponse,
    public readonly formation: TrainFormationResponse,
    startTimeHhMm = '06:35',
    aiCount = 4,
    stationsMeta?: Record<string, StationMeta>,
  ) {
    let mass = 0;
    let serviceBrake = 0;
    let emergencyBrake = 0;
    let loco = formation.vehicles[0]?.spec;

    for (const v of formation.vehicles) {
      if (!v.spec) continue;
      mass += v.spec.massKg;
      serviceBrake += v.spec.maxServiceBrakeForceN;
      emergencyBrake += v.spec.maxEmergencyBrakeForceN || v.spec.maxServiceBrakeForceN * 1.4;
      if (v.role === 'LOCOMOTIVE') loco = v.spec;
    }

    this.totalMassKg = Math.max(120000, mass);
    this.maxTractiveEffortN = loco?.maxTractiveEffortN ?? 322000;
    this.maxPowerW = loco?.maxPowerW ?? 4_500_000;
    this.maxServiceBrakeN = Math.max(200000, serviceBrake);
    this.maxEmergencyBrakeN = Math.max(320000, emergencyBrake);
    this.rollingCoeff = loco?.rollingResistanceCoeff ?? 0.0014;
    this.aeroCoeff = loco?.aeroDragCoeff ?? 2.8;

    let cum = 0;
    for (const e of graph.edges) {
      this.edgeCumStartMeters.push(cum);
      cum += e.lengthMeters;
    }
    this.totalRouteMeters = Math.max(2400, cum);
    this.playerLengthMeters = Math.max(120, formation.vehicles.reduce((sum, v) => sum + (v.spec?.lengthMeters ?? 23), 0));

    const stopAnchors: StopAnchor[] = timetable.stops.map((st) => ({
      stationCode: st.stationCode,
      stationName: st.stationCode,
      distanceMeters: st.distanceFromOriginKm * 1000,
      platform: 2,
      scheduledStop: true,
    }));
    this.signalController = new RailwaySignalAndWarningController(
      {
        braking: { ...DEFAULT_SIM_CONFIG.braking },
        signals: { ...DEFAULT_SIM_CONFIG.signals },
        coaches: { ...DEFAULT_SIM_CONFIG.coaches },
      },
      undefined,
      this.totalRouteMeters,
      stopAnchors,
    );

    const aiTrains: AiTrainEntity[] = [];
    // Spawn same-direction AI trains far ahead (>= 18 km in open corridor) so initial blocks are clear
    const safeMinUp = Math.min(this.totalRouteMeters * 0.65, 22_000);
    for (let i = 0; i < aiCount; i++) {
      const oncoming = i % 2 === 0;
      const upPos =
        this.totalRouteMeters > safeMinUp + 4000
          ? safeMinUp + ((i * 42_000) % Math.max(2000, this.totalRouteMeters - safeMinUp - 2000))
          : this.totalRouteMeters * 0.72;
      const dnPos = Math.min(
        this.totalRouteMeters - 800,
        6500 + ((i * 38_000) % Math.max(2000, this.totalRouteMeters - 7500)),
      );
      const baseSpd = oncoming ? 26 : 19;
      const real = oncoming ? AI_DN_TRAINS[(i >> 1) % AI_DN_TRAINS.length] : AI_UP_TRAINS[(i >> 1) % AI_UP_TRAINS.length];
      aiTrains.push({
        id: `${real.no} ${real.name}`,
        name: `${real.no} ${real.name}`,
        trainNumber: real.no,
        kind: real.kind,
        trackId: oncoming ? 'DN' : 'UP',
        direction: oncoming ? -1 : 1,
        distanceMeters: oncoming ? dnPos : upPos,
        speedMps: baseSpd,
        baseSpeedMps: baseSpd,
        lengthMeters: oncoming ? 240 : 480,
        aspect: 'PROCEED',
        signalReason: 'Route clear',
      });
    }

    this.passengerSim = new PassengerSimulationEngine(timetable, formation, stationsMeta, `${timetable.trainNumber}_${aiCount}`);
    const startSec = parseHhMmToSec(startTimeHhMm);
    this.state = {
      driveMode: 'NORMAL',
      autoStop: false,
      autoStopTarget: 'NONE',
      cruiseTargetKmh: 100,
      simTimeSec: startSec,
      clockHhMmSs: formatClock(startSec),
      distanceMeters: 0,
      visualDistanceMeters: 0,
      environmentZone: 'CITY',
      environmentLabel: `${timetable.stops[0]?.stationCode ?? 'NDLS'} CITY TERMINAL`,
      geo: queryLiveGeoContext(0),
      nextBridgeDistanceMeters: null,
      velocityMps: 0,
      speedKmh: 0,
      accelerationMps2: 0,
      throttle: 0,
      serviceBrake: 0,
      emergencyBrake: false,
      reverser: 1,
      headlights: true,
      cabLight: true,
      wipersOn: false,
      hornActive: false,
      timeScale: 1,
      currentEdgeIndex: 0,
      currentSpeedLimitKmh: HIGH_SPEED_CRITICAL_KMH,
      postedSpeedLimitKmh: graph.edges[0]?.maxSpeedKmh ?? 110,
      nextSpeedLimitKmh: graph.edges[1]?.maxSpeedKmh ?? 130,
      nextSpeedLimitDistanceMeters: graph.edges[0]?.lengthMeters ?? 45000,
      temporarySpeedLimitKmh: null,
      trackChangeDistanceMeters: null,
      passingStation: null,
      activeCrossing: null,
      activeWorkZone: null,
      activeBridge: null,
      weatherLabel: 'SUNNY · MORNING',
      currentGradientPerMille: graph.edges[0]?.gradientPerMille ?? 0,
      signallingRegime: DEFAULT_SIM_CONFIG.signals.regime,
      playerTrackId: 'UP',
      playerTargetPlatform: 2,
      nextSignalAspect: 'PROCEED',
      nextSignalDistanceMeters: 85,
      signalInstruction: 'Proceed up to permitted speed',
      signalTargetSpeedKmh: graph.edges[0]?.maxSpeedKmh ?? 110,
      sharedTrackObstacleDistM: null,
      sharedTrackClosingMps: 0,
      sharedTrackImpactZone: 'FRONT',
      signalInspection: {
        regime: DEFAULT_SIM_CONFIG.signals.regime,
        activeSignal: {
          id: `SIG_${timetable.stops[0]?.stationCode ?? 'ORIG'}_UP_STRT`,
          role: 'STARTER',
          trackId: 'UP',
          direction: 1,
          distanceMeters: 85,
          protectedBlockId: 'BLK_UP_001',
          nextBlockId: 'BLK_UP_002',
          nextSignalId: null,
          stationCode: timetable.stops[0]?.stationCode ?? null,
          aspect: 'PROCEED',
          lamps: { red: false, yellow: false, yellowTop: false, green: true, flashing: false, routeFeather: false },
          routeLocked: false,
          routeStatus: 'CLEAR_MAIN',
          pointPosition: 'NORMAL',
          approachingTrainId: 'PLAYER',
          currentBlockOccupancy: 'CLEAR',
          nextBlockStatus: 'CLEAR',
          reason: 'Initial block clear',
        },
        upcomingSignals: [],
        occupiedBlocksCount: 0,
        totalBlocksCount: this.signalController.occupancy.blocks.length,
        lastUpdatedAtSec: startSec,
      },
      warning: {
        level: 0,
        label: 'CLEAR',
        instruction: 'Connected route ahead is clear',
        obstacleKind: 'NONE',
        distanceToObstacleM: null,
        relativeSpeedMps: 0,
        serviceStoppingDistanceM: 0,
        emergencyStoppingDistanceM: 0,
        estimatedStoppingTimeSec: 0,
        emergencyCanPrevent: true,
      },
      bpPressureBar: 5.0,
      mrPressureBar: 8.0,
      wheelAngleRad: 0,
      coachCouplerOffsets: Array(8).fill(0),
      collisionImpactSpeedKmh: 0,
      collisionSeverity: 'NONE',
      collisionImpactZone: 'NONE',
      collisionCoachJoltYaw: Array(8).fill(0),
      collisionShake: 0,
      nextStopIndex: 1, // Stop 0 is NDLS origin; target first intermediate stop SNP
      stopPhase: 'READY', // At NDLS origin ready for 06:40 departure
      dwellSecondsRemaining: this.passengerSim.isExchangeInProgress() ? 12 : 0,
      doorsOpen: true,
      overspeedViolations: 0,
      signalViolations: 0,
      onTimeStops: 0,
      completedStops: 0,
      score: 100,
      journeyFinished: false,
      aiTrains,
      routeScale: 1,
      accident: false,
      accidentInfo: null,
      atpActive: false,
      autoHoldReason: null,
      trainAheadGapMeters: null,
      passengers: this.passengerSim.getSnapshot(),
      statusMessage: this.passengerSim.isExchangeInProgress()
        ? `Origin ${timetable.stops[0]?.stationCode ?? ''}: Live passenger boarding (12s)...`
        : `Origin ${timetable.stops[0]?.stationCode ?? ''}: Close doors (E), set throttle (W) to depart!`,
    };
  }

  private routeScaleAt(distanceMeters: number): number {
    const near = this.timetable.stops.reduce((best, st) => Math.min(best, Math.abs(st.distanceFromOriginKm * 1000 - distanceMeters)), Infinity);
    return near < 1200 ? 1 : near < 2200 ? 1 + ((near - 1200) / 1000) * (OPEN_RUN_SCALE - 1) : OPEN_RUN_SCALE;
  }

  public setSignallingRegime(regime: SignallingRegime): void {
    this.state.signallingRegime = regime;
    this.signalController.setSignallingRegime(regime);
  }

  public setPlayerTrackContext(trackId: TrackLineId, targetPf: PlatformSelection): void {
    this.state.playerTrackId = trackId;
    this.state.playerTargetPlatform = targetPf;
  }

  public setExternalTraffic(trains: TrackedTrainSnapshot[]): void {
    this.externalTraffic = trains;
  }

  public setPointMismatch(stationCode: string, mismatched: boolean): void {
    this.signalController.trackNetwork.setPointMismatch(stationCode, mismatched);
  }

  public setBlockObstructed(blockId: string, obstructed: boolean): void {
    if (obstructed) this.obstructedBlockIds.add(blockId);
    else this.obstructedBlockIds.delete(blockId);
  }

  public getSignalController(): RailwaySignalAndWarningController {
    return this.signalController;
  }

  /** Snapshot of recoverable journey progress. Not meaningful while a station stop is being counted (see shouldPersist). */
  public exportSnapshot(): EngineSnapshot {
    const s = this.state;
    return {
      distanceMeters: s.distanceMeters,
      visualDistanceMeters: s.visualDistanceMeters,
      simTimeSec: s.simTimeSec,
      nextStopIndex: s.nextStopIndex,
      completedStops: s.completedStops,
      onTimeStops: s.onTimeStops,
      score: s.score,
      overspeedViolations: s.overspeedViolations,
      signalViolations: s.signalViolations,
      reverser: s.reverser,
      headlights: s.headlights,
      timeScale: s.timeScale,
      speedKmh: s.speedKmh,
      savedAt: Date.now(),
    };
  }

  /** Don't overwrite the snapshot while a stop is mid-count (IN_ZONE / DOORS_OPEN) so a restore can never double-count it. */
  public shouldPersist(): boolean {
    const p = this.state.stopPhase;
    return !this.state.journeyFinished && !this.state.accident && p !== 'IN_ZONE' && p !== 'DOORS_OPEN';
  }

  /** Restore progress in a SAFE state: stationary, throttle 0, brakes applied, doors closed. Signals/occupancy recompute on the next step. */
  public restoreSnapshot(snap: EngineSnapshot): void {
    const s = this.state;
    const total = this.totalRouteMeters;
    s.distanceMeters = Math.max(0, Math.min(total - 50, Number(snap.distanceMeters) || 0));
    s.visualDistanceMeters = Math.max(0, Number(snap.visualDistanceMeters) || 0);
    s.simTimeSec = Number(snap.simTimeSec) || s.simTimeSec;
    s.clockHhMmSs = formatClock(s.simTimeSec);
    s.nextStopIndex = Math.max(1, Math.min(this.timetable.stops.length - 1, Math.round(snap.nextStopIndex) || 1));
    s.completedStops = Math.max(0, Math.round(snap.completedStops) || 0);
    s.onTimeStops = Math.max(0, Math.round(snap.onTimeStops) || 0);
    s.score = Math.max(0, Math.round(snap.score) || 0);
    s.overspeedViolations = Math.max(0, Math.round(snap.overspeedViolations) || 0);
    s.signalViolations = Math.max(0, Math.round(snap.signalViolations) || 0);
    s.headlights = Boolean(snap.headlights);
    s.timeScale = [0.25, 0.5, 1, 2, 5, 10, 20, 50].includes(snap.timeScale) ? snap.timeScale : 1;
    s.velocityMps = 0;
    s.speedKmh = 0;
    s.accelerationMps2 = 0;
    s.throttle = 0;
    s.serviceBrake = 0.6;
    s.emergencyBrake = false;
    s.autoStop = false;
    s.autoStopTarget = 'NONE';
    s.driveMode = 'NORMAL';
    s.doorsOpen = false;
    s.reverser = snap.reverser === -1 ? 1 : snap.reverser; // never restore into reverse
    s.stopPhase = s.distanceMeters > 100 ? 'EN_ROUTE' : 'READY';
    s.dwellSecondsRemaining = 0;
    s.accident = false;
    s.accidentInfo = null;
    // keep other traffic well clear of the restored position (no instant collision / occupied block)
    for (const ai of s.aiTrains) {
      if (Math.abs(ai.distanceMeters - s.distanceMeters) < 8000) {
        ai.distanceMeters = Math.min(total - 500, Math.max(500, s.distanceMeters + (ai.direction === 1 ? 14000 : 9000)));
      }
    }
    s.statusMessage = 'Journey restored. Train held stationary — release brake (X) and set throttle (W) to continue.';
  }

  private visTable: Float32Array | null = null;
  private static readonly VIS_STEP = 10;

  /** All fixed trackside signals (world positions are route metres along the line; never player-relative). */
  public get trackSignals(): readonly import('./world/signalTypes').RailwaySignalState[] {
    return this.signalController.signals;
  }

  /** Maps a route distance to cumulative visual (world) distance so fixed objects stay put despite open-run compression. */
  public routeToVisual(routeMeters: number): number {
    const STEP = TrainSimulatorEngine.VIS_STEP;
    if (!this.visTable) {
      const n = Math.ceil(this.totalRouteMeters / STEP) + 2;
      const t = new Float32Array(n);
      for (let i = 1; i < n; i++) t[i] = t[i - 1] + STEP / this.routeScaleAt((i - 0.5) * STEP);
      this.visTable = t;
    }
    const t = this.visTable;
    const x = Math.max(0, routeMeters) / STEP;
    const i = Math.min(t.length - 2, Math.floor(x));
    return t[i] + (t[i + 1] - t[i]) * (x - i);
  }

  /** After an accident: clear wreckage/overshoot, back train safely behind signal, and allow cautious restart. */
  public clearAccident(): void {
    const s = this.state;
    if (!s.accident) return;
    // Clear any AI trains blocking ahead OR overlapping the rear coaches of the player consist
    for (const a of s.aiTrains) {
      if (a.distanceMeters >= s.distanceMeters - this.playerLengthMeters - 600 && a.distanceMeters <= s.distanceMeters + 800) {
        if (a.direction === 1 && a.distanceMeters >= s.distanceMeters - 50) {
          a.distanceMeters = Math.min(this.totalRouteMeters - 500, a.distanceMeters + 15000);
        } else if (a.direction === 1) {
          a.distanceMeters = Math.max(0, s.distanceMeters - this.playerLengthMeters - 3000);
        } else {
          a.distanceMeters = Math.max(0, a.distanceMeters - 4000);
        }
        a.speedMps = a.baseSpeedMps;
      }
    }
    const nextStop = this.timetable.stops[s.nextStopIndex];
    if (nextStop && s.distanceMeters > nextStop.distanceFromOriginKm * 1000 + 50) {
      const pullBack = 140;
      s.distanceMeters = Math.max(0, nextStop.distanceFromOriginKm * 1000 - pullBack);
      s.visualDistanceMeters = Math.max(0, s.visualDistanceMeters - pullBack);
      s.stopPhase = 'APPROACHING';
    }
    s.accident = false;
    s.accidentInfo = null;
    s.emergencyBrake = false;
    s.velocityMps = 0;
    s.speedKmh = 0;
    s.collisionImpactSpeedKmh = 0;
    s.collisionSeverity = 'NONE';
    s.collisionImpactZone = 'NONE';
    s.collisionCoachJoltYaw.fill(0);
    s.collisionShake = 0;
    s.sharedTrackObstacleDistM = null;
    s.sharedTrackClosingMps = 0;
    s.coachCouplerOffsets.fill(0);
    this.coachCouplerVels.fill(0);
    s.serviceBrake = 0.6;
    s.throttle = 0;
    this.obstructedBlockIds.clear();
    this.signalController.resetAll();
    s.statusMessage = 'Track cleared by control room. Proceed with caution.';
  }

  /** Smoothly brake to the next station stop board (within 3km) or halt immediately in open run. */
  public toggleAutoStop(): void {
    const s = this.state;
    if (s.autoStop) {
      s.autoStop = false;
      s.autoStopTarget = 'NONE';
      s.throttle = 0;
      s.serviceBrake = 0;
      s.statusMessage = 'Auto stop cancelled.';
      return;
    }
    const nextStop = this.timetable.stops[s.nextStopIndex];
    const distToStop = nextStop ? nextStop.distanceFromOriginKm * 1000 - s.distanceMeters : -1;
    if (nextStop && distToStop > 6 && distToStop <= 3000) {
      s.autoStop = true;
      s.autoStopTarget = 'STATION';
      s.driveMode = 'NORMAL';
      s.statusMessage = `Auto-Stop Armed: stopping at ${nextStop.stationCode} stop marker.`;
      return;
    }
    if (s.velocityMps < 0.3) {
      s.statusMessage = 'Train is already stopped.';
      return;
    }
    s.autoStop = true;
    s.autoStopTarget = 'HALT';
    s.driveMode = 'NORMAL';
    s.throttle = 0;
    s.statusMessage = 'Stopping train… braking to a standstill.';
  }

  public setThrottle(val: number): void {
    if (this.state.accident) { this.state.throttle = 0; return; }
    if (val > 0) {
      this.state.autoStop = false;
      this.state.autoStopTarget = 'NONE';
    }
    if (this.state.emergencyBrake) {
      this.state.throttle = 0;
      return;
    }
    this.state.throttle = Math.max(0, Math.min(1, val));
  }

  public setServiceBrake(val: number): void {
    this.state.autoStop = false;
    this.state.autoStopTarget = 'NONE';
    this.state.serviceBrake = Math.max(0, Math.min(1, val));
  }

  /** FAST/SLOW scale acceleration; CRUISE holds (and can slow to) a target speed automatically. */
  public setDriveMode(mode: DriveMode): void {
    this.state.driveMode = mode;
    if (mode === 'CRUISE') {
      this.state.cruiseTargetKmh = Math.max(10, Math.min(TOP_SPEED_KMH, Math.round(this.state.speedKmh / 10) * 10 || 40));
    }
  }

  public adjustCruise(deltaKmh: number): void {
    this.state.cruiseTargetKmh = Math.max(0, Math.min(TOP_SPEED_KMH, this.state.cruiseTargetKmh + deltaKmh));
  }

  public toggleEmergencyBrake(): void {
    if (this.state.accident) return;
    this.state.emergencyBrake = !this.state.emergencyBrake;
    if (this.state.emergencyBrake) {
      this.state.throttle = 0;
      this.state.serviceBrake = 1;
      this.state.statusMessage = 'EMERGENCY BRAKE APPLIED!';
    } else {
      this.state.serviceBrake = 0;
      this.state.statusMessage = 'Emergency brake released.';
    }
  }

  public setReverser(mode: ReverserMode): boolean {
    if (this.state.velocityMps > 0.3 && mode !== this.state.reverser) {
      this.state.statusMessage = 'Interlock: Stop train before changing reverser.';
      return false;
    }
    this.state.reverser = mode;
    return true;
  }

  public toggleDoors(): void {
    if (this.state.velocityMps > 0.3) {
      this.passengerSim.handlePrematureDoorClose();
      this.state.statusMessage = 'Cannot operate passenger doors while moving!';
      this.state.passengers = this.passengerSim.getSnapshot();
      return;
    }
    if (this.state.doorsOpen && this.passengerSim.handlePrematureDoorClose()) {
      this.state.doorsOpen = false;
      this.state.score = Math.max(0, this.state.score - 35);
      this.state.statusMessage = 'Door violation: closed doors during passenger boarding/alighting! (-35 pts)';
      this.state.passengers = this.passengerSim.getSnapshot();
      return;
    }
    this.state.doorsOpen = !this.state.doorsOpen;
    this.state.statusMessage = this.state.doorsOpen
      ? 'Passenger doors opened.'
      : 'Doors closed. Clear to proceed.';
    this.state.passengers = this.passengerSim.getSnapshot();
  }

  private enforceAccidentStopSignal(reason: string): void {
    const s = this.state;
    s.nextSignalAspect = 'STOP';
    s.signalTargetSpeedKmh = 0;
    s.signalInstruction = `STOP: ${reason}`;
    const sig = s.signalInspection.activeSignal;
    s.signalInspection = {
      ...s.signalInspection,
      activeSignal: {
        ...sig,
        aspect: 'STOP',
        routeStatus: 'BLOCKED',
        routeLocked: false,
        currentBlockOccupancy: 'OCCUPIED (COLLISION / TRACK FOULED)',
        reason,
        lamps: { red: true, yellow: false, yellowTop: false, green: false, flashing: false, routeFeather: false },
      },
    };
  }

  public step(dt = FIXED_DT): void {
    // Coach coupler slack / compression spring-damper wave + camera shake decay
    this.state.collisionShake = Math.max(0, this.state.collisionShake - dt * 1.4);
    const kCoupler = DEFAULT_SIM_CONFIG.coaches.couplerStiffness;
    const dCoupler = DEFAULT_SIM_CONFIG.coaches.couplerDamping;
    const maxSlack = DEFAULT_SIM_CONFIG.coaches.maxCouplerSlackM;
    for (let c = 0; c < this.state.coachCouplerOffsets.length; c++) {
      const targetOff = c === 0 ? 0 : this.state.coachCouplerOffsets[c - 1] * 0.72;
      const force = (targetOff - this.state.coachCouplerOffsets[c]) * kCoupler - this.coachCouplerVels[c] * dCoupler;
      this.coachCouplerVels[c] += force * dt;
      this.state.coachCouplerOffsets[c] = Math.max(
        -maxSlack,
        Math.min(maxSlack, this.state.coachCouplerOffsets[c] + this.coachCouplerVels[c] * dt),
      );
    }

    if (this.state.journeyFinished || this.state.accident) {
      if (this.state.accident) {
        this.enforceAccidentStopSignal(this.state.accidentInfo ?? 'Collision / Track Fouled');
        // Coast residual collision momentum swiftly to 0 under E-brake rather than snapping cold
        this.state.throttle = 0;
        this.state.serviceBrake = 1;
        this.state.velocityMps = Math.max(0, this.state.velocityMps - 9.5 * dt);
        this.state.speedKmh = this.state.velocityMps * 3.6;
        this.state.wheelAngleRad += (this.state.velocityMps * dt) / DEFAULT_SIM_CONFIG.coaches.wheelRadiusM;
      }
      return;
    }

    const s = this.state;
    s.simTimeSec += dt;
    s.clockHhMmSs = formatClock(s.simTimeSec);

    // Determine current track edge
    let edgeIdx = 0;
    for (let i = 0; i < this.edgeCumStartMeters.length; i++) {
      if (s.distanceMeters >= this.edgeCumStartMeters[i]) edgeIdx = i;
    }
    s.currentEdgeIndex = edgeIdx;
    const edge = this.graph.edges[edgeIdx];
    const nextEdge = this.graph.edges[edgeIdx + 1];
    const edgeMax = edge?.maxSpeedKmh ?? 110;
    s.postedSpeedLimitKmh =
      s.temporarySpeedLimitKmh != null ? Math.min(edgeMax, s.temporarySpeedLimitKmh) : edgeMax;
    s.currentSpeedLimitKmh = s.postedSpeedLimitKmh;
    s.nextSpeedLimitKmh = nextEdge?.maxSpeedKmh ?? s.postedSpeedLimitKmh;
    const edgeEndMeters = (this.edgeCumStartMeters[edgeIdx] ?? 0) + (edge?.lengthMeters ?? 0);
    s.nextSpeedLimitDistanceMeters = Math.max(0, edgeEndMeters - s.distanceMeters);
    s.currentGradientPerMille = edge?.gradientPerMille ?? 0;

    // Distance to next station approach turnout (track change at localZ = 415m)
    const upcomingStop = this.timetable.stops[s.nextStopIndex];
    if (upcomingStop) {
      const turnoutMeters = upcomingStop.distanceFromOriginKm * 1000 - 415;
      const distToTurnout = turnoutMeters - s.distanceMeters;
      s.trackChangeDistanceMeters = distToTurnout > 0 && distToTurnout <= 2500 ? distToTurnout : null;
    } else {
      s.trackChangeDistanceMeters = null;
    }

    // Update AI trains according to real-time block signals & non-overlapping safe separation
    for (const ai of s.aiTrains) {
      const targetSpd =
        ai.aspect === 'STOP'
          ? 0
          : ai.aspect === 'CAUTION' || ai.aspect === 'FLASHING_YELLOW'
            ? Math.min(ai.baseSpeedMps, 14)
            : ai.aspect === 'PRELIM_CAUTION'
              ? Math.min(ai.baseSpeedMps, 22)
              : ai.baseSpeedMps;
      const clearing = (this.clearUntil.get(ai.id) ?? 0) > s.simTimeSec;
      if (!clearing && this.clearUntil.has(ai.id)) {
        this.clearUntil.delete(ai.id);
        ai.speedMps = Math.min(ai.speedMps, ai.baseSpeedMps);
      }
      const accelRate = targetSpd < ai.speedMps ? 1.15 : 0.55;
      if (clearing) {
        // Dispatcher gives the blocking train a normal departure: smooth acceleration to ~145 km/h in *visual* m/s,
        // converted to route m/s for the compressed open run (no teleport, no sprint).
        const aiScale = this.routeScaleAt(ai.distanceMeters);
        const visual = Math.min(40, ai.speedMps / aiScale + 2.5 * dt);
        ai.speedMps = visual * aiScale;
      } else if (ai.speedMps < targetSpd) ai.speedMps = Math.min(targetSpd, ai.speedMps + accelRate * dt);
      else if (ai.speedMps > targetSpd) ai.speedMps = Math.max(targetSpd, ai.speedMps - accelRate * dt);

      let nextDist = ai.distanceMeters + ai.direction * ai.speedMps * dt;
      // Prevent any AI train from ever overlapping/clipping through another AI train on the same track
      for (const other of s.aiTrains) {
        if (clearing || other === ai || other.trackId !== ai.trackId) continue;
        const otherTail = other.direction === 1 ? other.distanceMeters - other.lengthMeters : other.distanceMeters + other.lengthMeters;
        const gapBefore = ai.direction === 1 ? otherTail - ai.distanceMeters : ai.distanceMeters - otherTail;
        const gapAfter = ai.direction === 1 ? otherTail - nextDist : nextDist - otherTail;
        if (gapBefore >= -20 && gapAfter < 150) {
          ai.speedMps = 0;
          ai.aspect = 'STOP';
          nextDist = ai.direction === 1 ? Math.min(ai.distanceMeters, otherTail - 150) : Math.max(ai.distanceMeters, otherTail + 150);
        }
      }
      ai.distanceMeters = nextDist;
      if (ai.distanceMeters < 0) {
        ai.distanceMeters = this.totalRouteMeters - 1000;
      }
      if (ai.distanceMeters > this.totalRouteMeters) {
        const safeWrap = Math.min(18000, this.totalRouteMeters * 0.25);
        ai.distanceMeters =
          Math.abs(safeWrap - s.distanceMeters) < 12000
            ? Math.min(this.totalRouteMeters - 500, s.distanceMeters + 22000)
            : safeWrap;
      }
    }

    // Departure (starter) signal stays red until boarding / door operations at this station are finished
    {
      const atOrigin = s.nextStopIndex === 1 && s.distanceMeters < 150;
      const stopHere = atOrigin ? this.timetable.stops[0] : s.stopPhase === 'IN_ZONE' || s.stopPhase === 'DOORS_OPEN' ? this.timetable.stops[s.nextStopIndex] : null;
      const holding = !!stopHere && s.velocityMps < 1 && (this.passengerSim.isExchangeInProgress() || s.doorsOpen || s.dwellSecondsRemaining > 0);
      this.signalController.setDepartureHolds(holding && stopHere ? [stopHere.stationCode] : []);
      if (this.wasDepartureHeld && !holding && stopHere && !s.accident) s.statusMessage = `Departure signal CLEAR at ${stopHere.stationCode} — you have right of way, depart now.`;
      this.wasDepartureHeld = holding;
    }

    const scale = this.routeScaleAt(s.distanceMeters);
    s.routeScale = scale;
    const travelDir: 1 | -1 = s.reverser === -1 ? -1 : 1;
    const playerTailM = Math.max(0, s.distanceMeters - this.playerLengthMeters);

    const trackedTrains: TrackedTrainSnapshot[] = [
      {
        id: 'PLAYER',
        name: `${this.timetable.trainNumber} ${this.timetable.officialName}`,
        trackId: s.playerTrackId,
        direction: travelDir,
        headMeters: s.distanceMeters,
        tailMeters: playerTailM,
        speedMps: s.velocityMps,
        lengthMeters: this.playerLengthMeters,
        targetPlatform: s.playerTargetPlatform,
        timestampSec: s.simTimeSec,
      },
      ...s.aiTrains.map((ai) => ({
        id: ai.id,
        name: ai.name,
        trackId: ai.trackId,
        direction: ai.direction,
        headMeters: ai.distanceMeters,
        tailMeters: ai.direction === 1 ? ai.distanceMeters - ai.lengthMeters : ai.distanceMeters + ai.lengthMeters,
        speedMps: ai.speedMps,
        lengthMeters: ai.lengthMeters,
        timestampSec: s.simTimeSec,
      })),
      ...this.externalTraffic,
    ];

    const sameDirAhead = s.aiTrains
      .filter((a) => a.trackId === s.playerTrackId && a.direction === travelDir && (travelDir === 1 ? a.distanceMeters > s.distanceMeters : a.distanceMeters < s.distanceMeters))
      .sort((a, b) => (travelDir === 1 ? a.distanceMeters - b.distanceMeters : b.distanceMeters - a.distanceMeters))[0];

    const gapReal = sameDirAhead ? Math.abs(sameDirAhead.distanceMeters - s.distanceMeters) / scale : 99999;

    // Red-signal watchdog: a train ahead must never hold the player for more than ~30 s
    if (s.nextSignalAspect === 'STOP' && sameDirAhead && gapReal < 3000 && !s.accident) {
      this.redHoldSec += dt;
      if (this.redHoldSec >= 1.5) {
        this.redHoldSec = 0;
        for (const a of s.aiTrains) {
          const ahead = travelDir === 1 ? a.distanceMeters - s.distanceMeters : s.distanceMeters - a.distanceMeters;
          if (a.trackId === s.playerTrackId && a.direction === travelDir && ahead > 0 && ahead < 16000) {
            this.clearUntil.set(a.id, s.simTimeSec + 45);
          }
        }
        s.statusMessage = 'Control room: train ahead is being dispatched — signal will clear shortly.';
      }
    } else {
      this.redHoldSec = Math.max(0, this.redHoldSec - dt * 2);
      if (s.nextSignalAspect !== 'STOP' && this.clearUntil.size > 0) {
        // signal has cleared: release the dispatched trains; they ease back to their normal running speed on their own
        this.clearUntil.clear();
      }
    }
    const sigEval = this.signalController.evaluate({
      simTimeSec: s.simTimeSec,
      distanceMeters: s.distanceMeters,
      visualDistanceMeters: s.visualDistanceMeters,
      velocityMps: s.velocityMps,
      travelDirection: travelDir,
      playerTrackId: s.playerTrackId,
      playerLengthMeters: this.playerLengthMeters,
      playerTargetPlatform: s.playerTargetPlatform,
      nextStopStationCode: upcomingStop?.stationCode ?? null,
      gradientPerMille: s.currentGradientPerMille,
      postedSpeedLimitKmh: s.postedSpeedLimitKmh,
      temporarySpeedLimitKmh: s.temporarySpeedLimitKmh,
      trackChangeDistanceMeters: s.trackChangeDistanceMeters,
      activeCrossingOpenDistM:
        s.activeCrossing && !s.activeCrossing.gateClosed && s.activeCrossing.distanceMeters > 0
          ? s.activeCrossing.distanceMeters
          : null,
      nextStopDistanceMeters: upcomingStop ? upcomingStop.distanceFromOriginKm * 1000 - s.distanceMeters : null,
      currentEdgeDistIntoMeters: s.distanceMeters - (this.edgeCumStartMeters[edgeIdx] ?? 0),
      routeScale: scale,
      totalMassKg: this.totalMassKg,
      maxServiceBrakeN: this.maxServiceBrakeN,
      maxEmergencyBrakeN: this.maxEmergencyBrakeN,
      rollingCoeff: this.rollingCoeff,
      trains: trackedTrains,
      sharedTrackObstacleDistM: s.sharedTrackObstacleDistM,
      obstructedBlockIds: [...this.obstructedBlockIds],
      doorsOpen: s.doorsOpen,
    });
    s.trainAheadGapMeters = sigEval.occupiedAheadMeters;
    s.nextSignalAspect = sigEval.aspect;
    s.nextSignalDistanceMeters = sigEval.signalDistanceMeters;
    s.signalInstruction = sigEval.instruction;
    s.signalTargetSpeedKmh = sigEval.targetSpeedKmh;
    s.signalInspection = sigEval.inspection;
    s.warning = sigEval.warning;

    for (const a of s.aiTrains) {
      const aiSig = sigEval.aiSignals[a.id];
      if (aiSig) {
        a.aspect = aiSig.aspect;
        a.signalReason = aiSig.reason;
      }
    }

    // Full-consist collision detection: front nose, rear coaches (AI rear-ending or reversing), and 3D shared-track overlaps!
    const playerSpanMin = Math.min(playerTailM, s.distanceMeters);
    const playerSpanMax = Math.max(playerTailM, s.distanceMeters);
    const signedPlayerV = s.velocityMps * (s.reverser === -1 ? -1 : 1);

    let detectedCrash: {
      zone: 'FRONT' | 'REAR';
      closingMps: number;
      hitAi?: AiTrainEntity;
      reason: string;
    } | null = null;

    for (const ai of s.aiTrains) {
      const sameLine = ai.trackId === s.playerTrackId || ai.trackId === 'SINGLE' || s.playerTrackId === 'SINGLE';
      if (!sameLine) continue;
      const aiHead = ai.distanceMeters;
      const aiTail = ai.direction === 1 ? ai.distanceMeters - ai.lengthMeters : ai.distanceMeters + ai.lengthMeters;
      const aiMin = Math.min(aiHead, aiTail);
      const aiMax = Math.max(aiHead, aiTail);
      const overlap = Math.max(playerSpanMin, aiMin) <= Math.min(playerSpanMax, aiMax) + 18;
      if (!overlap) continue;

      const signedAiV = ai.direction * ai.speedMps / scale;
      // Front hit vs rear coach hit determined by which half of player consist is closer to AI front
      const midConsist = (playerSpanMin + playerSpanMax) * 0.5;
      const isRear = aiHead < midConsist;
      const relClosing = isRear ? Math.max(0, signedAiV - signedPlayerV) : Math.max(0, signedPlayerV - signedAiV);
      const absImpact = Math.max(relClosing, isRear ? Math.abs(signedAiV) : 0);
      if (absImpact > 1.2 && (relClosing > 1.0 || Math.max(s.velocityMps, ai.speedMps) > 1.2)) {
        detectedCrash = {
          zone: isRear ? 'REAR' : 'FRONT',
          closingMps: relClosing > 1 ? relClosing : Math.max(s.velocityMps, ai.speedMps / scale),
          hitAi: ai,
          reason: isRear
            ? `Rear-end collision on tail coaches with ${ai.name}`
            : `Front collision with ${ai.name}`,
        };
        break;
      }
    }

    if (!detectedCrash && s.sharedTrackObstacleDistM !== null && s.sharedTrackObstacleDistM < 18) {
      const sharedClosing = Math.max(s.velocityMps, s.sharedTrackClosingMps);
      if (sharedClosing > 1.0) {
        detectedCrash = {
          zone: s.sharedTrackImpactZone,
          closingMps: sharedClosing,
          reason:
            s.sharedTrackImpactZone === 'REAR'
              ? 'Rear-end collision on rear coaches across occupied junction/crossover'
              : 'Shared-track collision on occupied junction/line',
        };
      }
    }

    if (!s.accident && detectedCrash) {
      const closing = detectedCrash.closingMps;
      const closingKmh = Math.round(closing * 3.6);
      const isRear = detectedCrash.zone === 'REAR';
      if (detectedCrash.hitAi) {
        detectedCrash.hitAi.speedMps = 0;
        detectedCrash.hitAi.aspect = 'STOP';
      }
      s.accident = true;
      s.emergencyBrake = true;
      s.autoStop = false;
      s.autoStopTarget = 'NONE';
      s.driveMode = 'NORMAL';
      s.throttle = 0;
      s.serviceBrake = 1;
      s.collisionImpactSpeedKmh = closingKmh;
      s.collisionSeverity = closingKmh > 60 ? 'SEVERE' : closingKmh > 25 ? 'MODERATE' : 'MINOR';
      s.collisionImpactZone = detectedCrash.zone;
      s.collisionShake = Math.min(1.0, Math.max(0.38, closingKmh / 55));

      // Propagate realistic coupler compression wave + localized derailment jolt from FRONT or REAR!
      const nCoaches = this.coachCouplerVels.length;
      for (let c = 0; c < nCoaches; c++) {
        const idxDist = isRear ? nCoaches - 1 - c : c;
        const mag = Math.min(2.6, closing * 0.16) * Math.pow(0.84, idxDist);
        this.coachCouplerVels[c] = isRear ? mag : -mag;
        // Buckling yaw jolt on impacted coaches (tail 3 coaches for rear crash, front 2 for head crash)
        const hitCoach = isRear ? c >= nCoaches - 3 : c <= 2;
        s.collisionCoachJoltYaw[c] = hitCoach ? (c % 2 === 0 ? 1 : -1) * Math.min(0.14, closing * 0.0045) : 0;
      }

      // Rear-end impact jolts train forward briefly before E-brake stops it; front hit arrests forward speed sharply
      s.velocityMps = isRear ? Math.min(8, Math.max(s.velocityMps + closing * 0.22, 3.5)) : Math.min(s.velocityMps * 0.25, 6);
      s.speedKmh = s.velocityMps * 3.6;
      s.score = Math.max(0, s.score - 300);
      s.signalViolations++;
      s.accidentInfo = `${s.collisionSeverity} ${detectedCrash.reason} at ${closingKmh} km/h!`;
      s.statusMessage = `ACCIDENT! ${s.accidentInfo}`;
      this.enforceAccidentStopSignal(s.accidentInfo);
    }

    // auto stop: either smart station stop-marker targeting OR immediate comfortable halt
    if (s.autoStop && !s.emergencyBrake) {
      if (s.autoStopTarget === 'STATION' && upcomingStop) {
        const distToStop = upcomingStop.distanceFromOriginKm * 1000 - s.distanceMeters;
        const v = s.velocityMps;
        if (distToStop <= 2.5 && v < 1.2) {
          s.throttle = 0;
          s.serviceBrake = 0.7;
          if (v < 0.08) {
            s.autoStop = false;
            s.autoStopTarget = 'NONE';
          }
        } else if (distToStop > 1150) {
          // Ease speed smoothly toward 75 km/h while entering 1:1 station approach zone
          s.throttle = v < 18 ? 0.35 : 0;
          s.serviceBrake = v > 23 ? 0.28 : 0;
        } else {
          const aNeed = (v * v) / (2 * Math.max(0.5, distToStop));
          if (aNeed >= 0.58 || distToStop <= 18) {
            s.throttle = 0;
            const reqBrake = (Math.max(0.45, aNeed) * this.totalMassKg) / this.maxServiceBrakeN;
            s.serviceBrake = Math.max(0.12, Math.min(1.0, reqBrake));
          } else {
            const sigCapMps =
              s.nextSignalAspect === 'FLASHING_YELLOW'
                ? 8.5
                : s.nextSignalAspect === 'CAUTION'
                  ? 15.0
                  : s.nextSignalAspect === 'PRELIM_CAUTION'
                    ? 22.0
                    : 19.5;
            const targetApproach = Math.min(
              s.postedSpeedLimitKmh / 3.6,
              sigCapMps,
              Math.max(5.5, Math.sqrt(2 * 0.50 * Math.max(1, distToStop))),
            );
            if (v < targetApproach - 0.8) {
              s.throttle = 0.38;
              s.serviceBrake = 0;
            } else {
              s.throttle = 0;
              s.serviceBrake = 0;
            }
          }
        }
      } else {
        s.throttle = 0;
        if (s.velocityMps < 0.08) {
          s.autoStop = false;
          s.autoStopTarget = 'NONE';
          s.serviceBrake = 0.4;
          s.statusMessage = 'Train stopped.';
        } else {
          const decel = s.velocityMps > 40 ? 1.6 : s.velocityMps > 8 ? 1.1 : 0.7;
          s.serviceBrake = Math.max(0.12, Math.min(1, (decel * this.totalMassKg) / this.maxServiceBrakeN));
        }
      }
    }

    // cruise control: hold / reach the target speed, automatically obeying limits, Yellow caution, & stopping before Red STOP!
    if (s.driveMode === 'CRUISE' && !s.emergencyBrake && !s.doorsOpen) {
      const stopHoldDist = sameDirAhead ? Math.max(0, gapReal - HOLD_BUFFER_M - 18) : Math.max(0, s.nextSignalDistanceMeters - 40);
      const redCapKmh =
        s.nextSignalAspect === 'STOP'
          ? stopHoldDist <= 4
            ? 0
            : Math.sqrt(2 * 0.48 * stopHoldDist) * 3.6
          : TOP_SPEED_KMH;
      const sigLimitKmh =
        s.nextSignalAspect === 'FLASHING_YELLOW'
          ? 30
          : s.nextSignalAspect === 'CAUTION'
            ? 55
            : s.nextSignalAspect === 'PRELIM_CAUTION'
              ? 85
              : TOP_SPEED_KMH;
      const capKmh = Math.min(
        s.cruiseTargetKmh,
        s.postedSpeedLimitKmh,
        sigLimitKmh,
        redCapKmh,
      );
      const err = capKmh - s.speedKmh;
      s.throttle = capKmh <= 1 ? 0 : Math.max(0, Math.min(1, err * 0.06));
      s.serviceBrake = capKmh <= 1 ? 0.85 : err < -2 ? Math.min(0.85, -err * 0.04) : 0;
    }
    // Automatic train protection: supervises auto-stop and cruise so the train obeys STOP/CAUTION signals & trains ahead
    s.atpActive = (s.autoStop || s.driveMode === 'CRUISE') && !s.accident;
    s.autoHoldReason = null;
    if (s.atpActive && (sameDirAhead || s.nextSignalAspect === 'STOP') && !s.emergencyBrake) {
      const v = s.velocityMps;
      const holdDist = sameDirAhead ? gapReal - HOLD_BUFFER_M : Math.max(0, s.nextSignalDistanceMeters - 25);
      const aSvc = this.maxServiceBrakeN / this.totalMassKg;
      const aNeed = (v * v) / (2 * Math.max(0.5, holdDist));
      const vAllowed = holdDist <= 0 ? 0 : Math.sqrt(2 * 0.55 * holdDist);
      if (s.nextSignalAspect === 'STOP' && holdDist < 220 && v > 2 && aNeed > aSvc * 1.05) {
        s.emergencyBrake = true;
        s.throttle = 0;
        s.serviceBrake = 1;
        // Preserve autoStop Target if auto-stopping into station so it resumes once Red turns Green!
        s.autoHoldReason = 'ATP Emergency Hold — RED signal / train ahead';
        s.statusMessage = 'ATP: AUTOMATIC EMERGENCY BRAKE — train ahead!';
      } else if (s.nextSignalAspect === 'STOP' || (sameDirAhead && gapReal < 1800)) {
        if (s.nextSignalAspect === 'STOP' && holdDist < 45) {
          s.throttle = 0;
        }
        if (v > vAllowed * 0.88 || holdDist < 12) {
          s.throttle = 0;
          s.serviceBrake = Math.max(s.serviceBrake, Math.max(0.18, Math.min(1, (aNeed * 1.25 * this.totalMassKg) / this.maxServiceBrakeN)));
        }
        if ((s.nextSignalAspect === 'CAUTION' || s.nextSignalAspect === 'FLASHING_YELLOW') && s.speedKmh > (s.nextSignalAspect === 'FLASHING_YELLOW' ? 32 : 52)) {
          s.throttle = 0;
          s.serviceBrake = Math.max(s.serviceBrake, 0.35);
        }
        if (s.nextSignalAspect === 'STOP' && holdDist < 28 && v < 1.5) {
          s.throttle = 0;
          s.serviceBrake = Math.max(s.serviceBrake, 0.85);
          s.autoHoldReason = 'Holding at RED signal — train ahead';
          s.statusMessage = s.autoHoldReason;
        }
      }
    } else if (s.emergencyBrake && !s.accident && s.velocityMps < 0.05 && s.atpActive && s.nextSignalAspect !== 'STOP') {
      s.emergencyBrake = false;
      s.serviceBrake = 0.4;
      s.statusMessage = 'Signal cleared — resuming under ATP supervision.';
    }
    const boost = s.driveMode === 'FAST' ? 2.6 : s.driveMode === 'SLOW' ? 0.45 : 1;

    // Section 5.2 longitudinal physics (prevent movement if doors are open at platform)
    const effectiveThrottle = s.doorsOpen || s.reverser === 0 || s.emergencyBrake ? 0 : s.throttle;
    const maxEffort = this.maxTractiveEffortN * effectiveThrottle * boost;
    const fTraction =
      s.velocityMps > 0.5 && this.maxPowerW > 0
        ? Math.min(maxEffort, (this.maxPowerW * boost * effectiveThrottle) / s.velocityMps)
        : maxEffort;

    const fRolling = s.velocityMps > 0.001 ? this.rollingCoeff * this.totalMassKg * GRAVITY : 0;
    const fAero = this.aeroCoeff * s.velocityMps * s.velocityMps;
    const fGrade = this.totalMassKg * GRAVITY * (s.currentGradientPerMille / 1000);
    const fBrake =
      s.velocityMps > 0.001
        ? s.emergencyBrake
          ? this.maxEmergencyBrakeN
          : this.maxServiceBrakeN * s.serviceBrake
        : 0;

    let fNet = fTraction - fBrake - fRolling - fAero - fGrade;
    if (s.velocityMps <= 0.001 && fTraction <= 0 && fNet < 0) fNet = 0;

    const accel = fNet / this.totalMassKg;
    const vNext = Math.min(TOP_SPEED_KMH / 3.6, Math.max(0, s.velocityMps + accel * dt));
    const effectiveAccel = (vNext - s.velocityMps) / dt;
    const dsVisual = Math.max(0, s.velocityMps * dt + 0.5 * effectiveAccel * dt * dt) * s.reverser;

    // 80:8 route compression in open run (>1.2 km from any station); 1:1 near stations for true braking & docking
    const nearStationDist = this.timetable.stops.reduce((best, st) => {
      const diff = Math.abs(st.distanceFromOriginKm * 1000 - s.distanceMeters);
      return Math.min(best, diff);
    }, Infinity);
    const routeScale = nearStationDist < 1200 ? 1 : nearStationDist < 2200 ? 1 + ((nearStationDist - 1200) / 1000) * (OPEN_RUN_SCALE - 1) : OPEN_RUN_SCALE;
    const dsRoute = dsVisual * routeScale;

    if (s.emergencyBrake && !s.accident && vNext < 0.05 && s.statusMessage.startsWith('ATP')) {
      s.emergencyBrake = false;
      s.serviceBrake = 0.8;
      s.statusMessage = 'ATP: Train stopped safely. Waiting for signal to clear.';
    }
    s.accelerationMps2 = effectiveAccel;
    s.velocityMps = vNext;
    s.speedKmh = vNext * 3.6;
    s.visualDistanceMeters = Math.max(0, s.visualDistanceMeters + dsVisual);
    s.distanceMeters = Math.max(0, Math.min(this.totalRouteMeters, s.distanceMeters + dsRoute));
    s.wheelAngleRad += Math.abs(dsVisual) / DEFAULT_SIM_CONFIG.coaches.wheelRadiusM;
    const targetBp = s.emergencyBrake ? 0.0 : Math.max(3.1, 5.0 - s.serviceBrake * 1.8);
    s.bpPressureBar += (targetBp - s.bpPressureBar) * Math.min(1, dt * (s.emergencyBrake ? 8.5 : 3.2));
    s.mrPressureBar += ((s.emergencyBrake ? 6.8 : 8.0) - s.mrPressureBar) * Math.min(1, dt * 1.8);
    // Subtle normal coupler stretch under traction / compression under braking
    this.coachCouplerVels[0] += (-effectiveAccel * 0.05) * dt;
    if (routeScale > 1 && dsVisual > 0) {
      s.simTimeSec += dt * (routeScale - 1);
      s.clockHhMmSs = formatClock(s.simTimeSec);
    }

    // Location-based environment zone detection (City, Industrial, Village, Forest, River Bridge, Mountain, Farmland)
    const curChunkKm = Math.floor(s.visualDistanceMeters / 1000);
    const biomeInfo = biomeForChunkIndex(curChunkKm, s.distanceMeters / 1000);
    const isBridgeHere = biomeInfo.biome === 'RIVER_BRIDGE';
    const cycleBase = Math.floor(s.visualDistanceMeters / 12000) * 12000;
    const bridgeCandidates = [cycleBase + 2150, cycleBase + 10250, cycleBase + 14150].filter(
      (p) => p > s.visualDistanceMeters,
    );
    const distToBridge = bridgeCandidates.length > 0 ? bridgeCandidates[0] - s.visualDistanceMeters : 99999;
    s.nextBridgeDistanceMeters = distToBridge > 0 && distToBridge < 1600 ? distToBridge : null;

    s.geo = queryLiveGeoContext(s.distanceMeters);
    if (nearStationDist < 1400) {
      const nearest = this.timetable.stops.reduce((best, st) =>
        Math.abs(st.distanceFromOriginKm * 1000 - s.distanceMeters) < Math.abs(best.distanceFromOriginKm * 1000 - s.distanceMeters) ? st : best,
      );
      s.environmentZone = 'CITY';
      s.environmentLabel = `${nearest.stationCode} CITY & STATION`;
    } else if (s.passingStation && Math.abs(s.passingStation.distanceMeters) < 500) {
      s.environmentZone = 'VILLAGE';
      s.environmentLabel = `${s.passingStation.name} (PASSING)`;
    } else {
      s.environmentZone = biomeInfo.biome;
      s.environmentLabel = isBridgeHere ? 'RIVER & STEEL BRIDGE' : biomeInfo.label;
    }

    // Overspeed & SPAD checks (Section 19)
    this.overspeedCooldown = Math.max(0, this.overspeedCooldown - dt);
    this.spadCooldown = Math.max(0, this.spadCooldown - dt);

    const effectiveMaxKmh =
      s.temporarySpeedLimitKmh != null
        ? Math.min(HIGH_SPEED_CRITICAL_KMH, s.temporarySpeedLimitKmh + 8)
        : HIGH_SPEED_CRITICAL_KMH;
    if (s.speedKmh > effectiveMaxKmh && this.overspeedCooldown <= 0) {
      s.overspeedViolations++;
      s.score = Math.max(0, s.score - 25);
      this.overspeedCooldown = 10;
      s.statusMessage = `OVERSPEED (${Math.round(s.speedKmh)} km/h > ${effectiveMaxKmh} km/h)! Apply Brake (X).`;
    }

    if (s.nextSignalAspect === 'STOP' && (s.trainAheadGapMeters ?? 9999) < HOLD_BUFFER_M && s.speedKmh > 8 && this.spadCooldown <= 0) {
      s.signalViolations++;
      s.score = Math.max(0, s.score - 100);
      this.spadCooldown = 15;
      s.statusMessage = 'SIGNAL VIOLATION: Passed Red Aspect!';
    }

    // Passenger exchange step while stationary at origin or platform
    const prevExchangePhase = s.passengers.exchangePhase;
    if (s.velocityMps <= 0.18 && (s.stopPhase === 'IN_ZONE' || s.stopPhase === 'DOORS_OPEN' || (s.nextStopIndex === 1 && s.distanceMeters < 60))) {
      this.passengerSim.stepExchange(dt, s.doorsOpen, true, this.stopDwellTotalSec);
      if (s.nextStopIndex === 1 && s.distanceMeters < 60 && s.stopPhase === 'READY' && s.doorsOpen && s.dwellSecondsRemaining > 0) {
        s.dwellSecondsRemaining = Math.max(0, s.dwellSecondsRemaining - dt);
        if (s.dwellSecondsRemaining <= 0) {
          this.passengerSim.flushCurrentStation();
          s.doorsOpen = false;
          s.statusMessage = `Boarding complete at ${this.timetable.stops[0]?.stationCode ?? ''}! Doors closed — set throttle (W) to depart!`;
          s.passengers = this.passengerSim.getSnapshot();
        }
      }
    }
    if (s.velocityMps > 0.45 && this.passengerSim.isExchangeInProgress()) {
      this.passengerSim.handleEarlyDeparture();
      s.score = Math.max(0, s.score - 50);
      s.statusMessage = `Early departure violation! Left waiting passengers behind (-50 pts).`;
      s.passengers = this.passengerSim.getSnapshot();
    } else if (s.velocityMps > 0.45 && prevExchangePhase === 'COMPLETED') {
      this.passengerSim.markDeparting();
      s.passengers = this.passengerSim.getSnapshot();
    }

    // Station approach, stopping marker, boarding dwell (Section 5.5)
    const nextStop = this.timetable.stops[s.nextStopIndex];
    if (nextStop) {
      const targetMeters = nextStop.distanceFromOriginKm * 1000;
      const distToStop = targetMeters - s.distanceMeters;

      if (distToStop < -45) {
        if (s.nextStopIndex === this.timetable.stops.length - 1 && distToStop < -65 && s.speedKmh > 4 && !s.accident) {
          s.accident = true;
          s.emergencyBrake = true;
          s.autoStop = false;
          s.autoStopTarget = 'NONE';
          s.driveMode = 'NORMAL';
          s.throttle = 0;
          s.serviceBrake = 1;
          s.velocityMps = 0;
          s.speedKmh = 0;
          s.score = Math.max(0, s.score - 250);
          s.accidentInfo = `Buffer stop overrun at terminal ${nextStop.stationCode}!`;
          s.statusMessage = `ACCIDENT! ${s.accidentInfo}`;
          this.enforceAccidentStopSignal(s.accidentInfo);
        } else {
          s.stopPhase = 'OVERSHOT';
          s.statusMessage = `Overshot ${nextStop.stationCode}! Reverse (R) or continue to next stop.`;
          if (distToStop < -500 && s.nextStopIndex < this.timetable.stops.length - 1) {
            this.passengerSim.handleStationSkipped(s.nextStopIndex);
            s.score = Math.max(0, s.score - 60);
            s.nextStopIndex++;
            s.stopPhase = 'EN_ROUTE';
            s.passengers = this.passengerSim.getSnapshot();
          }
        }
      } else if (Math.abs(distToStop) <= 45) {
        if (s.velocityMps <= 0.15) {
          if (s.stopPhase === 'EN_ROUTE' || s.stopPhase === 'APPROACHING') {
            s.stopPhase = 'IN_ZONE';
            s.doorsOpen = true;
            this.stopDwellTotalSec = Math.min(15, Math.max(11, 10 + Math.round(nextStop.haltMinutes * 0.8)));
            s.dwellSecondsRemaining = this.stopDwellTotalSec;
            this.passengerSim.beginStationExchange(s.nextStopIndex);
            const scheduledSec = parseHhMmToSec(nextStop.arrival, nextStop.dayOffset);
            const onTime = s.simTimeSec <= scheduledSec + 120;
            if (onTime) s.onTimeStops++;
            s.completedStops++;
            s.score += onTime ? 150 : 75;
            s.statusMessage = `Stopped at ${nextStop.stationCode}! Alighting & boarding passengers...`;
            s.passengers = this.passengerSim.getSnapshot();
          } else if (s.stopPhase === 'IN_ZONE' || s.stopPhase === 'DOORS_OPEN') {
            s.stopPhase = 'DOORS_OPEN';
            if (s.doorsOpen) {
              s.dwellSecondsRemaining = Math.max(0, s.dwellSecondsRemaining - dt);
            }
            const exDone = !this.passengerSim.isExchangeInProgress();
            if (s.dwellSecondsRemaining <= 0 && (exDone || s.doorsOpen)) {
              this.passengerSim.flushCurrentStation();
              s.doorsOpen = false;
              s.stopPhase = 'READY';
              s.score += 40;
              if (s.nextStopIndex >= this.timetable.stops.length - 1) {
                s.journeyFinished = true;
                s.statusMessage = `Arrived at final destination ${nextStop.stationCode}! Journey Complete!`;
              } else {
                s.nextStopIndex++;
                s.stopPhase = 'EN_ROUTE';
                s.statusMessage = `Boarding complete at ${nextStop.stationCode}. Depart for ${this.timetable.stops[s.nextStopIndex].stationCode}!`;
              }
              s.passengers = this.passengerSim.getSnapshot();
            }
          }
        } else {
          s.stopPhase = 'APPROACHING';
        }
      } else if (distToStop <= 1500) {
        s.stopPhase = 'APPROACHING';
      } else if (s.distanceMeters > 100 && s.stopPhase === 'READY') {
        s.stopPhase = 'EN_ROUTE';
      }
    }

    // Throttle passenger snapshot refresh during active exchange (4 Hz) or on phase transition
    this.passengerSnapAccum += dt;
    if (this.passengerSnapAccum >= 0.25 || this.passengerSim.isExchangeInProgress()) {
      if (this.passengerSnapAccum >= 0.22) {
        this.passengerSnapAccum = 0;
        s.passengers = this.passengerSim.getSnapshot();
      }
    }
  }
}
