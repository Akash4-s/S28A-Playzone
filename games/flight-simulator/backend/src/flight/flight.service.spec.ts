import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FlightService } from './flight.service';

const metrics = { vRkt: 55, vRefKt: 60, rotateKt: 55, takeoffRollM: 300, runwayM: 2800, tailStrike: false, flapsOnTakeoff: true, outcome: 'LANDED' as const, sinkRateFpm: 180, touchdownOffsetM: 3, touchdownSpeedKt: 62, touchdownDistM: 400, gearDown: true, stoppedOnRunway: true,
  fuelUsedKg: 30, fuelPlannedKg: 40, atcViolationSec: 0, overspeedSec: 0, stallSec: 0, distanceKm: 20, durationMin: 12 };

describe('FlightService', () => {
  let dir: string; const awards: unknown[] = [];
  const gateway = { award: async (e: unknown) => { awards.push(e); } };
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flight-')); process.env.FLIGHT_DATA_DIR = dir; awards.length = 0; });

  it('rejects locked aircraft server-side', () => {
    const s = new FlightService(gateway);
    expect(() => s.startSession('u1', { aircraftId: 'B738', from: 'DEL', to: 'BOM' })).toThrow(/unlocks at level/);
  });
  it('completes once, recomputes the score and forwards the reward once', () => {
    const s = new FlightService(gateway);
    s.startSession('u1', { sessionId: 'fs_test_1', aircraftId: 'C172', missionId: 'TR_01', from: 'JAI', to: 'JAI' });
    const body = { missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: { ...metrics, sinkRateFpm: 150 } as never };
    const a = s.complete('u1', 'fs_test_1', body); const b = s.complete('u1', 'fs_test_1', body);
    expect(a.duplicate).toBe(false); expect(b.duplicate).toBe(true); expect(awards).toHaveLength(1); expect(a.result.finalScore).toBeGreaterThan(80);
  });
  it('persists progress to disk and reloads it', () => {
    const s = new FlightService(gateway);
    s.startSession('u2', { sessionId: 'fs_test_2', aircraftId: 'C172', missionId: 'TR_01', from: 'JAI', to: 'JAI' });
    s.complete('u2', 'fs_test_2', { missionId: 'TR_01', aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: metrics as never });
    const s2 = new FlightService(gateway);
    expect(s2.getProgress('u2').completedFlights).toBe(1);
  });
  it('clamps forged metrics', () => {
    const s = new FlightService(gateway);
    s.startSession('u3', { sessionId: 'fs_test_3', aircraftId: 'C172', from: 'JAI', to: 'JAI' });
    const r = s.complete('u3', 'fs_test_3', { aircraftId: 'C172', from: 'JAI', to: 'JAI', metrics: { ...metrics, sinkRateFpm: -9999, durationMin: 1e9 } as never });
    expect(r.result.durationMin).toBeLessThanOrEqual(1200);
  });
});
