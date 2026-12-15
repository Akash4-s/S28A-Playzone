import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../icons';
import type { CameraMode, DriveMode, ReverserMode, SignallingRegime, SimulationState } from '../simulation';
import { TOP_SPEED_KMH } from '../simulation';
import type { TimeOfDayMode, WeatherKind } from '../world/weatherSystem';
import type { StationMeta, TimetableResponse } from '../../types';
import { SatelliteMap, type MapPoint } from './SatelliteMap';
import './hud.css';

export const TIME_SCALES = [0.25, 0.5, 1, 2, 5, 10, 20, 50];

export interface HudActions {
  setThrottle: (v: number) => void;
  setBrake: (v: number) => void;
  setReverser: (m: ReverserMode) => void;
  toggleDoors: () => void;
  hornDown: () => void;
  hornUp: () => void;
  toggleLights: () => void;
  toggleCabLight: () => void;
  toggleWipers: () => void;
  toggleEBrake: () => void;
  stopTrain: () => void;
  clearAccident: () => void;
  setDriveMode: (m: DriveMode) => void;
  adjustCruise: (d: number) => void;
  setTimeScale: (v: number) => void;
  switchCamera: () => void;
  toggleWalk: () => void;
  switchTrack: () => void;
  selectPlatform: (pf: number) => void;
  setSignallingRegime: (regime: SignallingRegime) => void;
  setWeather: (w: WeatherKind) => void;
  setTimeOfDay: (t: TimeOfDayMode) => void;
  walkStep: (forward: number, strafe: number) => void;
  interactWorld: () => void;
  resetView: () => void;
  switchRake: () => void;
  toggleMute: () => void;
  pause: () => void;
  finish: () => void;
}

export interface YardTrainMarker {
  id: string;
  track: 'UP' | 'DN' | 'LOOP_W' | 'LOOP_E1' | 'LOOP_E2';
  relPos: number; // -1 .. +1 across diagram width
  direction: 1 | -1;
  moving: boolean;
  color: string;
}

export interface SimulatorHudProps {
  hud: SimulationState;
  timetable: TimetableResponse;
  stations?: Record<string, StationMeta>;
  platformOf: (code: string) => number;
  cameraMode: CameraMode;
  rake: 'WAP7' | 'VANDE';
  weather: WeatherKind;
  timeOfDay: TimeOfDayMode;
  muted: boolean;
  walkHint: string | null;
  yardTrains: YardTrainMarker[];
  panelsHidden: boolean;
  onTogglePanels: () => void;
  mapOpen: boolean;
  onToggleMap: () => void;
  actions: HudActions;
}

const ARC_CIRC = 2 * Math.PI * 30;
const ARC_SPAN = (240 / 360) * ARC_CIRC;

function Card({ title, icon, className = '', tools, children }: { title: string; icon: IconName; className?: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className={`sim-card ${className}`}>
      <h4>
        <span><Icon name={icon} size={16} /> {title}</span>
        <span className="sim-card-tools">{tools}</span>
      </h4>
      {children}
    </section>
  );
}

export function RouteMapPanel({ hud, timetable, stations, open, onClose, fold, onFold }: { hud: SimulationState; timetable: TimetableResponse; stations?: Record<string, StationMeta>; open: boolean; onClose: () => void; fold: boolean; onFold: () => void }) {
  const [list, setList] = useState(false);
  if (!open) return null;

  const stops = timetable.stops;
  const coords = stops.map((s) => stations?.[s.stationCode]);
  const haveAll = coords.length > 1 && coords.every((c) => c && c.latitude !== null && c.longitude !== null);
  const d = hud.distanceMeters / 1000;
  let idx = 0;
  for (let i = 0; i < stops.length - 1; i++) if (d >= stops[i].distanceFromOriginKm) idx = i;
  const a = stops[idx], b = stops[Math.min(idx + 1, stops.length - 1)];
  const f = Math.max(0, Math.min(1, (d - a.distanceFromOriginKm) / Math.max(0.001, b.distanceFromOriginKm - a.distanceFromOriginKm)));

  const tools = (
    <>
      <button type="button" className="sim-card-btn" onClick={onFold} title={fold ? 'Expand map (2)' : 'Collapse map (2)'} aria-label="Toggle map size">
        <Icon name={fold ? 'chevDown' : 'chevUp'} size={15} />
      </button>
      <button type="button" className={`sim-card-btn ${list ? 'on' : ''}`} onClick={() => setList((v) => !v)} title="Toggle timetable list" aria-label="Timetable list">
        <Icon name="clock" size={15} />
      </button>
      <button type="button" className="sim-card-btn" onClick={onClose} title="Close map (M)" aria-label="Close map">
        <Icon name="close" size={15} />
      </button>
    </>
  );

  let body: ReactNode;
  if (list) {
    body = (
      <div className="sim-map-list">
        {stops.map((st, i) => (
          <div key={st.sequence} className={i === hud.nextStopIndex ? 'active' : i < hud.nextStopIndex ? 'passed' : ''}>
            <span>{st.sequence}. <strong>{st.stationCode}</strong></span><span>{st.arrival ?? st.departure}</span><span>{st.distanceFromOriginKm} km</span>
          </div>
        ))}
      </div>
    );
  } else if (haveAll) {
    const points: MapPoint[] = stops.map((s, i) => ({
      lat: coords[i]!.latitude as number, lon: coords[i]!.longitude as number, label: s.stationCode,
      state: i < hud.nextStopIndex ? 'passed' : i === hud.nextStopIndex ? 'next' : 'future',
    }));
    const pa = points[idx], pb = points[Math.min(idx + 1, points.length - 1)];
    body = <SatelliteMap points={points} train={{ lat: pa.lat + (pb.lat - pa.lat) * f, lon: pa.lon + (pb.lon - pa.lon) * f }} />;
  } else {
    body = <div className="sim-map-list"><div>No station coordinates for this route — switch to timetable list.</div></div>;
  }

  return (
    <Card title="Route Map" icon="map" className="sim-map its-map-float" tools={tools}>
      {!fold && body}
    </Card>
  );
}

function SettingsPopover({ hud, muted, rake, weather, timeOfDay, actions, onClose }: { hud: SimulationState; muted: boolean; rake: 'WAP7' | 'VANDE'; weather: WeatherKind; timeOfDay: TimeOfDayMode; actions: HudActions; onClose: () => void }) {
  const modes: Array<[DriveMode, string]> = [['FAST', 'Fast'], ['NORMAL', 'Normal'], ['SLOW', 'Slow'], ['CRUISE', 'Cruise']];
  const weathers: Array<[WeatherKind, string]> = [
    ['SUNNY', 'Sunny'],
    ['PARTLY_CLOUDY', 'P.Cloudy'],
    ['OVERCAST', 'Overcast'],
    ['LIGHT_RAIN', 'Lt Rain'],
    ['HEAVY_RAIN', 'Hv Rain'],
    ['THUNDERSTORM', 'Storm'],
    ['FOG', 'Fog'],
    ['DENSE_FOG', 'Dense Fog'],
    ['WINTER_MORNING', 'Winter'],
    ['DUSTY', 'Dusty'],
  ];
  const times: Array<[TimeOfDayMode, string]> = [
    ['AUTO', 'Auto'],
    ['EARLY_MORNING', 'Dawn'],
    ['MORNING', 'Morn'],
    ['AFTERNOON', 'Noon'],
    ['EVENING', 'Eve'],
    ['NIGHT', 'Night'],
  ];
  return (
    <div className="sim-pop its-pop-left" role="dialog" aria-label="Cab Settings">
      <div className="sim-pop-head">
        <strong>Settings</strong>
        <button type="button" onClick={onClose} title="Close settings" aria-label="Close settings"><Icon name="close" size={16} /></button>
      </div>
      <div className="sim-sub">Drive mode <kbd>B</kbd></div>
      <div className="sim-seg">
        {modes.map(([m, l]) => (
          <button key={m} type="button" className={hud.driveMode === m ? 'on' : ''} onClick={() => actions.setDriveMode(m)}>
            {m === 'CRUISE' && hud.driveMode === 'CRUISE' ? `Cruise ${hud.cruiseTargetKmh}` : l}
          </button>
        ))}
      </div>
      {hud.driveMode === 'CRUISE' && (
        <div className="sim-seg sim-seg-small">
          <button type="button" onClick={() => actions.adjustCruise(-10)} title="Decrease cruise target 10 km/h">−10 km/h</button>
          <button type="button" onClick={() => actions.adjustCruise(10)} title="Increase cruise target 10 km/h">+10 km/h</button>
        </div>
      )}
      <div className="sim-sub">Weather &amp; visibility</div>
      <div className="sim-seg sim-seg-wrap">
        {weathers.map(([w, l]) => (
          <button key={w} type="button" className={weather === w ? 'on' : ''} onClick={() => actions.setWeather(w)}>
            {l}
          </button>
        ))}
      </div>
      <div className="sim-sub">Time of day</div>
      <div className="sim-seg">
        {times.map(([t, l]) => (
          <button key={t} type="button" className={timeOfDay === t ? 'on' : ''} onClick={() => actions.setTimeOfDay(t)}>
            {l}
          </button>
        ))}
      </div>
      <div className="sim-sub">Simulation time <kbd>, .</kbd></div>
      <div className="sim-seg sim-seg-wrap">
        {TIME_SCALES.map((t) => (
          <button key={t} type="button" className={hud.timeScale === t ? 'on' : ''} onClick={() => actions.setTimeScale(t)}>
            {t}×
          </button>
        ))}
      </div>
      <button type="button" className="sim-pop-row" onClick={actions.toggleMute} title="Toggle audio mute"><Icon name={muted ? 'mute' : 'volume'} size={18} /> Audio: {muted ? 'Off' : 'On'}</button>
      <button type="button" className="sim-pop-row" onClick={actions.switchRake} title="Switch train rake (T)"><Icon name="train" size={18} /> Rake: {rake === 'VANDE' ? 'Vande Bharat' : 'WAP-7'} <kbd>T</kbd></button>
      <button type="button" className="sim-pop-row" onClick={actions.resetView} title="Reset camera view (Z)"><Icon name="reset" size={18} /> Reset View <kbd>Z</kbd></button>
      <button type="button" className="sim-primary" onClick={actions.finish} title="End and save journey"><Icon name="check" size={18} /> End &amp; Save</button>
      <div className="sim-pop-help">W/S: Throttle · X: Brake · Space: E-Brake · R/F/V: Dir · E: Doors · H: Horn · L: Lights · K: Stop · M: Map</div>
    </div>
  );
}

function CircularSpeedGauge({ speedKmh, over }: { speedKmh: number; over: boolean }) {
  const maxDial = 140;
  const ratio = Math.min(1, Math.max(0, speedKmh / maxDial));
  const len = (ratio * ARC_SPAN).toFixed(1);
  return (
    <div className={`rf-circ-speed ${over ? 'over' : ''}`} aria-label={`Speed ${Math.round(speedKmh)} km/h`}>
      <svg viewBox="0 0 80 80" className="rf-arc-svg">
        <circle cx="40" cy="40" r="30" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="6.5" strokeDasharray={`${ARC_SPAN.toFixed(1)} ${ARC_CIRC.toFixed(1)}`} strokeLinecap="round" transform="rotate(150 40 40)" />
        <circle cx="40" cy="40" r="30" fill="none" stroke={over ? '#ef4444' : '#38bdf8'} strokeWidth="6.5" strokeDasharray={`${len} ${ARC_CIRC.toFixed(1)}`} strokeLinecap="round" transform="rotate(150 40 40)" />
      </svg>
      <div className="rf-circ-readout">
        <strong>{Math.round(speedKmh)}</strong>
        <small>km/h</small>
      </div>
    </div>
  );
}

function CircularControlGauge({
  kind,
  pct,
  icon,
  disabled,
  title,
  ariaLabel,
  onChange,
}: {
  kind: 'thr' | 'brk';
  pct: number;
  icon: IconName;
  disabled?: boolean;
  title: string;
  ariaLabel: string;
  onChange: (pct: number) => void;
}) {
  const clamped = Math.min(100, Math.max(0, pct));
  const len = ((clamped / 100) * ARC_SPAN).toFixed(1);
  const stroke = kind === 'thr' ? '#38bdf8' : '#ef4444';
  return (
    <div
      className={`rf-circ-ctrl ${kind} ${disabled ? 'is-disabled' : ''}`}
      title={title}
      onWheel={(e) => {
        if (disabled) return;
        e.preventDefault();
        onChange(Math.min(100, Math.max(0, clamped + (e.deltaY < 0 ? 5 : -5))));
      }}
    >
      <svg viewBox="0 0 80 80" className="rf-arc-svg" aria-hidden="true">
        <circle cx="40" cy="40" r="30" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="6.5" strokeDasharray={`${ARC_SPAN.toFixed(1)} ${ARC_CIRC.toFixed(1)}`} strokeLinecap="round" transform="rotate(150 40 40)" />
        <circle cx="40" cy="40" r="30" fill="none" stroke={stroke} strokeWidth="6.5" strokeDasharray={`${len} ${ARC_CIRC.toFixed(1)}`} strokeLinecap="round" transform="rotate(150 40 40)" />
      </svg>
      <div className="rf-circ-inner">
        <Icon name={icon} size={18} />
        <b>{clamped}%</b>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={clamped}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function IconActBtn({
  icon,
  title,
  cls = '',
  on,
  disabled,
  onClick,
  down,
  up,
}: {
  icon: IconName;
  title: string;
  cls?: string;
  on?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  down?: () => void;
  up?: () => void;
}) {
  return (
    <button
      type="button"
      className={`rf-ico-btn ${cls} ${on ? 'on' : ''} ${disabled ? 'is-disabled' : ''}`}
      onClick={onClick}
      onPointerDown={down}
      onPointerUp={up}
      onPointerLeave={up}
      onPointerCancel={up}
      title={title}
      aria-label={title}
      aria-pressed={on}
      aria-disabled={disabled}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}

function ControlsPopover({ p, onClose }: { p: SimulatorHudProps; onClose: () => void }) {
  const a = p.actions;
  return (
    <div className="sim-pop rf-pop" role="dialog" aria-label="Controls">
      <div className="sim-pop-head">
        <strong>Controls</strong>
        <button type="button" onClick={onClose} title="Close controls" aria-label="Close controls"><Icon name="close" size={16} /></button>
      </div>
      <button type="button" className="sim-pop-row" onClick={a.switchCamera} title="Cycle camera view (C)"><Icon name="camera" size={18} /> Camera: {p.cameraMode} <kbd>C</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.toggleWalk} title="Step onto platform or board cab (G)"><Icon name="pin" size={18} /> {p.cameraMode === 'WALK' ? 'Board cab' : 'Walk platform'} <kbd>G</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.resetView} title="Reset camera view (Z)"><Icon name="reset" size={18} /> Reset view <kbd>Z</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.switchTrack} title="Switch platform track (Y)"><Icon name="rotate" size={18} /> Switch platform <kbd>Y</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.toggleWipers} title="Toggle windshield wipers"><Icon name="wiper" size={18} /> Wipers</button>
      <button type="button" className="sim-pop-row" onClick={a.toggleCabLight} title="Toggle cab light"><Icon name="cabLight" size={18} /> Cab light</button>
      <button type="button" className="sim-pop-row" onClick={p.onTogglePanels} title="Show or hide HUD panels (U)"><Icon name="eyeOff" size={18} /> {p.panelsHidden ? 'Show' : 'Hide'} HUD <kbd>U</kbd></button>
      <div className="sim-pop-help">W/S: Throttle · X: Brake · Space: E-Brake · R/F/V: Dir · E: Doors · H: Horn · L: Lights · K: Stop · M: Map</div>
    </div>
  );
}

export function SimulatorHud(p: SimulatorHudProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [sigInspectOpen, setSigInspectOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [fold, setFold] = useState<Record<string, boolean>>((): Record<string, boolean> => {
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 960;
    const laptop = typeof window !== 'undefined' && window.innerWidth < 1540;
    if (mobile) return { info: true, geo: true, next: true, speed: true };
    return laptop ? { geo: true } : {};
  });
  const toggleFold = (k: string) =>
    setFold((v) => {
      const opening = Boolean(v[k]);
      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 960;
      if (isMobile && opening && ['speed', 'geo', 'info', 'next'].includes(k)) {
        return { ...v, speed: true, geo: true, info: true, next: true, [k]: false };
      }
      return { ...v, [k]: !v[k] };
    });
  const KEYS: Record<string, string> = { speed: '1', map: '2', info: '3', dock: '4', next: '5', geo: '6' };
  const chev = (k: string) => (
    <button type="button" className="rf-chev" onClick={() => toggleFold(k)} title={`${fold[k] ? 'Expand' : 'Collapse'} panel (${KEYS[k]})`} aria-label={`${fold[k] ? 'Expand' : 'Collapse'} panel`}>
      <Icon name={fold[k] ? 'chevUp' : 'chevDown'} size={15} />
    </button>
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = Object.entries(KEYS).find(([, v]) => v === e.key)?.[0];
      if (k) toggleFold(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [doneKeys, setDoneKeys] = useState<Record<string, boolean>>({});
  const markDone = (k: string) => setDoneKeys((v) => ({ ...v, [k]: true }));
  const { hud, timetable, stations, actions, mapOpen } = p;
  const stops = timetable.stops;
  const next = stops[hud.nextStopIndex];
  const nextCode = next?.stationCode ?? stops[stops.length - 1]?.stationCode ?? '';
  const nm = (c: string) => stations?.[c]?.name ?? c;
  const nextName = nm(nextCode);
  const distMeters = next ? Math.max(0, next.distanceFromOriginKm * 1000 - hud.distanceMeters) : 0;
  const distText = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(1)} km` : `${Math.round(distMeters)} m`;
  const totalKm = timetable.totalDistanceKm || stops[stops.length - 1]?.distanceFromOriginKm || 1;
  const remainingKm = Math.max(0, totalKm - hud.distanceMeters / 1000);
  const progress = Math.max(0, Math.min(100, (hud.distanceMeters / 1000 / totalKm) * 100));
  const prevKm = hud.nextStopIndex > 0 ? stops[hud.nextStopIndex - 1].distanceFromOriginKm : 0;
  const legKm = next ? Math.max(0.1, next.distanceFromOriginKm - prevKm) : 1;
  const legPct = Math.max(0, Math.min(100, (1 - distMeters / 1000 / legKm) * 100));
  const nextEta = next?.arrival ?? next?.departure ?? '--:--';
  const sig = hud.nextSignalAspect === 'STOP' ? 'red' : hud.nextSignalAspect === 'PROCEED' ? 'green' : 'yellow';
  const sigText =
    hud.nextSignalAspect === 'STOP'
      ? 'Stop'
      : hud.nextSignalAspect === 'PRELIM_CAUTION'
        ? 'Double Yellow'
        : hud.nextSignalAspect === 'FLASHING_YELLOW'
          ? 'Flashing Yellow'
          : hud.nextSignalAspect === 'CAUTION'
            ? 'Caution'
            : 'Proceed';
  const sigAspectLabel =
    hud.nextSignalAspect === 'PRELIM_CAUTION'
      ? 'DOUBLE YELLOW'
      : hud.nextSignalAspect === 'FLASHING_YELLOW'
        ? 'FLASHING YELLOW'
        : hud.nextSignalAspect;
  const activeSig = hud.signalInspection?.activeSignal;
  const lamps = activeSig?.lamps ?? {
    red: hud.nextSignalAspect === 'STOP',
    yellow: hud.nextSignalAspect === 'CAUTION' || hud.nextSignalAspect === 'PRELIM_CAUTION' || hud.nextSignalAspect === 'FLASHING_YELLOW',
    yellowTop: hud.nextSignalAspect === 'PRELIM_CAUTION',
    green: hud.nextSignalAspect === 'PROCEED',
    flashing: hud.nextSignalAspect === 'FLASHING_YELLOW',
    routeFeather: false,
  };
  const trackStatusText =
    hud.emergencyBrake
      ? 'E-BRAKE ACTIVE'
      : hud.signalViolations > 0 && hud.nextSignalAspect === 'STOP'
        ? 'SPAD VIOLATION'
        : hud.nextSignalAspect === 'STOP'
          ? 'RED HOLD'
          : hud.nextSignalAspect !== 'PROCEED'
            ? 'RESTRICTED'
            : 'CLEAR';
  const trackStatusTone =
    hud.emergencyBrake || hud.nextSignalAspect === 'STOP'
      ? 'bad'
      : hud.nextSignalAspect !== 'PROCEED'
        ? 'warn'
        : 'ok';
  const pf = p.platformOf(nextCode);
  const stopPopupKey = `${hud.nextStopIndex}:${nextCode}`;
  const platformCount = Math.min(5, Math.max(2, stations?.[nextCode]?.platformCount ?? 2));
  const approaching = Boolean(next && !hud.doorsOpen && !hud.accident);
  const showPfPopup = approaching && distMeters > 560 && distMeters <= 3000 && !doneKeys[`pf:${stopPopupKey}`];
  const showAutoPopup = approaching && distMeters > 6 && distMeters <= 2500 && !hud.autoStop && !doneKeys[`auto:${stopPopupKey}`];
  const over = hud.speedKmh > hud.postedSpeedLimitKmh + 2;
  const isMoving = hud.velocityMps > 0.3;
  const dateStr = (() => {
    const d = new Date(`${timetable.requestedDate}T00:00:00`);
    return Number.isNaN(d.getTime()) ? timetable.requestedDate : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  })();
  const phase = hud.emergencyBrake ? 'E-Brake' : hud.doorsOpen ? 'Boarding' : hud.autoStop ? 'Auto-Stop' : hud.stopPhase.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
  const first = stops[0]?.stationCode ?? '';
  const last = stops[stops.length - 1]?.stationCode ?? '';
  const thr = Math.round(hud.throttle * 100);
  const brk = Math.round(hud.serviceBrake * 100);
  const hide = p.panelsHidden;

  return (
    <div className="sim-hud rf-hud">
      <div className="rf-top-cluster">
        <header className="rf-top">
          <div className="rf-brand">
            <span className="rf-logo"><Icon name="train" size={20} /></span>
          </div>
          <div className="rf-cell">
            <Icon name="pin" size={18} />
            <div><strong>{timetable.trainNumber} {timetable.officialName}</strong><small>{nm(first)} → {nm(last)} · {nextName}</small></div>
          </div>
          <div className="rf-cell">
            <Icon name="clock" size={18} />
            <div><strong>{hud.clockHhMmSs} IST</strong><small>{dateStr}</small></div>
          </div>
          <div className="rf-cell">
            <Icon name="gauge" size={18} />
            <div><strong className={over ? 'bad' : ''}>{Math.round(hud.speedKmh)} / {hud.postedSpeedLimitKmh} km/h</strong><small className={`rf-track-tag ${trackStatusTone}`}>Track: {trackStatusText}</small></div>
          </div>
          <div className="rf-cell">
            <Icon name="flag" size={18} />
            <div><strong>{Math.round(remainingKm)} km</strong><small>Remaining</small></div>
          </div>
          <button
            type="button"
            className={`rf-tb sq rf-mob-menu-btn ${topMenuOpen ? 'on' : ''}`}
            onClick={() => setTopMenuOpen((v) => !v)}
            title="Menu"
            aria-expanded={topMenuOpen}
            aria-label="Toggle menu"
          >
            <Icon name={topMenuOpen ? 'close' : 'gamepad'} size={18} />
          </button>
          <div className={`rf-top-btns ${topMenuOpen ? 'open' : ''}`}>
            <button type="button" className="rf-tb sq rf-mob-cam" onClick={() => { actions.switchCamera(); setTopMenuOpen(false); }} title={`Switch Camera (${p.cameraMode}) (C)`} aria-label="Switch Camera"><Icon name="camera" size={18} /></button>
            <button type="button" className={`rf-tb sq ${controlsOpen ? 'on' : ''}`} onClick={() => { setControlsOpen((v) => !v); setSettingsOpen(false); setTopMenuOpen(false); }} title="Controls & Shortcuts" aria-label="Controls"><Icon name="gamepad" size={18} /></button>
            <button type="button" className={`rf-tb sq ${mapOpen ? 'on' : ''}`} onClick={() => { p.onToggleMap(); setTopMenuOpen(false); }} title="Route Map (M)" aria-label="Route Map"><Icon name="map" size={18} /></button>
            <button type="button" className={`rf-tb sq ${settingsOpen ? 'on' : ''}`} onClick={() => { setSettingsOpen((v) => !v); setControlsOpen(false); setTopMenuOpen(false); }} title="Settings" aria-label="Settings"><Icon name="settings" size={18} /></button>
            <button type="button" className="rf-tb sq exit" onClick={() => { setTopMenuOpen(false); actions.pause(); }} title="Pause / Exit (Esc)" aria-label="Pause or Exit"><Icon name="close" size={18} /></button>
          </div>
        </header>

        {controlsOpen && <ControlsPopover p={p} onClose={() => setControlsOpen(false)} />}
        {settingsOpen && <SettingsPopover hud={hud} muted={p.muted} rake={p.rake} weather={p.weather} timeOfDay={p.timeOfDay} actions={actions} onClose={() => setSettingsOpen(false)} />}

        {!hide && (
          <button
            type="button"
            className={`rf-macls-beacon ${sig} ${sigInspectOpen ? 'inspecting' : ''}`}
            role="status"
            aria-label="Railway signal aspect (click to inspect)"
            aria-expanded={sigInspectOpen}
            onClick={() => setSigInspectOpen((v) => !v)}
            title={`${hud.signalInstruction} — Click to inspect signal`}
          >
            <div className="rf-macls-head" aria-hidden="true">
              <span className={`lamp y ${lamps.yellowTop ? 'on' : ''}`} />
              <span className={`lamp g ${lamps.green ? 'on' : ''}`} />
              <span className={`lamp y ${lamps.yellow ? 'on' : ''} ${lamps.flashing ? 'flash' : ''}`} />
              <span className={`lamp r ${lamps.red ? 'on' : ''}`} />
            </div>
            <div className="rf-macls-info">
              <div className="rf-macls-top">
                <strong>
                  {activeSig?.id ? activeSig.id : 'SIGNAL'}
                  {lamps.routeFeather ? ' ↗' : ''}
                </strong>
                <em className={`tone-${sig}`}>{Math.round(hud.nextSignalDistanceMeters)} m · {sigText}</em>
              </div>
              <small>{hud.signalInstruction}</small>
            </div>
            <Icon name={sigInspectOpen ? 'chevUp' : 'chevDown'} size={16} />
          </button>
        )}

        {!hide && sigInspectOpen && activeSig && (
          <div className="rf-sig-inspector" role="dialog" aria-label="Signal Inspection Panel">
            <div className="rf-sig-insp-head">
              <div>
                <strong>SIGNAL INSPECTOR · {activeSig.id}</strong>
                <small>{activeSig.role} ({activeSig.trackId} · DIR {activeSig.direction === 1 ? 'UP +1' : 'DN -1'})</small>
              </div>
              <button type="button" onClick={() => setSigInspectOpen(false)} title="Close inspector" aria-label="Close inspector">
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="rf-sig-regimes">
              {([
                ['IR_4_ASPECT_MACLS', '4-Aspect MACLS'],
                ['IR_3_ASPECT_MACLS', '3-Aspect MACLS'],
                ['TWO_ASPECT_ABSOLUTE', '2-Aspect Abs'],
              ] as Array<[SignallingRegime, string]>).map(([r, label]) => (
                <button
                  key={r}
                  type="button"
                  className={hud.signallingRegime === r ? 'on' : ''}
                  onClick={() => actions.setSignallingRegime(r)}
                >
                  {label}
                </button>
              ))}
            </div>
            <dl className="rf-sig-dl">
              <dt>Signal ID</dt><dd>{activeSig.id} ({activeSig.role})</dd>
              <dt>Current Aspect</dt><dd className={`tone-${sig}`}>{sigAspectLabel}{lamps.routeFeather ? ' + Feather' : ''}</dd>
              <dt>Approaching Train</dt><dd>{activeSig.approachingTrainId ?? 'None'}</dd>
              <dt>Protected Block</dt><dd>{activeSig.protectedBlockId} · {activeSig.currentBlockOccupancy}</dd>
              <dt>Next Block</dt><dd>{activeSig.nextBlockId ?? 'Terminal'} · {activeSig.nextBlockStatus}</dd>
              <dt>Route Status</dt><dd>{activeSig.routeStatus} ({activeSig.routeLocked ? 'LOCKED' : 'FREE'})</dd>
              <dt>Point Position</dt><dd>{activeSig.pointPosition}</dd>
              <dt>Aspect Reason</dt><dd>{activeSig.reason}</dd>
              <dt>Corridor Blocks</dt><dd>{hud.signalInspection.occupiedBlocksCount} / {hud.signalInspection.totalBlocksCount} occupied</dd>
            </dl>
          </div>
        )}

        {!hide && (
          <div className="rf-side-cards">
            <section className={`rf-glass rf-speed ${fold.speed ? 'collapsed' : ''}`}>
              {chev('speed')}
              {fold.speed && <h4 className="rf-title"><Icon name="gauge" size={16} /> Speed &amp; Signal</h4>}
              <div className="rf-speed-main">
                <div className="rf-speed-lamp" aria-label={`Signal ${sigText}`}>
                  <span className={`lamp y ${lamps.yellowTop ? 'on' : ''}`} />
                  <span className={`lamp g ${lamps.green ? 'on' : ''}`} />
                  <span className={`lamp y ${lamps.yellow ? 'on' : ''} ${lamps.flashing ? 'flash' : ''}`} />
                  <span className={`lamp r ${lamps.red ? 'on' : ''}`} />
                </div>
                <CircularSpeedGauge speedKmh={hud.speedKmh} over={over} />
                <div className="rf-speed-meta">
                  <span className="rf-zone-badge" title={hud.weatherLabel}>{hud.environmentZone}</span>
                  <small>{hud.postedSpeedLimitKmh} max</small>
                </div>
              </div>
              {(hud.trackChangeDistanceMeters !== null || hud.activeCrossing || hud.activeWorkZone || hud.passingStation || hud.trainAheadGapMeters !== null || hud.atpActive) && (
                <div className="rf-speed-alerts">
                  {hud.trackChangeDistanceMeters !== null && (
                    <div className="rf-signal yellow"><Icon name="rotate" size={14} /> Turnout <em>{Math.round(hud.trackChangeDistanceMeters)} m</em></div>
                  )}
                  {hud.activeCrossing && (
                    <div className={`rf-signal ${hud.activeCrossing.gateClosed ? 'amber' : 'yellow'}`}>
                      <Icon name="alert" size={14} /> LC {hud.activeCrossing.gateClosed ? 'Closed' : 'Warn'} <em>{Math.round(hud.activeCrossing.distanceMeters)} m</em>
                    </div>
                  )}
                  {hud.activeWorkZone && (
                    <div className="rf-signal red">
                      <Icon name="alert" size={14} /> TSR {hud.activeWorkZone.speedLimitKmh} <em>{Math.round(hud.activeWorkZone.distanceMeters)} m</em>
                    </div>
                  )}
                  {hud.passingStation && (
                    <div className="rf-signal passing">
                      <Icon name="station" size={14} /> {hud.passingStation.code} PASS <em>{Math.round(hud.passingStation.distanceMeters)} m</em>
                    </div>
                  )}
                  {hud.trainAheadGapMeters !== null && (
                    <div className="rf-signal yellow"><Icon name="train" size={14} /> Train ahead <em>{Math.round(hud.trainAheadGapMeters)} m</em></div>
                  )}
                  {hud.atpActive && (
                    <div className="rf-signal blue"><Icon name="check" size={14} /> {hud.autoHoldReason ?? 'ATP Active'}</div>
                  )}
                </div>
              )}
            </section>

            <section className={`rf-glass rf-geo ${fold.geo ? 'collapsed' : ''}`} aria-label="Geographical location info">
              {chev('geo')}
              <h4><Icon name="pin" size={16} /> Location</h4>
              <dl className="rf-geo-dl">
                <dt>Region</dt><dd>{hud.geo.stateLabel}</dd>
                <dt>Elev (DEM)</dt><dd>{Math.round(hud.geo.elevationM)} m</dd>
                <dt>Terrain</dt><dd>{hud.geo.terrainLabel}</dd>
                <dt>City/Town</dt><dd>{hud.geo.nearestCityOrTown}</dd>
                <dt>Water</dt><dd>{hud.geo.nearbyWaterFeature}</dd>
                <dt>Landmark</dt><dd>{hud.geo.nextLandmark}</dd>
              </dl>
            </section>

            <section className={`rf-glass rf-info ${fold.info ? 'collapsed' : ''}`}>
              {chev('info')}
              <h4><Icon name="train" size={16} /> Train Info</h4>
              <dl>
                <dt><Icon name="gauge" size={14} /> Limit</dt><dd>{hud.postedSpeedLimitKmh} km/h</dd>
                <dt><Icon name="alert" size={14} /> Grade</dt><dd>{(hud.currentGradientPerMille / 10).toFixed(1)}%</dd>
                <dt><Icon name="clock" size={14} /> ETA</dt><dd>{nextEta} IST</dd>
                <dt><span className={`dot ${sig}`} /> Signal</dt><dd>{sigText}</dd>
              </dl>
            </section>

            <section className={`rf-glass rf-next ${fold.next ? 'collapsed' : ''}`}>
              {chev('next')}
              <h4><Icon name="flag" size={16} /> Next Stop</h4>
              <div className="rf-next-row">
                <span className="rf-nbadge">PF {pf}</span>
                <strong>{nextName}</strong>
                <em>{distText}</em>
              </div>
              <div className="rf-next-sub">
                <span><Icon name="clock" size={14} /> {nextEta} IST</span>
                <em className="ph">{phase}</em>
              </div>
              <div className="rf-prog-row">
                <div className="rf-prog"><i style={{ width: `${legPct}%` }} /></div>
                <b>{Math.round(progress)}%</b>
                <button type="button" className="rf-save-ico" onClick={actions.finish} title="End & Save Journey" aria-label="End and save journey">
                  <Icon name="check" size={18} />
                </button>
              </div>
            </section>
          </div>
        )}

        {!hide && hud.warning.level > 0 && !hud.accident && (
          <div className={`rf-warn-banner lvl-${hud.warning.level}`} role="alert" aria-live="assertive">
            <div className="rf-warn-main">
              <span className="rf-warn-badge">L{hud.warning.level} · {hud.warning.label}</span>
              <div className="rf-warn-copy">
                <strong>{hud.warning.instruction}</strong>
                <small>
                  {hud.warning.distanceToObstacleM !== null ? `Obstacle: ${Math.round(hud.warning.distanceToObstacleM)} m · ` : ''}
                  Svc: {Math.round(hud.warning.serviceStoppingDistanceM)} m · E-stop: {Math.round(hud.warning.emergencyStoppingDistanceM)} m
                </small>
              </div>
            </div>
            {hud.warning.level >= 3 && !hud.emergencyBrake && (
              <button type="button" className="rf-warn-ebrake" onClick={actions.toggleEBrake} title="Apply Emergency Brake (Space)" aria-label="Apply Emergency Brake">
                <Icon name="ebrake" size={18} />
              </button>
            )}
            {hud.emergencyBrake && <span className="rf-ebrake-pill">BP {hud.bpPressureBar.toFixed(1)} BAR</span>}
          </div>
        )}

        {!hide && hud.warning.level === 0 && hud.emergencyBrake && !hud.accident && (
          <div className="rf-warn-banner lvl-3" role="status">
            <div className="rf-warn-main">
              <span className="rf-warn-badge">E-BRAKE</span>
              <div className="rf-warn-copy">
                <strong>BRAKES ACTIVE · BP {hud.bpPressureBar.toFixed(1)} bar</strong>
                <small>Come to a standstill before releasing (Space).</small>
              </div>
            </div>
          </div>
        )}

        {!hide && (showPfPopup || showAutoPopup) && (
          <div className="rf-popstack">
            {showPfPopup && (
              <div className="rf-glass rf-popup" role="dialog" aria-label="Select platform">
                <div className="rf-pop-top">
                  <span className="rf-nbadge">ROUTE</span>
                  <div><strong>Select platform at {nextName}</strong><small>{Math.round(distMeters)} m · currently PF {pf}</small></div>
                  <button type="button" className="x" onClick={() => markDone(`pf:${stopPopupKey}`)} title="Dismiss" aria-label="Dismiss"><Icon name="close" size={16} /></button>
                </div>
                <div className="rf-pf-row">
                  {Array.from({ length: platformCount }, (_, i) => i + 1).map((n) => (
                    <button key={n} type="button" className={n === pf ? 'on' : ''} onClick={() => { actions.selectPlatform(n); markDone(`pf:${stopPopupKey}`); }}>PF {n}</button>
                  ))}
                </div>
              </div>
            )}
            {showAutoPopup && (
              <div className="rf-glass rf-popup" role="dialog" aria-label="Auto stop">
                <div className="rf-pop-top">
                  <span className="rf-nbadge amber">AUTO</span>
                  <div><strong>Auto stop at {nextName}?</strong><small>{Math.round(distMeters)} m to PF {pf}</small></div>
                  <button type="button" className="x" onClick={() => markDone(`auto:${stopPopupKey}`)} title="Dismiss" aria-label="Dismiss"><Icon name="close" size={16} /></button>
                </div>
                <div className="rf-pf-row">
                  <button type="button" className="go" onClick={() => { actions.stopTrain(); markDone(`auto:${stopPopupKey}`); }} title="Enable auto stop (K)">Auto Stop (K)</button>
                  <button type="button" onClick={() => markDone(`auto:${stopPopupKey}`)}>Manual</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {hud.accident && (
        <div className="rf-accident" role="alertdialog" aria-label="Accident">
          <div className="rf-glass rf-acc-card">
            <Icon name="alert" size={28} />
            <h3>COLLISION REPORT · {hud.collisionSeverity}</h3>
            <p>{hud.accidentInfo}</p>
            <small>Impact: {Math.round(hud.collisionImpactSpeedKmh)} km/h · Emergency brake applied</small>
            <div className="rf-acc-actions">
              <button type="button" onClick={actions.clearAccident}>Clear Track &amp; Resume</button>
              <button type="button" className="sec" onClick={actions.finish}>End &amp; Save</button>
            </div>
          </div>
        </div>
      )}

      {!hide && (
        <>
          {mapOpen && <RouteMapPanel hud={hud} timetable={timetable} stations={stations} open={mapOpen} onClose={p.onToggleMap} fold={!!fold.map} onFold={() => toggleFold('map')} />}

          <section className={`rf-glass rf-dock ${fold.dock ? 'collapsed' : ''}`} aria-label="Driving controls">
            {chev('dock')}
            {fold.dock ? (
              <h4 className="rf-title"><Icon name="throttle" size={16} /> Controls</h4>
            ) : (
              <>
                <div className="rf-dock-meta">
                  <span className={hud.bpPressureBar < 3.6 ? 'bad' : ''}>BP {hud.bpPressureBar.toFixed(1)}</span>
                  <span>MR {hud.mrPressureBar.toFixed(1)}</span>
                  {hud.emergencyBrake && <span className="bad">E-BRAKE</span>}
                </div>
                <div className="rf-dock-row">
                  <IconActBtn
                    icon={hud.doorsOpen ? 'doorOpen' : 'doors'}
                    title={isMoving ? 'Stop train to operate doors (E)' : hud.doorsOpen ? 'Close Doors (E)' : 'Open Doors (E)'}
                    cls="orange"
                    on={hud.doorsOpen}
                    disabled={isMoving}
                    onClick={actions.toggleDoors}
                  />

                  <CircularControlGauge
                    kind="thr"
                    pct={thr}
                    icon="throttle"
                    disabled={hud.emergencyBrake}
                    title={`Throttle ${thr}% (W / S or drag)`}
                    ariaLabel="Throttle"
                    onChange={(v) => actions.setThrottle(v / 100)}
                  />

                  <div className="rf-rev-seg" role="group" aria-label="Reverser direction">
                    <IconActBtn
                      icon="chevDblLeft"
                      title={isMoving && hud.reverser !== -1 ? 'Stop train to reverse (R)' : 'Reverse (R)'}
                      on={hud.reverser === -1}
                      disabled={isMoving && hud.reverser !== -1}
                      onClick={() => actions.setReverser(-1)}
                    />
                    <IconActBtn
                      icon="neutral"
                      title={isMoving && hud.reverser !== 0 ? 'Stop train for neutral (N)' : 'Neutral (N)'}
                      on={hud.reverser === 0}
                      disabled={isMoving && hud.reverser !== 0}
                      onClick={() => actions.setReverser(0)}
                    />
                    <IconActBtn
                      icon="chevDblRight"
                      title={isMoving && hud.reverser !== 1 ? 'Stop train for forward (V)' : 'Forward (V)'}
                      on={hud.reverser === 1}
                      disabled={isMoving && hud.reverser !== 1}
                      onClick={() => actions.setReverser(1)}
                    />
                  </div>

                  <CircularControlGauge
                    kind="brk"
                    pct={brk}
                    icon="brake"
                    title={`Service Brake ${brk}% (X or drag)`}
                    ariaLabel="Service brake"
                    onChange={(v) => actions.setBrake(v / 100)}
                  />

                  <div className="rf-util-btns">
                    <IconActBtn
                      icon="horn"
                      title="Horn (Hold H)"
                      on={hud.hornActive}
                      down={actions.hornDown}
                      up={actions.hornUp}
                    />
                    <IconActBtn
                      icon="light"
                      title="Headlights (L)"
                      on={hud.headlights}
                      onClick={actions.toggleLights}
                    />
                    <IconActBtn
                      icon="flag"
                      title={hud.autoStop ? 'Cancel Auto-Stop (K)' : 'Auto-Stop at Station (K)'}
                      cls="amber"
                      on={hud.autoStop}
                      onClick={actions.stopTrain}
                    />
                    <IconActBtn
                      icon="ebrake"
                      title="Emergency Brake (Space)"
                      cls="ebrake-oct"
                      on={hud.emergencyBrake}
                      onClick={actions.toggleEBrake}
                    />
                    <IconActBtn
                      icon="camera"
                      title={`Switch Camera: ${p.cameraMode} (C)`}
                      onClick={actions.switchCamera}
                    />
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {p.cameraMode === 'WALK' && (
        <div className="its-walk-pad" role="region" aria-label="On-foot walk controls">
          <div className="its-walk-title">ON-FOOT EXPLORE</div>
          {p.walkHint && <button type="button" className="its-walk-interact" onClick={actions.interactWorld}>{p.walkHint}</button>}
          <div className="its-walk-dpad">
            <button type="button" onPointerDown={() => actions.walkStep(1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)} title="Walk Forward (W)">▲</button>
            <div className="its-walk-mid">
              <button type="button" onPointerDown={() => actions.walkStep(0, -1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)} title="Strafe Left (A)">◀</button>
              <button type="button" onPointerDown={() => actions.walkStep(-1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)} title="Walk Back (S)">▼</button>
              <button type="button" onPointerDown={() => actions.walkStep(0, 1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)} title="Strafe Right (D)">▶</button>
            </div>
          </div>
          <button type="button" className="its-chip-btn" onClick={actions.toggleWalk} title="Return to Engine Cab (G)"><Icon name="train" size={16} /></button>
        </div>
      )}
    </div>
  );
}

void TOP_SPEED_KMH;
