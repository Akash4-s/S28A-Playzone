import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { adminApi } from '../api';
import { TrainAudioEngine } from './audio';
import { GameCanvas, platformFor, type InitialCabControls } from './GameCanvas';
import { Icon } from './icons';
import { JourneyPlanner } from './JourneyPlanner';
import { LobbyBackdrop } from './lobby/LobbyBackdrop';
import './lobby/lobby.css';
import type { ReverserMode } from './simulation';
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
  {
    scenarioId: 'SCN_IN_CLEAR',
    title: 'Morning Clear Run',
    weather: 'CLEAR',
    trafficDensity: 'LOW',
    difficulty: 'STANDARD',
    simulatedAiTrafficCount: 4,
  },
  {
    scenarioId: 'SCN_IN_RAIN',
    title: 'Monsoon & Block Holds',
    weather: 'RAIN',
    trafficDensity: 'MEDIUM',
    difficulty: 'REALISTIC',
    simulatedAiTrafficCount: 8,
  },
];

const ARC_CIRC = 2 * Math.PI * 30;
const ARC_SPAN = (240 / 360) * ARC_CIRC;

function parseStartSeconds(hhMm?: string): number {
  if (!hhMm) return 6 * 3600 + 40 * 60;
  const [h, m] = hhMm.split(':').map((n) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 6 * 3600 + 40 * 60;
  return h * 3600 + m * 60;
}

function formatClockHhMmSs(totalSec: number): string {
  const s = ((Math.floor(totalSec) % 86400) + 86400) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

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
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tickSec, setTickSec] = useState(0);

  // Interactive Driver Controls Preview synced directly to initial cab session state
  const [previewThrottle, setPreviewThrottle] = useState(0);
  const [previewBrake, setPreviewBrake] = useState(0.25);
  const [previewReverser, setPreviewReverser] = useState<ReverserMode>(1);
  const [previewDoors, setPreviewDoors] = useState(false);
  const [previewLights, setPreviewLights] = useState(true);
  const [previewEBrake, setPreviewEBrake] = useState(false);
  const [previewHorn, setPreviewHorn] = useState(false);
  const [muted, setMuted] = useState(false);

  const holdTimerRef = useRef<number | null>(null);
  const lobbyAudioRef = useRef<TrainAudioEngine | null>(null);

  const stopHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  useEffect(() => stopHold, [stopHold]);

  useEffect(() => {
    if (screen !== 'MENU') {
      lobbyAudioRef.current?.dispose();
      lobbyAudioRef.current = null;
      setPreviewHorn(false);
      return;
    }
    const id = window.setInterval(() => setTickSec((v) => v + 1), 1000);
    return () => {
      window.clearInterval(id);
      lobbyAudioRef.current?.dispose();
      lobbyAudioRef.current = null;
    };
  }, [screen]);

  const loadHistory = useCallback(async () => {
    try {
      const h = await adminApi.getUserResults('pilot-browser');
      setResults(h.results ?? []);
    } catch {
      /* history is optional */
    }
  }, []);

  const loadDefaultStations = useCallback(() => {
    setError(null);
    Promise.all([adminApi.searchIndiaStations('NDLS'), adminApi.searchIndiaStations('ASR')])
      .then(([a, b]) => {
        setBoard(a.items.find((s) => s.stationCode === 'NDLS') ?? a.items[0] ?? null);
        setDest(b.items.find((s) => s.stationCode === 'ASR') ?? b.items[0] ?? null);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  // Default selection: New Delhi -> Amritsar
  useEffect(() => {
    void loadHistory();
    loadDefaultStations();
  }, [loadHistory, loadDefaultStations]);

  const onTrainsLoaded = useCallback((items: IndiaTrainItem[]) => {
    setSelectedTrain((cur) =>
      items.some((t) => t.trainNumber === cur) ? cur : (items.find((t) => t.trainNumber === '12497') ?? items[0])?.trainNumber ?? '',
    );
  }, []);

  useEffect(() => {
    setTickSec(0);
    if (!board || !dest || !selectedTrain) {
      setJourney(null);
      return;
    }
    if (board.stationCode === dest.stationCode) {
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

  const activeScenarioPreset = useMemo(
    () => SCENARIO_PRESETS.find((s) => s.scenarioId === selectedScenarioId) ?? SCENARIO_PRESETS[0],
    [selectedScenarioId],
  );

  const activeScenario: ScenarioItem | null = journey
    ? {
        ...activeScenarioPreset,
        trainNumber: journey.train.trainNumber,
        routeId: journey.routeId,
        startTime: journey.startTimeHhMm,
      }
    : null;

  const initialControls: InitialCabControls = {
    throttle: previewEBrake ? 0 : previewThrottle,
    serviceBrake: previewEBrake ? 1 : previewBrake,
    reverser: previewReverser,
    doorsOpen: previewDoors,
    headlights: previewLights,
    emergencyBrake: previewEBrake,
    muted,
  };

  // Strict pre-launch validation before starting the simulation
  const validationError = useMemo(() => {
    if (!board) return 'Select a valid boarding station.';
    if (!dest) return 'Select a valid destination station.';
    if (board.stationCode === dest.stationCode) return 'Boarding and destination stations must differ.';
    if (!selectedTrain) return 'Select a train from the available corridor list.';
    if (journeyLoading) return 'Preparing route graph, signals & consist...';
    if (!journey || !journey.timetable?.stops?.length || !journey.graph?.edges?.length) {
      return 'Journey timetable or route data is not ready.';
    }
    if (!activeScenario) return 'Select a simulation scenario.';
    return null;
  }, [board, dest, selectedTrain, journeyLoading, journey, activeScenario]);

  async function handleStartJourney() {
    if (validationError || !activeScenario || !journey) {
      if (validationError) setError(validationError);
      return;
    }
    stopHold();
    lobbyAudioRef.current?.setHorn(false);
    setPreviewHorn(false);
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

  const startHoldThrottle = () => {
    if (previewEBrake) return;
    stopHold();
    setPreviewThrottle((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
    holdTimerRef.current = window.setInterval(() => {
      setPreviewThrottle((v) => Math.min(1, Number((v + 0.02).toFixed(2))));
    }, 45);
  };

  const startHoldBrake = () => {
    stopHold();
    setPreviewBrake((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
    holdTimerRef.current = window.setInterval(() => {
      setPreviewBrake((v) => Math.min(1, Number((v + 0.02).toFixed(2))));
    }, 45);
  };

  const handleHornDown = () => {
    setPreviewHorn(true);
    if (!lobbyAudioRef.current) lobbyAudioRef.current = new TrainAudioEngine();
    lobbyAudioRef.current.muted = muted;
    lobbyAudioRef.current.ensureStarted();
    lobbyAudioRef.current.setHorn(true);
  };

  const handleHornUp = () => {
    setPreviewHorn(false);
    lobbyAudioRef.current?.setHorn(false);
  };

  const handleToggleMute = () => {
    setMuted((m) => {
      const next = !m;
      if (lobbyAudioRef.current) lobbyAudioRef.current.muted = next;
      return next;
    });
  };

  const handleToggleEBrake = () => {
    setPreviewEBrake((cur) => {
      const next = !cur;
      if (next) {
        setPreviewThrottle(0);
        setPreviewBrake(1);
      } else {
        setPreviewBrake(0);
      }
      return next;
    });
  };

  const handleResetLobby = () => {
    stopHold();
    setSelectedTrain('');
    setSelectedScenarioId('SCN_IN_CLEAR');
    setPreviewThrottle(0);
    setPreviewBrake(0.25);
    setPreviewReverser(1);
    setPreviewDoors(false);
    setPreviewLights(true);
    setPreviewEBrake(false);
    setSettingsOpen(false);
    loadDefaultStations();
  };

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
        initialControls={initialControls}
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

  const thrPct = previewEBrake ? 0 : Math.round(previewThrottle * 100);
  const brkPct = previewEBrake ? 100 : Math.round(previewBrake * 100);
  const bpBar = previewEBrake ? 0.0 : Math.max(2.6, 5.0 - previewBrake * 2.4);
  const simClockText = `${formatClockHhMmSs(parseStartSeconds(journey?.startTimeHhMm) + tickSec)} IST`;
  const simDateText = (() => {
    const raw = journey?.timetable.requestedDate ?? '2026-12-11';
    const d = new Date(`${raw}T00:00:00`);
    return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  })();

  const statusInfo = previewEBrake
    ? { label: 'E-BRAKE ACTIVE', cls: 'bad' }
    : validationError
      ? { label: journeyLoading ? 'LOADING ROUTE' : 'SETUP NEEDED', cls: 'warn' }
      : previewDoors
        ? { label: 'READY · DOORS OPEN', cls: 'idle' }
        : { label: 'READY · DOORS CLOSED', cls: '' };

  if (screen === 'RESULTS' && lastResult) {
    return (
      <div className="lb-root">
        <LobbyBackdrop
          trainNumber={journey?.train.trainNumber ?? '12497'}
          trainName={journey?.train.officialName ?? 'Express'}
          weather={activeScenarioPreset.weather}
          headlights={previewLights}
          reverser={previewReverser}
          quality={quality}
        />
        <div className="lb-scrim" aria-hidden="true" />
        <div className="lb-shell lb-results-wrap">
          <section className="lb-card lb-results-card" aria-label="Journey Results">
            <div className="lb-panel-head">
              <div className="lb-panel-title">
                <span className="lb-panel-ico">
                  <Icon name="check" size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>
                    Journey Complete — {journey ? `${journey.train.trainNumber} ${journey.train.officialName}` : `Train ${lastResult.trainNumber}`}
                  </h2>
                  <small style={{ color: '#cbd5e1' }}>
                    {journey
                      ? `${journey.boardingStation.name} (${journey.boardingStation.stationCode}) → ${journey.destinationStation.name} (${journey.destinationStation.stationCode})`
                      : 'Completed simulation run'}
                  </small>
                </div>
              </div>
            </div>

            <div className="lb-stat-grid">
              <div className="lb-stat-box">
                <small>Final Score</small>
                <strong>{lastResult.score}</strong>
              </div>
              <div className="lb-stat-box">
                <small>On-Time Stops</small>
                <strong>
                  {lastResult.onTimeStops} / {lastResult.totalStops}
                </strong>
              </div>
              <div className="lb-stat-box">
                <small>Overspeeds</small>
                <strong>{lastResult.overspeedViolations}</strong>
              </div>
              <div className="lb-stat-box">
                <small>SPADs</small>
                <strong>{lastResult.signalViolations}</strong>
              </div>
            </div>

            <div className="lb-hdr-actions" style={{ marginLeft: 0, justifyContent: 'flex-end' }}>
              <button type="button" className="lb-pop-action" onClick={() => setScreen('MENU')}>
                <Icon name="station" size={18} />
                <span>Back to Lobby</span>
              </button>
              <button type="button" className="lb-play-btn" onClick={() => void handleStartJourney()}>
                <span className="lb-play-copy">
                  <strong>Drive Again</strong>
                  <small>Relaunch Train {lastResult.trainNumber}</small>
                </span>
                <Icon name="play" size={18} />
              </button>
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="lb-root">
      <LobbyBackdrop
        trainNumber={journey?.train.trainNumber ?? selectedTrain ?? '12497'}
        trainName={journey?.train.officialName ?? 'Shan-e-Punjab Express'}
        weather={activeScenarioPreset.weather}
        headlights={previewLights}
        reverser={previewReverser}
        quality={quality}
      />
      <div className="lb-scrim" aria-hidden="true" />

      <div className="lb-shell">
        {/* 1. COMPACT GLASS HEADER */}
        <header className="lb-header">
          <div className="lb-brand">
            <span className="lb-brand-badge">
              <Icon name="train" size={20} />
            </span>
            <div>
              <h1 className="lb-brand-title">Indian Railway Train Simulator</h1>
              <span className="lb-brand-sub">WebGL 3D Cab &amp; Corridor Edition</span>
            </div>
          </div>

          <div className="lb-hcell grow">
            <Icon name="pin" size={18} />
            <div>
              <strong>
                {journey ? `${journey.train.trainNumber} ${journey.train.officialName}` : selectedTrain ? `Train ${selectedTrain}` : 'Select Train'}
              </strong>
              <small>
                {board && dest ? `${board.name} (${board.stationCode}) → ${dest.name} (${dest.stationCode})` : 'Choose boarding & destination'}
              </small>
            </div>
          </div>

          <div className="lb-hcell hide-sm">
            <Icon name="clock" size={18} />
            <div>
              <strong>{simClockText}</strong>
              <small>{simDateText}</small>
            </div>
          </div>

          <div className="lb-hcell hide-md last">
            <Icon name="signal" size={18} />
            <div>
              <strong>{journey ? `${journey.timetable.totalDistanceKm} km · ${journey.timetable.stops.length} halts` : 'Standby'}</strong>
              <small className={`lb-status-pill ${statusInfo.cls}`}>Status: {statusInfo.label}</small>
            </div>
          </div>

          <div className="lb-hdr-actions">
            <button
              type="button"
              className={`lb-icon-btn ${muted ? '' : 'on'}`}
              onClick={handleToggleMute}
              title={muted ? 'Unmute Cab & Horn Audio' : 'Mute Cab & Horn Audio'}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            >
              <Icon name={muted ? 'mute' : 'volume'} size={18} />
            </button>

            <button
              type="button"
              className="lb-icon-btn"
              onClick={onOpenAdmin}
              title="Open Verification & Admin Console"
              aria-label="Open Verification and Admin Console"
            >
              <Icon name="gamepad" size={18} />
            </button>

            <div className="lb-pop-wrap">
              <button
                type="button"
                className={`lb-icon-btn ${settingsOpen ? 'on' : ''}`}
                onClick={() => setSettingsOpen((v) => !v)}
                title="Simulator Settings & Shortcuts"
                aria-label="Simulator settings"
                aria-expanded={settingsOpen}
              >
                <Icon name="settings" size={18} />
              </button>

              {settingsOpen && (
                <div className="lb-settings-pop" role="dialog" aria-label="Simulator Settings">
                  <div className="lb-pop-head">
                    <span>Simulator Settings</span>
                    <button type="button" className="lb-pop-close" onClick={() => setSettingsOpen(false)} aria-label="Close settings">
                      <Icon name="close" size={15} />
                    </button>
                  </div>

                  <div className="lb-pop-label">Graphics Preset</div>
                  <div className="lb-seg">
                    {(['HIGH', 'MEDIUM', 'LOW'] as const).map((q) => (
                      <button key={q} type="button" className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                        {q === 'HIGH' ? 'High' : q === 'MEDIUM' ? 'Medium' : 'Low'}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="lb-pop-action"
                    onClick={() => {
                      void loadHistory();
                      setSettingsOpen(false);
                    }}
                  >
                    <Icon name="reset" size={16} />
                    <span>Refresh Completed Journeys</span>
                  </button>

                  <button
                    type="button"
                    className="lb-pop-action"
                    onClick={() => {
                      setSettingsOpen(false);
                      onOpenAdmin();
                    }}
                  >
                    <Icon name="gamepad" size={16} />
                    <span>Open Verification &amp; Admin Panel</span>
                  </button>

                  <div style={{ fontSize: '10.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                    In-Cab Keys: W/S Throttle · X Brake · Space E-Brake · R/N/V Reverser · E Doors · H Horn · L Lights · C Camera · M Map
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              className="lb-icon-btn danger"
              onClick={handleResetLobby}
              title="Reset Lobby Route & Controls"
              aria-label="Reset lobby selection and controls"
            >
              <Icon name="power" size={18} />
            </button>
          </div>
        </header>

        {error && (
          <div className="lb-notice" role="alert">
            <Icon name="alert" size={18} />
            <span>
              <strong>Validation / Data Notice:</strong> {error}
            </span>
          </div>
        )}

        {/* 2. MAIN TWO-COLUMN CONTENT */}
        <main className="lb-main-grid">
          {/* Left: Journey Planner */}
          <section className="lb-card lb-panel lb-planner-panel" aria-label="Plan Your Journey">
            <div className="lb-panel-head">
              <div className="lb-panel-title">
                <span className="lb-panel-ico">
                  <Icon name="pin" size={18} />
                </span>
                <h2>Plan Your Journey</h2>
              </div>
              {journey && (
                <span className="lb-chip">
                  {journey.train.zone} · {journey.formation.vehicles.length} Cars
                </span>
              )}
            </div>

            <JourneyPlanner
              board={board}
              dest={dest}
              selectedTrain={selectedTrain}
              journey={journey}
              platformOf={platformFor}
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
          </section>

          {/* Right: Interactive Driver Controls Preview + Journey Scenario */}
          <div className="lb-col-right">
            <section className="lb-card lb-panel" aria-label="Driver Controls Preview">
              <div className="lb-panel-head">
                <div className="lb-panel-title">
                  <span className="lb-panel-ico">
                    <Icon name="gauge" size={18} />
                  </span>
                  <h2>Driver Controls</h2>
                </div>
                <div className="lb-pressure-row">
                  <span className={`lb-chip ${bpBar < 3.5 ? 'bad' : ''}`}>BP {bpBar.toFixed(1)} bar</span>
                  <span className="lb-chip">MR 8.0 bar</span>
                </div>
              </div>

              <div className="lb-ctrl-top">
                <button
                  type="button"
                  className={`lb-door-tile ${previewDoors ? 'on' : ''}`}
                  onClick={() => setPreviewDoors((v) => !v)}
                  title={previewDoors ? 'Close Doors (E)' : 'Open Doors (E)'}
                  aria-label={previewDoors ? 'Close passenger doors' : 'Open passenger doors'}
                  aria-pressed={previewDoors}
                >
                  <span className="lb-led" aria-hidden="true" />
                  <Icon name={previewDoors ? 'doorOpen' : 'doors'} size={22} />
                </button>

                {/* Hold-to-increase Throttle Gauge */}
                <div className="lb-dial-wrap">
                  <div
                    role="slider"
                    tabIndex={previewEBrake ? -1 : 0}
                    aria-label="Throttle preview"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={thrPct}
                    aria-disabled={previewEBrake}
                    className={`lb-dial thr ${previewEBrake ? 'disabled' : ''}`}
                    title="Hold to increase Throttle (W) · Scroll or use −/+ to adjust"
                    onPointerDown={startHoldThrottle}
                    onPointerUp={stopHold}
                    onPointerLeave={stopHold}
                    onPointerCancel={stopHold}
                    onWheel={(e) => {
                      if (previewEBrake) return;
                      e.preventDefault();
                      setPreviewThrottle((v) => Math.max(0, Math.min(1, Number((v + (e.deltaY < 0 ? 0.05 : -0.05)).toFixed(2)))));
                    }}
                    onKeyDown={(e) => {
                      if (previewEBrake) return;
                      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setPreviewThrottle((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
                      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setPreviewThrottle((v) => Math.max(0, Number((v - 0.05).toFixed(2))));
                    }}
                  >
                    <svg viewBox="0 0 80 80" aria-hidden="true">
                      <circle
                        cx="40"
                        cy="40"
                        r="30"
                        fill="none"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="6.5"
                        strokeDasharray={`${ARC_SPAN.toFixed(1)} ${ARC_CIRC.toFixed(1)}`}
                        strokeLinecap="round"
                        transform="rotate(150 40 40)"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r="30"
                        fill="none"
                        stroke="#38bdf8"
                        strokeWidth="6.5"
                        strokeDasharray={`${((thrPct / 100) * ARC_SPAN).toFixed(1)} ${ARC_CIRC.toFixed(1)}`}
                        strokeLinecap="round"
                        transform="rotate(150 40 40)"
                      />
                    </svg>
                    <div className="lb-dial-inner">
                      <Icon name="throttle" size={20} />
                      <b>{thrPct}%</b>
                    </div>
                  </div>
                  <div className="lb-dial-step">
                    <button
                      type="button"
                      className="lb-mini-btn"
                      disabled={previewEBrake || thrPct <= 0}
                      title="Decrease throttle"
                      aria-label="Decrease throttle"
                      onClick={() => setPreviewThrottle((v) => Math.max(0, Number((v - 0.1).toFixed(2))))}
                    >
                      <Icon name="minus" size={12} />
                    </button>
                    <span className="lb-dial-bar thr">
                      <i style={{ width: `${thrPct}%` }} />
                    </span>
                    <button
                      type="button"
                      className="lb-mini-btn"
                      disabled={previewEBrake || thrPct >= 100}
                      title="Increase throttle"
                      aria-label="Increase throttle"
                      onClick={() => setPreviewThrottle((v) => Math.min(1, Number((v + 0.1).toFixed(2))))}
                    >
                      <Icon name="plus" size={12} />
                    </button>
                  </div>
                </div>

                {/* Hold-to-apply Service Brake Gauge */}
                <div className="lb-dial-wrap">
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Service brake preview"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={brkPct}
                    className="lb-dial brk"
                    title="Hold to apply Brake (X) · Scroll or use −/+ to adjust"
                    onPointerDown={startHoldBrake}
                    onPointerUp={stopHold}
                    onPointerLeave={stopHold}
                    onPointerCancel={stopHold}
                    onWheel={(e) => {
                      e.preventDefault();
                      if (previewEBrake) setPreviewEBrake(false);
                      setPreviewBrake((v) => Math.max(0, Math.min(1, Number((v + (e.deltaY < 0 ? 0.05 : -0.05)).toFixed(2)))));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setPreviewBrake((v) => Math.min(1, Number((v + 0.05).toFixed(2))));
                      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setPreviewBrake((v) => Math.max(0, Number((v - 0.05).toFixed(2))));
                    }}
                  >
                    <svg viewBox="0 0 80 80" aria-hidden="true">
                      <circle
                        cx="40"
                        cy="40"
                        r="30"
                        fill="none"
                        stroke="rgba(255,255,255,0.16)"
                        strokeWidth="6.5"
                        strokeDasharray={`${ARC_SPAN.toFixed(1)} ${ARC_CIRC.toFixed(1)}`}
                        strokeLinecap="round"
                        transform="rotate(150 40 40)"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r="30"
                        fill="none"
                        stroke="#ef4444"
                        strokeWidth="6.5"
                        strokeDasharray={`${((brkPct / 100) * ARC_SPAN).toFixed(1)} ${ARC_CIRC.toFixed(1)}`}
                        strokeLinecap="round"
                        transform="rotate(150 40 40)"
                      />
                    </svg>
                    <div className="lb-dial-inner">
                      <Icon name="brake" size={20} />
                      <b>{brkPct}%</b>
                    </div>
                  </div>
                  <div className="lb-dial-step">
                    <button
                      type="button"
                      className="lb-mini-btn"
                      disabled={previewEBrake || brkPct <= 0}
                      title="Release brake"
                      aria-label="Decrease brake"
                      onClick={() => setPreviewBrake((v) => Math.max(0, Number((v - 0.1).toFixed(2))))}
                    >
                      <Icon name="minus" size={12} />
                    </button>
                    <span className="lb-dial-bar brk">
                      <i style={{ width: `${brkPct}%` }} />
                    </span>
                    <button
                      type="button"
                      className="lb-mini-btn"
                      disabled={previewEBrake || brkPct >= 100}
                      title="Apply brake"
                      aria-label="Increase brake"
                      onClick={() => setPreviewBrake((v) => Math.min(1, Number((v + 0.1).toFixed(2))))}
                    >
                      <Icon name="plus" size={12} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="lb-ctrl-grid">
                <button
                  type="button"
                  className={`lb-act-tile ${previewReverser === -1 ? 'on' : ''}`}
                  title="Reverse (R)"
                  aria-label="Reverse direction"
                  aria-pressed={previewReverser === -1}
                  onClick={() => setPreviewReverser(-1)}
                >
                  <Icon name="chevDblLeft" size={20} />
                </button>
                <button
                  type="button"
                  className={`lb-act-tile ${previewReverser === 0 ? 'on' : ''}`}
                  title="Neutral (N)"
                  aria-label="Neutral reverser"
                  aria-pressed={previewReverser === 0}
                  onClick={() => setPreviewReverser(0)}
                >
                  <Icon name="neutral" size={20} />
                </button>
                <button
                  type="button"
                  className={`lb-act-tile ${previewReverser === 1 ? 'on' : ''}`}
                  title="Forward (V)"
                  aria-label="Forward direction"
                  aria-pressed={previewReverser === 1}
                  onClick={() => setPreviewReverser(1)}
                >
                  <Icon name="chevDblRight" size={20} />
                </button>

                <button
                  type="button"
                  className={`lb-act-tile ${previewHorn ? 'on' : ''}`}
                  title="Hold for Dual-Tone Air Horn (H)"
                  aria-label="Locomotive horn"
                  aria-pressed={previewHorn}
                  onPointerDown={handleHornDown}
                  onPointerUp={handleHornUp}
                  onPointerLeave={handleHornUp}
                  onPointerCancel={handleHornUp}
                >
                  <Icon name="horn" size={20} />
                </button>
                <button
                  type="button"
                  className={`lb-act-tile ${previewLights ? 'on' : ''}`}
                  title="Toggle Locomotive Headlights (L)"
                  aria-label="Toggle headlights"
                  aria-pressed={previewLights}
                  onClick={() => setPreviewLights((v) => !v)}
                >
                  <Icon name="light" size={20} />
                </button>
                <button
                  type="button"
                  className={`lb-act-tile ebrake ${previewEBrake ? 'on' : ''}`}
                  title="Toggle Emergency Brake (Space)"
                  aria-label="Emergency brake"
                  aria-pressed={previewEBrake}
                  onClick={handleToggleEBrake}
                >
                  <Icon name="ebrake" size={20} />
                </button>
              </div>
            </section>

            {/* Scenario & Environment Selection */}
            <section className="lb-card lb-panel" aria-label="Journey Scenario Selection">
              <div className="lb-panel-head">
                <div className="lb-panel-title">
                  <span className="lb-panel-ico">
                    <Icon name={activeScenarioPreset.weather === 'RAIN' ? 'cloudRain' : 'sun'} size={18} />
                  </span>
                  <h2>Journey Scenario</h2>
                </div>
                <span className="lb-chip">Start {journey?.startTimeHhMm ?? '--:--'} IST</span>
              </div>

              <div className="lb-scn-list">
                {SCENARIO_PRESETS.map((s) => (
                  <button
                    key={s.scenarioId}
                    type="button"
                    className={`lb-scn-card ${selectedScenarioId === s.scenarioId ? 'selected' : ''}`}
                    aria-pressed={selectedScenarioId === s.scenarioId}
                    onClick={() => setSelectedScenarioId(s.scenarioId)}
                  >
                    <div className="lb-scn-top">
                      <Icon name={s.weather === 'RAIN' ? 'cloudRain' : 'sun'} size={17} />
                      <span>{s.title}</span>
                    </div>
                    <div className="lb-scn-meta">
                      Weather: <strong>{s.weather}</strong> · AI Traffic: <strong>{s.trafficDensity} ({s.simulatedAiTrafficCount} trains)</strong>
                      <br />
                      Difficulty: <strong>{s.difficulty}</strong>
                    </div>
                  </button>
                ))}
              </div>

              <div className="lb-gfx-row">
                <span>Graphics Quality</span>
                <div className="lb-seg">
                  {(['HIGH', 'MEDIUM', 'LOW'] as const).map((q) => (
                    <button key={q} type="button" className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                      {q === 'HIGH' ? 'High' : q === 'MEDIUM' ? 'Medium' : 'Low (FPS)'}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </main>

        {/* 3. BOTTOM FOOTER: RECENT COMPLETED JOURNEYS + PLAY NOW */}
        <footer className="lb-bottom">
          <section className="lb-card lb-history" aria-label="Recent Completed Journeys">
            <div className="lb-hist-head">
              <span>
                <Icon name="clock" size={17} />
                <span>Recent Completed Journeys</span>
              </span>
              <span style={{ fontSize: '11px', color: '#94a3b8' }}>{results.length} saved</span>
            </div>

            {results.length > 0 ? (
              <div className="lb-hist-table-wrap">
                <table className="lb-hist-table">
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
                    {results.slice(0, 4).map((r) => (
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
            ) : (
              <div style={{ fontSize: '12px', color: '#94a3b8', padding: '6px 0' }}>
                No completed runs recorded yet — complete a journey to log your score and driving accuracy.
              </div>
            )}
          </section>

          <section className="lb-card lb-play-card" aria-label="Launch Simulation">
            <button
              type="button"
              className="lb-play-btn"
              disabled={Boolean(validationError) || launching}
              onClick={() => void handleStartJourney()}
            >
              <Icon name="play" size={20} />
              <span className="lb-play-copy">
                <strong>{launching ? 'Starting...' : 'Play Now'}</strong>
                <small>
                  {journey
                    ? `Drive Train ${journey.train.trainNumber}`
                    : journeyLoading
                      ? 'Loading route...'
                      : 'Select train & route'}
                </small>
              </span>
              <Icon name="chevronRight" size={20} />
            </button>
            <div className={`lb-valid-msg ${validationError ? 'warn' : ''}`}>
              {validationError ?? `Ready · ${activeScenarioPreset.title} · ${quality}`}
            </div>
          </section>
        </footer>
      </div>
    </div>
  );
}
