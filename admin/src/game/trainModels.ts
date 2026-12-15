import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { tagInspectPart } from './cameraController';

export interface TrainModels {
  loco: THREE.Object3D;
  coach: THREE.Object3D;
}

let cache: Promise<TrainModels | null> | null = null;

/** Loads the in-house WAP-7 and LHB models (Blender -> GLB). Resolves null if unavailable so callers can keep the box fallback. */
export function loadTrainModels(): Promise<TrainModels | null> {
  if (!cache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) => loader.loadAsync(`${base}models/${f}`).then((g) => g.scene);
    cache = Promise.all([load('WAP7_Locomotive.glb'), load('LHB_Shatabdi_ChairCar.glb')])
      .then(([loco, coach]) => ({ loco, coach }))
      .catch((err) => {
        console.warn('Train models unavailable, using fallback meshes', err);
        return null;
      });
  }
  return cache;
}

export interface VandeModels {
  head: THREE.Object3D;
  trailer: THREE.Object3D;
}

let vbCache: Promise<VandeModels | null> | null = null;

/** Vande Bharat driving car (nose at -Z) and trailer car. Resolves null on failure. */
export function loadVandeModels(): Promise<VandeModels | null> {
  if (!vbCache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) => loader.loadAsync(`${base}models/${f}`).then((g) => g.scene);
    vbCache = Promise.all([load('VandeBharat_DrivingCar.glb'), load('VandeBharat_Trailer.glb')])
      .then(([head, trailer]) => ({ head, trailer }))
      .catch((err) => {
        console.warn('Vande Bharat models unavailable', err);
        return null;
      });
  }
  return vbCache;
}

function prepShadows(obj: THREE.Object3D): THREE.Object3D {
  obj.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  return obj;
}

export interface BlenderIRModels {
  wap7: THREE.Object3D;
  wap5: THREE.Object3D;
  wag9: THREE.Object3D;
  lhbCoach: THREE.Object3D;
}

let irCache: Promise<BlenderIRModels | null> | null = null;

/** Loads high-detail Blender-authored Indian Railways locos & LHB coach GLBs. */
export function loadBlenderIRModels(): Promise<BlenderIRModels | null> {
  if (!irCache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) => loader.loadAsync(`${base}models/${f}`).then((g) => prepShadows(g.scene));
    irCache = Promise.all([
      load('IR_WAP7.glb'),
      load('IR_WAP5.glb'),
      load('IR_WAG9.glb'),
      load('IR_LHB_Coach.glb'),
    ])
      .then(([wap7, wap5, wag9, lhbCoach]) => ({ wap7, wap5, wag9, lhbCoach }))
      .catch((err) => {
        console.warn('Blender IR train models unavailable', err);
        return null;
      });
  }
  return irCache;
}

export interface StationPropModels {
  bench: THREE.Object3D;
  dustbin: THREE.Object3D;
}

let propCache: Promise<StationPropModels | null> | null = null;

/** Loads Blender-authored station props (concrete/red-slat bench & teal domed dustbin). */
export function loadStationPropModels(): Promise<StationPropModels | null> {
  if (!propCache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) => loader.loadAsync(`${base}models/${f}`).then((g) => prepShadows(g.scene));
    propCache = Promise.all([load('IR_Station_Bench.glb'), load('IR_Station_Dustbin.glb')])
      .then(([bench, dustbin]) => ({ bench, dustbin }))
      .catch((err) => {
        console.warn('Blender station props unavailable', err);
        return null;
      });
  }
  return propCache;
}

export interface HumanModels {
  kurta: THREE.Object3D;
  casual: THREE.Object3D;
  coolie: THREE.Object3D;
  tte: THREE.Object3D;
}

let humanCache: Promise<HumanModels | null> | null = null;

/** Loads Blender-authored organic Indian character GLBs with Torso/Head/ArmL/ArmR/LegL/LegR nodes. */
export function loadHumanModels(): Promise<HumanModels | null> {
  if (!humanCache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) => loader.loadAsync(`${base}models/${f}`).then((g) => prepShadows(g.scene));
    humanCache = Promise.all([
      load('IR_Human_Kurta.glb'),
      load('IR_Human_Casual.glb'),
      load('IR_Human_Coolie.glb'),
      load('IR_Human_TTE.glb'),
    ])
      .then(([kurta, casual, coolie, tte]) => ({ kurta, casual, coolie, tte }))
      .catch((err) => {
        console.warn('Blender human models unavailable', err);
        return null;
      });
  }
  return humanCache;
}

// ---------------------------------------------------------------- liveries (runtime recolour)
export type CoachLivery = 'ICF_BLUE' | 'LHB_RED' | 'SHATABDI';
export type LocoLivery = 'BLUE_WHITE' | 'RED_WHITE' | 'RED_YELLOW';

const COACH_MAP: Record<CoachLivery, Record<string, string>> = {
  // classic ICF: Indian Railways blue with a white stripe
  ICF_BLUE: { ShatabdiBlue: '#24488a', ShatabdiCream: '#24488a', ShatabdiCream2: '#eef1f4' },
  // LHB "red & grey" scheme used on many Mail/Express and premium trains
  LHB_RED: { ShatabdiBlue: '#8d9298', ShatabdiCream: '#a51c22', ShatabdiCream2: '#a51c22' },
  SHATABDI: {},
};
const LOCO_MAP: Record<LocoLivery, Record<string, string>> = {
  BLUE_WHITE: { WAP7Blue: '#1c4f9c' },
  RED_WHITE: { WAP7Blue: '#b91c1c', WAP7White: '#f1f5f9' },
  RED_YELLOW: { WAP7Blue: '#facc15', WAP7White: '#c81e1e' },
};

const matCache = new Map<string, THREE.Material>();

/** Clone a model and recolour materials by name. Geometry is shared; materials are cloned and cached. */
export function recolor(src: THREE.Object3D, map: Record<string, string>, hideText = false): THREE.Object3D {
  const obj = src.clone(true);
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (hideText && /_Text/.test(o.name)) o.visible = false;
    if (!mesh.isMesh) return;
    const m = mesh.material as THREE.Material;
    const hex = map[m.name];
    if (!hex) return;
    const key = `${m.uuid}:${hex}`;
    let c = matCache.get(key);
    if (!c) {
      c = m.clone();
      (c as THREE.MeshStandardMaterial).color.set(hex);
      matCache.set(key, c);
    }
    mesh.material = c;
  });
  return obj;
}

export function coachVariant(models: TrainModels, livery: CoachLivery): THREE.Object3D {
  return recolor(models.coach, COACH_MAP[livery], livery !== 'SHATABDI');
}
export function locoVariant(models: TrainModels, livery: LocoLivery): THREE.Object3D {
  return recolor(models.loco, LOCO_MAP[livery]);
}

/** Pick liveries for a train from its name/number (real-world conventions, approximate). */
export function liveryFor(trainNumber: string, name: string): { coach: CoachLivery; loco: LocoLivery } {
  const n = name.toLowerCase();
  let coach: CoachLivery = 'ICF_BLUE';
  if (/shatabdi/.test(n)) coach = 'SHATABDI';
  else if (/rajdhani|duronto|tejas|humsafar|superfast|sf\b/.test(n) || /^(12|22)\d{3}$/.test(trainNumber)) coach = 'LHB_RED';
  const loco: LocoLivery = Number(trainNumber.replace(/\D/g, '') || 0) % 2 === 0 ? 'RED_YELLOW' : 'RED_WHITE';
  return { coach, loco };
}

function makeTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Soft dark contact shadow under locomotives & coaches so they sit heavily on the rails. */
export function makeContactShadow(width: number, length: number, zCenter = 0): THREE.Mesh {
  const tex = makeTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 18, 64, 64, 62);
    g.addColorStop(0, 'rgba(5, 8, 15, 0.72)');
    g.addColorStop(0.65, 'rgba(5, 8, 15, 0.35)');
    g.addColorStop(1, 'rgba(5, 8, 15, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.25, zCenter);
  m.raycast = () => {};
  return m;
}

function drawIndianFlag(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  c.fillStyle = '#ff9933'; c.fillRect(x, y, w, h / 3);
  c.fillStyle = '#ffffff'; c.fillRect(x, y + h / 3, w, h / 3);
  c.fillStyle = '#138808'; c.fillRect(x, y + (2 * h) / 3, w, h / 3);
  c.fillStyle = '#000080';
  c.beginPath(); c.arc(x + w / 2, y + h / 2, h / 7, 0, Math.PI * 2); c.fill();
}

/**
 * Real Indian Railways WAP-7 (Ghaziabad / Royapuram) 3D electric locomotive (20.56m).
 * Authentic upright 10-deg cab face, twin windshields + stone guards, headlight pod,
 * white/crimson-red livery, circular portholes, dynamic brake louvers, twin pantographs,
 * roof ceramic insulators, cattle guard, buffers, and 6-axle Co-Co bogies.
 */
export function buildRealWap7Mesh(roadNumber = '30264', shed = 'GZB'): THREE.Group {
  const g = new THREE.Group();

  const frontTex = makeTex(512, 512, (c) => {
    // Classic WAP-7 upper off-white + crimson red waist + dark charcoal under-nose
    c.fillStyle = '#eceff3';
    c.fillRect(0, 0, 512, 305);
    c.fillStyle = '#b91c1c';
    c.fillRect(0, 305, 512, 135);
    c.fillStyle = '#1e293b';
    c.fillRect(0, 440, 512, 72);
    // Thin yellow/grey accent pinstripe
    c.fillStyle = '#facc15';
    c.fillRect(0, 300, 512, 8);

    // Upper destination & headcode display + central twin-beam headlight housing
    c.fillStyle = '#111827';
    c.fillRect(184, 34, 144, 52);
    c.fillStyle = '#fef9c3';
    c.beginPath(); c.arc(224, 60, 17, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(288, 60, 17, 0, Math.PI * 2); c.fill();
    // Amber flasher beacon on top
    c.fillStyle = '#f59e0b';
    c.fillRect(244, 12, 24, 14);

    // Twin windshields with dark rubber frames, protective grilles & wipers
    for (const wx of [62, 282]) {
      c.fillStyle = '#0f172a'; c.fillRect(wx - 8, 106, 184, 124);
      const gg = c.createLinearGradient(0, 114, 0, 222);
      gg.addColorStop(0, '#334155'); gg.addColorStop(0.55, '#0b1220'); gg.addColorStop(1, '#1e293b');
      c.fillStyle = gg; c.fillRect(wx, 114, 168, 108);
      c.strokeStyle = 'rgba(226,232,240,0.22)'; c.lineWidth = 2;
      for (let gx = wx; gx <= wx + 168; gx += 21) { c.beginPath(); c.moveTo(gx, 114); c.lineTo(gx, 222); c.stroke(); }
      for (let gy = 114; gy <= 222; gy += 22) { c.beginPath(); c.moveTo(wx, gy); c.lineTo(wx + 168, gy); c.stroke(); }
      c.strokeStyle = '#090d16'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(wx + 84, 222); c.lineTo(wx + 124, 130); c.stroke();
    }

    // Center Indian flag + road number & shed plate
    drawIndianFlag(c, 224, 246, 64, 38);
    c.fillStyle = '#111827'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
    c.fillText(`${shed}`, 110, 276);
    c.fillText('WAP-7', 402, 276);

    c.fillStyle = '#ffffff'; c.font = 'bold 34px sans-serif';
    c.fillText(roadNumber, 256, 372);

    // Lower marker lamps & MU jumper sockets
    for (const mx of [88, 424]) {
      c.fillStyle = '#1f2937'; c.beginPath(); c.arc(mx, 368, 22, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fef08a'; c.beginPath(); c.arc(mx, 368, 13, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ef4444'; c.beginPath(); c.arc(mx + (mx < 256 ? 44 : -44), 372, 8, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 3;
    c.strokeRect(8, 8, 496, 496);
  });

  const sideTex = makeTex(1024, 256, (c) => {
    c.fillStyle = '#eceff3';
    c.fillRect(0, 0, 1024, 152);
    c.fillStyle = '#b91c1c';
    c.fillRect(0, 152, 1024, 72);
    c.fillStyle = '#facc15';
    c.fillRect(0, 148, 1024, 5);
    c.fillStyle = '#1e293b';
    c.fillRect(0, 224, 1024, 32);

    // Cab side windows & recessed crew doors at both ends
    for (const endX of [24, 922]) {
      c.fillStyle = '#0f172a'; c.fillRect(endX, 34, 74, 56);
      c.strokeStyle = '#cbd5e1'; c.lineWidth = 3; c.strokeRect(endX, 34, 74, 56);
    }
    for (const doorX of [112, 858]) {
      c.strokeStyle = '#64748b'; c.lineWidth = 3; c.strokeRect(doorX, 26, 52, 194);
      c.fillStyle = '#1e293b'; c.fillRect(doorX + 12, 42, 28, 36);
    }

    // Machine-room louvered traction-blower grilles & circular glass portholes
    for (const gx of [215, 395, 575, 725]) {
      c.fillStyle = '#cbd5e1'; c.fillRect(gx, 32, 92, 82);
      c.fillStyle = '#1e293b';
      for (let y = 38; y < 110; y += 8) c.fillRect(gx + 5, y, 82, 4);
    }
    for (const px of [342, 522, 692]) {
      c.fillStyle = '#0f172a';
      c.beginPath(); c.arc(px, 68, 19, 0, Math.PI * 2); c.fill();
      c.strokeStyle = '#94a3b8'; c.lineWidth = 3; c.stroke();
    }

    // Stencils: INDIAN RAILWAYS & WAP-7 road number
    c.fillStyle = '#ffffff'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
    c.fillText(`WAP-7   ${roadNumber}   •   भारतीय रेल   INDIAN RAILWAYS`, 512, 198);
    c.fillStyle = '#facc15'; c.font = 'bold 16px sans-serif';
    c.fillText(`${shed}`, 60, 195);
    c.fillText(`${shed}`, 964, 195);
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.72, metalness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.8 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.55, metalness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.2 });
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.38, metalness: 0.18 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.4, metalness: 0.18 });

  // Main upright machine body (between cabs)
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.08, 2.75, 17.6),
    [sideMat, sideMat, roofMat, dark, frontMat, frontMat],
  );
  body.position.y = 2.66;
  body.castShadow = true; body.receiveShadow = true;
  tagInspectPart(body, {
    id: 'wap7_body',
    name: `WAP-7 Electric Locomotive (${roadNumber} ${shed})`,
    category: 'LOCOMOTIVE',
    description: '6,350 HP 3-phase AC locomotive · Top speed 140 km/h · Machine-room traction blowers & portholes.',
    focusRadius: 12.5,
    focusDir: [0.78, 0.28, -0.56],
    coachIdx: 0,
    coachTitle: `Locomotive WAP-7 ${roadNumber}`,
  });
  g.add(body);

  // Authentic subtly-raked front & rear cab faces + chamfered upper roof brow (matching Image 1!)
  const browMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.2 });
  for (const dir of [-1, 1]) {
    const endLabel = dir < 0 ? 'Leading Cab 1' : 'Trailing Cab 2';
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(3.08, 2.52, 1.55),
      [sideMat, sideMat, roofMat, dark, frontMat, frontMat],
    );
    cab.position.set(0, 2.54, dir * 9.35);
    cab.rotation.x = dir * 0.1;
    cab.castShadow = true; cab.receiveShadow = true;
    tagInspectPart(cab, {
      id: `wap7_cab_${dir < 0 ? 'front' : 'rear'}`,
      name: `${endLabel} · Windshield & Headlights`,
      category: 'CABIN',
      description: '10° raked steel cab shell, stone-guarded laminated twin windshields, flasher & twin-beam headlights.',
      focusRadius: 4.8,
      focusDir: [0.42, 0.16, dir * 0.9],
      coachIdx: 0,
    });
    g.add(cab);

    const brow = new THREE.Mesh(new THREE.BoxGeometry(3.02, 0.34, 1.25), browMat);
    brow.position.set(0, 3.88, dir * 8.95);
    brow.rotation.x = dir * 0.38;
    tagInspectPart(brow, {
      id: `wap7_headlight_${dir < 0 ? 'front' : 'rear'}`,
      name: 'Twin-Beam Headlight Pod & Amber Flasher',
      category: 'CABIN',
      description: 'High-intensity twin halogen/LED headlamp assembly with roof amber hazard flasher.',
      focusRadius: 3.4,
      focusDir: [0.3, 0.2, dir * 0.94],
      coachIdx: 0,
    });
    g.add(brow);

    // Roof AC cab pod & horn cluster
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.24, 1.1), roofMat);
    ac.position.set(0, 4.12, dir * 8.6);
    tagInspectPart(ac, {
      id: `wap7_cab_ac_${dir < 0 ? 'front' : 'rear'}`,
      name: 'Cab HVAC Unit & Dual-Tone Air Horns',
      category: 'ROOF',
      description: 'Driver cabin roof cooling pod and dual-tone pneumatic trumpet horn cluster.',
      focusRadius: 3.6,
      focusDir: [0.55, 0.55, dir * 0.62],
      coachIdx: 0,
    });
    g.add(ac);

    // Stainless vertical grab rails beside cab doors
    for (const gx of [-1.56, 1.56]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), steel);
      rail.position.set(gx, 2.25, dir * 8.2);
      g.add(rail);
    }

    // Heavy red buffer beam, steel buffers, screw coupler & yellow/black cattle guard
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.38, 0.28), redMat);
    beam.position.set(0, 1.15, dir * 10.22);
    tagInspectPart(beam, {
      id: `wap7_buffer_beam_${dir < 0 ? 'front' : 'rear'}`,
      name: 'Heavy Buffer Beam & MU Jumper Frame',
      category: 'UNDERBODY',
      description: 'Reinforced crimson buffer headstock housing side buffers, air brake hoses & coupler pocket.',
      focusRadius: 3.6,
      focusDir: [0.42, 0.22, dir * 0.88],
      coachIdx: 0,
    });
    g.add(beam);

    const guard = new THREE.Mesh(new THREE.BoxGeometry(2.75, 0.46, 0.24), dark);
    guard.position.set(0, 0.62, dir * 10.28);
    tagInspectPart(guard, {
      id: `wap7_cattle_guard_${dir < 0 ? 'front' : 'rear'}`,
      name: 'Steel Rail & Cattle Guard',
      category: 'UNDERBODY',
      description: 'Mounted ahead of leading axles to deflect trackside debris safely off broad-gauge rails.',
      focusRadius: 3.4,
      focusDir: [0.48, 0.14, dir * 0.86],
      coachIdx: 0,
    });
    g.add(guard);

    for (const bx of [-0.94, 0.94]) {
      const buf = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.46, 12), steel);
      buf.rotation.x = Math.PI / 2;
      buf.position.set(bx, 1.15, dir * 10.48);
      tagInspectPart(buf, {
        id: `wap7_buffer_${dir < 0 ? 'front' : 'rear'}_${bx < 0 ? 'L' : 'R'}`,
        name: 'Hydraulic Side Buffer Assembly',
        category: 'UNDERBODY',
        description: 'High-capacity helical-spring/elastomeric buffer absorbing longitudinal buffing forces.',
        focusRadius: 2.8,
        focusDir: [bx < 0 ? -0.52 : 0.52, 0.24, dir * 0.82],
        coachIdx: 0,
      });
      g.add(buf);
    }
    const coupler = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.42), dark);
    coupler.position.set(0, 1.08, dir * 10.45);
    tagInspectPart(coupler, {
      id: `wap7_coupler_${dir < 0 ? 'front' : 'rear'}`,
      name: 'CBC / Transition Screw Coupler',
      category: 'UNDERBODY',
      description: 'AAR H-Type / transition center buffer coupler transmitting 2,600 kN drawbar pull.',
      focusRadius: 2.6,
      focusDir: [0.46, 0.2, dir * 0.86],
      coachIdx: 0,
    });
    g.add(coupler);
  }

  // Underframe chassis + transformer/battery boxes + air reservoirs
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.52, 20.4), dark);
  chassis.position.y = 1.05; chassis.castShadow = true;
  tagInspectPart(chassis, {
    id: 'wap7_underframe',
    name: 'Locomotive Underframe Chassis',
    category: 'UNDERBODY',
    description: 'Box-girder steel underframe carrying transformer, traction converters & bogie pivot pins.',
    focusRadius: 7.5,
    focusDir: [0.92, 0.12, -0.35],
    coachIdx: 0,
  });
  g.add(chassis);
  const underBox = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.66, 5.4), dark);
  underBox.position.set(0, 0.62, 0);
  tagInspectPart(underBox, {
    id: 'wap7_transformer',
    name: 'Main Traction Transformer & Battery Bank',
    category: 'UNDERBODY',
    description: '6,531 kVA oil-cooled 25kV step-down transformer, 110V DC battery bank & MR air reservoirs.',
    focusRadius: 4.5,
    focusDir: [0.94, 0.14, 0.3],
    coachIdx: 0,
  });
  g.add(underBox);

  // Twin Co-Co Fabricated Bogies (6 axles = 12 exposed flanged steel wheels below bolster frame)
  for (const bz of [-5.8, 5.8]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.42, 4.5), dark);
    bogie.position.set(0, 0.74, bz); bogie.castShadow = true;
    tagInspectPart(bogie, {
      id: `wap7_bogie_${bz < 0 ? 'front' : 'rear'}`,
      name: `Co-Co Flexicoil Bogie (${bz < 0 ? 'Front' : 'Rear'})`,
      category: 'UNDERBODY',
      description: '3-axle nose-suspended/frame-mounted AC traction bogie with yaw dampers & primary coil springs.',
      focusRadius: 4.2,
      focusDir: [0.92, 0.22, bz < 0 ? -0.32 : 0.32],
      coachIdx: 0,
    });
    g.add(bogie);
    for (const wz of [-1.45, 0, 1.45]) {
      for (const wx of [-0.95, 0.95]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 14), steel);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.46, bz + wz);
        tagInspectPart(w, {
          id: `wap7_wheel_${bz < 0 ? 'F' : 'R'}_${wz}_${wx < 0 ? 'L' : 'R'}`,
          name: '1,092mm Forged Steel Flanged Wheel',
          category: 'UNDERBODY',
          description: 'Broad-gauge 1,676mm wheelset driven by 850 kW 3-phase asynchronous traction motor.',
          focusRadius: 2.3,
          focusDir: [wx < 0 ? -0.94 : 0.94, 0.24, 0.22],
          coachIdx: 0,
        });
        g.add(w);
      }
    }
  }

  // Roof High-Voltage Busbar, Ceramic Insulators & Twin Yellow-Gold Articulated Pantographs (Image 1!)
  const insMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.4 });
  const pantoYellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.35 });
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 11.5, 8), redMat);
  bus.rotation.x = Math.PI / 2;
  bus.position.set(0, 4.28, 0);
  tagInspectPart(bus, {
    id: 'wap7_roof_busbar',
    name: '25kV Roof Busbar & VCB Switchgear',
    category: 'ROOF',
    description: 'High-voltage 25kV AC copper bus connecting both pantographs through Vacuum Circuit Breaker.',
    focusRadius: 4.5,
    focusDir: [0.65, 0.65, -0.35],
    coachIdx: 0,
  });
  g.add(bus);
  for (const iz of [-6.0, -3.0, 0, 3.0, 6.0]) {
    const ins = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.28, 8), insMat);
    ins.position.set(0, 4.14, iz);
    tagInspectPart(ins, {
      id: `wap7_insulator_${iz}`,
      name: '25kV Porcelain Support Insulator',
      category: 'ROOF',
      description: 'Creepage-ribbed glazed ceramic insulator isolating 25kV roof equipment from grounded body.',
      focusRadius: 2.4,
      focusDir: [0.7, 0.62, 0.34],
      coachIdx: 0,
    });
    g.add(ins);
  }
  for (const pz of [-5.0, 5.0]) {
    const raised = pz > 0; // rear pantograph raised touching OHE wire at y=5.4
    const pantoGroup = new THREE.Group();
    tagInspectPart(pantoGroup, {
      id: `wap7_pantograph_${raised ? 'rear_raised' : 'front_folded'}`,
      name: `25kV AM-92 Pantograph (${raised ? 'Raised · Contact' : 'Lowered · Standby'})`,
      category: 'ROOF',
      description: raised
        ? 'Active rear pantograph maintaining 7 kgf upward pressure against 25kV AC overhead catenary wire.'
        : 'Leading standby high-reach pantograph folded cleanly onto roof rubber stops.',
      focusRadius: 3.4,
      focusDir: [0.68, 0.45, raised ? 0.58 : -0.58],
      coachIdx: 0,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 1.8), redMat);
    base.position.set(0, 4.12, pz);
    pantoGroup.add(base);
    if (raised) {
      const lowerArm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.95, 0.09), pantoYellow);
      lowerArm.position.set(0, 4.5, pz - 0.35);
      lowerArm.rotation.x = -0.58;
      const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 0.08), pantoYellow);
      upperArm.position.set(0, 5.08, pz - 0.3);
      upperArm.rotation.x = 0.62;
      const panHead = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.35), steel);
      panHead.position.set(0, 5.38, pz);
      pantoGroup.add(lowerArm, upperArm, panHead);
    } else {
      const folded = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 1.3), pantoYellow);
      folded.position.set(0, 4.26, pz);
      pantoGroup.add(folded);
    }
    g.add(pantoGroup);
  }

  g.add(makeContactShadow(4.8, 22.8, 0));
  return g;
}

function buildCoachRoofCrownMesh(roofMat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(1.51, 1.51, 22.74, 16, 1, false, -Math.PI / 2, Math.PI);
  // Orient cylinder length along Z and dome bulge upward (+Y) before scaling roof arch height
  geo.rotateX(-Math.PI / 2);
  geo.scale(1, 0.18, 1);
  geo.computeVertexNormals();
  const crown = new THREE.Mesh(geo, roofMat);
  crown.position.y = 3.85;
  crown.castShadow = true;
  crown.receiveShadow = true;
  return crown;
}

/**
 * Real Indian Railways LHB / ICF Passenger Coach (23.2m) with corrugated roof,
 * roof AC units, flush tinted windows, recessed end doors, FIAT bogies, and tight vestibule.
 */
export function buildRealCoachMesh(livery: CoachLivery = 'LHB_RED'): THREE.Group {
  const g = new THREE.Group();

  const sideTex = makeTex(1024, 256, (c) => {
    const isBlue = livery === 'ICF_BLUE';
    const isShatabdi = livery === 'SHATABDI';
    const bodyCol = isBlue ? '#1e40af' : isShatabdi ? '#1d4ed8' : '#b91c1c';
    const bandCol = isBlue ? '#e2e8f0' : isShatabdi ? '#fef3c7' : '#cbd5e1';

    // Upper & lower livery bands
    c.fillStyle = isShatabdi ? '#e0f2fe' : isBlue ? '#1e40af' : '#cbd5e1';
    c.fillRect(0, 0, 1024, 62);
    c.fillStyle = isShatabdi ? '#1d4ed8' : '#334155';
    c.fillRect(0, 62, 1024, 72); // dark window ribbon
    c.fillStyle = bandCol;
    c.fillRect(0, 134, 1024, 18);
    c.fillStyle = bodyCol;
    c.fillRect(0, 152, 1024, 82);
    c.fillStyle = '#0f172a';
    c.fillRect(0, 234, 1024, 22);

    // End passenger entry doors with grab handles & destination board
    for (const dx of [18, 948]) {
      c.fillStyle = isBlue ? '#1e3a8a' : '#7f1d1d';
      c.fillRect(dx, 24, 56, 206);
      c.strokeStyle = '#e2e8f0'; c.lineWidth = 2; c.strokeRect(dx, 24, 56, 206);
      c.fillStyle = '#0b1220'; c.fillRect(dx + 14, 48, 28, 46);
    }

    // 10 Individual framed passenger windows with reflections & AC glass tint
    for (let i = 0; i < 10; i++) {
      const wx = 104 + i * 82;
      c.fillStyle = '#09111e';
      c.fillRect(wx, 66, 66, 62);
      const wg = c.createLinearGradient(wx, 66, wx + 66, 128);
      wg.addColorStop(0, 'rgba(147,197,253,0.28)');
      wg.addColorStop(0.5, 'rgba(30,58,138,0.12)');
      wg.addColorStop(1, 'rgba(255,255,255,0.18)');
      c.fillStyle = wg;
      c.fillRect(wx + 3, 69, 60, 56);
      c.strokeStyle = '#94a3b8'; c.lineWidth = 2; c.strokeRect(wx, 66, 66, 62);
    }

    // Destination board & Indian Railways stencil
    c.fillStyle = '#fef08a'; c.fillRect(422, 154, 180, 22);
    c.fillStyle = '#0f172a'; c.font = 'bold 12px sans-serif'; c.textAlign = 'center';
    c.fillText('12497 SHANE PUNJAB EXP', 512, 169);
    c.fillStyle = '#ffffff'; c.font = 'bold 18px sans-serif';
    c.fillText('INDIAN RAILWAYS', 512, 210);
  });

  const endTex = makeTex(256, 256, (c) => {
    c.fillStyle = livery === 'ICF_BLUE' ? '#1e40af' : '#991b1b';
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = '#0f172a';
    c.fillRect(88, 36, 80, 204); // rubber vestibule face
    c.strokeStyle = '#475569'; c.lineWidth = 4;
    c.strokeRect(88, 36, 80, 204);
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.78, metalness: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: livery === 'ICF_BLUE' ? 0x64748b : 0x94a3b8, roughness: 0.52, metalness: 0.35 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.36, metalness: 0.22 });
  const endMat = new THREE.MeshStandardMaterial({ map: endTex, roughness: 0.6 });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.04, 2.75, 22.8),
    [sideMat, sideMat, roofMat, dark, endMat, endMat],
  );
  body.position.y = 2.48;
  body.castShadow = true; body.receiveShadow = true;
  tagInspectPart(body, {
    id: `coach_body_${livery}`,
    name: `${livery === 'SHATABDI' ? 'Shatabdi' : livery === 'ICF_BLUE' ? 'ICF' : 'LHB'} Passenger Coach Shell & Windows`,
    category: 'COACH',
    description: '23.54m stainless-steel LHB shell with flush polycarbonate windows, sliding vestibule doors & destination board.',
    focusRadius: 12.5,
    focusDir: [0.9, 0.24, -0.35],
  });
  g.add(body);

  // Rounded roof crown & twin RMPU AC pods
  g.add(buildCoachRoofCrownMesh(roofMat));
  for (const az of [-6.4, 6.4]) {
    const rmpu = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 2.4), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5 }));
    rmpu.position.set(0, 4.16, az);
    tagInspectPart(rmpu, {
      id: `coach_rmpu_${az < 0 ? 'F' : 'R'}`,
      name: 'Roof-Mounted Package AC (RMPU)',
      category: 'ROOF',
      description: 'Twin 7-ton HVAC rooftop climate module delivering filtered airflow along the saloon duct.',
      focusRadius: 3.8,
      focusDir: [0.68, 0.65, 0.32],
    });
    g.add(rmpu);
  }

  // Underframe equipment & FIAT 2-axle bogies with 8 flanged wheels
  const under = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.52, 9.5), dark);
  under.position.set(0, 0.88, 0);
  tagInspectPart(under, {
    id: 'coach_underbody_tanks',
    name: 'Underframe Water, Bio-Toilet & Air Brake Tanks',
    category: 'UNDERBODY',
    description: 'Stainless pressurized water tanks, distributor brake valve manifold & battery inverter cradle.',
    focusRadius: 5.5,
    focusDir: [0.94, 0.14, 0.28],
  });
  g.add(under);
  for (const bz of [-7.6, 7.6]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.38, 3.4), dark);
    bogie.position.set(0, 0.72, bz); bogie.castShadow = true;
    tagInspectPart(bogie, {
      id: `coach_fiat_bogie_${bz < 0 ? 'F' : 'R'}`,
      name: `FIAT High-Speed Coach Bogie (${bz < 0 ? 'Leading' : 'Trailing'})`,
      category: 'UNDERBODY',
      description: 'Eurofima-derived Y-frame FIAT bogie rated for 160 km/h with coil springs, yaw dampers & brake calipers.',
      focusRadius: 3.8,
      focusDir: [0.92, 0.22, bz < 0 ? -0.3 : 0.3],
    });
    g.add(bogie);
    for (const wz of [-1.05, 1.05]) {
      for (const wx of [-0.95, 0.95]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.16, 12), steel);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(wx, 0.45, bz + wz);
        tagInspectPart(wh, {
          id: `coach_wheel_${bz < 0 ? 'F' : 'R'}_${wz}_${wx < 0 ? 'L' : 'R'}`,
          name: '915mm Disk-Braked Coach Wheelset',
          category: 'UNDERBODY',
          description: 'Solid forged steel coach wheel fitted with axle-mounted brake discs & WSP speed sensors.',
          focusRadius: 2.2,
          focusDir: [wx < 0 ? -0.94 : 0.94, 0.22, 0.25],
        });
        g.add(wh);
      }
    }
  }

  // Compact vestibule diaphragm between coaches (only extends 0.35m from ends — never bulky)
  const vest = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.15, 23.45), dark);
  vest.position.set(0, 2.25, 0);
  tagInspectPart(vest, {
    id: 'coach_vestibule_coupler',
    name: 'Flexible Vestibule Gangway & CBC Coupler',
    category: 'COACH',
    description: 'Weather-sealed rubber inter-coach passenger corridor above an anti-climbing Center Buffer Coupler.',
    focusRadius: 3.5,
    focusDir: [0.75, 0.22, 0.62],
  });
  g.add(vest);

  g.add(makeContactShadow(4.6, 23.2, 0));
  return g;
}

/**
 * Silver-grey + crimson LHB EOG Power / Generator Car (SLR/EOG) coupled directly behind WAP-7 (Image 1).
 */
export function buildLhbGeneratorCarMesh(): THREE.Group {
  const g = new THREE.Group();
  const sideTex = makeTex(1024, 256, (c) => {
    c.fillStyle = '#cbd5e1'; c.fillRect(0, 0, 1024, 165);
    c.fillStyle = '#b91c1c'; c.fillRect(0, 165, 1024, 52);
    c.fillStyle = '#94a3b8'; c.fillRect(0, 217, 1024, 20);
    c.fillStyle = '#0f172a'; c.fillRect(0, 237, 1024, 19);
    // Generator radiator louvers + wide luggage roller doors + guard cabin window
    for (const gx of [160, 290, 560, 690]) {
      c.fillStyle = '#94a3b8'; c.fillRect(gx, 36, 95, 98);
      c.fillStyle = '#1e293b';
      for (let y = 44; y < 128; y += 9) c.fillRect(gx + 6, y, 83, 4);
    }
    c.fillStyle = '#64748b'; c.fillRect(420, 32, 104, 175); // luggage sliding door
    c.strokeStyle = '#334155'; c.lineWidth = 3; c.strokeRect(420, 32, 104, 175);
    for (const wx of [48, 916]) {
      c.fillStyle = '#0f172a'; c.fillRect(wx, 48, 58, 54);
      c.strokeStyle = '#475569'; c.lineWidth = 2; c.strokeRect(wx, 48, 58, 54);
    }
    c.fillStyle = '#1e293b'; c.font = 'bold 20px sans-serif'; c.textAlign = 'center';
    c.fillText('EOG POWER CAR  •  INDIAN RAILWAYS', 512, 24);
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x161d29, roughness: 0.78, metalness: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.7 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.52, metalness: 0.35 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.38, metalness: 0.25 });
  const endMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.6 });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.04, 2.75, 22.8),
    [sideMat, sideMat, roofMat, dark, endMat, endMat],
  );
  body.position.y = 2.48;
  body.castShadow = true; body.receiveShadow = true;
  tagInspectPart(body, {
    id: 'eog_power_car_body',
    name: 'LHB EOG Power & Guard Car',
    category: 'COACH',
    description: 'Head-on-generation twin 500 kVA diesel alternator power car & Train Manager brake van.',
    focusRadius: 12.5,
    focusDir: [0.9, 0.24, -0.35],
  });
  g.add(body);

  g.add(buildCoachRoofCrownMesh(roofMat));
  for (const rz of [-5.4, 5.4]) {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.14, 2.1), dark);
    rad.position.set(0, 4.14, rz);
    tagInspectPart(rad, {
      id: `eog_radiator_${rz < 0 ? 'F' : 'R'}`,
      name: 'Generator Exhaust & Roof Cooling Louvers',
      category: 'ROOF',
      description: 'Exhaust silencer stack & cooling fan louvers for onboard 750V 3-phase train supply.',
      focusRadius: 3.8,
      focusDir: [0.68, 0.65, 0.32],
    });
    g.add(rad);
  }

  for (const bz of [-7.6, 7.6]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.38, 3.4), dark);
    bogie.position.set(0, 0.72, bz); bogie.castShadow = true;
    tagInspectPart(bogie, {
      id: `eog_bogie_${bz < 0 ? 'F' : 'R'}`,
      name: 'FIAT Generator Car Bogie',
      category: 'UNDERBODY',
      description: 'Heavy-duty FIAT bogie supporting diesel generator sets & guard compartment.',
      focusRadius: 3.8,
      focusDir: [0.92, 0.22, bz < 0 ? -0.3 : 0.3],
    });
    g.add(bogie);
    for (const wz of [-1.05, 1.05]) {
      for (const wx of [-0.95, 0.95]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.16, 12), steel);
        wh.rotation.z = Math.PI / 2; wh.position.set(wx, 0.45, bz + wz);
        tagInspectPart(wh, {
          id: `eog_wheel_${bz < 0 ? 'F' : 'R'}_${wz}_${wx < 0 ? 'L' : 'R'}`,
          name: '915mm Disk-Braked Wheelset',
          category: 'UNDERBODY',
          description: 'Broad-gauge forged wheelset with disc brakes.',
          focusRadius: 2.2,
          focusDir: [wx < 0 ? -0.94 : 0.94, 0.22, 0.25],
        });
        g.add(wh);
      }
    }
  }
  const vest = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.15, 23.45), dark);
  vest.position.set(0, 2.25, 0);
  tagInspectPart(vest, {
    id: 'eog_vestibule',
    name: 'Inter-Coach Vestibule & Coupler',
    category: 'COACH',
    description: 'Gangway connection and CBC coupler between power car and passenger coaches.',
    focusRadius: 3.5,
    focusDir: [0.75, 0.22, 0.62],
  });
  g.add(vest, makeContactShadow(4.6, 23.2, 0));
  return g;
}

/** High-detail textured Red/Yellow WAP-4 electric locomotive matching Screenshot 2 (left). */
export function buildWap4Mesh(): THREE.Group {
  const g = new THREE.Group();
  const frontTex = makeTex(512, 512, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#c81e1e');
    grad.addColorStop(0.7, '#b91c1c');
    grad.addColorStop(1, '#7f1d1d');
    c.fillStyle = grad;
    c.fillRect(0, 0, 512, 512);

    // Golden-yellow waist band & nose trim
    c.fillStyle = '#facc15';
    c.fillRect(0, 315, 512, 46);
    c.fillRect(0, 440, 512, 18);

    // Twin windshields with dark rubber frames & protective wire grilles
    for (const wx of [75, 285]) {
      c.fillStyle = '#111827'; c.fillRect(wx - 8, 92, 168, 128);
      const gg = c.createLinearGradient(0, 100, 0, 210);
      gg.addColorStop(0, '#334155'); gg.addColorStop(0.5, '#0f172a'); gg.addColorStop(1, '#1e293b');
      c.fillStyle = gg; c.fillRect(wx, 100, 152, 112);
      // Protective wire mesh lines
      c.strokeStyle = 'rgba(203,213,225,0.22)'; c.lineWidth = 2;
      for (let gx = wx; gx <= wx + 152; gx += 19) { c.beginPath(); c.moveTo(gx, 100); c.lineTo(gx, 212); c.stroke(); }
      for (let gy = 100; gy <= 212; gy += 22) { c.beginPath(); c.moveTo(wx, gy); c.lineTo(wx + 152, gy); c.stroke(); }
      // Wiper blade
      c.strokeStyle = '#090d16'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(wx + 76, 212); c.lineTo(wx + 115, 118); c.stroke();
    }

    // Upper destination/number stencil & Indian flag
    c.fillStyle = '#fef08a'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
    c.fillText('WAP-4   22642', 256, 260);
    drawIndianFlag(c, 58, 250, 54, 34);

    // Twin circular headlamps & red marker lights
    for (const lx of [108, 404]) {
      c.fillStyle = '#1f2937'; c.beginPath(); c.arc(lx, 396, 26, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fef9c3'; c.beginPath(); c.arc(lx, 396, 18, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ef4444'; c.beginPath(); c.arc(lx + (lx < 256 ? 60 : -60), 400, 9, 0, Math.PI * 2); c.fill();
    }
    // Panel seam lines
    c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 3;
    c.strokeRect(12, 12, 488, 488);
  });

  const sideTex = makeTex(1024, 256, (c) => {
    c.fillStyle = '#b91c1c';
    c.fillRect(0, 0, 1024, 256);
    c.fillStyle = '#facc15';
    c.fillRect(0, 168, 1024, 26);
    // Corrugated ribs & louvered vents
    c.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 20; x < 1000; x += 28) c.fillRect(x, 22, 4, 140);
    for (const lx of [190, 340, 490, 640, 790]) {
      c.fillStyle = '#7f1d1d'; c.fillRect(lx, 44, 90, 88);
      c.fillStyle = '#1e293b';
      for (let vy = 50; vy < 128; vy += 10) c.fillRect(lx + 6, vy, 78, 5);
    }
    // Cab side windows
    for (const cx of [38, 926]) {
      c.fillStyle = '#0f172a'; c.fillRect(cx, 44, 62, 66);
      c.strokeStyle = '#e2e8f0'; c.lineWidth = 3; c.strokeRect(cx, 44, 62, 66);
    }
    c.fillStyle = '#fef08a'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center';
    c.fillText('INDIAN RAILWAYS  •  WAP-4', 512, 226);
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.65, metalness: 0.35 });
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.42, metalness: 0.18 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.44, metalness: 0.18 });

  const bodyMats = [sideMat, sideMat, roofMat, dark, frontMat, frontMat];
  const body = new THREE.Mesh(new THREE.BoxGeometry(3.08, 2.75, 19.6), bodyMats);
  body.position.y = 2.62;
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // Underframe, Co-Co bogies, wheels, cowcatcher & buffers
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.12, 0.55, 20.6), dark);
  chassis.position.y = 1.05; chassis.castShadow = true;
  g.add(chassis);
  for (const bz of [-6.0, 6.0]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.55, 4.4), dark);
    bogie.position.set(0, 0.62, bz); bogie.castShadow = true;
    g.add(bogie);
    for (const wz of [-1.4, 0, 1.4]) {
      for (const wx of [-0.95, 0.95]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 12), steel);
        wh.rotation.z = Math.PI / 2;
        wh.position.set(wx, 0.46, bz + wz);
        g.add(wh);
      }
    }
  }
  for (const cz of [-10.35, 10.35]) {
    const cg = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 0.25), dark);
    cg.position.set(0, 0.62, cz);
    g.add(cg);
    for (const bx of [-0.9, 0.9]) {
      const buf = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 10), steel);
      buf.rotation.x = Math.PI / 2;
      buf.position.set(bx, 1.05, cz + Math.sign(cz) * 0.25);
      g.add(buf);
    }
  }

  // Twin Roof Pantographs & Insulator Busbar
  const pantoMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45, metalness: 0.4 });
  for (const pz of [-5.2, 5.2]) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.26, 2.0), pantoMat);
    base.position.set(0, 4.12, pz);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.1, 1.1), steel);
    arm.position.set(0, pz < 0 ? 4.8 : 4.35, pz);
    g.add(base, arm);
  }
  g.add(makeContactShadow(4.8, 22.5, 0));
  return g;
}

/** High-detail textured WDP-4D yellow/blue diesel locomotive matching Screenshot 2 (center). */
export function buildWdp4dMesh(): THREE.Group {
  const g = new THREE.Group();

  const frontTex = makeTex(512, 512, (c) => {
    c.fillStyle = '#eab308';
    c.fillRect(0, 0, 512, 330);
    c.fillStyle = '#1e40af';
    c.fillRect(0, 330, 512, 182);
    c.fillStyle = '#facc15';
    c.fillRect(0, 322, 512, 14);

    // Twin cab windshields with wipers & dark rubber frames
    for (const wx of [62, 274]) {
      c.fillStyle = '#0f172a'; c.fillRect(wx - 8, 86, 186, 134);
      const gg = c.createLinearGradient(0, 94, 0, 212);
      gg.addColorStop(0, '#334155'); gg.addColorStop(1, '#0b1220');
      c.fillStyle = gg; c.fillRect(wx, 94, 170, 118);
      c.strokeStyle = '#111827'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(wx + 85, 212); c.lineTo(wx + 128, 112); c.stroke();
    }

    // Center marker lamps + Indian flag + WDP-4D stencil
    drawIndianFlag(c, 220, 286, 72, 42);
    c.fillStyle = '#fef08a'; c.font = 'bold 30px sans-serif'; c.textAlign = 'center';
    c.fillText('WDP-4D', 120, 385);
    c.fillText('40218', 392, 385);

    for (const lx of [100, 412]) {
      c.fillStyle = '#111827'; c.beginPath(); c.arc(lx, 442, 24, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#fef9c3'; c.beginPath(); c.arc(lx, 442, 16, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 3;
    c.strokeRect(10, 10, 492, 492);
  });

  const sideTex = makeTex(1024, 256, (c) => {
    c.fillStyle = '#eab308';
    c.fillRect(0, 0, 1024, 165);
    c.fillStyle = '#1e40af';
    c.fillRect(0, 165, 1024, 91);
    c.fillStyle = '#fef08a';
    c.fillRect(0, 158, 1024, 10);
    // Bolted engine room doors & dark exhaust grilles
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2;
    for (let x = 110; x < 920; x += 58) c.strokeRect(x, 26, 52, 128);
    for (const gx of [210, 420, 630]) {
      c.fillStyle = '#1e293b'; c.fillRect(gx, 36, 95, 62);
    }
    c.fillStyle = '#0f172a'; c.fillRect(36, 36, 60, 64);
    c.fillStyle = '#ffffff'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center';
    c.fillText('INDIAN RAILWAYS  •  WDP-4D', 512, 220);
  });

  const dark = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.45 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.75 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.5 });
  const frontMat = new THREE.MeshStandardMaterial({ map: frontTex, roughness: 0.42, metalness: 0.16 });
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.44, metalness: 0.16 });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(3.04, 2.65, 20.6),
    [sideMat, sideMat, roofMat, dark, frontMat, frontMat],
  );
  body.position.y = 2.55;
  body.castShadow = true; body.receiveShadow = true;
  g.add(body);

  // Radiator hood + roof fans
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.3, 14.5), dark);
  hood.position.set(0, 3.98, 1.2); hood.castShadow = true;
  g.add(hood);
  for (const fz of [-3.5, 0.5, 4.5]) {
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.68, 0.16, 14), steel);
    fan.position.set(0, 4.18, fz);
    g.add(fan);
  }

  // Underframe, fuel tank, Co-Co bogies, wheels & buffers
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(3.08, 0.48, 21.4), dark);
  chassis.position.y = 1.05; chassis.castShadow = true;
  g.add(chassis);
  const tank = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.68, 7.2), dark);
  tank.position.set(0, 0.65, 0);
  g.add(tank);
  for (const bz of [-6.4, 6.4]) {
    const bogie = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.52, 4.4), dark);
    bogie.position.set(0, 0.62, bz); bogie.castShadow = true;
    g.add(bogie);
    for (const wz of [-1.45, 0, 1.45]) {
      for (const wx of [-0.95, 0.95]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.18, 12), steel);
        w.rotation.z = Math.PI / 2;
        w.position.set(wx, 0.46, bz + wz);
        g.add(w);
      }
    }
  }
  for (const cz of [-10.7, 10.7]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.06, 0.36, 0.25), new THREE.MeshStandardMaterial({ color: 0xdc2626 }));
    beam.position.set(0, 1.15, cz);
    g.add(beam);
    for (const bx of [-0.92, 0.92]) {
      const buf = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.45, 10), steel);
      buf.rotation.x = Math.PI / 2;
      buf.position.set(bx, 1.15, cz + Math.sign(cz) * 0.25);
      g.add(buf);
    }
  }
  g.add(makeContactShadow(4.8, 23.0, 0));
  return g;
}
