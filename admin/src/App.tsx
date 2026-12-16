import { useCallback, useEffect, useId, useState } from 'react';
import { adminApi } from './games/train/api';
import { GameApp } from './games/train/GameApp';
import { IntroSplash } from './games/train/IntroSplash';
import { NotFoundScreen } from './games/train/RecoveryScreens';
import { navigate, parseRoute, usePath } from './shared/router';
import { DevPreview } from './platform/DevPreview';
import { GameHub } from './platform/GameHub';
import { HelpPage } from './platform/pages/Help';
import { LeaderboardPage } from './platform/pages/Leaderboard';
import { PricingPage } from './platform/pages/Pricing';
import { ProfilePage } from './platform/pages/Profile';
import { GAMES, isLocalhost } from './platform/registry';
import type {
  DashboardResponse,
  ImportTimetableResponse,
  RouteGraphResponse,
  TimetableResponse,
  VerificationQueueResponse,
} from './games/train/types';

type TabKey = 'dashboard' | 'timetable' | 'route' | 'import' | 'queue';

const SAMPLE_VALID_IMPORT = JSON.stringify(
  {
    trainNumber: '12497',
    effectiveFrom: '2027-01-15',
    runningDays: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    totalDistanceKm: 448,
    sourceReference: 'Draft WTT Verification Upload',
    stops: [
      { sequence: 1, stationCode: 'NDLS', arrival: null, departure: '06:40', distanceFromOriginKm: 0 },
      { sequence: 2, stationCode: 'SNP', arrival: '07:20', departure: '07:22', distanceFromOriginKm: 45 },
      { sequence: 3, stationCode: 'PNP', arrival: '07:50', departure: '07:52', distanceFromOriginKm: 90 },
      { sequence: 4, stationCode: 'UMB', arrival: '10:02', departure: '10:07', distanceFromOriginKm: 199 },
      { sequence: 5, stationCode: 'LDH', arrival: '11:44', departure: '11:50', distanceFromOriginKm: 312 },
      { sequence: 6, stationCode: 'JUC', arrival: '12:50', departure: '12:55', distanceFromOriginKm: 369 },
      { sequence: 7, stationCode: 'ASR', arrival: '14:15', departure: null, distanceFromOriginKm: 448 },
    ],
  },
  null,
  2,
);

const SAMPLE_INVALID_IMPORT = JSON.stringify(
  {
    trainNumber: '12497',
    effectiveFrom: '2027-01-15',
    runningDays: ['MON', 'FUNDAY'],
    totalDistanceKm: 500,
    sourceReference: 'Unverified Scraped Sheet',
    stops: [
      { sequence: 1, stationCode: 'NDLS', arrival: null, departure: '06:40', distanceFromOriginKm: 0 },
      { sequence: 1, stationCode: 'XYZ', arrival: '06:10', departure: '06:05', distanceFromOriginKm: 45 },
      { sequence: 2, stationCode: 'ASR', arrival: '14:15', departure: null, distanceFromOriginKm: 30 },
    ],
  },
  null,
  2,
);

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === 'VERIFIED' || status === 'PUBLISHED'
      ? 'badge badge-verified'
      : status === 'SIMULATED'
        ? 'badge badge-simulated'
        : 'badge badge-pending';
  return <span className={cls}>{status}</span>;
}

export function App() {
  const path = usePath();
  const route = parseRoute(path);
  const viewMode: 'GAME' | 'ADMIN' = route.kind === 'admin' ? 'ADMIN' : 'GAME';
  // Intro splash only on a fresh visit to the landing page; refreshes and deep links skip it.
  const [introDone, setIntroDoneState] = useState(() => {
    try {
      return window.sessionStorage.getItem('railverse.introDone') === '1' || window.location.pathname !== '/';
    } catch {
      return false;
    }
  });
  const setIntroDone = (v: boolean) => {
    setIntroDoneState(v);
    try { window.sessionStorage.setItem('railverse.introDone', '1'); } catch { /* ignore */ }
  };
  const TABS: TabKey[] = ['dashboard', 'timetable', 'route', 'import', 'queue'];
  const activeTab: TabKey = route.kind === 'admin' && route.tab && (TABS as string[]).includes(route.tab) ? (route.tab as TabKey) : 'dashboard';
  const setActiveTab = (t: TabKey) => navigate(t === 'dashboard' ? '/admin' : `/admin/${t}`);
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [timetable, setTimetable] = useState<TimetableResponse | null>(null);
  const [routeGraph, setRouteGraph] = useState<RouteGraphResponse | null>(null);
  const [queue, setQueue] = useState<VerificationQueueResponse | null>(null);
  const [importJson, setImportJson] = useState(SAMPLE_VALID_IMPORT);
  const [importResult, setImportResult] = useState<ImportTimetableResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const importFieldId = useId();

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const [dash, tt, graph, q] = await Promise.all([
        adminApi.getDashboard(),
        adminApi.getTimetable('12497'),
        adminApi.getRouteGraph('DELHI_AMRITSAR_V1'),
        adminApi.getVerificationQueue(),
      ]);
      setDashboard(dash);
      setTimetable(tt);
      setRouteGraph(graph);
      setQueue(q);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    if (viewMode === 'ADMIN') {
      void refreshAll();
    }
  }, [refreshAll, viewMode]);

  if (route.kind === 'admin' && route.tab && !(TABS as string[]).includes(route.tab)) {
    return <NotFoundScreen path={path} onHome={() => navigate('/')} />;
  }

  const devGame = GAMES.find((g) => g.status !== 'AVAILABLE' && g.route === path);
  if (devGame) {
    return isLocalhost() ? <DevPreview game={devGame} /> : <NotFoundScreen path={path} onHome={() => navigate('/')} />;
  }

  if (route.kind === 'pz') {
    return route.page === 'profile' ? <ProfilePage /> : route.page === 'pricing' ? <PricingPage /> : route.page === 'leaderboard' ? <LeaderboardPage /> : <HelpPage />;
  }

  if (route.kind === 'hub') {
    return (
      <>
        <GameHub />
        {!introDone && <IntroSplash onComplete={() => setIntroDone(true)} />}
      </>
    );
  }

  if (viewMode === 'GAME') {
    return (
      <>
        <GameApp onOpenAdmin={() => navigate('/admin')} introDone={introDone} />
        {!introDone && <IntroSplash onComplete={() => setIntroDone(true)} />}
      </>
    );
  }

  async function handleImportSubmit() {
    setError(null);
    setNotice(null);
    try {
      const parsed = JSON.parse(importJson);
      const res = await adminApi.importTimetable(parsed);
      setImportResult(res);
      if (res.acceptedForReview) {
        setNotice(
          `Draft ${res.timetableVersion?.timetableVersionId} validated and queued for human review.`,
        );
        await refreshAll();
      }
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleApproveVersion(versionId: string) {
    setError(null);
    setNotice(null);
    try {
      await adminApi.approveTimetable(versionId);
      setNotice(`Published timetable version ${versionId}.`);
      await refreshAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleVerifyStation(stationCode: string) {
    setError(null);
    setNotice(null);
    try {
      await adminApi.verifyStation(stationCode, 4);
      setNotice(`Marked station ${stationCode} as VERIFIED (placeholder platformCount=4).`);
      await refreshAll();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="layout">
      <header className="header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <img
            src="/images/railverse-logo-sm.jpg"
            alt="RAILVERSE INDIA"
            style={{
              height: '44px',
              width: 'auto',
              aspectRatio: '2 / 1',
              objectFit: 'contain',
              borderRadius: '8px',
              flex: 'none',
            }}
          />
          <div>
            <h1>RAILVERSE INDIA — Content &amp; Verification Admin</h1>
            <p className="subtitle">
              The Ultimate Indian Railway Simulator • Corridor: New Delhi (NDLS) → Amritsar (ASR)
            </p>
          </div>
        </div>
        <div className="btn-row" style={{ marginBottom: 0 }}>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/')}>
            ← Back to 3D Train Simulator Game
          </button>
          <button type="button" className="btn" onClick={() => void refreshAll()}>
            Refresh Data
          </button>
        </div>
      </header>

      <div className="banner banner-warn" role="status">
        <strong>Simulation Honesty Boundary:</strong> Candidate timetables, station platform
        counts, and simplified block signals remain flagged <code>PENDING_VERIFICATION</code> /{' '}
        <code>UNVERIFIED</code> / <code>SIMULATED</code> until verified against authorised sources.
      </div>

      {error && (
        <div className="banner banner-err" role="alert">
          <strong>Backend Connection / Request Error:</strong> {error}. Ensure the NestJS backend
          is running and reachable by the Vite proxy.
        </div>
      )}

      {notice && (
        <div className="banner banner-ok" role="status">
          {notice}
        </div>
      )}

      <nav className="tablist" role="tablist" aria-label="Admin sections">
        {(
          [
            ['dashboard', 'Dashboard'],
            ['timetable', 'Train 12497 Timetable'],
            ['route', 'Route & Track Graph'],
            ['import', 'Timetable Import & Validation'],
            ['queue', 'Verification Queue'],
          ] as Array<[TabKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            className="tab-btn"
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main>
        {activeTab === 'dashboard' && dashboard && (
          <section className="panel" aria-label="System overview">
            <h2>Dataset & Verification Summary</h2>
            <div className="card-grid">
              <div className="card">
                <div className="card-label">Trains</div>
                <div className="card-value">{dashboard.counts.trains}</div>
              </div>
              <div className="card">
                <div className="card-label">Routes</div>
                <div className="card-value">{dashboard.counts.routes}</div>
              </div>
              <div className="card">
                <div className="card-label">Stations</div>
                <div className="card-value">{dashboard.counts.stations}</div>
              </div>
              <div className="card">
                <div className="card-label">Track Edges</div>
                <div className="card-value">{dashboard.counts.trackEdges}</div>
              </div>
              <div className="card">
                <div className="card-label">Assets</div>
                <div className="card-value">{dashboard.counts.assets}</div>
              </div>
              <div className="card">
                <div className="card-label">Pending Verification</div>
                <div className="card-value">{dashboard.counts.pendingVerification}</div>
              </div>
            </div>
            <p className="subtitle">
              Active storage backend: <code>{dashboard.storageMode}</code>
            </p>
          </section>
        )}

        {activeTab === 'timetable' && timetable && (
          <section className="panel" aria-label="Candidate train timetable">
            <h2>
              {timetable.trainNumber} {timetable.officialName}{' '}
              <StatusBadge status={timetable.status} />
            </h2>
            <p className="subtitle">
              Version: <code>{timetable.datasetVersion}</code> • Effective:{' '}
              <code>{timetable.effectiveFrom}</code> • TZ: <code>{timetable.timezone}</code> •
              Distance: {timetable.totalDistanceKm} km
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Seq</th>
                    <th scope="col">Station</th>
                    <th scope="col">Arrival</th>
                    <th scope="col">Departure</th>
                    <th scope="col">Halt (min)</th>
                    <th scope="col">Distance (km)</th>
                    <th scope="col">Platform Status</th>
                  </tr>
                </thead>
                <tbody>
                  {timetable.stops.map((stop) => (
                    <tr key={stop.sequence}>
                      <td>{stop.sequence}</td>
                      <td>
                        <code>{stop.stationCode}</code>
                      </td>
                      <td>{stop.arrival ?? 'Start'}</td>
                      <td>{stop.departure ?? 'End'}</td>
                      <td>{stop.haltMinutes}</td>
                      <td>{stop.distanceFromOriginKm}</td>
                      <td>
                        <StatusBadge status={stop.platformAssignment.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'route' && routeGraph && (
          <section className="panel" aria-label="Route track graph">
            <h2>
              Corridor Track Graph: <code>{routeGraph.routeId}</code> ({routeGraph.edgeCount}{' '}
              edges / {routeGraph.nodeCount} nodes)
            </h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Edge ID</th>
                    <th scope="col">From → To</th>
                    <th scope="col">Length (m)</th>
                    <th scope="col">Max Speed (km/h)</th>
                    <th scope="col">Gradient (‰)</th>
                    <th scope="col">Confidence</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {routeGraph.edges.map((edge) => (
                    <tr key={edge.edgeId}>
                      <td>
                        <code>{edge.edgeId}</code>
                      </td>
                      <td>
                        <code>{edge.startNodeId}</code> → <code>{edge.endNodeId}</code>
                      </td>
                      <td>{edge.lengthMeters.toLocaleString()}</td>
                      <td>{edge.maxSpeedKmh}</td>
                      <td>{edge.gradientPerMille}</td>
                      <td>{edge.confidenceScore}</td>
                      <td>
                        <StatusBadge status={edge.dataStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {activeTab === 'import' && (
          <section className="panel" aria-label="Timetable import and validation">
            <h2>Timetable Import & Validation Pipeline (Section 14.1)</h2>
            <p className="subtitle">
              Workflow: UPLOAD → PARSE → NORMALISE → VALIDATE → DIFF → HUMAN REVIEW → APPROVE →
              PUBLISH VERSION
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={() => setImportJson(SAMPLE_VALID_IMPORT)}
              >
                Load Valid Draft Sample
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setImportJson(SAMPLE_INVALID_IMPORT)}
              >
                Load Invalid Sample (Test Validation)
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleImportSubmit()}
              >
                Run Parse, Validate & Diff
              </button>
            </div>
            <label htmlFor={importFieldId} className="subtitle">
              Timetable Draft Payload (JSON)
            </label>
            <textarea
              id={importFieldId}
              className="json-input"
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
            />

            {importResult && (
              <div>
                <h3>
                  Validation Stage: <code>{importResult.stage}</code>
                </h3>
                {importResult.issues.length > 0 && (
                  <div className="banner banner-err">
                    <strong>Validation Issues ({importResult.issues.length}):</strong>
                    <ul>
                      {importResult.issues.map((issue, idx) => (
                        <li key={idx}>
                          <code>{issue.code}</code> — {issue.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {importResult.acceptedForReview && importResult.timetableVersion && (
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        void handleApproveVersion(importResult.timetableVersion!.timetableVersionId)
                      }
                    >
                      Approve & Publish {importResult.timetableVersion.timetableVersionId}
                    </button>
                  </div>
                )}
                {importResult.diff.length > 0 && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Seq</th>
                          <th scope="col">Station</th>
                          <th scope="col">Diff Change</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importResult.diff.map((d) => (
                          <tr key={d.sequence}>
                            <td>{d.sequence}</td>
                            <td>
                              <code>{d.stationCode}</code>
                            </td>
                            <td>
                              <code>{d.change}</code>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {activeTab === 'queue' && queue && (
          <section className="panel" aria-label="Verification queue">
            <h2>Verification Queue</h2>
            <h3>Timetable Versions Pending Approval</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Version ID</th>
                    <th scope="col">Train</th>
                    <th scope="col">Effective From</th>
                    <th scope="col">Status</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.timetableVersions.map((v) => (
                    <tr key={v.timetableVersionId}>
                      <td>
                        <code>{v.timetableVersionId}</code>
                      </td>
                      <td>{v.trainNumber}</td>
                      <td>{v.effectiveFrom}</td>
                      <td>
                        <StatusBadge status={v.status} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => void handleApproveVersion(v.timetableVersionId)}
                        >
                          Approve & Publish
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <h3 style={{ marginTop: '1.25rem' }}>Stations Pending Verification</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">Official Name</th>
                    <th scope="col">Tier</th>
                    <th scope="col">Platforms</th>
                    <th scope="col">Status</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {queue.stations.map((s) => (
                    <tr key={s.stationCode}>
                      <td>
                        <code>{s.stationCode}</code>
                      </td>
                      <td>{s.officialName}</td>
                      <td>{s.stationCategory}</td>
                      <td>{s.platformCount ?? 'UNVERIFIED'}</td>
                      <td>
                        <StatusBadge status={s.dataStatus} />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn"
                          onClick={() => void handleVerifyStation(s.stationCode)}
                        >
                          Mark Verified
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
