import { BadRequestException, ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { applyCompletion, emptyProgress, validateStart, type FlightMetrics, type FlightProgress } from '@s28a/flight-contracts';
import { REWARDS_GATEWAY, type RewardsGateway } from '../integration/rewards';

const clampN = (v: unknown, min: number, max: number) => Math.max(min, Math.min(max, Number(v) || 0));

/** Flight progression store. Progress persists to a JSON file so it survives restarts; scores/rewards are recomputed
 *  server-side from raw metrics (client-reported scores are never trusted) and completion is idempotent per session. */
@Injectable()
export class FlightService {
  private readonly logger = new Logger(FlightService.name);
  private readonly users = new Map<string, FlightProgress>();
  private readonly file = path.resolve(process.env.FLIGHT_DATA_DIR ?? path.resolve(process.cwd(), '.data'), 'flight-progress.json');

  constructor(@Inject(REWARDS_GATEWAY) private readonly rewards: RewardsGateway) {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Record<string, FlightProgress>;
        for (const [k, v] of Object.entries(raw)) this.users.set(k, v);
        this.logger.log(`Loaded flight progress for ${this.users.size} user(s).`);
      }
    } catch (e) {
      this.logger.warn(`Could not read ${this.file}: ${(e as Error).message}`);
    }
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(Object.fromEntries(this.users)));
    } catch (e) {
      this.logger.warn(`Could not persist flight progress: ${(e as Error).message}`);
    }
  }

  getProgress(userIdRaw?: string): FlightProgress {
    const userId = userIdRaw?.trim() || 'pilot-dev';
    let p = this.users.get(userId);
    if (!p) { p = emptyProgress(userId); this.users.set(userId, p); }
    return p;
  }

  startSession(userId: string | undefined, body: { sessionId?: string; aircraftId: string; missionId?: string | null; from: string; to: string; plan?: unknown }) {
    const p = this.getProgress(userId);
    const err = validateStart(p, body.aircraftId, body.missionId ?? null);
    if (err) throw new ForbiddenException(err);
    const sessionId = (body.sessionId && /^[\w-]{6,64}$/.test(body.sessionId)) ? body.sessionId : `fs_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (p.claimed.includes(sessionId)) throw new BadRequestException('This flight session was already completed.');
    const now = new Date().toISOString();
    p.activeSession = { sessionId, missionId: body.missionId ?? null, aircraftId: body.aircraftId, from: body.from, to: body.to, plan: body.plan ?? null, state: 'ACTIVE', checkpoint: null, startedAt: now, updatedAt: now };
    this.persist();
    return { sessionId, progress: p };
  }

  saveCheckpoint(userId: string | undefined, sessionId: string, snapshot: unknown) {
    const p = this.getProgress(userId);
    if (!p.activeSession || p.activeSession.sessionId !== sessionId) throw new BadRequestException('No such active session.');
    p.activeSession.checkpoint = snapshot; p.activeSession.updatedAt = new Date().toISOString();
    this.persist();
    return { ok: true };
  }

  abandon(userId: string | undefined, sessionId: string) {
    const p = this.getProgress(userId);
    if (p.activeSession?.sessionId === sessionId) { p.activeSession = null; this.persist(); }
    return { ok: true };
  }

  complete(userId: string | undefined, sessionId: string, body: { missionId?: string | null; aircraftId: string; from: string; to: string; metrics: FlightMetrics }) {
    const uid = userId?.trim() || 'pilot-dev';
    const p = this.getProgress(uid);
    const m = body.metrics;
    if (!m || typeof m !== 'object') throw new BadRequestException('Missing metrics.');
    const metrics: FlightMetrics = {
      ...m,
      sinkRateFpm: clampN(m.sinkRateFpm, 0, 5000), touchdownOffsetM: clampN(m.touchdownOffsetM, -2000, 2000), touchdownSpeedKt: clampN(m.touchdownSpeedKt, 0, 400), touchdownDistM: clampN(m.touchdownDistM, -500, 6000),
      fuelUsedKg: clampN(m.fuelUsedKg, 0, 200000), fuelPlannedKg: clampN(m.fuelPlannedKg, 0, 200000), atcViolationSec: clampN(m.atcViolationSec, 0, 20000), overspeedSec: clampN(m.overspeedSec, 0, 20000), stallSec: clampN(m.stallSec, 0, 20000),
      distanceKm: clampN(m.distanceKm, 0, 12000), durationMin: clampN(m.durationMin, 0, 1200), takeoffRollM: clampN(m.takeoffRollM, 0, 8000), runwayM: clampN(m.runwayM, 200, 6000),
      outcome: m.outcome === 'LANDED' || m.outcome === 'CRASHED' ? m.outcome : 'ABORTED',
    };
    const res = applyCompletion(p, { sessionId, missionId: body.missionId ?? null, aircraftId: body.aircraftId, from: body.from, to: body.to, metrics });
    if (!res.duplicate) {
      this.users.set(p.userId, res.progress);
      this.persist();
      // optional platform-wide rewards (no-op when running standalone); eventId = sessionId so the platform can de-duplicate
      if (res.result.pointsGained > 0 || res.result.xpGained > 0) void this.rewards.award({ eventId: sessionId, userId: uid, label: `Flight: ${body.from} → ${body.to}`, points: res.result.pointsGained, xp: res.result.xpGained });
    }
    return { ...res, progress: res.progress };
  }
}
