import type { GameResultRecord } from '../types';
import type { PassengerHudSnapshot } from './world/passengerSimulation';
import type { EngineSnapshot } from './simulation';

/** Serialisable journey state only — never Three.js objects. The scene is rebuilt from this on recovery. */
export interface PersistedSession {
  version: 1;
  sessionId: string;
  userId: string;
  mode: 'FREE' | 'CAREER';
  missionId: string | null;
  trainNumber: string;
  trainName: string;
  boardCode: string;
  destCode: string;
  scenarioId: string;
  status: 'ACTIVE';
  createdAt: number;
  updatedAt: number;
  snapshot: EngineSnapshot | null;
  cameraMode: string | null;
}

const KEY = 'railverse.activeSession.v1';
const RESULT_KEY = 'railverse.lastResult.v1';
const DISMISS_KEY = 'railverse.recoveryDismissed';
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 3;

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function loadSession(): PersistedSession | null {
  const s = read<PersistedSession>(KEY);
  if (!s || s.version !== 1 || s.status !== 'ACTIVE' || !s.sessionId || !s.trainNumber || !s.boardCode || !s.destCode) return null;
  if (Date.now() - s.updatedAt > MAX_AGE_MS) {
    clearSession();
    return null;
  }
  return s;
}

export function saveSession(s: PersistedSession): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...s, updatedAt: Date.now() }));
  } catch {
    /* storage full / blocked: recovery is best-effort */
  }
}

/** Update snapshot of the already-saved session only if the id still matches (avoids resurrecting finished sessions). */
export function updateSnapshot(sessionId: string, snapshot: EngineSnapshot, cameraMode: string | null): void {
  const cur = read<PersistedSession>(KEY);
  if (!cur || cur.sessionId !== sessionId) return;
  saveSession({ ...cur, snapshot, cameraMode });
}

export function clearSession(sessionId?: string): void {
  try {
    if (sessionId) {
      const cur = read<PersistedSession>(KEY);
      if (cur && cur.sessionId !== sessionId) return;
    }
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export interface StoredResult {
  sessionId: string;
  result: GameResultRecord;
  passengers: PassengerHudSnapshot | null;
  missionId: string | null;
}

export function saveLastResult(r: StoredResult): void {
  try {
    window.localStorage.setItem(RESULT_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}

export function loadLastResult(sessionId: string): StoredResult | null {
  const r = read<StoredResult>(RESULT_KEY);
  return r && r.sessionId === sessionId ? r : null;
}

export const recoveryDismissed = (sessionId: string): boolean => {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === sessionId;
  } catch {
    return false;
  }
};
export const dismissRecovery = (sessionId: string): void => {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, sessionId);
  } catch {
    /* ignore */
  }
};

/** Remembers the platform a journey ended on, so the next journey/mission from that station starts on the same platform. */
const ARRIVAL_KEY = 'railverse.arrivalPlatform.v1';
export function saveArrivalPlatform(stationCode: string, platform: number): void {
  try {
    const all = JSON.parse(window.localStorage.getItem(ARRIVAL_KEY) || '{}') as Record<string, number>;
    all[stationCode] = platform;
    window.localStorage.setItem(ARRIVAL_KEY, JSON.stringify(all));
  } catch {
    /* best effort */
  }
}
export function loadArrivalPlatform(stationCode: string): number | null {
  try {
    const all = JSON.parse(window.localStorage.getItem(ARRIVAL_KEY) || '{}') as Record<string, number>;
    const v = all[stationCode];
    return Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
  } catch {
    return null;
  }
}
