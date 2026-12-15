import type {
  AchievementRecord,
  CareerMissionRecord,
  CareerProfileResponse,
  DashboardResponse,
  GameResultRecord,
  GameSessionRecord,
  IndiaJourney,
  IndiaTrainItem,
  RewardLedgerEntry,
  RouteGraphResponse,
  ScenarioItem,
  StationMeta,
  SubscriptionStatusSnapshot,
  TimetableResponse,
  TrainFormationResponse,
  TrainSummary,
  VehicleSpec,
  VerificationQueueResponse,
} from './types';

type StationRow = [string, string, string, string, number | null, number | null, number, string, number];
type TrainRow = [string, string, string, string, string, string, number, string];
type StopRow = [string, string | null, string | null, number, number];

interface LoadedIndiaDataset {
  stations: Map<string, StationRow>;
  stationList: StationRow[];
  trains: Map<string, TrainRow>;
  schedules: Record<string, StopRow[]>;
  byStation: Map<string, string[]>;
}

const RESULTS_KEY = 'irts_standalone_results_v1';
const SESSIONS_KEY = 'irts_standalone_sessions_v1';
const CAREER_KEY = 'irts_standalone_career_v1';

interface StoredCareerState {
  xp: number;
  rewardPoints: number;
  totalEarnedPoints: number;
  completedMissionIds: string[];
  bestScores: Record<string, number>;
  completionsCount: Record<string, number>;
  unlockedAchievements: string[];
  pointsHistory: RewardLedgerEntry[];
  subStatus: 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE' | 'FREE';
  pointsAppliedDiscount: number;
  couponCode: string | null;
  activatedAt: string | null;
}

const STANDALONE_MISSIONS: Array<
  Omit<CareerMissionRecord, 'unlocked' | 'completed' | 'bestScore' | 'completionsCount'>
> = [
  { missionId: 'MIS_01_NDLS_PNP', order: 1, title: 'Mission 1 · Delhi Corridor Express', subtitle: 'New Delhi → Panipat Jn', trainNumber: '12497', trainName: 'Shan-e-Punjab Express', fromCode: 'NDLS', fromName: 'New Delhi', toCode: 'PNP', toName: 'Panipat Jn', distanceKm: 86.8, scenarioId: 'SCN_IN_CLEAR', rewardPoints: 100, minScore: 80 },
  { missionId: 'MIS_02_PNP_KUN', order: 2, title: 'Mission 2 · Haryana Plains Sprinter', subtitle: 'Panipat Jn → Karnal', trainNumber: '12497', trainName: 'Shan-e-Punjab Express', fromCode: 'PNP', fromName: 'Panipat Jn', toCode: 'KUN', toName: 'Karnal', distanceKm: 33.2, scenarioId: 'SCN_IN_CLEAR', rewardPoints: 120, minScore: 90 },
  { missionId: 'MIS_03_KUN_KKDE', order: 3, title: 'Mission 3 · Junction Approach Control', subtitle: 'Karnal → Kurukshetra Jn', trainNumber: '12497', trainName: 'Shan-e-Punjab Express', fromCode: 'KUN', fromName: 'Karnal', toCode: 'KKDE', toName: 'Kurukshetra Jn', distanceKm: 32.0, scenarioId: 'SCN_IN_CLEAR', rewardPoints: 140, minScore: 100 },
  { missionId: 'MIS_04_KKDE_UMB', order: 4, title: 'Mission 4 · Monsoon Amber Holds', subtitle: 'Kurukshetra Jn → Ambala Cantt', trainNumber: '12497', trainName: 'Shan-e-Punjab Express', fromCode: 'KKDE', fromName: 'Kurukshetra Jn', toCode: 'UMB', toName: 'Ambala Cantt', distanceKm: 40.6, scenarioId: 'SCN_IN_RAIN', rewardPoints: 160, minScore: 100 },
  { missionId: 'MIS_05_UMB_LDH', order: 5, title: 'Mission 5 · Punjab Industrial Rain Run', subtitle: 'Ambala Cantt → Ludhiana Jn', trainNumber: '12497', trainName: 'Shan-e-Punjab Express', fromCode: 'UMB', fromName: 'Ambala Cantt', toCode: 'LDH', toName: 'Ludhiana Jn', distanceKm: 110.7, scenarioId: 'SCN_IN_RAIN', rewardPoints: 200, minScore: 110 },
  { missionId: 'MIS_06_LDH_ASR', order: 6, title: 'Mission 6 · Swarna Shatabdi Finale', subtitle: 'Ludhiana Jn → Amritsar Jn', trainNumber: '12029', trainName: 'New Delhi-Amritsar Swarna Shatabdi Express', fromCode: 'LDH', fromName: 'Ludhiana Jn', toCode: 'ASR', toName: 'Amritsar Jn', distanceKm: 144.7, scenarioId: 'SCN_IN_CLEAR', rewardPoints: 250, minScore: 120 },
];

const STANDALONE_ACHIEVEMENTS: Array<Omit<AchievementRecord, 'unlocked'>> = [
  { id: 'FIRST_RUN', title: 'Pioneer ALP', description: 'Complete your first Career Mode corridor mission', rewardPoints: 50 },
  { id: 'ZERO_SPAD', title: 'Signal Master', description: 'Complete any run with zero SPADs & zero overspeeds', rewardPoints: 75 },
  { id: 'MONSOON_PILOT', title: 'Monsoon Navigator', description: 'Clear Kurukshetra → Ambala during Monsoon & Block Holds', rewardPoints: 100 },
  { id: 'GOLDEN_CORRIDOR', title: 'Amritsar Shatabdi Captain', description: 'Complete all 6 Delhi → Amritsar Career missions', rewardPoints: 200 },
];

function loadCareerStore(userId: string): StoredCareerState {
  const all = readLs<Record<string, StoredCareerState>>(CAREER_KEY, {});
  const existing = all[userId];
  if (existing) return existing;
  const fresh: StoredCareerState = {
    xp: 120,
    rewardPoints: 150,
    totalEarnedPoints: 150,
    completedMissionIds: [],
    bestScores: {},
    completionsCount: {},
    unlockedAchievements: [],
    pointsHistory: [
      { entryId: 'rew_welcome', kind: 'WELCOME_BONUS', label: 'Pioneer Loco Pilot Welcome Bonus', pointsDelta: 150, createdAt: new Date().toISOString() },
    ],
    subStatus: 'TRIAL_ACCESS',
    pointsAppliedDiscount: 0,
    couponCode: null,
    activatedAt: null,
  };
  all[userId] = fresh;
  writeLs(CAREER_KEY, all);
  return fresh;
}

function saveCareerStore(userId: string, st: StoredCareerState): void {
  const all = readLs<Record<string, StoredCareerState>>(CAREER_KEY, {});
  all[userId] = st;
  writeLs(CAREER_KEY, all);
}

function buildCareerProfileSnapshot(userId: string, st: StoredCareerState): CareerProfileResponse {
  const doneSet = new Set(st.completedMissionIds);
  const achSet = new Set(st.unlockedAchievements);
  const missions: CareerMissionRecord[] = STANDALONE_MISSIONS.map((m, idx) => {
    const prev = idx > 0 ? STANDALONE_MISSIONS[idx - 1] : null;
    const unlocked = idx === 0 || (prev !== null && doneSet.has(prev.missionId));
    return {
      ...m,
      unlocked,
      completed: doneSet.has(m.missionId),
      bestScore: st.bestScores[m.missionId] ?? 0,
      completionsCount: st.completionsCount[m.missionId] ?? 0,
    };
  });
  const basePriceInr = 499;
  const discountAmountInr = Math.min(300, st.pointsAppliedDiscount);
  const finalPriceInr = Math.max(0, basePriceInr - discountAmountInr);
  const subscription: SubscriptionStatusSnapshot = {
    planName: 'Full Simulator Pro Pass',
    status: st.subStatus,
    hasFullAccess: st.subStatus === 'PREMIUM_ACTIVE' || st.subStatus === 'TRIAL_ACCESS',
    basePriceInr,
    discountPct: Math.round((discountAmountInr / basePriceInr) * 100),
    discountAmountInr,
    finalPriceInr,
    pointsApplied: st.pointsAppliedDiscount,
    maxRedeemablePoints: Math.min(st.rewardPoints, Math.max(0, 300 - st.pointsAppliedDiscount)),
    couponCode: st.couponCode,
    activatedAt: st.activatedAt,
  };
  const level = 1 + Math.floor(st.xp / 250);
  const ranks = ['Assistant Loco Pilot', 'Assistant Loco Pilot II', 'Senior Loco Pilot', 'Loco Pilot (Mail/Exp)', 'Shatabdi Express Pilot', 'Chief Loco Inspector'];
  const nextM = missions.find((m) => m.unlocked && !m.completed) ?? missions[0] ?? null;
  return {
    userId,
    displayName: userId === 'pilot-browser' ? 'Chief Pilot' : userId,
    level,
    rankTitle: ranks[Math.min(ranks.length - 1, level - 1)],
    xp: st.xp,
    nextLevelXp: level * 250,
    rewardPoints: st.rewardPoints,
    totalEarnedPoints: st.totalEarnedPoints,
    completedMissionsCount: st.completedMissionIds.length,
    totalMissionsCount: missions.length,
    nextMissionId: nextM?.missionId ?? null,
    missions,
    achievements: STANDALONE_ACHIEVEMENTS.map((a) => ({ ...a, unlocked: achSet.has(a.id) })),
    pointsHistory: st.pointsHistory.slice(0, 12),
    subscription,
  };
}

let datasetPromise: Promise<LoadedIndiaDataset> | null = null;

function baseUrl(): string {
  const b = import.meta.env.BASE_URL || '/';
  return b.endsWith('/') ? b : `${b}/`;
}

async function ensureDataset(): Promise<LoadedIndiaDataset> {
  if (!datasetPromise) {
    const b = `${baseUrl()}data/india`;
    datasetPromise = Promise.all([
      fetch(`${b}/stations.json`).then((r) => r.json() as Promise<StationRow[]>),
      fetch(`${b}/trains.json`).then((r) => r.json() as Promise<TrainRow[]>),
      fetch(`${b}/schedules.json`).then((r) => r.json() as Promise<Record<string, StopRow[]>>),
    ]).then(([stationList, trainList, schedules]) => {
      const stations = new Map<string, StationRow>();
      const trains = new Map<string, TrainRow>();
      const byStation = new Map<string, string[]>();
      for (const s of stationList) stations.set(s[0], s);
      for (const t of trainList) trains.set(t[0], t);
      for (const [num, stops] of Object.entries(schedules)) {
        for (const s of stops) {
          const arr = byStation.get(s[0]) ?? [];
          arr.push(num);
          byStation.set(s[0], arr);
        }
      }
      return { stations, stationList, trains, schedules, byStation };
    });
  }
  return datasetPromise;
}

const toMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};
const fmt = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

function speedCapKmh(type: string): number {
  if (['Raj', 'Drnt', 'Shtb', 'JShtb', 'SKr', 'Del'].includes(type)) return 130;
  if (['SF', 'Hyd', 'Klkt'].includes(type)) return 110;
  if (['Exp', 'Mail', 'GR'].includes(type)) return 100;
  if (type === 'Toy') return 30;
  return 90;
}

function stationInfo(ds: LoadedIndiaDataset, code: string): StationMeta {
  const s = ds.stations.get(code);
  return {
    stationCode: code,
    name: s?.[1] ?? code,
    state: s?.[2] ?? '',
    zone: s?.[3] ?? '',
    latitude: s?.[4] ?? null,
    longitude: s?.[5] ?? null,
    platformCount: s?.[6] ?? 1,
    platformCountSource: (s?.[7] as StationMeta['platformCountSource']) ?? 'ESTIMATED_FROM_TRAFFIC',
  };
}

function isHalt(stop: StopRow, i: number, n: number): boolean {
  if (i === 0 || i === n - 1) return true;
  return Boolean(stop[1] && stop[2] && toMin(stop[2]) !== toMin(stop[1]));
}

function locateRoute(ds: LoadedIndiaDataset, number: string, from: string, to: string) {
  const stops = ds.schedules[number];
  if (!stops) return null;
  const i = stops.findIndex((s) => s[0] === from);
  if (i < 0) return null;
  const j = stops.findIndex((s, k) => k > i && s[0] === to);
  if (j < 0) return null;
  if (!isHalt(stops[i], i, stops.length) || !isHalt(stops[j], j, stops.length)) return null;
  return { stops, i, j };
}

function readLs<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLs(key: string, val: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* ignore storage quota failures */
  }
}

const LOCO_SPEC: VehicleSpec = {
  assetId: 'LOCO_WAP7_CANDIDATE',
  massKg: 123000,
  lengthMeters: 20.5,
  maxTractiveEffortN: 322000,
  maxPowerW: 4_500_000,
  maxServiceBrakeForceN: 120000,
  maxEmergencyBrakeForceN: 185000,
  maxDesignSpeedKmh: 140,
  rollingResistanceCoeff: 0.0016,
  aeroDragCoeff: 0.0032,
};

function coachSpec(assetId: string): VehicleSpec {
  return {
    assetId,
    massKg: 42000,
    lengthMeters: 23.5,
    maxTractiveEffortN: 0,
    maxPowerW: 0,
    maxServiceBrakeForceN: 32000,
    maxEmergencyBrakeForceN: 52000,
    maxDesignSpeedKmh: 160,
    rollingResistanceCoeff: 0.0018,
    aeroDragCoeff: 0.0011,
  };
}

export const standaloneIndiaApi = {
  async searchIndiaStations(query: string): Promise<{ items: StationMeta[] }> {
    const ds = await ensureDataset();
    const q = query.trim().toLowerCase();
    if (!q) return { items: [] };
    const scored: Array<[number, StationRow]> = [];
    for (const s of ds.stationList) {
      const code = s[0].toLowerCase();
      const name = s[1].toLowerCase();
      let score = -1;
      if (code === q) score = 1000;
      else if (name === q) score = 900;
      else if (name.startsWith(q)) score = 700;
      else if (code.startsWith(q)) score = 600;
      else if (name.includes(q)) score = 300;
      if (score >= 0) scored.push([score + Math.min(s[8], 200) / 10, s]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return { items: scored.slice(0, 12).map(([, s]) => stationInfo(ds, s[0])) };
  },

  async searchIndiaTrains(from: string, to: string): Promise<{ total: number; items: IndiaTrainItem[] }> {
    const ds = await ensureDataset();
    const fromU = from.trim().toUpperCase();
    const toU = to.trim().toUpperCase();
    const pool = ds.byStation.get(fromU) ?? [];
    const out: Array<IndiaTrainItem & { depSort: number }> = [];
    for (const n of pool) {
      const t = ds.trains.get(n);
      if (!t) continue;
      const loc = locateRoute(ds, n, fromU, toU);
      if (!loc) continue;
      const a = loc.stops[loc.i];
      const b = loc.stops[loc.j];
      const depMin = toMin(a[2] ?? a[1] ?? '00:00');
      const arrMin = toMin(b[1] ?? b[2] ?? '00:00') + (b[3] - a[3]) * 1440;
      let halts = 0;
      for (let k = loc.i + 1; k < loc.j; k++) if (isHalt(loc.stops[k], k, loc.stops.length)) halts++;
      out.push({
        trainNumber: n,
        name: t[1],
        type: t[2],
        zone: t[3],
        boardingTime: fmt(depMin),
        arrivalTime: fmt(arrMin),
        durationMinutes: Math.max(1, arrMin - depMin),
        distanceKm: Math.round((b[4] - a[4]) * 10) / 10,
        halts,
        dayOffset: b[3] - a[3],
        depSort: depMin,
      });
    }
    out.sort((a, b) => a.depSort - b.depSort || a.trainNumber.localeCompare(b.trainNumber));
    return {
      total: out.length,
      items: out.slice(0, 200).map(({ depSort: _d, ...r }) => r),
    };
  },

  async getIndiaJourney(trainNumber: string, fromRaw: string, toRaw: string): Promise<IndiaJourney> {
    const ds = await ensureDataset();
    const train = ds.trains.get(trainNumber);
    if (!train) throw new Error(`Train ${trainNumber} not found`);
    const from = fromRaw.toUpperCase();
    const to = toRaw.toUpperCase();
    const loc = locateRoute(ds, trainNumber, from, to);
    if (!loc) throw new Error(`Train ${trainNumber} does not run from ${from} to ${to}`);
    const { stops, i, j } = loc;

    const picked: number[] = [];
    for (let k = i; k <= j; k++) if (k === i || k === j || isHalt(stops[k], k, stops.length)) picked.push(k);

    const baseKm = stops[i][4];
    const baseDay = stops[i][3];
    const typeCap = speedCapKmh(train[2]);
    const trainStops: TimetableResponse['stops'] = [];
    const edges: RouteGraphResponse['edges'] = [];
    const signals: RouteGraphResponse['signals'] = [];
    let cumM = 0;
    let prevKm = baseKm;
    const startDepMin = toMin(stops[i][2] ?? stops[i][1] ?? '00:00');
    const endArr = toMin(stops[j][1] ?? stops[j][2] ?? '00:00') + (stops[j][3] - baseDay) * 1440;
    const avgKmh = (stops[j][4] - baseKm) / Math.max(0.25, (endArr - startDepMin) / 60);
    const cap = Math.min(130, Math.max(typeCap, Math.ceil((avgKmh * 1.25) / 10) * 10));
    const routeId = `IN_${trainNumber}_${from}_${to}`;

    picked.forEach((k, idx) => {
      const s = stops[k];
      const segM = Math.max(1500, Math.round((s[4] - prevKm) * 1000));
      if (idx > 0) {
        const prev = trainStops[idx - 1].stationCode;
        const edgeId = `EDGE_${prev}_${s[0]}_${idx}`;
        edges.push({
          edgeId,
          startNodeId: `NODE_${prev}_${idx - 1}`,
          endNodeId: `NODE_${s[0]}_${idx}`,
          lengthMeters: segM,
          maxSpeedKmh: cap,
          gradientPerMille: 0,
          confidenceScore: 0.4,
          dataStatus: 'SIMULATED',
        });
        signals.push({
          signalId: `SIG_${s[0]}_OUT_${idx}`,
          trackEdgeId: edgeId,
          offsetMeters: 700,
          defaultState: 'PROCEED',
        });
        if (segM > 3500) {
          signals.push({
            signalId: `SIG_${s[0]}_HOME_${idx}`,
            trackEdgeId: edgeId,
            offsetMeters: segM - 1200,
            defaultState: 'CAUTION',
          });
        }
        cumM += segM;
      }
      prevKm = s[4];
      const arrM = idx === 0 ? null : toMin(s[1] ?? s[2] ?? '00:00');
      const depM = idx === picked.length - 1 ? null : toMin(s[2] ?? s[1] ?? '00:00');
      const dayOffset = s[3] - baseDay;
      let halt = arrM !== null && depM !== null ? Math.max(1, depM - arrM) : 0;
      if (halt > 30) halt = 30;
      trainStops.push({
        sequence: idx + 1,
        stationCode: s[0],
        arrival: arrM === null ? null : fmt(arrM),
        departure: depM === null ? null : fmt(depM),
        dayOffset,
        distanceFromOriginKm: Math.round((cumM / 1000) * 10) / 10,
        haltMinutes: halt,
        platformAssignment: { value: null, status: 'UNVERIFIED' },
      });
    });

    const stationInfoMap: Record<string, StationMeta> = {};
    for (const k of picked) stationInfoMap[stops[k][0]] = stationInfo(ds, stops[k][0]);

    const type = train[2];
    const chair = ['Shtb', 'JShtb'].includes(type) || /shatabdi|vande/i.test(train[1]);
    const acSleep = ['Raj', 'Drnt', 'SKr', 'Del'].includes(type) || /rajdhani|duronto/i.test(train[1]);
    const localPass = ['Pass', 'MEMU', 'DEMU', 'Toy', ''].includes(type);
    const n = localPass ? 10 : chair || acSleep ? 16 : 14;
    const roles = (idx: number): [string, string] => {
      if (idx === 0 || idx === n - 1) return ['COACH_ICF_SLR_GUARD', 'GUARD_VAN'];
      if (chair) {
        if (idx === 1 || idx === 2) return ['COACH_LHB_EXEC_CHAIR', 'EXEC_CHAIR_CAR'];
        if (idx === 7) return ['COACH_LHB_PANTRY', 'PANTRY_CAR'];
        return ['COACH_ICF_AC_CHAIR_CAR', 'AC_CHAIR_CAR'];
      }
      if (acSleep) {
        if (idx === 1) return ['COACH_LHB_1A', 'AC_FIRST'];
        if (idx <= 4) return ['COACH_LHB_2A', 'AC_2_TIER'];
        if (idx === 8) return ['COACH_LHB_PANTRY', 'PANTRY_CAR'];
        return ['COACH_LHB_3A', 'AC_3_TIER'];
      }
      if (localPass) {
        return idx % 2 === 0 ? ['COACH_ICF_GENERAL', 'GENERAL'] : ['COACH_ICF_SECOND_SITTING', 'SECOND_SITTING'];
      }
      // Express / Mail / Superfast realistic mixed rake
      if (idx <= 2 || idx === n - 2) return ['COACH_ICF_GENERAL', 'GENERAL'];
      if (idx === 7) return ['COACH_LHB_PANTRY', 'PANTRY_CAR'];
      if (idx >= 8 && idx <= 10) return ['COACH_LHB_3A', 'AC_3_TIER'];
      if (idx === 11) return ['COACH_LHB_2A', 'AC_2_TIER'];
      return ['COACH_ICF_SLEEPER', 'SLEEPER'];
    };
    const vehicles: TrainFormationResponse['vehicles'] = [
      { sequence: 1, assetId: 'LOCO_WAP7_CANDIDATE', role: 'LOCOMOTIVE', spec: LOCO_SPEC },
    ];
    for (let c = 0; c < n; c++) {
      const [assetId, role] = roles(c);
      vehicles.push({ sequence: c + 2, assetId, role, spec: coachSpec(assetId) });
    }

    return {
      train: { trainNumber, officialName: train[1], type, zone: train[3] },
      routeId,
      boardingStation: stationInfo(ds, from),
      destinationStation: stationInfo(ds, to),
      startTimeHhMm: fmt(startDepMin - 5),
      timetable: {
        trainNumber,
        officialName: train[1],
        requestedDate: '2026-12-14',
        datasetVersion: `india_${trainNumber}_${from}_${to}`,
        effectiveFrom: '2026-12-14',
        timezone: 'Asia/Kolkata',
        status: 'SIMULATED',
        totalDistanceKm: Math.round((cumM / 1000) * 10) / 10,
        durationMinutes: Math.max(1, endArr - startDepMin),
        sourceReference: 'Static bundled datameet/railways India dataset (CC0)',
        stops: trainStops,
      },
      graph: {
        routeId,
        version: 'standalone-1.0',
        nodeCount: picked.length,
        edgeCount: edges.length,
        edges,
        signals,
      },
      formation: {
        formationId: `form_in_${trainNumber}`,
        trainNumber,
        verificationStatus: 'SIMULATED',
        vehicles,
      },
      stations: stationInfoMap,
    };
  },

  async createGameSession(payload: {
    userId: string;
    trainNumber: string;
    routeId: string;
    scenarioId: string;
    missionId?: string;
  }): Promise<GameSessionRecord> {
    if (payload.missionId) {
      await this.validateCareerMission(payload.missionId, payload.userId);
    } else {
      const check = await this.validateSimulatorAccess(payload.userId);
      if (!check.allowed) throw new Error(check.reason);
    }
    const rec: GameSessionRecord = {
      sessionId: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ...payload,
      status: 'ACTIVE',
    };
    const sessions = readLs<Record<string, GameSessionRecord>>(SESSIONS_KEY, {});
    sessions[rec.sessionId] = rec;
    writeLs(SESSIONS_KEY, sessions);
    return rec;
  },

  async saveCheckpoint(_sessionId: string, _payload: unknown): Promise<{ ok: true }> {
    return { ok: true };
  },

  async completeSession(
    sessionId: string,
    payload: {
      score: number;
      onTimeStops: number;
      totalStops: number;
      overspeedViolations: number;
      signalViolations: number;
    },
  ): Promise<GameResultRecord> {
    const sessions = readLs<Record<string, GameSessionRecord>>(SESSIONS_KEY, {});
    const sess = sessions[sessionId];
    const rec: GameResultRecord = {
      resultId: `res_${Date.now()}`,
      sessionId,
      trainNumber: sess?.trainNumber ?? '12497',
      ...payload,
      completedAt: new Date().toISOString(),
    };
    const list = readLs<GameResultRecord[]>(RESULTS_KEY, []);
    writeLs(RESULTS_KEY, [rec, ...list].slice(0, 30));

    // Credit Career missions, points & achievements
    const userId = sess?.userId || 'pilot-browser';
    const st = loadCareerStore(userId);
    const now = new Date().toISOString();
    const award = (kind: RewardLedgerEntry['kind'], label: string, pts: number, xp: number) => {
      st.rewardPoints += pts;
      st.totalEarnedPoints += pts;
      st.xp += xp;
      st.pointsHistory.unshift({ entryId: `rew_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, kind, label, pointsDelta: pts, createdAt: now });
    };
    if (sess?.missionId) {
      const m = STANDALONE_MISSIONS.find((x) => x.missionId === sess.missionId);
      if (m && payload.score >= m.minScore) {
        const firstTime = !st.completedMissionIds.includes(m.missionId);
        if (firstTime) st.completedMissionIds.push(m.missionId);
        st.bestScores[m.missionId] = Math.max(st.bestScores[m.missionId] ?? 0, payload.score);
        st.completionsCount[m.missionId] = (st.completionsCount[m.missionId] ?? 0) + 1;
        const pts = firstTime ? m.rewardPoints : Math.round(m.rewardPoints * 0.4);
        award('MISSION_REWARD', `${m.subtitle}${firstTime ? '' : ' (Replay)'}`, pts, pts * 2);
        if (m.missionId === 'MIS_04_KKDE_UMB' && !st.unlockedAchievements.includes('MONSOON_PILOT')) {
          st.unlockedAchievements.push('MONSOON_PILOT');
          award('ACHIEVEMENT', 'Achievement: Monsoon Navigator', 100, 120);
        }
      }
    } else if (payload.score >= 100) {
      award('MISSION_REWARD', 'Full Simulator Corridor Completion', 50, 100);
    }
    if (st.completedMissionIds.length >= 1 && !st.unlockedAchievements.includes('FIRST_RUN')) {
      st.unlockedAchievements.push('FIRST_RUN');
      award('ACHIEVEMENT', 'Achievement: Pioneer ALP', 50, 80);
    }
    if (payload.overspeedViolations === 0 && payload.signalViolations === 0 && payload.score >= 100 && !st.unlockedAchievements.includes('ZERO_SPAD')) {
      st.unlockedAchievements.push('ZERO_SPAD');
      award('ACHIEVEMENT', 'Achievement: Signal Master', 75, 100);
    }
    if (st.completedMissionIds.length >= STANDALONE_MISSIONS.length && !st.unlockedAchievements.includes('GOLDEN_CORRIDOR')) {
      st.unlockedAchievements.push('GOLDEN_CORRIDOR');
      award('ACHIEVEMENT', 'Achievement: Amritsar Shatabdi Captain', 200, 300);
    }
    saveCareerStore(userId, st);
    return rec;
  },

  async getUserResults(_userId: string): Promise<{ results: GameResultRecord[] }> {
    return { results: readLs<GameResultRecord[]>(RESULTS_KEY, []) };
  },

  async getDashboard(): Promise<DashboardResponse> {
    const ds = await ensureDataset();
    return {
      counts: {
        trains: ds.trains.size,
        routes: 1,
        stations: ds.stationList.length,
        trackEdges: 12,
        assets: 18,
        timetableVersions: 1,
        pendingVerification: 0,
      },
      storageMode: 'STATIC_STANDALONE_FRONTEND',
    };
  },

  async getTrains(): Promise<{ items: TrainSummary[] }> {
    const ds = await ensureDataset();
    return {
      items: [...ds.trains.values()].slice(0, 40).map((t) => ({
        trainNumber: t[0],
        officialName: t[1],
        category: t[2],
        sourceStationCode: t[4],
        destinationStationCode: t[5],
        dataStatus: 'STATIC_DATA',
      })),
    };
  },

  async getVerificationQueue(): Promise<VerificationQueueResponse> {
    return { trains: [], stations: [], timetableVersions: [] };
  },

  async getScenarios(routeId = 'DELHI_AMRITSAR_V1'): Promise<{ items: ScenarioItem[] }> {
    return {
      items: [
        { scenarioId: 'SCN_IN_CLEAR', title: 'Morning Clear Run', routeId, trainNumber: '12497', startTime: '06:35', weather: 'CLEAR', trafficDensity: 'LOW', difficulty: 'STANDARD', simulatedAiTrafficCount: 4 },
        { scenarioId: 'SCN_IN_RAIN', title: 'Monsoon & Block Holds', routeId, trainNumber: '12497', startTime: '06:35', weather: 'RAIN', trafficDensity: 'MEDIUM', difficulty: 'REALISTIC', simulatedAiTrafficCount: 8 },
      ],
    };
  },

  async getCareerProfile(userId = 'pilot-browser'): Promise<CareerProfileResponse> {
    return buildCareerProfileSnapshot(userId, loadCareerStore(userId));
  },

  async validateCareerMission(missionId: string, userId = 'pilot-browser'): Promise<{ ok: boolean; mission: CareerMissionRecord }> {
    const profile = buildCareerProfileSnapshot(userId, loadCareerStore(userId));
    const mission = profile.missions.find((m) => m.missionId === missionId);
    if (!mission) throw new Error(`Unknown mission '${missionId}'`);
    if (!mission.unlocked) throw new Error(`Mission '${mission.title}' is locked. Complete previous mission first.`);
    return { ok: true, mission };
  },

  async redeemRewardPoints(points: number, userId = 'pilot-browser'): Promise<CareerProfileResponse> {
    const st = loadCareerStore(userId);
    const pts = Math.floor(points);
    if (!Number.isFinite(pts) || pts <= 0) throw new Error('Points to redeem must be positive.');
    const maxExtra = Math.max(0, 300 - st.pointsAppliedDiscount);
    if (maxExtra <= 0) throw new Error('Maximum discount (₹300) already applied.');
    if (pts > st.rewardPoints) throw new Error('Insufficient reward points.');
    const applied = Math.min(pts, maxExtra);
    st.rewardPoints -= applied;
    st.pointsAppliedDiscount += applied;
    st.couponCode = `IRTS-${applied}OFF`;
    st.pointsHistory.unshift({
      entryId: `rew_${Date.now()}`,
      kind: 'REDEEM_DISCOUNT',
      label: `Redeemed for ₹${applied} Premium discount`,
      pointsDelta: -applied,
      createdAt: new Date().toISOString(),
    });
    saveCareerStore(userId, st);
    return buildCareerProfileSnapshot(userId, st);
  },

  async validateSimulatorAccess(userId = 'pilot-browser'): Promise<{ allowed: boolean; status: string; reason: string }> {
    const profile = buildCareerProfileSnapshot(userId, loadCareerStore(userId));
    const sub = profile.subscription;
    return {
      allowed: sub.hasFullAccess,
      status: sub.status,
      reason: sub.hasFullAccess
        ? sub.status === 'PREMIUM_ACTIVE'
          ? 'Premium Pro Pass verified.'
          : 'Pioneer Preview Access active.'
        : 'Full Simulator requires Premium Pass. Redeem reward points or upgrade to unlock.',
    };
  },

  async checkoutPremium(_paymentMethod: string, userId = 'pilot-browser'): Promise<CareerProfileResponse> {
    const st = loadCareerStore(userId);
    st.subStatus = 'PREMIUM_ACTIVE';
    st.activatedAt = new Date().toISOString();
    saveCareerStore(userId, st);
    return buildCareerProfileSnapshot(userId, st);
  },

  async setSubscriptionMode(status: 'FREE' | 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE', userId = 'pilot-browser'): Promise<CareerProfileResponse> {
    const st = loadCareerStore(userId);
    st.subStatus = status;
    if (status !== 'PREMIUM_ACTIVE') st.activatedAt = null;
    saveCareerStore(userId, st);
    return buildCareerProfileSnapshot(userId, st);
  },
};
