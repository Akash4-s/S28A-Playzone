import { validateAndNormaliseTimetable } from './timetable-validator';
import { StationRecord, TrainStopRecord } from '../../../common/types';

const MOCK_STATIONS: StationRecord[] = [
  {
    stationCode: 'NDLS',
    officialName: 'New Delhi',
    aliases: [],
    latitude: 28.64,
    longitude: 77.21,
    zone: 'NR',
    division: 'DLI',
    platformCount: 16,
    stationCategory: 'TIER_A_HERO',
    facilities: [],
    dataStatus: 'VERIFIED',
    dataSource: 'test',
    verifiedAt: null,
  },
  {
    stationCode: 'SNP',
    officialName: 'Sonipat',
    aliases: [],
    latitude: 28.99,
    longitude: 77.01,
    zone: 'NR',
    division: 'DLI',
    platformCount: 3,
    stationCategory: 'TIER_C_STANDARD',
    facilities: [],
    dataStatus: 'VERIFIED',
    dataSource: 'test',
    verifiedAt: null,
  },
  {
    stationCode: 'ASR',
    officialName: 'Amritsar Junction',
    aliases: [],
    latitude: 31.63,
    longitude: 74.86,
    zone: 'NR',
    division: 'FZR',
    platformCount: 6,
    stationCategory: 'TIER_A_HERO',
    facilities: [],
    dataStatus: 'VERIFIED',
    dataSource: 'test',
    verifiedAt: null,
  },
];

describe('Timetable Validator (Section 14.1)', () => {
  it('accepts a valid timetable and computes diff against existing stops', () => {
    const existing: TrainStopRecord[] = [
      {
        timetableVersionId: 'v1',
        sequence: 1,
        stationCode: 'NDLS',
        arrival: null,
        departure: '06:40',
        dayOffset: 0,
        distanceFromOriginKm: 0,
        haltMinutes: 0,
        isScheduledStop: true,
        platformAssignment: { value: null, status: 'UNVERIFIED' },
      },
      {
        timetableVersionId: 'v1',
        sequence: 2,
        stationCode: 'ASR',
        arrival: '14:15',
        departure: null,
        dayOffset: 0,
        distanceFromOriginKm: 448,
        haltMinutes: 0,
        isScheduledStop: true,
        platformAssignment: { value: null, status: 'UNVERIFIED' },
      },
    ];

    const result = validateAndNormaliseTimetable(
      {
        trainNumber: '12497',
        effectiveFrom: '2026-12-15',
        runningDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
        totalDistanceKm: 448,
        sourceReference: 'Official WTT extract',
        stops: [
          { sequence: 1, stationCode: 'ndls', arrival: null, departure: '06:40', distanceFromOriginKm: 0 },
          { sequence: 2, stationCode: 'SNP', arrival: '07:20', departure: '07:22', distanceFromOriginKm: 45 },
          { sequence: 3, stationCode: 'ASR', arrival: '14:15', departure: null, distanceFromOriginKm: 448 },
        ],
      },
      MOCK_STATIONS,
      existing,
    );

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.normalisedStops[0].stationCode).toBe('NDLS');
    expect(result.normalisedStops[1].haltMinutes).toBe(2);
    expect(result.diff.find((d) => d.sequence === 3)?.change).toBe('ADDED');
  });

  it('rejects missing station codes, duplicate sequences, distance regressions, impossible time order, and unsupported running days', () => {
    const result = validateAndNormaliseTimetable(
      {
        trainNumber: '12497',
        effectiveFrom: '2026-12-15',
        runningDays: ['FUNDAY'],
        totalDistanceKm: 500,
        sourceReference: 'Draft',
        stops: [
          { sequence: 1, stationCode: 'NDLS', arrival: null, departure: '08:00', distanceFromOriginKm: 0 },
          { sequence: 1, stationCode: 'UNKNOWN', arrival: '07:30', departure: '07:25', distanceFromOriginKm: 10 },
          { sequence: 2, stationCode: 'ASR', arrival: '09:00', departure: null, distanceFromOriginKm: 5 },
        ],
      },
      MOCK_STATIONS,
      [],
    );

    expect(result.valid).toBe(false);
    const codes = new Set(result.issues.map((i) => i.code));
    expect(codes.has('UNSUPPORTED_RUNNING_DAYS')).toBe(true);
    expect(codes.has('DUPLICATE_SEQUENCE')).toBe(true);
    expect(codes.has('MISSING_STATION_CODE')).toBe(true);
    expect(codes.has('IMPOSSIBLE_TIME_ORDER')).toBe(true);
    expect(codes.has('DISTANCE_REGRESSION')).toBe(true);
    expect(codes.has('UNRESOLVED_SOURCE_CONFLICT')).toBe(true);
  });

  it('supports overnight dayOffset without flagging impossible time order', () => {
    const result = validateAndNormaliseTimetable(
      {
        trainNumber: '12497',
        effectiveFrom: '2026-12-15',
        runningDays: ['MON'],
        totalDistanceKm: 448,
        sourceReference: 'Overnight test',
        stops: [
          { sequence: 1, stationCode: 'NDLS', arrival: null, departure: '23:30', dayOffset: 0, distanceFromOriginKm: 0 },
          { sequence: 2, stationCode: 'ASR', arrival: '07:05', departure: null, dayOffset: 1, distanceFromOriginKm: 448 },
        ],
      },
      MOCK_STATIONS,
      [],
    );

    expect(result.valid).toBe(true);
    expect(result.issues).toHaveLength(0);
  });
});
