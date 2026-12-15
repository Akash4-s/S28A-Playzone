import { useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { CAMERA_MODE_LIST, type CameraControlState } from '../cameraController';
import type { CameraMode, SimulationState } from '../simulation';
import type { FullscreenController } from '../useFullscreen';
import type { StationMeta, TimetableResponse } from '../../types';
import type { HudActions } from './SimulatorHud';
import { SatelliteMap, type MapPoint } from './SatelliteMap';
import './mobileHud.css';

export interface MobileHudProps {
  hud: SimulationState;
  timetable: TimetableResponse;
  stations?: Record<string, StationMeta>;
  platformOf: (code: string) => number;
  cameraMode: CameraMode;
  cameraState?: CameraControlState;
  rake: 'WAP7' | 'VANDE';
  muted: boolean;
  walkHint: string | null;
  fullscreen?: FullscreenController;
  actions: HudActions;
}

type InfoDrawerKind = 'NONE' | 'TRAIN' | 'GEO' | 'ROUTE' | 'PAX' | 'SIGNAL';

function useHoldRepeat(stepFn: () => void, intervalMs = 55) {
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(stepFn);
  stepRef.current = stepFn;

  const stop = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => stop, []);

  const start = () => {
    stop();
    stepRef.current();
    timerRef.current = window.setInterval(() => stepRef.current(), intervalMs);
  };

  return {
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      start();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
  };
}

export function MobileHud({
  hud,
  timetable,
  stations,
  platformOf,
  cameraState,
  rake,
  muted,
  walkHint,
  fullscreen,
  actions,
}: MobileHudProps) {
  const [headerHidden, setHeaderHidden] = useState(false);
  const [infoMenuOpen, setInfoMenuOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [drawer, setDrawer] = useState<InfoDrawerKind>('NONE');
  const [camOpen, setCamOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [doneKeys, setDoneKeys] = useState<Record<string, boolean>>({});

  const toggleDrawer = (kind: InfoDrawerKind) => {
    setSettingsOpen(false);
    setCamOpen(false);
    setDrawer((cur) => (cur === kind ? 'NONE' : kind));
  };

  const toggleInfoMenu = () => {
    setSettingsOpen(false);
    setCamOpen(false);
    setInfoMenuOpen((open) => {
      if (open && drawer !== 'SIGNAL') {
        setDrawer('NONE');
      }
      return !open;
    });
  };

  const stops = timetable.stops;
  const next = stops[hud.nextStopIndex];
  const nextCode = next?.stationCode ?? stops[stops.length - 1]?.stationCode ?? '';
  const nm = (c: string) => stations?.[c]?.name ?? c;
  const nextName = nm(nextCode);
  const distMeters = next ? Math.max(0, next.distanceFromOriginKm * 1000 - hud.distanceMeters) : 0;
  const distText = distMeters >= 1000 ? `${(distMeters / 1000).toFixed(1)} km` : `${Math.round(distMeters)} m`;
  const nextEta = next?.arrival ?? next?.departure ?? '--:--';
  const totalKm = timetable.totalDistanceKm || stops[stops.length - 1]?.distanceFromOriginKm || 1;
  const remainingKm = Math.max(0, totalKm - hud.distanceMeters / 1000);
  const pf = platformOf(nextCode);
  const stopPopupKey = `${hud.nextStopIndex}:${nextCode}`;
  const platformCount = Math.min(5, Math.max(2, stations?.[nextCode]?.platformCount ?? 2));
  const approaching = Boolean(next && !hud.doorsOpen && !hud.accident);
  const showPfPopup = approaching && distMeters > 560 && distMeters <= 3000 && !doneKeys[`pf:${stopPopupKey}`];
  const showAutoPopup = approaching && distMeters > 6 && distMeters <= 2500 && !hud.autoStop && !doneKeys[`auto:${stopPopupKey}`];
  const markDone = (k: string) => setDoneKeys((v) => ({ ...v, [k]: true }));

  const isMoving = hud.velocityMps > 0.3;
  const over = hud.speedKmh > hud.postedSpeedLimitKmh + 2;
  const thrPct = Math.round(hud.throttle * 100);
  const brkPct = Math.round(hud.serviceBrake * 100);

  const activeSig = hud.signalInspection?.activeSignal;
  const lamps = activeSig?.lamps ?? {
    red: hud.nextSignalAspect === 'STOP',
    yellow:
      hud.nextSignalAspect === 'CAUTION' ||
      hud.nextSignalAspect === 'PRELIM_CAUTION' ||
      hud.nextSignalAspect === 'FLASHING_YELLOW',
    yellowTop: hud.nextSignalAspect === 'PRELIM_CAUTION',
    green: hud.nextSignalAspect === 'PROCEED',
    flashing: hud.nextSignalAspect === 'FLASHING_YELLOW',
  };
  const sigTone = hud.nextSignalAspect === 'STOP' ? 'red' : hud.nextSignalAspect === 'PROCEED' ? 'green' : 'yellow';
  const sigText =
    hud.nextSignalAspect === 'STOP'
      ? 'STOP'
      : hud.nextSignalAspect === 'PRELIM_CAUTION'
        ? 'DBL YEL'
        : hud.nextSignalAspect === 'FLASHING_YELLOW'
          ? 'FLSH YEL'
          : hud.nextSignalAspect === 'CAUTION'
            ? 'CAUTION'
            : 'PROCEED';

  const trackStatus = hud.emergencyBrake
    ? { label: 'E-BRAKE', tone: 'bad' }
    : hud.nextSignalAspect === 'STOP'
      ? { label: 'RED HOLD', tone: 'bad' }
      : hud.nextSignalAspect !== 'PROCEED'
        ? { label: 'CAUTION', tone: 'warn' }
        : { label: 'CLEAR', tone: 'ok' };

  // Press-and-hold throttle & brake refs reading latest state safely
  const latestHudRef = useRef(hud);
  latestHudRef.current = hud;

  const holdThrUp = useHoldRepeat(() => {
    if (latestHudRef.current.emergencyBrake) return;
    actions.setThrottle(Math.min(1, latestHudRef.current.throttle + 0.04));
  });
  const holdThrDown = useHoldRepeat(() => {
    actions.setThrottle(Math.max(0, latestHudRef.current.throttle - 0.05));
  });
  const holdBrkApply = useHoldRepeat(() => {
    actions.setBrake(Math.min(1, latestHudRef.current.serviceBrake + 0.05));
  });
  const holdBrkRelease = useHoldRepeat(() => {
    actions.setBrake(Math.max(0, latestHudRef.current.serviceBrake - 0.06));
  });

  const routeCoords = stops.map((s) => stations?.[s.stationCode]);
  const hasRouteCoords = routeCoords.length > 1 && routeCoords.every((c) => c && c.latitude !== null && c.longitude !== null);
  const dKm = hud.distanceMeters / 1000;
  let legIdx = 0;
  for (let i = 0; i < stops.length - 1; i++) if (dKm >= stops[i].distanceFromOriginKm) legIdx = i;
  const stA = stops[legIdx];
  const stB = stops[Math.min(legIdx + 1, stops.length - 1)];
  const legFrac = Math.max(0, Math.min(1, (dKm - stA.distanceFromOriginKm) / Math.max(0.001, stB.distanceFromOriginKm - stA.distanceFromOriginKm)));
  const routeMapPts: MapPoint[] = hasRouteCoords
    ? stops.map((s, i) => ({
        lat: routeCoords[i]!.latitude as number,
        lon: routeCoords[i]!.longitude as number,
        label: s.stationCode,
        state: i < hud.nextStopIndex ? 'passed' : i === hud.nextStopIndex ? 'next' : 'future',
      }))
    : [];
  const trainCoord =
    routeMapPts.length > 1
      ? {
          lat: routeMapPts[legIdx].lat + (routeMapPts[Math.min(legIdx + 1, routeMapPts.length - 1)].lat - routeMapPts[legIdx].lat) * legFrac,
          lon: routeMapPts[legIdx].lon + (routeMapPts[Math.min(legIdx + 1, routeMapPts.length - 1)].lon - routeMapPts[legIdx].lon) * legFrac,
        }
      : { lat: 28.64, lon: 77.22 };

  return (
    <div className={`mh-root ${headerHidden ? 'header-hidden' : ''}`}>
      {/* Restore header pill when top header is collapsed */}
      {headerHidden && (
        <button
          type="button"
          className="mh-float-restore"
          onClick={() => setHeaderHidden(false)}
          aria-label="Show Mobile Header"
        >
          <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" />
          <Icon name="chevDown" size={14} />
        </button>
      )}

      {/* 1. COMPACT MOBILE TOP HEADER */}
      <header className={`mh-top ${headerHidden ? 'hidden' : ''}`}>
        <div className="mh-brand">
          <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" />
          <div className="mh-train-tag">
            <strong>{timetable.trainNumber}</strong>
            <small>{rake === 'VANDE' ? 'Vande' : 'WAP-7'}</small>
          </div>
        </div>

        <div className={`mh-speed-pill ${over ? 'over' : ''}`}>
          <strong>{Math.round(hud.speedKmh)}</strong>
          <span>/{hud.postedSpeedLimitKmh} km/h</span>
        </div>

        <div className={`mh-track-dot ${trackStatus.tone}`} title={`Track: ${trackStatus.label}`}>
          <i />
          <span>{trackStatus.label}</span>
        </div>

        <div className="mh-top-acts">
          <button
            type="button"
            className={`mh-hbtn ${fullscreen?.isFullscreen ? 'on' : ''}`}
            onClick={() => void fullscreen?.toggleFullscreen()}
            aria-label={fullscreen?.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
            title={fullscreen?.isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            <Icon name={fullscreen?.isFullscreen ? 'minimize' : 'maximize'} size={17} />
          </button>
          <button
            type="button"
            className={`mh-hbtn ${settingsOpen ? 'on' : ''}`}
            onClick={() => {
              setSettingsOpen((v) => !v);
              setDrawer('NONE');
              setInfoMenuOpen(false);
              setCamOpen(false);
            }}
            aria-label="Settings"
          >
            <Icon name="settings" size={17} />
          </button>
          <button
            type="button"
            className="mh-hbtn"
            onClick={() => setHeaderHidden(true)}
            aria-label="Hide Header"
            title="Hide Header"
          >
            <Icon name="chevUp" size={16} />
          </button>
          <button
            type="button"
            className="mh-hbtn exit"
            onClick={actions.pause}
            aria-label="Pause or Exit"
          >
            <Icon name="close" size={17} />
          </button>
        </div>
      </header>

      {/* 2. CONSISTENT TOP ROW: SIGNAL CARD & NEXT STATION CARD */}
      <div className="mh-sub-row">
        <button
          type="button"
          className={`mh-sig-pill ${sigTone} ${drawer === 'SIGNAL' ? 'open' : ''}`}
          onClick={() => toggleDrawer('SIGNAL')}
          aria-expanded={drawer === 'SIGNAL'}
          aria-label="Railway signal indicator"
        >
          <span className="mh-sig-lamps" aria-hidden="true">
            <i className={`r ${lamps.red ? 'on' : ''}`} />
            <i className={`y ${lamps.yellow ? 'on' : ''}`} />
            <i className={`g ${lamps.green ? 'on' : ''}`} />
          </span>
          <span className="mh-sig-meta">
            <strong>{activeSig?.id ?? 'SIGNAL'} · {sigText}</strong>
            <small>{Math.round(hud.nextSignalDistanceMeters)} m · Max {hud.postedSpeedLimitKmh} km/h</small>
          </span>
          <Icon name="chevronRight" size={14} />
        </button>

        <button
          type="button"
          className={`mh-next-pill ${drawer === 'ROUTE' ? 'open' : ''}`}
          onClick={() => toggleDrawer('ROUTE')}
          aria-label="Next station status"
        >
          <Icon name="pin" size={15} />
          <span className="mh-next-meta">
            <strong>{nextName}</strong>
            <small>{distText} · ETA {nextEta} · PF {pf}</small>
          </span>
          <Icon name="chevronRight" size={14} />
        </button>
      </div>

      {/* Collision / Emergency Brake / Work Zone Warning Pill */}
      {hud.warning.level > 0 && (
        <div className={`mh-warn lvl-${hud.warning.level}`} role="alert">
          <Icon name="alert" size={16} />
          <span>
            {hud.warning.label}: {hud.warning.instruction}
            {hud.warning.distanceToObstacleM !== null ? ` (${Math.round(hud.warning.distanceToObstacleM)} m)` : ''}
          </span>
          {hud.warning.level >= 3 && !hud.emergencyBrake && (
            <button type="button" onClick={actions.toggleEBrake}>E-BRAKE</button>
          )}
        </div>
      )}

      {/* Approaching Platform Selection & Auto-Stop Compact Prompt */}
      {(showPfPopup || showAutoPopup) && (
        <div className="mh-popstack">
          {showPfPopup && (
            <div className="mh-mini-prompt">
              <span>{nextCode} PF {pf}:</span>
              <div className="mh-pf-chips">
                {[1, 2, 3, 4, 5].slice(0, platformCount).map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={pf === n ? 'on' : ''}
                    onClick={() => {
                      actions.selectPlatform(n);
                      markDone(`pf:${stopPopupKey}`);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button type="button" className="x" onClick={() => markDone(`pf:${stopPopupKey}`)}><Icon name="close" size={13} /></button>
            </div>
          )}
          {showAutoPopup && (
            <div className="mh-mini-prompt">
              <span>Auto-stop {nextCode} ({Math.round(distMeters)}m)?</span>
              <button type="button" className="go" onClick={() => { actions.stopTrain(); markDone(`auto:${stopPopupKey}`); }}>Auto</button>
              <button type="button" className="x" onClick={() => markDone(`auto:${stopPopupKey}`)}><Icon name="close" size={13} /></button>
            </div>
          )}
        </div>
      )}

      {/* 3. MIDDLE STAGE: CLEAN 3D VIEW (INFO MENU & DRAWER ONLY ON CLICK) + RIGHT ZOOM RAIL */}
      <div className="mh-mid-stage">
        <div className="mh-left-area">
          {infoMenuOpen && (
            <div className="mh-info-rail" role="menu" aria-label="Train Telemetry Menu">
              <button type="button" role="menuitem" className={drawer === 'TRAIN' ? 'on' : ''} onClick={() => toggleDrawer('TRAIN')}>
                <Icon name="train" size={14} /><span>Train</span><Icon name="chevronRight" size={12} />
              </button>
              <button type="button" role="menuitem" className={drawer === 'GEO' ? 'on' : ''} onClick={() => toggleDrawer('GEO')}>
                <Icon name="pin" size={14} /><span>Location</span><Icon name="chevronRight" size={12} />
              </button>
              <button type="button" role="menuitem" className={drawer === 'ROUTE' ? 'on' : ''} onClick={() => toggleDrawer('ROUTE')}>
                <Icon name="route" size={14} /><span>Route</span><Icon name="chevronRight" size={12} />
              </button>
              <button type="button" role="menuitem" className={drawer === 'PAX' ? 'on' : ''} onClick={() => toggleDrawer('PAX')}>
                <Icon name="users" size={14} /><span>Pax</span><Icon name="chevronRight" size={12} />
              </button>
            </div>
          )}

          {drawer !== 'NONE' && (
            <div className="mh-drawer" role="dialog" aria-label="Telemetry Detail">
              <div className="mh-drawer-head">
                <strong>
                  {drawer === 'TRAIN' ? 'Train Info' : drawer === 'GEO' ? 'Location & Terrain' : drawer === 'ROUTE' ? 'Route Map' : drawer === 'PAX' ? 'Passengers' : 'Signal Aspect'}
                </strong>
                <button type="button" onClick={() => setDrawer('NONE')} aria-label="Collapse panel"><Icon name="close" size={14} /></button>
              </div>
              {drawer === 'TRAIN' && (
                <div className="mh-kv">
                  <div><span>Rake</span><strong>{rake === 'VANDE' ? 'Vande Bharat' : 'WAP-7 LHB'}</strong></div>
                  <div><span>Remaining</span><strong>{Math.round(remainingKm)} km</strong></div>
                  <div><span>BP / MR</span><strong>{hud.bpPressureBar.toFixed(1)} / {hud.mrPressureBar.toFixed(1)} bar</strong></div>
                  <div><span>Score</span><strong>{hud.score} pts ({hud.onTimeStops}/{stops.length})</strong></div>
                  <div><span>Clock</span><strong>{hud.clockHhMmSs} IST</strong></div>
                </div>
              )}
              {drawer === 'GEO' && (
                <div className="mh-kv">
                  <div><span>Zone</span><strong>{hud.environmentLabel}</strong></div>
                  <div><span>Place</span><strong>{hud.geo?.nearestCityOrTown ?? 'Corridor'}</strong></div>
                  <div><span>Waterway</span><strong>{hud.geo?.nearbyWaterFeature ?? 'None'}</strong></div>
                  <div><span>Terrain / Grade</span><strong>{hud.geo?.terrainLabel ?? 'Plains'} ({(hud.currentGradientPerMille / 10).toFixed(1)}%)</strong></div>
                </div>
              )}
              {drawer === 'PAX' && (
                <div className="mh-kv">
                  <div><span>Onboard</span><strong>{hud.passengers.onboardCount} / {hud.passengers.totalCapacity} ({hud.passengers.occupancyPct}%)</strong></div>
                  <div><span>Station</span><strong>{hud.passengers.stationCode} ({hud.passengers.exchangePhase})</strong></div>
                  <div><span>Boarded Total</span><strong>{hud.passengers.totalBoarded} pax</strong></div>
                  <div><span>Alighted Total</span><strong>{hud.passengers.totalAlighted} pax</strong></div>
                </div>
              )}
              {drawer === 'SIGNAL' && (
                <div className="mh-kv">
                  <div><span>Signal</span><strong>{activeSig?.id ?? 'SIGNAL'}</strong></div>
                  <div><span>Aspect</span><strong>{activeSig?.aspect ?? hud.nextSignalAspect}</strong></div>
                  <div><span>Reason</span><strong>{activeSig?.reason ?? hud.signalInstruction}</strong></div>
                  <div><span>Block</span><strong>{activeSig?.protectedBlockId ?? 'MAIN_UP'}</strong></div>
                </div>
              )}
              {drawer === 'ROUTE' && (
                <div className="mh-map-box">
                  {hasRouteCoords ? (
                    <SatelliteMap points={routeMapPts} train={trainCoord} />
                  ) : (
                    <div style={{ fontSize: '11px', color: '#cbd5e1' }}>Corridor stops: {stops.map((s) => s.stationCode).join(' → ')}</div>
                  )}
                  <div className="mh-map-foot">
                    <span>Track: PF {pf}</span>
                    <button type="button" onClick={actions.switchTrack}>Switch PF</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 4. RIGHT NON-OVERLAPPING ZOOM RAIL (OPENED VIA FOOTER ZOOM ICON) */}
        {zoomOpen && (
          <div className="mh-zoom-rail" aria-label="Camera Zoom">
            <button type="button" onClick={actions.zoomIn} aria-label="Zoom In"><Icon name="plus" size={18} /></button>
            <button type="button" onClick={actions.zoomOut} aria-label="Zoom Out"><Icon name="minus" size={18} /></button>
          </div>
        )}
      </div>

      {/* Inspected 3D Component Info Banner (when double-tapped or clicked in inspect mode) */}
      {cameraState?.inspectedPart && (
        <div className="mh-inspect-banner" role="status">
          <div className="mh-insp-top">
            <span className="tag">{cameraState.inspectedPart.category}</span>
            <strong>{cameraState.inspectedPart.name}</strong>
            <button type="button" onClick={actions.resetView} title="Reset Camera"><Icon name="reset" size={14} /></button>
            <button type="button" onClick={actions.clearInspection} title="Clear Focus"><Icon name="close" size={14} /></button>
          </div>
          <small>{cameraState.inspectedPart.description}</small>
        </div>
      )}

      {/* Optional Mobile Settings Drawer */}
      {settingsOpen && (
        <div className="mh-settings-pop" role="dialog" aria-label="Mobile Settings">
          <div className="mh-drawer-head">
            <strong>Simulator Settings</strong>
            <button type="button" onClick={() => setSettingsOpen(false)}><Icon name="close" size={15} /></button>
          </div>
          <div className="mh-set-grid">
            <button type="button" onClick={actions.toggleMute}><Icon name={muted ? 'mute' : 'volume'} size={15} /> {muted ? 'Audio Off' : 'Audio On'}</button>
            <button type="button" onClick={actions.switchRake}><Icon name="train" size={15} /> {rake === 'VANDE' ? 'Vande' : 'WAP-7'}</button>
            <button type="button" onClick={actions.toggleWipers}><Icon name="wiper" size={15} /> Wipers</button>
            <button type="button" onClick={actions.toggleCabLight}><Icon name="cabLight" size={15} /> Cab Light</button>
            <button type="button" onClick={() => void fullscreen?.toggleFullscreen()}>
              <Icon name={fullscreen?.isFullscreen ? 'minimize' : 'maximize'} size={15} />
              {fullscreen?.isFullscreen ? 'Exit Full' : 'Fullscreen'}
            </button>
            <button type="button" onClick={actions.finish}><Icon name="check" size={15} /> End &amp; Save</button>
          </div>
          {fullscreen?.canInstallApp && (
            <button type="button" className="mh-install-btn" onClick={() => void fullscreen.installApp()}>
              <Icon name="plus" size={15} /> Add RAILVERSE INDIA to Home Screen
            </button>
          )}
          <div className="mh-set-about">
            <img src="/images/railverse-logo-sm.jpg" alt="RAILVERSE INDIA" />
            <span>RAILVERSE INDIA · Developed by AK</span>
          </div>
        </div>
      )}

      {/* Expandable Dedicated Camera Toolbar */}
      {camOpen && (
        <div className="mh-cam-drawer" role="dialog" aria-label="Mobile Camera Controls">
          <div className="mh-cam-modes">
            {CAMERA_MODE_LIST.slice(0, 8).map((cm) => (
              <button
                key={cm.mode}
                type="button"
                className={cameraState?.mode === cm.mode ? 'on' : ''}
                onClick={() => actions.setCameraMode(cm.mode)}
              >
                {cm.short}
              </button>
            ))}
            <button type="button" className={cameraState?.mode === 'WALK' ? 'on' : ''} onClick={actions.toggleWalk}>Walk</button>
          </div>
          {cameraState?.mode === 'COACH' && (
            <div className="mh-coach-row">
              <button type="button" onClick={() => actions.stepCoach(-1)}><Icon name="chevDblLeft" size={14} /></button>
              <span>{cameraState.coachTitle} ({cameraState.coachIdx + 1}/{cameraState.coachCount})</span>
              <button type="button" onClick={() => actions.stepCoach(1)}><Icon name="chevDblRight" size={14} /></button>
            </div>
          )}
          <div className="mh-cam-tools">
            <button type="button" onClick={actions.zoomIn} aria-label="Zoom In"><Icon name="zoomIn" size={15} /><span>+</span></button>
            <button type="button" onClick={actions.zoomOut} aria-label="Zoom Out"><Icon name="zoomOut" size={15} /><span>−</span></button>
            <button type="button" className={cameraState?.panTool ? 'on' : ''} onClick={actions.togglePanTool}><Icon name="move" size={15} /><span>Pan</span></button>
            <button type="button" className={cameraState?.inspectMode ? 'on' : ''} onClick={actions.toggleInspectMode}><Icon name="search" size={15} /><span>Inspect</span></button>
            <button type="button" onClick={actions.resetView}><Icon name="reset" size={15} /><span>Reset</span></button>
            <button type="button" onClick={() => setCamOpen(false)}><Icon name="chevDown" size={15} /></button>
          </div>
        </div>
      )}

      {/* Walk D-Pad overlay only when walking platform/train */}
      {cameraState?.mode === 'WALK' && (
        <div className="mh-walk-pad">
          {walkHint && <button type="button" className="go" onClick={actions.interactWorld}>{walkHint}</button>}
          <div className="dpad">
            <button type="button" onPointerDown={() => actions.walkStep(1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>▲</button>
            <div>
              <button type="button" onPointerDown={() => actions.walkStep(0, -1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>◀</button>
              <button type="button" onPointerDown={() => actions.walkStep(-1, 0)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>▼</button>
              <button type="button" onPointerDown={() => actions.walkStep(0, 1)} onPointerUp={() => actions.walkStep(0, 0)} onPointerLeave={() => actions.walkStep(0, 0)}>▶</button>
            </div>
          </div>
        </div>
      )}

      {hud.accident && (
        <div className="mh-accident" role="alertdialog" aria-label="Collision Report">
          <div className="mh-acc-card">
            <Icon name="alert" size={24} />
            <strong>COLLISION · {hud.collisionSeverity}</strong>
            <small>{hud.accidentInfo}</small>
            <div className="mh-acc-acts">
              <button type="button" onClick={actions.clearAccident}>Clear Track &amp; Resume</button>
              <button type="button" className="sec" onClick={actions.finish}>End &amp; Save</button>
            </div>
          </div>
        </div>
      )}

      {/* 5. BOTTOM TRANSPARENT DRIVING CONTROLS DOCK */}
      <div className="mh-bottom-wrap">
        <section className="mh-dock" aria-label="Mobile Driving Controls">
          {/* Hold Throttle */}
          <div className="mh-hold-ctrl thr">
            <button type="button" className="mh-step-btn" disabled={hud.emergencyBrake} aria-label="Increase Throttle" {...holdThrUp}>
              <Icon name="chevUp" size={14} />
            </button>
            <div className="mh-hold-body">
              <div className="mh-hold-fill"><i style={{ height: `${thrPct}%` }} /></div>
              <Icon name="throttle" size={17} />
              <strong>{thrPct}%</strong>
            </div>
            <button type="button" className="mh-step-btn" aria-label="Decrease Throttle" {...holdThrDown}>
              <Icon name="chevDown" size={14} />
            </button>
          </div>

          {/* Hold Brake */}
          <div className="mh-hold-ctrl brk">
            <button type="button" className="mh-step-btn" aria-label="Apply Brake" {...holdBrkApply}>
              <Icon name="chevUp" size={14} />
            </button>
            <div className="mh-hold-body">
              <div className="mh-hold-fill brk"><i style={{ height: `${brkPct}%` }} /></div>
              <Icon name="brake" size={17} />
              <strong>{brkPct}%</strong>
            </div>
            <button type="button" className="mh-step-btn" aria-label="Release Brake" {...holdBrkRelease}>
              <Icon name="chevDown" size={14} />
            </button>
          </div>

          {/* 3-State Reverser */}
          <div className="mh-rev" role="group" aria-label="Reverser">
            <button type="button" className={hud.reverser === -1 ? 'on' : ''} disabled={isMoving && hud.reverser !== -1} onClick={() => actions.setReverser(-1)} title="Reverse">
              <Icon name="chevDblLeft" size={16} />
            </button>
            <button type="button" className={hud.reverser === 0 ? 'on' : ''} disabled={isMoving && hud.reverser !== 0} onClick={() => actions.setReverser(0)} title="Neutral">
              <Icon name="neutral" size={16} />
            </button>
            <button type="button" className={hud.reverser === 1 ? 'on' : ''} disabled={isMoving && hud.reverser !== 1} onClick={() => actions.setReverser(1)} title="Forward">
              <Icon name="chevDblRight" size={16} />
            </button>
          </div>

          {/* Compact Icon Action Buttons */}
          <div className="mh-acts">
            <button type="button" className={hud.doorsOpen ? 'on orange' : ''} disabled={isMoving} onClick={actions.toggleDoors} aria-label="Open or Close Doors" title="Doors">
              <Icon name={hud.doorsOpen ? 'doorOpen' : 'doors'} size={18} />
            </button>
            <button type="button" className={hud.hornActive ? 'on' : ''} onPointerDown={actions.hornDown} onPointerUp={actions.hornUp} onPointerLeave={actions.hornUp} onPointerCancel={actions.hornUp} aria-label="Horn" title="Horn">
              <Icon name="horn" size={18} />
            </button>
            <button type="button" className={hud.headlights ? 'on' : ''} onClick={actions.toggleLights} aria-label="Headlights" title="Lights">
              <Icon name="light" size={18} />
            </button>
            <button type="button" className={`eb ${hud.emergencyBrake ? 'on' : ''}`} onClick={actions.toggleEBrake} aria-label="Emergency Brake" title="E-Brake">
              <Icon name="ebrake" size={18} />
            </button>
            <button
              type="button"
              className={camOpen ? 'on' : ''}
              onClick={() => {
                setInfoMenuOpen(false);
                setSettingsOpen(false);
                setCamOpen((v) => !v);
              }}
              aria-label="Camera Controls"
              title="Camera"
            >
              <Icon name="camera" size={18} />
            </button>
          </div>
        </section>

        {/* Bottom Utility Footer Strip */}
        <footer className="mh-foot">
          <button
            type="button"
            className={`mh-foot-btn ${camOpen ? 'on' : ''}`}
            onClick={() => {
              setInfoMenuOpen(false);
              setSettingsOpen(false);
              setCamOpen((v) => !v);
            }}
          >
            <Icon name="camera" size={14} />
            <span>{CAMERA_MODE_LIST.find((c) => c.mode === cameraState?.mode)?.short ?? 'Cam'}</span>
            <Icon name={camOpen ? 'chevDown' : 'chevUp'} size={12} />
          </button>
          <button type="button" className={`mh-foot-btn ${fullscreen?.isFullscreen ? 'on' : ''}`} onClick={() => void fullscreen?.toggleFullscreen()}>
            <Icon name={fullscreen?.isFullscreen ? 'minimize' : 'maximize'} size={14} />
            <span>{fullscreen?.isFullscreen ? 'Exit Full' : 'Fullscreen'}</span>
          </button>
          <button
            type="button"
            className={`mh-foot-btn ${infoMenuOpen || (drawer !== 'NONE' && drawer !== 'SIGNAL') ? 'on' : ''}`}
            onClick={toggleInfoMenu}
            aria-expanded={infoMenuOpen}
            aria-label="Train, Location, Route and Passenger info"
          >
            <Icon name="info" size={14} />
            <span>Info</span>
            <Icon name={infoMenuOpen ? 'chevDown' : 'chevUp'} size={12} />
          </button>
          <button
            type="button"
            className={`mh-foot-btn mh-foot-icon ${zoomOpen ? 'on' : ''}`}
            onClick={() => {
              setSettingsOpen(false);
              setCamOpen(false);
              setZoomOpen((v) => !v);
            }}
            aria-expanded={zoomOpen}
            aria-label="Toggle Zoom Controls"
            title="Zoom Controls"
          >
            <Icon name="zoomIn" size={14} />
          </button>
          <span className="mh-credit">Developed by AK</span>
        </footer>
      </div>
    </div>
  );
}
