import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../../shared/icons';
import { CAMERA_MODE_LIST, type CameraControlState } from '../cameraController';
import type { FullscreenController } from '../useFullscreen';
import type { CameraMode, DriveMode, ReverserMode, SignallingRegime, SimulationState } from '../simulation';
import { TOP_SPEED_KMH } from '../simulation';
import type { TimeOfDayMode, WeatherKind } from '../world/weatherSystem';
import type { StationMeta, TimetableResponse } from '../types';
import { MobileHud } from './MobileHud';
import { LeverControl } from './LeverControl';
import { SwipeDismiss } from './SwipeDismiss';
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
  setCameraMode: (m: CameraMode) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  toggleInspectMode: () => void;
  togglePanTool: () => void;
  stepCoach: (delta: number) => void;
  clearInspection: () => void;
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
  cameraState?: CameraControlState;
  fullscreen?: FullscreenController;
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

function SettingsPopover({ hud, muted, rake, weather, timeOfDay, fullscreen, actions, onClose }: { hud: SimulationState; muted: boolean; rake: 'WAP7' | 'VANDE'; weather: WeatherKind; timeOfDay: TimeOfDayMode; fullscreen?: FullscreenController; actions: HudActions; onClose: () => void }) {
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
      {fullscreen && (
        <button type="button" className="sim-pop-row" onClick={() => void fullscreen.toggleFullscreen()} title="Toggle browser fullscreen">
          <Icon name={fullscreen.isFullscreen ? 'minimize' : 'maximize'} size={18} />
          {fullscreen.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
        </button>
      )}
      <button type="button" className="sim-primary" onClick={actions.finish} title="End and save journey"><Icon name="check" size={18} /> End &amp; Save</button>
      <div className="sim-pop-help">W/S: Throttle · X: Brake · Space: E-Brake · R/F/V: Dir · E: Doors · H: Horn · L: Lights · K: Stop · M: Map</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
        <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" style={{ height: '24px', width: 'auto', aspectRatio: '2 / 1', objectFit: 'contain', borderRadius: '4px', flex: 'none' }} />
        <div style={{ fontSize: '10px', lineHeight: 1.25, color: 'rgba(226, 232, 240, 0.78)' }}>
          <strong style={{ color: '#f8fafc', display: 'block' }}>RAILVERSE INDIA</strong>
          <span>Developed by AK</span>
        </div>
      </div>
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
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px', paddingTop: '8px', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
        <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" style={{ height: '24px', width: 'auto', aspectRatio: '2 / 1', objectFit: 'contain', borderRadius: '4px', flex: 'none' }} />
        <div style={{ fontSize: '10px', lineHeight: 1.25, color: 'rgba(226, 232, 240, 0.78)' }}>
          <strong style={{ color: '#f8fafc', display: 'block' }}>RAILVERSE INDIA</strong>
          <span>Developed by AK</span>
        </div>
      </div>
    </div>
  );
}

function PassengerPanel({
  hud,
  onClose,
}: {
  hud: SimulationState;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'OVERVIEW' | 'COACHES' | 'STATIONS'>('OVERVIEW');
  const px = hud.passengers;

  return (
    <div className="rf-pax-panel" role="dialog" aria-label="Passenger & Coach Information">
      <div className="rf-pax-head">
        <div>
          <strong>
            <Icon name="users" size={16} /> PASSENGER OPERATIONS · {px.stationName || px.stationCode}
          </strong>
          <small>
            {px.onboardCount} / {px.totalCapacity} onboard ({px.occupancyPct}% full) · {px.exchangePhase}
          </small>
        </div>
        <button type="button" onClick={onClose} title="Close passenger panel (P)" aria-label="Close passenger panel">
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="rf-pax-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'OVERVIEW'} className={tab === 'OVERVIEW' ? 'on' : ''} onClick={() => setTab('OVERVIEW')}>
          Overview
        </button>
        <button type="button" role="tab" aria-selected={tab === 'COACHES'} className={tab === 'COACHES' ? 'on' : ''} onClick={() => setTab('COACHES')}>
          Coaches ({px.coaches.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'STATIONS'} className={tab === 'STATIONS' ? 'on' : ''} onClick={() => setTab('STATIONS')}>
          Stations ({px.stationHistory.length})
        </button>
      </div>

      {tab === 'OVERVIEW' && (
        <div className="rf-pax-body">
          <div className="rf-pax-kpis">
            <div><small>Boarded</small><strong>{px.totalBoarded}</strong></div>
            <div><small>Onboard</small><strong>{px.onboardCount}</strong></div>
            <div><small>Alighted</small><strong>{px.totalAlighted}</strong></div>
            <div><small>Waiting</small><strong>{px.waitingAtCurrentStation}</strong></div>
            <div><small>Free Cap</small><strong>{px.remainingCapacity}</strong></div>
            <div><small>Occupancy</small><strong>{px.occupancyPct}%</strong></div>
          </div>

          <div className="rf-pax-bar-wrap">
            <span>Train Capacity Fill</span>
            <span>{px.onboardCount} / {px.totalCapacity}</span>
          </div>
          <div className="rf-pax-bar">
            <i className={px.occupancyPct >= 95 ? 'full' : px.occupancyPct >= 75 ? 'busy' : ''} style={{ width: `${Math.min(100, px.occupancyPct)}%` }} />
          </div>

          <div className="rf-pax-stn-box">
            <div className="rf-pax-bar-wrap">
              <strong>{px.stationName || px.stationCode} ({px.stationCode})</strong>
              <span className={`rf-pax-phase ${px.exchangePhase.toLowerCase()}`}>{px.exchangePhase}</span>
            </div>
            <div className="rf-pax-bar-wrap">
              <span>Alighting Progress</span>
              <span>{px.alightedHere} / {px.plannedAlighting} ({px.alightingProgressPct}%)</span>
            </div>
            <div className="rf-pax-bar small">
              <i className="alight" style={{ width: `${px.alightingProgressPct}%` }} />
            </div>
            <div className="rf-pax-bar-wrap">
              <span>Boarding Progress</span>
              <span>{px.boardedHere} / {px.plannedBoarding} ({px.boardingProgressPct}%)</span>
            </div>
            <div className="rf-pax-bar small">
              <i style={{ width: `${px.boardingProgressPct}%` }} />
            </div>
          </div>

          <div className="rf-pax-metrics">
            <span>Upcoming Demand: <strong>{px.totalUpcomingWaiting}</strong></span>
            <span>Unboarded / Full: <strong>{px.totalLeftBehind}</strong></span>
            <span>Door Violations: <strong>{px.metrics.doorViolations}</strong></span>
            <span>Early Dep: <strong>{px.metrics.earlyDepartures}</strong></span>
          </div>
        </div>
      )}

      {tab === 'COACHES' && (
        <div className="rf-pax-scroll">
          {px.coaches.map((c) => (
            <div key={c.coachIndex} className={`rf-coach-row ${c.passengerBearing ? '' : 'non-pax'}`}>
              <div className="rf-coach-top">
                <strong>{c.coachNumber}</strong>
                <span>{c.label}</span>
                <em>
                  {c.passengerBearing
                    ? `${c.occupiedCount} / ${c.totalCapacity} (${c.occupancyPct}%)`
                    : 'Non-Passenger'}
                </em>
              </div>
              {c.passengerBearing && (
                <div className="rf-coach-sub">
                  <div className="rf-pax-bar small">
                    <i className={c.occupancyPct >= 95 ? 'full' : c.occupancyPct >= 75 ? 'busy' : ''} style={{ width: `${Math.min(100, c.occupancyPct)}%` }} />
                  </div>
                  <small>
                    Avail {c.availableSeats}
                    {(c.boardedAtStop > 0 || c.alightedAtStop > 0) && ` · +${c.boardedAtStop} / -${c.alightedAtStop}`}
                  </small>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'STATIONS' && (
        <div className="rf-pax-scroll">
          <table className="rf-pax-table">
            <thead>
              <tr>
                <th>Station</th>
                <th>Boarded</th>
                <th>Alighted</th>
                <th>Onboard</th>
                <th>Left</th>
              </tr>
            </thead>
            <tbody>
              {px.stationHistory.map((row) => (
                <tr key={row.stopIndex} className={row.stopIndex === px.activeStopIndex ? 'active' : ''}>
                  <td>{row.stationCode}</td>
                  <td>{row.boarded}</td>
                  <td>{row.alighted}</td>
                  <td>{row.onboardAfter}</td>
                  <td>{row.leftBehind}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function useIsMobileLayout(): boolean {
  const query = '(max-width: 960px), (max-height: 540px) and (pointer: coarse)';
  const [mobile, setMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.(query).matches),
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia(query);
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener?.('change', update);
    window.addEventListener('resize', update);
    return () => {
      mq.removeEventListener?.('change', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return mobile;
}

export function SimulatorHud(p: SimulatorHudProps) {
  const isMobile = useIsMobileLayout();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [sigInspectOpen, setSigInspectOpen] = useState(false);
  const [paxOpen, setPaxOpen] = useState(false);
  const [topMenuOpen, setTopMenuOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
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
      if (e.key === 'p' || e.key === 'P') {
        setPaxOpen((v) => !v);
        return;
      }
      const k = Object.entries(KEYS).find(([, v]) => v === e.key)?.[0];
      if (k) toggleFold(k);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [doneKeys, setDoneKeys] = useState<Record<string, boolean>>({});
  // Alerts can be dismissed (swipe / ×). A dismissed alert stays hidden until its message changes or clears.
  const [dismissedWarn, setDismissedWarn] = useState<string | null>(null);
  const warnKey = `${p.hud.warning.level}|${p.hud.warning.instruction}`;
  const warnActive = p.hud.warning.level > 0 || p.hud.emergencyBrake;
  useEffect(() => { if (!warnActive) setDismissedWarn(null); }, [warnActive]);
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

  if (isMobile) {
    return (
      <MobileHud
        hud={hud}
        timetable={timetable}
        stations={stations}
        platformOf={p.platformOf}
        cameraMode={p.cameraMode}
        cameraState={p.cameraState}
        rake={p.rake}
        muted={p.muted}
        walkHint={p.walkHint}
        fullscreen={p.fullscreen}
        actions={actions}
      />
    );
  }

  return (
    <div className={`sim-hud rf-hud ${headerHidden ? 'header-hidden' : ''}`}>
      {headerHidden && (
        <button
          type="button"
          className="rf-float-toggle"
          onClick={() => setHeaderHidden(false)}
          title="Click to show header"
          aria-label="Show gameplay header"
        >
          <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" className="rf-float-logo" />
        </button>
      )}
      <div className="rf-top-cluster">
        <header className={`rf-top ${headerHidden ? 'hidden' : ''}`}>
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
            <button type="button" className="rf-tb sq rf-mob-cam" onClick={() => { setCameraOpen((v) => !v); setTopMenuOpen(false); }} title={`Camera & Inspect (${p.cameraMode}) (C)`} aria-label="Camera Studio"><Icon name="camera" size={18} /></button>
            <button type="button" className={`rf-tb sq ${cameraOpen ? 'on' : ''}`} onClick={() => { setCameraOpen((v) => !v); setControlsOpen(false); setSettingsOpen(false); setPaxOpen(false); setTopMenuOpen(false); }} title={`Cameras & 3D Views (${p.cameraMode}) (1–8, C)`} aria-label="Camera Modes"><Icon name="camera" size={18} /></button>
            <button type="button" className={`rf-tb sq ${p.cameraState?.inspectMode ? 'on' : ''}`} onClick={() => { actions.toggleInspectMode(); setTopMenuOpen(false); }} title="Train Inspection Mode (I) — Click or double-click any train part" aria-label="Train Inspection Mode"><Icon name="search" size={18} /></button>
            <button type="button" className={`rf-tb sq ${paxOpen ? 'on' : ''}`} onClick={() => { setPaxOpen((v) => !v); setControlsOpen(false); setSettingsOpen(false); setCameraOpen(false); setTopMenuOpen(false); }} title={`Passengers & Coaches: ${hud.passengers.onboardCount}/${hud.passengers.totalCapacity} (P)`} aria-label="Passenger & Coach Occupancy"><Icon name="users" size={18} /></button>
            <button type="button" className={`rf-tb sq ${controlsOpen ? 'on' : ''}`} onClick={() => { setControlsOpen((v) => !v); setSettingsOpen(false); setPaxOpen(false); setCameraOpen(false); setTopMenuOpen(false); }} title="Controls & Shortcuts" aria-label="Controls"><Icon name="gamepad" size={18} /></button>
            <button type="button" className={`rf-tb sq ${mapOpen ? 'on' : ''}`} onClick={() => { p.onToggleMap(); setTopMenuOpen(false); }} title="Route Map (M)" aria-label="Route Map"><Icon name="map" size={18} /></button>
            <button type="button" className={`rf-tb sq ${settingsOpen ? 'on' : ''}`} onClick={() => { setSettingsOpen((v) => !v); setControlsOpen(false); setPaxOpen(false); setCameraOpen(false); setTopMenuOpen(false); }} title="Settings" aria-label="Settings"><Icon name="settings" size={18} /></button>
            <button type="button" className="rf-tb sq exit" onClick={() => { setTopMenuOpen(false); actions.pause(); }} title="Pause / Exit (Esc)" aria-label="Pause or Exit"><Icon name="close" size={18} /></button>
          </div>
          <button
            type="button"
            className="rf-hide-hdr-btn"
            onClick={() => {
              setHeaderHidden(true);
              setTopMenuOpen(false);
              setControlsOpen(false);
              setSettingsOpen(false);
              setPaxOpen(false);
            }}
            title="Hide Header"
            aria-label="Hide gameplay header"
          >
            <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" className="rf-hide-logo" />
            <Icon name="chevDown" size={14} />
          </button>
        </header>

        {controlsOpen && <ControlsPopover p={p} onClose={() => setControlsOpen(false)} />}
        {settingsOpen && <SettingsPopover hud={hud} muted={p.muted} rake={p.rake} weather={p.weather} timeOfDay={p.timeOfDay} fullscreen={p.fullscreen} actions={actions} onClose={() => setSettingsOpen(false)} />}
        {paxOpen && <PassengerPanel hud={hud} onClose={() => setPaxOpen(false)} />}
        {cameraOpen && (
          <div className="sim-pop rf-pop rf-cam-pop" role="dialog" aria-label="Camera & Inspection Studio">
            <div className="sim-pop-head">
              <strong>3D Camera &amp; Inspection</strong>
              <button type="button" onClick={() => setCameraOpen(false)} title="Close Camera Panel" aria-label="Close Camera Panel"><Icon name="close" size={16} /></button>
            </div>
            <div className="rf-cam-grid" role="group" aria-label="Camera Modes">
              {CAMERA_MODE_LIST.map((cm) => {
                const camIcon: IconName =
                  cm.mode === 'CAB' ? 'user' :
                  cm.mode === 'FRONT' ? 'train' :
                  cm.mode === 'SIDE' ? 'speed' :
                  cm.mode === 'REAR' ? 'chevDblLeft' :
                  cm.mode === 'TOP' ? 'compass' :
                  cm.mode === 'FREE' ? 'move' :
                  cm.mode === 'COACH' ? 'users' :
                  cm.mode === 'CHASE' ? 'camera' :
                  cm.mode === 'TRACKSIDE' ? 'pin' : 'eye';
                return (
                  <button
                    key={cm.mode}
                    type="button"
                    className={`rf-cam-btn ${p.cameraMode === cm.mode ? 'on' : ''}`}
                    onClick={() => actions.setCameraMode(cm.mode)}
                    title={`${cm.label}${cm.shortcut ? ` (${cm.shortcut})` : ''}`}
                  >
                    <Icon name={camIcon} size={16} />
                    <span>{cm.short}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className={`rf-cam-btn ${p.cameraMode === 'WALK' ? 'on' : ''}`}
                onClick={actions.toggleWalk}
                title="Walk Platform & Interior (G)"
              >
                <Icon name="pin" size={16} />
                <span>Walk</span>
              </button>
            </div>
            {p.cameraMode === 'COACH' && p.cameraState && (
              <div className="rf-coach-bar">
                <button type="button" onClick={() => actions.stepCoach(-1)} title="Previous Coach"><Icon name="chevDblLeft" size={15} /></button>
                <span>{p.cameraState.coachTitle} ({p.cameraState.coachIdx + 1}/{p.cameraState.coachCount})</span>
                <button type="button" onClick={() => actions.stepCoach(1)} title="Next Coach"><Icon name="chevDblRight" size={15} /></button>
              </div>
            )}
            <div className="rf-cam-tools">
              <button type="button" onClick={actions.zoomIn} title="Zoom In (Scroll / Pinch)"><Icon name="zoomIn" size={16} /></button>
              <button type="button" onClick={actions.zoomOut} title="Zoom Out (Scroll / Pinch)"><Icon name="zoomOut" size={16} /></button>
              <button type="button" className={p.cameraState?.panTool ? 'on' : ''} onClick={actions.togglePanTool} title="Pan Camera (Shift+Drag / Right-Drag)"><Icon name="move" size={16} /></button>
              <button type="button" className={p.cameraState?.inspectMode ? 'on' : ''} onClick={actions.toggleInspectMode} title="Toggle Part Inspection (I) · Double-click any train part"><Icon name="search" size={16} /></button>
              <button type="button" onClick={actions.resetView} title="Reset Camera View (Z)"><Icon name="reset" size={16} /></button>
              <span className="rf-zoom-pct">{p.cameraState?.zoomPct ?? 100}%</span>
            </div>
            <div className="sim-pop-help">Drag: Rotate · Wheel/Pinch: Zoom · Right-Drag/Shift: Pan · Double-Click Part: Focus</div>
          </div>
        )}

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
                <dt><Icon name="users" size={14} /> Pax</dt><dd>{hud.passengers.onboardCount}/{hud.passengers.totalCapacity} ({hud.passengers.occupancyPct}%)</dd>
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

        <div className="rf-notice-rail">
        {!hide && hud.warning.level > 0 && !hud.accident && dismissedWarn !== warnKey && (
          <SwipeDismiss onDismiss={() => setDismissedWarn(warnKey)}>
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
            <button type="button" className="rf-notice-x" onClick={() => setDismissedWarn(warnKey)} aria-label="Dismiss alert"><Icon name="close" size={14} /></button>
          </div>
          </SwipeDismiss>
        )}

        {!hide && hud.warning.level === 0 && hud.emergencyBrake && !hud.accident && dismissedWarn !== 'EBRAKE' && (
          <SwipeDismiss onDismiss={() => setDismissedWarn('EBRAKE')}>
          <div className="rf-warn-banner lvl-3" role="status">
            <div className="rf-warn-main">
              <span className="rf-warn-badge">E-BRAKE</span>
              <div className="rf-warn-copy">
                <strong>BRAKES ACTIVE · BP {hud.bpPressureBar.toFixed(1)} bar</strong>
                <small>Come to a standstill before releasing (Space).</small>
              </div>
            </div>
            <button type="button" className="rf-notice-x" onClick={() => setDismissedWarn('EBRAKE')} aria-label="Dismiss alert"><Icon name="close" size={14} /></button>
          </div>
          </SwipeDismiss>
        )}

        {!hide && (showPfPopup || showAutoPopup) && (
          <div className="rf-popstack">
            {showPfPopup && (
              <SwipeDismiss onDismiss={() => markDone(`pf:${stopPopupKey}`)}>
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
              </SwipeDismiss>
            )}
            {showAutoPopup && (
              <SwipeDismiss onDismiss={() => markDone(`auto:${stopPopupKey}`)}>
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
              </SwipeDismiss>
            )}
          </div>
        )}
        </div>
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
          {hud.doorsOpen && (hud.passengers.exchangePhase === 'ALIGHTING' || hud.passengers.exchangePhase === 'BOARDING' || hud.dwellSecondsRemaining > 0) && (
            <div className="rf-pax-live" role="status" aria-label="Station Passenger Exchange">
              <div className="rf-pax-live-head">
                <span>
                  <Icon name="users" size={15} /> {hud.passengers.stationName || hud.passengers.stationCode} · {hud.passengers.exchangePhase}
                  {hud.dwellSecondsRemaining > 0 && ` · ${Math.ceil(hud.dwellSecondsRemaining)}s`}
                </span>
                <strong>{hud.passengers.onboardCount} / {hud.passengers.totalCapacity} ({hud.passengers.occupancyPct}%)</strong>
              </div>
              <div className="rf-pax-live-bars">
                <span>Alight {hud.passengers.alightedHere}/{hud.passengers.plannedAlighting}</span>
                <div className="rf-pax-bar small"><i className="alight" style={{ width: `${hud.passengers.alightingProgressPct}%` }} /></div>
                <span>Board {hud.passengers.boardedHere}/{hud.passengers.plannedBoarding}</span>
                <div className="rf-pax-bar small"><i style={{ width: `${hud.passengers.boardingProgressPct}%` }} /></div>
              </div>
            </div>
          )}

          {mapOpen && <RouteMapPanel hud={hud} timetable={timetable} stations={stations} open={mapOpen} onClose={p.onToggleMap} fold={!!fold.map} onFold={() => toggleFold('map')} />}

          {/* Floating Inspected Train Part Card (appears when user clicks/double-clicks a real train part) */}
          {p.cameraState?.inspectedPart && (
            <div className="rf-inspect-card" role="status" aria-label="Inspected Train Component">
              <div className="rf-inspect-head">
                <span className="rf-inspect-cat">{p.cameraState.inspectedPart.category}</span>
                <strong>{p.cameraState.inspectedPart.name}</strong>
                <div className="rf-inspect-acts">
                  <button type="button" onClick={actions.zoomIn} title="Zoom Closer"><Icon name="zoomIn" size={15} /></button>
                  <button type="button" onClick={actions.zoomOut} title="Zoom Out"><Icon name="zoomOut" size={15} /></button>
                  <button type="button" onClick={actions.resetView} title="Reset Camera (Z)"><Icon name="reset" size={15} /></button>
                  <button type="button" onClick={actions.clearInspection} title="Clear Inspection"><Icon name="close" size={15} /></button>
                </div>
              </div>
              <small>{p.cameraState.inspectedPart.description}</small>
            </div>
          )}

          {/* Compact Corner Camera Micro-Toolbar (Zoom / Pan / Inspect / Reset / Mode Switcher) */}
          <div className="rf-cam-micro" role="toolbar" aria-label="Quick Camera Controls">
            <button type="button" onClick={actions.zoomIn} title="Zoom In"><Icon name="zoomIn" size={16} /></button>
            <button type="button" onClick={actions.zoomOut} title="Zoom Out"><Icon name="zoomOut" size={16} /></button>
            <button type="button" className={p.cameraState?.panTool ? 'on' : ''} onClick={actions.togglePanTool} title="Pan Tool (Right-drag / Shift+Drag)"><Icon name="move" size={16} /></button>
            <button type="button" className={p.cameraState?.inspectMode ? 'on' : ''} onClick={actions.toggleInspectMode} title="Inspect Part Mode (I) · Double-click train part"><Icon name="search" size={16} /></button>
            <button type="button" onClick={actions.resetView} title="Reset Camera (Z)"><Icon name="reset" size={16} /></button>
            <button type="button" className={cameraOpen ? 'on' : ''} onClick={() => setCameraOpen((v) => !v)} title={`Camera Modes: ${p.cameraMode}`}><Icon name="camera" size={16} /></button>
          </div>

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

                  <LeverControl
                    kind="thr"
                    label="Throttle"
                    horizontal
                    pct={thr}
                    disabled={hud.emergencyBrake}
                    title={`Throttle ${thr}% (W / S, drag lever, or hold ^/v)`}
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

                  <LeverControl
                    kind="brk"
                    label="Brake"
                    horizontal
                    pct={brk}
                    title={`Service Brake ${brk}% (X, drag lever, or hold ^/v)`}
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
