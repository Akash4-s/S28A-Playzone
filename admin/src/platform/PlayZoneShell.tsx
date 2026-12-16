import { useEffect, useState, type ReactNode } from 'react';
import { adminApi } from '../games/train/api';
import { Icon, type IconName } from '../shared/icons';
import { navigate, usePath } from '../shared/router';
import type { CareerProfileResponse } from '../games/train/types';
import './pz.css';

const NAV: Array<{ label: string; icon: IconName; path: string; match: (p: string) => boolean }> = [
  { label: 'Home', icon: 'gamepad', path: '/', match: (p) => p === '/' },
  { label: 'My Profile', icon: 'user', path: '/profile', match: (p) => p === '/profile' },
  { label: 'Missions', icon: 'flag', path: '/game/mission', match: (p) => p === '/game/mission' },
  { label: 'Leaderboard', icon: 'award', path: '/leaderboard', match: (p) => p === '/leaderboard' },
  { label: 'Pricing', icon: 'crown', path: '/pricing', match: (p) => p === '/pricing' },
  { label: 'Settings', icon: 'settings', path: '/game/settings', match: (p) => p === '/game/settings' },
  { label: 'Help & Support', icon: 'info', path: '/help', match: (p) => p === '/help' },
];

/** Hook shared by PlayZone pages: real career profile (progress, XP, missions, subscription). */
export function useCareer() {
  const [career, setCareer] = useState<CareerProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    adminApi.getCareerProfile('pilot-browser')
      .then((p) => { if (live) setCareer(p); })
      .catch((e: Error) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []);
  return { career, error };
}

export function PlayZoneShell({ title, subtitle, children, career, rail = true }: { title?: string; subtitle?: string; children: ReactNode; career: CareerProfileResponse | null; rail?: boolean }) {
  const path = usePath();
  const done = career?.completedMissionsCount ?? 0;
  const total = career?.totalMissionsCount ?? 50;
  const pct = Math.round((done / Math.max(1, total)) * 100);
  const initial = (career?.displayName ?? 'P').slice(0, 1).toUpperCase();

  return (
    <div className={`pz-root ${rail ? '' : 'norail'}`}>
      <div className="pz-bg" aria-hidden="true" />
      {rail && (
      <nav className="pz-rail" aria-label="Main navigation">
        <button type="button" className="pz-logo" onClick={() => navigate('/')} aria-label="S28A PlayZone home"><img src="/images/s28a-logo.png" alt="S28A" /></button>
        <div className="pz-nav">
          {NAV.map((n) => (
            <button key={n.label} type="button" className={`pz-nav-item ${n.match(path) ? 'on' : ''}`} onClick={() => navigate(n.path)} aria-current={n.match(path) ? 'page' : undefined}>
              <Icon name={n.icon} size={26} /><span>{n.label}</span>
            </button>
          ))}
        </div>
        <div className="pz-rail-card"><Icon name="award" size={22} /><span>Play · Compete<br />Win Rewards</span></div>
      </nav>
      )}

      <div className="pz-content">
        <header className="pz-head">
          {!rail && <img className="pz-head-logo" src="/images/s28a-logo.png" alt="S28A" />}
          <div className="pz-title">
            <h1>{title ?? <><span>S28A</span> PlayZone</>}</h1>
            <p>{subtitle ?? 'Play. Explore. Conquer.'}</p>
          </div>
          <div className="pz-head-right">
            <div className="pz-progress" aria-label="Your progress">
              <Icon name="star" size={34} />
              <div><small>Your Progress</small><div className="pz-prog-row"><strong>{career ? `${done} / ${total}` : '— / —'}</strong><div className="pz-bar"><i style={{ width: `${Math.max(pct, done > 0 ? 6 : 0)}%` }} /></div></div></div>
            </div>
            <button type="button" className="pz-avatar" onClick={() => navigate('/profile')} aria-label="Open profile">{initial}<i /></button>
          </div>
        </header>
        <div className="pz-body">{children}</div>
      </div>
    </div>
  );
}
