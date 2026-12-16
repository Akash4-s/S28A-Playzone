import { describe, expect, it } from 'vitest';
import { AIRCRAFT, MISSIONS, applyCompletion, emptyProgress, scoreFlight, validateStart, type FlightMetrics } from '../src';

const good: FlightMetrics = { vRkt: 55, vRefKt: 60, rotateKt: 55, takeoffRollM: 300, runwayM: 2800, tailStrike: false, flapsOnTakeoff: true, outcome: 'LANDED', sinkRateFpm: 180, touchdownOffsetM: 3, touchdownSpeedKt: 62, touchdownDistM: 400, gearDown: true, stoppedOnRunway: true,
  fuelUsedKg: 30, fuelPlannedKg: 40, atcViolationSec: 0, overspeedSec: 0, stallSec: 0, distanceKm: 20, durationMin: 12 };

describe('scoring', () => {
  it('rewards a clean landing', () => { expect(scoreFlight(good).finalScore).toBeGreaterThanOrEqual(90); });
  it('caps a crash at 25', () => { expect(scoreFlight({ ...good, outcome: 'CRASHED' }).finalScore).toBeLessThanOrEqual(25); });
  it('penalises hard landings', () => { expect(scoreFlight({ ...good, sinkRateFpm: 900 }).scores.landing).toBeLessThan(scoreFlight(good).scores.landing); });
});
describe('progression', () => {
  it('starts at level 1 with only the Cessna', () => { const p = emptyProgress('u'); expect(p.level).toBe(1); expect(p.unlockedAircraft).toEqual(['C172']); });
  it('refuses locked aircraft and wrong-aircraft missions', () => {
    const p = emptyProgress('u');
    expect(validateStart(p, 'B738', null)).toMatch(/unlocks at level/);
    expect(validateStart(p, 'C172', 'FM_02')).not.toBeNull();
    expect(validateStart(p, 'C172', 'TR_01')).toBeNull();
  });
  it('awards a mission once and is idempotent per session', () => {
    const p = emptyProgress('u');
    const a = applyCompletion(p, { sessionId: 's1', missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: good });
    expect(a.duplicate).toBe(false); expect(a.result.xpGained).toBe(MISSIONS.find((m) => m.id === 'TR_01')!.rewardXp); expect(a.progress.completed['TR_01']).toBeTruthy(); expect(a.progress.points).toBeGreaterThan(0);
    const b = applyCompletion(a.progress, { sessionId: 's1', missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: good });
    expect(b.duplicate).toBe(true); expect(b.progress.xp).toBe(a.progress.xp);
  });
  it('gives only reduced rewards when replaying a mission', () => {
    let p = emptyProgress('u');
    p = applyCompletion(p, { sessionId: 's1', missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: good }).progress;
    const r = applyCompletion(p, { sessionId: 's2', missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: good });
    expect(r.result.xpGained).toBeLessThan(MISSIONS.find((m) => m.id === 'TR_01')!.rewardXp);
  });
  it('catalogue is consistent', () => { for (const m of MISSIONS) for (const id of m.aircraftIds) expect(AIRCRAFT.some((a) => a.id === id)).toBe(true); });
});
