import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api';
import { GameCanvas, platformFor } from './GameCanvas';
import { JourneyPlanner } from './JourneyPlanner';
import type {
  GameResultRecord,
  IndiaJourney,
  IndiaTrainItem,
  ScenarioItem,
  StationMeta,
} from '../types';

type ScreenMode = 'MENU' | 'PLAYING' | 'RESULTS';

interface GameAppProps {
  onOpenAdmin: () => void;
}

const SCENARIO_PRESETS: Array<Omit<ScenarioItem, 'startTime' | 'trainNumber' | 'routeId'>> = [
  { scenarioId: 'SCN_IN_CLEAR', title: 'Morning Clear Run', weather: 'CLEAR', trafficDensity: 'LOW', difficulty: 'STANDARD', simulatedAiTrafficCount: 4 },
  { scenarioId: 'SCN_IN_RAIN', title: 'Monsoon & Block Holds', weather: 'RAIN', trafficDensity: 'MEDIUM', difficulty: 'REALISTIC', simulatedAiTrafficCount: 8 },
];

export function GameApp({ onOpenAdmin }: GameAppProps) {
  const [screen, setScreen] = useState<ScreenMode>('MENU');
  const [error, setError] = useState<string | null>(null);

  const [board, setBoard] = useState<StationMeta | null>(null);
  const [dest, setDest] = useState<StationMeta | null>(null);
  const [selectedTrain, setSelectedTrain] = useState('');
  const [journey, setJourney] = useState<IndiaJourney | null>(null);
  const [journeyLoading, setJourneyLoading] = useState(false);
  const [selectedScenarioId, setSelectedScenarioId] = useState('SCN_IN_CLEAR');
  const [quality, setQuality] = useState<'HIGH' | 'MEDIUM' | 'LOW'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'MEDIUM' : 'HIGH',
  );
  const [results, setResults] = useState<GameResultRecord[]>([]);

  const [activeSessionId, setActiveSessionId] = useState('');
  const [lastResult, setLastResult] = useState<GameResultRecord | null>(null);
  const [launching, setLaunching] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const h = await adminApi.getUserResults('pilot-browser');
      setResults(h.results ?? []);
    } catch {
      /* history is optional */
    }
  }, []);

  // default selection: New Delhi -> Amritsar
  useEffect(() => {
    void loadHistory();
    Promise.all([adminApi.searchIndiaStations('NDLS'), adminApi.searchIndiaStations('ASR')])
      .then(([a, b]) => {
        setBoard(a.items.find((s) => s.stationCode === 'NDLS') ?? a.items[0] ?? null);
        setDest(b.items.find((s) => s.stationCode === 'ASR') ?? b.items[0] ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, [loadHistory]);

  const onTrainsLoaded = useCallback((items: IndiaTrainItem[]) => {
    setSelectedTrain((cur) => (items.some((t) => t.trainNumber === cur) ? cur : (items.find((t) => t.trainNumber === '12497') ?? items[0])?.trainNumber ?? ''));
  }, []);

  useEffect(() => {
    if (!board || !dest || !selectedTrain) {
      setJourney(null);
      return;
    }
    let live = true;
    setJourneyLoading(true);
    adminApi
      .getIndiaJourney(selectedTrain, board.stationCode, dest.stationCode)
      .then((j) => {
        if (live) {
          setJourney(j);
          setError(null);
        }
      })
      .catch((e: Error) => {
        if (live) {
          setJourney(null);
          setError(e.message);
        }
      })
      .finally(() => live && setJourneyLoading(false));
    return () => {
      live = false;
    };
  }, [board, dest, selectedTrain]);

  const activeScenario: ScenarioItem | null = journey
    ? {
        ...(SCENARIO_PRESETS.find((s) => s.scenarioId === selectedScenarioId) ?? SCENARIO_PRESETS[0]),
        trainNumber: journey.train.trainNumber,
        routeId: journey.routeId,
        startTime: journey.startTimeHhMm,
      }
    : null;

  async function handleStartJourney() {
    if (!activeScenario || !journey) return;
    setLaunching(true);
    setError(null);
    try {
      const session = await adminApi.createGameSession({
        userId: 'pilot-browser',
        trainNumber: journey.train.trainNumber,
        routeId: journey.routeId,
        scenarioId: activeScenario.scenarioId,
      });
      setActiveSessionId(session.sessionId);
      setScreen('PLAYING');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLaunching(false);
    }
  }

  if (screen === 'PLAYING' && journey && activeScenario) {
    return (
      <GameCanvas
        sessionId={activeSessionId}
        timetable={journey.timetable}
        graph={journey.graph}
        formation={journey.formation}
        scenario={activeScenario}
        stations={journey.stations}
        quality={quality}
        onExitToMenu={() => {
          setScreen('MENU');
          void loadHistory();
        }}
        onJourneyCompleted={(res) => {
          setLastResult(res);
          setScreen('RESULTS');
          void loadHistory();
        }}
      />
    );
  }

  if (screen === 'RESULTS' && lastResult) {
    return (
      <div className="game-shell">
        <div className="menu-hero">
          <div className="hero-card">
            <h1>Journey Complete — {journey ? `${journey.train.trainNumber} ${journey.train.officialName}` : 'Train'}</h1>
            <p className="brand-sub">{journey ? `${journey.boardingStation.name} (${journey.boardingStation.stationCode}) → ${journey.destinationStation.name} (${journey.destinationStation.stationCode})` : ''}</p>
            <div className="card-grid" style={{ marginTop: '1.25rem' }}>
              <div className="card">
                <div className="card-label">Final Score</div>
                <div className="card-value">{lastResult.score}</div>
              </div>
              <div className="card">
                <div className="card-label">On-Time Stops</div>
                <div className="card-value">
                  {lastResult.onTimeStops} / {lastResult.totalStops}
                </div>
              </div>
              <div className="card">
                <div className="card-label">Overspeed Violations</div>
                <div className="card-value">{lastResult.overspeedViolations}</div>
              </div>
              <div className="card">
                <div className="card-label">Signal Violations</div>
                <div className="card-value">{lastResult.signalViolations}</div>
              </div>
            </div>
            <div className="btn-row">
              <button type="button" className="play-cta" onClick={() => void handleStartJourney()}>
                Drive Again
              </button>
              <button type="button" className="btn" onClick={() => setScreen('MENU')}>
                Back to Main Menu
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="game-shell">
      <div className="menu-hero">
        <header className="menu-topbar">
          <div>
            <h1 className="brand-title">Indian Railway Train Simulator</h1>
            <p className="brand-sub">
              Choose any train across India • Board → Destination • WebGL 3D Browser Edition
            </p>
          </div>
          <div className="btn-row" style={{ marginBottom: 0 }}>
            <button type="button" className="btn" onClick={() => void loadHistory()}>
              Refresh
            </button>
            <button type="button" className="btn" onClick={onOpenAdmin}>
              Admin & Verification Panel
            </button>
          </div>
        </header>

        {error && (
          <div className="banner banner-err" role="alert">
            <strong>Data Load Notice:</strong> {error}.
          </div>
        )}

        <div className="hero-card">
          <div className="hero-grid">
            <div>
              <h2 style={{ marginTop: 0 }}>Plan Your Journey</h2>
              <JourneyPlanner
                board={board}
                dest={dest}
                selectedTrain={selectedTrain}
                onBoard={(st) => {
                  setSelectedTrain('');
                  setBoard(st);
                }}
                onDest={(st) => {
                  setSelectedTrain('');
                  setDest(st);
                }}
                onSwap={() => {
                  setSelectedTrain('');
                  setBoard(dest);
                  setDest(board);
                }}
                onSelectTrain={setSelectedTrain}
                onTrainsLoaded={onTrainsLoaded}
              />
              {journey && (
                <p className="brand-sub" style={{ marginTop: '0.7rem' }}>
                  <strong>{journey.train.trainNumber} {journey.train.officialName}</strong> • {journey.timetable.stops.length} stops •{' '}
                  {journey.timetable.totalDistanceKm} km • {journey.formation.vehicles.length}-vehicle consist
                </p>
              )}

              <h3 style={{ marginTop: '1.1rem', marginBottom: '0.4rem' }}>Select Scenario</h3>
              <div className="scenario-list">
                {SCENARIO_PRESETS.map((s) => (
                  <button
                    key={s.scenarioId}
                    type="button"
                    className={`scenario-card ${selectedScenarioId === s.scenarioId ? 'selected' : ''}`}
                    onClick={() => setSelectedScenarioId(s.scenarioId)}
                  >
                    <strong>{s.title}</strong>
                    <div className="brand-sub" style={{ fontSize: '0.82rem' }}>
                      Start: {journey?.startTimeHhMm ?? '--:--'} IST • Weather: {s.weather} • AI Traffic:{' '}
                      {s.simulatedAiTrafficCount} trains • Difficulty: {s.difficulty}
                    </div>
                  </button>
                ))}
              </div>

              <div style={{ marginTop: '1rem' }}>
                <label style={{ fontSize: '0.9rem' }}>
                  Graphics Preset:{' '}
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value as 'HIGH' | 'MEDIUM' | 'LOW')}
                    style={{ padding: '0.3rem 0.5rem', borderRadius: '0.3rem' }}
                  >
                    <option value="HIGH">High Realism</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LOW">Low (Max FPS)</option>
                  </select>
                </label>
              </div>

              <div style={{ marginTop: '1.25rem' }}>
                <button
                  type="button"
                  className="play-cta"
                  disabled={journeyLoading || launching || !journey}
                  onClick={() => void handleStartJourney()}
                >
                  {journeyLoading
                    ? 'Loading Journey...'
                    : launching
                      ? 'Starting Cab Session...'
                      : journey
                        ? `▶ PLAY NOW — Drive Train ${journey.train.trainNumber}`
                        : '▶ Select stations and a train'}
                </button>
              </div>
            </div>

            <div>
              <h3 style={{ marginTop: 0 }}>Driver Controls (Keyboard + HUD)</h3>
              <div className="controls-legend">
                <div>
                  <span className="keycap">W / S</span> Throttle Up / Down
                </div>
                <div>
                  <span className="keycap">X</span> Service Brake
                </div>
                <div>
                  <span className="keycap">Space</span> Emergency Brake
                </div>
                <div>
                  <span className="keycap">R / F / V</span> Reverser (Rev/N/Fwd)
                </div>
                <div>
                  <span className="keycap">E</span> Open / Close Doors
                </div>
                <div>
                  <span className="keycap">H</span> WAP-7 Dual Horn
                </div>
                <div>
                  <span className="keycap">L</span> Toggle Headlights
                </div>
                <div>
                  <span className="keycap">C</span> Switch Camera (4 Views)
                </div>
                <div>
                  <span className="keycap">M</span> Route Map & Timetable
                </div>
                <div>
                  <span className="keycap">Esc</span> Pause / Menu
                </div>
              </div>

              {journey && (
                <div style={{ marginTop: '1.1rem' }}>
                  <h3 style={{ marginBottom: '0.4rem' }}>Stops ({journey.timetable.stops.length})</h3>
                  <div
                    style={{
                      maxHeight: '190px',
                      overflowY: 'auto',
                      border: '1px solid #334155',
                      borderRadius: '0.45rem',
                      padding: '0.5rem',
                      fontSize: '0.84rem',
                    }}
                  >
                    {journey.timetable.stops.map((st) => (
                      <div
                        key={st.sequence}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '0.2rem 0.3rem',
                          borderBottom: '1px solid rgba(51,65,85,0.5)',
                        }}
                      >
                        <span>
                          {st.sequence}. <strong>{st.stationCode}</strong>{' '}
                          <span className="stop-pf">
                            {journey.stations[st.stationCode]?.name} • PF{' '}
                            {platformFor(journey.train.trainNumber, st.stationCode, journey.stations[st.stationCode]?.platformCount ?? 1)}/
                            {journey.stations[st.stationCode]?.platformCount ?? 1}
                          </span>
                        </span>
                        <span>{st.arrival ?? 'Start'} / {st.departure ?? 'End'}{st.dayOffset ? ` (+${st.dayOffset}d)` : ''}</span>
                        <span>{st.distanceFromOriginKm} km</span>
                      </div>
                    ))}
                  </div>
                  <p className="muted" style={{ marginTop: '0.5rem' }}>
                    Source: datameet/railways open data (CC0, c.2015-16) — timings may be outdated. Distances are estimated from station
                    coordinates. Platform counts come from Wikidata where available, otherwise they are estimated (est.) from train traffic;
                    the platform you get is simulated.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {results.length > 0 && (
          <div className="hero-card">
            <h3 style={{ marginTop: 0 }}>Recent Completed Journeys</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Train</th>
                    <th scope="col">Score</th>
                    <th scope="col">On-Time Stops</th>
                    <th scope="col">Overspeeds</th>
                    <th scope="col">SPADs</th>
                  </tr>
                </thead>
                <tbody>
                  {results.slice(0, 5).map((r) => (
                    <tr key={r.resultId}>
                      <td>{r.trainNumber}</td>
                      <td>{r.score}</td>
                      <td>
                        {r.onTimeStops}/{r.totalStops}
                      </td>
                      <td>{r.overspeedViolations}</td>
                      <td>{r.signalViolations}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
