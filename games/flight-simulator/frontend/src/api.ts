import { applyCompletion, emptyProgress, validateStart, type FlightMetrics, type FlightPlan, type FlightProgress } from '@s28a/flight-contracts';
import { platform } from './integration/platform';

/**
 * Flight progression API. Primary store = the Flight Simulator backend service (VITE_FLIGHT_API_BASE) so progress survives
 * refresh/logout; when it is unreachable it falls back to localStorage using the same shared rules module.
 */
const BASE = platform.apiBase;
const USER = platform.devUserId;
const LS = `s28a.flight.progress.v1.${platform.devUserId}`;
let standalone = import.meta.env.VITE_STANDALONE === 'true';

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { 'Content-Type': 'application/json', 'x-user-id': USER }, ...init });
  const text = await res.text(); let body: Record<string, unknown> = {};
  try { body = text ? (JSON.parse(text) as Record<string, unknown>) : {}; } catch { throw new Error('API unavailable (non-JSON response)'); }
  if (!res.ok) throw new Error(typeof body.message === 'string' ? body.message : `HTTP ${res.status}`);
  return body as T;
}
const readLocal = (): FlightProgress => { try { const r = localStorage.getItem(LS); return r ? (JSON.parse(r) as FlightProgress) : emptyProgress(USER); } catch { return emptyProgress(USER); } };
const writeLocal = (p: FlightProgress) => { try { localStorage.setItem(LS, JSON.stringify(p)); } catch { /* ignore */ } };
async function withFallback<T>(api: () => Promise<T>, local: () => T): Promise<T> {
  if (standalone) return local();
  try { return await api(); } catch (e) {
    const msg = (e as Error).message || '';
    if (/unavailable|Failed to fetch|NetworkError|HTTP 404|HTTP 5|Cannot (GET|POST|PUT|DELETE)/i.test(msg)) { standalone = true; return local(); }
    throw e; // genuine validation errors from the backend are shown to the user
  }
}

export const flightApi = {
  getProgress: () => withFallback(() => http<FlightProgress>('/progress'), readLocal),
  startSession: (plan: FlightPlan) => withFallback(
    () => http<{ sessionId: string; progress: FlightProgress }>('/sessions', { method: 'POST', body: JSON.stringify({ sessionId: plan.sessionId, aircraftId: plan.aircraftId, missionId: plan.missionId, from: plan.from, to: plan.to, plan }) }),
    () => {
      const p = readLocal(); const err = validateStart(p, plan.aircraftId, plan.missionId); if (err) throw new Error(err);
      const now = new Date().toISOString();
      p.activeSession = { sessionId: plan.sessionId, missionId: plan.missionId, aircraftId: plan.aircraftId, from: plan.from, to: plan.to, plan, state: 'ACTIVE', checkpoint: null, startedAt: now, updatedAt: now };
      writeLocal(p); return { sessionId: plan.sessionId, progress: p };
    }),
  checkpoint: (sessionId: string, snapshot: unknown) => withFallback(
    () => http<{ ok: true }>(`/sessions/${sessionId}/checkpoint`, { method: 'PUT', body: JSON.stringify({ snapshot }) }),
    () => { const p = readLocal(); if (p.activeSession?.sessionId === sessionId) { p.activeSession.checkpoint = snapshot; writeLocal(p); } return { ok: true as const }; }),
  abandon: (sessionId: string) => withFallback(
    () => http<{ ok: true }>(`/sessions/${sessionId}`, { method: 'DELETE' }),
    () => { const p = readLocal(); if (p.activeSession?.sessionId === sessionId) { p.activeSession = null; writeLocal(p); } return { ok: true as const }; }),
  complete: (plan: FlightPlan, metrics: FlightMetrics) => withFallback(
    () => http<ReturnType<typeof applyCompletion>>(`/sessions/${plan.sessionId}/complete`, { method: 'POST', body: JSON.stringify({ missionId: plan.missionId, aircraftId: plan.aircraftId, from: plan.from, to: plan.to, metrics }) }),
    () => {
      const p = readLocal();
      const res = applyCompletion(p, { sessionId: plan.sessionId, missionId: plan.missionId, aircraftId: plan.aircraftId, from: plan.from, to: plan.to, metrics });
      if (!res.duplicate) writeLocal(res.progress);
      return res;
    }),
};
