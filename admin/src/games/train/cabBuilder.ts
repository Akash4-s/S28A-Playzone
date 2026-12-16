import * as THREE from 'three';
import { tagInspectPart } from './cameraController';
import type { SignalAspect } from './simulation';
import type { CollisionWarningLevel } from './world/signalTypes';

export interface CabTelemetry {
  dt: number;
  speedKmh: number;
  throttle: number;
  brake: number;
  reverser: number;
  aspect: SignalAspect;
  wipersOn: boolean;
  cabLightOn: boolean;
  simTimeSec: number;
  clockHhMmSs: string;
  emergencyBrake: boolean;
  hornActive: boolean;
  headlightsOn: boolean;
  bpPressureBar: number;
  mrPressureBar: number;
  warningLevel: CollisionWarningLevel;
  nextStopCode: string;
  nextStopEta: string;
  nextStopDep: string;
  progressPct: number;
  rainLevel?: number;
}

export interface CabRig {
  group: THREE.Group;
  update: (state: CabTelemetry) => void;
  dispose: () => void;
}

function makeTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Driver Cabin + Seated Human Loco Pilot + Animated Arms/Hands + Simulation Analog Clock (`DriverCabinController` + `DriverCharacterController` + `SimulationClock`).
 * First-person eye-level seat sits at (0.56, 3.24, -8.56) facing -Z over the control desk.
 */
export function buildCabInterior(): CabRig {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  const cabPanelTex = keep(makeTex(256, 256, (c) => {
    c.fillStyle = '#c4cdd6';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.06)';
      c.fillRect((i * 67) % 255, (i * 113) % 255, 2, 2);
    }
    c.strokeStyle = 'rgba(51,65,85,0.28)';
    c.lineWidth = 2;
    c.strokeRect(2, 2, 252, 252);
  }));
  const cabGrey = keep(new THREE.MeshStandardMaterial({ map: cabPanelTex, color: 0xd1dae3, roughness: 0.65, metalness: 0.22, side: THREE.DoubleSide }));
  const cabWall = keep(new THREE.MeshStandardMaterial({ map: cabPanelTex, color: 0xbcc7d4, roughness: 0.7, metalness: 0.18, side: THREE.DoubleSide }));
  const consoleBlue = keep(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55, metalness: 0.2 }));
  const darkTrim = keep(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65, metalness: 0.35 }));
  const steelMat = keep(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.8 }));
  const brassMat = keep(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.35, metalness: 0.75 }));
  const seatMat = keep(new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.8 }));
  const redMat = keep(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 }));
  const visorMat = keep(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 }));

  const addBox = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const m = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (ry) m.rotation.y = ry;
    group.add(m);
    return m;
  };

  // ---- 360-degree Light-Grey Cab Shell (x = -1.78..+1.78, z = -10.05..-7.30)
  addBox(3.64, 0.12, 2.85, darkTrim, 0, 2.02, -8.65);
  addBox(3.64, 0.14, 2.85, cabGrey, 0, 4.14, -8.65);
  addBox(3.64, 0.24, 1.15, cabGrey, 0, 4.06, -9.48);
  addBox(3.64, 0.56, 1.1, cabGrey, 0, 2.34, -9.58);
  addBox(0.14, 1.85, 0.18, cabWall, -1.75, 3.16, -9.88);
  addBox(0.18, 1.85, 0.14, cabWall, -0.02, 3.16, -9.98);
  addBox(0.14, 1.85, 0.18, cabWall, 1.75, 3.16, -9.88);

  for (const vx of [-0.9, 0.86]) {
    addBox(1.56, 0.16, 0.05, visorMat, vx, 3.84, -9.93);
    addBox(1.58, 0.05, 0.08, darkTrim, vx, 2.62, -9.96);
    addBox(1.58, 0.05, 0.08, darkTrim, vx, 3.94, -9.96);
    for (let gx = vx - 0.65; gx <= vx + 0.65; gx += 0.16) {
      addBox(0.012, 1.24, 0.015, darkTrim, gx, 3.24, -10.02);
    }
  }

  // ---- Simulation Analog + Digital Cab Clock (SimulationClock mounted right above center dash at driver sightline!)
  const clockCanvas = document.createElement('canvas');
  clockCanvas.width = 256;
  clockCanvas.height = 288;
  const clockCtx = clockCanvas.getContext('2d')!;
  const clockTex = keep(new THREE.CanvasTexture(clockCanvas));
  clockTex.colorSpace = THREE.SRGBColorSpace;
  addBox(0.32, 0.36, 0.08, darkTrim, 0.08, 3.38, -9.85);
  const clockFace = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(0.28, 0.315)),
    keep(new THREE.MeshBasicMaterial({ map: clockTex })),
  );
  clockFace.position.set(0.08, 3.38, -9.805);
  tagInspectPart(clockFace, {
    id: 'cab_clock',
    name: 'Loco Pilot Synchronized IST Clock',
    category: 'CABIN',
    description: 'Simulation-locked analog + IST digital railway clock synchronized to timetable.',
    focusRadius: 0.75,
    focusDir: [0, 0.05, 1],
  });
  group.add(clockFace);

  // Twin Rotating Corner Cab Fans
  const fanBlades: THREE.Group[] = [];
  for (const fx of [-1.42, 1.42]) {
    const cage = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.19, 0.19, 0.06, 14)), steelMat);
    cage.rotation.x = Math.PI / 2;
    cage.position.set(fx, 3.68, -9.74);
    group.add(cage);
    const blades = new THREE.Group();
    blades.position.set(fx, 3.68, -9.7);
    for (let b = 0; b < 3; b++) {
      const blade = new THREE.Mesh(keep(new THREE.BoxGeometry(0.05, 0.28, 0.015)), darkTrim);
      blade.rotation.z = (b * Math.PI) / 3;
      blades.add(blade);
    }
    group.add(blades);
    fanBlades.push(blades);
  }

  // Left & Right Side Cab Walls
  for (const sx of [-1.78, 1.78]) {
    addBox(0.1, 0.85, 2.8, cabWall, sx, 2.45, -8.65);
    addBox(0.1, 0.36, 2.8, cabWall, sx, 3.94, -8.65);
    addBox(0.1, 1.25, 0.95, cabWall, sx, 3.22, -7.75);
    addBox(0.12, 1.24, 0.08, darkTrim, sx, 3.22, -8.3);
    const glass = new THREE.Mesh(
      keep(new THREE.PlaneGeometry(1.45, 1.05)),
      keep(new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.14, side: THREE.DoubleSide })),
    );
    glass.position.set(sx, 3.28, -9.05);
    glass.rotation.y = Math.PI / 2;
    group.add(glass);
  }

  // Rear Bulkhead Wall
  addBox(3.64, 2.12, 0.14, cabWall, 0, 3.08, -7.32);
  addBox(0.84, 1.85, 0.08, cabGrey, 0, 2.96, -7.38);
  addBox(0.04, 0.2, 0.06, steelMat, 0.32, 2.95, -7.44);
  addBox(0.75, 1.2, 0.12, darkTrim, -1.08, 3.15, -7.42);
  const ext = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.09, 0.09, 0.55, 10)), redMat);
  ext.position.set(1.38, 2.42, -7.56);
  group.add(ext);
  addBox(0.68, 1.15, 0.12, cabGrey, 1.08, 3.15, -7.42);

  // Driver & ALP Seats
  for (const sx of [0.56, -0.78]) {
    addBox(0.52, 0.1, 0.5, seatMat, sx, 2.54, -8.54);
    addBox(0.5, 0.65, 0.1, seatMat, sx, 2.9, -8.28);
    addBox(0.1, 0.55, 0.1, steelMat, sx, 2.28, -8.54);
  }

  // ---- Driver Desk & Functional Gauges / MFD / Pressure Dials / Levers
  addBox(3.44, 0.44, 0.84, cabGrey, 0, 2.38, -9.42);
  addBox(1.85, 0.24, 0.52, consoleBlue, -0.58, 2.66, -9.62, 0.28);
  addBox(1.52, 0.24, 0.54, darkTrim, 0.68, 2.64, -9.56, 0.34);

  // Live Analog Air Brake Pressure (BP & MR) + Battery/OHE Gauges Texture
  const gaugeCanvas = document.createElement('canvas');
  gaugeCanvas.width = 512;
  gaugeCanvas.height = 256;
  const gaugeCtx = gaugeCanvas.getContext('2d')!;
  const gaugeTex = keep(new THREE.CanvasTexture(gaugeCanvas));
  gaugeTex.colorSpace = THREE.SRGBColorSpace;
  const leftFace = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.55, 0.24)), keep(new THREE.MeshBasicMaterial({ map: gaugeTex })));
  leftFace.position.set(-0.62, 2.71, -9.45);
  leftFace.rotation.x = -0.35;
  tagInspectPart(leftFace, {
    id: 'cab_gauges',
    name: 'Air Brake BP/MR Gauges & Speedometer',
    category: 'CABIN',
    description: 'Twin duplex pneumatic brake pipe (5.0 bar) & main reservoir (8.0 bar) gauges with speed dial.',
    focusRadius: 1.05,
    focusDir: [0, 0.45, 0.88],
  });
  group.add(leftFace);

  // Handwheel & Radio Walkie-Talkie on Left Desk
  const wheel = new THREE.Mesh(keep(new THREE.TorusGeometry(0.11, 0.016, 8, 18)), darkTrim);
  wheel.rotation.x = Math.PI / 2 - 0.15;
  wheel.position.set(-0.18, 2.62, -9.28);
  group.add(wheel);
  addBox(0.08, 0.22, 0.06, darkTrim, -1.35, 2.7, -9.32);
  addBox(0.012, 0.18, 0.012, darkTrim, -1.33, 2.86, -9.32);

  // Live Digital MFD Display Screen (Speed, Arr/Dep, Signal, Progress)
  const mfdCanvas = document.createElement('canvas');
  mfdCanvas.width = 512;
  mfdCanvas.height = 256;
  const mfdCtx = mfdCanvas.getContext('2d')!;
  const mfdTex = keep(new THREE.CanvasTexture(mfdCanvas));
  mfdTex.colorSpace = THREE.SRGBColorSpace;
  const mfdScreen = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.54, 0.27)), keep(new THREE.MeshBasicMaterial({ map: mfdTex })));
  mfdScreen.position.set(0.68, 2.74, -9.44);
  mfdScreen.rotation.x = -0.58;
  tagInspectPart(mfdScreen, {
    id: 'cab_mfd',
    name: 'Multi-Function Cab Display (MFD)',
    category: 'CABIN',
    description: 'Live speedometer, tractive effort bar, signal aspect, next station & route progress monitor.',
    focusRadius: 0.75,
    focusDir: [0, 0.45, 0.88],
  });
  group.add(mfdScreen);

  // Physical Interactive Controls (Throttle, Train Brake, Reverser, E-Brake Mushroom, Horn, Headlight Switch, Vigilance Lamp)
  const throttlePivot = new THREE.Group();
  throttlePivot.name = 'throttlePivot';
  throttlePivot.position.set(1.06, 2.62, -9.28);
  const thrStick = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.016, 0.02, 0.18, 8)), steelMat);
  thrStick.position.y = 0.09;
  const thrKnob = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1, 0.038, 0.05)), consoleBlue);
  thrKnob.position.y = 0.18;
  throttlePivot.add(thrStick, thrKnob);
  tagInspectPart(throttlePivot, {
    id: 'cab_throttle',
    name: 'Master Controller (Throttle Notch)',
    category: 'CABIN',
    description: 'Notched 3-phase traction & regenerative braking master handle operated by right hand.',
    focusRadius: 0.65,
    focusDir: [-0.35, 0.45, 0.82],
  });
  group.add(throttlePivot);

  const brakePivot = new THREE.Group();
  brakePivot.name = 'brakePivot';
  brakePivot.position.set(0.24, 2.62, -9.28);
  const brkStick = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.016, 0.02, 0.18, 8)), steelMat);
  brkStick.position.y = 0.09;
  const brkKnob = new THREE.Mesh(keep(new THREE.BoxGeometry(0.1, 0.038, 0.05)), redMat);
  brkKnob.position.y = 0.18;
  brakePivot.add(brkStick, brkKnob);
  tagInspectPart(brakePivot, {
    id: 'cab_train_brake',
    name: 'A9 Automatic Train Brake Valve',
    category: 'CABIN',
    description: 'Graduated self-lapping twin-pipe air brake valve venting brake pipe pressure across coaches.',
    focusRadius: 0.65,
    focusDir: [0.25, 0.45, 0.85],
  });
  group.add(brakePivot);

  const reverserPivot = new THREE.Group();
  reverserPivot.name = 'reverserPivot';
  reverserPivot.position.set(0.1, 2.62, -9.18);
  const revBar = new THREE.Mesh(keep(new THREE.BoxGeometry(0.022, 0.13, 0.022)), brassMat);
  revBar.position.y = 0.065;
  const revKnob = new THREE.Mesh(keep(new THREE.SphereGeometry(0.024, 8, 8)), darkTrim);
  revKnob.position.y = 0.13;
  reverserPivot.add(revBar, revKnob);
  tagInspectPart(reverserPivot, {
    id: 'cab_reverser',
    name: 'Brass Reverser Key & Direction Handle',
    category: 'CABIN',
    description: 'Forward / Neutral / Reverse traction interlocking key.',
    focusRadius: 0.55,
    focusDir: [0.3, 0.45, 0.84],
  });
  group.add(reverserPivot);

  // Emergency Brake Red Mushroom Button
  const ebrakeBase = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.048, 0.052, 0.03, 12)), keep(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })));
  ebrakeBase.position.set(0.42, 2.62, -9.16);
  const ebrakeCapMat = keep(new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.2, roughness: 0.3 }));
  const ebrakeCap = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.038, 0.038, 0.035, 12)), ebrakeCapMat);
  ebrakeCap.name = 'ebrakeCap';
  ebrakeCap.position.set(0.42, 2.65, -9.16);
  tagInspectPart(ebrakeCap, {
    id: 'cab_ebrake',
    name: 'Emergency Brake Plunger',
    category: 'CABIN',
    description: 'Immediate full-vent emergency valve cutting traction and dumping BP pressure.',
    focusRadius: 0.55,
    focusDir: [0, 0.5, 0.86],
  });
  group.add(ebrakeBase, ebrakeCap);

  // Horn Lever & Headlight Rotary Switch
  const hornLever = new THREE.Group();
  hornLever.position.set(1.24, 2.62, -9.18);
  const hStick = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.01, 0.012, 0.12, 6)), steelMat);
  hStick.position.y = 0.06;
  hornLever.add(hStick);
  group.add(hornLever);

  const hlSwitch = new THREE.Mesh(keep(new THREE.BoxGeometry(0.03, 0.05, 0.03)), brassMat);
  hlSwitch.position.set(1.22, 2.64, -9.35);
  group.add(hlSwitch);

  // Cabin Vigilance / Hazard Annunciator Lamp
  const warnLampMat = keep(new THREE.MeshStandardMaterial({ color: 0x334155, emissive: new THREE.Color(0xf59e0b), emissiveIntensity: 0 }));
  const warnLamp = new THREE.Mesh(keep(new THREE.SphereGeometry(0.032, 10, 8)), warnLampMat);
  warnLamp.position.set(0.56, 2.79, -9.56);
  group.add(warnLamp);

  // ---- First-Person Seated Indian Loco Pilot (`DriverCharacterController`: body + animated arms/hands!)
  const driverGroup = new THREE.Group();
  driverGroup.name = 'driverGroup';
  const shirtMat = keep(new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.78 })); // crisp Indian Railways crew blue-navy uniform
  const trouserMat = keep(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 }));
  const skinMat = keep(new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.72 }));
  const cuffMat = keep(new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.7 }));

  // Seated Pelvis, Thighs & Knees (x = 0.56, seated in right-hand loco pilot seat)
  const addD = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0, parent: THREE.Object3D = driverGroup) => {
    const m = new THREE.Mesh(keep(geo), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    if (rz) m.rotation.z = rz;
    parent.add(m);
    return m;
  };
  addD(new THREE.BoxGeometry(0.36, 0.14, 0.34), trouserMat, 0.56, 2.62, -8.56);
  addD(new THREE.CylinderGeometry(0.08, 0.07, 0.44, 8), trouserMat, 0.44, 2.62, -8.82, Math.PI / 2);
  addD(new THREE.CylinderGeometry(0.08, 0.07, 0.44, 8), trouserMat, 0.68, 2.62, -8.82, Math.PI / 2);
  // Uniform Torso (kept slightly behind camera at z = -8.46 so 1st-person eye at z = -8.62 NEVER clips torso!)
  addD(new THREE.BoxGeometry(0.4, 0.56, 0.22), shirtMat, 0.56, 2.94, -8.46, 0.08);
  addD(new THREE.BoxGeometry(0.14, 0.08, 0.03), cuffMat, 0.66, 2.98, -8.58); // IR breast pocket badge

  // Articulated Left Arm -> Train Brake / E-Brake / Reverser
  const leftShoulder = new THREE.Group();
  leftShoulder.name = 'leftShoulder';
  leftShoulder.position.set(0.35, 3.12, -8.52);
  const lUpper = addD(new THREE.CylinderGeometry(0.052, 0.046, 0.34, 8), shirtMat, 0, -0.15, -0.1, -0.58, 0, leftShoulder);
  void lUpper;
  const leftElbow = new THREE.Group();
  leftElbow.name = 'leftElbow';
  leftElbow.position.set(-0.04, -0.26, -0.22);
  addD(new THREE.CylinderGeometry(0.044, 0.036, 0.34, 8), skinMat, 0, -0.02, -0.18, Math.PI / 2 - 0.15, 0, leftElbow);
  addD(new THREE.SphereGeometry(0.044, 8, 8), skinMat, 0, 0.02, -0.36, 0, 0, leftElbow); // left hand gripping brake/reverser
  leftShoulder.add(leftElbow);
  driverGroup.add(leftShoulder);

  // Articulated Right Arm -> Throttle Lever / Horn
  const rightShoulder = new THREE.Group();
  rightShoulder.name = 'rightShoulder';
  rightShoulder.position.set(0.79, 3.12, -8.52);
  addD(new THREE.CylinderGeometry(0.052, 0.046, 0.34, 8), shirtMat, 0, -0.15, -0.1, -0.55, 0, rightShoulder);
  const rightElbow = new THREE.Group();
  rightElbow.name = 'rightElbow';
  rightElbow.position.set(0.06, -0.26, -0.22);
  addD(new THREE.CylinderGeometry(0.044, 0.036, 0.34, 8), skinMat, 0, -0.02, -0.18, Math.PI / 2 - 0.12, 0, rightElbow);
  addD(new THREE.SphereGeometry(0.044, 8, 8), skinMat, 0.02, 0.02, -0.36, 0, 0, rightElbow); // right hand gripping throttle notch
  rightShoulder.add(rightElbow);
  driverGroup.add(rightShoulder);

  group.add(driverGroup);

  // Twin windshield wipers resting along bottom edge
  const buildWiper = (x: number, restAngle: number) => {
    const p = new THREE.Group();
    p.position.set(x, 2.64, -9.96);
    p.rotation.z = restAngle;
    const arm = new THREE.Mesh(keep(new THREE.BoxGeometry(0.024, 0.64, 0.02)), darkTrim);
    arm.position.y = 0.32;
    p.add(arm);
    group.add(p);
    return p;
  };
  const wiperLeft = buildWiper(-0.88, Math.PI / 2 - 0.12);
  const wiperRight = buildWiper(0.88, -Math.PI / 2 + 0.12);

  // Subtle animated rain-droplet glass film across left/right windshields during monsoon/rain
  const rainTex = keep(
    makeTex(128, 128, (c) => {
      c.clearRect(0, 0, 128, 128);
      for (let i = 0; i < 90; i++) {
        const x = (i * 47) % 124;
        const y = (i * 83) % 120;
        const len = 6 + (i % 9);
        c.strokeStyle = i % 3 === 0 ? 'rgba(224,242,254,0.68)' : 'rgba(186,230,253,0.42)';
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 1.5, y + len);
        c.stroke();
      }
    }),
  );
  rainTex.wrapS = rainTex.wrapT = THREE.RepeatWrapping;
  const rainGlassMat = keep(
    new THREE.MeshBasicMaterial({
      map: rainTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  for (const gx of [-0.9, 0.86]) {
    const pane = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.48, 1.18)), rainGlassMat);
    pane.position.set(gx, 3.24, -9.97);
    pane.raycast = () => {};
    group.add(pane);
  }

  // Cab dome light
  const cabLight = new THREE.PointLight(0xf8fafc, 2.8, 6.0);
  cabLight.position.set(0.1, 3.85, -8.5);
  group.add(cabLight);

  let wiperPhase = 0;
  let lastMfdKey = '';
  let lastClockSec = -1;
  let lastGaugeKey = '';

  const update = (st: CabTelemetry) => {
    cabLight.intensity = st.cabLightOn ? 2.8 : 0.65;
    for (const f of fanBlades) f.rotation.z += st.dt * 14;

    // 1. Functional Control Lever Positions
    throttlePivot.rotation.x = -0.35 + st.throttle * 0.78;
    brakePivot.rotation.x = -0.3 + st.brake * 0.78;
    reverserPivot.rotation.x = st.reverser * 0.42;
    ebrakeCap.position.y = st.emergencyBrake ? 2.625 : 2.65;
    ebrakeCapMat.emissiveIntensity = st.emergencyBrake ? 1.5 : 0.2;
    hornLever.rotation.x = st.hornActive ? 0.55 : 0;
    hlSwitch.rotation.z = st.headlightsOn ? 0.55 : -0.55;
    warnLampMat.emissiveIntensity =
      st.warningLevel >= 3 ? (Math.sin(performance.now() * 0.015) > 0 ? 2.2 : 0.2) : st.warningLevel >= 1 ? 0.9 : 0;
    warnLampMat.emissive.setHex(st.warningLevel >= 3 ? 0xef4444 : 0xf59e0b);

    // 2. First-Person Driver Hand & Arm Articulation
    const idleBreath = Math.sin(st.simTimeSec * 2.1) * 0.012;
    rightShoulder.rotation.x = idleBreath + st.throttle * 0.24;
    rightShoulder.rotation.y = st.hornActive ? -0.24 : -0.14;
    rightElbow.rotation.x = -0.16 + st.throttle * 0.26;
    rightElbow.rotation.y = st.hornActive ? -0.22 : -0.06;

    const armToEbrake = st.emergencyBrake ? 0.14 : 0;
    leftShoulder.rotation.x = idleBreath + st.brake * 0.22 + armToEbrake;
    leftShoulder.rotation.y = st.emergencyBrake ? 0.12 : 0.18;
    leftElbow.rotation.x = -0.14 + st.brake * 0.24;
    leftElbow.rotation.y = st.reverser === -1 ? 0.15 : 0.04;

    // 3. Wipers & Rain on windshield glass
    const rainLv = Math.max(0, Math.min(1, st.rainLevel ?? 0));
    if (st.wipersOn) {
      wiperPhase += st.dt * 3.8;
      const sweep = (Math.sin(wiperPhase) * 0.5 + 0.5) * 1.1;
      wiperLeft.rotation.z = Math.PI / 2 - 0.12 - sweep;
      wiperRight.rotation.z = -Math.PI / 2 + 0.12 + sweep;
    } else {
      wiperLeft.rotation.z += (Math.PI / 2 - 0.12 - wiperLeft.rotation.z) * Math.min(1, st.dt * 8);
      wiperRight.rotation.z += (-Math.PI / 2 + 0.12 - wiperRight.rotation.z) * Math.min(1, st.dt * 8);
    }
    if (rainLv > 0.02) {
      rainTex.offset.y = (rainTex.offset.y + st.dt * (0.45 + rainLv * 0.7)) % 1;
      rainTex.offset.x = (rainTex.offset.x + st.dt * (st.speedKmh > 20 ? 0.14 : 0.02)) % 1;
      const wiperClear = st.wipersOn ? 0.25 : 0.68;
      rainGlassMat.opacity = rainLv * wiperClear;
    } else {
      rainGlassMat.opacity = 0;
    }

    // 4. Simulation Analog Clock (hour, minute, second hands + digital simulation clock synced to simTimeSec!)
    const secWhole = Math.floor(st.simTimeSec);
    if (secWhole !== lastClockSec) {
      lastClockSec = secWhole;
      const sMod = ((st.simTimeSec % 86400) + 86400) % 86400;
      const sec = sMod % 60;
      const min = (sMod / 60) % 60;
      const hr = (sMod / 3600) % 12;

      clockCtx.fillStyle = '#0f172a';
      clockCtx.fillRect(0, 0, 256, 288);
      clockCtx.fillStyle = '#f8fafc';
      clockCtx.beginPath();
      clockCtx.arc(128, 122, 102, 0, Math.PI * 2);
      clockCtx.fill();
      clockCtx.strokeStyle = '#d97706';
      clockCtx.lineWidth = 7;
      clockCtx.stroke();

      for (let i = 0; i < 60; i++) {
        const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
        const r1 = i % 5 === 0 ? 78 : 88;
        clockCtx.strokeStyle = i % 5 === 0 ? '#0f172a' : '#64748b';
        clockCtx.lineWidth = i % 5 === 0 ? 4 : 1.5;
        clockCtx.beginPath();
        clockCtx.moveTo(128 + Math.cos(ang) * r1, 122 + Math.sin(ang) * r1);
        clockCtx.lineTo(128 + Math.cos(ang) * 96, 122 + Math.sin(ang) * 96);
        clockCtx.stroke();
      }
      clockCtx.fillStyle = '#1e3a8a';
      clockCtx.font = 'bold 14px sans-serif';
      clockCtx.textAlign = 'center';
      clockCtx.fillText('INDIAN RAILWAYS', 128, 84);

      const drawHand = (rad: number, len: number, width: number, col: string) => {
        const a = rad - Math.PI / 2;
        clockCtx.strokeStyle = col;
        clockCtx.lineWidth = width;
        clockCtx.lineCap = 'round';
        clockCtx.beginPath();
        clockCtx.moveTo(128, 122);
        clockCtx.lineTo(128 + Math.cos(a) * len, 122 + Math.sin(a) * len);
        clockCtx.stroke();
      };
      drawHand((hr / 12) * Math.PI * 2, 52, 6, '#0f172a');
      drawHand((min / 60) * Math.PI * 2, 74, 4, '#1e293b');
      drawHand((sec / 60) * Math.PI * 2, 82, 2, '#dc2626');
      clockCtx.fillStyle = '#dc2626';
      clockCtx.beginPath();
      clockCtx.arc(128, 122, 6, 0, Math.PI * 2);
      clockCtx.fill();

      // Digital synchronized IST readout below dial
      clockCtx.fillStyle = '#07101f';
      clockCtx.fillRect(24, 236, 208, 42);
      clockCtx.fillStyle = '#38bdf8';
      clockCtx.font = 'bold 28px monospace';
      clockCtx.fillText(st.clockHhMmSs, 128, 267);
      clockTex.needsUpdate = true;
    }

    // 5. Left Analog Brake Pressure & Speedometer Gauges
    const gKey = `${Math.round(st.speedKmh)}|${st.bpPressureBar.toFixed(1)}|${Math.round(st.throttle * 20)}`;
    if (gKey !== lastGaugeKey) {
      lastGaugeKey = gKey;
      gaugeCtx.fillStyle = '#0f172a';
      gaugeCtx.fillRect(0, 0, 512, 256);
      const drawDial = (cx: number, cy: number, title: string, valNorm: number, valLabel: string, col: string) => {
        gaugeCtx.fillStyle = '#f8fafc';
        gaugeCtx.beginPath();
        gaugeCtx.arc(cx, cy, 44, 0, Math.PI * 2);
        gaugeCtx.fill();
        gaugeCtx.strokeStyle = '#475569';
        gaugeCtx.lineWidth = 4;
        gaugeCtx.stroke();
        const a = (-135 + Math.max(0, Math.min(1, valNorm)) * 270) * (Math.PI / 180) - Math.PI / 2;
        gaugeCtx.strokeStyle = col;
        gaugeCtx.lineWidth = 4;
        gaugeCtx.beginPath();
        gaugeCtx.moveTo(cx, cy);
        gaugeCtx.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
        gaugeCtx.stroke();
        gaugeCtx.fillStyle = '#0f172a';
        gaugeCtx.font = 'bold 14px monospace';
        gaugeCtx.textAlign = 'center';
        gaugeCtx.fillText(valLabel, cx, cy + 28);
        gaugeCtx.fillStyle = '#94a3b8';
        gaugeCtx.font = 'bold 12px sans-serif';
        gaugeCtx.fillText(title, cx, cy + 58);
      };
      drawDial(72, 92, 'SPEED', st.speedKmh / 140, `${Math.round(st.speedKmh)}`, '#dc2626');
      drawDial(176, 92, 'BP BAR', st.bpPressureBar / 6, `${st.bpPressureBar.toFixed(1)}`, '#22c55e');
      drawDial(280, 92, 'MR BAR', st.mrPressureBar / 10, `${st.mrPressureBar.toFixed(1)}`, '#38bdf8');
      drawDial(384, 92, 'TE %', st.throttle, `${Math.round(st.throttle * 100)}%`, '#f59e0b');
      gaugeCtx.fillStyle = st.emergencyBrake ? '#ef4444' : '#22c55e';
      gaugeCtx.fillRect(40, 198, 432, 34);
      gaugeCtx.fillStyle = '#fff';
      gaugeCtx.font = 'bold 18px sans-serif';
      gaugeCtx.fillText(
        st.emergencyBrake ? 'EMERGENCY BRAKE ACTIVE • BP VENTED' : 'OHE 25kV LIVE • BATTERY 110V OK',
        256,
        221,
      );
      gaugeTex.needsUpdate = true;
    }

    // 6. Right Digital MFD (Speed, ETA/Dep, Journey %, Signal)
    const key = `${Math.round(st.speedKmh)}|${Math.round(st.throttle * 100)}|${Math.round(st.brake * 100)}|${st.reverser}|${st.aspect}|${st.nextStopCode}|${Math.round(st.progressPct)}`;
    if (key !== lastMfdKey) {
      lastMfdKey = key;
      mfdCtx.fillStyle = '#07101f';
      mfdCtx.fillRect(0, 0, 512, 256);
      mfdCtx.strokeStyle = '#1e3a8a';
      mfdCtx.lineWidth = 6;
      mfdCtx.strokeRect(4, 4, 504, 248);

      mfdCtx.fillStyle = '#38bdf8';
      mfdCtx.font = 'bold 78px monospace';
      mfdCtx.textAlign = 'left';
      mfdCtx.fillText(`${String(Math.round(st.speedKmh)).padStart(3, '0')}`, 22, 98);
      mfdCtx.font = 'bold 22px sans-serif';
      mfdCtx.fillStyle = '#94a3b8';
      mfdCtx.fillText('KM/H', 180, 98);

      mfdCtx.fillStyle = '#e2e8f0';
      mfdCtx.font = 'bold 24px monospace';
      mfdCtx.fillText(`THR: ${Math.round(st.throttle * 100)}%  BRK: ${Math.round(st.brake * 100)}%`, 22, 152);
      mfdCtx.fillText(`DIR: ${st.reverser === 1 ? 'FWD' : st.reverser === -1 ? 'REV' : 'NEU'}  PROG: ${Math.round(st.progressPct)}%`, 22, 192);
      mfdCtx.fillStyle = '#fbbf24';
      mfdCtx.fillText(`NEXT ${st.nextStopCode}  ARR ${st.nextStopEta}  DEP ${st.nextStopDep}`, 22, 232);

      mfdCtx.fillStyle =
        st.aspect === 'STOP'
          ? '#ef4444'
          : st.aspect === 'CAUTION' || st.aspect === 'FLASHING_YELLOW' || st.aspect === 'PRELIM_CAUTION'
            ? '#facc15'
            : '#22c55e';
      mfdCtx.beginPath();
      mfdCtx.arc(445, 72, 26, 0, Math.PI * 2);
      mfdCtx.fill();
      if (st.aspect === 'PRELIM_CAUTION') {
        mfdCtx.fillStyle = '#facc15';
        mfdCtx.beginPath();
        mfdCtx.arc(445, 28, 13, 0, Math.PI * 2);
        mfdCtx.fill();
      }
      mfdTex.needsUpdate = true;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
