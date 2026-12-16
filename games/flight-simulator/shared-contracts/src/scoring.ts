/** Pure scoring shared (copy) with the backend so rewards are recomputed server-side from raw metrics. */
export interface FlightMetrics {
  vRkt: number; vRefKt: number; rotateKt: number; takeoffRollM: number; runwayM: number; tailStrike: boolean; flapsOnTakeoff: boolean;
  outcome: 'LANDED' | 'CRASHED' | 'ABORTED'; sinkRateFpm: number; touchdownOffsetM: number; touchdownSpeedKt: number; touchdownDistM: number; gearDown: boolean; stoppedOnRunway: boolean;
  fuelUsedKg: number; fuelPlannedKg: number; atcViolationSec: number; overspeedSec: number; stallSec: number; distanceKm: number; durationMin: number;
}
export interface ScoreBreakdown { takeoff: number; navigation: number; landing: number; fuel: number; atc: number; safety: number }
const clamp = (v: number, a = 0, b = 100) => Math.max(a, Math.min(b, v));
export function scoreFlight(m: FlightMetrics): { scores: ScoreBreakdown; finalScore: number; notes: string[] } {
  const notes: string[] = [];
  let takeoff = 100;
  if (!m.flapsOnTakeoff) { takeoff -= 25; notes.push('Takeoff flaps were not set.'); }
  if (m.tailStrike) { takeoff -= 30; notes.push('Tail strike on rotation.'); }
  const rotErr = Math.abs(m.rotateKt - m.vRkt);
  takeoff -= clamp(rotErr * 1.2, 0, 30);
  if (m.takeoffRollM > m.runwayM * 0.85) { takeoff -= 15; notes.push('Used most of the runway to take off.'); }
  let landing = 100;
  if (m.outcome === 'CRASHED') { landing = 0; notes.push('Crashed.'); }
  else if (m.outcome === 'ABORTED') { landing = 0; }
  else {
    landing -= clamp((m.sinkRateFpm - 200) / 8, 0, 45);
    landing -= clamp(Math.abs(m.touchdownOffsetM) / 1.2, 0, 20);
    landing -= clamp(Math.abs(m.touchdownSpeedKt - m.vRefKt) * 0.8, 0, 15);
    if (m.touchdownDistM > m.runwayM * 0.5) { landing -= 10; notes.push('Touched down long.'); }
    if (!m.stoppedOnRunway) { landing -= 25; notes.push('Overran the runway.'); }
    if (m.sinkRateFpm > 600) notes.push(`Hard landing (${Math.round(m.sinkRateFpm)} ft/min).`);
    landing = clamp(landing);
  }
  const navigation = m.outcome === 'ABORTED' ? 0 : clamp(100 - m.overspeedSec * 1.5);
  const fuel = m.fuelPlannedKg > 0 ? clamp(100 - Math.max(0, (m.fuelUsedKg / m.fuelPlannedKg - 0.85)) * 200) : 80;
  const atc = clamp(100 - m.atcViolationSec * 1.2);
  const safety = clamp(100 - m.stallSec * 6 - (m.gearDown || m.outcome !== 'LANDED' ? 0 : 60) - (m.outcome === 'CRASHED' ? 100 : 0));
  const finalScore = Math.round(clamp(takeoff * 0.15 + navigation * 0.1 + landing * 0.35 + fuel * 0.1 + atc * 0.1 + safety * 0.2));
  const r = (v: number) => Math.round(clamp(v));
  return { scores: { takeoff: r(takeoff), navigation: r(navigation), landing: r(landing), fuel: r(fuel), atc: r(atc), safety: r(safety) }, finalScore: m.outcome === 'LANDED' ? finalScore : Math.min(finalScore, 25), notes };
}
export const rewardForScore = (rewardXp: number, rewardPoints: number, score: number, minScore: number, firstTime: boolean) => ({
  passed: score >= minScore, xp: score >= minScore ? (firstTime ? rewardXp : Math.round(rewardXp * 0.3)) : Math.round(rewardXp * 0.1), points: score >= minScore ? (firstTime ? rewardPoints : Math.round(rewardPoints * 0.3)) : 0,
});
