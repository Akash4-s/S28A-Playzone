import type { RouteGraphResponse, TimetableResponse, TrainFormationResponse } from '../types';
import { biomeForChunkIndex, type WorldBiome } from './world/routeWorldData';
import { queryLiveGeoContext } from './world/geoProjection';
import type { LiveGeoContext } from './world/geoTypes';
import { RailwaySignalAndWarningController } from './world/signalSystem';
import { DEFAULT_SIM_CONFIG } from './world/simulationConfig';
import type { CollisionWarningStatus } from './world/signalTypes';

export type ReverserMode = -1 | 0 | 1;
export type CameraMode = 'CAB' | 'CHASE' | 'TRACKSIDE' | 'DRONE' | 'WALK';
export type SignalAspect = 'PROCEED' | 'CAUTION' | 'STOP';
export type StopPhase = 'EN_ROUTE' | 'APPROACHING' | 'IN_ZONE' | 'DOORS_OPEN' | 'READY' | 'OVERSHOT';

export interface AiTrainEntity {
  id: string;
  name: string;
  direction: 1 | -1; // +1 same direction, -1 oncoming opposite track
  distanceMeters: number;
  speedMps: number;
  aspect: SignalAspect;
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
  nextSignalAspect: SignalAspect;
  nextSignalDistanceMeters: number;
  signalInstruction: string;
  signalTargetSpeedKmh: number;
  sharedTrackObstacleDistM: number | null;
  warning: CollisionWarningStatus;
  bpPressureBar: number;
  mrPressureBar: number;
  wheelAngleRad: number;
  coachCouplerOffsets: number[];
  collisionImpactSpeedKmh: number;
  collisionSeverity: 'NONE' | 'MINOR' | 'MODERATE' | 'SEVERE';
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
}

const GRAVITY = 9.80665;
const HOLD_BUFFER_M = 120;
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
  private readonly signalController = new RailwaySignalAndWarningController(DEFAULT_SIM_CONFIG);
  private readonly coachCouplerVels: number[] = Array(8).fill(0);
  private overspeedCooldown = 0;
  private spadCooldown = 0;

  constructor(
    public readonly timetable: TimetableResponse,
    public readonly graph: RouteGraphResponse,
    public readonly formation: TrainFormationResponse,
    startTimeHhMm = '06:35',
    aiCount = 4,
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
    this.totalRouteMeters = cum;

    const aiTrains: AiTrainEntity[] = [];
    // keep AI traffic inside the route (short journeys) and never right at the start platform
    const aiStart = (d: number) => (cum > 12000 ? 4000 + (d % Math.max(1000, cum - 8000)) : 4000);
    for (let i = 0; i < aiCount; i++) {
      const oncoming = i % 2 === 0;
      aiTrains.push({
        id: `AI_${12000 + i * 17}`,
        name: oncoming ? `AI Express ${12000 + i * 17} (Down)` : `AI Freight ${54000 + i * 11}`,
        direction: oncoming ? -1 : 1,
        distanceMeters: aiStart(oncoming ? 18000 + i * 65000 : 8000 + i * 75000),
        speedMps: oncoming ? 26 : 19,
        aspect: 'PROCEED',
      });
    }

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
      nextSignalAspect: 'PROCEED',
      nextSignalDistanceMeters: 800,
      signalInstruction: 'Proceed up to permitted speed',
      signalTargetSpeedKmh: graph.edges[0]?.maxSpeedKmh ?? 110,
      sharedTrackObstacleDistM: null,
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
      collisionShake: 0,
      nextStopIndex: 1, // Stop 0 is NDLS origin; target first intermediate stop SNP
      stopPhase: 'READY', // At NDLS origin ready for 06:40 departure
      dwellSecondsRemaining: 0,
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
      statusMessage: `Origin ${timetable.stops[0]?.stationCode ?? ''}: Close doors (E), set throttle (W) to depart!`,
    };
  }

  private routeScaleAt(distanceMeters: number): number {
    const near = this.timetable.stops.reduce((best, st) => Math.min(best, Math.abs(st.distanceFromOriginKm * 1000 - distanceMeters)), Infinity);
    return near < 1200 ? 1 : near < 2200 ? 1 + ((near - 1200) / 1000) * (OPEN_RUN_SCALE - 1) : OPEN_RUN_SCALE;
  }

  /** After an accident: clear wreckage/overshoot, back train safely behind signal, and allow cautious restart. */
  public clearAccident(): void {
    const s = this.state;
    if (!s.accident) return;
    const blocker = s.aiTrains.filter((a) => a.direction === 1 && a.distanceMeters > s.distanceMeters - 500).sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
    if (blocker) blocker.distanceMeters = Math.min(this.totalRouteMeters - 500, blocker.distanceMeters + 15000);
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
    s.collisionShake = 0;
    s.coachCouplerOffsets.fill(0);
    this.coachCouplerVels.fill(0);
    s.serviceBrake = 0.6;
    s.throttle = 0;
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
      this.state.statusMessage = 'Cannot operate passenger doors while moving!';
      return;
    }
    this.state.doorsOpen = !this.state.doorsOpen;
    this.state.statusMessage = this.state.doorsOpen
      ? 'Passenger doors opened.'
      : 'Doors closed. Clear to proceed.';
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

    // Update AI trains & evaluate block signals (Section 9)
    for (const ai of s.aiTrains) {
      ai.distanceMeters += ai.direction * ai.speedMps * dt;
      if (ai.distanceMeters < 0) ai.distanceMeters = this.totalRouteMeters - 1000;
      if (ai.distanceMeters > this.totalRouteMeters) {
        const safeWrap = Math.min(4000, this.totalRouteMeters * 0.2);
        ai.distanceMeters = Math.abs(safeWrap - s.distanceMeters) < 4000 ? Math.min(this.totalRouteMeters - 500, s.distanceMeters + 8000) : safeWrap;
      }
    }

    const scale = this.routeScaleAt(s.distanceMeters);
    s.routeScale = scale;
    const sameDirAhead = s.aiTrains
      .filter((a) => a.direction === 1 && a.distanceMeters > s.distanceMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)[0];

    const gapReal = sameDirAhead ? (sameDirAhead.distanceMeters - s.distanceMeters) / scale : 99999;
    const sigEval = this.signalController.evaluate({
      distanceMeters: s.distanceMeters,
      visualDistanceMeters: s.visualDistanceMeters,
      velocityMps: s.velocityMps,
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
      aiTrains: s.aiTrains,
      sharedTrackObstacleDistM: s.sharedTrackObstacleDistM,
    });
    s.trainAheadGapMeters = sigEval.occupiedAheadMeters;
    s.nextSignalAspect = sigEval.aspect;
    s.nextSignalDistanceMeters = sigEval.signalDistanceMeters;
    s.signalInstruction = sigEval.instruction;
    s.signalTargetSpeedKmh = sigEval.targetSpeedKmh;
    s.warning = sigEval.warning;

    for (const a of s.aiTrains) {
      if (a.direction !== 1) { a.aspect = 'PROCEED'; continue; }
      a.aspect = a === sameDirAhead ? s.nextSignalAspect : 'PROCEED';
    }

    // Collision detection with AI train ahead OR oncoming shared-track obstacle
    const minObstacleGap = Math.min(gapReal, s.sharedTrackObstacleDistM ?? 99999);
    if (!s.accident && minObstacleGap < 25) {
      const hitAi = gapReal <= (s.sharedTrackObstacleDistM ?? 99999);
      const closing = hitAi && sameDirAhead ? s.velocityMps - sameDirAhead.speedMps / scale : s.velocityMps;
      if (closing > 1) {
        const closingKmh = Math.round(closing * 3.6);
        s.accident = true;
        s.emergencyBrake = true;
        s.autoStop = false;
        s.autoStopTarget = 'NONE';
        s.driveMode = 'NORMAL';
        s.throttle = 0;
        s.serviceBrake = 1;
        s.collisionImpactSpeedKmh = closingKmh;
        s.collisionSeverity = closingKmh > 60 ? 'SEVERE' : closingKmh > 25 ? 'MODERATE' : 'MINOR';
        s.collisionShake = Math.min(1.0, Math.max(0.3, closingKmh / 65));
        // Coupler compression shock wave down consist
        for (let c = 0; c < this.coachCouplerVels.length; c++) {
          this.coachCouplerVels[c] = -Math.min(2.2, closing * 0.14) * Math.pow(0.84, c);
        }
        s.velocityMps = Math.min(s.velocityMps * 0.25, 6);
        s.speedKmh = s.velocityMps * 3.6;
        s.score = Math.max(0, s.score - 300);
        s.signalViolations++;
        s.accidentInfo = hitAi && sameDirAhead
          ? `${s.collisionSeverity} collision with ${sameDirAhead.name} at ${closingKmh} km/h closing speed.`
          : `${s.collisionSeverity} shared-track collision on occupied junction/line at ${closingKmh} km/h!`;
        s.statusMessage = `ACCIDENT! ${s.accidentInfo}`;
      }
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
            const targetApproach = Math.min(
              s.postedSpeedLimitKmh / 3.6,
              s.nextSignalAspect === 'CAUTION' ? 15.0 : 19.5,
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
      const capKmh = Math.min(
        s.cruiseTargetKmh,
        s.postedSpeedLimitKmh,
        s.nextSignalAspect === 'CAUTION' ? 55 : TOP_SPEED_KMH,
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
        if (s.nextSignalAspect === 'CAUTION' && s.speedKmh > 52) {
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
        } else {
          s.stopPhase = 'OVERSHOT';
          s.statusMessage = `Overshot ${nextStop.stationCode}! Reverse (R) or continue to next stop.`;
          if (distToStop < -500 && s.nextStopIndex < this.timetable.stops.length - 1) {
            s.nextStopIndex++;
            s.stopPhase = 'EN_ROUTE';
          }
        }
      } else if (Math.abs(distToStop) <= 45) {
        if (s.velocityMps <= 0.15) {
          if (s.stopPhase === 'EN_ROUTE' || s.stopPhase === 'APPROACHING') {
            s.stopPhase = 'IN_ZONE';
            s.doorsOpen = true;
            s.dwellSecondsRemaining = Math.max(10, nextStop.haltMinutes * 5);
            const scheduledSec = parseHhMmToSec(nextStop.arrival, nextStop.dayOffset);
            const onTime = s.simTimeSec <= scheduledSec + 120;
            if (onTime) s.onTimeStops++;
            s.completedStops++;
            s.score += onTime ? 150 : 75;
            s.statusMessage = `Stopped at ${nextStop.stationCode}! Boarding passengers...`;
          } else if (s.stopPhase === 'IN_ZONE' || s.stopPhase === 'DOORS_OPEN') {
            s.stopPhase = 'DOORS_OPEN';
            s.dwellSecondsRemaining = Math.max(0, s.dwellSecondsRemaining - dt);
            if (s.dwellSecondsRemaining <= 0) {
              s.doorsOpen = false;
              s.stopPhase = 'READY';
              if (s.nextStopIndex >= this.timetable.stops.length - 1) {
                s.journeyFinished = true;
                s.statusMessage = `Arrived at final destination ${nextStop.stationCode}! Journey Complete!`;
              } else {
                s.nextStopIndex++;
                s.stopPhase = 'EN_ROUTE';
                s.statusMessage = `Boarding complete at ${nextStop.stationCode}. Depart for ${this.timetable.stops[s.nextStopIndex].stationCode}!`;
              }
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
  }
}
