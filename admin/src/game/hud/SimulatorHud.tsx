import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../icons';
import type { CameraMode, DriveMode, ReverserMode, SimulationState } from '../simulation';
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

function Card({ title, icon, className = '', tools, children }: { title: string; icon: IconName; className?: string; tools?: ReactNode; children: ReactNode }) {
  return (
    <section className={`sim-card ${className}`}>
      <h4>
        <span><Icon name={icon} size={15} /> {title}</span>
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
      <button type="button" className="sim-card-btn" onClick={onFold} title={fold ? 'Show map (2)' : 'Hide map (2)'} style={{ width: 'auto', padding: '0 7px' }}>2</button>
      <button type="button" className={`sim-card-btn ${list ? 'on' : ''}`} onClick={() => setList((v) => !v)} title="Timetable list">≡</button>
      <button type="button" className="sim-card-btn" onClick={onClose} title="Close map (M)"><Icon name="close" size={14} /></button>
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
    body = <div className="sim-map-list"><div>No station coordinates for this route — use list view (≡).</div></div>;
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
      <div className="sim-pop-head"><strong>Drive &amp; Simulation Settings</strong><button type="button" onClick={onClose}><Icon name="close" size={14} /></button></div>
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
          <button type="button" onClick={() => actions.adjustCruise(-10)}>−10 km/h</button>
          <button type="button" onClick={() => actions.adjustCruise(10)}>+10 km/h</button>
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
      <button type="button" className="sim-pop-row" onClick={actions.toggleMute}><Icon name={muted ? 'mute' : 'volume'} size={16} /> Audio: {muted ? 'Off' : 'On'}</button>
      <button type="button" className="sim-pop-row" onClick={actions.switchRake}><Icon name="train" size={16} /> Rake: {rake === 'VANDE' ? 'Vande Bharat' : 'WAP-7 + coaches'} <kbd>T</kbd></button>
      <button type="button" className="sim-pop-row" onClick={actions.resetView}><Icon name="reset" size={16} /> Reset Camera View <kbd>Z</kbd></button>
      <button type="button" className="sim-primary" onClick={actions.finish}><Icon name="check" size={16} /> End &amp; Save Journey</button>
      <div className="sim-pop-help">W/S: Throttle · X: Brake · Space: E-Brake · R/F/V: Reverser · E: Doors · H: Horn · C: Camera · M: Map</div>
    </div>
  );
}

function StationYardDiagram({ hud, stationCode, platformCount, assignedPf, yardTrains, onSwitchTrack }: { hud: SimulationState; stationCode: string; platformCount: number; assignedPf: number; yardTrains: YardTrainMarker[]; onSwitchTrack: () => void }) {
  const showWest = platformCount >= 2 || assignedPf === 1;
  const showEast1 = platformCount >= 3;
  const showEast2 = platformCount >= 4;
  const playerMarker = yardTrains.find((t) => t.id === 'PLAYER');
  const trackY: Record<YardTrainMarker['track'], number> = {
    UP: 40,
    DN: 52,
    LOOP_W: 22,
    LOOP_E1: 70,
    LOOP_E2: 82,
  };
  const trainX = 110 + (playerMarker?.relPos ?? -0.65) * 92;
  const trainY = trackY[playerMarker?.track ?? 'UP'];
  const routeLoop = assignedPf === 1;

  const sigColor = hud.nextSignalAspect === 'STOP' ? '#ef4444' : hud.nextSignalAspect === 'CAUTION' ? '#facc15' : '#22c55e';
  const movingOthers = yardTrains.filter((t) => t.id !== 'PLAYER' && t.moving).length;

  return (
    <div className="its-yard-card" aria-label="Station track and platform layout">
      <div className="its-yard-head">
        <strong>{stationCode} YARD</strong>
        <button type="button" className="its-yard-sw" onClick={onSwitchTrack} title="Toggle Platform 1 Loop ↔ Mainline (Y)">
          PF {assignedPf} {routeLoop ? '(LOOP)' : '(MAIN)'} ⇄
        </button>
        <span>{movingOthers > 0 ? `${movingOthers} LIVE` : 'CLEAR'}</span>
      </div>
      <svg viewBox="0 0 220 94" className="its-yard-svg">
        {/* Foot Overbridge drawn behind text labels so platform numbers are never obscured */}
        <rect x="138" y="12" width="5" height={showEast1 ? 55 : 31} rx="1" fill="rgba(248,250,252,0.28)" stroke="rgba(148,163,184,0.45)" strokeWidth="0.5" />

        {/* Station Building */}
        <rect x="64" y="3" width="92" height="9" rx="2" fill="#92400e" stroke="#fbbf24" strokeWidth="0.6" />
        <text x="110" y="9.5" textAnchor="middle" fontSize="5.5" fill="#fef3c7" fontWeight="700">STATION BUILDING</text>

        {/* West Loop Track (PF 1) */}
        {showWest && (
          <path d="M 28 40 L 48 22 L 172 22 L 192 40" fill="none" stroke={routeLoop ? '#38bdf8' : '#94a3b8'} strokeWidth={routeLoop ? 2.5 : 1.8} />
        )}

        {/* PF 1 / PF 2 Main Platform */}
        <rect x="52" y="25.5" width="116" height="10" rx="1.5" fill="#cbd5e1" opacity="0.95" />
        <line x1="52" y1="26.5" x2="168" y2="26.5" stroke="#facc15" strokeWidth="1.0" />
        <line x1="52" y1="34.5" x2="168" y2="34.5" stroke="#facc15" strokeWidth="1.0" />
        <text x="110" y="32.4" textAnchor="middle" fontSize="5.4" fill="#0f172a" fontWeight="800">
          {showWest ? 'PF 1 (LOOP)  |  PF 2 (MAIN)' : 'PLATFORM 1'}
        </text>

        {/* CENTER MAINLINES: UP MAIN & DN MAIN */}
        <line x1="4" y1="40" x2="216" y2="40" stroke={!routeLoop ? '#38bdf8' : '#64748b'} strokeWidth={!routeLoop ? 2.4 : 1.8} />
        <line x1="4" y1="52" x2="216" y2="52" stroke="#cbd5e1" strokeWidth="2.1" />
        {/* Crossover */}
        <line x1="20" y1="40" x2="36" y2="52" stroke="#94a3b8" strokeWidth="1.4" />
        <line x1="184" y1="52" x2="200" y2="40" stroke="#94a3b8" strokeWidth="1.4" />

        {/* East Island Platform (PF 3 / PF 4) */}
        {showEast1 && (
          <>
            <rect x="52" y="56" width="116" height="9" rx="1.5" fill="#cbd5e1" opacity="0.88" />
            <text x="110" y="62.5" textAnchor="middle" fontSize="5.2" fill="#0f172a" fontWeight="800">
              {showEast2 ? 'PF 3  |  ISLAND  |  PF 4' : 'PF 3'}
            </text>
            <path d="M 28 52 L 48 70 L 172 70 L 192 52" fill="none" stroke="#94a3b8" strokeWidth="1.8" />
          </>
        )}

        {/* East Outer Loop (PF 5) */}
        {showEast2 && (
          <path d="M 14 52 L 38 82 L 182 82 L 206 52" fill="none" stroke="#64748b" strokeWidth="1.6" />
        )}

        {/* Other Moving & Parked Trains */}
        {yardTrains
          .filter((t) => t.id !== 'PLAYER')
          .map((t) => {
            if (t.track === 'LOOP_W' && !showWest) return null;
            if (t.track === 'LOOP_E1' && !showEast1) return null;
            if (t.track === 'LOOP_E2' && !showEast2) return null;
            const cx = 110 + t.relPos * 92;
            const cy = trackY[t.track];
            return (
              <g key={t.id}>
                <rect x={cx - 10} y={cy - 2.8} width="20" height="5.6" rx="1.8" fill={t.color} stroke="#0f172a" strokeWidth="0.7" />
                {t.moving && (
                  <polygon
                    points={t.direction === 1 ? `${cx + 11},${cy} ${cx + 7},${cy - 2.5} ${cx + 7},${cy + 2.5}` : `${cx - 11},${cy} ${cx - 7},${cy - 2.5} ${cx - 7},${cy + 2.5}`}
                    fill="#fef08a"
                  />
                )}
              </g>
            );
          })}

        {/* Signal lamp & Player Train (tracks LOOP_W vs UP live!) */}
        <circle cx="176" cy={routeLoop ? 22 : 40} r="3" fill={sigColor} stroke="#0f172a" strokeWidth="0.8" />
        <rect x={trainX - 11} y={trainY - 3} width="22" height="6" rx="2" fill="#2563eb" stroke="#fff" strokeWidth="1" />
        <polygon points={`${trainX + 12},${trainY} ${trainX + 8},${trainY - 2.5} ${trainX + 8},${trainY + 2.5}`} fill="#fff" />
      </svg>
    </div>
  );
}

function AnalogSpeedometer({ speedKmh, limitKmh }: { speedKmh: number; limitKmh: number }) {
  const maxDial = 140;
  const clamped = Math.min(maxDial, Math.max(0, speedKmh));
  // -120deg (0 km/h) .. +120deg (140 km/h)
  const angle = -120 + (clamped / maxDial) * 240;
  const over = speedKmh > limitKmh;

  return (
    <div className="its-dial" aria-label={`Speedometer ${Math.round(speedKmh)} km/h`}>
      <svg viewBox="0 0 140 88" className="its-dial-svg">
        <path d="M 20 76 A 54 54 0 1 1 120 76" fill="rgba(15,23,42,0.88)" stroke="rgba(148,163,184,0.35)" strokeWidth="7" strokeLinecap="round" />
        <path d="M 20 76 A 54 54 0 0 1 102 24" fill="none" stroke="#22c55e" strokeWidth="5" strokeLinecap="round" />
        <path d="M 102 24 A 54 54 0 0 1 120 76" fill="none" stroke="#ef4444" strokeWidth="5" strokeLinecap="round" />
        <g transform={`translate(70, 68) rotate(${angle})`}>
          <line x1="0" y1="4" x2="0" y2="-44" stroke="#ef4444" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="0" cy="0" r="4.5" fill="#f8fafc" />
        </g>
        <text x="70" y="54" textAnchor="middle" fontSize="18" fontWeight="800" fill={over ? '#fca5a5' : '#f8fafc'}>
          {Math.round(speedKmh)}
        </text>
        <text x="70" y="65" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#94a3b8">
          km/h
        </text>
      </svg>
    </div>
  );
}

function Btn({ icon, label, kbd, cls = '', onClick, on, down, up }: { icon: IconName; label: string; kbd?: string; cls?: string; onClick?: () => void; on?: boolean; down?: () => void; up?: () => void }) {
  return (
    <button
      type="button"
      className={`rf-act ${cls} ${on ? 'on' : ''}`}
      onClick={onClick}
      onPointerDown={down}
      onPointerUp={up}
      onPointerLeave={up}
      onPointerCancel={up}
      title={kbd ? `${label} (${kbd})` : label}
    >
      <Icon name={icon} size={22} />
      <b>{label}</b>
      {kbd && <small>({kbd})</small>}
    </button>
  );
}

function ControlsPopover({ p, onClose }: { p: SimulatorHudProps; onClose: () => void }) {
  const a = p.actions;
  return (
    <div className="sim-pop rf-pop" role="dialog" aria-label="Controls">
      <div className="sim-pop-head"><strong>Controls</strong><button type="button" onClick={onClose}><Icon name="close" size={14} /></button></div>
      <button type="button" className="sim-pop-row" onClick={a.switchCamera}><Icon name="camera" size={16} /> Camera: {p.cameraMode} <kbd>C</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.toggleWalk}><Icon name="pin" size={16} /> {p.cameraMode === 'WALK' ? 'Board cab' : 'Walk on platform'} <kbd>G</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.resetView}><Icon name="reset" size={16} /> Reset camera <kbd>Z</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.switchTrack}><Icon name="rotate" size={16} /> Switch track / platform <kbd>Y</kbd></button>
      <button type="button" className="sim-pop-row" onClick={a.toggleWipers}><Icon name="wiper" size={16} /> Wipers</button>
      <button type="button" className="sim-pop-row" onClick={a.toggleCabLight}><Icon name="cabLight" size={16} /> Cab light</button>
      <button type="button" className="sim-pop-row" onClick={p.onTogglePanels}><Icon name="eyeOff" size={16} /> {p.panelsHidden ? 'Show' : 'Hide'} panels <kbd>U</kbd></button>
      <div className="sim-pop-help">W/S: Throttle · X: Brake · Space: E-Brake · R/F/V: Direction · E: Doors · H: Horn · L: Lights · K: Auto stop · M: Map</div>
    </div>
  );
}

export function SimulatorHud(p: SimulatorHudProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [fold, setFold] = useState<Record<string, boolean>>((): Record<string, boolean> => {
    const mobile = typeof window !== 'undefined' && window.innerWidth <= 960;
    return mobile ? { info: true, geo: true, next: true, speed: true } : {};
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
    <button type="button" className="rf-chev" onClick={() => toggleFold(k)} title={`${fold[k] ? 'Show' : 'Hide'} panel (${KEYS[k]})`} aria-label={`${fold[k] ? 'Show' : 'Hide'} panel`}>
      {KEYS[k]}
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
  const sig = hud.nextSignalAspect === 'STOP' ? 'red' : hud.nextSignalAspect === 'CAUTION' ? 'yellow' : 'green';
  const sigText = sig === 'red' ? 'Signal: Stop' : sig === 'yellow' ? 'Signal: Caution' : 'Signal: Proceed';
  const sigShort = sig === 'red' ? 'Stop' : sig === 'yellow' ? 'Caution' : 'Proceed';
  const sigAspectLabel = hud.nextSignalAspect;
  const trackStatusText =
    hud.emergencyBrake
      ? 'E-BRAKE ACTIVE'
      : hud.signalViolations > 0 && hud.nextSignalAspect === 'STOP'
        ? 'SPAD VIOLATION'
        : hud.nextSignalAspect === 'STOP'
          ? 'RED HOLD'
          : hud.nextSignalAspect === 'CAUTION'
            ? 'RESTRICTED'
            : 'CLEAR';
  const trackStatusTone =
    hud.emergencyBrake || hud.nextSignalAspect === 'STOP'
      ? 'bad'
      : hud.nextSignalAspect === 'CAUTION'
        ? 'warn'
        : 'ok';
  const revLabel = hud.reverser === 1 ? 'FWD' : hud.reverser === -1 ? 'REV' : 'NEU';
  const pf = p.platformOf(nextCode);
  const stopPopupKey = `${hud.nextStopIndex}:${nextCode}`;
  const platformCount = Math.min(5, Math.max(2, stations?.[nextCode]?.platformCount ?? 2));
  const approaching = Boolean(next && !hud.doorsOpen && !hud.accident);
  const showPfPopup = approaching && distMeters > 560 && distMeters <= 3000 && !doneKeys[`pf:${stopPopupKey}`];
  const showAutoPopup = approaching && distMeters > 6 && distMeters <= 2500 && !hud.autoStop && !doneKeys[`auto:${stopPopupKey}`];
  const over = hud.speedKmh > hud.postedSpeedLimitKmh + 2;
  const dateStr = (() => {
    const d = new Date(`${timetable.requestedDate}T00:00:00`);
    return Number.isNaN(d.getTime()) ? timetable.requestedDate : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  })();
  const phase = hud.emergencyBrake ? 'Emergency brake' : hud.doorsOpen ? 'Boarding' : hud.autoStop ? 'Auto stopping' : hud.stopPhase.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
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
          <span className="rf-logo"><Icon name="train" size={26} /></span>
          <div><b>Indian Railway</b><b>Train Simulator</b></div>
        </div>
        <div className="rf-cell">
          <Icon name="pin" size={26} />
          <div><strong>{timetable.trainNumber} {timetable.officialName}</strong><small>{nm(first)} → {nm(last)} · Next: {nextName}</small></div>
        </div>
        <div className="rf-cell">
          <Icon name="clock" size={26} />
          <div><strong>{hud.clockHhMmSs} IST</strong><small>{dateStr}</small></div>
        </div>
        <div className="rf-cell">
          <Icon name="gauge" size={26} />
          <div><strong className={over ? 'bad' : ''}>{Math.round(hud.speedKmh)} / {hud.postedSpeedLimitKmh} km/h</strong><small className={`rf-track-tag ${trackStatusTone}`}>Track: {trackStatusText}</small></div>
        </div>
        <div className="rf-cell">
          <Icon name="flag" size={26} />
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
          {topMenuOpen ? '✕' : '☰'}
        </button>
        <div className={`rf-top-btns ${topMenuOpen ? 'open' : ''}`}>
          <button type="button" className="rf-tb rf-mob-cam" onClick={() => { actions.switchCamera(); setTopMenuOpen(false); }} title={`Camera: ${p.cameraMode} (C)`}><Icon name="camera" size={18} /> <span>Cam</span></button>
          <button type="button" className={`rf-tb ${controlsOpen ? 'on' : ''}`} onClick={() => { setControlsOpen((v) => !v); setSettingsOpen(false); setTopMenuOpen(false); }} title="Controls"><Icon name="gamepad" size={20} /> <span>Controls</span></button>
          <button type="button" className={`rf-tb ${mapOpen ? 'on' : ''}`} onClick={() => { p.onToggleMap(); setTopMenuOpen(false); }} title="Route map (M)"><Icon name="map" size={20} /> <span>Map</span></button>
          <button type="button" className={`rf-tb ${settingsOpen ? 'on' : ''}`} onClick={() => { setSettingsOpen((v) => !v); setControlsOpen(false); setTopMenuOpen(false); }} title="Settings"><Icon name="settings" size={20} /> <span>Settings</span></button>
          <button type="button" className="rf-tb exit" onClick={() => { setTopMenuOpen(false); actions.pause(); }} title="Pause / Exit (Esc)"><Icon name="close" size={20} /> <span>Exit</span></button>
        </div>
      </header>

      {controlsOpen && <ControlsPopover p={p} onClose={() => setControlsOpen(false)} />}
      {settingsOpen && <SettingsPopover hud={hud} muted={p.muted} rake={p.rake} weather={p.weather} timeOfDay={p.timeOfDay} actions={actions} onClose={() => setSettingsOpen(false)} />}

      {!hide && (
        <div className={`rf-macls-beacon ${sig}`} role="status" aria-label="Railway signal aspect">
          <div className="rf-macls-head" aria-hidden="true">
            <span className={`lamp r ${hud.nextSignalAspect === 'STOP' ? 'on' : ''}`} />
            <span className={`lamp y ${hud.nextSignalAspect === 'CAUTION' ? 'on' : ''}`} />
            <span className={`lamp g ${hud.nextSignalAspect === 'PROCEED' ? 'on' : ''}`} />
          </div>
          <div className="rf-macls-info">
            <div className="rf-macls-top">
              <strong>SIGNAL: {sigAspectLabel}</strong>
              <em>{Math.round(hud.nextSignalDistanceMeters)} m</em>
            </div>
            <small>{hud.signalInstruction}</small>
          </div>
        </div>
      )}

      {!hide && (
        <div className="rf-side-cards">
          <section className={`rf-glass rf-speed ${fold.speed ? 'collapsed' : ''}`}>
            {chev('speed')}
            <h4 className="rf-title"><Icon name="gauge" size={20} /> Speed &amp; Signal</h4>
            <div className="rf-speed-row">
              <span className="rf-limit">{hud.postedSpeedLimitKmh}</span>
              <div><small>Speed Limit</small><strong>{hud.postedSpeedLimitKmh} km/h</strong></div>
              <i className="rf-sep" />
              <span className={`rf-gauge ${over ? 'bad' : ''}`}><Icon name="gauge" size={34} /></span>
              <div><small>Current Speed</small><strong className={over ? 'bad' : ''}>{Math.round(hud.speedKmh)} km/h</strong></div>
            </div>
            <div className="rf-zone-chip">
              <b>{hud.environmentLabel}</b>
              <span>{hud.weatherLabel}</span>
            </div>
            <div className={`rf-signal ${sig}`}>
              <Icon name="alert" size={18} /> {sigText} <em>{Math.round(hud.nextSignalDistanceMeters)} m</em>
            </div>
            {hud.nextSpeedLimitDistanceMeters < 2000 && hud.nextSpeedLimitKmh !== hud.postedSpeedLimitKmh && (
              <div className="rf-signal yellow"><Icon name="alert" size={18} /> Speed {hud.nextSpeedLimitKmh} in {Math.round(hud.nextSpeedLimitDistanceMeters)} m</div>
            )}
            {hud.trackChangeDistanceMeters !== null && (
              <div className="rf-signal yellow"><Icon name="rotate" size={18} /> Track change in {Math.round(hud.trackChangeDistanceMeters)} m</div>
            )}
            {hud.activeCrossing && (
              <div className={`rf-signal ${hud.activeCrossing.gateClosed ? 'amber' : 'yellow'}`}>
                <Icon name="alert" size={18} /> LC {hud.activeCrossing.gateClosed ? 'Gate Closed' : 'Warning'}: {hud.activeCrossing.name} <em>{Math.round(hud.activeCrossing.distanceMeters)} m</em>
              </div>
            )}
            {hud.activeWorkZone && (
              <div className="rf-signal red">
                <Icon name="alert" size={18} /> {hud.activeWorkZone.title} · TSR {hud.activeWorkZone.speedLimitKmh} km/h <em>{Math.round(hud.activeWorkZone.distanceMeters)} m</em>
              </div>
            )}
            {hud.passingStation && (
              <div className="rf-signal passing">
                <Icon name="station" size={18} /> {hud.passingStation.name} · PF {hud.passingStation.assignedTrack} · PASSING THROUGH <em>{Math.round(hud.passingStation.distanceMeters)} m</em>
              </div>
            )}
            {hud.activeBridge ? (
              <div className="rf-signal blue"><Icon name="info" size={18} /> {hud.activeBridge.name} ({hud.activeBridge.kind.replace('_', ' ')}) <em>{Math.round(hud.activeBridge.distanceMeters)} m</em></div>
            ) : hud.nextBridgeDistanceMeters !== null ? (
              <div className="rf-signal blue"><Icon name="info" size={18} /> River bridge in {Math.round(hud.nextBridgeDistanceMeters)} m</div>
            ) : null}
            {hud.trainAheadGapMeters !== null && (
              <div className="rf-signal yellow"><Icon name="train" size={18} /> Train ahead <em>{Math.round(hud.trainAheadGapMeters)} m</em></div>
            )}
            {hud.atpActive && (
              <div className="rf-signal blue"><Icon name="check" size={18} /> {hud.autoHoldReason ?? 'ATP protection active'}</div>
            )}
          </section>

          <section className={`rf-glass rf-geo ${fold.geo ? 'collapsed' : ''}`} aria-label="Geographical location info">
            {chev('geo')}
            <h4><Icon name="pin" size={18} /> Location &amp; Terrain</h4>
            <dl className="rf-geo-dl">
              <dt>Region</dt><dd>{hud.geo.stateLabel}</dd>
              <dt>Coords</dt><dd>{hud.geo.latitude.toFixed(3)}°N, {hud.geo.longitude.toFixed(3)}°E</dd>
              <dt>Elevation (DEM)</dt><dd>{Math.round(hud.geo.elevationM)} m MSL</dd>
              <dt>Terrain</dt><dd>{hud.geo.terrainLabel}</dd>
              <dt>Land Use</dt><dd>{hud.geo.landUseLabel}</dd>
              <dt>City / Town</dt><dd>{hud.geo.nearestCityOrTown}</dd>
              <dt>Village</dt><dd>{hud.geo.nearestVillage}</dd>
              <dt>Water Feature</dt><dd>{hud.geo.nearbyWaterFeature}</dd>
              <dt>Industrial</dt><dd>{hud.geo.nearbyIndustrial}</dd>
              <dt>Next Landmark</dt><dd>{hud.geo.nextLandmark}</dd>
            </dl>
            <small className="rf-geo-attr">{hud.geo.attributionNote}</small>
          </section>

          <section className={`rf-glass rf-info ${fold.info ? 'collapsed' : ''}`}>
            {chev('info')}
            <h4><Icon name="train" size={20} /> Train Info</h4>
            <dl>
              <dt>Speed</dt><dd>{Math.round(hud.speedKmh)} km/h</dd>
              <dt>Speed Limit</dt><dd>{hud.postedSpeedLimitKmh} km/h</dd>
              <dt>Gradient</dt><dd>{(hud.currentGradientPerMille / 10).toFixed(1)}%</dd>
            </dl>
            <hr />
            <dl className="small">
              <dt><Icon name="pin" size={14} /> Next Station</dt><dd>{nextName}</dd>
              <dt><span className="dot blue" /> Arrival</dt><dd>{nextEta} IST</dd>
              <dt><span className={`dot ${sig}`} /> Signal</dt><dd>{sigShort}</dd>
            </dl>
          </section>

          <section className={`rf-glass rf-next ${fold.next ? 'collapsed' : ''}`}>
            {chev('next')}
            <h4><Icon name="flag" size={20} /> Next Stop</h4>
            <div className="rf-next-row"><span className="rf-nbadge">PF {pf}</span><strong>{nextName}</strong><em>({distText})</em></div>
            <div className="rf-next-row"><Icon name="clock" size={22} /><div><small>Arrival</small><strong>{nextEta} IST</strong></div><em className="ph">{phase}</em></div>
            <div className="rf-prog"><i style={{ width: `${legPct}%` }} /><b>{Math.round(progress)}%</b></div>
            <button type="button" className="rf-save" onClick={actions.finish}><Icon name="check" size={18} /> End &amp; Save Journey</button>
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
                Svc stop: {Math.round(hud.warning.serviceStoppingDistanceM)} m · E-stop: {Math.round(hud.warning.emergencyStoppingDistanceM)} m · {hud.warning.estimatedStoppingTimeSec.toFixed(1)}s
              </small>
            </div>
          </div>
          {hud.warning.level >= 3 && !hud.emergencyBrake && (
            <button type="button" className="rf-warn-ebrake" onClick={actions.toggleEBrake}>
              {hud.warning.emergencyCanPrevent ? 'APPLY E-BRAKE (SPACE)' : 'FULL EMERGENCY BRAKE'}
            </button>
          )}
          {hud.emergencyBrake && <span className="rf-ebrake-pill">BRAKES ACTIVE · BP {hud.bpPressureBar.toFixed(1)} BAR</span>}
        </div>
      )}

      {!hide && hud.warning.level === 0 && hud.emergencyBrake && !hud.accident && (
        <div className="rf-warn-banner lvl-3" role="status">
          <div className="rf-warn-main">
            <span className="rf-warn-badge">E-BRAKE</span>
            <div className="rf-warn-copy">
              <strong>BRAKES ACTIVE · BP VENTED ({hud.bpPressureBar.toFixed(1)} bar)</strong>
              <small>Come to a standstill before releasing Emergency Brake (Space).</small>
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
                <div><strong>Select platform at {nextName}</strong><small>{Math.round(distMeters)} m to station · currently PF {pf}</small></div>
                <button type="button" className="x" onClick={() => markDone(`pf:${stopPopupKey}`)} title="Dismiss">×</button>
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
                <div><strong>Auto stop at {nextName}?</strong><small>{Math.round(distMeters)} m to PF {pf} stop board · obeys signals &amp; traffic</small></div>
                <button type="button" className="x" onClick={() => markDone(`auto:${stopPopupKey}`)} title="Dismiss">×</button>
              </div>
              <div className="rf-pf-row">
                <button type="button" className="go" onClick={() => { actions.stopTrain(); markDone(`auto:${stopPopupKey}`); }}>Enable auto stop (K)</button>
                <button type="button" onClick={() => markDone(`auto:${stopPopupKey}`)}>Drive manually</button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {hud.accident && (
        <div className="rf-accident" role="alertdialog" aria-label="Accident">
          <div className="rf-glass rf-acc-card">
            <Icon name="alert" size={40} />
            <h3>COLLISION REPORT · {hud.collisionSeverity}</h3>
            <p>{hud.accidentInfo}</p>
            <small>Impact Speed: {Math.round(hud.collisionImpactSpeedKmh)} km/h · Emergency brake applied · Momentum coast dissipation active</small>
            <div className="rf-acc-actions">
              <button type="button" onClick={actions.clearAccident}>Clear Track &amp; Resume</button>
              <button type="button" className="sec" onClick={actions.finish}>End &amp; Save Journey</button>
            </div>
          </div>
        </div>
      )}

      {!hide && (
        <>
          {mapOpen && <RouteMapPanel hud={hud} timetable={timetable} stations={stations} open={mapOpen} onClose={p.onToggleMap} fold={!!fold.map} onFold={() => toggleFold('map')} />}

          <section className={`rf-glass rf-dock ${fold.dock ? 'collapsed' : ''}`}>
            {chev('dock')}
            <div className="rf-dock-head">
              <h4 className="rf-title"><Icon name="throttle" size={20} /> Driving Controls</h4>
              <div className="rf-air-chips">
                <span className={hud.bpPressureBar < 3.6 ? 'bad' : ''}>BP {hud.bpPressureBar.toFixed(1)} bar</span>
                <span>MR {hud.mrPressureBar.toFixed(1)} bar</span>
                <span>REV {revLabel}</span>
                {hud.emergencyBrake && <span className="bad">BRAKES ACTIVE</span>}
              </div>
            </div>
            <div className="rf-sliders">
              <label className="rf-slider thr">
                <span><Icon name="throttle" size={20} /> Throttle <b>{thr}%</b></span>
                <input type="range" min={0} max={100} value={thr} style={{ ['--v' as string]: `${thr}%` }} onChange={(e) => actions.setThrottle(Number(e.target.value) / 100)} aria-label="Throttle" />
              </label>
              <label className="rf-slider brk">
                <span><Icon name="brake" size={20} /> Brake <b>{brk}%</b></span>
                <input type="range" min={0} max={100} value={brk} style={{ ['--v' as string]: `${brk}%` }} onChange={(e) => actions.setBrake(Number(e.target.value) / 100)} aria-label="Service brake" />
              </label>
            </div>
            <div className="rf-btns">
              <Btn icon="rev" label="Reverse" kbd="R" cls="blue" on={hud.reverser === -1} onClick={() => actions.setReverser(-1)} />
              <Btn icon="neutral" label="Neutral" kbd="N" cls="blue" on={hud.reverser === 0} onClick={() => actions.setReverser(0)} />
              <Btn icon="fwd" label="Forward" kbd="V" cls="blue" on={hud.reverser === 1} onClick={() => actions.setReverser(1)} />
              <Btn icon="doorOpen" label="Open Doors" kbd="E" cls="orange" on={hud.doorsOpen} onClick={() => { if (!hud.doorsOpen) actions.toggleDoors(); }} />
              <Btn icon="doorClosed" label="Close Doors" kbd="E" on={!hud.doorsOpen} onClick={() => { if (hud.doorsOpen) actions.toggleDoors(); }} />
              <Btn icon="horn" label="Horn" kbd="H" on={hud.hornActive} down={actions.hornDown} up={actions.hornUp} />
              <Btn icon="light" label="Lights" kbd="L" on={hud.headlights} onClick={actions.toggleLights} />
              <Btn icon="brake" label={hud.autoStop ? 'Stopping' : 'Stop Train'} kbd="K" cls="amber" on={hud.autoStop} onClick={actions.stopTrain} />
              <Btn icon="ebrake" label="E-Brake" kbd="Space" cls="red" on={hud.emergencyBrake} onClick={actions.toggleEBrake} />
            </div>
          </section>
        </>
      )}

      {p.cameraMode === 'WALK' && (
        <div className="its-walk-pad" role="region" aria-label="On-foot walk controls">
          <div className="its-walk-title">ON-FOOT EXPLORE (WASD + Drag Look)</div>
          {p.walkHint && <button type="button" className="its-walk-interact" onClick={actions.interactWorld}>{p.walkHint}</button>}
          <div className="its-walk-dpad">
            <button type="button" onPointerDown={() => actions.walkStep(1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>▲ W</button>
            <div className="its-walk-mid">
              <button type="button" onPointerDown={() => actions.walkStep(0, -1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>◀ A</button>
              <button type="button" onPointerDown={() => actions.walkStep(-1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>▼ S</button>
              <button type="button" onPointerDown={() => actions.walkStep(0, 1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>D ▶</button>
            </div>
          </div>
          <button type="button" className="its-chip-btn" onClick={actions.toggleWalk}>Return to Engine Cab (G)</button>
        </div>
      )}
    </div>
  );
}

void TOP_SPEED_KMH;
void StationYardDiagram;
void AnalogSpeedometer;
