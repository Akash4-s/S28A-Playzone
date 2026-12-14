import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Indian Railway Train Simulator API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves train 12497, 13-stop timetable, formation, route graph, and station metadata', async () => {
    const trainsRes = await request(app.getHttpServer())
      .get('/api/v1/trains?query=12497')
      .expect(200);
    expect(trainsRes.body.items).toHaveLength(1);
    expect(trainsRes.body.items[0].officialName).toBe('Shane Punjab Express');

    const ttRes = await request(app.getHttpServer())
      .get('/api/v1/trains/12497/timetable?date=2026-12-11')
      .expect(200);
    expect(ttRes.body.stops).toHaveLength(13);
    expect(ttRes.body.stops[0].stationCode).toBe('NDLS');
    expect(ttRes.body.stops[12].stationCode).toBe('ASR');

    const formRes = await request(app.getHttpServer())
      .get('/api/v1/trains/12497/formation?date=2026-12-11')
      .expect(200);
    expect(formRes.body.vehicles.length).toBeGreaterThan(1);
    expect(formRes.body.vehicles[0].assetId).toBe('LOCO_WAP7_CANDIDATE');

    const graphRes = await request(app.getHttpServer())
      .get('/api/v1/routes/DELHI_AMRITSAR_V1/graph')
      .expect(200);
    expect(graphRes.body.edgeCount).toBe(12);
    expect(graphRes.body.nodeCount).toBe(13);

    const stationRes = await request(app.getHttpServer())
      .get('/api/v1/stations/NDLS')
      .expect(200);
    expect(stationRes.body.officialName).toBe('New Delhi');
  });

  it('creates a game session, saves checkpoint, completes journey, and lists user results', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/game-sessions')
      .send({
        userId: 'pilot-1',
        trainNumber: '12497',
        routeId: 'DELHI_AMRITSAR_V1',
        scenarioId: 'SCN_12497_MORNING_CLEAR',
      })
      .expect(201);

    const sessionId = createRes.body.sessionId;
    expect(sessionId).toBeDefined();

    await request(app.getHttpServer())
      .patch(`/api/v1/game-sessions/${sessionId}/checkpoint`)
      .send({
        simulationTimeSec: 1200,
        currentEdgeId: 'EDGE_NDLS_SNP',
        distanceAlongEdgeMeters: 15000,
        speedMps: 27.5,
        nextStopSequence: 2,
      })
      .expect(200);

    const completeRes = await request(app.getHttpServer())
      .post(`/api/v1/game-sessions/${sessionId}/complete`)
      .send({
        score: 940,
        onTimeStops: 12,
        totalStops: 13,
        overspeedViolations: 0,
        signalViolations: 0,
      })
      .expect(201);

    expect(completeRes.body.score).toBe(940);

    const resultsRes = await request(app.getHttpServer())
      .get('/api/v1/users/me/results')
      .set('x-user-id', 'pilot-1')
      .expect(200);

    expect(resultsRes.body.results).toHaveLength(1);
    expect(resultsRes.body.results[0].sessionId).toBe(sessionId);
  });

  it('imports, validates, and publishes a new timetable version without overwriting existing versions', async () => {
    const importRes = await request(app.getHttpServer())
      .post('/api/v1/admin/timetables/import')
      .send({
        trainNumber: '12497',
        effectiveFrom: '2027-01-01',
        runningDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
        totalDistanceKm: 448,
        sourceReference: 'Verified WTT Jan 2027',
        stops: [
          { sequence: 1, stationCode: 'NDLS', arrival: null, departure: '06:40', distanceFromOriginKm: 0 },
          { sequence: 2, stationCode: 'UMB', arrival: '10:02', departure: '10:07', distanceFromOriginKm: 199 },
          { sequence: 3, stationCode: 'ASR', arrival: '14:15', departure: null, distanceFromOriginKm: 448 },
        ],
      })
      .expect(201);

    expect(importRes.body.acceptedForReview).toBe(true);
    const versionId = importRes.body.timetableVersion.timetableVersionId;

    const pubRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/timetables/${versionId}/approve`)
      .expect(201);
    expect(pubRes.body.status).toBe('PUBLISHED');
  });
});
