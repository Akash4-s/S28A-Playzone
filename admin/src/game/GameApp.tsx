import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminApi } from '../api';
import { getSavedAudioMuted, setSavedAudioMuted } from './audio';
import { GameCanvas, platformFor } from './GameCanvas';
import { Icon } from './icons';
import { JourneyPlanner } from './JourneyPlanner';
import './lobby/lobby.css';
import './lobby/mainMenu.css';
import type {
  CareerMissionRecord,
  CareerProfileResponse,
  GameResultRecord,
  IndiaJourney,
  IndiaTrainItem,
  ScenarioItem,
  StationMeta,
} from '../types';
import type { PassengerHudSnapshot } from './world/passengerSimulation';

type ScreenMode = 'MENU' | 'PLAYING' | 'RESULTS';
type ActiveModal = 'NONE' | 'CAREER' | 'SIMULATOR' | 'REWARDS' | 'SETTINGS';

interface GameAppProps {
  onOpenAdmin: () => void;
  introDone?: boolean;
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

function parseStartSeconds(hhMm?: string): number {
  if (!hhMm) return 6 * 3600 + 35 * 60;
  const [h, m] = hhMm.split(':').map((n) => Number(n));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 6 * 3600 + 35 * 60;
  return h * 3600 + m * 60;
}

function formatClockHhMmSs(totalSec: number): string {
  const s = ((Math.floor(totalSec) % 86400) + 86400) % 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0');
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function GameApp({ onOpenAdmin, introDone = true }: GameAppProps) {
  const [screen, setScreen] = useState<ScreenMode>('MENU');
  const [modal, setModal] = useState<ActiveModal>('NONE');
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
  const [career, setCareer] = useState<CareerProfileResponse | null>(null);
  const [activeMission, setActiveMission] = useState<CareerMissionRecord | null>(null);
  const [activeLaunchJourney, setActiveLaunchJourney] = useState<IndiaJourney | null>(null);
  const [activeLaunchScenario, setActiveLaunchScenario] = useState<ScenarioItem | null>(null);

  const [activeSessionId, setActiveSessionId] = useState('');
  const [lastResult, setLastResult] = useState<GameResultRecord | null>(null);
  const [lastPaxSummary, setLastPaxSummary] = useState<PassengerHudSnapshot | null>(null);
  const [launching, setLaunching] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [muted, setMuted] = useState(() => getSavedAudioMuted());
  const [tickSec, setTickSec] = useState(0);
  const [activityTab, setActivityTab] = useState<'JOURNEYS' | 'ACHIEVEMENTS'>('JOURNEYS');
  const [paymentMethod, setPaymentMethod] = useState<'UPI_SIM' | 'CARD_SIM'>('UPI_SIM');

  useEffect(() => {
    if (introDone) {
      setMuted(getSavedAudioMuted());
    }
  }, [introDone]);

  useEffect(() => {
    if (screen !== 'MENU') return;
    const id = window.setInterval(() => setTickSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, [screen]);

  const loadHistory = useCallback(async () => {
    try {
      const h = await adminApi.getUserResults('pilot-browser');
      setResults(h.results ?? []);
    } catch {
      /* history is optional */
    }
  }, []);

  const loadCareer = useCallback(async () => {
    try {
      const p = await adminApi.getCareerProfile('pilot-browser');
      setCareer(p);
    } catch {
      /* career optional on transport fail */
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

  useEffect(() => {
    void loadHistory();
    void loadCareer();
    loadDefaultStations();
  }, [loadHistory, loadCareer, loadDefaultStations]);

  const onTrainsLoaded = useCallback((items: IndiaTrainItem[]) => {
    setSelectedTrain((cur) =>
      items.some((t) => t.trainNumber === cur) ? cur : (items.find((t) => t.trainNumber === '12497') ?? items[0])?.trainNumber ?? '',
    );
  }, []);

  useEffect(() => {
    setTickSec(0);
    if (!board || !dest || !selectedTrain || board.stationCode === dest.stationCode) {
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
      .finally(() => {
        if (live) setJourneyLoading(false);
      });
    return () => {
      live = false;
    };
  }, [board, dest, selectedTrain]);

  const activeScenarioPreset = useMemo(
    () => SCENARIO_PRESETS.find((s) => s.scenarioId === selectedScenarioId) ?? SCENARIO_PRESETS[0],
    [selectedScenarioId],
  );

  const simulatorScenario: ScenarioItem | null = journey
    ? {
        ...activeScenarioPreset,
        trainNumber: journey.train.trainNumber,
        routeId: journey.routeId,
        startTime: journey.startTimeHhMm,
      }
    : null;

  const simulatorValidationError = useMemo(() => {
    if (!board) return 'Select a valid boarding station.';
    if (!dest) return 'Select a valid destination station.';
    if (board.stationCode === dest.stationCode) return 'Boarding and destination stations must differ.';
    if (!selectedTrain) return 'Select a train from the corridor list.';
    if (journeyLoading) return 'Loading timetable, route graph & consist...';
    if (!journey || !journey.timetable?.stops?.length || !journey.graph?.edges?.length) {
      return 'Journey data is not ready yet.';
    }
    if (!simulatorScenario) return 'Select a scenario.';
    return null;
  }, [board, dest, selectedTrain, journeyLoading, journey, simulatorScenario]);

  async function launchFreeSimulator() {
    if (simulatorValidationError || !journey || !simulatorScenario) {
      setError(simulatorValidationError ?? 'Journey setup incomplete.');
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      const gate = await adminApi.validateSimulatorAccess('pilot-browser');
      if (!gate.allowed) {
        setModal('REWARDS');
        setError(gate.reason);
        return;
      }
      const session = await adminApi.createGameSession({
        userId: 'pilot-browser',
        trainNumber: journey.train.trainNumber,
        routeId: journey.routeId,
        scenarioId: simulatorScenario.scenarioId,
      });
      setActiveMission(null);
      setActiveLaunchJourney(journey);
      setActiveLaunchScenario(simulatorScenario);
      setActiveSessionId(session.sessionId);
      setModal('NONE');
      setScreen('PLAYING');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLaunching(false);
    }
  }

  async function launchCareerMission(mission: CareerMissionRecord) {
    if (!mission.unlocked) {
      setError(`Mission '${mission.title}' is locked. Complete Mission ${mission.order - 1} first.`);
      return;
    }
    setLaunching(true);
    setError(null);
    try {
      await adminApi.validateCareerMission(mission.missionId, 'pilot-browser');
      const mJourney = await adminApi.getIndiaJourney(mission.trainNumber, mission.fromCode, mission.toCode);
      const preset = SCENARIO_PRESETS.find((s) => s.scenarioId === mission.scenarioId) ?? SCENARIO_PRESETS[0];
      const mScenario: ScenarioItem = {
        ...preset,
        trainNumber: mJourney.train.trainNumber,
        routeId: mJourney.routeId,
        startTime: mJourney.startTimeHhMm,
      };
      const session = await adminApi.createGameSession({
        userId: 'pilot-browser',
        trainNumber: mJourney.train.trainNumber,
        routeId: mJourney.routeId,
        scenarioId: mScenario.scenarioId,
        missionId: mission.missionId,
      });
      setActiveMission(mission);
      setActiveLaunchJourney(mJourney);
      setActiveLaunchScenario(mScenario);
      setActiveSessionId(session.sessionId);
      setModal('NONE');
      setScreen('PLAYING');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLaunching(false);
    }
  }

  async function handleOpenSimulatorModal() {
    setError(null);
    try {
      const gate = await adminApi.validateSimulatorAccess('pilot-browser');
      if (!gate.allowed) {
        setModal('REWARDS');
        setError(gate.reason);
        return;
      }
      setModal('SIMULATOR');
    } catch (err) {
      setError((err as Error).message);
      setModal('SIMULATOR');
    }
  }

  async function handleRedeemPoints(points: number) {
    setBusyAction(true);
    setError(null);
    try {
      const updated = await adminApi.redeemRewardPoints(points, 'pilot-browser');
      setCareer(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCheckoutPremium() {
    setBusyAction(true);
    setError(null);
    try {
      const updated = await adminApi.checkoutPremium(paymentMethod, 'pilot-browser');
      setCareer(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  }

  async function handleSetSubMode(mode: 'FREE' | 'TRIAL_ACCESS' | 'PREMIUM_ACTIVE') {
    setBusyAction(true);
    setError(null);
    try {
      const updated = await adminApi.setSubscriptionMode(mode, 'pilot-browser');
      setCareer(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyAction(false);
    }
  }

  if (screen === 'PLAYING' && activeLaunchJourney && activeLaunchScenario) {
    return (
      <GameCanvas
        sessionId={activeSessionId}
        timetable={activeLaunchJourney.timetable}
        graph={activeLaunchJourney.graph}
        formation={activeLaunchJourney.formation}
        scenario={activeLaunchScenario}
        stations={activeLaunchJourney.stations}
        quality={quality}
        initialControls={{
          throttle: 0,
          serviceBrake: 0,
          reverser: 1,
          doorsOpen: true,
          headlights: true,
          emergencyBrake: false,
          muted,
        }}
        onExitToMenu={() => {
          setScreen('MENU');
          void loadHistory();
          void loadCareer();
        }}
        onJourneyCompleted={(res, paxSummary) => {
          setLastResult(res);
          setLastPaxSummary(paxSummary ?? null);
          setScreen('RESULTS');
          void loadHistory();
          void loadCareer();
        }}
      />
    );
  }

  const nextCareerMission =
    career?.missions.find((m) => m.unlocked && !m.completed) ?? career?.missions.find((m) => m.unlocked) ?? null;
  const sub = career?.subscription;
  const xpIntoLevel = career ? career.xp % 250 : 120;
  const xpPct = Math.min(100, Math.round((xpIntoLevel / 250) * 100));
  const simClockText = `${formatClockHhMmSs(parseStartSeconds(journey?.startTimeHhMm ?? '06:40') + tickSec)} IST`;
  const simDateText = (() => {
    const raw = journey?.timetable.requestedDate ?? '2026-12-11';
    const d = new Date(`${raw}T00:00:00`);
    return Number.isNaN(d.getTime()) ? raw : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  })();

  if (screen === 'RESULTS' && lastResult) {
    const jInfo = activeLaunchJourney;
    return (
      <div className="mm-root">
        <div className="mm-bg-img" aria-hidden="true" />
        <div className="mm-bg-scrim" aria-hidden="true" />
        <div className="lb-shell lb-results-wrap" style={{ position: 'relative', zIndex: 2 }}>
          <section className="lb-card lb-results-card" style={{ background: 'rgba(9,18,34,0.72)' }} aria-label="Journey Results">
            <div className="lb-panel-head">
              <div className="lb-panel-title">
                <span className="lb-panel-ico">
                  <Icon name="check" size={18} />
                </span>
                <div>
                  <h2 style={{ margin: 0 }}>
                    {activeMission ? `${activeMission.title} Complete` : `Journey Complete — ${jInfo ? `${jInfo.train.trainNumber} ${jInfo.train.officialName}` : `Train ${lastResult.trainNumber}`}`}
                  </h2>
                  <small style={{ color: '#cbd5e1' }}>
                    {jInfo
                      ? `${jInfo.boardingStation.name} (${jInfo.boardingStation.stationCode}) → ${jInfo.destinationStation.name} (${jInfo.destinationStation.stationCode})`
                      : 'Completed simulation run'}
                  </small>
                </div>
              </div>
              {career && (
                <span className="mm-pts-pill">
                  <Icon name="star" size={14} />
                  <span>{career.rewardPoints} Points</span>
                </span>
              )}
            </div>

            <div className="lb-stat-grid">
              <div className="lb-stat-box">
                <small>Final Score</small>
                <strong>{lastResult.score}</strong>
              </div>
              <div className="lb-stat-box">
                <small>On-Time Stops</small>
                <strong>{lastResult.onTimeStops} / {lastResult.totalStops}</strong>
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

            {lastPaxSummary && (
              <div className="lb-stat-grid">
                <div className="lb-stat-box">
                  <small>Pax Boarded</small>
                  <strong>{lastPaxSummary.totalBoarded}</strong>
                </div>
                <div className="lb-stat-box">
                  <small>Pax Alighted</small>
                  <strong>{lastPaxSummary.totalAlighted}</strong>
                </div>
                <div className="lb-stat-box">
                  <small>Door Violations</small>
                  <strong>{lastPaxSummary.metrics.doorViolations}</strong>
                </div>
                <div className="lb-stat-box">
                  <small>Early Departures</small>
                  <strong>{lastPaxSummary.metrics.earlyDepartures}</strong>
                </div>
              </div>
            )}

            <div className="mm-mode-actions" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="mm-sec-btn" onClick={() => setScreen('MENU')}>
                Main Menu
              </button>
              <button
                type="button"
                className="mm-cta-btn"
                disabled={launching}
                onClick={() => (activeMission ? void launchCareerMission(activeMission) : void launchFreeSimulator())}
              >
                <Icon name="play" size={17} />
                <span>Drive Again</span>
              </button>
            </div>
          </section>
        </div>
        <div className="mm-dev-credit">Developed by AK</div>
      </div>
    );
  }

  return (
    <div className="mm-root">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />

      <div className="mm-shell">
        {/* 1. COMPACT GLASS HEADER */}
        <header className="mm-header">
            <div className="mm-brand">
              <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" className="mm-brand-logo" />
              <div>
                <h1 className="mm-brand-title">RAILVERSE INDIA</h1>
                <span className="mm-brand-sub">The Ultimate Indian Railway Simulator</span>
              </div>
            </div>

            <div className="mm-hcell hide-sm">
              <Icon name="clock" size={18} />
              <div>
                <strong>{simClockText}</strong>
                <small>{simDateText}</small>
              </div>
            </div>

            <div className="mm-hcell grow hide-md last">
              <Icon name="award" size={18} />
              <div>
                <strong>Lv.{career?.level ?? 1} · {career?.rankTitle ?? 'Assistant Loco Pilot'}</strong>
                <small style={{ color: sub?.hasFullAccess ? '#86efac' : '#fde047', fontWeight: 700 }}>
                  {sub?.status === 'PREMIUM_ACTIVE' ? 'PRO PASS ACTIVE' : `${career?.completedMissionsCount ?? 0}/${career?.totalMissionsCount ?? 6} Missions`}
                </small>
              </div>
            </div>

            <button
              type="button"
              className="mm-pts-pill"
              onClick={() => setModal('REWARDS')}
              title="View Reward Points, Achievements & Premium Discount"
            >
              <Icon name="star" size={15} />
              <span>{career?.rewardPoints ?? 0} Points</span>
            </button>

            <div className="mm-hdr-btns">
              <button
                type="button"
                className="mm-ico-btn"
                onClick={() => setModal('REWARDS')}
                title="Player Profile, Rewards & Subscription"
                aria-label="Player profile and subscription"
              >
                <Icon name="user" size={18} />
              </button>
              <button
                type="button"
                className={`mm-ico-btn ${muted ? '' : 'on'}`}
                onClick={() =>
                  setMuted((v) => {
                    const next = !v;
                    setSavedAudioMuted(next);
                    return next;
                  })
                }
                title={muted ? 'Unmute Game Audio' : 'Mute Game Audio'}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              >
                <Icon name={muted ? 'mute' : 'volume'} size={18} />
              </button>
              <button
                type="button"
                className={`mm-ico-btn ${modal === 'SETTINGS' ? 'on' : ''}`}
                onClick={() => setModal('SETTINGS')}
                title="Simulator Settings & Admin Panel"
                aria-label="Settings"
              >
                <Icon name="settings" size={18} />
              </button>
              <button
                type="button"
                className="mm-ico-btn danger"
                onClick={() => {
                  setModal('NONE');
                  loadDefaultStations();
                }}
                title="Reset Route Selection"
                aria-label="Reset main menu selection"
              >
                <Icon name="power" size={18} />
              </button>
            </div>
          </header>

        {error && (
          <div className="mm-notice" role="alert">
            <Icon name="alert" size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* 2. TWO LARGE PROMINENT INDIAN RAILWAY GAME MODE CARDS */}
        <section className="mm-modes" aria-label="Game Modes">
          {/* A. FREE MODE – CAREER MODE */}
          <article className="mm-mode-card career">
            <div className="mm-mode-scrim" aria-hidden="true" />
            <div className="mm-mode-top">
              <span className="mm-badge free">
                <Icon name="gift" size={14} />
                <span>FREE</span>
              </span>
              <span className="mm-mode-chip">
                Lv.{career?.level ?? 1} · {career?.completedMissionsCount ?? 0}/{career?.totalMissionsCount ?? 6} Missions
              </span>
            </div>

            <div className="mm-mode-foot">
              <div className="mm-mode-copy">
                <span className="mm-mode-circle">
                  <Icon name="check" size={22} />
                </span>
                <div>
                  <h3>Career Mode</h3>
                  <p>Complete Route Missions · Earn Rewards</p>
                  <div className="mm-mode-sub">
                    {nextCareerMission
                      ? `Next: ${nextCareerMission.subtitle} (${nextCareerMission.trainNumber}) · +${nextCareerMission.rewardPoints} Pts`
                      : 'All corridor missions completed! Replay any leg.'}
                  </div>
                </div>
              </div>

              <div className="mm-mode-actions">
                <button
                  type="button"
                  className="mm-sec-btn"
                  onClick={() => setModal('CAREER')}
                  title="Browse Career missions"
                >
                  Missions
                </button>
                <button
                  type="button"
                  className="mm-cta-btn"
                  disabled={launching || !nextCareerMission}
                  onClick={() => nextCareerMission && void launchCareerMission(nextCareerMission)}
                  title="Play next unlocked Career mission"
                >
                  <span>{launching ? 'Starting...' : 'Play Career'}</span>
                  <Icon name="chevronRight" size={18} />
                </button>
              </div>
            </div>
          </article>

          {/* B. PREMIUM MODE – FULL SIMULATOR */}
          <article className="mm-mode-card premium">
            <div className="mm-mode-scrim" aria-hidden="true" />
            <div className="mm-mode-top">
              <span className="mm-badge prem">
                <Icon name="crown" size={14} />
                <span>PREMIUM</span>
              </span>
              <span className="mm-mode-chip">
                {sub?.status === 'PREMIUM_ACTIVE'
                  ? 'Pro Pass Active'
                  : sub?.hasFullAccess
                    ? 'Preview Access'
                    : 'Locked · Redeem Pts'}
              </span>
            </div>

            <div className="mm-mode-foot">
              <div className="mm-mode-copy">
                <span className="mm-mode-circle">
                  <Icon name="train" size={22} />
                </span>
                <div>
                  <h3>Full Simulator</h3>
                  <p>Choose Any Train · Any Route · Full Experience</p>
                  <div className="mm-mode-sub">
                    All Indian trains, live weather, traffic &amp; custom routes
                  </div>
                </div>
              </div>

              <div className="mm-mode-actions">
                <button
                  type="button"
                  className="mm-sec-btn"
                  onClick={() => setModal('REWARDS')}
                  title="Redeem reward points or upgrade subscription"
                >
                  {sub?.status === 'PREMIUM_ACTIVE' ? 'Pass Active' : 'Discount'}
                </button>
                <button
                  type="button"
                  className="mm-cta-btn gold"
                  disabled={launching}
                  onClick={() => void handleOpenSimulatorModal()}
                  title="Choose train, route & scenario to drive"
                >
                  <span>Play Simulator</span>
                  <Icon name="chevronRight" size={18} />
                </button>
              </div>
            </div>
          </article>
        </section>

        {/* 3. BELOW SECTION: CAREER PROGRESS, REWARD POINTS & RECENT JOURNEYS / ACHIEVEMENTS */}
        <section className="mm-lower-grid" aria-label="Player Progress and Rewards">
          {/* Career Progression Strip */}
          <div className="mm-glass-card">
            <div className="mm-card-head">
              <h4><Icon name="flag" size={16} /> Career Progression</h4>
              <small>Lv.{career?.level ?? 1} · {career?.rankTitle ?? 'Assistant Loco Pilot'}</small>
            </div>
            <div className="mm-xp-bar" title={`XP: ${career?.xp ?? 120} / ${career?.nextLevelXp ?? 250}`}>
              <i style={{ width: `${xpPct}%` }} />
            </div>
            <div className="mm-mission-chips">
              {(career?.missions ?? []).map((m) => (
                <button
                  key={m.missionId}
                  type="button"
                  className={`mm-mchip ${m.completed ? 'done' : m.unlocked ? 'unlocked' : 'locked'}`}
                  disabled={!m.unlocked || launching}
                  onClick={() => void launchCareerMission(m)}
                  title={m.unlocked ? `${m.title} (+${m.rewardPoints} pts) — Click to launch` : `Locked — Complete Mission ${m.order - 1} first`}
                >
                  <strong>
                    <span>M{m.order}</span>
                    <Icon name={m.completed ? 'check' : m.unlocked ? 'play' : 'lock'} size={12} />
                  </strong>
                  <span>{m.fromCode}→{m.toCode}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Reward Points & Discount Redemption */}
          <div className="mm-glass-card">
            <div className="mm-card-head">
              <h4><Icon name="star" size={16} /> Reward Points</h4>
              <small>Total Earned: {career?.totalEarnedPoints ?? 0} pts</small>
            </div>
            <div className="mm-rew-stats">
              <div>
                <div className="mm-rew-val">{career?.rewardPoints ?? 0} pts</div>
                <small style={{ color: '#cbd5e1', fontSize: '10.5px' }}>
                  {sub?.pointsApplied ? `₹${sub.discountAmountInr} discount applied` : 'Redeem for Premium discount'}
                </small>
              </div>
              <div className="mm-rew-quote">
                <strong>Pro: ₹{sub?.finalPriceInr ?? 499}</strong>
                {sub && sub.discountAmountInr > 0 && <div style={{ color: '#86efac' }}>Saved {sub.discountPct}% ({sub.couponCode})</div>}
              </div>
            </div>
            <div className="mm-rew-btns">
              <button
                type="button"
                className="mm-mini-cta"
                disabled={busyAction || !sub || sub.maxRedeemablePoints < 50}
                onClick={() => void handleRedeemPoints(Math.min(100, sub?.maxRedeemablePoints ?? 50))}
              >
                Redeem {Math.min(100, sub?.maxRedeemablePoints ?? 50)} Pts
              </button>
              <button
                type="button"
                className="mm-mini-cta gold"
                onClick={() => setModal('REWARDS')}
              >
                {sub?.status === 'PREMIUM_ACTIVE' ? 'Manage Pro Pass' : 'Rewards & Upgrade'}
              </button>
            </div>
          </div>

          {/* Recent Completed Journeys & Achievements */}
          <div className="mm-glass-card">
            <div className="mm-card-head">
              <h4><Icon name="award" size={16} /> Pilot Log</h4>
              <div className="mm-sub-tabs">
                <button type="button" className={activityTab === 'JOURNEYS' ? 'on' : ''} onClick={() => setActivityTab('JOURNEYS')}>
                  Journeys ({results.length})
                </button>
                <button type="button" className={activityTab === 'ACHIEVEMENTS' ? 'on' : ''} onClick={() => setActivityTab('ACHIEVEMENTS')}>
                  Badges ({career?.achievements.filter((a) => a.unlocked).length ?? 0}/4)
                </button>
              </div>
            </div>
            <div className="mm-scroll-box">
              {activityTab === 'JOURNEYS' ? (
                results.length > 0 ? (
                  <table className="mm-table">
                    <thead>
                      <tr>
                        <th>Train</th>
                        <th>Score</th>
                        <th>On-Time</th>
                        <th>Overspeed</th>
                        <th>SPADs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.slice(0, 5).map((r) => (
                        <tr key={r.resultId}>
                          <td>{r.trainNumber}</td>
                          <td>{r.score}</td>
                          <td>{r.onTimeStops}/{r.totalStops}</td>
                          <td>{r.overspeedViolations}</td>
                          <td>{r.signalViolations}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div style={{ fontSize: '11.5px', color: '#94a3b8', padding: '12px 4px' }}>
                    Complete a Career mission or Full Simulator run to log your score &amp; earn reward points.
                  </div>
                )
              ) : (
                <div>
                  {(career?.achievements ?? []).map((a) => (
                    <div key={a.id} className={`mm-ach-row ${a.unlocked ? 'unlocked' : ''}`}>
                      <div>
                        <strong>{a.title}</strong>
                        <div style={{ color: '#94a3b8', fontSize: '10px' }}>{a.description}</div>
                      </div>
                      <span style={{ color: a.unlocked ? '#86efac' : '#fde047', fontWeight: 700, whiteSpace: 'nowrap' }}>
                        {a.unlocked ? '✓ Unlocked' : `+${a.rewardPoints} pts`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* MODAL A: CAREER MISSIONS LIST */}
      {modal === 'CAREER' && (
        <div className="mm-overlay" role="dialog" aria-label="Career Mode Missions">
          <div className="mm-modal">
            <div className="mm-modal-head">
              <h3><Icon name="flag" size={18} /> Career Mode · Delhi → Amritsar Missions</h3>
              <button type="button" className="mm-ico-btn" onClick={() => setModal('NONE')} aria-label="Close"><Icon name="close" size={17} /></button>
            </div>
            <div className="mm-mission-list">
              {(career?.missions ?? []).map((m) => (
                <div key={m.missionId} className={`mm-mission-item ${m.completed ? 'completed' : m.unlocked ? 'unlocked' : 'locked'}`}>
                  <div>
                    <strong>{m.title}</strong>
                    <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                      {m.trainNumber} {m.trainName} · {m.fromName} ({m.fromCode}) → {m.toName} ({m.toCode}) · {m.distanceKm} km
                    </div>
                    <div style={{ fontSize: '11px', color: '#93c5fd', marginTop: '2px' }}>
                      Reward: +{m.rewardPoints} pts · {m.scenarioId === 'SCN_IN_RAIN' ? 'Monsoon Rain' : 'Morning Clear'}
                      {m.completed && ` · Best Score: ${m.bestScore} (Replay gives +${Math.round(m.rewardPoints * 0.4)} pts)`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mm-cta-btn"
                    disabled={!m.unlocked || launching}
                    onClick={() => void launchCareerMission(m)}
                  >
                    <Icon name={!m.unlocked ? 'lock' : 'play'} size={15} />
                    <span>{!m.unlocked ? 'Locked' : m.completed ? 'Replay' : 'Play'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* MODAL B: FULL SIMULATOR (ALL EXISTING TRAIN SEARCH, ROUTES, SCENARIOS & PLAYpreserved cleanly) */}
      {modal === 'SIMULATOR' && (
        <div className="mm-overlay" role="dialog" aria-label="Full Simulator Journey Setup">
          <div className="mm-modal wide">
            <div className="mm-modal-head">
              <h3><Icon name="crown" size={18} /> Full Simulator · Any Train, Any Route</h3>
              <button type="button" className="mm-ico-btn" onClick={() => setModal('NONE')} aria-label="Close"><Icon name="close" size={17} /></button>
            </div>
            <div className="mm-modal-grid">
              <div>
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
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="lb-card" style={{ padding: '11px 12px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Icon name="pin" size={18} />
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {journey ? `${journey.train.trainNumber} ${journey.train.officialName}` : 'Select Train & Corridor'}
                    </strong>
                    <small style={{ color: '#cbd5e1', fontSize: '11.5px', display: 'block' }}>
                      {board && dest
                        ? `${board.name} (${board.stationCode}) → ${dest.name} (${dest.stationCode})${journey ? ` · ${journey.timetable.totalDistanceKm} km · ${journey.timetable.stops.length} halts` : ''}`
                        : 'Choose boarding & destination stations'}
                    </small>
                  </div>
                </div>

                <div className="lb-card" style={{ padding: '12px' }}>
                  <div className="lb-panel-head" style={{ marginBottom: '8px' }}>
                    <strong style={{ fontSize: '13px' }}>Journey Scenario</strong>
                    <span className="lb-chip">Start {journey?.startTimeHhMm ?? '--:--'} IST</span>
                  </div>
                  <div className="lb-scn-list" style={{ gridTemplateColumns: '1fr' }}>
                    {SCENARIO_PRESETS.map((s) => (
                      <button
                        key={s.scenarioId}
                        type="button"
                        className={`lb-scn-card ${selectedScenarioId === s.scenarioId ? 'selected' : ''}`}
                        onClick={() => setSelectedScenarioId(s.scenarioId)}
                      >
                        <div className="lb-scn-top">
                          <Icon name={s.weather === 'RAIN' ? 'cloudRain' : 'sun'} size={16} />
                          <span>{s.title}</span>
                        </div>
                        <div className="lb-scn-meta">
                          Weather: <strong>{s.weather}</strong> · AI Traffic: <strong>{s.trafficDensity} ({s.simulatedAiTrafficCount} trains)</strong> · Difficulty: <strong>{s.difficulty}</strong>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="lb-card" style={{ padding: '12px' }}>
                  <div className="lb-gfx-row">
                    <span>Graphics Quality</span>
                    <div className="lb-seg">
                      {(['HIGH', 'MEDIUM', 'LOW'] as const).map((q) => (
                        <button key={q} type="button" className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                          {q === 'HIGH' ? 'High' : q === 'MEDIUM' ? 'Medium' : 'Low'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="mm-cta-btn gold"
                  style={{ width: '100%', justifyContent: 'center', padding: '14px 18px', fontSize: '14.5px' }}
                  disabled={Boolean(simulatorValidationError) || launching}
                  onClick={() => void launchFreeSimulator()}
                >
                  <Icon name="play" size={18} />
                  <span>
                    {launching
                      ? 'Launching Cab...'
                      : journey
                        ? `Launch Train ${journey.train.trainNumber}`
                        : simulatorValidationError ?? 'Select Route'}
                  </span>
                </button>
                <div style={{ fontSize: '11px', color: simulatorValidationError ? '#fde047' : '#94a3b8', textAlign: 'center' }}>
                  {simulatorValidationError ?? `Ready · ${activeScenarioPreset.title} · ${quality}`}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL C: REWARD POINTS, ACHIEVEMENTS & PREMIUM SUBSCRIPTION CHECKOUT */}
      {modal === 'REWARDS' && career && (
        <div className="mm-overlay" role="dialog" aria-label="Reward Points and Premium Subscription">
          <div className="mm-modal">
            <div className="mm-modal-head">
              <h3><Icon name="crown" size={18} /> Pilot Profile, Reward Points &amp; Premium Pass</h3>
              <button type="button" className="mm-ico-btn" onClick={() => setModal('NONE')} aria-label="Close"><Icon name="close" size={17} /></button>
            </div>

            <div className="lb-stat-grid">
              <div className="lb-stat-box">
                <small>Pilot Rank</small>
                <strong style={{ fontSize: '16px' }}>Lv.{career.level} · {career.rankTitle}</strong>
              </div>
              <div className="lb-stat-box">
                <small>Available Points</small>
                <strong style={{ color: '#fde047' }}>{career.rewardPoints} pts</strong>
              </div>
              <div className="lb-stat-box">
                <small>Pro Pass Price</small>
                <strong>₹{career.subscription.finalPriceInr} <small style={{ display: 'inline', textDecoration: career.subscription.discountAmountInr > 0 ? 'line-through' : 'none' }}>₹{career.subscription.basePriceInr}</small></strong>
              </div>
              <div className="lb-stat-box">
                <small>Access Status</small>
                <strong style={{ fontSize: '15px', color: career.subscription.hasFullAccess ? '#86efac' : '#fca5a5' }}>
                  {career.subscription.status}
                </strong>
              </div>
            </div>

            <div className="mm-rew-btns">
              <button
                type="button"
                className="mm-mini-cta"
                disabled={busyAction || career.subscription.maxRedeemablePoints < 50}
                onClick={() => void handleRedeemPoints(50)}
              >
                Redeem 50 Pts
              </button>
              <button
                type="button"
                className="mm-mini-cta"
                disabled={busyAction || career.subscription.maxRedeemablePoints < 100}
                onClick={() => void handleRedeemPoints(Math.min(150, career.subscription.maxRedeemablePoints))}
              >
                Redeem {Math.min(150, career.subscription.maxRedeemablePoints)} Pts (Max Discount)
              </button>
              {career.subscription.status !== 'PREMIUM_ACTIVE' && (
                <button
                  type="button"
                  className="mm-cta-btn gold"
                  disabled={busyAction}
                  onClick={() => void handleCheckoutPremium()}
                >
                  <Icon name="crown" size={16} />
                  <span>Activate Pro Pass (₹{career.subscription.finalPriceInr})</span>
                </button>
              )}
            </div>

            <div className="lb-gfx-row" style={{ fontSize: '11.5px', color: '#cbd5e1' }}>
              <span>Payment Method</span>
              <div className="lb-seg" style={{ width: '240px' }}>
                <button type="button" className={paymentMethod === 'UPI_SIM' ? 'on' : ''} onClick={() => setPaymentMethod('UPI_SIM')}>UPI Instant</button>
                <button type="button" className={paymentMethod === 'CARD_SIM' ? 'on' : ''} onClick={() => setPaymentMethod('CARD_SIM')}>Card</button>
              </div>
            </div>

            <div>
              <strong style={{ fontSize: '12px', color: '#93c5fd' }}>Points History</strong>
              <div className="mm-scroll-box" style={{ marginTop: '6px', maxHeight: '140px' }}>
                <table className="mm-table">
                  <thead>
                    <tr>
                      <th>Event</th>
                      <th>Points</th>
                      <th>Type</th>
                    </tr>
                  </thead>
                  <tbody>
                    {career.pointsHistory.map((h) => (
                      <tr key={h.entryId}>
                        <td>{h.label}</td>
                        <td style={{ color: h.pointsDelta >= 0 ? '#86efac' : '#fde047', fontWeight: 700 }}>
                          {h.pointsDelta >= 0 ? `+${h.pointsDelta}` : h.pointsDelta}
                        </td>
                        <td>{h.kind}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL D: SETTINGS, GRAPHICS, ADMIN & SUBSCRIPTION QA */}
      {modal === 'SETTINGS' && (
        <div className="mm-overlay" role="dialog" aria-label="Simulator Settings">
          <div className="mm-modal" style={{ maxWidth: '460px' }}>
            <div className="mm-modal-head">
              <h3><Icon name="settings" size={18} /> Simulator Settings</h3>
              <button type="button" className="mm-ico-btn" onClick={() => setModal('NONE')} aria-label="Close"><Icon name="close" size={17} /></button>
            </div>
            <div className="lb-gfx-row">
              <span>Graphics Quality</span>
              <div className="lb-seg">
                {(['HIGH', 'MEDIUM', 'LOW'] as const).map((q) => (
                  <button key={q} type="button" className={quality === q ? 'on' : ''} onClick={() => setQuality(q)}>
                    {q === 'HIGH' ? 'High' : q === 'MEDIUM' ? 'Medium' : 'Low'}
                  </button>
                ))}
              </div>
            </div>
            {career && (
              <div className="lb-gfx-row">
                <span>Subscription Gate (QA)</span>
                <div className="lb-seg" style={{ width: '240px' }}>
                  <button type="button" className={career.subscription.status === 'FREE' ? 'on' : ''} onClick={() => void handleSetSubMode('FREE')}>Locked</button>
                  <button type="button" className={career.subscription.status === 'TRIAL_ACCESS' ? 'on' : ''} onClick={() => void handleSetSubMode('TRIAL_ACCESS')}>Trial</button>
                  <button type="button" className={career.subscription.status === 'PREMIUM_ACTIVE' ? 'on' : ''} onClick={() => void handleSetSubMode('PREMIUM_ACTIVE')}>Pro</button>
                </div>
              </div>
            )}
            <div className="mm-about-card">
              <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA Official Logo" />
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: '13.5px', display: 'block', letterSpacing: '0.04em' }}>RAILVERSE INDIA</strong>
                <div style={{ fontSize: '11px', color: '#93c5fd', fontWeight: 600 }}>THE ULTIMATE INDIAN RAILWAY SIMULATOR</div>
                <div style={{ fontSize: '10.5px', color: 'rgba(203, 213, 225, 0.72)', marginTop: '2px' }}>WebGL 3D Cab &amp; Corridor Edition · Developed by AK</div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button type="button" className="mm-sec-btn" onClick={() => { setModal('NONE'); onOpenAdmin(); }}>
                Open Admin &amp; Verification Panel
              </button>
              <button type="button" className="mm-sec-btn" onClick={() => { void loadHistory(); void loadCareer(); setModal('NONE'); }}>
                Refresh Career &amp; Journey Data
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mm-dev-credit">Developed by AK</div>
    </div>
  );
}
