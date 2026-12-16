import type { AircraftSpec } from '@s28a/flight-contracts';
import { FT, KT } from './geo';

/** Simplified, aircraft-parameterised flight model (game simulation — NOT certified). Units: SI internally (m, m/s, rad). */
export interface FlightState {
  x: number; y: number; z: number; // y = metres above runway elevation (wheels)
  psi: number; theta: number; phi: number; V: number; gamma: number; // heading rad (0 = -z), pitch, bank, airspeed m/s, flight-path angle
  throttle: number; flapIdx: number; flapFrac: number; gear: number; gearCmd: 0 | 1; brake: number; fuelKg: number;
  onGround: boolean; stalled: boolean; stallWarn: boolean; crashed: boolean; touchdown: Touchdown | null; tailStrike: boolean; groundRollM: number; liftedOff: boolean; rotateKt: number | null; simTime: number;
}
export interface Touchdown { sinkFpm: number; speedKt: number; offsetM: number; distM: number; gearDown: boolean; pitchDeg: number; bankDeg: number }
export interface Controls { elevator: number; aileron: number; rudder: number; throttleCmd: number; flapCmd: number; gearCmd: 0 | 1; brake: number; spoiler: number }
export interface Wind { x: number; z: number } // m/s the air mass moves towards (world)

export const FLAP_DETENTS = [0, 0.25, 0.5, 0.75, 1];
export const G = 9.80665;
const ALPHA_STALL = 16 * (Math.PI / 180);

export interface Derived { vD: number; vS0: number; vMax: number; vC: number; gearH: number; pitchRate: number; rollRate: number; maxBank: number; tailStrikePitch: number }
export function derive(ac: AircraftSpec): Derived {
  const vS0 = (ac.vRkt * KT) / 1.344; // landing-config stall such that Vr = 1.2 * Vs(takeoff flaps 0.4)
  const big = ac.kind === 'jet';
  return {
    vD: ((ac.cruiseKts * KT) * (big ? 0.62 : 1)) * (ac.kind === 'piston' ? 0.52 : ac.kind === 'turboprop' ? 0.72 : 1), vS0, vMax: ac.maxKts * KT, vC: ac.cruiseKts * KT * (big ? 0.62 : 1), // jets: IAS-like cruise (TAS→IAS at altitude)
    gearH: ac.kind === 'piston' ? 1.0 : ac.lengthM > 30 ? 3.1 : 2.2,
    pitchRate: ac.kind === 'piston' ? 0.17 : big ? 0.09 : 0.11, rollRate: ac.kind === 'piston' ? 0.45 : big ? 0.22 : 0.3, maxBank: (35 * Math.PI) / 180,
    tailStrikePitch: (ac.kind === 'piston' ? 14 : big ? 11 : 12) * (Math.PI / 180),
  };
}
export const stallSpeed = (d: Derived, flapFrac: number) => d.vS0 * (1 + 0.2 * (1 - flapFrac));

export function newState(ac: AircraftSpec, fuelKg: number, atOffsetZ = 0): FlightState {
  return { x: 0, y: 0, z: atOffsetZ, psi: 0, theta: 0, phi: 0, V: 0, gamma: 0, throttle: 0, flapIdx: 0, flapFrac: 0, gear: 1, gearCmd: 1, brake: 1, fuelKg,
    onGround: true, stalled: false, stallWarn: false, crashed: false, touchdown: null, tailStrike: false, groundRollM: 0, liftedOff: false, rotateKt: null, simTime: 0 };
}

export function step(s: FlightState, ac: AircraftSpec, c: Controls, wind: Wind, turbulence: number, dt: number, massKg: number, assist = true): void {
  if (s.crashed) { s.V = Math.max(0, s.V - 30 * dt); return; }
  const d = derive(ac);
  s.simTime += dt;
  const altMsl = s.y; // wind/density use runway-relative; fine for gameplay
  const sigma = Math.max(0.15, Math.exp(-altMsl / 9500));
  // actuators
  s.throttle += Math.sign(c.throttleCmd - s.throttle) * Math.min(Math.abs(c.throttleCmd - s.throttle), (ac.kind === 'jet' ? 0.35 : 0.6) * dt);
  const flapTarget = FLAP_DETENTS[Math.max(0, Math.min(4, Math.round(c.flapCmd)))];
  s.flapIdx = Math.round(c.flapCmd);
  s.flapFrac += Math.sign(flapTarget - s.flapFrac) * Math.min(Math.abs(flapTarget - s.flapFrac), 0.12 * dt);
  s.gearCmd = c.gearCmd;
  s.gear += Math.sign(s.gearCmd - s.gear) * Math.min(Math.abs(s.gearCmd - s.gear), 0.2 * dt);
  s.brake = c.brake;
  const Vs = stallSpeed(d, s.flapFrac) * Math.sqrt(Math.max(0.6, massKg / ((ac.mtowKg + ac.mlwKg) / 2)));
  const W = massKg * G;
  const Vc = d.vD; // drag reference speed (≈ best L/D speed)
  const authority = Math.max(0, Math.min(1, (s.V - 0.35 * Vs) / (0.65 * Vs)));
  const dens = Math.pow(sigma, 0.7);

  // thrust, drag
  const thrust = W * ac.twr * s.throttle * Math.max(0.08, 1 - (ac.kind === 'jet' ? 0.5 : 0.75) * (s.V / d.vMax)) * (ac.kind === 'piston' ? Math.pow(sigma, 0.9) : dens);
  const q = (s.V / Vc) ** 2;
  const ldHalf = 1 / (2 * ac.lOverD);
  let nLift = 0;
  const alphaEq = ALPHA_STALL / Math.max(0.05, (s.V / Vs) ** 2);
  if (!s.onGround) {
    // alpha command: equilibrium (1 g) + stick bias
    let alphaCmd = alphaEq + c.elevator * (10 * Math.PI) / 180 + (s.theta - s.gamma - alphaEq) * 0;
    alphaCmd = Math.max(-0.12, Math.min(0.42, alphaCmd));
    const alpha = s.theta - s.gamma;
    s.theta += ((s.gamma + alphaCmd - s.theta) / 0.9) * dt * authority + (1 - authority) * (-0.08) * dt;
    const a2 = s.theta - s.gamma;
    s.stallWarn = a2 > ALPHA_STALL * 0.82;
    s.stalled = a2 > ALPHA_STALL;
    const cl = a2 <= ALPHA_STALL ? a2 / ALPHA_STALL : Math.max(0, 1 - (a2 - ALPHA_STALL) / (6 * Math.PI / 180));
    nLift = (s.V / Vs) ** 2 * cl;
    void alpha;
    nLift = Math.max(-1, Math.min(3.5, nLift));
  } else {
    s.stalled = false; s.stallWarn = false;
  }
  const lowDrag = ac.kind === 'piston' ? 0.55 : 1;
  const flapDrag = (0.045 * s.flapFrac * ((s.V / Vc) ** 2 + 0.6) + 0.035 * s.gear) * lowDrag + 0.03 * c.spoiler;
  const drag = W * (ldHalf * q + (ldHalf * nLift * nLift) / Math.max(0.05, q) + flapDrag * 0.5);

  if (s.onGround) {
    const mu = 0.018 + c.brake * 0.5 * (s.gear > 0.9 ? 1 : 0.2);
    const fr = s.V > 0.1 ? mu * W : Math.min(mu * W, Math.max(0, thrust));
    const acc = (thrust - drag * 0.4 - fr) / massKg;
    // headwind component for lift: airspeed includes wind along heading
    s.V = Math.max(0, s.V + acc * dt);
    const hw = -(wind.x * Math.sin(s.psi) - wind.z * Math.cos(s.psi)); // headwind positive when wind opposes motion
    const vAir = Math.max(0, s.V + hw * 0.9);
    const Vs2 = Vs;
    const rotating = vAir > 0.9 * (ac.vRkt * KT) && c.elevator > 0.15;
    if (rotating && s.rotateKt === null) s.rotateKt = (vAir / KT);
    const thetaTarget = rotating ? Math.min(d.tailStrikePitch + 0.03, c.elevator * d.pitchRate * 14) : 0;
    s.theta += (thetaTarget - s.theta) * Math.min(1, dt * 1.5);
    if (s.theta > d.tailStrikePitch && !s.tailStrike) s.tailStrike = true;
    const nGround = (vAir / Vs2) ** 2 * Math.max(0, s.theta / ALPHA_STALL);
    // steering: rudder/nose-wheel
    s.psi += c.rudder * (0.5 / (1 + s.V / 12)) * Math.min(1, s.V / 4 + 0.05) * dt * (s.V > 0.3 ? 1 : 0);
    s.phi = 0;
    s.groundRollM += s.V * dt;
    s.x += Math.sin(s.psi) * s.V * dt;
    s.z -= Math.cos(s.psi) * s.V * dt;
    if (nGround >= 1.02 && c.elevator > 0.05) { s.onGround = false; s.liftedOff = true; s.gamma = 0.005; s.y = 0.05; s.V = vAir; }
  } else {
    // attitude
    s.phi += ((c.aileron * d.maxBank - s.phi) * Math.min(1, dt * d.rollRate * 6)) * authority + (assist ? 0 : 0);
    if (assist && Math.abs(c.aileron) < 0.05) s.phi *= 1 - Math.min(1, dt * 0.5);
    s.phi = Math.max(-1.0, Math.min(1.0, s.phi));
    const turnRate = (G * Math.tan(s.phi)) / Math.max(25, s.V);
    s.psi += turnRate * dt - c.rudder * 0.02 * dt;
    // speed / flight path
    const dV = (thrust - drag) / massKg - G * Math.sin(s.gamma);
    s.V = Math.max(5, s.V + dV * dt);
    const turb = turbulence * (Math.sin(s.simTime * 1.7) + Math.sin(s.simTime * 2.9 + 1.3)) * 0.5;
    const nEff = nLift * Math.cos(s.phi) + turb * 0.35;
    s.gamma += (G / Math.max(20, s.V)) * (nEff - Math.cos(s.gamma)) * dt;
    s.gamma = Math.max(-1.0, Math.min(1.0, s.gamma));
    const vh = s.V * Math.cos(s.gamma);
    s.x += (Math.sin(s.psi) * vh + wind.x) * dt;
    s.z += (-Math.cos(s.psi) * vh + wind.z) * dt;
    s.y += s.V * Math.sin(s.gamma) * dt;
    // touchdown
    if (s.y <= 0) {
      const sinkFpm = Math.max(0, -s.V * Math.sin(s.gamma)) / FT * 60;
      s.y = 0;
      const gearDown = s.gear > 0.85;
      s.touchdown = { sinkFpm, speedKt: s.V / KT, offsetM: s.x, distM: 0, gearDown, pitchDeg: (s.theta * 180) / Math.PI, bankDeg: (s.phi * 180) / Math.PI };
      if (!gearDown || sinkFpm > 1500 || Math.abs(s.phi) > 0.35) { s.crashed = true; }
      else { s.onGround = true; s.gamma = 0; s.theta = Math.max(0, s.theta * 0.4); s.phi = 0; }
    }
  }
  // fuel
  const burn = (ac.burnKgPerHr / 3600) * (0.18 + 0.82 * s.throttle) * (ac.kind === 'jet' ? 1 : 1);
  s.fuelKg = Math.max(0, s.fuelKg - burn * dt);
  if (s.fuelKg <= 0) s.throttle = 0;
}
