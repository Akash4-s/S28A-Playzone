/** Pure progression rules shared (copied) with the backend: the SERVER recomputes score/rewards from raw metrics. */
import { AIRCRAFT, LEVELS, MISSIONS, levelForXp } from './data';
import { rewardForScore, scoreFlight, type FlightMetrics } from './scoring';
import type { FlightResult } from './types';

export interface HistoryItem extends FlightResult { xpGained: number; pointsGained: number }
export interface FlightSessionRecord { sessionId: string; missionId: string | null; aircraftId: string; from: string; to: string; plan: unknown; state: 'ACTIVE' | 'COMPLETED' | 'ABANDONED'; checkpoint: unknown | null; startedAt: string; updatedAt: string }
export interface FlightProgress {
  userId: string; xp: number; points: number; level: number; levelTitle: string; flights: number; completedFlights: number; hours: number; distanceKm: number;
  visited: string[]; unlockedAircraft: string[]; completed: Record<string, { bestScore: number; count: number }>; achievements: string[];
  history: HistoryItem[]; activeSession: FlightSessionRecord | null; claimed: string[]; updatedAt: string;
}
export const emptyProgress = (userId: string): FlightProgress => ({ userId, xp: 0, points: 0, level: 1, levelTitle: LEVELS[0].title, flights: 0, completedFlights: 0, hours: 0, distanceKm: 0, visited: [], unlockedAircraft: unlockedFor(1), completed: {}, achievements: [], history: [], activeSession: null, claimed: [], updatedAt: new Date().toISOString() });
export const unlockedFor = (level: number) => AIRCRAFT.filter((a) => a.playable && a.unlockLevel <= level).map((a) => a.id);

const ACHIEVEMENTS: Array<{ id: string; title: string; test: (p: FlightProgress, r: HistoryItem) => boolean; xp: number }> = [
  { id: 'FIRST_FLIGHT', title: 'First Flight', test: (p) => p.completedFlights >= 1, xp: 50 },
  { id: 'SMOOTH_LANDING', title: 'Butter Landing', test: (_p, r) => r.outcome === 'LANDED' && r.sinkRateFpm <= 150, xp: 80 },
  { id: 'FIVE_AIRPORTS', title: 'Explorer — 5 airports', test: (p) => p.visited.length >= 5, xp: 100 },
  { id: 'TEN_FLIGHTS', title: 'Frequent Flyer — 10 flights', test: (p) => p.completedFlights >= 10, xp: 150 },
  { id: 'HIMALAYAN', title: 'Himalayan Pilot', test: (_p, r) => r.to === 'IXL' && r.outcome === 'LANDED', xp: 200 },
];
export const ACHIEVEMENT_LIST = ACHIEVEMENTS.map(({ id, title, xp }) => ({ id, title, xp }));

/** Validate that a requested flight is allowed for this player (level + aircraft + mission rules). */
export function validateStart(p: FlightProgress, aircraftId: string, missionId: string | null): string | null {
  const ac = AIRCRAFT.find((a) => a.id === aircraftId);
  if (!ac || !ac.playable) return 'Unknown or unavailable aircraft.';
  if (!p.unlockedAircraft.includes(aircraftId) && p.level < ac.unlockLevel) return `${ac.model} unlocks at level ${ac.unlockLevel}.`;
  if (missionId) {
    const m = MISSIONS.find((x) => x.id === missionId);
    if (!m) return 'Unknown mission.';
    if (p.level < m.unlockLevel) return `Mission unlocks at level ${m.unlockLevel}.`;
    if (!m.aircraftIds.includes(aircraftId)) return 'This aircraft is not allowed for the mission.';
  }
  return null;
}

/** Applies a completed flight exactly once per session (idempotent). Scores & rewards come from raw metrics. */
export function applyCompletion(p: FlightProgress, args: { sessionId: string; missionId: string | null; aircraftId: string; from: string; to: string; metrics: FlightMetrics }): { progress: FlightProgress; result: HistoryItem; duplicate: boolean; leveledUp: boolean; newAchievements: string[] } {
  const prev = p.history.find((h) => h.sessionId === args.sessionId);
  if (prev || p.claimed.includes(args.sessionId)) return { progress: p, result: prev as HistoryItem, duplicate: true, leveledUp: false, newAchievements: [] };
  const m = args.metrics;
  const { scores, finalScore, notes } = scoreFlight(m);
  const mission = args.missionId ? MISSIONS.find((x) => x.id === args.missionId) : undefined;
  const firstTime = mission ? !p.completed[mission.id] || p.completed[mission.id].bestScore < mission.minScore : false;
  const rw = mission
    ? rewardForScore(mission.rewardXp, mission.rewardPoints, finalScore, mission.minScore, firstTime)
    : { passed: finalScore >= 50 && m.outcome === 'LANDED', xp: m.outcome === 'LANDED' ? Math.round(20 + finalScore * 0.4) : 5, points: m.outcome === 'LANDED' ? Math.round(finalScore / 5) : 0 };
  const prevLevel = p.level;
  const result: HistoryItem = {
    sessionId: args.sessionId, missionId: args.missionId, completedAt: new Date().toISOString(), aircraftId: args.aircraftId, from: args.from, to: args.to,
    distanceKm: Math.round(m.distanceKm), durationMin: Math.round(m.durationMin), scores, finalScore, outcome: m.outcome, sinkRateFpm: Math.round(m.sinkRateFpm), notes,
    xpGained: rw.xp, pointsGained: rw.points,
  };
  const np: FlightProgress = { ...p, history: [result, ...p.history].slice(0, 50), claimed: [args.sessionId, ...p.claimed].slice(0, 200), flights: p.flights + 1, activeSession: null, updatedAt: result.completedAt,
    completed: { ...p.completed }, visited: [...p.visited], achievements: [...p.achievements] };
  if (m.outcome === 'LANDED') {
    np.completedFlights += 1; np.hours = Math.round((np.hours + m.durationMin / 60) * 100) / 100; np.distanceKm += Math.round(m.distanceKm);
    for (const code of [args.from, args.to]) if (!np.visited.includes(code)) np.visited.push(code);
    if (mission && rw.passed) { const c = np.completed[mission.id]; np.completed[mission.id] = { bestScore: Math.max(c?.bestScore ?? 0, finalScore), count: (c?.count ?? 0) + 1 }; }
  }
  np.xp += rw.xp; np.points = (np.points ?? 0) + rw.points;
  const newAch: string[] = [];
  for (const a of ACHIEVEMENTS) if (!np.achievements.includes(a.id) && a.test(np, result)) { np.achievements.push(a.id); np.xp += a.xp; newAch.push(a.id); }
  const lv = levelForXp(np.xp); np.level = lv.level; np.levelTitle = lv.title; np.unlockedAircraft = unlockedFor(lv.level);
  return { progress: np, result, duplicate: false, leveledUp: lv.level > prevLevel, newAchievements: newAch };
}
