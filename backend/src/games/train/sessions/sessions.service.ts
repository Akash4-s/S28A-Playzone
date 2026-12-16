import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CareerService } from '../career/career.service';
import { DataStoreService } from '../../../storage/data-store.service';
import { GameResultRecord, GameSessionCheckpoint, GameSessionRecord } from '../../../common/types';

export interface CreateSessionDto {
  userId?: string;
  trainNumber: string;
  routeId: string;
  scenarioId: string;
  operatingDate?: string;
  missionId?: string;
}

export interface CompleteSessionDto {
  score: number;
  onTimeStops: number;
  totalStops: number;
  overspeedViolations: number;
  signalViolations: number;
  journeyFinished?: boolean;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly store: DataStoreService,
    private readonly careerService: CareerService,
  ) {}

  createSession(dto: CreateSessionDto): GameSessionRecord {
    if (dto.missionId) {
      this.careerService.assertMissionUnlocked(dto.userId, dto.missionId);
    } else {
      const access = this.careerService.validateSimulatorAccess(dto.userId);
      if (!access.allowed) {
        throw new ForbiddenException(access.reason);
      }
    }
    if (dto.routeId.startsWith('IN_') && dto.scenarioId.startsWith('SCN_IN_')) {
      return this.createIndiaSession(dto);
    }
    const train = this.store.trains.find((t) => t.trainNumber === dto.trainNumber);
    if (!train) {
      throw new BadRequestException(`Unsupported trainNumber '${dto.trainNumber}'`);
    }
    const route = this.store.routes.find((r) => r.routeId === dto.routeId);
    if (!route) {
      throw new BadRequestException(`Unsupported routeId '${dto.routeId}'`);
    }
    const scenario = this.store.scenarios.find((s) => s.scenarioId === dto.scenarioId);
    if (!scenario) {
      throw new BadRequestException(`Unsupported scenarioId '${dto.scenarioId}'`);
    }
    const timetable = this.store.timetableVersions.find((v) => v.trainNumber === dto.trainNumber);
    if (!timetable) {
      throw new BadRequestException(`No timetable available for train '${dto.trainNumber}'`);
    }

    const session: GameSessionRecord = {
      sessionId: `sess_${randomUUID()}`,
      userId: dto.userId?.trim() || 'guest',
      trainNumber: dto.trainNumber,
      routeId: dto.routeId,
      scenarioId: dto.scenarioId,
      timetableVersionId: timetable.timetableVersionId,
      operatingDate: dto.operatingDate ?? '2026-12-11',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      lastCheckpoint: null,
    };
    this.store.gameSessions.push(session);
    return session;
  }

  private createIndiaSession(dto: CreateSessionDto): GameSessionRecord {
    if (!/^[A-Za-z0-9]{3,6}$/.test(dto.trainNumber)) {
      throw new BadRequestException(`Invalid trainNumber '${dto.trainNumber}'`);
    }
    const session: GameSessionRecord = {
      sessionId: `sess_${randomUUID()}`,
      userId: dto.userId?.trim() || 'guest',
      trainNumber: dto.trainNumber,
      routeId: dto.routeId,
      scenarioId: dto.scenarioId,
      timetableVersionId: `india_${dto.routeId}`,
      operatingDate: dto.operatingDate ?? '2026-12-11',
      status: 'ACTIVE',
      missionId: dto.missionId,
      createdAt: new Date().toISOString(),
      lastCheckpoint: null,
    };
    this.store.gameSessions.push(session);
    return session;
  }

  saveCheckpoint(sessionId: string, checkpoint: Omit<GameSessionCheckpoint, 'savedAt'>): GameSessionRecord {
    const session = this.store.gameSessions.find((s) => s.sessionId === sessionId);
    if (!session) {
      throw new NotFoundException(`Game session ${sessionId} not found`);
    }
    if (session.status === 'COMPLETED') {
      throw new BadRequestException(`Cannot checkpoint completed session ${sessionId}`);
    }
    session.lastCheckpoint = {
      ...checkpoint,
      savedAt: new Date().toISOString(),
    };
    return session;
  }

  completeSession(sessionId: string, dto: CompleteSessionDto): GameResultRecord {
    const session = this.store.gameSessions.find((s) => s.sessionId === sessionId);
    if (!session) {
      throw new NotFoundException(`Game session ${sessionId} not found`);
    }
    const existing = this.store.gameResults.find((r) => r.sessionId === sessionId);
    if (session.status === 'COMPLETED' && existing) {
      return existing; // idempotent: a repeated completion can never double-award rewards
    }
    session.status = 'COMPLETED';

    const result: GameResultRecord = {
      resultId: `res_${randomUUID()}`,
      sessionId: session.sessionId,
      userId: session.userId,
      trainNumber: session.trainNumber,
      routeId: session.routeId,
      score: Math.max(0, Math.round(dto.score)),
      onTimeStops: dto.onTimeStops,
      totalStops: dto.totalStops,
      overspeedViolations: dto.overspeedViolations,
      signalViolations: dto.signalViolations,
      completedAt: new Date().toISOString(),
    };
    this.store.gameResults.push(result);
    this.careerService.recordSessionCompletion(session.userId, {
      missionId: session.missionId,
      score: result.score,
      overspeedViolations: result.overspeedViolations,
      signalViolations: result.signalViolations,
      onTimeStops: result.onTimeStops,
      totalStops: result.totalStops,
      journeyFinished: dto.journeyFinished,
    });
    return result;
  }

  getUserResults(userId = 'guest'): GameResultRecord[] {
    return this.store.gameResults
      .filter((r) => r.userId === userId)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  }
}
