import { BadRequestException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

/** [code, name, state, zone, lat, lon, platforms, platformSource, trafficCount] */
type StationRow = [string, string, string, string, number | null, number | null, number, string, number];
/** [number, name, type, zone, fromCode, toCode, distanceKm, classes] */
type TrainRow = [string, string, string, string, string, string, number, string];
/** [stationCode, arrival HH:MM|null, departure HH:MM|null, day(1..n), kmFromTrainOrigin] */
type StopRow = [string, string | null, string | null, number, number];

export interface IndiaStationInfo {
  stationCode: string;
  name: string;
  state: string;
  zone: string;
  latitude: number | null;
  longitude: number | null;
  platformCount: number;
  platformCountSource: 'WIKIDATA' | 'ESTIMATED_FROM_TRAFFIC';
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
  return 90; // Pass, MEMU, DEMU, unknown
}

@Injectable()
export class IndiaService implements OnModuleInit {
  private stations = new Map<string, StationRow>();
  private trains = new Map<string, TrainRow>();
  private schedules: Record<string, StopRow[]> = {};
  private byStation = new Map<string, string[]>();
  private stationList: StationRow[] = [];

  onModuleInit(): void {
    const dir = this.resolveDir();
    const read = <T>(f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as T;
    this.stationList = read<StationRow[]>('stations.json');
    for (const s of this.stationList) this.stations.set(s[0], s);
    for (const t of read<TrainRow[]>('trains.json')) this.trains.set(t[0], t);
    this.schedules = read<Record<string, StopRow[]>>('schedules.json');
    for (const [n, stops] of Object.entries(this.schedules)) {
      for (const s of stops) {
        const arr = this.byStation.get(s[0]) ?? [];
        arr.push(n);
        this.byStation.set(s[0], arr);
      }
    }
  }

  private resolveDir(): string {
    const candidates = [
      path.resolve(process.cwd(), '../data/train/india'),
      path.resolve(process.cwd(), 'data/train/india'),
      path.resolve(__dirname, '../../../data/train/india'),
      path.resolve(__dirname, '../../../../data/train/india'),
      path.resolve(__dirname, '../../../../../data/train/india'),
      path.resolve(__dirname, '../../../../../../data/train/india'),
    ];
    for (const c of candidates) if (fs.existsSync(path.join(c, 'trains.json'))) return c;
    throw new Error(`Could not locate data/train/india. Checked: ${candidates.join(', ')}`);
  }

  private info(code: string): IndiaStationInfo {
    const s = this.stations.get(code);
    return {
      stationCode: code,
      name: s?.[1] ?? code,
      state: s?.[2] ?? '',
      zone: s?.[3] ?? '',
      latitude: s?.[4] ?? null,
      longitude: s?.[5] ?? null,
      platformCount: s?.[6] ?? 1,
      platformCountSource: (s?.[7] as IndiaStationInfo['platformCountSource']) ?? 'ESTIMATED_FROM_TRAFFIC',
    };
  }

  searchStations(query = '', limit = 20): IndiaStationInfo[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const scored: Array<[number, StationRow]> = [];
    for (const s of this.stationList) {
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
    return scored.slice(0, Math.min(Math.max(limit, 1), 50)).map(([, s]) => this.info(s[0]));
  }

  /** Index of the stop where the train actually halts (origin/terminus, or non-zero dwell). */
  private halts(stop: StopRow, i: number, n: number): boolean {
    if (i === 0 || i === n - 1) return true;
    return !!stop[1] && !!stop[2] && toMin(stop[2]) !== toMin(stop[1]);
  }

  private locate(number: string, from: string, to: string) {
    const stops = this.schedules[number];
    if (!stops) return null;
    const i = stops.findIndex((s) => s[0] === from);
    if (i < 0) return null;
    const j = stops.findIndex((s, k) => k > i && s[0] === to);
    if (j < 0) return null;
    if (!this.halts(stops[i], i, stops.length) || !this.halts(stops[j], j, stops.length)) return null;
    return { stops, i, j };
  }

  searchTrains(opts: { from?: string; to?: string; q?: string; limit?: number }) {
    const from = opts.from?.trim().toUpperCase();
    const to = opts.to?.trim().toUpperCase();
    const q = (opts.q ?? '').trim().toLowerCase();
    const limit = Math.min(Math.max(opts.limit ?? 60, 1), 200);
    const out: Array<Record<string, unknown>> = [];

    const pool: string[] = from ? (this.byStation.get(from) ?? []) : q ? [...this.trains.keys()] : [];
    for (const n of pool) {
      const t = this.trains.get(n)!;
      if (q && !(n.includes(q) || t[1].toLowerCase().includes(q))) continue;
      if (from && to) {
        const loc = this.locate(n, from, to);
        if (!loc) continue;
        const a = loc.stops[loc.i];
        const b = loc.stops[loc.j];
        const depMin = toMin(a[2] ?? a[1] ?? '00:00');
        const arrMin = toMin(b[1] ?? b[2] ?? '00:00') + (b[3] - a[3]) * 1440;
        let halts = 0;
        for (let k = loc.i + 1; k < loc.j; k++) if (this.halts(loc.stops[k], k, loc.stops.length)) halts++;
        out.push({
          trainNumber: n, name: t[1], type: t[2], zone: t[3],
          boardingTime: fmt(depMin), arrivalTime: fmt(arrMin),
          durationMinutes: Math.max(1, arrMin - depMin),
          distanceKm: Math.round((b[4] - a[4]) * 10) / 10,
          halts, dayOffset: b[3] - a[3], depSort: depMin,
        });
      } else {
        if (from) {
          const stops = this.schedules[n];
          const i = stops.findIndex((s) => s[0] === from);
          if (i < 0 || i === stops.length - 1 || !this.halts(stops[i], i, stops.length)) continue;
        }
        out.push({
          trainNumber: n, name: t[1], type: t[2], zone: t[3],
          from: t[4], to: t[5], distanceKm: t[6], depSort: 0,
        });
      }
    }
    out.sort((a, b) => (a.depSort as number) - (b.depSort as number) || String(a.trainNumber).localeCompare(String(b.trainNumber)));
    return { total: out.length, items: out.slice(0, limit).map(({ depSort: _d, ...r }) => r) };
  }

  /** Builds a playable journey (timetable + route graph + formation) for a train between two of its stations. */
  getJourney(number: string, from: string, to: string) {
    const train = this.trains.get(number);
    if (!train) throw new NotFoundException(`Train ${number} not found`);
    from = from.toUpperCase();
    to = to.toUpperCase();
    const loc = this.locate(number, from, to);
    if (!loc) throw new BadRequestException(`Train ${number} does not run from ${from} to ${to}`);
    const { stops, i, j } = loc;

    const picked: number[] = [];
    for (let k = i; k <= j; k++) if (k === i || k === j || this.halts(stops[k], k, stops.length)) picked.push(k);

    const baseKm = stops[i][4];
    const baseDay = stops[i][3];
    const typeCap = speedCapKmh(train[2]);
    const trainStops: Array<Record<string, unknown>> = [];
    const edges: Array<Record<string, unknown>> = [];
    const signals: Array<Record<string, unknown>> = [];
    let cumM = 0;
    let prevKm = baseKm;
    let prevDep = toMin(stops[i][2] ?? stops[i][1] ?? '00:00');
    const startDepMin = prevDep;

    // average required speed over the whole run (for a realistic speed limit)
    const endArr = toMin(stops[j][1] ?? stops[j][2] ?? '00:00') + (stops[j][3] - baseDay) * 1440;
    const avgKmh = (stops[j][4] - baseKm) / Math.max(0.25, (endArr - startDepMin) / 60);
    const cap = Math.min(130, Math.max(typeCap, Math.ceil((avgKmh * 1.25) / 10) * 10));

    picked.forEach((k, idx) => {
      const s = stops[k];
      const segM = Math.max(1500, Math.round((s[4] - prevKm) * 1000));
      if (idx > 0) {
        const prev = trainStops[idx - 1].stationCode as string;
        const edgeId = `EDGE_${prev}_${s[0]}_${idx}`;
        edges.push({
          edgeId, routeId: `IN_${number}_${from}_${to}`,
          startNodeId: `NODE_${prev}_${idx - 1}`, endNodeId: `NODE_${s[0]}_${idx}`,
          lengthMeters: segM, maxSpeedKmh: cap, gradientPerMille: 0, electrified: true,
          confidenceScore: 0.4, dataStatus: 'SIMULATED',
        });
        signals.push({ signalId: `SIG_${s[0]}_OUT_${idx}`, trackEdgeId: edgeId, offsetMeters: 700, aspectModel: 'THREE_ASPECT_MVP', defaultState: 'PROCEED', dataStatus: 'SIMULATED' });
        if (segM > 3500) signals.push({ signalId: `SIG_${s[0]}_HOME_${idx}`, trackEdgeId: edgeId, offsetMeters: segM - 1200, aspectModel: 'THREE_ASPECT_MVP', defaultState: 'CAUTION', dataStatus: 'SIMULATED' });
        cumM += segM;
      }
      prevKm = s[4];
      const arrM = idx === 0 ? null : toMin(s[1] ?? s[2] ?? '00:00');
      const depM = idx === picked.length - 1 ? null : toMin(s[2] ?? s[1] ?? '00:00');
      const dayOffset = s[3] - baseDay;
      let halt = arrM !== null && depM !== null ? Math.max(1, depM - arrM) : 0;
      if (halt > 30) halt = 30;
      void prevDep;
      prevDep = depM ?? prevDep;
      trainStops.push({
        timetableVersionId: `india_${number}_${from}_${to}`,
        sequence: idx + 1,
        stationCode: s[0],
        arrival: arrM === null ? null : fmt(arrM),
        departure: depM === null ? null : fmt(depM),
        dayOffset,
        distanceFromOriginKm: Math.round((cumM / 1000) * 10) / 10,
        haltMinutes: halt,
        isScheduledStop: true,
        platformAssignment: { value: null, status: 'UNVERIFIED' },
      });
    });

    const stationCodes = picked.map((k) => stops[k][0]);
    const stationInfo: Record<string, IndiaStationInfo> = {};
    for (const c of stationCodes) stationInfo[c] = this.info(c);

    const routeId = `IN_${number}_${from}_${to}`;
    const type = train[2];
    const premium = ['Raj', 'Drnt', 'Shtb', 'JShtb', 'SKr', 'Del'].includes(type);
    const n = ['Pass', 'MEMU', 'DEMU', 'Toy', ''].includes(type) ? 10 : premium ? 16 : 14;
    const roles = (idx: number): [string, string] => {
      if (idx === 0 || idx === n - 1) return ['COACH_ICF_SLR_GUARD', 'GUARD_VAN'];
      if (premium && type !== 'Raj' && type !== 'Drnt') return ['COACH_ICF_AC_CHAIR_CAR', 'AC_CHAIR_CAR'];
      if (premium) return ['COACH_ICF_AC_CHAIR_CAR', 'AC_CHAIR_CAR'];
      return idx % 3 === 0 ? ['COACH_ICF_GENERAL', 'GENERAL'] : ['COACH_ICF_SECOND_SITTING', 'SECOND_SITTING'];
    };
    const vehicles: Array<{ sequence: number; assetId: string; role: string }> = [{ sequence: 1, assetId: 'LOCO_WAP7_CANDIDATE', role: 'LOCOMOTIVE' }];
    for (let c = 0; c < n; c++) {
      const [assetId, role] = roles(c);
      vehicles.push({ sequence: c + 2, assetId, role });
    }

    const totalKm = Math.round((cumM / 1000) * 10) / 10;
    const lastStop = trainStops[trainStops.length - 1];
    const durationMinutes = endArr - startDepMin;
    void lastStop;
    return {
      train: { trainNumber: number, officialName: train[1], type, zone: train[3], runningDaysKnown: false },
      routeId,
      boardingStation: this.info(from),
      destinationStation: this.info(to),
      startTimeHhMm: fmt(startDepMin - 5),
      timetable: {
        trainNumber: number,
        officialName: train[1],
        requestedDate: '2026-12-11',
        datasetVersion: `india_${number}_${from}_${to}`,
        effectiveFrom: '2026-12-11',
        timezone: 'Asia/Kolkata',
        status: 'SIMULATED',
        totalDistanceKm: totalKm,
        durationMinutes,
        sourceReference: 'datameet/railways open dataset (CC0, c.2015-16); distances estimated from station coordinates',
        stops: trainStops,
      },
      graph: {
        routeId, version: 'india-generated', nodeCount: picked.length * 1, edgeCount: edges.length,
        nodes: [], edges, signals, junctions: [], platforms: [],
      },
      formation: {
        formationId: `form_in_${number}`,
        trainNumber: number,
        effectiveFrom: '2026-12-11',
        effectiveTo: null,
        source: 'Representative consist generated from train category; not the real rake',
        verificationStatus: 'SIMULATED',
        requestedDate: '2026-12-11',
        vehicles,
      },
      stations: stationInfo,
    };
  }
}
