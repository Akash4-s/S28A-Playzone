import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../shared/icons';
import { CAREER_PHASES } from './careerCatalog';
import type { CareerMissionRecord, CareerProfileResponse } from './types';
import { loadSession } from './sessionStore';
import './lobby/career.css';

type MissionState = 'LOCKED' | 'UNLOCKED' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED';
const PAGE_SIZE = 5;
const IMG: Record<string, string> = {
  loco: '/images/career-wap7.jpg',
  station: '/images/ir-station-sunset.jpg',
  vande: '/images/premium-vande.jpg',
};
const POS = ['20% 50%', '60% 40%', '40% 60%', '75% 50%', '30% 30%'];

export function missionState(m: CareerMissionRecord, inProgressId: string | null): MissionState {
  if (!m.unlocked) return 'LOCKED';
  if (inProgressId === m.missionId && !m.completed) return 'IN_PROGRESS';
  if (m.completed) return 'COMPLETED';
  if (m.failed) return 'FAILED';
  return 'UNLOCKED';
}

const STATE_LABEL: Record<MissionState, string> = {
  LOCKED: 'Locked', UNLOCKED: 'Ready', IN_PROGRESS: 'In Progress', COMPLETED: 'Completed', FAILED: 'Failed — Retry',
};
const stripTitle = (t: string) => t.replace(/^Mission \d+\s*·\s*/, '');

interface Props {
  career: CareerProfileResponse | null;
  launching: boolean;
  error: string | null;
  onPlay: (m: CareerMissionRecord) => void;
  onHome: () => void;
  onSettings: () => void;
  onRewards: () => void;
}

export function CareerDashboard({ career, launching, error, onPlay, onHome, onSettings, onRewards }: Props) {
  const missions = career?.missions ?? [];
  const inProgressId = useMemo(() => loadSession()?.missionId ?? null, []);
  const next = missions.find((m) => m.unlocked && !m.completed) ?? missions.find((m) => m.unlocked) ?? missions[0] ?? null;

  const [phase, setPhase] = useState<number>(next?.phase ?? 1);
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(next?.missionId ?? null);
  const [view, setView] = useState<'MISSIONS' | 'OVERVIEW' | 'BESTS'>('MISSIONS');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [initDone, setInitDone] = useState(false);

  // jump to the current mission's phase/page once profile data arrives
  useEffect(() => {
    if (initDone || !next) return;
    const ph = next.phase ?? 1;
    const inPhase = missions.filter((m) => (m.phase ?? 1) === ph);
    setPhase(ph);
    setPage(Math.max(0, Math.floor(inPhase.findIndex((m) => m.missionId === next.missionId) / PAGE_SIZE)));
    setSelectedId(next.missionId);
    setInitDone(true);
  }, [next, missions, initDone]);

  const phaseStats = CAREER_PHASES.map((p) => {
    const list = missions.filter((m) => (m.phase ?? 1) === p.phase);
    const done = list.filter((m) => m.completed).length;
    const unlocked = list.some((m) => m.unlocked);
    return { ...p, total: list.length, done, state: done === list.length && list.length > 0 ? 'COMPLETED' : unlocked ? 'ACTIVE' : 'LOCKED' } as const;
  });

  const phaseMissions = missions.filter((m) => (m.phase ?? 1) === phase);
  const pages = Math.max(1, Math.ceil(phaseMissions.length / PAGE_SIZE));
  const shown = phaseMissions.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  const selected = missions.find((m) => m.missionId === selectedId) ?? next;
  const completed = career?.completedMissionsCount ?? 0;
  const total = career?.totalMissionsCount ?? 50;

  const choosePhase = (p: number) => { setPhase(p); setPage(0); setView('MISSIONS'); };
  const pick = (m: CareerMissionRecord) => { setSelectedId(m.missionId); setSheetOpen(true); };

  const ActionBtn = ({ m, big }: { m: CareerMissionRecord; big?: boolean }) => {
    const st = missionState(m, inProgressId);
    if (st === 'LOCKED') {
      return <div className={`cd-locked ${big ? 'big' : ''}`}><Icon name="lock" size={15} /> <span>{m.unlockRequirement || `Complete Mission ${m.order - 1}`}</span></div>;
    }
    const label = st === 'COMPLETED' ? 'Replay' : st === 'FAILED' ? 'Retry' : st === 'IN_PROGRESS' ? 'Restart' : 'Play';
    return (
      <button type="button" className={`cd-play ${st.toLowerCase()} ${big ? 'big' : ''}`} disabled={launching} onClick={(e) => { e.stopPropagation(); onPlay(m); }}>
        <Icon name="play" size={big ? 18 : 14} /> <span>{launching ? 'Launching…' : big ? `${label} Mission` : label}</span>
      </button>
    );
  };

  return (
    <div className="cd-root" role="dialog" aria-label="Career Mode Missions">
      <div className="cd-bg" aria-hidden="true" />
      <header className="cd-head">
        <img className="cd-logo" src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" />
        <div className="cd-title">
          <span className="cd-trophy"><Icon name="award" size={26} /></span>
          <div><h1>Career Mode</h1><small>Delhi → Amritsar <span className="cd-t-more">&amp; Beyond · 50</span> Missions</small></div>
        </div>
        <div className="cd-progress" aria-label="Campaign progress">
          <div className="cd-prog-top"><Icon name="star" size={18} /><strong>{completed} / {total}</strong><span>Missions Completed</span></div>
          <div className="cd-bar"><i style={{ width: `${Math.round((completed / Math.max(1, total)) * 100)}%` }} /></div>
        </div>
        <div className="cd-pts"><span className="cd-coin"><Icon name="star" size={18} /></span><div><strong>{(career?.totalEarnedPoints ?? 0).toLocaleString('en-IN')}</strong><small>Career Points</small></div></div>
        <div className="cd-head-btns">
          <button type="button" className="cd-fs" onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()); }} aria-label="Fullscreen"><Icon name="maximize" size={20} /></button>
          <button type="button" onClick={onSettings} aria-label="Settings"><Icon name="settings" size={20} /></button>
          <button type="button" onClick={onHome} aria-label="Home"><Icon name="pin" size={20} /></button>
        </div>
      </header>

      <nav className="cd-side" aria-label="Career navigation">
        <button type="button" className={view === 'MISSIONS' ? 'on' : ''} onClick={() => setView('MISSIONS')}><Icon name="award" size={22} /><span>Missions</span></button>
        <button type="button" className={`cd-hide-m ${view === 'OVERVIEW' ? 'on' : ''}`} onClick={() => setView('OVERVIEW')}><Icon name="gauge" size={22} /><span>Campaign Overview</span></button>
        <button type="button" onClick={onRewards}><Icon name="gift" size={22} /><span>Rewards</span></button>
        <button type="button" className={view === 'BESTS' ? 'on' : ''} onClick={() => setView('BESTS')}><Icon name="star" size={22} /><span>Leaderboard</span></button>
        <button type="button" className="cd-home-m" onClick={onHome}><Icon name="pin" size={22} /><span>Home</span></button>
        <span className="cd-credit-m">Developed by AK</span>
      </nav>

      <main className="cd-main">
        <div className="cd-phases" role="tablist" aria-label="Campaign phases">
          {phaseStats.map((p) => (
            <button
              key={p.phase}
              type="button"
              role="tab"
              aria-selected={phase === p.phase}
              className={`cd-phase ${phase === p.phase && view === 'MISSIONS' ? 'on' : ''} ${p.state.toLowerCase()}`}
              onClick={() => choosePhase(p.phase)}
            >
              <div className="cd-phase-txt">
                <b>{p.label}</b>
                <small>({p.from} – {p.to})</small>
                <em>{p.name}</em>
                <span className="cd-phase-prog">{p.done}/{p.total}</span>
              </div>
              <span className="cd-phase-bar" aria-hidden="true"><i style={{ width: `${Math.round((p.done / Math.max(1, p.total)) * 100)}%` }} /><b>{Math.round((p.done / Math.max(1, p.total)) * 100)}%</b></span>
              <span className="cd-phase-ico">{p.state === 'COMPLETED' ? <Icon name="check" size={20} /> : p.state === 'LOCKED' ? <Icon name="lock" size={18} /> : <Icon name="flag" size={18} />}</span>
            </button>
          ))}
        </div>

        {error && <div className="cd-error" role="alert"><Icon name="alert" size={16} /> {error}</div>}

        {view === 'MISSIONS' && (
          <>
            <div className="cd-list" key={`${phase}-${page}`}>
              {shown.map((m) => {
                const st = missionState(m, inProgressId);
                return (
                  <article
                    key={m.missionId}
                    className={`cd-card ${st.toLowerCase().replace('_', '-')} ${selected?.missionId === m.missionId ? 'sel' : ''}`}
                    onClick={() => pick(m)}
                    tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter') pick(m); }}
                  >
                    <div className="cd-thumb" style={{ backgroundImage: `url(${IMG[m.imageKey ?? 'loco']})`, backgroundPosition: POS[m.order % POS.length] }}>
                      {st === 'LOCKED' && <span className="cd-thumb-lock"><Icon name="lock" size={22} /></span>}
                    </div>
                    <div className="cd-info">
                      <div className="cd-num"><span className={`cd-dot ${st.toLowerCase()}`}>{st === 'COMPLETED' ? <Icon name="check" size={13} /> : st === 'LOCKED' ? <Icon name="lock" size={12} /> : null}</span> Mission {m.order}<em className={`cd-state ${st.toLowerCase()}`}>{STATE_LABEL[st]}</em></div>
                      <h3>{stripTitle(m.title)}</h3>
                      <p className="cd-route"><span className="cd-pin"><Icon name="pin" size={14} /></span>{m.fromName} → {m.toName} <span className="cd-km">• {m.distanceKm} km</span></p>
                      <p className="cd-mline"><span><Icon name="route" size={14} /> {m.distanceKm} km</span><span className="cd-mpts"><Icon name="star" size={14} /> {m.rewardPoints} pts</span></p>
                    </div>
                    <div className="cd-meta">
                      <span className={`cd-diff ${(m.difficulty ?? 'Easy').toLowerCase()}`}>{m.difficulty ?? 'Easy'}</span>
                      <span className="cd-reward"><Icon name="star" size={16} /> {m.rewardPoints} pts</span>
                    </div>
                    <div className="cd-act"><ActionBtn m={m} /></div>
                  </article>
                );
              })}
            </div>
            <div className="cd-pager" aria-label="Mission pages">
              <button type="button" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} aria-label="Previous page"><Icon name="chevDblLeft" size={16} /></button>
              {Array.from({ length: pages }, (_, i) => (
                <button key={i} type="button" className={i === page ? 'on' : ''} onClick={() => setPage(i)}>{i + 1}</button>
              ))}
              <button type="button" disabled={page >= pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))} aria-label="Next page"><Icon name="chevDblRight" size={16} /></button>
            </div>
          </>
        )}

        {view === 'OVERVIEW' && (
          <div className="cd-overview">
            {phaseStats.map((p) => (
              <button key={p.phase} type="button" className="cd-ov-card" onClick={() => choosePhase(p.phase)}>
                <h3>{p.label} · {p.name}</h3>
                <div className="cd-bar"><i style={{ width: `${Math.round((p.done / Math.max(1, p.total)) * 100)}%` }} /></div>
                <small>{p.done} / {p.total} missions · Missions {p.from}–{p.to} · {p.state === 'LOCKED' ? 'Locked' : p.state === 'COMPLETED' ? 'Completed' : 'In progress'}</small>
              </button>
            ))}
          </div>
        )}

        {view === 'BESTS' && (
          <div className="cd-bests">
            <p className="cd-empty" style={{ padding: '0 4px 4px' }}>Your best scores on this device</p>
            {missions.filter((m) => m.bestScore > 0).length === 0 && <p className="cd-empty">Complete a mission to record your personal best.</p>}
            {missions.filter((m) => m.bestScore > 0).map((m) => (
              <div key={m.missionId} className="cd-best-row"><span>Mission {m.order} · {stripTitle(m.title)}</span><strong>{m.bestScore}</strong><small>{m.completionsCount}× played</small></div>
            ))}
          </div>
        )}
      </main>

      {selected && (
        <aside className={`cd-detail ${sheetOpen ? 'open' : ''}`} aria-label="Selected mission details">
          <button type="button" className="cd-sheet-close" onClick={() => setSheetOpen(false)} aria-label="Close details"><Icon name="chevDown" size={20} /></button>
          <div className="cd-hero" style={{ backgroundImage: `url(${IMG[selected.imageKey ?? 'loco']})`, backgroundPosition: POS[selected.order % POS.length] }}>
            <span className={`cd-badge ${missionState(selected, inProgressId).toLowerCase()}`}>{STATE_LABEL[missionState(selected, inProgressId)]}</span>
          </div>
          <div className="cd-detail-top">
            <span className={`cd-diff ${(selected.difficulty ?? 'Easy').toLowerCase()}`}>{selected.difficulty ?? 'Easy'}</span>
            <h2><small>Mission {selected.order}</small>{stripTitle(selected.title)}</h2>
            <p className="cd-desc">{selected.description ?? `${selected.fromName} → ${selected.toName}`}</p>
          </div>
          <div className="cd-detail-body">
            <div className="cd-facts">
              <div className="cd-fact"><Icon name="train" size={20} /><div><small>Train</small><b>{selected.trainName} #{selected.trainNumber}</b></div></div>
              <div className="cd-fact"><Icon name="pin" size={20} /><div><small>Route</small><b>{selected.fromName} → {selected.toName}</b></div></div>
              <div className="cd-fact"><Icon name="route" size={20} /><div><small>Distance</small><b>{selected.distanceKm} km</b></div></div>
              <div className="cd-fact"><Icon name="gauge" size={20} /><div><small>Difficulty</small><b className={`cd-diff-t ${(selected.difficulty ?? 'Easy').toLowerCase()}`}>{selected.difficulty ?? 'Easy'}</b></div></div>
              <div className="cd-fact"><Icon name={selected.scenarioId === 'SCN_IN_RAIN' ? 'cloudRain' : 'sun'} size={20} /><div><small>Weather</small><b>{selected.scenarioId === 'SCN_IN_RAIN' ? 'Monsoon Rain' : 'Clear'}</b></div></div>
              <div className="cd-fact"><Icon name="award" size={20} /><div><small>Reward</small><b className="cd-gold">{selected.rewardPoints} pts{selected.completed ? ` (replay +${Math.round(selected.rewardPoints * 0.4)})` : ''}</b></div></div>
            </div>
            <h4>Objectives:</h4>
            <ul className="cd-obj">
              {(selected.objectives ?? []).map((o) => <li key={o}><Icon name="check" size={14} /> {o}</li>)}
              <li><Icon name="check" size={14} /> Minimum score {selected.minScore} · reach the destination</li>
            </ul>
            {selected.bestScore > 0 && <p className="cd-best">Best score: <b>{selected.bestScore}</b> · played {selected.completionsCount}×</p>}
          </div>
          <div className="cd-detail-foot"><ActionBtn m={selected} big /></div>
        </aside>
      )}

      <footer className="cd-foot"><span><Icon name="info" size={14} /> Experience the real Indian Railway journey!</span><span>Developed by AK</span></footer>
    </div>
  );
}
