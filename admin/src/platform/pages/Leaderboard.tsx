import { useState } from 'react';
import { PlayZoneShell, useCareer } from '../PlayZoneShell';

const RANGES = ['Daily', 'Weekly', 'Monthly', 'All Time'] as const;

export function LeaderboardPage() {
  const { career } = useCareer();
  const [range, setRange] = useState<(typeof RANGES)[number]>('All Time');
  const me = { name: career?.displayName ?? 'You', points: career?.totalEarnedPoints ?? 0, missions: career?.completedMissionsCount ?? 0, badges: career?.achievements.filter((a) => a.unlocked).length ?? 0 };
  return (
    <PlayZoneShell career={career} title="Leaderboard" subtitle="See how you rank">
      <div className="pz-page">
        <div className="pz-tabs" role="tablist">{RANGES.map((r) => <button key={r} type="button" className={r === range ? 'on' : ''} onClick={() => setRange(r)}>{r}</button>)}</div>
        <p className="pz-note">A global leaderboard needs a backend ranking API with accounts for all players, which does not exist yet. Until then this shows only your own standing on this device; {range !== 'All Time' ? `the ${range.toLowerCase()} filter will apply once timestamps are ranked server-side.` : 'no other players are listed.'}</p>
        <section className="pz-panel">
          <table className="pz-table"><thead><tr><th>Rank</th><th>Player</th><th>Points</th><th>Missions</th><th>Badges</th></tr></thead>
            <tbody><tr className="me"><td>#1</td><td>{me.name} (you)</td><td>{me.points.toLocaleString('en-IN')}</td><td>{me.missions} / {career?.totalMissionsCount ?? 50}</td><td>{me.badges}</td></tr></tbody></table>
        </section>
      </div>
    </PlayZoneShell>
  );
}
