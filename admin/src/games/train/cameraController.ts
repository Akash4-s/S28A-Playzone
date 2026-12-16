import * as THREE from 'three';
import type { CameraMode } from './simulation';

export interface InspectPartMeta {
  id: string;
  name: string;
  category: 'LOCOMOTIVE' | 'CABIN' | 'ROOF' | 'UNDERBODY' | 'COACH' | 'TRACK';
  description: string;
  focusRadius: number;
  focusDir: [number, number, number];
  coachIdx?: number;
  coachTitle?: string;
}

export interface InspectedPartSnapshot {
  id: string;
  name: string;
  category: string;
  description: string;
  coachIdx?: number;
  coachTitle?: string;
}

export interface CameraControlState {
  mode: CameraMode;
  inspectMode: boolean;
  panTool: boolean;
  zoomPct: number;
  coachIdx: number;
  coachCount: number;
  coachTitle: string;
  inspectedPart: InspectedPartSnapshot | null;
}

export interface CameraModeDescriptor {
  mode: CameraMode;
  label: string;
  short: string;
  shortcut?: string;
}

export const CAMERA_MODE_LIST: CameraModeDescriptor[] = [
  { mode: 'CAB', label: 'Driver Cabin', short: 'Cab', shortcut: '1' },
  { mode: 'FRONT', label: 'Front Exterior', short: 'Front', shortcut: '2' },
  { mode: 'SIDE', label: 'Side Tracking', short: 'Side', shortcut: '3' },
  { mode: 'REAR', label: 'Rear View', short: 'Rear', shortcut: '4' },
  { mode: 'TOP', label: 'Top Overhead', short: 'Top', shortcut: '5' },
  { mode: 'FREE', label: 'Free Camera', short: 'Free', shortcut: '6' },
  { mode: 'COACH', label: 'Coach Inspection', short: 'Coach', shortcut: '7' },
  { mode: 'CHASE', label: 'Cinematic Follow', short: 'Follow', shortcut: '8' },
  { mode: 'TRACKSIDE', label: 'Trackside Railfan', short: 'Track' },
  { mode: 'DRONE', label: 'Aerial Drone', short: 'Drone' },
];

/** Helper to attach real inspection metadata onto an actual 3D train/coach/cab mesh or group. */
export function tagInspectPart(obj: THREE.Object3D, meta: InspectPartMeta): THREE.Object3D {
  obj.userData.inspectPart = meta;
  return obj;
}

/** Walks up parent chain from a raycast hit to find the closest real tagged train component. */
export function resolveInspectHit(
  hitObj: THREE.Object3D,
): { obj: THREE.Object3D; meta: InspectPartMeta } | null {
  let cur: THREE.Object3D | null = hitObj;
  let foundMeta: InspectPartMeta | null = null;
  let foundObj: THREE.Object3D | null = null;
  let coachIdx: number | undefined;
  let coachTitle: string | undefined;

  while (cur) {
    if (cur.userData?.inspectCoachIdx !== undefined && coachIdx === undefined) {
      coachIdx = cur.userData.inspectCoachIdx as number;
      coachTitle = cur.userData.inspectCoachTitle as string | undefined;
    }
    if (!foundMeta && cur.userData?.inspectPart) {
      foundMeta = cur.userData.inspectPart as InspectPartMeta;
      foundObj = cur;
    }
    cur = cur.parent;
  }

  if (!foundMeta || !foundObj) return null;
  return {
    obj: foundObj,
    meta: {
      ...foundMeta,
      coachIdx: foundMeta.coachIdx ?? coachIdx,
      coachTitle: coachTitle ?? foundMeta.coachTitle,
    },
  };
}

/** Ensures a 3D focus point and distance keep camera outside solid ground/tunnel boundaries. */
export function clampCameraBounds(
  pos: THREE.Vector3,
  mode: CameraMode,
  tunnelFactor: number,
  trainX: number,
  focused: boolean,
): void {
  if (mode === 'WALK' || mode === 'CAB') return;
  const minGroundY = focused ? 0.42 : 0.95;
  pos.y = Math.max(minGroundY, pos.y);
  if (tunnelFactor > 0.2) {
    pos.x = THREE.MathUtils.clamp(pos.x, trainX - 2.6, trainX + 2.8);
    pos.y = Math.min(6.35, pos.y);
  }
}
