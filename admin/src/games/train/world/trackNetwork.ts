import type { PlatformSelection } from './signalTypes';

export type TrackKind = 'MAIN_LINE' | 'PLATFORM_TRACK' | 'TURNOUT' | 'CROSSOVER';

export interface TrackNode {
  id: string;
  x: number;
  localZ: number;
  kind: 'MAIN' | 'SWITCH' | 'PLATFORM_END' | 'BUFFER';
}

export interface TrackConnection {
  fromSegmentId: string;
  toSegmentId: string;
  viaNodeId: string;
  switchId?: string;
}

export interface TrackSegment {
  id: string;
  kind: TrackKind;
  name: string;
  startNodeId: string;
  endNodeId: string;
  xStart: number;
  zStart: number;
  xEnd: number;
  zEnd: number;
  lengthMeters: number;
  maxSpeedKmh: number;
  platformNumber?: number;
}

export interface PlatformTrack extends TrackSegment {
  kind: 'PLATFORM_TRACK';
  platformNumber: number;
}

export interface MainLineTrack extends TrackSegment {
  kind: 'MAIN_LINE';
}

export interface TrackSwitch {
  id: string;
  nodeId: string;
  localZ: number;
  normalSegmentId: string;
  divergingSegmentId: string;
  position: 'NORMAL' | 'REVERSE';
  locked: boolean;
}

export interface TrackJunction {
  id: string;
  stationCode: string;
  switches: TrackSwitch[];
  segments: TrackSegment[];
  connections: TrackConnection[];
}

export interface SplinePose {
  x: number;
  yaw: number;
  curvature: number;
  bankRad: number;
  onLoop: boolean;
  trackId: 'UP' | 'DN' | 'LOOP_W' | 'LOOP_E1' | 'LOOP_E2';
  segmentKind: TrackKind;
}

export function evalHermite(
  localZ: number,
  zHigh: number,
  xHigh: number,
  zLow: number,
  xLow: number,
): { x: number; yaw: number; curvature: number } {
  const span = Math.max(1, zHigh - zLow);
  const s = Math.max(0, Math.min(1, (zHigh - localZ) / span));
  const smooth = s * s * (3 - 2 * s);
  const dx = xLow - xHigh;
  const dxFwd = (dx * 6 * s * (1 - s)) / span;
  // Second derivative d2x/dz2 for realistic track banking/cant & bogie swing
  const d2x = (dx * 6 * (1 - 2 * s)) / (span * span);
  return {
    x: xHigh + dx * smooth,
    yaw: Math.atan2(-dxFwd, 1),
    curvature: d2x,
  };
}

/**
 * Validated Railway Track Graph (`TrackNetworkManager` + `TrackSwitchController`).
 * Models physical platform-to-mainline continuity across PF 1..5 using real turnouts and crossovers,
 * validates every route graph edge for zero broken gaps, and drives both train movement and 3D switch animation.
 */
export class TrackNetworkManager {
  public readonly junctions = new Map<string, TrackJunction>();
  private readonly activeSwitches = new Map<string, PlatformSelection>();
  private readonly pointMismatches = new Map<string, boolean>();
  private readonly routeLocks = new Map<string, { pf: PlatformSelection; direction: 1 | -1; trainId: string }>();

  public ensureStationJunction(stationCode: string, platformCount = 5): TrackJunction {
    const existing = this.junctions.get(stationCode);
    if (
      existing &&
      (platformCount < 4 || existing.segments.some((s) => s.id === 'SEG_PF4_IN')) &&
      (platformCount < 5 || existing.segments.some((s) => s.id === 'SEG_PF5_IN'))
    ) {
      return existing;
    }

    const nodes: Record<string, TrackNode> = {
      N_APP_UP: { id: 'N_APP_UP', x: 0, localZ: 530, kind: 'SWITCH' },
      N_XO_IN: { id: 'N_XO_IN', x: 0, localZ: 465, kind: 'SWITCH' },
      N_PF1_IN: { id: 'N_PF1_IN', x: 0, localZ: 415, kind: 'SWITCH' },
      N_PF1_S: { id: 'N_PF1_S', x: -12.0, localZ: 320, kind: 'PLATFORM_END' },
      N_PF1_E: { id: 'N_PF1_E', x: -12.0, localZ: -100, kind: 'PLATFORM_END' },
      N_PF1_OUT: { id: 'N_PF1_OUT', x: 0, localZ: -195, kind: 'SWITCH' },
      N_DN_IN: { id: 'N_DN_IN', x: 6.5, localZ: 415, kind: 'SWITCH' },
      N_PF4_S: { id: 'N_PF4_S', x: 17.2, localZ: 320, kind: 'PLATFORM_END' },
      N_PF4_E: { id: 'N_PF4_E', x: 17.2, localZ: -100, kind: 'PLATFORM_END' },
      N_DN_OUT: { id: 'N_DN_OUT', x: 6.5, localZ: -195, kind: 'SWITCH' },
      N_XO_OUT: { id: 'N_XO_OUT', x: 0, localZ: -245, kind: 'SWITCH' },
      N_PF5_IN_DN: { id: 'N_PF5_IN_DN', x: 6.5, localZ: 480, kind: 'SWITCH' },
      N_PF5_S: { id: 'N_PF5_S', x: 23.8, localZ: 365, kind: 'PLATFORM_END' },
      N_PF5_E: { id: 'N_PF5_E', x: 23.8, localZ: -155, kind: 'PLATFORM_END' },
      N_PF5_OUT_DN: { id: 'N_PF5_OUT_DN', x: 6.5, localZ: -270, kind: 'SWITCH' },
      N_EXIT_UP: { id: 'N_EXIT_UP', x: 0, localZ: -320, kind: 'MAIN' },
    };
    void nodes;

    const seg = (
      id: string,
      kind: TrackKind,
      name: string,
      startNodeId: string,
      endNodeId: string,
      xStart: number,
      zStart: number,
      xEnd: number,
      zEnd: number,
      maxSpeedKmh: number,
      platformNumber?: number,
    ): TrackSegment => ({
      id,
      kind,
      name,
      startNodeId,
      endNodeId,
      xStart,
      zStart,
      xEnd,
      zEnd,
      lengthMeters: Math.hypot(xEnd - xStart, zEnd - zStart),
      maxSpeedKmh,
      platformNumber,
    });

    const segments: TrackSegment[] = [
      seg('SEG_UP_MAIN', 'MAIN_LINE', 'UP Mainline (PF 2)', 'N_APP_UP', 'N_EXIT_UP', 0, 530, 0, -320, 110, 2),
      seg('SEG_PF1_IN', 'TURNOUT', 'PF 1 Entry Turnout', 'N_PF1_IN', 'N_PF1_S', 0, 415, -12.0, 320, 30),
      seg('SEG_PF1_PLAT', 'PLATFORM_TRACK', 'Platform 1 West Loop', 'N_PF1_S', 'N_PF1_E', -12.0, 320, -12.0, -100, 45, 1),
      seg('SEG_PF1_OUT', 'TURNOUT', 'PF 1 Exit Turnout', 'N_PF1_E', 'N_PF1_OUT', -12.0, -100, 0, -195, 30),
      seg('SEG_XO_IN', 'CROSSOVER', 'UP->DN Approach Crossover', 'N_XO_IN', 'N_DN_IN', 0, 465, 6.5, 415, 30),
      seg('SEG_DN_PLAT', 'PLATFORM_TRACK', 'Platform 3 DN Main', 'N_DN_IN', 'N_DN_OUT', 6.5, 415, 6.5, -195, 60, 3),
      seg('SEG_XO_OUT', 'CROSSOVER', 'DN->UP Departure Crossover', 'N_DN_OUT', 'N_XO_OUT', 6.5, -195, 0, -245, 30),
    ];

    if (platformCount >= 4) {
      segments.push(
        seg('SEG_PF4_IN', 'TURNOUT', 'PF 4 Entry Turnout', 'N_DN_IN', 'N_PF4_S', 6.5, 415, 17.2, 320, 30),
        seg('SEG_PF4_PLAT', 'PLATFORM_TRACK', 'Platform 4 East Loop 1', 'N_PF4_S', 'N_PF4_E', 17.2, 320, 17.2, -100, 45, 4),
        seg('SEG_PF4_OUT', 'TURNOUT', 'PF 4 Exit Turnout', 'N_PF4_E', 'N_DN_OUT', 17.2, -100, 6.5, -195, 30),
      );
    }
    if (platformCount >= 5) {
      segments.push(
        seg('SEG_PF5_XO_IN', 'CROSSOVER', 'PF 5 UP->DN Crossover', 'N_APP_UP', 'N_PF5_IN_DN', 0, 530, 6.5, 480, 30),
        seg('SEG_PF5_IN', 'TURNOUT', 'PF 5 Entry Turnout', 'N_PF5_IN_DN', 'N_PF5_S', 6.5, 480, 23.8, 365, 30),
        seg('SEG_PF5_PLAT', 'PLATFORM_TRACK', 'Platform 5 East Loop 2', 'N_PF5_S', 'N_PF5_E', 23.8, 365, 23.8, -155, 45, 5),
        seg('SEG_PF5_OUT', 'TURNOUT', 'PF 5 Exit Turnout', 'N_PF5_E', 'N_PF5_OUT_DN', 23.8, -155, 6.5, -270, 30),
        seg('SEG_PF5_XO_OUT', 'CROSSOVER', 'PF 5 DN->UP Crossover', 'N_PF5_OUT_DN', 'N_EXIT_UP', 6.5, -270, 0, -320, 30),
      );
    }

    const switches: TrackSwitch[] = [
      { id: 'SW_PF1_ENTRY', nodeId: 'N_PF1_IN', localZ: 415, normalSegmentId: 'SEG_UP_MAIN', divergingSegmentId: 'SEG_PF1_IN', position: 'NORMAL', locked: false },
      { id: 'SW_PF1_EXIT', nodeId: 'N_PF1_OUT', localZ: -195, normalSegmentId: 'SEG_UP_MAIN', divergingSegmentId: 'SEG_PF1_OUT', position: 'NORMAL', locked: false },
      { id: 'SW_XO_ENTRY', nodeId: 'N_XO_IN', localZ: 465, normalSegmentId: 'SEG_UP_MAIN', divergingSegmentId: 'SEG_XO_IN', position: 'NORMAL', locked: false },
      { id: 'SW_PF4_ENTRY', nodeId: 'N_DN_IN', localZ: 415, normalSegmentId: 'SEG_DN_PLAT', divergingSegmentId: 'SEG_PF4_IN', position: 'NORMAL', locked: false },
    ];

    const connections: TrackConnection[] = [
      { fromSegmentId: 'SEG_UP_MAIN', toSegmentId: 'SEG_PF1_IN', viaNodeId: 'N_PF1_IN', switchId: 'SW_PF1_ENTRY' },
      { fromSegmentId: 'SEG_PF1_IN', toSegmentId: 'SEG_PF1_PLAT', viaNodeId: 'N_PF1_S' },
      { fromSegmentId: 'SEG_PF1_PLAT', toSegmentId: 'SEG_PF1_OUT', viaNodeId: 'N_PF1_E' },
      { fromSegmentId: 'SEG_PF1_OUT', toSegmentId: 'SEG_UP_MAIN', viaNodeId: 'N_PF1_OUT', switchId: 'SW_PF1_EXIT' },
      { fromSegmentId: 'SEG_UP_MAIN', toSegmentId: 'SEG_XO_IN', viaNodeId: 'N_XO_IN', switchId: 'SW_XO_ENTRY' },
      { fromSegmentId: 'SEG_XO_IN', toSegmentId: 'SEG_DN_PLAT', viaNodeId: 'N_DN_IN' },
      { fromSegmentId: 'SEG_DN_PLAT', toSegmentId: 'SEG_XO_OUT', viaNodeId: 'N_DN_OUT' },
      { fromSegmentId: 'SEG_XO_OUT', toSegmentId: 'SEG_UP_MAIN', viaNodeId: 'N_XO_OUT' },
    ];

    const junction: TrackJunction = { id: `JUNC_${stationCode}`, stationCode, switches, segments, connections };
    this.junctions.set(stationCode, junction);
    return junction;
  }

  public setPlatformRoute(stationCode: string, pf: PlatformSelection, trainLocalZ: number): boolean {
    if (this.isSwitchLocked(trainLocalZ)) return false;
    this.activeSwitches.set(stationCode, pf);
    const j = this.ensureStationJunction(stationCode, Math.max(2, pf));
    for (const sw of j.switches) {
      if (sw.id === 'SW_PF1_ENTRY' || sw.id === 'SW_PF1_EXIT') sw.position = pf === 1 ? 'REVERSE' : 'NORMAL';
      if (sw.id === 'SW_XO_ENTRY') sw.position = pf >= 3 ? 'REVERSE' : 'NORMAL';
      if (sw.id === 'SW_PF4_ENTRY') sw.position = pf >= 4 ? 'REVERSE' : 'NORMAL';
    }
    return true;
  }

  public isSwitchLocked(trainLocalZ: number): boolean {
    return trainLocalZ < 540 && trainLocalZ > -330;
  }

  public setPointMismatch(stationCode: string, mismatched: boolean): void {
    if (mismatched) this.pointMismatches.set(stationCode, true);
    else this.pointMismatches.delete(stationCode);
  }

  public lockRoute(stationCode: string, pf: PlatformSelection, trainId: string, direction: 1 | -1 = 1): boolean {
    const existing = this.routeLocks.get(stationCode);
    if (existing && existing.trainId !== trainId && (existing.pf === pf || existing.pf === 2 || pf === 2)) {
      return false;
    }
    this.routeLocks.set(stationCode, { pf, direction, trainId });
    const j = this.ensureStationJunction(stationCode, Math.max(2, pf));
    for (const sw of j.switches) sw.locked = true;
    return true;
  }

  public releaseRoute(stationCode: string, trainId?: string): void {
    const existing = this.routeLocks.get(stationCode);
    if (!existing) return;
    if (trainId && existing.trainId !== trainId) return;
    this.routeLocks.delete(stationCode);
    const j = this.junctions.get(stationCode);
    if (j) {
      for (const sw of j.switches) sw.locked = false;
    }
  }

  public clearAllLocks(): void {
    this.routeLocks.clear();
    this.pointMismatches.clear();
    for (const j of this.junctions.values()) {
      for (const sw of j.switches) sw.locked = false;
    }
  }

  public verifyJunctionRoute(
    stationCode: string,
    pf: PlatformSelection,
  ): {
    valid: boolean;
    pointPosition: 'NORMAL' | 'REVERSE' | 'MISMATCH';
    routeLocked: boolean;
    lockedBy: string | null;
    reason?: string;
  } {
    if (this.pointMismatches.get(stationCode)) {
      return {
        valid: false,
        pointPosition: 'MISMATCH',
        routeLocked: false,
        lockedBy: null,
        reason: `Point detection failed / position mismatch at ${stationCode} for PF ${pf}`,
      };
    }
    const conn = this.validateConnectivity(stationCode, pf);
    if (!conn.valid) {
      return {
        valid: false,
        pointPosition: 'MISMATCH',
        routeLocked: false,
        lockedBy: null,
        reason: conn.reason,
      };
    }
    const j = this.ensureStationJunction(stationCode, Math.max(2, pf));
    const expectedMain = pf === 2;
    const lock = this.routeLocks.get(stationCode);
    const swEntry = j.switches.find((s) => s.id === (pf === 1 ? 'SW_PF1_ENTRY' : pf >= 3 ? 'SW_XO_ENTRY' : 'SW_PF1_ENTRY'));
    const configuredPf = this.activeSwitches.get(stationCode);
    if (configuredPf !== undefined && configuredPf !== pf) {
      if (swEntry && swEntry.position !== (expectedMain ? 'NORMAL' : 'REVERSE')) {
        return {
          valid: false,
          pointPosition: 'MISMATCH',
          routeLocked: Boolean(lock),
          lockedBy: lock?.trainId ?? null,
          reason: `Points set for PF ${configuredPf}, not aligned for PF ${pf}`,
        };
      }
    }
    return {
      valid: true,
      pointPosition: expectedMain ? 'NORMAL' : 'REVERSE',
      routeLocked: Boolean(lock),
      lockedBy: lock?.trainId ?? null,
    };
  }

  /** Validates that every segment endpoint in the route graph connects continuously (0 broken gaps). */
  public validateConnectivity(stationCode: string, pf: PlatformSelection): { valid: boolean; reason?: string } {
    const j = this.ensureStationJunction(stationCode, Math.max(2, pf));
    const map = new Map(j.segments.map((s) => [s.id, s]));
    const chains: Record<PlatformSelection, string[]> = {
      1: ['SEG_PF1_IN', 'SEG_PF1_PLAT', 'SEG_PF1_OUT'],
      2: ['SEG_UP_MAIN'],
      3: ['SEG_XO_IN', 'SEG_DN_PLAT', 'SEG_XO_OUT'],
      4: ['SEG_XO_IN', 'SEG_PF4_IN', 'SEG_PF4_PLAT', 'SEG_PF4_OUT', 'SEG_XO_OUT'],
      5: ['SEG_PF5_XO_IN', 'SEG_PF5_IN', 'SEG_PF5_PLAT', 'SEG_PF5_OUT', 'SEG_PF5_XO_OUT'],
    };
    const path = chains[pf] ?? ['SEG_UP_MAIN'];
    for (let i = 0; i < path.length - 1; i++) {
      const a = map.get(path[i]);
      const b = map.get(path[i + 1]);
      if (!a || !b) return { valid: false, reason: `Missing segment in path PF ${pf}` };
      const gap = Math.hypot(a.xEnd - b.xStart, a.zEnd - b.zStart);
      if (gap > 0.01) return { valid: false, reason: `Discontinuity ${gap.toFixed(3)}m between ${a.id} and ${b.id}` };
    }
    return { valid: true };
  }

  /** Continuous spline query used identically by locomotive, coaches, bogies, and switch blades. */
  public sampleRouteSpline(localZ: number, targetPf: number): SplinePose {
    if (targetPf === 2 || targetPf < 1 || targetPf > 5) {
      return { x: 0, yaw: 0, curvature: 0, bankRad: 0, onLoop: false, trackId: 'UP', segmentKind: 'MAIN_LINE' };
    }
    if (targetPf === 1) {
      if (localZ >= 415 || localZ <= -195) return { x: 0, yaw: 0, curvature: 0, bankRad: 0, onLoop: false, trackId: 'UP', segmentKind: 'MAIN_LINE' };
      if (localZ > 320) {
        const seg = evalHermite(localZ, 415, 0, 320, -12.0);
        return { ...seg, bankRad: seg.curvature * 0.6, onLoop: seg.x < -5, trackId: seg.x < -5 ? 'LOOP_W' : 'UP', segmentKind: 'TURNOUT' };
      }
      if (localZ >= -100) return { x: -12.0, yaw: 0, curvature: 0, bankRad: 0, onLoop: true, trackId: 'LOOP_W', segmentKind: 'PLATFORM_TRACK' };
      const seg = evalHermite(localZ, -100, -12.0, -195, 0);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: seg.x < -5, trackId: seg.x < -5 ? 'LOOP_W' : 'UP', segmentKind: 'TURNOUT' };
    }
    if (targetPf === 3) {
      if (localZ >= 465 || localZ <= -245) return { x: 0, yaw: 0, curvature: 0, bankRad: 0, onLoop: false, trackId: 'UP', segmentKind: 'MAIN_LINE' };
      if (localZ > 415) {
        const seg = evalHermite(localZ, 465, 0, 415, 6.5);
        return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
      }
      if (localZ >= -195) return { x: 6.5, yaw: 0, curvature: 0, bankRad: 0, onLoop: true, trackId: 'DN', segmentKind: 'PLATFORM_TRACK' };
      const seg = evalHermite(localZ, -195, 6.5, -245, 0);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
    }
    if (targetPf === 4) {
      if (localZ >= 465 || localZ <= -245) return { x: 0, yaw: 0, curvature: 0, bankRad: 0, onLoop: false, trackId: 'UP', segmentKind: 'MAIN_LINE' };
      if (localZ > 415) {
        const seg = evalHermite(localZ, 465, 0, 415, 6.5);
        return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
      }
      if (localZ > 320) {
        const seg = evalHermite(localZ, 415, 6.5, 320, 17.2);
        return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 11.5 ? 'LOOP_E1' : 'DN', segmentKind: 'TURNOUT' };
      }
      if (localZ >= -100) return { x: 17.2, yaw: 0, curvature: 0, bankRad: 0, onLoop: true, trackId: 'LOOP_E1', segmentKind: 'PLATFORM_TRACK' };
      if (localZ >= -195) {
        const seg = evalHermite(localZ, -100, 17.2, -195, 6.5);
        return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 11.5 ? 'LOOP_E1' : 'DN', segmentKind: 'TURNOUT' };
      }
      const seg = evalHermite(localZ, -195, 6.5, -245, 0);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
    }
    // PF 5
    if (localZ >= 530 || localZ <= -320) return { x: 0, yaw: 0, curvature: 0, bankRad: 0, onLoop: false, trackId: 'UP', segmentKind: 'MAIN_LINE' };
    if (localZ > 480) {
      const seg = evalHermite(localZ, 530, 0, 480, 6.5);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
    }
    if (localZ > 365) {
      const seg = evalHermite(localZ, 480, 6.5, 365, 23.8);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 15 ? 'LOOP_E2' : 'DN', segmentKind: 'TURNOUT' };
    }
    if (localZ >= -155) return { x: 23.8, yaw: 0, curvature: 0, bankRad: 0, onLoop: true, trackId: 'LOOP_E2', segmentKind: 'PLATFORM_TRACK' };
    if (localZ >= -270) {
      const seg = evalHermite(localZ, -155, 23.8, -270, 6.5);
      return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 15 ? 'LOOP_E2' : 'DN', segmentKind: 'TURNOUT' };
    }
    const seg = evalHermite(localZ, -270, 6.5, -320, 0);
    return { ...seg, bankRad: seg.curvature * 0.6, onLoop: true, trackId: seg.x > 3.2 ? 'DN' : 'UP', segmentKind: 'CROSSOVER' };
  }
}

export const trackNetworkManager = new TrackNetworkManager();
