import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CAREER_MISSION_CATALOG, type CareerMissionDef } from './careerCatalog';

export interface CareerMissionRecord extends CareerMissionDef {
  unlocked: boolean;
  completed: boolean;
  bestScore: number;
  completionsCount: number;
  failed: boolean;
  attempts: number;
  unlockRequirement: string;
}

export interface RewardLedgerEntry {
  entryId: string;
  kind: 'MISSION_REWARD' | 'ACHIEVEMENT' | 'REDEEM_DISCOUNT' | 'WELCOME_BONUS';
  label: string;
  pointsDelta: number;
  createdAt: string;
}

export interface AchievementRecord {
  id: string;
  title: string;
  description: string;
  rewardPoints: number;
  unlocked: boolean;
}

export interface SubscriptionStatusSnapshot {
  planName: string;
  status: 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE' | 'FREE';
  hasFullAccess: boolean;
  basePriceInr: number;
  discountPct: number;
  discountAmountInr: number;
  finalPriceInr: number;
  pointsApplied: number;
  maxRedeemablePoints: number;
  couponCode: string | null;
  activatedAt: string | null;
}

export interface CareerProfileResponse {
  userId: string;
  displayName: string;
  level: number;
  rankTitle: string;
  xp: number;
  nextLevelXp: number;
  rewardPoints: number;
  totalEarnedPoints: number;
  completedMissionsCount: number;
  totalMissionsCount: number;
  nextMissionId: string | null;
  missions: CareerMissionRecord[];
  achievements: AchievementRecord[];
  pointsHistory: RewardLedgerEntry[];
  subscription: SubscriptionStatusSnapshot;
}

interface InternalUserCareer {
  userId: string;
  xp: number;
  rewardPoints: number;
  totalEarnedPoints: number;
  completedMissionIds: Set<string>;
  bestScores: Record<string, number>;
  completionsCount: Record<string, number>;
  failedMissionIds: Set<string>;
  attempts: Record<string, number>;
  unlockedAchievements: Set<string>;
  pointsHistory: RewardLedgerEntry[];
  subStatus: 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE' | 'FREE';
  pointsAppliedDiscount: number;
  couponCode: string | null;
  activatedAt: string | null;
}

const MISSION_CATALOG: CareerMissionDef[] = CAREER_MISSION_CATALOG;

const ACHIEVEMENTS_CATALOG: Array<Omit<AchievementRecord, 'unlocked'>> = [
  { id: 'FIRST_RUN', title: 'Pioneer ALP', description: 'Complete your first Career Mode corridor mission', rewardPoints: 50 },
  { id: 'ZERO_SPAD', title: 'Signal Master', description: 'Complete any run with zero SPADs & zero overspeeds', rewardPoints: 75 },
  { id: 'MONSOON_PILOT', title: 'Monsoon Navigator', description: 'Clear Kurukshetra → Ambala during Monsoon & Block Holds', rewardPoints: 100 },
  { id: 'GOLDEN_CORRIDOR', title: 'Amritsar Shatabdi Captain', description: 'Complete all 10 Phase 1 Delhi → Amritsar missions', rewardPoints: 200 },
];

const BASE_PRICE_INR = 499;
const MAX_DISCOUNT_INR = 300;

@Injectable()
export class CareerService {
  private readonly users = new Map<string, InternalUserCareer>();

  private ensureUser(userIdRaw?: string): InternalUserCareer {
    const userId = userIdRaw?.trim() || 'pilot-browser';
    let u = this.users.get(userId);
    if (!u) {
      u = {
        userId,
        xp: 120,
        rewardPoints: 150,
        totalEarnedPoints: 150,
        completedMissionIds: new Set<string>(),
        bestScores: {},
        completionsCount: {},
        failedMissionIds: new Set<string>(),
        attempts: {},
        unlockedAchievements: new Set<string>(),
        pointsHistory: [
          {
            entryId: `rew_${randomUUID().slice(0, 8)}`,
            kind: 'WELCOME_BONUS',
            label: 'Pioneer Loco Pilot Welcome Bonus',
            pointsDelta: 150,
            createdAt: new Date().toISOString(),
          },
        ],
        subStatus: 'TRIAL_ACCESS',
        pointsAppliedDiscount: 0,
        couponCode: null,
        activatedAt: null,
      };
      this.users.set(userId, u);
    }
    return u;
  }

  private buildMissions(u: InternalUserCareer): CareerMissionRecord[] {
    return MISSION_CATALOG.map((m, idx) => {
      const prev = idx > 0 ? MISSION_CATALOG[idx - 1] : null;
      const unlocked = idx === 0 || (prev !== null && u.completedMissionIds.has(prev.missionId));
      return {
        ...m,
        unlocked,
        completed: u.completedMissionIds.has(m.missionId),
        bestScore: u.bestScores[m.missionId] ?? 0,
        completionsCount: u.completionsCount[m.missionId] ?? 0,
        failed: !u.completedMissionIds.has(m.missionId) && u.failedMissionIds.has(m.missionId),
        attempts: u.attempts[m.missionId] ?? 0,
        unlockRequirement: unlocked ? '' : `Complete Mission ${m.order - 1} first`,
      };
    });
  }

  private buildSubscription(u: InternalUserCareer): SubscriptionStatusSnapshot {
    const discountAmountInr = Math.min(MAX_DISCOUNT_INR, u.pointsAppliedDiscount);
    const finalPriceInr = Math.max(0, BASE_PRICE_INR - discountAmountInr);
    const discountPct = Math.round((discountAmountInr / BASE_PRICE_INR) * 100);
    return {
      planName: 'Full Simulator Pro Pass',
      status: u.subStatus,
      hasFullAccess: u.subStatus === 'PREMIUM_ACTIVE' || u.subStatus === 'TRIAL_ACCESS',
      basePriceInr: BASE_PRICE_INR,
      discountPct,
      discountAmountInr,
      finalPriceInr,
      pointsApplied: u.pointsAppliedDiscount,
      maxRedeemablePoints: Math.min(u.rewardPoints, Math.max(0, MAX_DISCOUNT_INR - u.pointsAppliedDiscount)),
      couponCode: u.couponCode,
      activatedAt: u.activatedAt,
    };
  }

  private rankTitle(level: number): string {
    if (level >= 6) return 'Chief Loco Inspector';
    if (level === 5) return 'Shatabdi Express Pilot';
    if (level === 4) return 'Loco Pilot (Mail/Exp)';
    if (level === 3) return 'Senior Loco Pilot';
    if (level === 2) return 'Assistant Loco Pilot II';
    return 'Assistant Loco Pilot';
  }

  public getProfile(userId?: string): CareerProfileResponse {
    const u = this.ensureUser(userId);
    const missions = this.buildMissions(u);
    const level = 1 + Math.floor(u.xp / 250);
    const nextLevelXp = level * 250;
    const nextMission = missions.find((m) => m.unlocked && !m.completed) ?? missions.find((m) => m.unlocked) ?? null;

    return {
      userId: u.userId,
      displayName: u.userId === 'pilot-browser' ? 'Chief Pilot' : u.userId,
      level,
      rankTitle: this.rankTitle(level),
      xp: u.xp,
      nextLevelXp,
      rewardPoints: u.rewardPoints,
      totalEarnedPoints: u.totalEarnedPoints,
      completedMissionsCount: u.completedMissionIds.size,
      totalMissionsCount: missions.length,
      nextMissionId: nextMission?.missionId ?? null,
      missions,
      achievements: ACHIEVEMENTS_CATALOG.map((a) => ({
        ...a,
        unlocked: u.unlockedAchievements.has(a.id),
      })),
      pointsHistory: [...u.pointsHistory].slice(0, 12),
      subscription: this.buildSubscription(u),
    };
  }

  /** Platform-wide reward hook used by other games (e.g. Flight Simulator) so all progress lives on one player profile. */
  public awardExternalPoints(userId: string | undefined, label: string, points: number, xp: number): void {
    const u = this.ensureUser(userId);
    if (points > 0) {
      u.rewardPoints += points; u.totalEarnedPoints += points;
      u.pointsHistory.unshift({ entryId: `rew_${randomUUID().slice(0, 8)}`, kind: 'MISSION_REWARD', label, pointsDelta: points, createdAt: new Date().toISOString() });
    }
    u.xp += Math.max(0, xp);
  }

  public assertMissionUnlocked(userId: string | undefined, missionId: string): CareerMissionRecord {
    const u = this.ensureUser(userId);
    const mission = this.buildMissions(u).find((m) => m.missionId === missionId);
    if (!mission) {
      throw new BadRequestException(`Unknown Career mission '${missionId}'`);
    }
    if (!mission.unlocked) {
      throw new ForbiddenException(`Mission '${mission.title}' is locked. Complete previous mission first.`);
    }
    return mission;
  }

  public validateSimulatorAccess(userId?: string): { allowed: boolean; status: string; reason: string } {
    const u = this.ensureUser(userId);
    const sub = this.buildSubscription(u);
    if (!sub.hasFullAccess) {
      return {
        allowed: false,
        status: sub.status,
        reason: 'Full Simulator requires an active Premium Pass. Redeem reward points or upgrade to unlock.',
      };
    }
    return {
      allowed: true,
      status: sub.status,
      reason: sub.status === 'PREMIUM_ACTIVE' ? 'Premium Pro Pass verified.' : 'Pioneer Preview Access active.',
    };
  }

  public redeemPointsForDiscount(userId: string | undefined, pointsRequested: number): CareerProfileResponse {
    const u = this.ensureUser(userId);
    const pts = Math.floor(Number(pointsRequested));
    if (!Number.isFinite(pts) || pts <= 0) {
      throw new BadRequestException('Points to redeem must be a positive number.');
    }
    const maxExtra = Math.max(0, MAX_DISCOUNT_INR - u.pointsAppliedDiscount);
    if (maxExtra <= 0) {
      throw new BadRequestException('Maximum Premium discount (₹300) is already applied.');
    }
    if (pts > u.rewardPoints) {
      throw new BadRequestException(`Insufficient reward points (${u.rewardPoints} available).`);
    }
    const applied = Math.min(pts, maxExtra);
    u.rewardPoints -= applied;
    u.pointsAppliedDiscount += applied;
    u.couponCode = `IRTS-${applied}OFF`;
    u.pointsHistory.unshift({
      entryId: `rew_${randomUUID().slice(0, 8)}`,
      kind: 'REDEEM_DISCOUNT',
      label: `Redeemed for ₹${applied} Premium discount`,
      pointsDelta: -applied,
      createdAt: new Date().toISOString(),
    });
    return this.getProfile(u.userId);
  }

  public checkoutPremiumSubscription(userId: string | undefined, paymentMethod = 'UPI_SIM'): CareerProfileResponse {
    const u = this.ensureUser(userId);
    if (!paymentMethod?.trim()) {
      throw new BadRequestException('Payment method is required.');
    }
    u.subStatus = 'PREMIUM_ACTIVE';
    u.activatedAt = new Date().toISOString();
    return this.getProfile(u.userId);
  }

  public setSubscriptionTierForTesting(userId: string | undefined, status: 'FREE' | 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE'): CareerProfileResponse {
    const u = this.ensureUser(userId);
    u.subStatus = status;
    if (status !== 'PREMIUM_ACTIVE') u.activatedAt = null;
    return this.getProfile(u.userId);
  }

  public recordSessionCompletion(
    userId: string | undefined,
    payload: {
      missionId?: string;
      score: number;
      overspeedViolations: number;
      signalViolations: number;
      onTimeStops: number;
      totalStops: number;
      journeyFinished?: boolean;
    },
  ): CareerProfileResponse {
    const u = this.ensureUser(userId);
    const now = new Date().toISOString();

    const award = (kind: RewardLedgerEntry['kind'], label: string, pts: number, xpGain: number) => {
      if (pts <= 0) return;
      u.rewardPoints += pts;
      u.totalEarnedPoints += pts;
      u.xp += xpGain;
      u.pointsHistory.unshift({
        entryId: `rew_${randomUUID().slice(0, 8)}`,
        kind,
        label,
        pointsDelta: pts,
        createdAt: now,
      });
    };

    if (payload.missionId) {
      const m = MISSION_CATALOG.find((x) => x.missionId === payload.missionId);
      const reachedEnd = payload.journeyFinished !== false; // ending early never completes a mission
      if (m) u.attempts[m.missionId] = (u.attempts[m.missionId] ?? 0) + 1;
      if (m && !(reachedEnd && payload.score >= m.minScore) && !u.completedMissionIds.has(m.missionId)) {
        u.failedMissionIds.add(m.missionId);
      }
      if (m && reachedEnd && payload.score >= m.minScore) {
        u.failedMissionIds.delete(m.missionId);
        const firstTime = !u.completedMissionIds.has(m.missionId);
        u.completedMissionIds.add(m.missionId);
        u.bestScores[m.missionId] = Math.max(u.bestScores[m.missionId] ?? 0, payload.score);
        u.completionsCount[m.missionId] = (u.completionsCount[m.missionId] ?? 0) + 1;
        const pts = firstTime ? m.rewardPoints : Math.round(m.rewardPoints * 0.4);
        award('MISSION_REWARD', `${m.subtitle}${firstTime ? '' : ' (Replay)'}`, pts, pts * 2);

        if (m.missionId === 'MIS_04_KKDE_UMB' && !u.unlockedAchievements.has('MONSOON_PILOT')) {
          u.unlockedAchievements.add('MONSOON_PILOT');
          award('ACHIEVEMENT', 'Achievement: Monsoon Navigator', 100, 120);
        }
      }
    } else if (payload.score >= 100) {
      award('MISSION_REWARD', 'Full Simulator Corridor Completion', 50, 100);
    }

    if (u.completedMissionIds.size >= 1 && !u.unlockedAchievements.has('FIRST_RUN')) {
      u.unlockedAchievements.add('FIRST_RUN');
      award('ACHIEVEMENT', 'Achievement: Pioneer ALP', 50, 80);
    }
    if (payload.overspeedViolations === 0 && payload.signalViolations === 0 && payload.score >= 100 && !u.unlockedAchievements.has('ZERO_SPAD')) {
      u.unlockedAchievements.add('ZERO_SPAD');
      award('ACHIEVEMENT', 'Achievement: Signal Master', 75, 100);
    }
    if (MISSION_CATALOG.filter((x) => x.phase === 1).every((x) => u.completedMissionIds.has(x.missionId)) && !u.unlockedAchievements.has('GOLDEN_CORRIDOR')) {
      u.unlockedAchievements.add('GOLDEN_CORRIDOR');
      award('ACHIEVEMENT', 'Achievement: Amritsar Shatabdi Captain', 200, 300);
    }

    return this.getProfile(u.userId);
  }
}
