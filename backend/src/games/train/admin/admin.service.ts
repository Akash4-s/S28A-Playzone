import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CacheService } from '../../../storage/cache.service';
import { DataStoreService } from '../../../storage/data-store.service';
import { RunningDay, TimetableVersionRecord } from '../../../common/types';
import {
  TimetableImportPayload,
  validateAndNormaliseTimetable,
} from './timetable-validator';

@Injectable()
export class AdminService {
  constructor(
    private readonly store: DataStoreService,
    private readonly cache: CacheService,
  ) {}

  getDashboard() {
    const pendingTrains = this.store.trains.filter((t) => t.dataStatus !== 'VERIFIED').length;
    const pendingStations = this.store.stations.filter((s) => s.dataStatus !== 'VERIFIED').length;
    const pendingTimetables = this.store.timetableVersions.filter(
      (v) => v.status !== 'PUBLISHED',
    ).length;

    return {
      counts: {
        trains: this.store.trains.length,
        routes: this.store.routes.length,
        stations: this.store.stations.length,
        trackEdges: this.store.railwayTracks.length,
        assets: this.store.assetLibrary.length,
        timetableVersions: this.store.timetableVersions.length,
        pendingVerification: pendingTrains + pendingStations + pendingTimetables,
      },
      storageMode: this.store.isMongoConnected() ? 'mongodb' : 'in-memory-seeded',
    };
  }

  getVerificationQueue() {
    return {
      trains: this.store.trains.filter((t) => t.dataStatus !== 'VERIFIED'),
      routes: this.store.routes.filter((r) => r.dataStatus !== 'VERIFIED'),
      stations: this.store.stations.filter((s) => s.dataStatus !== 'VERIFIED'),
      timetableVersions: this.store.timetableVersions.filter((v) => v.status !== 'PUBLISHED'),
      formations: this.store.trainFormations.filter((f) => f.verificationStatus !== 'VERIFIED'),
    };
  }

  importTimetableDraft(payload: TimetableImportPayload) {
    const existingLatest = this.store.timetableVersions
      .filter((v) => v.trainNumber === payload.trainNumber)
      .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];

    const existingStops = existingLatest
      ? this.store.trainStops.filter((s) => s.timetableVersionId === existingLatest.timetableVersionId)
      : [];

    const validation = validateAndNormaliseTimetable(
      payload,
      this.store.stations,
      existingStops,
    );

    if (!validation.valid) {
      return {
        stage: 'VALIDATE_FAILED',
        acceptedForReview: false,
        issues: validation.issues,
        diff: validation.diff,
      };
    }

    const versionId = `tt_${payload.trainNumber}_${payload.effectiveFrom.replace(/-/g, '')}_${Date.now()}`;
    const firstDep = validation.normalisedStops[0]?.departure ?? '00:00';
    const lastStop = validation.normalisedStops[validation.normalisedStops.length - 1];
    const lastArr = lastStop?.arrival ?? '00:00';
    const [depH, depM] = firstDep.split(':').map(Number);
    const [arrH, arrM] = lastArr.split(':').map(Number);
    const durationMinutes =
      (lastStop?.dayOffset ?? 0) * 1440 + (arrH * 60 + arrM) - (depH * 60 + depM);

    const newVersion: TimetableVersionRecord = {
      timetableVersionId: versionId,
      trainNumber: payload.trainNumber,
      effectiveFrom: payload.effectiveFrom,
      effectiveTo: null,
      timezone: 'Asia/Kolkata',
      runningDays: payload.runningDays.map((d) => d.toUpperCase() as RunningDay),
      totalDistanceKm: lastStop?.distanceFromOriginKm ?? 0,
      durationMinutes: Math.max(0, durationMinutes),
      status: 'PENDING_VERIFICATION',
      sourceReference: payload.sourceReference,
      publishedAt: null,
    };

    this.store.timetableVersions.push(newVersion);
    for (const stop of validation.normalisedStops) {
      this.store.trainStops.push({
        ...stop,
        timetableVersionId: versionId,
      });
    }

    return {
      stage: 'HUMAN_REVIEW',
      acceptedForReview: true,
      timetableVersion: newVersion,
      issues: validation.issues,
      diff: validation.diff,
    };
  }

  approveAndPublishTimetable(versionId: string) {
    const target = this.store.timetableVersions.find((v) => v.timetableVersionId === versionId);
    if (!target) {
      throw new NotFoundException(`Timetable version ${versionId} not found`);
    }
    if (target.status === 'PUBLISHED') {
      throw new BadRequestException(`Timetable version ${versionId} is already published`);
    }

    // Section 13.3: Never overwrite a published timetable in place; archive/close prior open version
    for (const version of this.store.timetableVersions) {
      if (
        version.trainNumber === target.trainNumber &&
        version.timetableVersionId !== target.timetableVersionId &&
        version.status === 'PUBLISHED' &&
        !version.effectiveTo
      ) {
        version.effectiveTo = target.effectiveFrom;
        version.status = 'ARCHIVED';
      }
    }

    target.status = 'PUBLISHED';
    target.publishedAt = new Date().toISOString();
    this.cache.invalidatePrefix(`timetable:${target.trainNumber}:`);
    return target;
  }

  verifyStation(stationCode: string, platformCount: number, reviewerNote?: string) {
    const station = this.store.stations.find((s) => s.stationCode === stationCode.toUpperCase());
    if (!station) {
      throw new NotFoundException(`Station ${stationCode} not found`);
    }
    if (!Number.isInteger(platformCount) || platformCount < 1) {
      throw new BadRequestException('platformCount must be a positive integer');
    }
    station.platformCount = platformCount;
    station.dataStatus = 'VERIFIED';
    station.verifiedAt = new Date().toISOString();
    if (reviewerNote) {
      station.dataSource = `${station.dataSource} | Verified: ${reviewerNote}`;
    }
    return station;
  }
}
