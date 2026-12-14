import type {
  DashboardResponse,
  GameResultRecord,
  GameSessionRecord,
  IndiaJourney,
  IndiaTrainItem,
  RouteGraphResponse,
  ScenarioItem,
  StationMeta,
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
    const premium = ['Raj', 'Drnt', 'Shtb', 'JShtb', 'SKr', 'Del'].includes(type);
    const n = ['Pass', 'MEMU', 'DEMU', 'Toy', ''].includes(type) ? 10 : premium ? 16 : 14;
    const roles = (idx: number): [string, string] => {
      if (idx === 0 || idx === n - 1) return ['COACH_ICF_SLR_GUARD', 'GUARD_VAN'];
      if (premium) return ['COACH_ICF_AC_CHAIR_CAR', 'AC_CHAIR_CAR'];
      return idx % 3 === 0 ? ['COACH_ICF_GENERAL', 'GENERAL'] : ['COACH_ICF_SECOND_SITTING', 'SECOND_SITTING'];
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
  }): Promise<GameSessionRecord> {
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
};
