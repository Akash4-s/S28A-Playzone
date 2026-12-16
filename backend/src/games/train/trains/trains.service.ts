import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CacheService } from '../../../storage/cache.service';
import { DataStoreService } from '../../../storage/data-store.service';
import {
  RunningDay,
  TimetableVersionRecord,
  TrainFormationRecord,
  TrainRecord,
  TrainStopRecord,
} from '../../../common/types';

const WEEKDAY_TOKENS: RunningDay[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

@Injectable()
export class TrainsService {
  constructor(
    private readonly store: DataStoreService,
    private readonly cache: CacheService,
  ) {}

  searchTrains(query?: string, page = 1, limit = 20) {
    const q = (query ?? '').trim().toLowerCase();
    const filtered = this.store.trains.filter((t) => {
      if (!q) return true;
      return (
        t.trainNumber.toLowerCase().includes(q) ||
        t.officialName.toLowerCase().includes(q) ||
        t.sourceStationCode.toLowerCase().includes(q) ||
        t.destinationStationCode.toLowerCase().includes(q)
      );
    });
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safePage = Math.max(page, 1);
    const start = (safePage - 1) * safeLimit;
    return {
      total: filtered.length,
      page: safePage,
      limit: safeLimit,
      items: filtered.slice(start, start + safeLimit),
    };
  }

  getTrainDetail(trainNumber: string): TrainRecord {
    const train = this.store.trains.find((t) => t.trainNumber === trainNumber);
    if (!train) {
      throw new NotFoundException(`Train ${trainNumber} not found`);
    }
    return train;
  }

  getEffectiveTimetable(trainNumber: string, dateStr?: string) {
    const train = this.getTrainDetail(trainNumber);
    const effectiveDate = this.normalizeDateOrToday(dateStr);
    const cacheKey = `timetable:${trainNumber}:${effectiveDate}`;
    const cached = this.cache.get<ReturnType<TrainsService['computeTimetable']>>(cacheKey);
    if (cached) return cached;

    const result = this.computeTimetable(train, effectiveDate);
    this.cache.set(cacheKey, result, 120);
    return result;
  }

  private computeTimetable(train: TrainRecord, effectiveDate: string) {
    const dayToken = this.getDayToken(effectiveDate);
    if (!train.runningDays.includes(dayToken)) {
      throw new BadRequestException(
        `Train ${train.trainNumber} does not operate on ${effectiveDate} (${dayToken})`,
      );
    }

    const candidates = this.store.timetableVersions
      .filter((v) => v.trainNumber === train.trainNumber)
      .filter((v) => v.effectiveFrom <= effectiveDate && (!v.effectiveTo || v.effectiveTo >= effectiveDate))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

    const published = candidates.find((v) => v.status === 'PUBLISHED');
    const selected: TimetableVersionRecord | undefined = published ?? candidates[0];
    if (!selected) {
      throw new NotFoundException(
        `No effective timetable found for train ${train.trainNumber} on ${effectiveDate}`,
      );
    }

    const stops: TrainStopRecord[] = this.store.trainStops
      .filter((s) => s.timetableVersionId === selected.timetableVersionId)
      .sort((a, b) => a.sequence - b.sequence);

    return {
      trainNumber: train.trainNumber,
      officialName: train.officialName,
      requestedDate: effectiveDate,
      operatingDay: dayToken,
      datasetVersion: selected.timetableVersionId,
      effectiveFrom: selected.effectiveFrom,
      timezone: selected.timezone,
      status: selected.status,
      totalDistanceKm: selected.totalDistanceKm,
      durationMinutes: selected.durationMinutes,
      sourceReference: selected.sourceReference,
      stops,
    };
  }

  getEffectiveFormation(trainNumber: string, dateStr?: string) {
    this.getTrainDetail(trainNumber);
    const effectiveDate = this.normalizeDateOrToday(dateStr);
    const candidates = this.store.trainFormations
      .filter((f) => f.trainNumber === trainNumber)
      .filter((f) => f.effectiveFrom <= effectiveDate && (!f.effectiveTo || f.effectiveTo >= effectiveDate))
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

    const formation: TrainFormationRecord | undefined = candidates[0];
    if (!formation) {
      throw new NotFoundException(
        `No train formation found for train ${trainNumber} on ${effectiveDate}`,
      );
    }

    const vehiclesWithSpecs = formation.vehicles
      .slice()
      .sort((a, b) => a.sequence - b.sequence)
      .map((v) => {
        const loco = this.store.locomotives.find((l) => l.assetId === v.assetId);
        const coach = this.store.coaches.find((c) => c.assetId === v.assetId);
        return {
          ...v,
          spec: loco ?? coach ?? null,
        };
      });

    return {
      ...formation,
      requestedDate: effectiveDate,
      vehicles: vehiclesWithSpecs,
    };
  }

  private normalizeDateOrToday(dateStr?: string): string {
    if (!dateStr) {
      return '2026-12-11';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      throw new BadRequestException(`Invalid date format '${dateStr}'. Expected YYYY-MM-DD.`);
    }
    return dateStr;
  }

  private getDayToken(dateStr: string): RunningDay {
    const parsed = new Date(`${dateStr}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid calendar date '${dateStr}'.`);
    }
    return WEEKDAY_TOKENS[parsed.getUTCDay()];
  }
}
