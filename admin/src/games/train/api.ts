import type {
  CareerMissionRecord,
  CareerProfileResponse,
  DashboardResponse,
  GameResultRecord,
  GameSessionRecord,
  IndiaJourney,
  IndiaTrainItem,
  ImportTimetableResponse,
  RouteGraphResponse,
  ScenarioItem,
  StationMeta,
  TimetableResponse,
  TrainFormationResponse,
  TrainSummary,
  VerificationQueueResponse,
} from './types';
import { standaloneIndiaApi } from './standaloneIndiaApi';

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '/api/v1';
let forceStandalone = import.meta.env.VITE_STANDALONE === 'true';

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error(`HTTP ${res.status} (static mode fallback)`);
    }
  }
  if (!res.ok) {
    const msg = typeof body.message === 'string' ? body.message : `Request failed (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return body as T;
}

async function withFallback<T>(apiFn: () => Promise<T>, standaloneFn: () => Promise<T>): Promise<T> {
  if (forceStandalone) return standaloneFn();
  try {
    return await apiFn();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    // Only latch standalone mode on transport / 404 / static HTML errors (preserve genuine validation messages if backend answered!)
    if (!msg.includes('does not run') && !msg.includes('not found')) {
      forceStandalone = true;
    }
    return standaloneFn();
  }
}

export const adminApi = {
  getDashboard: () => withFallback(() => requestJson<DashboardResponse>('/admin/dashboard'), () => standaloneIndiaApi.getDashboard()),
  getTimetable: (trainNumber: string, date = '2026-12-11') =>
    requestJson<TimetableResponse>(`/trains/${trainNumber}/timetable?date=${date}`),
  getRouteGraph: (routeId: string) => requestJson<RouteGraphResponse>(`/routes/${routeId}/graph`),
  getVerificationQueue: () =>
    withFallback(() => requestJson<VerificationQueueResponse>('/admin/verification-queue'), () => standaloneIndiaApi.getVerificationQueue()),
  importTimetable: (payload: unknown) =>
    requestJson<ImportTimetableResponse>('/admin/timetables/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  approveTimetable: (versionId: string) =>
    requestJson(`/admin/timetables/${versionId}/approve`, { method: 'POST' }),
  verifyStation: (stationCode: string, platformCount: number) =>
    requestJson(`/admin/stations/${stationCode}/verify`, {
      method: 'POST',
      body: JSON.stringify({ platformCount, reviewerNote: 'Verified via Admin Workbench' }),
    }),
  searchIndiaStations: (query: string) =>
    withFallback(
      () => requestJson<{ items: StationMeta[] }>(`/india/stations?query=${encodeURIComponent(query)}&limit=12`),
      () => standaloneIndiaApi.searchIndiaStations(query),
    ),
  searchIndiaTrains: (from: string, to: string) =>
    withFallback(
      () => requestJson<{ total: number; items: IndiaTrainItem[] }>(`/india/trains?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=200`),
      () => standaloneIndiaApi.searchIndiaTrains(from, to),
    ),
  getIndiaJourney: (train: string, from: string, to: string) =>
    withFallback(
      () => requestJson<IndiaJourney>(`/india/journey?train=${encodeURIComponent(train)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
      () => standaloneIndiaApi.getIndiaJourney(train, from, to),
    ),
  getTrains: () => withFallback(() => requestJson<{ items: TrainSummary[] }>('/trains'), () => standaloneIndiaApi.getTrains()),
  getFormation: (trainNumber: string, date = '2026-12-11') =>
    requestJson<TrainFormationResponse>(`/trains/${trainNumber}/formation?date=${date}`),
  getScenarios: (routeId = 'DELHI_AMRITSAR_V1') =>
    withFallback(() => requestJson<{ items: ScenarioItem[] }>(`/scenarios?routeId=${routeId}`), () => standaloneIndiaApi.getScenarios(routeId)),
  createGameSession: (payload: {
    userId: string;
    trainNumber: string;
    routeId: string;
    scenarioId: string;
    missionId?: string;
  }) =>
    withFallback(
      () =>
        requestJson<GameSessionRecord>('/game-sessions', {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => standaloneIndiaApi.createGameSession(payload),
    ),
  saveCheckpoint: (
    sessionId: string,
    payload: {
      simulationTimeSec: number;
      currentEdgeId: string;
      distanceAlongEdgeMeters: number;
      speedMps: number;
      nextStopSequence: number;
    },
  ) =>
    withFallback(
      () =>
        requestJson(`/game-sessions/${sessionId}/checkpoint`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }),
      () => standaloneIndiaApi.saveCheckpoint(sessionId, payload),
    ),
  completeSession: (
    sessionId: string,
    payload: {
      score: number;
      onTimeStops: number;
      totalStops: number;
      overspeedViolations: number;
      signalViolations: number;
      journeyFinished?: boolean;
    },
  ) =>
    withFallback(
      () =>
        requestJson<GameResultRecord>(`/game-sessions/${sessionId}/complete`, {
          method: 'POST',
          body: JSON.stringify(payload),
        }),
      () => standaloneIndiaApi.completeSession(sessionId, payload),
    ),
  getUserResults: (userId = 'pilot-browser') =>
    withFallback(
      () =>
        fetch(`${API_BASE}/users/me/results`, { headers: { 'x-user-id': userId } }).then(async (r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const text = await r.text();
          return JSON.parse(text) as { results: GameResultRecord[] };
        }),
      () => standaloneIndiaApi.getUserResults(userId),
    ),
  getCareerProfile: (userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<CareerProfileResponse>('/career/profile', {
          headers: { 'Content-Type': 'application/json', 'x-user-id': userId },
        }),
      () => standaloneIndiaApi.getCareerProfile(userId),
    ),
  validateCareerMission: (missionId: string, userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<{ ok: boolean; mission: CareerMissionRecord }>(`/career/missions/${encodeURIComponent(missionId)}/validate`, {
          method: 'POST',
          body: JSON.stringify({ userId }),
        }),
      () => standaloneIndiaApi.validateCareerMission(missionId, userId),
    ),
  redeemRewardPoints: (points: number, userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<CareerProfileResponse>('/career/rewards/redeem', {
          method: 'POST',
          body: JSON.stringify({ userId, points }),
        }),
      () => standaloneIndiaApi.redeemRewardPoints(points, userId),
    ),
  validateSimulatorAccess: (userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<{ allowed: boolean; status: string; reason: string }>('/career/subscription/validate', {
          method: 'POST',
          body: JSON.stringify({ userId }),
        }),
      () => standaloneIndiaApi.validateSimulatorAccess(userId),
    ),
  checkoutPremium: (paymentMethod: string, userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<CareerProfileResponse>('/career/subscription/checkout', {
          method: 'POST',
          body: JSON.stringify({ userId, paymentMethod }),
        }),
      () => standaloneIndiaApi.checkoutPremium(paymentMethod, userId),
    ),
  setSubscriptionMode: (status: 'FREE' | 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE', userId = 'pilot-browser') =>
    withFallback(
      () =>
        requestJson<CareerProfileResponse>('/career/subscription/mode', {
          method: 'POST',
          body: JSON.stringify({ userId, status }),
        }),
      () => standaloneIndiaApi.setSubscriptionMode(status, userId),
    ),
};
