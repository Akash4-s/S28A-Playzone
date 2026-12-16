import { RunningDay, StationRecord, TrainStopRecord } from '../../../common/types';

export interface TimetableImportStopInput {
  sequence: number;
  stationCode: string;
  arrival: string | null;
  departure: string | null;
  dayOffset?: number;
  distanceFromOriginKm: number;
  haltMinutes?: number;
  isScheduledStop?: boolean;
  platformAssignmentValue?: string | null;
}

export interface TimetableImportPayload {
  trainNumber: string;
  effectiveFrom: string;
  runningDays: string[];
  totalDistanceKm?: number;
  sourceReference: string;
  stops: TimetableImportStopInput[];
}

export interface ValidationIssue {
  code:
    | 'MISSING_STATION_CODE'
    | 'DUPLICATE_SEQUENCE'
    | 'IMPOSSIBLE_TIME_ORDER'
    | 'DISTANCE_REGRESSION'
    | 'UNSUPPORTED_RUNNING_DAYS'
    | 'UNRESOLVED_SOURCE_CONFLICT'
    | 'INVALID_FORMAT';
  severity: 'ERROR' | 'WARNING';
  message: string;
  sequence?: number;
  stationCode?: string;
}

export interface StopDiffItem {
  sequence: number;
  stationCode: string;
  change: 'ADDED' | 'REMOVED' | 'MODIFIED' | 'UNCHANGED';
  previous?: { arrival: string | null; departure: string | null; distanceFromOriginKm: number };
  next?: { arrival: string | null; departure: string | null; distanceFromOriginKm: number };
}

const VALID_DAYS = new Set<RunningDay>(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);

function parseMinutesOfDay(hhmm: string | null): number | null {
  if (hhmm === null || hhmm === '') return null;
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return NaN;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (h < 0 || h > 23 || m < 0 || m > 59) return NaN;
  return h * 60 + m;
}

export function validateAndNormaliseTimetable(
  payload: TimetableImportPayload,
  knownStations: StationRecord[],
  existingStops: TrainStopRecord[],
): {
  issues: ValidationIssue[];
  normalisedStops: Omit<TrainStopRecord, 'timetableVersionId'>[];
  diff: StopDiffItem[];
  valid: boolean;
} {
  const issues: ValidationIssue[] = [];
  const stationCodes = new Set(knownStations.map((s) => s.stationCode.toUpperCase()));

  if (!payload.trainNumber?.trim()) {
    issues.push({
      code: 'INVALID_FORMAT',
      severity: 'ERROR',
      message: 'trainNumber is required.',
    });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.effectiveFrom || '')) {
    issues.push({
      code: 'INVALID_FORMAT',
      severity: 'ERROR',
      message: 'effectiveFrom must be YYYY-MM-DD.',
    });
  }

  if (!payload.sourceReference?.trim()) {
    issues.push({
      code: 'UNRESOLVED_SOURCE_CONFLICT',
      severity: 'ERROR',
      message: 'sourceReference is required for audit provenance.',
    });
  }

  if (!Array.isArray(payload.runningDays) || payload.runningDays.length === 0) {
    issues.push({
      code: 'UNSUPPORTED_RUNNING_DAYS',
      severity: 'ERROR',
      message: 'At least one running day (MON..SUN) is required.',
    });
  } else {
    for (const day of payload.runningDays) {
      if (!VALID_DAYS.has(day.toUpperCase() as RunningDay)) {
        issues.push({
          code: 'UNSUPPORTED_RUNNING_DAYS',
          severity: 'ERROR',
          message: `Unsupported running day token '${day}'. Expected MON..SUN.`,
        });
      }
    }
  }

  if (!Array.isArray(payload.stops) || payload.stops.length < 2) {
    issues.push({
      code: 'INVALID_FORMAT',
      severity: 'ERROR',
      message: 'At least two stops (origin and destination) are required.',
    });
    return { issues, normalisedStops: [], diff: [], valid: false };
  }

  const seenSequences = new Set<number>();
  const sortedInputs = payload.stops.slice().sort((a, b) => a.sequence - b.sequence);
  const normalisedStops: Omit<TrainStopRecord, 'timetableVersionId'>[] = [];

  let prevTimelineMin: number | null = null;
  let prevDistanceKm = -1;

  for (const rawStop of sortedInputs) {
    const code = (rawStop.stationCode || '').trim().toUpperCase();
    if (seenSequences.has(rawStop.sequence)) {
      issues.push({
        code: 'DUPLICATE_SEQUENCE',
        severity: 'ERROR',
        sequence: rawStop.sequence,
        stationCode: code,
        message: `Duplicate sequence number ${rawStop.sequence}.`,
      });
    }
    seenSequences.add(rawStop.sequence);

    if (!stationCodes.has(code)) {
      issues.push({
        code: 'MISSING_STATION_CODE',
        severity: 'ERROR',
        sequence: rawStop.sequence,
        stationCode: code,
        message: `Station code '${code}' does not exist in station master.`,
      });
    }

    if (rawStop.distanceFromOriginKm < prevDistanceKm) {
      issues.push({
        code: 'DISTANCE_REGRESSION',
        severity: 'ERROR',
        sequence: rawStop.sequence,
        stationCode: code,
        message: `Distance regression at sequence ${rawStop.sequence} (${code}): ${rawStop.distanceFromOriginKm} km < previous ${prevDistanceKm} km.`,
      });
    }
    prevDistanceKm = Math.max(prevDistanceKm, rawStop.distanceFromOriginKm);

    const dayOffset = rawStop.dayOffset ?? 0;
    const arrMin = parseMinutesOfDay(rawStop.arrival);
    const depMin = parseMinutesOfDay(rawStop.departure);

    if (Number.isNaN(arrMin) || Number.isNaN(depMin)) {
      issues.push({
        code: 'INVALID_FORMAT',
        severity: 'ERROR',
        sequence: rawStop.sequence,
        stationCode: code,
        message: `Invalid HH:MM time format at sequence ${rawStop.sequence} (${code}).`,
      });
    } else {
      const absArr = arrMin !== null ? dayOffset * 1440 + arrMin : null;
      const absDep = depMin !== null ? dayOffset * 1440 + depMin : null;

      if (absArr !== null && prevTimelineMin !== null && absArr < prevTimelineMin) {
        issues.push({
          code: 'IMPOSSIBLE_TIME_ORDER',
          severity: 'ERROR',
          sequence: rawStop.sequence,
          stationCode: code,
          message: `Arrival time at sequence ${rawStop.sequence} (${code}) precedes previous stop departure.`,
        });
      }
      if (absArr !== null && absDep !== null && absDep < absArr) {
        issues.push({
          code: 'IMPOSSIBLE_TIME_ORDER',
          severity: 'ERROR',
          sequence: rawStop.sequence,
          stationCode: code,
          message: `Departure time at sequence ${rawStop.sequence} (${code}) precedes arrival time.`,
        });
      }
      if (absDep !== null) {
        prevTimelineMin = absDep;
      } else if (absArr !== null) {
        prevTimelineMin = absArr;
      }
    }

    const haltMinutes =
      rawStop.haltMinutes ??
      (arrMin !== null && depMin !== null && !Number.isNaN(arrMin) && !Number.isNaN(depMin)
        ? Math.max(0, depMin - arrMin)
        : 0);

    normalisedStops.push({
      sequence: rawStop.sequence,
      stationCode: code,
      arrival: rawStop.arrival,
      departure: rawStop.departure,
      dayOffset,
      distanceFromOriginKm: rawStop.distanceFromOriginKm,
      haltMinutes,
      isScheduledStop: rawStop.isScheduledStop ?? true,
      platformAssignment: {
        value: rawStop.platformAssignmentValue ?? null,
        status: rawStop.platformAssignmentValue ? 'PENDING_VERIFICATION' : 'UNVERIFIED',
      },
    });
  }

  const finalDistance = normalisedStops[normalisedStops.length - 1]?.distanceFromOriginKm ?? 0;
  if (
    payload.totalDistanceKm !== undefined &&
    Math.abs(payload.totalDistanceKm - finalDistance) > 1
  ) {
    issues.push({
      code: 'UNRESOLVED_SOURCE_CONFLICT',
      severity: 'ERROR',
      message: `Declared totalDistanceKm (${payload.totalDistanceKm} km) conflicts with final stop distance (${finalDistance} km).`,
    });
  }

  const diff = computeStopsDiff(existingStops, normalisedStops);
  const valid = !issues.some((i) => i.severity === 'ERROR');
  return { issues, normalisedStops, diff, valid };
}

function computeStopsDiff(
  existing: TrainStopRecord[],
  incoming: Omit<TrainStopRecord, 'timetableVersionId'>[],
): StopDiffItem[] {
  const existingBySeq = new Map(existing.map((s) => [s.sequence, s]));
  const incomingBySeq = new Map(incoming.map((s) => [s.sequence, s]));
  const allSeqs = Array.from(new Set([...existingBySeq.keys(), ...incomingBySeq.keys()])).sort(
    (a, b) => a - b,
  );

  return allSeqs.map((seq) => {
    const prev = existingBySeq.get(seq);
    const next = incomingBySeq.get(seq);
    if (!prev && next) {
      return {
        sequence: seq,
        stationCode: next.stationCode,
        change: 'ADDED',
        next: {
          arrival: next.arrival,
          departure: next.departure,
          distanceFromOriginKm: next.distanceFromOriginKm,
        },
      };
    }
    if (prev && !next) {
      return {
        sequence: seq,
        stationCode: prev.stationCode,
        change: 'REMOVED',
        previous: {
          arrival: prev.arrival,
          departure: prev.departure,
          distanceFromOriginKm: prev.distanceFromOriginKm,
        },
      };
    }
    if (prev && next) {
      const changed =
        prev.stationCode !== next.stationCode ||
        prev.arrival !== next.arrival ||
        prev.departure !== next.departure ||
        prev.distanceFromOriginKm !== next.distanceFromOriginKm;
      return {
        sequence: seq,
        stationCode: next.stationCode,
        change: changed ? 'MODIFIED' : 'UNCHANGED',
        previous: {
          arrival: prev.arrival,
          departure: prev.departure,
          distanceFromOriginKm: prev.distanceFromOriginKm,
        },
        next: {
          arrival: next.arrival,
          departure: next.departure,
          distanceFromOriginKm: next.distanceFromOriginKm,
        },
      };
    }
    return { sequence: seq, stationCode: '', change: 'UNCHANGED' };
  });
}
