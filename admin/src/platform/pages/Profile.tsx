import { useEffect, useState } from 'react';
import { adminApi } from '../../games/train/api';
import { Icon } from '../../shared/icons';
import { navigate } from '../../shared/router';
import type { GameResultRecord } from '../../games/train/types';
import { PlayZoneShell, useCareer } from '../PlayZoneShell';

export function ProfilePage() {
  const { career, error } = useCareer();
  const [results, setResults] = useState<GameResultRecord[] | null>(null);
  useEffect(() => { adminApi.getUserResults('pilot-browser').then((r) => setResults(r.results ?? [])).catch(() => setResults([])); }, []);
  // Flight Simulator is an independent service: read its progress through the public API contract (optional)
  const [flight, setFlight] = useState<{ level: number; levelTitle: string; completedFlights: number; hours: number; distanceKm: number } | null>(null);
  useEffect(() => {
    const base = (import.meta.env.VITE_FLIGHT_API_BASE as string | undefined) || 'http://localhost:3051/api/v1/flight';
    fetch(`${base}/progress`, { headers: { 'x-user-id': 'pilot-browser' } }).then((r) => (r.ok ? r.json() : null)).then(setFlight).catch(() => setFlight(null));
  }, []);
  const sub = career?.subscription;
  const xpInto = career ? career.xp % 250 : 0;

  return (
    <PlayZoneShell career={career} title="My Profile" subtitle="Your progress, rewards and plan">
      <div className="pz-page">
        {error && <div className="pz-note">Could not load your profile: {error}</div>}
        <div className="pz-grid c2">
          <section className="pz-panel">
            <h2>{career?.displayName ?? 'Player'}</h2>
            <div className="pz-stat"><span className="ic"><Icon name="award" size={26} /></span><div><small>Level {career?.level ?? '—'}</small><strong>{career?.rankTitle ?? '—'}</strong></div></div>
            <p style={{ margin: '14px 0 6px', color: 'var(--pz-text2)' }}>XP {xpInto} / 250 to next level</p>
            <div className="pz-bar" style={{ width: '100%' }}><i style={{ width: `${Math.round((xpInto / 250) * 100)}%` }} /></div>
          </section>
          <section className="pz-panel">
            <h2>Subscription</h2>
            <p style={{ margin: 0 }}><b>{sub?.planName ?? '—'}</b> · {sub?.status === 'PREMIUM_ACTIVE' ? 'Active' : sub?.status === 'TRIAL_ACCESS' ? 'Preview access' : 'Free'}</p>
            {sub?.activatedAt && <p style={{ color: 'var(--pz-text2)' }}>Activated {new Date(sub.activatedAt).toLocaleDateString('en-GB')} (IST)</p>}
            <p className="pz-note" style={{ marginTop: 10 }}>Renewal, expiry and payment history will appear here once the payment backend (Razorpay) is connected.</p>
            <button type="button" className="pz-btn" style={{ marginTop: 10 }} onClick={() => navigate('/pricing')}>View Plans</button>
          </section>
        </div>
        <div className="pz-grid c4">
          <div className="pz-panel pz-stat"><span className="ic"><Icon name="flag" size={26} /></span><div><small>Missions done</small><strong>{career?.completedMissionsCount ?? 0} / {career?.totalMissionsCount ?? 50}</strong></div></div>
          <div className="pz-panel pz-stat"><span className="ic"><Icon name="star" size={26} /></span><div><small>Reward points</small><strong>{(career?.rewardPoints ?? 0).toLocaleString('en-IN')}</strong></div></div>
          <div className="pz-panel pz-stat"><span className="ic"><Icon name="gift" size={26} /></span><div><small>Total earned</small><strong>{(career?.totalEarnedPoints ?? 0).toLocaleString('en-IN')}</strong></div></div>
          <div className="pz-panel pz-stat"><span className="ic"><Icon name="train" size={26} /></span><div><small>Journeys played</small><strong>{results?.length ?? 0}</strong></div></div>
        </div>
        <section className="pz-panel">
          <h2>Flight Simulator</h2>
          {flight ? (
            <div className="pz-grid c4">
              <div className="pz-stat"><div><small>Pilot level</small><strong>{flight.level} · {flight.levelTitle}</strong></div></div>
              <div className="pz-stat"><div><small>Flights</small><strong>{flight.completedFlights}</strong></div></div>
              <div className="pz-stat"><div><small>Flight hours</small><strong>{flight.hours} h</strong></div></div>
              <div className="pz-stat"><div><small>Distance</small><strong>{flight.distanceKm.toLocaleString('en-IN')} km</strong></div></div>
            </div>
          ) : <p style={{ color: 'var(--pz-text2)', margin: 0 }}>No flight data yet.</p>}
        </section>
        <section className="pz-panel">
          <h2>Achievements</h2>
          <div className="pz-ach">{(career?.achievements ?? []).map((a) => <div key={a.id} className={a.unlocked ? '' : 'off'}><b>{a.title}</b><small>{a.description}</small></div>)}</div>
        </section>
        <section className="pz-panel">
          <h2>Game History</h2>
          {results && results.length > 0 ? (
            <table className="pz-table"><thead><tr><th>Train</th><th>Score</th><th>On-time</th><th>Overspeed</th><th>SPADs</th><th>Date (IST)</th></tr></thead>
              <tbody>{results.slice(0, 10).map((r) => <tr key={r.resultId}><td>{r.trainNumber}</td><td>{r.score}</td><td>{r.onTimeStops}/{r.totalStops}</td><td>{r.overspeedViolations}</td><td>{r.signalViolations}</td><td>{r.completedAt ? new Date(r.completedAt).toLocaleDateString('en-GB') : '—'}</td></tr>)}</tbody></table>
          ) : <p style={{ color: 'var(--pz-text2)', margin: 0 }}>No completed journeys yet. Play a mission to see your history here.</p>}
        </section>
      </div>
    </PlayZoneShell>
  );
}
