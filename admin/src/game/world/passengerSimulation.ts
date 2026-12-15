import type { StationMeta, TimetableResponse, TrainFormationResponse } from '../../types';

export type CoachCategory =
  | 'LOCOMOTIVE'
  | 'GUARD_VAN'
  | 'PANTRY_CAR'
  | 'GENERAL'
  | 'SECOND_SITTING'
  | 'SLEEPER'
  | 'AC_3_TIER'
  | 'AC_2_TIER'
  | 'AC_FIRST'
  | 'AC_CHAIR_CAR'
  | 'EXEC_CHAIR_CAR';

export type PassengerStatus = 'WAITING' | 'BOARDED' | 'TRAVELLING' | 'ALIGHTED' | 'LEFT_BEHIND';
export type StationExchangePhase = 'IDLE' | 'ALIGHTING' | 'BOARDING' | 'COMPLETED';

export interface PassengerRecord {
  id: string;
  boardingIndex: number;
  boardingCode: string;
  destinationIndex: number;
  destinationCode: string;
  preferredCategory: CoachCategory;
  assignedCoachIndex: number | null;
  coachNumber: string | null;
  seatNumber: string | null;
  status: PassengerStatus;
}

export interface CoachState {
  coachIndex: number;
  coachNumber: string;
  category: CoachCategory;
  label: string;
  passengerBearing: boolean;
  seatedCapacity: number;
  standingCapacity: number;
  totalCapacity: number;
  occupiedCount: number;
  availableSeats: number;
  occupancyPct: number;
  boardedAtStop: number;
  alightedAtStop: number;
  passengers: PassengerRecord[];
  freeSeatSlots: number[];
}

export interface CoachSummarySnapshot {
  coachIndex: number;
  coachNumber: string;
  category: CoachCategory;
  label: string;
  passengerBearing: boolean;
  occupiedCount: number;
  totalCapacity: number;
  availableSeats: number;
  occupancyPct: number;
  boardedAtStop: number;
  alightedAtStop: number;
}

export interface StationPassengerSummary {
  stopIndex: number;
  stationCode: string;
  stationName: string;
  waitingDemand: number;
  boarded: number;
  alighted: number;
  onboardAfter: number;
  leftBehind: number;
}

export interface PassengerPerformanceMetrics {
  successfulBoardings: number;
  successfulAlightings: number;
  capacityDenials: number;
  doorViolations: number;
  earlyDepartures: number;
  handlingDelaySec: number;
}

export interface PassengerHudSnapshot {
  totalBoarded: number;
  onboardCount: number;
  totalAlighted: number;
  waitingAtCurrentStation: number;
  totalUpcomingWaiting: number;
  totalLeftBehind: number;
  totalCapacity: number;
  remainingCapacity: number;
  occupancyPct: number;
  activeStopIndex: number;
  stationCode: string;
  stationName: string;
  exchangePhase: StationExchangePhase;
  plannedAlighting: number;
  alightedHere: number;
  alightingProgressPct: number;
  plannedBoarding: number;
  boardedHere: number;
  boardingProgressPct: number;
  coaches: CoachSummarySnapshot[];
  stationHistory: StationPassengerSummary[];
  metrics: PassengerPerformanceMetrics;
}

interface CoachTemplateMeta {
  prefix: string;
  label: string;
  passengerBearing: boolean;
  seatedCapacity: number;
  standingCapacity: number;
}

const COACH_META: Record<CoachCategory, CoachTemplateMeta> = {
  LOCOMOTIVE: { prefix: 'LOCO', label: 'Locomotive', passengerBearing: false, seatedCapacity: 0, standingCapacity: 0 },
  GUARD_VAN: { prefix: 'EOG', label: 'Guard / EOG', passengerBearing: false, seatedCapacity: 0, standingCapacity: 0 },
  PANTRY_CAR: { prefix: 'PC', label: 'Pantry Car', passengerBearing: false, seatedCapacity: 0, standingCapacity: 0 },
  GENERAL: { prefix: 'D', label: 'General (GS)', passengerBearing: true, seatedCapacity: 90, standingCapacity: 40 },
  SECOND_SITTING: { prefix: '2S', label: 'Second Sitting', passengerBearing: true, seatedCapacity: 106, standingCapacity: 14 },
  SLEEPER: { prefix: 'S', label: 'Sleeper (SL)', passengerBearing: true, seatedCapacity: 72, standingCapacity: 8 },
  AC_3_TIER: { prefix: 'B', label: 'AC 3 Tier (3A)', passengerBearing: true, seatedCapacity: 72, standingCapacity: 0 },
  AC_2_TIER: { prefix: 'A', label: 'AC 2 Tier (2A)', passengerBearing: true, seatedCapacity: 52, standingCapacity: 0 },
  AC_FIRST: { prefix: 'H', label: 'AC First (1A)', passengerBearing: true, seatedCapacity: 24, standingCapacity: 0 },
  AC_CHAIR_CAR: { prefix: 'C', label: 'AC Chair Car', passengerBearing: true, seatedCapacity: 78, standingCapacity: 0 },
  EXEC_CHAIR_CAR: { prefix: 'E', label: 'Exec Chair Car', passengerBearing: true, seatedCapacity: 56, standingCapacity: 0 },
};

const MAJOR_HUBS = new Set([
  'NDLS', 'DLI', 'NZM', 'ANVT', 'ASR', 'UMB', 'LDH', 'JUC', 'CNB', 'LKO',
  'MGS', 'DDU', 'PNBE', 'HWH', 'SDAH', 'BCT', 'MMCT', 'CSMT', 'PUNE', 'ADI',
  'BPL', 'JHS', 'AGC', 'MTJ', 'JP', 'JU', 'MAS', 'SBC', 'SC', 'BZA', 'NGP',
]);

function createSeededRng(seedStr: string) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 16777619);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeCoachCategory(role: string, assetId: string): CoachCategory {
  const s = `${role} ${assetId}`.toUpperCase();
  if (s.includes('LOCOMOTIVE') || s.includes('LOCO_') || s.includes('WAP') || s.includes('WDP') || s.includes('WAG')) {
    return 'LOCOMOTIVE';
  }
  if (s.includes('PANTRY')) return 'PANTRY_CAR';
  if (s.includes('GUARD') || s.includes('SLR') || s.includes('EOG') || s.includes('POWER_CAR') || s.includes('GENERATOR')) {
    return 'GUARD_VAN';
  }
  if (s.includes('EXEC')) return 'EXEC_CHAIR_CAR';
  if (s.includes('CHAIR') || s.includes('SHATABDI') || s.includes('_CC')) return 'AC_CHAIR_CAR';
  if (s.includes('FIRST') || s.includes('_1A')) return 'AC_FIRST';
  if (s.includes('2_TIER') || s.includes('_2A') || s.includes('2AC')) return 'AC_2_TIER';
  if (s.includes('3_TIER') || s.includes('_3A') || s.includes('3AC')) return 'AC_3_TIER';
  if (s.includes('SLEEPER') || s.includes('_SL')) return 'SLEEPER';
  if (s.includes('SECOND_SITTING') || s.includes('_2S')) return 'SECOND_SITTING';
  return 'GENERAL';
}

function parseHhMmHour(hhmm: string | null): number {
  if (!hhmm) return 9;
  const h = Number(hhmm.split(':')[0]);
  return Number.isFinite(h) ? h : 9;
}

/**
 * Complete coach-aware, deterministic Indian Railway passenger simulation engine.
 * Tracks individual passenger lifecycle (WAITING -> BOARDED -> TRAVELLING -> ALIGHTED / LEFT_BEHIND),
 * strictly enforcing `onboardCount === totalBoarded - totalAlighted` and coach seat capacities.
 */
export class PassengerSimulationEngine {
  public readonly coaches: CoachState[] = [];
  public readonly passengers: PassengerRecord[] = [];
  public readonly stationHistory: StationPassengerSummary[] = [];
  public readonly metrics: PassengerPerformanceMetrics = {
    successfulBoardings: 0,
    successfulAlightings: 0,
    capacityDenials: 0,
    doorViolations: 0,
    earlyDepartures: 0,
    handlingDelaySec: 0,
  };

  public totalBoarded = 0;
  public totalAlighted = 0;
  public totalCapacity = 0;

  private activeStopIndex = 0;
  private exchangePhase: StationExchangePhase = 'IDLE';
  private plannedAlighting = 0;
  private alightedHere = 0;
  private plannedBoarding = 0;
  private boardedHere = 0;
  private initialBoardingQueue = 0;
  private alightAccum = 0;
  private boardAccum = 0;
  private exchangeFinalized = false;
  private readonly skippedStops = new Set<number>();

  private readonly stationNamesByCode: Record<string, string> = {};
  private readonly timetable: TimetableResponse;

  constructor(
    timetable: TimetableResponse,
    formation: TrainFormationResponse,
    stationsMeta?: Record<string, StationMeta>,
    scenarioSeed = 'SCN_IN_CLEAR',
  ) {
    this.timetable = timetable;
    if (stationsMeta) {
      for (const [code, meta] of Object.entries(stationsMeta)) {
        this.stationNamesByCode[code] = meta.name;
      }
    }

    // 1. Build coach array directly from train composition
    const catCounters = new Map<string, number>();
    formation.vehicles.forEach((v, idx) => {
      const cat = normalizeCoachCategory(v.role, v.assetId);
      const meta = COACH_META[cat];
      const nextNum = (catCounters.get(meta.prefix) ?? 0) + 1;
      catCounters.set(meta.prefix, nextNum);
      const coachNumber = cat === 'LOCOMOTIVE' ? 'LOCO' : cat === 'PANTRY_CAR' ? 'PC' : `${meta.prefix}${nextNum}`;
      const totalCap = meta.passengerBearing ? meta.seatedCapacity + meta.standingCapacity : 0;
      const slots: number[] = [];
      for (let s = totalCap; s >= 1; s--) slots.push(s);
      this.coaches.push({
        coachIndex: idx,
        coachNumber,
        category: cat,
        label: meta.label,
        passengerBearing: meta.passengerBearing,
        seatedCapacity: meta.seatedCapacity,
        standingCapacity: meta.standingCapacity,
        totalCapacity: totalCap,
        occupiedCount: 0,
        availableSeats: totalCap,
        occupancyPct: 0,
        boardedAtStop: 0,
        alightedAtStop: 0,
        passengers: [],
        freeSeatSlots: slots,
      });
      this.totalCapacity += totalCap;
    });

    // 2. Generate deterministic station-to-station passenger demand across the route
    const r = createSeededRng(`${timetable.trainNumber}|${scenarioSeed}|${timetable.stops.map((s) => s.stationCode).join(',')}`);
    const stops = timetable.stops;
    const passengerCategories = [...new Set(this.coaches.filter((c) => c.passengerBearing).map((c) => c.category))];
    const fallbackCategories: CoachCategory[] = passengerCategories.length > 0 ? passengerCategories : ['GENERAL'];

    const stationImportance = (idx: number): number => {
      const st = stops[idx];
      const code = st.stationCode;
      const pfs = stationsMeta?.[code]?.platformCount ?? 2;
      let weight = 0.55 + Math.min(1.1, pfs * 0.14);
      if (MAJOR_HUBS.has(code)) weight += 0.65;
      if (idx === 0 || idx === stops.length - 1) weight += 0.85;
      const hour = parseHhMmHour(st.departure ?? st.arrival);
      if ((hour >= 6 && hour <= 10) || (hour >= 17 && hour <= 21)) weight *= 1.18;
      if (hour >= 0 && hour <= 4) weight *= 0.68;
      return weight;
    };

    const nameFactor = /shatabdi|rajdhani|vande|superfast|sf|express/i.test(timetable.officialName) ? 1.12 : 0.92;
    const perCoachAvg = Math.max(45, this.totalCapacity / Math.max(1, this.coaches.filter((c) => c.passengerBearing).length));
    const scaleToConsist = Math.max(0.45, Math.min(1.6, this.totalCapacity / Math.max(1, stops.length * perCoachAvg * 0.48)));

    let paxSeq = 0;
    for (let b = 0; b < stops.length - 1; b++) {
      const bWeight = stationImportance(b);
      let stationTotal = 0;
      for (let d = b + 1; d < stops.length; d++) {
        const dWeight = stationImportance(d);
        const legSpan = (d - b) / Math.max(1, stops.length - 1 - b);
        const longTripBias = 0.65 + 0.6 * legSpan;
        const baseDemand = 18 * bWeight * dWeight * longTripBias * nameFactor * scaleToConsist;
        const count = Math.max(2, Math.round(baseDemand * (0.72 + r() * 0.56)));
        stationTotal += count;
        for (let k = 0; k < count; k++) {
          paxSeq++;
          const preferredCategory = fallbackCategories[Math.floor(r() * fallbackCategories.length)];
          this.passengers.push({
            id: `PAX-${timetable.trainNumber}-S${String(b + 1).padStart(2, '0')}-${String(paxSeq).padStart(4, '0')}`,
            boardingIndex: b,
            boardingCode: stops[b].stationCode,
            destinationIndex: d,
            destinationCode: stops[d].stationCode,
            preferredCategory,
            assignedCoachIndex: null,
            coachNumber: null,
            seatNumber: null,
            status: 'WAITING',
          });
        }
      }
      this.stationHistory.push({
        stopIndex: b,
        stationCode: stops[b].stationCode,
        stationName: this.resolveStationName(stops[b].stationCode),
        waitingDemand: stationTotal,
        boarded: 0,
        alighted: 0,
        onboardAfter: 0,
        leftBehind: 0,
      });
    }

    // Final destination summary entry (zero boarding demand, all onboard alight)
    if (stops.length > 0) {
      const last = stops.length - 1;
      this.stationHistory.push({
        stopIndex: last,
        stationCode: stops[last].stationCode,
        stationName: this.resolveStationName(stops[last].stationCode),
        waitingDemand: 0,
        boarded: 0,
        alighted: 0,
        onboardAfter: 0,
        leftBehind: 0,
      });
    }

    // 3. Initialize at origin station (stopIndex = 0) with initial settled passengers + live remaining platform boarding
    this.beginStationExchange(0, true);
  }

  private resolveStationName(code: string): string {
    return this.stationNamesByCode[code] ?? code;
  }

  public getOnboardCount(): number {
    return this.totalBoarded - this.totalAlighted;
  }

  public getWaitingAtStop(stopIndex: number): number {
    let n = 0;
    for (const p of this.passengers) {
      if (p.status === 'WAITING' && p.boardingIndex === stopIndex) n++;
    }
    return n;
  }

  public getTotalUpcomingWaiting(): number {
    let n = 0;
    for (const p of this.passengers) {
      if (p.status === 'WAITING') n++;
    }
    return n;
  }

  public getTotalLeftBehind(): number {
    let n = 0;
    for (const p of this.passengers) {
      if (p.status === 'LEFT_BEHIND') n++;
    }
    return n;
  }

  private resetCoachStopCounters(): void {
    for (const c of this.coaches) {
      c.boardedAtStop = 0;
      c.alightedAtStop = 0;
    }
  }

  private findEligibleCoach(preferred: CoachCategory): CoachState | null {
    // 1. Exact preferred category with lowest fill ratio first so crowds distribute evenly
    const sameCat = this.coaches
      .filter((c) => c.passengerBearing && c.category === preferred && c.occupiedCount < c.totalCapacity)
      .sort((a, b) => a.occupiedCount / a.totalCapacity - b.occupiedCount / b.totalCapacity);
    if (sameCat.length > 0) return sameCat[0];

    // 2. Fallback to any passenger-bearing coach with spare capacity (never Loco / Pantry / Guard Van)
    const anyAvailable = this.coaches
      .filter((c) => c.passengerBearing && c.occupiedCount < c.totalCapacity)
      .sort((a, b) => a.occupiedCount / a.totalCapacity - b.occupiedCount / b.totalCapacity);
    return anyAvailable.length > 0 ? anyAvailable[0] : null;
  }

  private seatPassengerInCoach(p: PassengerRecord, coach: CoachState): void {
    const slot = coach.freeSeatSlots.pop() ?? coach.occupiedCount + 1;
    const seatLabel = slot > coach.seatedCapacity ? `ST-${slot - coach.seatedCapacity}` : String(slot);
    p.assignedCoachIndex = coach.coachIndex;
    p.coachNumber = coach.coachNumber;
    p.seatNumber = `${coach.coachNumber}-${seatLabel}`;
    p.status = 'BOARDED';
    coach.passengers.push(p);
    coach.occupiedCount = coach.passengers.length;
    coach.availableSeats = Math.max(0, coach.totalCapacity - coach.occupiedCount);
    coach.occupancyPct = coach.totalCapacity > 0 ? Math.round((coach.occupiedCount / coach.totalCapacity) * 100) : 0;
    coach.boardedAtStop++;
    this.totalBoarded++;
    this.metrics.successfulBoardings++;
  }

  private alightPassengerFromCoach(p: PassengerRecord): void {
    if (p.assignedCoachIndex !== null) {
      const coach = this.coaches[p.assignedCoachIndex];
      if (coach) {
        const idx = coach.passengers.indexOf(p);
        if (idx >= 0) coach.passengers.splice(idx, 1);
        const parsedSlot = p.seatNumber ? Number(p.seatNumber.split('-').pop()) : NaN;
        if (Number.isFinite(parsedSlot) && parsedSlot >= 1 && parsedSlot <= coach.totalCapacity) {
          coach.freeSeatSlots.push(parsedSlot);
        }
        coach.occupiedCount = coach.passengers.length;
        coach.availableSeats = Math.max(0, coach.totalCapacity - coach.occupiedCount);
        coach.occupancyPct = coach.totalCapacity > 0 ? Math.round((coach.occupiedCount / coach.totalCapacity) * 100) : 0;
        coach.alightedAtStop++;
      }
    }
    p.status = 'ALIGHTED';
    this.totalAlighted++;
    this.metrics.successfulAlightings++;
  }

  /** Transition all newly boarded passengers into TRAVELLING state when train departs a station. */
  public markDeparting(): void {
    for (const p of this.passengers) {
      if (p.status === 'BOARDED') p.status = 'TRAVELLING';
    }
    this.finalizeStopHistory();
    this.exchangePhase = 'IDLE';
  }

  private finalizeStopHistory(): void {
    const row = this.stationHistory[this.activeStopIndex];
    if (row && !this.exchangeFinalized) {
      row.boarded += this.boardedHere;
      row.alighted += this.alightedHere;
      row.onboardAfter = this.getOnboardCount();
      this.exchangeFinalized = true;
    }
  }

  /** Begin passenger alighting + boarding lifecycle upon stopping at `stopIndex`. */
  public beginStationExchange(stopIndex: number, isOriginPreload = false): void {
    if (stopIndex < 0 || stopIndex >= this.timetable.stops.length) return;
    if (stopIndex !== this.activeStopIndex || this.exchangeFinalized) {
      this.markDeparting();
    }
    this.resetCoachStopCounters();
    this.activeStopIndex = stopIndex;
    this.exchangeFinalized = false;
    this.alightAccum = 0;
    this.boardAccum = 0;

    const isTerminal = stopIndex >= this.timetable.stops.length - 1;
    const dueAlight = this.passengers.filter(
      (p) =>
        (p.status === 'BOARDED' || p.status === 'TRAVELLING') &&
        (p.destinationIndex === stopIndex || isTerminal || (p.destinationIndex < stopIndex && this.skippedStops.has(p.destinationIndex))),
    );
    const waitingHere = this.passengers.filter(
      (p) => p.status === 'WAITING' && p.boardingIndex === stopIndex && p.destinationIndex > stopIndex,
    );

    this.plannedAlighting = dueAlight.length;
    this.alightedHere = 0;
    this.plannedBoarding = waitingHere.length;
    this.boardedHere = 0;
    this.initialBoardingQueue = waitingHere.length;

    // Origin preloads ~72% of origin passengers so train isn't empty on spawn while still animating ~12s live platform boarding
    if (isOriginPreload && stopIndex === 0 && waitingHere.length > 0) {
      const preloadTarget = Math.floor(waitingHere.length * 0.72);
      for (let i = 0; i < preloadTarget; i++) {
        const p = waitingHere[i];
        const coach = this.findEligibleCoach(p.preferredCategory);
        if (coach) {
          this.seatPassengerInCoach(p, coach);
          this.boardedHere++;
        } else {
          p.status = 'LEFT_BEHIND';
          this.metrics.capacityDenials++;
          const row = this.stationHistory[stopIndex];
          if (row) row.leftBehind++;
        }
      }
      this.initialBoardingQueue = Math.max(0, waitingHere.length - preloadTarget);
    }

    if (this.alightedHere < this.plannedAlighting) {
      this.exchangePhase = 'ALIGHTING';
    } else if (this.getWaitingAtStop(stopIndex) > 0) {
      this.exchangePhase = 'BOARDING';
    } else {
      this.exchangePhase = 'COMPLETED';
      this.finalizeStopHistory();
    }
  }

  /**
   * Step ongoing alighting/boarding transfer while doors are open & train is stationary at the platform.
   * Strictly completes alighting before boarding new passengers so freed seats are immediately reusable.
   */
  public stepExchange(dt: number, doorsOpen: boolean, isStationary: boolean, dwellHintSec = 12): void {
    if (dt <= 0) return;
    if (!doorsOpen || !isStationary) {
      if (this.exchangePhase === 'ALIGHTING' || this.exchangePhase === 'BOARDING') {
        this.metrics.handlingDelaySec += dt;
      }
      return;
    }

    const hasAlight = this.plannedAlighting > 0;
    const hasBoard = this.initialBoardingQueue > 0;

    if (this.exchangePhase === 'ALIGHTING') {
      const remaining = this.plannedAlighting - this.alightedHere;
      const targetSec = hasBoard
        ? Math.max(4.5, Math.min(6.2, dwellHintSec * 0.42))
        : Math.max(10.2, Math.min(13.5, dwellHintSec * 0.92));
      const rate = Math.max(0.4, this.plannedAlighting / targetSec);
      this.alightAccum += dt * rate;
      const stepCount = Math.min(remaining, Math.floor(this.alightAccum));
      if (stepCount > 0) {
        this.alightAccum -= stepCount;
        const isTerminal = this.activeStopIndex >= this.timetable.stops.length - 1;
        let done = 0;
        for (const p of this.passengers) {
          if (done >= stepCount) break;
          if (
            (p.status === 'BOARDED' || p.status === 'TRAVELLING') &&
            (p.destinationIndex === this.activeStopIndex || isTerminal || (p.destinationIndex < this.activeStopIndex && this.skippedStops.has(p.destinationIndex)))
          ) {
            this.alightPassengerFromCoach(p);
            this.alightedHere++;
            done++;
          }
        }
      }
      if (this.alightedHere >= this.plannedAlighting) {
        this.exchangePhase = this.getWaitingAtStop(this.activeStopIndex) > 0 ? 'BOARDING' : 'COMPLETED';
        if (this.exchangePhase === 'COMPLETED') this.finalizeStopHistory();
      }
    } else if (this.exchangePhase === 'BOARDING') {
      const waitingNow = this.passengers.filter(
        (p) => p.status === 'WAITING' && p.boardingIndex === this.activeStopIndex && p.destinationIndex > this.activeStopIndex,
      );
      if (waitingNow.length === 0) {
        this.exchangePhase = 'COMPLETED';
        this.finalizeStopHistory();
        return;
      }
      const targetSec = hasAlight
        ? Math.max(5.5, Math.min(8.0, dwellHintSec * 0.5))
        : Math.max(10.2, Math.min(13.5, dwellHintSec * 0.92));
      const rate = Math.max(0.4, this.initialBoardingQueue / targetSec);
      this.boardAccum += dt * rate;
      const stepCount = Math.min(waitingNow.length, Math.floor(this.boardAccum));
      if (stepCount > 0) {
        this.boardAccum -= stepCount;
        for (let i = 0; i < stepCount; i++) {
          const p = waitingNow[i];
          const coach = this.findEligibleCoach(p.preferredCategory);
          if (coach) {
            this.seatPassengerInCoach(p, coach);
            this.boardedHere++;
          } else {
            p.status = 'LEFT_BEHIND';
            this.metrics.capacityDenials++;
            const row = this.stationHistory[this.activeStopIndex];
            if (row) row.leftBehind++;
          }
        }
      }
      if (this.getWaitingAtStop(this.activeStopIndex) === 0) {
        this.exchangePhase = 'COMPLETED';
        this.finalizeStopHistory();
      }
    }
  }

  /** Handle premature manual door closure during active alighting/boarding. */
  public handlePrematureDoorClose(): boolean {
    if (this.exchangePhase !== 'ALIGHTING' && this.exchangePhase !== 'BOARDING') return false;
    this.metrics.doorViolations++;
    return true;
  }

  /** Handle premature train departure while passenger exchange was not finished. */
  public handleEarlyDeparture(): boolean {
    if (this.exchangePhase === 'COMPLETED' || this.exchangePhase === 'IDLE') {
      this.markDeparting();
      return false;
    }
    this.metrics.earlyDepartures++;
    let leftCount = 0;
    for (const p of this.passengers) {
      if (p.status === 'WAITING' && p.boardingIndex === this.activeStopIndex) {
        p.status = 'LEFT_BEHIND';
        this.metrics.capacityDenials++;
        leftCount++;
      }
    }
    const row = this.stationHistory[this.activeStopIndex];
    if (row) row.leftBehind += leftCount;
    this.finalizeStopHistory();
    this.markDeparting();
    return true;
  }

  /** Handle skipped intermediate station (> 500 m beyond stop without stopping). */
  public handleStationSkipped(stopIndex: number): void {
    this.skippedStops.add(stopIndex);
    let leftCount = 0;
    for (const p of this.passengers) {
      if (p.status === 'WAITING' && p.boardingIndex === stopIndex) {
        p.status = 'LEFT_BEHIND';
        this.metrics.capacityDenials++;
        leftCount++;
      }
    }
    this.metrics.earlyDepartures++;
    const row = this.stationHistory[stopIndex];
    if (row) {
      row.leftBehind += leftCount;
      row.onboardAfter = this.getOnboardCount();
    }
  }

  /** Flush any remaining transfer immediately when station dwell timer reaches zero safely. */
  public flushCurrentStation(): void {
    const isTerminal = this.activeStopIndex >= this.timetable.stops.length - 1;
    for (const p of this.passengers) {
      if (
        (p.status === 'BOARDED' || p.status === 'TRAVELLING') &&
        (p.destinationIndex === this.activeStopIndex || isTerminal || (p.destinationIndex < this.activeStopIndex && this.skippedStops.has(p.destinationIndex)))
      ) {
        this.alightPassengerFromCoach(p);
        this.alightedHere++;
      }
    }
    for (const p of this.passengers) {
      if (p.status === 'WAITING' && p.boardingIndex === this.activeStopIndex && p.destinationIndex > this.activeStopIndex) {
        const coach = this.findEligibleCoach(p.preferredCategory);
        if (coach) {
          this.seatPassengerInCoach(p, coach);
          this.boardedHere++;
        } else {
          p.status = 'LEFT_BEHIND';
          this.metrics.capacityDenials++;
          const row = this.stationHistory[this.activeStopIndex];
          if (row) row.leftBehind++;
        }
      }
    }
    this.exchangePhase = 'COMPLETED';
    this.finalizeStopHistory();
    this.markDeparting();
  }

  public isExchangeInProgress(): boolean {
    return this.exchangePhase === 'ALIGHTING' || this.exchangePhase === 'BOARDING';
  }

  public getSnapshot(): PassengerHudSnapshot {
    const onboard = this.getOnboardCount();
    const st = this.timetable.stops[this.activeStopIndex];
    const code = st?.stationCode ?? '';
    return {
      totalBoarded: this.totalBoarded,
      onboardCount: onboard,
      totalAlighted: this.totalAlighted,
      waitingAtCurrentStation: this.getWaitingAtStop(this.activeStopIndex),
      totalUpcomingWaiting: this.getTotalUpcomingWaiting(),
      totalLeftBehind: this.getTotalLeftBehind(),
      totalCapacity: this.totalCapacity,
      remainingCapacity: Math.max(0, this.totalCapacity - onboard),
      occupancyPct: this.totalCapacity > 0 ? Math.round((onboard / this.totalCapacity) * 100) : 0,
      activeStopIndex: this.activeStopIndex,
      stationCode: code,
      stationName: this.resolveStationName(code),
      exchangePhase: this.exchangePhase,
      plannedAlighting: this.plannedAlighting,
      alightedHere: this.alightedHere,
      alightingProgressPct: this.plannedAlighting > 0 ? Math.min(100, Math.round((this.alightedHere / this.plannedAlighting) * 100)) : 100,
      plannedBoarding: this.plannedBoarding,
      boardedHere: this.boardedHere,
      boardingProgressPct: this.plannedBoarding > 0 ? Math.min(100, Math.round((this.boardedHere / this.plannedBoarding) * 100)) : 100,
      coaches: this.coaches.map((c) => ({
        coachIndex: c.coachIndex,
        coachNumber: c.coachNumber,
        category: c.category,
        label: c.label,
        passengerBearing: c.passengerBearing,
        occupiedCount: c.occupiedCount,
        totalCapacity: c.totalCapacity,
        availableSeats: c.availableSeats,
        occupancyPct: c.occupancyPct,
        boardedAtStop: c.boardedAtStop,
        alightedAtStop: c.alightedAtStop,
      })),
      stationHistory: this.stationHistory.map((h) => ({ ...h })),
      metrics: { ...this.metrics },
    };
  }
}
