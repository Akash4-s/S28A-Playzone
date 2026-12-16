import type { ReactNode } from 'react';
import type { FlightProgress } from '@s28a/flight-contracts';
import { platform } from '../integration/platform';

/** Standalone page frame (header + progress chip). Replaces the PlayZone shell the module used inside the platform. */
export function Shell({ title, subtitle, progress, children }: { title: string; subtitle?: string; progress: FlightProgress | null; children: ReactNode }) {
  const lvl = progress?.level ?? 1;
  return (
    <div className="pz-root norail">
      <div className="pz-bg" aria-hidden="true" />
      <div className="pz-content">
        <header className="pz-head">
          <img className="pz-head-logo" src={`${import.meta.env.BASE_URL}images/s28a-logo.png`} alt="S28A" />
          <div className="pz-title"><h1>{title}</h1><p>{subtitle ?? 'Indian skies'}</p></div>
          <div className="pz-head-right">
            <div className="pz-progress" aria-label="Pilot level"><div><small>Pilot level</small><div className="pz-prog-row"><strong>{lvl}</strong><div className="pz-bar"><i style={{ width: `${Math.min(100, ((progress?.xp ?? 0) % 500) / 5)}%` }} /></div></div></div></div>
            {platform.platformUrl && <a className="pz-btn ghost" href={platform.platformUrl}>PlayZone</a>}
          </div>
        </header>
        <div className="pz-body">{children}</div>
      </div>
    </div>
  );
}
