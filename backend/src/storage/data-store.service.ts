import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Db, MongoClient } from 'mongodb';
import {
  AssetLibraryRecord,
  CoachRecord,
  GameResultRecord,
  GameSessionRecord,
  JunctionRecord,
  LocomotiveRecord,
  PlatformRecord,
  RailwayTrackEdge,
  RouteRecord,
  ScenarioRecord,
  SignalRecord,
  StationRecord,
  TimetableVersionRecord,
  TrainFormationRecord,
  TrainRecord,
  TrainStopRecord,
} from '../common/types';

@Injectable()
export class DataStoreService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DataStoreService.name);
  private mongoClient: MongoClient | null = null;
  private mongoDb: Db | null = null;

  public trains: TrainRecord[] = [];
  public routes: RouteRecord[] = [];
  public stations: StationRecord[] = [];
  public platforms: PlatformRecord[] = [];
  public railwayTracks: RailwayTrackEdge[] = [];
  public timetableVersions: TimetableVersionRecord[] = [];
  public trainStops: TrainStopRecord[] = [];
  public trainFormations: TrainFormationRecord[] = [];
  public locomotives: LocomotiveRecord[] = [];
  public coaches: CoachRecord[] = [];
  public signals: SignalRecord[] = [];
  public junctions: JunctionRecord[] = [];
  public scenarios: ScenarioRecord[] = [];
  public assetLibrary: AssetLibraryRecord[] = [];
  public gameSessions: GameSessionRecord[] = [];
  public gameResults: GameResultRecord[] = [];

  async onModuleInit(): Promise<void> {
    this.loadSeedData();
    const mongoUri = process.env.MONGODB_URI;
    if (mongoUri) {
      await this.connectMongo(mongoUri);
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.mongoClient) {
      await this.mongoClient.close();
      this.mongoClient = null;
      this.mongoDb = null;
    }
  }

  public loadSeedData(): void {
    const seedDir = this.resolveSeedDir();
    this.trains = this.readSeedFile<TrainRecord[]>(seedDir, 'trains.json');
    this.routes = this.readSeedFile<RouteRecord[]>(seedDir, 'routes.json');
    this.stations = this.readSeedFile<StationRecord[]>(seedDir, 'stations.json');
    this.platforms = this.readSeedFile<PlatformRecord[]>(seedDir, 'platforms.json');
    this.railwayTracks = this.readSeedFile<RailwayTrackEdge[]>(seedDir, 'railwayTracks.json');
    this.timetableVersions = this.readSeedFile<TimetableVersionRecord[]>(seedDir, 'timetableVersions.json');
    this.trainStops = this.readSeedFile<TrainStopRecord[]>(seedDir, 'trainStops.json');
    this.trainFormations = this.readSeedFile<TrainFormationRecord[]>(seedDir, 'trainFormations.json');
    this.locomotives = this.readSeedFile<LocomotiveRecord[]>(seedDir, 'locomotives.json');
    this.coaches = this.readSeedFile<CoachRecord[]>(seedDir, 'coaches.json');
    this.signals = this.readSeedFile<SignalRecord[]>(seedDir, 'signals.json');
    this.junctions = this.readSeedFile<JunctionRecord[]>(seedDir, 'junctions.json');
    this.scenarios = this.readSeedFile<ScenarioRecord[]>(seedDir, 'scenarios.json');
    this.assetLibrary = this.readSeedFile<AssetLibraryRecord[]>(seedDir, 'assetLibrary.json');
  }

  private resolveSeedDir(): string {
    const candidates = [
      path.resolve(process.cwd(), '../data/train/seed'),
      path.resolve(process.cwd(), 'data/train/seed'),
      path.resolve(__dirname, '../../../data/train/seed'),
      path.resolve(__dirname, '../../../../data/train/seed'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(path.join(candidate, 'trains.json'))) {
        return candidate;
      }
    }
    throw new Error(`Could not locate data/train/seed directory. Checked: ${candidates.join(', ')}`);
  }

  private readSeedFile<T>(seedDir: string, filename: string): T {
    const raw = fs.readFileSync(path.join(seedDir, filename), 'utf8');
    return JSON.parse(raw) as T;
  }

  private async connectMongo(uri: string): Promise<void> {
    try {
      this.mongoClient = new MongoClient(uri);
      await this.mongoClient.connect();
      this.mongoDb = this.mongoClient.db(process.env.MONGODB_DB || 'irts');
      await this.ensureMongoIndexes(this.mongoDb);
      this.logger.log('Connected to MongoDB and ensured Section 13 indexes.');
    } catch (error) {
      this.logger.warn(`MongoDB connection unavailable, continuing with in-memory seeded store: ${(error as Error).message}`);
      this.mongoClient = null;
      this.mongoDb = null;
    }
  }

  private async ensureMongoIndexes(db: Db): Promise<void> {
    await Promise.all([
      db.collection('trains').createIndex({ trainNumber: 1 }, { unique: true }),
      db.collection('routes').createIndex({ routeId: 1 }, { unique: true }),
      db.collection('railwayTracks').createIndex({ edgeId: 1 }, { unique: true }),
      db.collection('stations').createIndex({ stationCode: 1 }, { unique: true }),
      db.collection('platforms').createIndex({ stationId: 1, platformCode: 1 }, { unique: true }),
      db.collection('timetableVersions').createIndex({ trainNumber: 1, effectiveFrom: 1 }),
      db.collection('trainStops').createIndex({ timetableVersionId: 1, sequence: 1 }, { unique: true }),
      db.collection('trainFormations').createIndex({ trainNumber: 1, effectiveFrom: 1 }),
      db.collection('locomotives').createIndex({ assetId: 1 }, { unique: true }),
      db.collection('coaches').createIndex({ assetId: 1 }, { unique: true }),
      db.collection('signals').createIndex({ signalId: 1 }, { unique: true }),
      db.collection('junctions').createIndex({ junctionId: 1 }, { unique: true }),
      db.collection('assetLibrary').createIndex({ assetId: 1 }, { unique: true }),
      db.collection('scenarios').createIndex({ scenarioId: 1 }, { unique: true }),
      db.collection('gameSessions').createIndex({ userId: 1, createdAt: -1 }),
      db.collection('gameResults').createIndex({ userId: 1, completedAt: -1 }),
    ]);
  }

  public isMongoConnected(): boolean {
    return this.mongoDb !== null;
  }
}
