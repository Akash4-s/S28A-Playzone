import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Icon } from './ui/icons';
import { getAircraft, getWeather, AIRLINES, runwayHeading } from '@s28a/flight-contracts';
import { FT, KT, haversineKm } from './geo';
import { FLAP_DETENTS, derive, newState, step, stallSpeed, type Controls, type FlightState } from './physics';
import type { FlightMetrics } from '@s28a/flight-contracts';
import type { Airport, FlightPlan, Runway } from '@s28a/flight-contracts';
import { loadAircraftGLB } from './aircraftLoader';
import { buildAircraftModel, buildAirportWorld, type AirportWorld } from './world';

export interface SimSettings { quality: 'LOW' | 'MEDIUM' | 'HIGH'; volume: number }
interface Props { plan: FlightPlan; from: Airport; to: Airport; settings: SimSettings; onFinish: (m: FlightMetrics) => void; onExit: () => void; onCheckpoint?: (snap: unknown) => void }

const wrapPi = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function pickRunway(ap: Airport, ident: string): { rwy: Runway; end: 'le' | 'he' } {
  for (const r of ap.runways) { if (r.le === ident) return { rwy: r, end: 'le' }; if (r.he === ident) return { rwy: r, end: 'he' }; }
  return { rwy: ap.runways[0], end: 'le' };
}
const fmt = (n: number) => Math.round(n).toLocaleString('en-IN');

interface Hud { phase: string; kt: number; altFt: number; vsFpm: number; hdg: number; pitch: number; bank: number; thr: number; flaps: number; gear: number; fuelKg: number; stallWarn: boolean; overspeed: boolean; ap: boolean; apAlt: number; apHdg: number; apSpd: number; msgs: string[]; canSkip: boolean; paused: boolean; warp: string | null; crashed: boolean; gs: number; brake: boolean }

export function FlightSim({ plan, from, to, settings, onFinish, onExit, onCheckpoint }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hud, setHud] = useState<Hud | null>(null);
  const apiRef = useRef<{ skip: () => void; setPause: (p: boolean) => void; key: (k: string, down: boolean) => void; touch: (c: Partial<Controls> & { stickX?: number; stickY?: number; ap?: boolean }) => void; toggleAp: () => void; cam: () => void } | null>(null);
  const finishRef = useRef(onFinish); finishRef.current = onFinish;
  const ckRef = useRef(onCheckpoint); ckRef.current = onCheckpoint;
  const exitRef = useRef(onExit); exitRef.current = onExit;

  useEffect(() => {
    const ac = getAircraft(plan.aircraftId); const d = derive(ac); const airline = AIRLINES.find((a) => a.id === plan.airlineId) ?? null; const weather = getWeather(plan.weather);
    const container = mountRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: settings.quality !== 'LOW', powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, settings.quality === 'HIGH' ? 2 : settings.quality === 'MEDIUM' ? 1.5 : 1));
    renderer.setSize(container.clientWidth, container.clientHeight); renderer.shadowMap.enabled = false; container.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); const camera = new THREE.PerspectiveCamera(60, container.clientWidth / container.clientHeight, 0.5, 80000);
    const { rwy: oRwy, end: oEnd } = pickRunway(from, plan.fromRunway);
    const { rwy: dRwy, end: dEnd } = pickRunway(to, plan.toRunway);
    let world: AirportWorld = buildAirportWorld(from, oRwy, oEnd, weather, plan.time);
    const applyWorld = (w: AirportWorld) => { scene.add(w.group); const sc = w.group.userData.scene as { skyCol: THREE.Color; fogFar: number }; scene.background = sc.skyCol; scene.fog = new THREE.Fog(sc.skyCol, 300, sc.fogFar); };
    applyWorld(world);
    // clouds
    const clouds = new THREE.Group(); scene.add(clouds);
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
    for (let i = 0; i < Math.round(weather.cloud * (settings.quality === 'LOW' ? 18 : 55)); i++) { const m = new THREE.Mesh(new THREE.SphereGeometry(300 + Math.random() * 500, 8, 6), cloudMat); m.scale.y = 0.28; m.position.set((Math.random() - 0.5) * 24000, 900 + Math.random() * 2600, (Math.random() - 0.5) * 24000); clouds.add(m); }
    const model = buildAircraftModel(ac, airline); scene.add(model.group);
    let wheelBase = (model.group.userData.groundY as number) ?? 2; let glbLoaded = false; let disposed = false;
    // Licensed GLB replaces the procedural airframe when available (nav lights stay); procedural model is the fallback.
    loadAircraftGLB(ac.id, ac.lengthM).then((r) => {
      if (!r || disposed) return;
      model.group.children.forEach((c) => { const m = c as THREE.Mesh; if (!(c as THREE.PointLight).isLight && !(m.isMesh && m.material instanceof THREE.MeshBasicMaterial)) c.visible = false; });
      model.group.add(r.root); wheelBase = r.wheelBaseM; glbLoaded = true; model.props.length = 0;
    });
    // ---- state
    const payloadFrac = plan.payloadPct / 100; const massOf = (s: FlightState) => ac.mtowKg * 0.56 + ac.mtowKg * 0.2 * payloadFrac + s.fuelKg;
    let s = newState(ac, plan.fuelKg, world.thresholdZ - 18); s.psi = 0; s.brake = 1;
    const startFuel = plan.fuelKg;
    const ctrl: Controls = { elevator: 0, aileron: 0, rudder: 0, throttleCmd: 0, flapCmd: 1, gearCmd: 1, brake: 1, spoiler: 0 };
    const keys = new Set<string>(); let touchStick = { x: 0, y: 0 }; let touchOverride: Partial<Controls> = {};
    const ap = { on: false, alt: 3000 * FT, hdg: 0, spd: ac.vRkt * KT * 1.5 };
    let phase = 'PREFLIGHT'; let paused = false; let camMode: 'CHASE' | 'COCKPIT' | 'FAR' = 'CHASE'; let finished = false; let warp: { t: number; label: string } | null = null;
    const msgs: string[] = []; const say = (m: string) => { msgs.unshift(m); if (msgs.length > 5) msgs.pop(); };
    const cs = `${plan.flightNumber}`;
    const met: FlightMetrics = { vRkt: ac.vRkt, vRefKt: 0, rotateKt: ac.vRkt, takeoffRollM: 0, runwayM: world.runwayLen, tailStrike: false, flapsOnTakeoff: false, outcome: 'ABORTED', sinkRateFpm: 0, touchdownOffsetM: 0, touchdownSpeedKt: 0, touchdownDistM: 0, gearDown: true, stoppedOnRunway: false,
      fuelUsedKg: 0, fuelPlannedKg: 0, atcViolationSec: 0, overspeedSec: 0, stallSec: 0, distanceKm: plan.distanceKm, durationMin: 0 };
    met.vRefKt = (stallSpeed(d, 1) * 1.3) / KT;
    const sameAirport = from.iata === to.iata;
    let atDestination = false; let cruiseUsedKg = 0; let flightSec = 0; let airSec = 0; let warpedMin = 0; let tdLogged = false; let toLogged = false;
    // wind
    const windMs = weather.windKts * KT; const rel = weather.windFromDeg === 'RUNWAY' ? 0 : ((weather.windFromDeg as number) * Math.PI) / 180;
    const windVec = (t: number) => { const gust = weather.gustKts * KT * (0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.91)); const w = windMs + gust; return { x: w * Math.sin(rel + Math.PI), z: -w * Math.cos(rel + Math.PI) }; };
    const hw = Math.round(weather.windKts * Math.cos(rel)); const xw = Math.round(weather.windKts * Math.sin(rel));
    const rn = (a: Airport, r: Runway, e: 'le' | 'he') => `${a.iata} runway ${r[e]}`;
    say(`ATIS (simulated): ${from.name}, wind ${weather.windKts} kt (${hw >= 0 ? 'headwind' : 'tailwind'} ${Math.abs(hw)}, crosswind ${Math.abs(xw)}), visibility ${weather.visibilityKm} km.`);
    say(`${cs}, line up ${rn(from, oRwy, oEnd)}. Set flaps for takeoff, release brakes (B) and advance throttle (W).`);
    // objects
    const clock = new THREE.Clock(); let accT = 0; let hudT = 0; let ckT = 0; let raf = 0;
    const camPos = new THREE.Vector3(); const camLook = new THREE.Vector3(); let camInit = false;

    const placeFinal = () => {
      world.dispose(); scene.remove(world.group);
      world = buildAirportWorld(to, dRwy, dEnd, weather, plan.time); applyWorld(world); met.runwayM = world.runwayLen; atDestination = true;
      const vApp = (stallSpeed(d, 0.5) * 1.3);
      s.x = (Math.random() - 0.5) * 80; s.z = world.thresholdZ + 9000; s.y = 9000 * Math.tan(3 * Math.PI / 180); s.psi = 0; s.phi = 0; s.gamma = -3 * Math.PI / 180; s.V = vApp; s.theta = s.gamma + 0.08; s.throttle = 0.35; s.gear = 0; s.gearCmd = 0; ctrl.gearCmd = 0; s.flapFrac = 0.25; ctrl.flapCmd = 1; ctrl.throttleCmd = 0.35; s.onGround = false; s.touchdown = null; ap.on = false;
      say(`Approach: ${cs}, ${to.name}. Descend and maintain 1,500 ft, cleared for the approach ${rn(to, dRwy, dEnd)}. Extend gear (G) and flaps (F).`);
      phase = 'APPROACH';
    };
    const doSkip = () => {
      if (warp || atDestination || finished) return;
      if (sameAirport) { warp = { t: 3, label: 'Returning to the circuit…' }; setTimeout(() => { placeFinal(); warp = null; }, 1500); return; }
      const cruiseH = plan.distanceKm / (ac.cruiseKts * 1.852 * 0.92) + 0.18; warpedMin = cruiseH * 60;
      cruiseUsedKg = ac.burnKgPerHr * cruiseH * 0.8; met.fuelPlannedKg = Math.max(1, ac.burnKgPerHr * cruiseH * 1.05);
      if (s.fuelKg - cruiseUsedKg < ac.burnKgPerHr * 0.25) { say('Fuel exhausted before the destination.'); s.fuelKg = 0; met.outcome = 'ABORTED'; finished = true; finishRef.current({ ...met, fuelUsedKg: startFuel, durationMin: flightSec / 60 + warpedMin }); return; }
      warp = { t: 4, label: `Cruise: ${Math.floor(cruiseH)} h ${Math.round((cruiseH % 1) * 60)} min · ${fmt(plan.distanceKm)} km at FL${Math.round(Math.max(plan.cruiseAltFt, s.y / FT) / 100)}` };
      s.fuelKg -= cruiseUsedKg; say(`Center: ${cs}, contact ${to.city || to.iata} approach.`);
      setTimeout(() => { placeFinal(); warp = null; }, 3000);
    };

    const onKey = (e: KeyboardEvent, down: boolean) => {
      const t = e.target as HTMLElement | null; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (down && !e.repeat) {
        if (k === 'g') ctrl.gearCmd = ctrl.gearCmd ? 0 : 1;
        else if (k === 'f') ctrl.flapCmd = Math.min(4, Math.round(ctrl.flapCmd) + 1);
        else if (k === 'v') ctrl.flapCmd = Math.max(0, Math.round(ctrl.flapCmd) - 1);
        else if (k === 'c') camMode = camMode === 'CHASE' ? 'COCKPIT' : camMode === 'COCKPIT' ? 'FAR' : 'CHASE';
        else if (k === 'p') toggleAp();
        else if (k === 't') doSkip();
        else if (k === 'escape') { paused = !paused; }
      }
      if (down) keys.add(k); else keys.delete(k);
    };
    const kd = (e: KeyboardEvent) => onKey(e, true); const ku = (e: KeyboardEvent) => onKey(e, false);
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    const toggleAp = () => { if (s.onGround) { say('Autopilot unavailable on the ground.'); return; } ap.on = !ap.on; if (ap.on) { ap.alt = Math.max(300 * FT, Math.round((s.y / FT) / 100) * 100 * FT); ap.hdg = ((s.psi * 180) / Math.PI + 360) % 360; ap.spd = Math.max(s.V, stallSpeed(d, s.flapFrac) * 1.35); say(`Autopilot ON — ALT ${fmt(ap.alt / FT)} ft, HDG ${Math.round(ap.hdg)}°, SPD ${Math.round(ap.spd / KT)} kt.`); } else say('Autopilot OFF.'); };
    apiRef.current = {
      skip: doSkip, setPause: (p) => { paused = p; }, key: (k, dn) => { if (dn) { keys.add(k); onKey({ key: k, repeat: false, target: null, preventDefault() {} } as unknown as KeyboardEvent, true); keys.add(k); } else keys.delete(k); },
      touch: (c) => { touchOverride = { ...touchOverride, ...c }; if (c.stickX !== undefined) touchStick.x = c.stickX; if (c.stickY !== undefined) touchStick.y = c.stickY; }, toggleAp, cam: () => { camMode = camMode === 'CHASE' ? 'COCKPIT' : camMode === 'COCKPIT' ? 'FAR' : 'CHASE'; },
    };
    const onResize = () => { renderer.setSize(container.clientWidth, container.clientHeight); camera.aspect = container.clientWidth / container.clientHeight; camera.updateProjectionMatrix(); };
    window.addEventListener('resize', onResize);

    const finish = (outcome: 'LANDED' | 'CRASHED') => {
      if (finished) return; finished = true; met.outcome = outcome; met.durationMin = flightSec / 60 + warpedMin;
      met.fuelUsedKg = Math.max(0, startFuel - s.fuelKg); if (!met.fuelPlannedKg) met.fuelPlannedKg = Math.max(1, met.fuelUsedKg * 1.1);
      met.gearDown = s.gear > 0.8; finishRef.current({ ...met });
    };

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const dtReal = Math.min(0.1, clock.getDelta());
      if (!paused && !warp && !finished) {
        // ---- inputs
        const k = (n: string) => keys.has(n);
        const adv = settings && false;
        void adv;
        const pitchIn = ((k('arrowdown') || k('s') && false ? 1 : 0) - (k('arrowup') ? 1 : 0)) + touchStick.y * -1;
        const rollIn = (k('arrowright') ? 1 : 0) - (k('arrowleft') ? 1 : 0) + touchStick.x;
        const rudIn = (k('d') || k('e') ? 1 : 0) - (k('a') || k('q') ? 1 : 0);
        if (k('w')) ctrl.throttleCmd = Math.min(1, ctrl.throttleCmd + 0.45 * dtReal); if (k('s')) ctrl.throttleCmd = Math.max(0, ctrl.throttleCmd - 0.45 * dtReal);
        if (touchOverride.throttleCmd !== undefined) ctrl.throttleCmd = touchOverride.throttleCmd;
        ctrl.brake = k('b') || k(' ') || touchOverride.brake ? 1 : (phase === 'PREFLIGHT' && s.V < 0.5 && !toLogged ? 1 : 0);
        if (k('b') || k(' ')) toLogged = true; if (phase === 'PREFLIGHT' && toLogged && !(k('b') || k(' '))) ctrl.brake = 0;
        if (touchOverride.gearCmd !== undefined) { ctrl.gearCmd = touchOverride.gearCmd as 0 | 1; touchOverride.gearCmd = undefined; }
        if (touchOverride.flapCmd !== undefined) { ctrl.flapCmd = clamp(Math.round(ctrl.flapCmd) + (touchOverride.flapCmd as number), 0, 4); touchOverride.flapCmd = undefined; }
        ctrl.spoiler = k('x') ? 1 : 0;
        const beginner = plan.mode === 'BEGINNER';
        let elev = clamp(pitchIn, -1, 1) * (beginner ? 0.8 : 1); let ail = clamp(rollIn, -1, 1) * (beginner ? 0.7 : 1);
        if (beginner && s.onGround && !s.liftedOff && s.V >= ac.vRkt * KT * 1.02 && ctrl.throttleCmd > 0.6 && elev < 0.4) elev = 0.5; // assisted rotation
        if (beginner && !s.onGround && s.y < 14 && s.gamma < -0.01 && atDestination) elev = Math.max(elev, clamp((-0.025 - s.gamma) * 24, 0, 0.7)); // assisted flare
        if (beginner && !s.onGround && s.y < 14 && atDestination && !ap.on) ctrl.throttleCmd = s.y < 3 ? 0 : clamp(0.2 + (stallSpeed(d, s.flapFrac) * 1.22 - s.V) * 0.12, 0, 0.45); // assisted power management in the flare
        if (ap.on && !s.onGround) {
          elev = clamp((ap.alt - s.y) * 0.004 - s.gamma * 6, -0.5, 0.5);
          const hErr = wrapPi((ap.hdg * Math.PI) / 180 - s.psi); const phiCmd = clamp(hErr * 1.2, -0.43, 0.43); ail = clamp((phiCmd - s.phi) * 2.5, -1, 1);
          ctrl.throttleCmd = clamp(0.55 + (ap.spd - s.V) * 0.08, 0.1, 1);
        }
        ctrl.elevator = elev; ctrl.aileron = ail; ctrl.rudder = rudIn;
        // ---- physics
        accT += dtReal; let n = 0;
        while (accT >= 1 / 60 && n < 8) {
          const w = windVec(s.simTime);
          step(s, ac, ctrl, w, weather.turbulence * (s.y > 30 ? 1 : 0), 1 / 60, massOf(s), beginner);
          accT -= 1 / 60; n++; flightSec += 1 / 60;
          if (s.liftedOff) airSec += 1 / 60;
          // ---- bookkeeping
          if (s.liftedOff && !toLogged) { /* noop */ }
          if (s.liftedOff && !met.takeoffRollM) { met.takeoffRollM = s.groundRollM; met.rotateKt = s.rotateKt ?? ac.vRkt; met.tailStrike = s.tailStrike; met.flapsOnTakeoff = s.flapFrac >= 0.2; say(`Tower: ${cs}, airborne. Contact departure. Climb to ${fmt(Math.min(plan.cruiseAltFt, 5000))} ft, raise the gear (G).`); }
          if (s.stalled) met.stallSec += 1 / 60;
          if (s.V > ac.maxKts * KT * 0.98) met.overspeedSec += 1 / 60;
          if (s.y / FT < 10000 && s.V / KT > (ac.kind === 'jet' ? 255 : 400) && s.liftedOff) met.atcViolationSec += 1 / 60;
          if (s.crashed && !finished) { finish('CRASHED'); say('Aircraft destroyed.'); break; }
          if (s.touchdown && !tdLogged) {
            tdLogged = true; const td = s.touchdown; met.sinkRateFpm = td.sinkFpm; met.touchdownSpeedKt = td.speedKt; met.touchdownOffsetM = s.x; met.touchdownDistM = world.thresholdZ - s.z; met.gearDown = td.gearDown;
            if (!td.gearDown) { /* crash handled by physics */ }
            else say(`Touchdown: ${Math.round(td.sinkFpm)} ft/min, ${Math.round(td.speedKt)} kt, ${Math.abs(Math.round(s.x))} m ${s.x >= 0 ? 'right' : 'left'} of centreline.`);
            if (!atDestination && !sameAirport) { /* landed at origin — abort path */ }
          }
          if (!s.onGround && !s.crashed && !finished) { const th = world.terrainAt(s.x, s.z); if (th !== null && s.y < th - 2) { s.crashed = true; say('Terrain! Controlled flight into terrain.'); } }
          if (s.onGround && tdLogged && !finished) {
            if (Math.abs(s.x) > world.runwayWidth / 2 + 25 && s.V > 8) { s.crashed = true; say('Runway excursion.'); }
            if (s.z < world.endZ - 120 && s.V > 6) { s.crashed = true; say('Overran the runway.'); }
            if (s.V < 1.2) { met.stoppedOnRunway = Math.abs(s.x) < world.runwayWidth / 2 + 10 && s.z > world.endZ - 40; finish('LANDED'); say(`Tower: ${cs}, welcome to ${to.name}. Vacate the runway.`); }
          }
        }
        if (n >= 8) accT = 0;
        if (s.onGround && !s.liftedOff && s.V > 1 && phase === 'PREFLIGHT') { phase = 'TAKEOFF'; say(`Tower: ${cs}, wind ${weather.windKts} kt, cleared for takeoff.`); }
        if (s.liftedOff && !atDestination) phase = s.y > plan.cruiseAltFt * FT * 0.8 ? 'CRUISE' : s.y < 150 * FT ? 'INITIAL CLIMB' : 'CLIMB';
        if (atDestination) phase = s.onGround ? 'ROLLOUT' : s.y < 30 * FT ? 'FLARE' : 'APPROACH';
        if (s.stallWarn && Math.random() < 0.02) say('STALL WARNING — lower the nose, add power.');
        world.update(dtReal); if (model.props.length) model.props.forEach((p) => { p.rotation.z += dtReal * (8 + s.throttle * 40); });
        ckT += dtReal; if (ckT > 8 && !finished) { ckT = 0; ckRef.current?.({ x: s.x, y: s.y, z: s.z, psi: s.psi, V: s.V, fuelKg: s.fuelKg, phase, atDestination }); }
      }
      // ---- render objects
      model.group.position.set(s.x, s.y + wheelBase, s.z); model.group.rotation.set(s.theta, -s.psi, -s.phi, 'YXZ');
      model.gearGroup.visible = !glbLoaded && s.gear > 0.05; model.gearGroup.scale.y = Math.max(0.05, s.gear);
      const fwd = new THREE.Vector3(Math.sin(s.psi), 0, -Math.cos(s.psi));
      let desired: THREE.Vector3; const look = new THREE.Vector3(s.x, s.y + wheelBase + 1, s.z);
      model.group.visible = camMode !== 'COCKPIT';
      if (camMode === 'COCKPIT') { desired = new THREE.Vector3(s.x, s.y + wheelBase + 2.2, s.z).addScaledVector(fwd, -ac.lengthM * 0.36); camera.position.copy(desired); const q = new THREE.Euler(s.theta, -s.psi, -s.phi, 'YXZ'); camera.quaternion.setFromEuler(q); camera.fov = 70; }
      else { const back = camMode === 'CHASE' ? ac.lengthM * 1.15 + 14 : ac.lengthM * 3.2 + 60; const up = camMode === 'CHASE' ? ac.lengthM * 0.28 + 5 : ac.lengthM * 0.9 + 25; desired = new THREE.Vector3(s.x, s.y + wheelBase + up, s.z).addScaledVector(fwd, -back);
        if (!camInit) { camPos.copy(desired); camInit = true; } camPos.lerp(desired, 1 - Math.exp(-5 * dtReal)); camPos.y = Math.max(camPos.y, 2); camera.position.copy(camPos); camLook.lerp(look, 1 - Math.exp(-8 * dtReal)); camera.lookAt(camLook); camera.fov = 60; }
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      hudT += dtReal;
      if (hudT > 0.1) {
        hudT = 0; const vs = s.V * Math.sin(s.gamma) / FT * 60;
        setHud({ phase: finished ? (met.outcome === 'LANDED' ? 'LANDED' : 'CRASHED') : phase, kt: s.V / KT, altFt: s.y / FT + (atDestination ? to.elevationM ?? 0 : from.elevationM ?? 0) / FT, vsFpm: vs, hdg: (((s.psi * 180) / Math.PI + (atDestination ? runwayHeading(dRwy, dEnd) : runwayHeading(oRwy, oEnd))) % 360 + 360) % 360, pitch: (s.theta * 180) / Math.PI, bank: (s.phi * 180) / Math.PI,
          thr: s.throttle, flaps: s.flapIdx, gear: s.gear, fuelKg: s.fuelKg, stallWarn: s.stallWarn, overspeed: s.V > ac.maxKts * KT * 0.95, ap: ap.on, apAlt: ap.alt / FT, apHdg: ap.hdg, apSpd: ap.spd / KT, msgs: [...msgs], canSkip: !finished && !atDestination && s.liftedOff && s.y > 600 * FT && s.gear < 0.2 && !warp, paused, warp: warp ? warp.label : null, crashed: s.crashed, gs: s.V / KT, brake: s.brake > 0.5 });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('resize', onResize);
      disposed = true; world.dispose(); renderer.dispose(); container.removeChild(renderer.domElement); apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = useCallback((k: string, d: boolean) => apiRef.current?.key(k, d), []);
  const ac = getAircraft(plan.aircraftId); const d = derive(ac);
  const h = hud;
  const spdBug = h ? Math.round(stallSpeed(d, [0, 0.25, 0.5, 0.75, 1][h.flaps] ?? 0) / KT) : 0;

  return (
    <div className="fl-sim">
      <div className="fl-canvas" ref={mountRef} />
      {h && (
        <>
          <div className="fl-top"><div className="fl-phase"><Icon name="gauge" size={16} /> {h.phase}</div><div className="fl-call">{plan.flightNumber} · {ac.model}</div><div className="fl-top-btns"><button type="button" onClick={() => apiRef.current?.cam()} title="Camera (C)"><Icon name="camera" size={18} /></button><button type="button" onClick={() => apiRef.current?.setPause(true)} title="Pause (Esc)"><Icon name="pause" size={18} /></button></div></div>
          <div className="fl-atc" aria-live="polite">{h.msgs.map((m, i) => <div key={m + i} className={i === 0 ? 'new' : ''}>{m}</div>)}</div>
          {(h.stallWarn || h.overspeed || (h.gear < 0.9 && h.altFt > 0 && h.vsFpm < -300 && h.phase === 'APPROACH')) && <div className="fl-alert">{h.stallWarn ? 'STALL' : h.overspeed ? 'OVERSPEED' : 'GEAR!'}</div>}
          <div className="fl-panel">
            <svg viewBox="-60 -60 120 120" className="fl-adi" aria-label="Attitude indicator">
              <defs><clipPath id="adiclip"><circle r="56" /></clipPath></defs>
              <g clipPath="url(#adiclip)"><g transform={`rotate(${-h.bank}) translate(0 ${h.pitch * 2.2})`}><rect x="-120" y="-240" width="240" height="240" fill="#2f7fd0" /><rect x="-120" y="0" width="240" height="240" fill="#8a5a2b" /><line x1="-120" x2="120" y1="0" y2="0" stroke="#fff" strokeWidth="1.2" />
                {[-20, -10, 10, 20].map((p) => <g key={p}><line x1="-14" x2="14" y1={-p * 2.2} y2={-p * 2.2} stroke="#fff" strokeWidth=".8" /><text x="18" y={-p * 2.2 + 3} fontSize="7" fill="#fff">{Math.abs(p)}</text></g>)}</g></g>
              <circle r="56" fill="none" stroke="#1f2937" strokeWidth="4" /><path d="M-22 0 H-8 L0 8 L8 0 H22" fill="none" stroke="#ffd84a" strokeWidth="2.2" /><path d="M0 -56 L-4 -49 H4 Z" fill="#ffd84a" transform={`rotate(${-h.bank})`} />
            </svg>
            <div className="fl-tapes">
              <div className="fl-tape"><small>IAS kt</small><strong className={h.stallWarn ? 'bad' : ''}>{Math.round(h.kt)}</strong><span>Vs {spdBug}</span></div>
              <div className="fl-tape"><small>ALT ft</small><strong>{fmt(h.altFt)}</strong><span>VS {fmt(h.vsFpm)}</span></div>
              <div className="fl-tape"><small>HDG</small><strong>{String(Math.round(h.hdg)).padStart(3, '0')}°</strong><span>{Math.round(h.pitch)}° pitch</span></div>
            </div>
            <div className="fl-sys">
              <div><small>Throttle</small><div className="fl-bar"><i style={{ width: `${h.thr * 100}%` }} /></div></div>
              <div className="fl-chips"><span className={h.gear > 0.9 ? 'ok' : h.gear < 0.1 ? '' : 'warn'}>GEAR {h.gear > 0.9 ? 'DOWN' : h.gear < 0.1 ? 'UP' : '···'}</span><span>FLAPS {['UP', '1', '2', '3', 'FULL'][h.flaps]}</span><span className={h.brake ? 'warn' : ''}>BRAKE</span><span className={h.fuelKg < ac.burnKgPerHr * 0.5 ? 'bad' : ''}>FUEL {fmt(h.fuelKg)} kg</span></div>
              <div className="fl-ap"><button type="button" className={h.ap ? 'on' : ''} onClick={() => apiRef.current?.toggleAp()}>AP {h.ap ? `ALT ${fmt(h.apAlt)} · HDG ${Math.round(h.apHdg)}` : 'OFF'}</button><button type="button" disabled={!h.canSkip} onClick={() => apiRef.current?.skip()} title="Fast-forward cruise to the approach (T)"><Icon name="play" size={14} /> {plan.from === plan.to ? 'Return to approach' : 'Skip to approach'}</button></div>
            </div>
          </div>
          <div className="fl-touch">
            <div className="fl-stick" onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); apiRef.current?.touch({ stickX: clamp(((e.clientX - r.left) / r.width - 0.5) * 2.4, -1, 1), stickY: clamp(((e.clientY - r.top) / r.height - 0.5) * 2.4, -1, 1) }); } }} onPointerUp={() => apiRef.current?.touch({ stickX: 0, stickY: 0 })} onPointerCancel={() => apiRef.current?.touch({ stickX: 0, stickY: 0 })}><i /></div>
            <input className="fl-thr" type="range" min={0} max={100} defaultValue={0} aria-label="Throttle" onChange={(e) => apiRef.current?.touch({ throttleCmd: Number(e.target.value) / 100 })} />
            <div className="fl-tbtns"><button type="button" onClick={() => apiRef.current?.touch({ gearCmd: h.gear > 0.5 ? 0 : 1 })}>Gear</button><button type="button" onClick={() => apiRef.current?.touch({ flapCmd: 1 })}>Flaps +</button><button type="button" onClick={() => apiRef.current?.touch({ flapCmd: -1 })}>Flaps −</button><button type="button" onPointerDown={() => apiRef.current?.touch({ brake: 1 })} onPointerUp={() => apiRef.current?.touch({ brake: 0 })}>Brake</button></div>
          </div>
          <div className="fl-keys">↑/↓ pitch · ←/→ roll · A/D rudder · W/S throttle · F/V flaps · G gear · B brake · P autopilot · T skip · C camera</div>
          {h.warp && <div className="fl-warp"><div className="fl-spin" /><strong>{h.warp}</strong><small>Time-compressed cruise (simulated)</small></div>}
          {h.paused && <div className="fl-pause"><div className="pz-panel"><h2>Paused</h2><div className="fl-pause-btns"><button type="button" className="pz-btn" onClick={() => apiRef.current?.setPause(false)}>Resume</button><button type="button" className="pz-btn ghost" onClick={() => exitRef.current()}>Abort flight</button></div></div></div>}
        </>
      )}
      <button type="button" className="fl-hidden-key" onClick={() => key('', false)} tabIndex={-1} aria-hidden="true" />
    </div>
  );
}
export { haversineKm, FLAP_DETENTS };
