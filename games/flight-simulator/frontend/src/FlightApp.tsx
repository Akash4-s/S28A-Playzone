import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from './ui/icons';
import { navigate, usePath, viewFromPath, type FlightView } from './router';
import { Shell } from './ui/Shell';
import { platform } from './integration/platform';
import { flightApi } from './api';
import { loadAirports } from './airports';
import { ACHIEVEMENT_LIST, AIRCRAFT, AIRLINES, LEVELS, MISSIONS, WEATHER, airportSuits, getAircraft, levelForXp, maxRunwayM, requiredRunwayM, runwayHeading } from '@s28a/flight-contracts';
import type { Airport, FlightMetrics, FlightMission, FlightPlan, FlightProgress, HistoryItem, TimeOfDay, WeatherId } from '@s28a/flight-contracts';
import { FlightSim, type SimSettings } from './FlightSim';
import { Globe } from './Globe';
import { haversineKm } from './geo';
import './flight.css';

const inr = (n: number) => Math.round(n).toLocaleString('en-IN');
const rand = () => Math.random().toString(36).slice(2, 7);
const SETTINGS_KEY = 's28a.flight.settings.v1';
const PLAN_KEY = 's28a.flight.activePlan.v1';
const DRAFT_KEY = 's28a.flight.draft.v1';
const loadSettings = (): SimSettings & { mode: 'BEGINNER' | 'ADVANCED' } => { try { return { quality: 'MEDIUM', volume: 70, mode: 'BEGINNER', ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')) }; } catch { return { quality: 'MEDIUM', volume: 70, mode: 'BEGINNER' }; } };

interface Draft { missionId: string | null; aircraftId: string; airlineId: string | null; from: string; to: string; weather: WeatherId; time: TimeOfDay; fuelKg: number | null; payloadPct: number; fromRunway: string; toRunway: string }
const defaultDraft = (): Draft => ({ missionId: null, aircraftId: 'C172', airlineId: 'PZA', from: 'JAI', to: 'JAI', weather: 'CLEAR', time: 'DAY', fuelKg: null, payloadPct: 60, fromRunway: '', toRunway: '' });
const loadDraft = (): Draft => { try { return { ...defaultDraft(), ...(JSON.parse(sessionStorage.getItem(DRAFT_KEY) || '{}')) }; } catch { return defaultDraft(); } };

function cruiseAltFor(ac: ReturnType<typeof getAircraft>, km: number) { const cap = ac.ceilingFt - 1000; const want = ac.kind === 'piston' ? 4500 : ac.kind === 'turboprop' ? 18000 : km < 400 ? 22000 : km < 1000 ? 30000 : 36000; return Math.min(cap, want); }
function fuelRequired(ac: ReturnType<typeof getAircraft>, km: number) { const h = km / (ac.cruiseKts * 1.852 * 0.92) + 0.18; return Math.round(ac.burnKgPerHr * (h * 1.05 + 0.5)); } // trip + contingency + ~30 min reserve (game values)

export function FlightApp() {
  const path = usePath(); const vr = viewFromPath(path); const view: FlightView = vr === 'notfound' ? 'home' : vr;
  const [airports, setAirports] = useState<Airport[] | null>(null);
  const [progress, setProgress] = useState<FlightProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraftState] = useState<Draft>(loadDraft);
  const [activePlan, setActivePlan] = useState<FlightPlan | null>(() => { try { return JSON.parse(sessionStorage.getItem(PLAN_KEY) || 'null') as FlightPlan | null; } catch { return null; } });
  const [result, setResult] = useState<{ item: HistoryItem; leveledUp: boolean; newAchievements: string[]; duplicate: boolean } | null>(null);
  const [settings, setSettingsState] = useState(loadSettings);
  const setDraft = (p: Partial<Draft>) => setDraftState((d) => { const n = { ...d, ...p }; try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });
  const setSettings = (p: Partial<typeof settings>) => setSettingsState((s) => { const n = { ...s, ...p }; try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(n)); } catch { /* ignore */ } return n; });

  useEffect(() => { loadAirports().then(setAirports).catch((e: Error) => setError(`Could not load airport data: ${e.message}`)); }, []);
  const refresh = useCallback(() => flightApi.getProgress().then(setProgress).catch((e: Error) => setError(e.message)), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const apt = (code: string) => airports?.find((a) => a.iata === code);
  const level = progress ? levelForXp(progress.xp) : LEVELS[0];
  const nextLevel = LEVELS.find((l) => l.level === level.level + 1);

  const pickMission = (m: FlightMission) => {
    const ac = m.aircraftIds[0];
    setDraft({ missionId: m.id, aircraftId: progress?.unlockedAircraft.find((a) => m.aircraftIds.includes(a)) ?? ac, from: m.from, to: m.to, weather: m.weather, time: m.time, fuelKg: null, fromRunway: '', toRunway: '', airlineId: AIRLINES.find((a) => a.fleet.includes(ac))?.id ?? 'PZA' });
    navigate('/plan');
  };

  const startFlight = async (plan: FlightPlan) => {
    try { await flightApi.startSession(plan); setError(null); } catch (e) { setError((e as Error).message); return; }
    try { sessionStorage.setItem(PLAN_KEY, JSON.stringify(plan)); } catch { /* ignore */ }
    setActivePlan(plan); setResult(null); navigate('/fly');
  };
  const onFinish = async (m: FlightMetrics) => {
    if (!activePlan) return;
    try {
      const res = await flightApi.complete(activePlan, m);
      setResult({ item: res.result, leveledUp: res.leveledUp, newAchievements: res.newAchievements, duplicate: res.duplicate }); setProgress(res.progress);
    } catch (e) { setError((e as Error).message); }
    try { sessionStorage.removeItem(PLAN_KEY); } catch { /* ignore */ }
    navigate('/results', { replace: true });
  };
  const abort = async () => { if (activePlan) await flightApi.abandon(activePlan.sessionId).catch(() => undefined); try { sessionStorage.removeItem(PLAN_KEY); } catch { /* ignore */ } setActivePlan(null); void refresh(); navigate('/'); };
  const continueFlight = () => { const p = progress?.activeSession?.plan as FlightPlan | undefined; if (p) { setActivePlan(p); try { sessionStorage.setItem(PLAN_KEY, JSON.stringify(p)); } catch { /* ignore */ } navigate('/fly'); } };

  // ---------------- FLY
  if (view === 'fly') {
    if (!activePlan || !airports) return <FlightFrame progress={progress} tab="plan" level={level.title}><div className="pz-page">{!airports ? <p>Loading airports…</p> : <div className="pz-panel"><h2>No active flight</h2><p>Plan a flight first.</p><button type="button" className="pz-btn" onClick={() => navigate('/plan')}>Plan a flight</button></div>}</div></FlightFrame>;
    const from = apt(activePlan.from)!, to = apt(activePlan.to)!;
    return <FlightSim plan={activePlan} from={from} to={to} settings={settings} onFinish={onFinish} onExit={abort} onCheckpoint={(snap) => { void flightApi.checkpoint(activePlan.sessionId, snap); }} />;
  }

  return (
    <FlightFrame progress={progress} tab={view} level={level.title}>
      <div className="pz-page">
        {error && <div className="pz-note" role="alert">{error}</div>}
        {view === 'home' && <Dashboard progress={progress} airports={airports} levelTitle={level.title} nextXp={nextLevel?.xp} onContinue={continueFlight} />}
        {view === 'missions' && <Missions progress={progress} level={level.level} onPick={pickMission} filter="MISSION" apt={apt} />}
        {view === 'airports' && <Airports airports={airports} aircraftId={draft.aircraftId} onUse={(code, as) => { setDraft(as === 'from' ? { from: code, fromRunway: '', missionId: null } : { to: code, toRunway: '', missionId: null }); navigate('/plan'); }} />}
        {view === 'hangar' && <Hangar progress={progress} level={level.level} selected={draft.aircraftId} onSelect={(id) => { setDraft({ aircraftId: id, missionId: null, airlineId: AIRLINES.find((a) => a.fleet.includes(id))?.id ?? 'PZA' }); navigate('/plan'); }} />}
        {view === 'plan' && airports && progress && <Planner airports={airports} progress={progress} draft={draft} setDraft={setDraft} settings={settings} onStart={startFlight} />}
        {view === 'results' && <Results result={result} onAgain={() => navigate('/plan')} apt={apt} />}
        {view === 'history' && <History progress={progress} />}
        {view === 'settings' && <Settings settings={settings} setSettings={setSettings} />}
        {view === 'home' && airports === null && !error && <p style={{ color: 'var(--pz-text2)' }}>Loading airport database…</p>}
      </div>
    </FlightFrame>
  );
}

const TABS: Array<{ id: FlightView; label: string; icon: Parameters<typeof Icon>[0]['name'] }> = [
  { id: 'home', label: 'Dashboard', icon: 'gauge' }, { id: 'missions', label: 'Missions', icon: 'flag' }, { id: 'plan', label: 'Flight Plan', icon: 'route' }, { id: 'airports', label: 'Airports', icon: 'pin' },
  { id: 'hangar', label: 'Hangar', icon: 'train' }, { id: 'history', label: 'History', icon: 'clock' }, { id: 'settings', label: 'Settings', icon: 'settings' },
];
function FlightFrame({ children, progress, tab, level }: { children: React.ReactNode; progress: FlightProgress | null; tab: FlightView; level: string }) {
  return (
    <Shell title="Flight Simulator" subtitle={`${level} · Indian skies`} progress={progress}>
      <nav className="fl-tabs" aria-label="Flight Simulator sections">
        {platform.platformUrl && <a className="fl-back" href={platform.platformUrl}><Icon name="gamepad" size={16} /> PlayZone</a>}
        {TABS.map((t) => <button key={t.id} type="button" className={tab === t.id || (tab === 'results' && t.id === 'plan') ? 'on' : ''} onClick={() => navigate(t.id === 'home' ? '/' : `/${t.id}`)}><Icon name={t.icon} size={16} /> {t.label}</button>)}
      </nav>
      {children}
    </Shell>
  );
}

function Dashboard({ progress, airports, levelTitle, nextXp, onContinue }: { progress: FlightProgress | null; airports: Airport[] | null; levelTitle: string; nextXp?: number; onContinue: () => void }) {
  const p = progress; const xpPct = p && nextXp ? Math.min(100, Math.round(((p.xp - (LEVELS.find((l) => l.title === levelTitle)?.xp ?? 0)) / (nextXp - (LEVELS.find((l) => l.title === levelTitle)?.xp ?? 0))) * 100)) : 100;
  const tiles: Array<[string, string, string, () => void, boolean?]> = [
    ['Continue Flight', 'Resume your unfinished flight (restarts from the runway)', 'play', onContinue, !p?.activeSession], ['Free Flight', 'Any unlocked aircraft, any suitable airport', 'route', () => navigate('/plan')],
    ['Career Missions', 'Indian routes with rewards & unlocks', 'flag', () => navigate('/missions')], ['Airport Selection', `${airports?.length ?? '…'} verified Indian airports`, 'pin', () => navigate('/airports')],
    ['Aircraft Hangar', `${AIRCRAFT.length} aircraft, different handling`, 'train', () => navigate('/hangar')], ['Flight History', 'Scores & landings', 'clock', () => navigate('/history')],
  ];
  return (
    <>
      <div className="pz-grid c4">
        <div className="pz-panel pz-stat"><span className="ic"><Icon name="award" size={26} /></span><div><small>Level</small><strong>{p?.level ?? 1} · {levelTitle}</strong></div></div>
        <div className="pz-panel pz-stat"><span className="ic"><Icon name="clock" size={26} /></span><div><small>Flight hours</small><strong>{p?.hours ?? 0} h</strong></div></div>
        <div className="pz-panel pz-stat"><span className="ic"><Icon name="route" size={26} /></span><div><small>Distance flown</small><strong>{inr(p?.distanceKm ?? 0)} km</strong></div></div>
        <div className="pz-panel pz-stat"><span className="ic"><Icon name="pin" size={26} /></span><div><small>Airports visited</small><strong>{p?.visited.length ?? 0}</strong></div></div>
      </div>
      <div className="pz-grid c2">
        <section className="pz-panel"><h2>Pilot progress</h2><p style={{ margin: '0 0 8px', color: 'var(--pz-text2)' }}>{p?.xp ?? 0} XP{nextXp ? ` · next level at ${nextXp} XP` : ' · max level'} · {p?.completedFlights ?? 0} flights completed · {p?.unlockedAircraft.length ?? 0}/{AIRCRAFT.length} aircraft unlocked</p><div className="pz-bar" style={{ width: '100%' }}><i style={{ width: `${xpPct}%` }} /></div>
          <div className="fl-tiles">{tiles.map(([t, d, ic, fn, dis]) => <button key={t} type="button" className="fl-tile" disabled={dis} onClick={fn}><Icon name={ic as 'play'} size={24} /><b>{t}</b><small>{d}</small></button>)}</div></section>
        <section className="pz-panel"><h2>Indian airports on the globe</h2>{airports ? <Globe airports={airports} height={300} /> : <p>Loading…</p>}<small style={{ color: 'var(--pz-muted)' }}>Drag to rotate · scroll to zoom. NASA Blue Marble texture (public domain).</small></section>
      </div>
      <section className="pz-panel"><h2>Achievements</h2><div className="pz-ach">{ACHIEVEMENT_LIST.map((a) => <div key={a.id} className={p?.achievements.includes(a.id) ? '' : 'off'}><b>{a.title}</b><small>+{a.xp} XP</small></div>)}</div></section>
    </>
  );
}

function Missions({ progress, level, onPick, apt }: { progress: FlightProgress | null; level: number; onPick: (m: FlightMission) => void; filter: 'MISSION'; apt: (c: string) => Airport | undefined }) {
  const [tab, setTab] = useState<'ALL' | 'TRAINING' | 'MISSION'>('ALL');
  const list = MISSIONS.filter((m) => tab === 'ALL' || m.type === tab);
  return (
    <>
      <div className="pz-tabs">{(['ALL', 'TRAINING', 'MISSION'] as const).map((t) => <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'ALL' ? 'All' : t === 'TRAINING' ? 'Training Academy' : 'Career Missions'}</button>)}</div>
      <div className="fl-missions">
        {list.map((m) => { const done = progress?.completed[m.id]; const locked = level < m.unlockLevel; const from = apt(m.from), to = apt(m.to);
          const km = from && to ? Math.round(haversineKm(from.lat, from.lon, to.lat, to.lon)) : null;
          return (
            <article key={m.id} className={`pz-panel fl-mission ${locked ? 'locked' : ''}`}>
              <div className="fl-m-head"><span className={`fl-chip ${m.difficulty.toLowerCase()}`}>{m.difficulty}</span><span className="fl-chip">{m.type === 'TRAINING' ? 'Training' : `Mission ${m.order - 2}`}</span>{done && <span className="fl-chip ok">Best {done.bestScore}</span>}</div>
              <h3>{m.title}</h3><p>{m.description}</p>
              <div className="fl-m-meta"><span><Icon name="route" size={14} /> {m.from}{m.from !== m.to ? ` → ${m.to}` : ' (circuit)'}{km ? ` · ${inr(km)} km` : ''}</span><span>{AIRCRAFT.filter((a) => m.aircraftIds.includes(a.id)).map((a) => a.model).join(' / ')}</span><span>Weather: {WEATHER.find((w) => w.id === m.weather)?.label}</span><span>{m.time.toLowerCase()}</span></div>
              <ul>{m.objectives.map((o) => <li key={o}><Icon name="check" size={13} /> {o}</li>)}</ul>
              <div className="fl-m-foot"><span>+{m.rewardXp} XP · +{m.rewardPoints} pts · pass {m.minScore}</span><button type="button" className="pz-btn" disabled={locked} onClick={() => onPick(m)}>{locked ? `Unlocks at level ${m.unlockLevel}` : done ? 'Replay' : 'Fly'}</button></div>
            </article>
          ); })}
      </div>
    </>
  );
}

function Airports({ airports, aircraftId, onUse }: { airports: Airport[] | null; aircraftId: string; onUse: (iata: string, as: 'from' | 'to') => void }) {
  const [q, setQ] = useState(''); const [cat, setCat] = useState('ALL'); const [sel, setSel] = useState<string | null>(null);
  const ac = getAircraft(aircraftId);
  const list = useMemo(() => (airports ?? []).filter((a) => (cat === 'ALL' || a.category === cat || a.environment === cat) && `${a.name} ${a.city} ${a.iata} ${a.icao}`.toLowerCase().includes(q.toLowerCase())), [airports, q, cat]);
  const a = airports?.find((x) => x.iata === (sel ?? list[0]?.iata));
  if (!airports) return <p>Loading airports…</p>;
  return (
    <div className="pz-grid c2 fl-airports">
      <section className="pz-panel"><h2>Airports ({list.length})</h2>
        <input className="fl-input" placeholder="Search name, city, IATA or ICAO" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="pz-tabs" style={{ margin: '8px 0' }}>{['ALL', 'INTERNATIONAL', 'DOMESTIC', 'REGIONAL', 'MOUNTAIN', 'COASTAL', 'DESERT', 'NORTHEAST', 'ISLAND', 'METRO'].map((c) => <button key={c} type="button" className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c[0] + c.slice(1).toLowerCase()}</button>)}</div>
        <div className="fl-ap-list">{list.map((x) => <button key={x.iata} type="button" className={x.iata === a?.iata ? 'on' : ''} onClick={() => setSel(x.iata)}><b>{x.iata}</b><span>{x.name}<small>{x.city}, {x.state} · {x.category.toLowerCase()}</small></span><em>{maxRunwayM(x)} m</em></button>)}</div>
      </section>
      {a && (
        <section className="pz-panel"><h2>{a.name}</h2>
          <p style={{ color: 'var(--pz-text2)', margin: '0 0 8px' }}>{a.iata} / {a.icao} · {a.city}, {a.state} · {a.lat.toFixed(4)}°, {a.lon.toFixed(4)}° · elevation {a.elevationM ?? 'n/a'} m · {a.category.toLowerCase()} · environment: {a.environment.toLowerCase()}</p>
          <table className="pz-table"><thead><tr><th>Runway</th><th>Length</th><th>Surface</th><th>Heading</th></tr></thead><tbody>{a.runways.map((r) => <tr key={r.le + r.he}><td>{r.le}/{r.he}</td><td>{r.lengthM} m</td><td>{r.surface ?? 'n/a'}</td><td>{r.leHeading !== null ? `${Math.round(r.leHeading)}°` : 'n/a'}{r.headingSource !== 'dataset' ? '*' : ''}</td></tr>)}</tbody></table>
          <p className={airportSuits(a, ac).ok ? 'fl-ok' : 'fl-bad'}>{ac.model}: {airportSuits(a, ac).reason}</p>
          <p className="pz-note">Terminals & facilities: unavailable in the source data. Status: {a.operationalStatus}. *heading derived from runway number. Data: OurAirports (public domain).</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button type="button" className="pz-btn" onClick={() => onUse(a.iata, 'from')}>Use as departure</button><button type="button" className="pz-btn ghost" onClick={() => onUse(a.iata, 'to')}>Use as destination</button></div>
          <div style={{ marginTop: 12 }}><Globe airports={airports} from={a.iata} height={220} /></div>
        </section>
      )}
    </div>
  );
}

function Hangar({ progress, level, selected, onSelect }: { progress: FlightProgress | null; level: number; selected: string; onSelect: (id: string) => void }) {
  return (
    <>
      <p className="pz-note">Specifications are approximate public manufacturer figures; handling values are game-simulation parameters, not certified data. More aircraft (A321neo, 737 MAX, wide-bodies, cargo, helicopters) are planned and can be added in the aircraft data file.</p>
      <div className="fl-hangar">
        {AIRCRAFT.map((a) => { const locked = !(progress?.unlockedAircraft.includes(a.id) ?? a.unlockLevel <= level);
          return (
            <article key={a.id} className={`pz-panel fl-ac ${locked ? 'locked' : ''} ${selected === a.id ? 'sel' : ''}`}>
              <div className="fl-ac-head"><span className="fl-chip">{a.category}</span><span className={`fl-chip ${a.difficulty.toLowerCase()}`}>{a.difficulty}</span></div>
              <h3>{a.manufacturer} {a.model}</h3>
              <dl className="fl-specs"><dt>Passengers</dt><dd>{a.pax}</dd><dt>Range</dt><dd>{inr(a.rangeKm)} km</dd><dt>Cruise</dt><dd>{a.cruiseKts} kt</dd><dt>Max speed</dt><dd>{a.maxKts} kt</dd><dt>Ceiling</dt><dd>{inr(a.ceilingFt)} ft</dd><dt>MTOW</dt><dd>{inr(a.mtowKg)} kg</dd><dt>Engines</dt><dd>{a.engines} × {a.engineType}</dd><dt>Rotation (Vr)</dt><dd>{a.vRkt} kt</dd><dt>Runway needed</dt><dd>≥ {requiredRunwayM(a)} m</dd></dl>
              <button type="button" className="pz-btn" disabled={locked} onClick={() => onSelect(a.id)}>{locked ? `Unlocks at level ${a.unlockLevel}` : 'Select & plan a flight'}</button>
            </article>
          ); })}
      </div>
    </>
  );
}

function Planner({ airports, progress, draft, setDraft, settings, onStart }: { airports: Airport[]; progress: FlightProgress; draft: Draft; setDraft: (p: Partial<Draft>) => void; settings: ReturnType<typeof loadSettings>; onStart: (p: FlightPlan) => void }) {
  const mission = MISSIONS.find((m) => m.id === draft.missionId) ?? null;
  const ac = getAircraft(draft.aircraftId); const from = airports.find((a) => a.iata === draft.from) ?? airports[0]; const to = airports.find((a) => a.iata === draft.to) ?? from;
  const km = Math.round(haversineKm(from.lat, from.lon, to.lat, to.lon)); const same = from.iata === to.iata;
  const unlocked = progress.unlockedAircraft;
  const rwOptions = (a: Airport) => a.runways.flatMap((r) => [{ id: r.le, r }, { id: r.he, r }]);
  const fromRw = draft.fromRunway || rwOptions(from)[0]?.id; const toRw = draft.toRunway || rwOptions(to)[0]?.id;
  const need = same ? 0 : fuelRequired(ac, km); const minFuel = Math.min(ac.fuelKg, Math.max(need, ac.burnKgPerHr * (same ? 0.8 : 1)));
  const fuel = draft.fuelKg ?? Math.min(ac.fuelKg, Math.round(minFuel * 1.1));
  const okFrom = airportSuits(from, ac), okTo = airportSuits(to, ac);
  const rangeOk = same || km <= ac.rangeKm * 0.9;
  const missionOk = !mission || (mission.aircraftIds.includes(ac.id) && mission.from === from.iata && mission.to === to.iata);
  const allowed = unlocked.includes(ac.id);
  const airlines = AIRLINES.filter((a) => a.fleet.includes(ac.id));
  const [checks, setChecks] = useState<boolean[]>([false, false, false, false, false]);
  const items = ['Takeoff flaps will be set (F)', `Fuel ${inr(fuel)} kg checked against the trip`, 'Altimeter, heading and runway confirmed', 'Controls free and correct, brakes set', 'Doors closed · cabin ready'];
  const reasons: string[] = []; if (!allowed) reasons.push(`${ac.model} is locked (level ${ac.unlockLevel}).`); if (!okFrom.ok) reasons.push(`Departure: ${okFrom.reason}`); if (!okTo.ok) reasons.push(`Destination: ${okTo.reason}`);
  if (!rangeOk) reasons.push(`Distance ${inr(km)} km exceeds ${ac.model} practical range.`); if (!missionOk) reasons.push('This mission requires its own route and an allowed aircraft.'); if (fuel < minFuel * 0.95 && !same) reasons.push('Not enough fuel for the trip + reserve.');
  const ready = reasons.length === 0 && checks.every(Boolean);
  const airline = airlines.find((a) => a.id === draft.airlineId) ?? airlines[0] ?? null;
  const start = () => onStart({ missionId: draft.missionId, aircraftId: ac.id, airlineId: airline?.id ?? null, from: from.iata, to: to.iata, fromRunway: fromRw, toRunway: toRw, weather: draft.weather, time: draft.time, fuelKg: fuel, payloadPct: draft.payloadPct, mode: settings.mode, flightNumber: airline ? airline.flightNo(100 + Math.floor(Math.random() * 899)) : `PZ-${100 + Math.floor(Math.random() * 899)}`, sessionId: `fs_${Date.now()}_${rand()}`, cruiseAltFt: cruiseAltFor(ac, km), distanceKm: km });
  const sel = (label: string, value: string, opts: Array<[string, string]>, on: (v: string) => void, disabled?: boolean) => <label className="fl-field"><span>{label}</span><select value={value} disabled={disabled} onChange={(e) => on(e.target.value)}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;
  const aptOpts = airports.map((a) => [a.iata, `${a.iata} — ${a.name}`] as [string, string]);
  return (
    <div className="pz-grid c2 fl-plan">
      <section className="pz-panel">
        <h2>{mission ? mission.title : 'Free flight plan'}</h2>
        {mission && <p className="pz-note">Mission flight: route, weather and time are fixed. <button type="button" className="fl-link" onClick={() => setDraft({ missionId: null })}>Switch to free flight</button></p>}
        <div className="fl-fields">
          {sel('Aircraft', ac.id, AIRCRAFT.map((a) => [a.id, `${a.manufacturer} ${a.model}${unlocked.includes(a.id) ? '' : ` (locked · L${a.unlockLevel})`}`]), (v) => setDraft({ aircraftId: v, airlineId: AIRLINES.find((x) => x.fleet.includes(v))?.id ?? null, fuelKg: null }))}
          {sel('Airline / operator', airline?.id ?? '', airlines.map((a) => [a.id, a.name]), (v) => setDraft({ airlineId: v }))}
          {sel('Departure', from.iata, aptOpts, (v) => setDraft({ from: v, fromRunway: '' }), !!mission)}
          {sel('Departure runway', fromRw, rwOptions(from).map((o) => [o.id, `${o.id} · ${o.r.lengthM} m`]), (v) => setDraft({ fromRunway: v }))}
          {sel('Destination', to.iata, aptOpts, (v) => setDraft({ to: v, toRunway: '' }), !!mission)}
          {sel('Arrival runway', toRw, rwOptions(to).map((o) => [o.id, `${o.id} · ${o.r.lengthM} m`]), (v) => setDraft({ toRunway: v }))}
          {sel('Weather (simulated)', draft.weather, WEATHER.map((w) => [w.id, w.label]), (v) => setDraft({ weather: v as WeatherId }), !!mission)}
          {sel('Time of day', draft.time, [['DAWN', 'Dawn'], ['DAY', 'Day'], ['DUSK', 'Dusk'], ['NIGHT', 'Night']], (v) => setDraft({ time: v as TimeOfDay }), !!mission)}
        </div>
        <label className="fl-field"><span>Fuel: {inr(fuel)} kg (trip + reserve ≈ {inr(minFuel)} kg · tank {inr(ac.fuelKg)} kg)</span><input type="range" min={Math.round(ac.fuelKg * 0.1)} max={ac.fuelKg} value={fuel} onChange={(e) => setDraft({ fuelKg: Number(e.target.value) })} /></label>
        <label className="fl-field"><span>Payload: {draft.payloadPct}% ({Math.round((ac.pax * draft.payloadPct) / 100)} pax / {inr(Math.round((ac.cargoKg * draft.payloadPct) / 100))} kg cargo)</span><input type="range" min={0} max={100} value={draft.payloadPct} onChange={(e) => setDraft({ payloadPct: Number(e.target.value) })} /></label>
        <h3 style={{ margin: '12px 0 6px' }}>Pre-flight checklist</h3>
        <div className="fl-checks">{items.map((t, i) => <label key={t}><input type="checkbox" checked={checks[i]} onChange={() => setChecks((c) => c.map((v, j) => (j === i ? !v : v)))} /> {t}</label>)}</div>
        {reasons.map((r) => <p key={r} className="fl-bad">⚠ {r}</p>)}
        <button type="button" className="pz-btn" style={{ marginTop: 10 }} disabled={!ready} onClick={start}><Icon name="play" size={16} /> Start flight ({settings.mode.toLowerCase()} mode)</button>
      </section>
      <section className="pz-panel">
        <h2>Route</h2>
        <Globe airports={airports} from={from.iata} to={to.iata} height={300} />
        <dl className="fl-specs" style={{ marginTop: 10 }}><dt>Distance</dt><dd>{same ? 'circuit' : `${inr(km)} km (great-circle)`}</dd><dt>Cruise altitude</dt><dd>FL{Math.round(cruiseAltFor(ac, km) / 100)}</dd><dt>Est. flight time</dt><dd>{same ? '—' : `${Math.floor(km / (ac.cruiseKts * 1.852 * 0.92) + 0.18)} h ${Math.round(((km / (ac.cruiseKts * 1.852 * 0.92) + 0.18) % 1) * 60)} min`}</dd>
          <dt>Departure</dt><dd>{from.name} · {fromRw} · hdg {Math.round(runwayHeading(from.runways.find((r) => r.le === fromRw || r.he === fromRw) ?? from.runways[0], from.runways.find((r) => r.le === fromRw) ? 'le' : 'he'))}°</dd><dt>Arrival</dt><dd>{to.name} · {toRw}</dd></dl>
        <p className="pz-note">Waypoints: this release flies the great-circle route in time-compressed cruise (no waypoint database yet). Weather is simulated, never live.</p>
      </section>
    </div>
  );
}

function Results({ result, onAgain, apt }: { result: { item: HistoryItem; leveledUp: boolean; newAchievements: string[]; duplicate: boolean } | null; onAgain: () => void; apt: (c: string) => Airport | undefined }) {
  if (!result) return <div className="pz-panel"><h2>No result</h2><button type="button" className="pz-btn" onClick={() => navigate('/')}>Dashboard</button></div>;
  const r = result.item; const m = MISSIONS.find((x) => x.id === r.missionId);
  return (
    <section className="pz-panel fl-results">
      <h2>{r.outcome === 'LANDED' ? 'Flight complete' : r.outcome === 'CRASHED' ? 'Flight failed — crashed' : 'Flight aborted'}</h2>
      <p style={{ color: 'var(--pz-text2)' }}>{apt(r.from)?.city ?? r.from} → {apt(r.to)?.city ?? r.to} · {getAircraft(r.aircraftId).model} · {inr(r.distanceKm)} km · {r.durationMin} min</p>
      <div className="pz-grid c4"><div className="pz-panel pz-stat"><div><small>Final score</small><strong>{r.finalScore}</strong></div></div><div className="pz-panel pz-stat"><div><small>Sink rate</small><strong>{r.sinkRateFpm} ft/min</strong></div></div><div className="pz-panel pz-stat"><div><small>XP earned</small><strong>+{r.xpGained}</strong></div></div><div className="pz-panel pz-stat"><div><small>Points</small><strong>+{r.pointsGained}</strong></div></div></div>
      <table className="pz-table"><thead><tr><th>Takeoff</th><th>Navigation</th><th>Landing</th><th>Fuel</th><th>ATC</th><th>Safety</th></tr></thead><tbody><tr>{(['takeoff', 'navigation', 'landing', 'fuel', 'atc', 'safety'] as const).map((k) => <td key={k}>{r.scores[k]}</td>)}</tr></tbody></table>
      {m && <p>{r.finalScore >= m.minScore ? '✅ Mission passed' : `Mission needs ${m.minScore}+ — try again.`}</p>}
      {r.notes.map((n) => <p key={n} className="fl-bad">• {n}</p>)}
      {result.leveledUp && <p className="fl-ok">🎉 Level up! New aircraft and missions may be unlocked.</p>}
      {result.newAchievements.map((id) => <p key={id} className="fl-ok">🏅 Achievement: {ACHIEVEMENT_LIST.find((a) => a.id === id)?.title}</p>)}
      {result.duplicate && <p className="pz-note">This session was already counted — no duplicate rewards.</p>}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}><button type="button" className="pz-btn" onClick={onAgain}>Fly again</button><button type="button" className="pz-btn ghost" onClick={() => navigate('/missions')}>Missions</button><button type="button" className="pz-btn ghost" onClick={() => navigate('/')}>Dashboard</button></div>
    </section>
  );
}

function History({ progress }: { progress: FlightProgress | null }) {
  const h = progress?.history ?? [];
  return <section className="pz-panel"><h2>Flight history</h2>{h.length === 0 ? <p style={{ color: 'var(--pz-text2)' }}>No flights yet.</p> : <table className="pz-table"><thead><tr><th>Date</th><th>Route</th><th>Aircraft</th><th>Outcome</th><th>Score</th><th>Sink</th><th>XP</th></tr></thead><tbody>{h.map((r) => <tr key={r.sessionId}><td>{new Date(r.completedAt).toLocaleDateString('en-GB')}</td><td>{r.from} → {r.to}</td><td>{getAircraft(r.aircraftId).model}</td><td>{r.outcome}</td><td>{r.finalScore}</td><td>{r.sinkRateFpm} fpm</td><td>+{r.xpGained}</td></tr>)}</tbody></table>}</section>;
}

function Settings({ settings, setSettings }: { settings: ReturnType<typeof loadSettings>; setSettings: (p: Partial<ReturnType<typeof loadSettings>>) => void }) {
  return (
    <section className="pz-panel" style={{ maxWidth: 560 }}>
      <h2>Settings</h2>
      <div className="fl-fields" style={{ gridTemplateColumns: '1fr' }}>
        <label className="fl-field"><span>Graphics quality</span><select value={settings.quality} onChange={(e) => setSettings({ quality: e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' })}><option value="LOW">Low (fewer clouds, 1× pixel ratio)</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>
        <label className="fl-field"><span>Flight mode</span><select value={settings.mode} onChange={(e) => setSettings({ mode: e.target.value as 'BEGINNER' | 'ADVANCED' })}><option value="BEGINNER">Beginner — assisted rotation & flare, auto-level</option><option value="ADVANCED">Advanced — manual flight</option></select></label>
        <label className="fl-field"><span>Volume: {settings.volume}% (audio not implemented yet)</span><input type="range" min={0} max={100} value={settings.volume} onChange={(e) => setSettings({ volume: Number(e.target.value) })} /></label>
      </div>
    </section>
  );
}
