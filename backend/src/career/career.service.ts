import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

export interface CareerMissionRecord {
  missionId: string;
  order: number;
  title: string;
  subtitle: string;
  trainNumber: string;
  trainName: string;
  fromCode: string;
  fromName: string;
  toCode: string;
  toName: string;
  distanceKm: number;
  scenarioId: 'SCN_IN_CLEAR' | 'SCN_IN_RAIN';
  rewardPoints: number;
  minScore: number;
  unlocked: boolean;
  completed: boolean;
  bestScore: number;
  completionsCount: number;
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
  unlockedAchievements: Set<string>;
  pointsHistory: RewardLedgerEntry[];
  subStatus: 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE' | 'FREE';
  pointsAppliedDiscount: number;
  couponCode: string | null;
  activatedAt: string | null;
}

const MISSION_CATALOG: Array<
  Omit<CareerMissionRecord, 'unlocked' | 'completed' | 'bestScore' | 'completionsCount'>
> = [
  {
    missionId: 'MIS_01_NDLS_PNP',
    order: 1,
    title: 'Mission 1 · Delhi Corridor Express',
    subtitle: 'New Delhi → Panipat Jn',
    trainNumber: '12497',
    trainName: 'Shan-e-Punjab Express',
    fromCode: 'NDLS',
    fromName: 'New Delhi',
    toCode: 'PNP',
    toName: 'Panipat Jn',
    distanceKm: 86.8,
    scenarioId: 'SCN_IN_CLEAR',
    rewardPoints: 100,
    minScore: 80,
  },
  {
    missionId: 'MIS_02_PNP_KUN',
    order: 2,
    title: 'Mission 2 · Haryana Plains Sprinter',
    subtitle: 'Panipat Jn → Karnal',
    trainNumber: '12497',
    trainName: 'Shan-e-Punjab Express',
    fromCode: 'PNP',
    fromName: 'Panipat Jn',
    toCode: 'KUN',
    toName: 'Karnal',
    distanceKm: 33.2,
    scenarioId: 'SCN_IN_CLEAR',
    rewardPoints: 120,
    minScore: 90,
  },
  {
    missionId: 'MIS_03_KUN_KKDE',
    order: 3,
    title: 'Mission 3 · Junction Approach Control',
    subtitle: 'Karnal → Kurukshetra Jn',
    trainNumber: '12497',
    trainName: 'Shan-e-Punjab Express',
    fromCode: 'KUN',
    fromName: 'Karnal',
    toCode: 'KKDE',
    toName: 'Kurukshetra Jn',
    distanceKm: 32.0,
    scenarioId: 'SCN_IN_CLEAR',
    rewardPoints: 140,
    minScore: 100,
  },
  {
    missionId: 'MIS_04_KKDE_UMB',
    order: 4,
    title: 'Mission 4 · Monsoon Amber Holds',
    subtitle: 'Kurukshetra Jn → Ambala Cantt',
    trainNumber: '12497',
    trainName: 'Shan-e-Punjab Express',
    fromCode: 'KKDE',
    fromName: 'Kurukshetra Jn',
    toCode: 'UMB',
    toName: 'Ambala Cantt',
    distanceKm: 40.6,
    scenarioId: 'SCN_IN_RAIN',
    rewardPoints: 160,
    minScore: 100,
  },
  {
    missionId: 'MIS_05_UMB_LDH',
    order: 5,
    title: 'Mission 5 · Punjab Industrial Rain Run',
    subtitle: 'Ambala Cantt → Ludhiana Jn',
    trainNumber: '12497',
    trainName: 'Shan-e-Punjab Express',
    fromCode: 'UMB',
    fromName: 'Ambala Cantt',
    toCode: 'LDH',
    toName: 'Ludhiana Jn',
    distanceKm: 110.7,
    scenarioId: 'SCN_IN_RAIN',
    rewardPoints: 200,
    minScore: 110,
  },
  {
    missionId: 'MIS_06_LDH_ASR',
    order: 6,
    title: 'Mission 6 · Swarna Shatabdi Finale',
    subtitle: 'Ludhiana Jn → Amritsar Jn',
    trainNumber: '12029',
    trainName: 'New Delhi-Amritsar Swarna Shatabdi Express',
    fromCode: 'LDH',
    fromName: 'Ludhiana Jn',
    toCode: 'ASR',
    toName: 'Amritsar Jn',
    distanceKm: 144.7,
    scenarioId: 'SCN_IN_CLEAR',
    rewardPoints: 250,
    minScore: 120,
  },
];

const ACHIEVEMENTS_CATALOG: Array<Omit<AchievementRecord, 'unlocked'>> = [
  { id: 'FIRST_RUN', title: 'Pioneer ALP', description: 'Complete your first Career Mode corridor mission', rewardPoints: 50 },
  { id: 'ZERO_SPAD', title: 'Signal Master', description: 'Complete any run with zero SPADs & zero overspeeds', rewardPoints: 75 },
  { id: 'MONSOON_PILOT', title: 'Monsoon Navigator', description: 'Clear Kurukshetra → Ambala during Monsoon & Block Holds', rewardPoints: 100 },
  { id: 'GOLDEN_CORRIDOR', title: 'Amritsar Shatabdi Captain', description: 'Complete all 6 Delhi → Amritsar Career missions', rewardPoints: 200 },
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
      if (m && payload.score >= m.minScore) {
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
    if (u.completedMissionIds.size >= MISSION_CATALOG.length && !u.unlockedAchievements.has('GOLDEN_CORRIDOR')) {
      u.unlockedAchievements.add('GOLDEN_CORRIDOR');
      award('ACHIEVEMENT', 'Achievement: Amritsar Shatabdi Captain', 200, 300);
    }

    return this.getProfile(u.userId);
  }
}
