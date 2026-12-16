import { useEffect, useState } from 'react';
import { Icon } from '../../shared/icons';
import type { PersistedSession } from './sessionStore';

const STAGES = [
  'Restoring game session',
  'Restoring route and station information',
  'Loading train assets',
  'Reconstructing railway environment',
  'Validating railway signals',
  'Initializing camera',
];

export function RecoveryLoading({ title = 'Restoring your journey' }: { title?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((v) => Math.min(STAGES.length - 1, v + 1)), 900);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="mm-root rv-center-screen" role="status" aria-live="polite">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />
      <div className="rv-card">
        <div className="rv-spinner" aria-hidden="true" />
        <h2>{title}</h2>
        <ul className="rv-stages">
          {STAGES.map((s, k) => (
            <li key={s} className={k < i ? 'done' : k === i ? 'now' : ''}>
              <Icon name={k < i ? 'check' : 'clock'} size={14} /> {s}
              {k === i ? '…' : ''}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function JourneyInterrupted({
  session,
  asOverlay,
  onResume,
  onStartNew,
  onMenu,
}: {
  session: PersistedSession;
  asOverlay: boolean;
  onResume: () => void;
  onStartNew: () => void;
  onMenu: () => void;
}) {
  const km = session.snapshot ? (session.snapshot.distanceMeters / 1000).toFixed(1) : '0.0';
  const when = new Date(session.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const card = (
    <div className="rv-card" role="alertdialog" aria-labelledby="rv-int-title" aria-describedby="rv-int-desc">
      <div className="rv-badge"><Icon name="alert" size={22} /></div>
      <h2 id="rv-int-title">Journey Interrupted</h2>
      <p id="rv-int-desc">Your previous journey can be restored.</p>
      <div className="rv-facts">
        <div><small>Train</small><strong>{session.trainNumber} {session.trainName}</strong></div>
        <div><small>Route</small><strong>{session.boardCode} → {session.destCode}</strong></div>
        <div><small>Progress</small><strong>{km} km · Score {session.snapshot?.score ?? 0}</strong></div>
        <div><small>Last saved</small><strong>{when}</strong></div>
      </div>
      <p className="rv-note">The train will be restored stationary with brakes applied. Signals and track occupancy are re-evaluated on resume.</p>
      <div className="rv-actions">
        <button type="button" className="mm-cta-btn" onClick={onResume}><Icon name="play" size={16} /><span>Resume Journey</span></button>
        <button type="button" className="mm-sec-btn" onClick={onStartNew}>Start New Journey</button>
        <button type="button" className="mm-sec-btn" onClick={onMenu}>Return to Main Menu</button>
      </div>
    </div>
  );
  return asOverlay ? <div className="rv-overlay">{card}</div> : (
    <div className="mm-root rv-center-screen">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />
      {card}
    </div>
  );
}

export function NotFoundScreen({ path, message, onHome, onPlanner }: { path: string; message?: string; onHome: () => void; onPlanner?: () => void }) {
  return (
    <div className="mm-root rv-center-screen">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />
      <div className="rv-card">
        <div className="rv-badge"><Icon name="info" size={22} /></div>
        <h2>Page not found</h2>
        <p>{message ?? <>There is no screen at <code>{path}</code>.</>}</p>
        <div className="rv-actions">
          <button type="button" className="mm-cta-btn" onClick={onHome}><span>Go to Main Menu</span></button>
          {onPlanner && <button type="button" className="mm-sec-btn" onClick={onPlanner}>Plan a Journey</button>}
        </div>
      </div>
    </div>
  );
}

/** Shown when /game/play/:id points at a session that no longer exists (finished, exited, other browser). Auto-returns to the menu. */
export function SessionEnded({ onMenu, onPlanner, seconds = 6 }: { onMenu: () => void; onPlanner: () => void; seconds?: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    if (left <= 0) { onMenu(); return; }
    const id = window.setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left, onMenu]);
  return (
    <div className="mm-root rv-center-screen" role="alertdialog" aria-labelledby="rv-end-title">
      <div className="mm-bg-img" aria-hidden="true" />
      <div className="mm-bg-scrim" aria-hidden="true" />
      <div className="rv-card">
        <div className="rv-badge"><Icon name="flag" size={22} /></div>
        <h2 id="rv-end-title">This journey has ended</h2>
        <p>That session was already finished, exited, or was started in another browser, so there is nothing to resume.</p>
        <p className="rv-note">Returning to the main menu in {left}s…</p>
        <div className="rv-actions">
          <button type="button" className="mm-cta-btn" onClick={onMenu}><span>Back to Main Menu</span></button>
          <button type="button" className="mm-sec-btn" onClick={onPlanner}>Start a New Journey</button>
        </div>
      </div>
    </div>
  );
}
