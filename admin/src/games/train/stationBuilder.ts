import * as THREE from 'three';
import { buildStationNpcs, type PassengerCrowdVisualState } from './npcBuilder';
import { stationNames } from './stationNames';
import { loadStationPropModels } from './trainModels';
import { buildIndianVehicle, type VehicleHandles } from './world/roadTrafficSystem';
import { evalHermite } from './world/trackNetwork';
import { createRealisticTreeLibrary, type TreeSpecies } from './world/realisticTrees';

/** Local frame: station group origin = loco stop point. Center mainline x=0 (UP) & x=6.5 (DN), side platforms & loops on both sides. */
const PLAT_X = -5.25;
const PLAT_W = 7.4;
const PLAT_TOP = 1.125;
const Z0 = -70;
const Z1 = 290;
const LEN = Z1 - Z0;
const ZC = (Z0 + Z1) / 2;
const EDGE_X = PLAT_X + PLAT_W / 2; // -1.55 (faces player track x=0)

const DEVA = '"Noto Sans Devanagari","Kohinoor Devanagari","Devanagari Sangam MN","Mangal","Nirmala UI",sans-serif';
const GURM = '"Noto Sans Gurmukhi","Gurmukhi Sangam MN","Raavi","Nirmala UI",sans-serif';
const LATIN = '"Helvetica Neue",Arial,sans-serif';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function concreteTex(repeat: [number, number]) {
  const r = rng(7);
  return canvasTex(256, 256, (c) => {
    c.fillStyle = '#9ea3a9';
    c.fillRect(0, 0, 256, 256);
    // Soft weathered concrete blotches & subtle oil/rain patina (Screenshot 4)
    for (let i = 0; i < 42; i++) {
      const gx = r() * 256;
      const gy = r() * 256;
      const gr = 14 + r() * 34;
      const grad = c.createRadialGradient(gx, gy, 2, gx, gy, gr);
      const dark = r() > 0.42;
      grad.addColorStop(0, dark ? 'rgba(55,60,68,0.16)' : 'rgba(225,228,232,0.12)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = grad;
      c.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (let i = 0; i < 4200; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      c.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
    }
    c.strokeStyle = 'rgba(65,70,78,0.48)';
    c.lineWidth = 2;
    c.strokeRect(0, 0, 256, 256);
    c.strokeStyle = 'rgba(65,70,78,0.22)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(128, 0); c.lineTo(128, 256); c.moveTo(0, 128); c.lineTo(256, 128);
    c.stroke();
  }, repeat);
}

function redApronTex(repeat: [number, number]) {
  const r = rng(29);
  return canvasTex(128, 128, (c) => {
    c.fillStyle = '#9e3028';
    c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1600; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(220,90,75,0.12)' : 'rgba(45,10,8,0.16)';
      c.fillRect(r() * 128, r() * 128, 2, 2);
    }
    c.strokeStyle = 'rgba(65,16,12,0.45)';
    c.lineWidth = 2;
    for (let y = 0; y < 128; y += 32) {
      c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke();
    }
    for (let x = 0; x < 128; x += 32) {
      c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 128); c.stroke();
    }
  }, repeat);
}

function tactileTex(repeat: [number, number]) {
  return canvasTex(64, 64, (c) => {
    c.fillStyle = '#f2c10f';
    c.fillRect(0, 0, 64, 64);
    for (let y = 8; y < 64; y += 16) {
      for (let x = 8; x < 64; x += 16) {
        c.fillStyle = '#c99700';
        c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ffe27a';
        c.beginPath(); c.arc(x - 1, y - 1, 2.4, 0, Math.PI * 2); c.fill();
      }
    }
  }, repeat);
}

function platformWallTex(repeat: [number, number]) {
  const r = rng(11);
  return canvasTex(256, 128, (c) => {
    c.fillStyle = '#8a7f76';
    c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#f2f2ee';
    c.fillRect(0, 0, 256, 14);
    for (let y = 14; y < 128; y += 16) {
      for (let x = ((y / 16) % 2) * 32; x < 256; x += 64) {
        c.fillStyle = `rgb(${130 + r() * 25},${95 + r() * 20},${80 + r() * 15})`;
        c.fillRect(x + 1, y + 1, 62, 14);
      }
    }
  }, repeat);
}

function roofTex(repeat: [number, number]) {
  return canvasTex(128, 64, (c) => {
    c.fillStyle = '#6f7a86';
    c.fillRect(0, 0, 128, 64);
    for (let x = 0; x < 128; x += 16) {
      const g = c.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#59636e'); g.addColorStop(0.5, '#8d98a5'); g.addColorStop(1, '#59636e');
      c.fillStyle = g;
      c.fillRect(x, 0, 16, 64);
    }
  }, repeat);
}

function facadeTex(repeat: [number, number]) {
  return canvasTex(256, 224, (c) => {
    c.fillStyle = '#d9c9a3';
    c.fillRect(0, 0, 256, 224);
    c.fillStyle = '#a5472f';
    c.fillRect(0, 0, 256, 26);
    c.fillRect(0, 198, 256, 26);
    c.fillStyle = '#efe3c4';
    c.fillRect(0, 26, 256, 8);
    for (const x of [24, 144]) {
      for (const [y, h] of [[48, 56], [128, 56]] as const) {
        c.fillStyle = '#7b5a3a';
        c.fillRect(x - 4, y - 4, 88, h + 8);
        const g = c.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, '#9fc3dc'); g.addColorStop(1, '#46657c');
        c.fillStyle = g;
        c.fillRect(x, y, 80, h);
        c.fillStyle = '#7b5a3a';
        c.fillRect(x + 38, y, 4, h);
        c.fillRect(x, y + h / 2 - 2, 80, 4);
      }
    }
  }, repeat);
}

export interface StationBoardInfo {
  name: string;
  platform: number;
  platformCount: number;
}

function boardTex(code: string, platformLabel?: string, nameOverride?: string): THREE.CanvasTexture {
  const known = stationNames[code];
  const n = known ?? { en: (nameOverride ?? code).toUpperCase(), hi: '', pa: '' };
  return canvasTex(1024, 288, (c) => {
    c.fillStyle = '#f7d117';
    c.fillRect(0, 0, 1024, 288);
    c.strokeStyle = '#141414';
    c.lineWidth = 14;
    c.strokeRect(10, 10, 1004, 268);
    c.fillStyle = '#141414';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (platformLabel) {
      c.font = `bold 84px ${LATIN}`;
      c.fillText(platformLabel, 512, 150);
      return;
    }
    if (!n.hi && !n.pa) {
      // regional-language spellings are only available for stations in stationNames.ts
      const size = n.en.length > 16 ? 76 : 100;
      c.font = `800 ${size}px ${LATIN}`;
      c.fillText(n.en, 512, 130);
      c.font = `600 40px ${LATIN}`;
      c.fillText(code, 512, 232);
      return;
    }
    c.font = `700 70px ${DEVA}`;
    c.fillText(n.hi, 512, 62);
    c.font = `800 92px ${LATIN}`;
    c.fillText(n.en, 512, 150);
    c.font = `700 66px ${GURM}`;
    c.fillText(n.pa, 512, 232);
  });
}

function labelTex(lines: Array<[string, string, number]>, bg: string, fg: string, w = 512, h = 192) {
  return canvasTex(w, h, (c) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.fillStyle = fg;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const step = h / (lines.length + 1);
    lines.forEach(([txt, font, size], i) => {
      c.font = `700 ${size}px ${font}`;
      c.fillText(txt, w / 2, step * (i + 1));
    });
  });
}

function clockTex() {
  return canvasTex(256, 256, (c) => {
    c.fillStyle = '#10151c';
    c.beginPath(); c.arc(128, 128, 124, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f5f5f0';
    c.beginPath(); c.arc(128, 128, 110, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#111';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.lineWidth = i % 3 === 0 ? 8 : 4;
      c.beginPath();
      c.moveTo(128 + Math.sin(a) * 92, 128 - Math.cos(a) * 92);
      c.lineTo(128 + Math.sin(a) * 106, 128 - Math.cos(a) * 106);
      c.stroke();
    }
    c.lineWidth = 9; c.lineCap = 'round';
    c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(0.6) * 55, 128 - Math.cos(0.6) * 55); c.stroke();
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(128, 128); c.lineTo(128 + Math.sin(3.7) * 82, 128 - Math.cos(3.7) * 82); c.stroke();
  });
}

const std = (color: number, rough = 0.8, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

export interface YardModels {
  loco: THREE.Object3D;
  coach: THREE.Object3D;
  vbHead?: THREE.Object3D;
  vbTrailer?: THREE.Object3D;
  locos?: THREE.Object3D[];
  coaches?: THREE.Object3D[];
}

export interface StationRig {
  group: THREE.Group;
  setStation: (code: string, info?: StationBoardInfo) => void;
  /** rolling-stock models used for trains standing at the other platforms */
  setModels: (m: YardModels) => void;
  update: (dt: number, doorsOpen: boolean, darknessFactor?: number, crowd?: PassengerCrowdVisualState) => void;
  dispose: () => void;
}

export function buildStation(): StationRig {
  const g = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T): T => { disposables.push(o); return o; };
  const add = (m: THREE.Object3D) => { g.add(m); return m; };
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => {
    track(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // ---- platform deck (top = concrete slabs, track-side wall = brick coursing)
  const topTex = track(concreteTex([PLAT_W / 3, LEN / 3]));
  const wallTex = track(platformWallTex([LEN / 4, 1]));
  const sideMat = std(0x7a736c);
  const deckMats = [
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 }), sideMat,
    new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.92 }), sideMat, sideMat, sideMat,
  ];
  add(mesh(new THREE.BoxGeometry(PLAT_W, 1.15, LEN), deckMats, PLAT_X, 0.55, ZC));
  // tactile guiding strips + terracotta-red edge apron + coping on both east (PF 1) and west (PF 2) edges
  const redApronMat = new THREE.MeshStandardMaterial({ map: track(redApronTex([1, LEN / 1.4])), roughness: 0.88 });
  const tact = track(tactileTex([1, LEN / 0.5]));
  const apronE = mesh(new THREE.PlaneGeometry(0.95, LEN), redApronMat, EDGE_X - 0.55, PLAT_TOP + 0.002, ZC);
  apronE.rotation.x = -Math.PI / 2;
  add(apronE);
  const strip = mesh(new THREE.PlaneGeometry(0.36, LEN), new THREE.MeshStandardMaterial({ map: tact, roughness: 0.7 }), EDGE_X - 1.22, PLAT_TOP + 0.005, ZC);
  strip.rotation.x = -Math.PI / 2;
  add(strip);
  const WEST_EDGE_X = PLAT_X - PLAT_W / 2;
  const apronW = mesh(new THREE.PlaneGeometry(0.95, LEN), redApronMat, WEST_EDGE_X + 0.55, PLAT_TOP + 0.002, ZC);
  apronW.rotation.x = -Math.PI / 2;
  add(apronW);
  const stripW = mesh(new THREE.PlaneGeometry(0.36, LEN), new THREE.MeshStandardMaterial({ map: tact, roughness: 0.7 }), WEST_EDGE_X + 1.22, PLAT_TOP + 0.005, ZC);
  stripW.rotation.x = -Math.PI / 2;
  add(stripW);
  add(mesh(new THREE.BoxGeometry(0.1, 0.02, LEN), new THREE.MeshBasicMaterial({ color: 0xffffff }), EDGE_X - 1.46, PLAT_TOP + 0.01, ZC));
  add(mesh(new THREE.BoxGeometry(0.28, 0.1, LEN), std(0xb84a42, 0.7), EDGE_X - 0.05, PLAT_TOP, ZC));
  add(mesh(new THREE.BoxGeometry(0.28, 0.1, LEN), std(0xb84a42, 0.7), WEST_EDGE_X + 0.05, PLAT_TOP, ZC));

  // ---- canopy: twin-flange braced steel H-columns, sloped roof trusses, corrugated roof, tube lights
  const roofT = track(roofTex([6, LEN / 14]));
  const canopyLen = 300;
  const canopyC = 90;
  const roof = mesh(new THREE.BoxGeometry(7.4, 0.14, canopyLen), [std(0x4b5560), std(0x4b5560), new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.6, metalness: 0.3 }), std(0x3a424b), std(0x4b5560), std(0x4b5560)], PLAT_X - 0.4, 5.2, canopyC);
  roof.rotation.z = 0.05;
  add(roof);
  const fasciaMat = std(0xb8332b, 0.5);
  const fascia = mesh(new THREE.BoxGeometry(0.1, 0.5, canopyLen), fasciaMat, EDGE_X + 0.85, 5.0, canopyC);
  add(fascia);
  const colGeo = track(new THREE.BoxGeometry(0.11, 4.1, 0.11));
  const tieGeo = track(new THREE.BoxGeometry(0.08, 0.10, 0.46));
  const baseCollarGeo = track(new THREE.BoxGeometry(0.28, 0.36, 0.62));
  const colMat = std(0x3f4a57, 0.58, 0.45);
  const colBaseMat = std(0x2d333b, 0.82, 0.25);
  const bays: number[] = [];
  for (let z = canopyC - canopyLen / 2 + 8; z <= canopyC + canopyLen / 2 - 8; z += 15) bays.push(z);
  const cols = new THREE.InstancedMesh(colGeo, colMat, bays.length * 4);
  const ties = new THREE.InstancedMesh(tieGeo, colMat, bays.length * 6);
  const collars = new THREE.InstancedMesh(baseCollarGeo, colBaseMat, bays.length * 2);
  const m4 = new THREE.Matrix4();
  bays.forEach((z, i) => {
    // Double-chord braced steel pillars (Screenshot 4!)
    m4.setPosition(EDGE_X - 0.35, PLAT_TOP + 2.05, z - 0.18); cols.setMatrixAt(i * 4, m4);
    m4.setPosition(EDGE_X - 0.35, PLAT_TOP + 2.05, z + 0.18); cols.setMatrixAt(i * 4 + 1, m4);
    m4.setPosition(PLAT_X - PLAT_W / 2 + 0.5, PLAT_TOP + 2.05, z - 0.18); cols.setMatrixAt(i * 4 + 2, m4);
    m4.setPosition(PLAT_X - PLAT_W / 2 + 0.5, PLAT_TOP + 2.05, z + 0.18); cols.setMatrixAt(i * 4 + 3, m4);
    m4.setPosition(EDGE_X - 0.35, PLAT_TOP + 0.18, z); collars.setMatrixAt(i * 2, m4);
    m4.setPosition(PLAT_X - PLAT_W / 2 + 0.5, PLAT_TOP + 0.18, z); collars.setMatrixAt(i * 2 + 1, m4);
    [1.1, 2.2, 3.3].forEach((ty, ti) => {
      m4.setPosition(EDGE_X - 0.35, PLAT_TOP + ty, z); ties.setMatrixAt(i * 6 + ti * 2, m4);
      m4.setPosition(PLAT_X - PLAT_W / 2 + 0.5, PLAT_TOP + ty, z); ties.setMatrixAt(i * 6 + ti * 2 + 1, m4);
    });
  });
  add(cols); add(ties); add(collars);
  const trussGeo = track(new THREE.BoxGeometry(6.6, 0.16, 0.16));
  const truss = new THREE.InstancedMesh(trussGeo, colMat, bays.length);
  bays.forEach((z, i) => { m4.setPosition(PLAT_X - 0.2, 5.0, z); truss.setMatrixAt(i, m4); });
  add(truss);
  const tubeGeo = track(new THREE.BoxGeometry(0.1, 0.07, 1.3));
  const tubes = new THREE.InstancedMesh(tubeGeo, new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), bays.length * 2);
  bays.forEach((z, i) => {
    m4.setPosition(PLAT_X + 0.3, 4.9, z + 3); tubes.setMatrixAt(i * 2, m4);
    m4.setPosition(PLAT_X + 0.3, 4.9, z - 4); tubes.setMatrixAt(i * 2 + 1, m4);
  });
  add(tubes);
  // ceiling fans
  const fanGeo = track(new THREE.BoxGeometry(1.1, 0.025, 0.12));
  const fans = new THREE.InstancedMesh(fanGeo, std(0x20242a), bays.length);
  bays.forEach((z, i) => { m4.setPosition(PLAT_X - 1.4, 4.7, z + 7); fans.setMatrixAt(i, m4); });
  add(fans);

  // ---- tri-lingual name boards + platform boards + clocks, hung facing the track
  const nameMat = new THREE.MeshBasicMaterial({ map: boardTex('NDLS'), side: THREE.DoubleSide });
  let nameTex = nameMat.map as THREE.Texture;
  let platTex = boardTex('', 'PLATFORM  1  •  प्लेटफॉर्म  1');
  const platMat = new THREE.MeshBasicMaterial({ map: platTex, side: THREE.DoubleSide });
  const clockMat = new THREE.MeshBasicMaterial({ map: track(clockTex()), side: THREE.DoubleSide });
  const boardGeo = track(new THREE.PlaneGeometry(5.2, 1.46));
  const smallGeo = track(new THREE.PlaneGeometry(3.6, 1.0));
  const clockGeo = track(new THREE.CircleGeometry(0.5, 32));
  const rodGeo = track(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 6));
  const pf1Mat = new THREE.MeshBasicMaterial({ map: track(boardTex('', 'PLATFORM  1  •  प्लेटफॉर्म  1')), side: THREE.DoubleSide });
  const nameBoards: THREE.Mesh[] = [];
  [-20, 25, 70, 115, 160, 205, 250].forEach((z, i) => {
    const isName = i % 2 === 0;
    const b = new THREE.Mesh(isName ? boardGeo : smallGeo, isName ? nameMat : platMat);
    b.position.set(EDGE_X - 0.6, 3.75, z);
    b.rotation.y = Math.PI / 2;
    add(b);
    // Matching west-side board facing PF 1 loop track (x = -12)
    const bw = new THREE.Mesh(isName ? boardGeo : smallGeo, isName ? nameMat : pf1Mat);
    bw.position.set(WEST_EDGE_X + 0.65, 3.75, z);
    bw.rotation.y = -Math.PI / 2;
    add(bw);
    if (isName) nameBoards.push(b);
    for (const dz of [-1.2, 1.2]) {
      const rod = new THREE.Mesh(rodGeo, colMat);
      rod.position.set(EDGE_X - 0.6, 4.7, z + dz);
      add(rod);
    }
    const ck = new THREE.Mesh(clockGeo, clockMat);
    ck.position.set(PLAT_X - 0.4, 3.9, z + 22);
    add(ck);
    const ck2 = ck.clone(); ck2.rotation.y = Math.PI; ck2.position.z += 0.01; add(ck2);
  });

  // ---- Indian Railways "STOP" locomotive halting boards at z = 0 on both PF 1 (loop) & PF 2 (UP main)
  const stopTex = track(canvasTex(128, 96, (c) => {
    c.fillStyle = '#facc15';
    c.fillRect(0, 0, 128, 96);
    c.strokeStyle = '#111827';
    c.lineWidth = 6;
    c.strokeRect(4, 4, 120, 88);
    c.fillStyle = '#111827';
    c.font = 'bold 34px sans-serif';
    c.textAlign = 'center';
    c.fillText('STOP', 64, 58);
  }));
  const stopBoardMat = new THREE.MeshBasicMaterial({ map: stopTex, side: THREE.DoubleSide });
  const stopPlateGeo = track(new THREE.PlaneGeometry(0.95, 0.68));
  const stopPostGeo = track(new THREE.CylinderGeometry(0.04, 0.04, 2.5, 8));
  for (const sx of [-1.62, -10.35]) {
    add(mesh(stopPostGeo, std(0x1f2937), sx, 1.25, 0));
    add(mesh(stopPlateGeo, stopBoardMat, sx, 2.35, 0));
  }

  // ---- hanging digital train time (23:09) + coach indicator (18) LED displays
  const ledTex = track(canvasTex(256, 150, (c) => {
    c.fillStyle = '#0f172a';
    c.fillRect(0, 0, 256, 150);
    c.fillStyle = '#facc15';
    c.fillRect(10, 8, 236, 48);
    c.fillStyle = '#111827';
    c.font = 'bold 16px sans-serif';
    c.fillText('RAJDHANI EXP', 20, 36);
    c.font = 'bold 34px monospace';
    c.fillText('18', 188, 43);
    c.fillStyle = '#1e293b';
    c.fillRect(10, 64, 236, 76);
    c.fillStyle = '#ef4444';
    c.font = 'bold 54px monospace';
    c.textAlign = 'center';
    c.fillText('23:09', 128, 121);
  }));
  const ledGeo = track(new THREE.BoxGeometry(1.15, 0.68, 0.12));
  const ledDarkMat = std(0x111827, 0.5, 0.4);
  const ledFaceMat = new THREE.MeshBasicMaterial({ map: ledTex });
  const ledMats = [ledDarkMat, ledDarkMat, ledDarkMat, ledDarkMat, ledFaceMat, ledFaceMat];
  const pidsTex = track(canvasTex(320, 192, (c) => {
    c.fillStyle = '#f8fafc';
    c.fillRect(0, 0, 320, 192);
    c.fillStyle = '#1e3a8a';
    c.fillRect(0, 0, 320, 42);
    c.fillStyle = '#facc15';
    c.font = 'bold 20px sans-serif';
    c.fillText('TRAIN INFO • PF 1', 16, 28);
    c.fillStyle = '#0f172a';
    c.font = 'bold 22px monospace';
    c.fillText('12951 RAJDHANI  23:09', 14, 84);
    c.fillStyle = '#15803d';
    c.fillText('COACH: 18 • ON TIME', 14, 126);
    c.fillStyle = '#475569';
    c.font = '16px sans-serif';
    c.fillText('NEW DELHI → MUMBAI CENTRAL', 14, 166);
  }));
  const pidsGeo = track(new THREE.BoxGeometry(1.55, 0.92, 0.09));
  const pidsFaceMat = new THREE.MeshBasicMaterial({ map: pidsTex });
  const pidsMats = [ledDarkMat, ledDarkMat, ledDarkMat, ledDarkMat, pidsFaceMat, pidsFaceMat];
  for (const lz of [12, 58, 104, 150, 196]) {
    const ledBox = new THREE.Mesh(ledGeo, ledMats);
    ledBox.position.set(EDGE_X - 0.85, 4.15, lz);
    add(ledBox);
    const rod = new THREE.Mesh(rodGeo, colMat);
    rod.position.set(EDGE_X - 0.85, 4.75, lz);
    add(rod);
    // Hanging White/Blue PIDS Display TV beside the coach/clock indicator (Screenshot 4!)
    const tv = new THREE.Mesh(pidsGeo, pidsMats);
    tv.position.set(EDGE_X - 2.35, 4.15, lz);
    add(tv);
    const rod2 = new THREE.Mesh(rodGeo, colMat);
    rod2.position.set(EDGE_X - 2.35, 4.75, lz);
    add(rod2);
  }

  // ---- station facilities signage along main colonnade (Reservation, Waiting Hall, Toilets, Station Master, RPF)
  const facilitySigns: Array<[number, string, string, string]> = [
    [22, 'टिकट एवं आरक्षण', 'TICKETS & RESERVATION', '#1e3a8a'],
    [48, 'प्रतीक्षालय', 'WAITING HALL', '#0f766e'],
    [76, 'स्टेशन मास्टर', 'STATION MASTER', '#991b1b'],
    [102, 'आर.पी.एफ. चौकी', 'RPF POLICE POST', '#1e293b'],
    [132, 'शौचालय', 'WASHROOMS / TOILETS', '#334155'],
  ];
  for (const [fz, hi, en, bgHex] of facilitySigns) {
    const fm = new THREE.MeshBasicMaterial({ map: track(labelTex([[hi, DEVA, 46], [en, LATIN, 44]], bgHex, '#f8fafc', 384, 128)) });
    const fSign = new THREE.Mesh(track(new THREE.PlaneGeometry(3.4, 0.95)), fm);
    fSign.position.set(-16.65, 3.85, fz);
    fSign.rotation.y = Math.PI / 2;
    add(fSign);
  }

  // ---- CCTV Dome Cameras & PA Announcement Horn Speakers under platform canopy
  const cctvMat = std(0xe2e8f0, 0.35, 0.4);
  const cctvLens = std(0x0f172a, 0.1, 0.8);
  for (const sz of [22, 68, 114, 160, 206]) {
    add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.45, 8), cctvMat, EDGE_X - 0.55, 5.15, sz));
    add(mesh(new THREE.SphereGeometry(0.14, 10, 8), cctvLens, EDGE_X - 0.55, 4.9, sz));
    const spk = mesh(new THREE.ConeGeometry(0.16, 0.32, 10), cctvMat, PLAT_X + 0.45, 4.85, sz + 6);
    spk.rotation.x = Math.PI * 0.42;
    add(spk);
  }

  // ---- lamp posts + benches + bins + Indian Pyau drinking water kiosks + parcel trollies
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfff1b8,
    emissive: new THREE.Color(0xfde68a),
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });
  const lampPoleGeo = track(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 8));
  const lampHeadGeo = track(new THREE.BoxGeometry(0.5, 0.1, 0.25));
  for (let z = -40; z < 280; z += 30) {
    const pole = mesh(lampPoleGeo, std(0x30363d, 0.5, 0.5), PLAT_X - PLAT_W / 2 + 0.25, PLAT_TOP + 1.8, z);
    const head = mesh(lampHeadGeo, lampGlowMat, PLAT_X - PLAT_W / 2 + 0.25, PLAT_TOP + 3.55, z);
    add(pole); add(head);
  }
  const benchSeat = track(new THREE.BoxGeometry(0.55, 0.07, 1.9));
  const benchBack = track(new THREE.BoxGeometry(0.06, 0.45, 1.9));
  const benchLeg = track(new THREE.BoxGeometry(0.5, 0.45, 0.07));
  const benchMat = std(0xb91c1c, 0.55);
  const legMat = std(0xd1d5db, 0.6, 0.1);
  const benchSlots: Array<{ wrap: THREE.Group; rotY: number }> = [];
  for (let z = 10; z < 270; z += 24) {
    const bz = z + (z % 3);
    const bg = new THREE.Group();
    const seat = new THREE.Mesh(benchSeat, benchMat); seat.position.y = 0.5;
    const back = new THREE.Mesh(benchBack, benchMat); back.position.set(-0.27, 0.8, 0);
    const l1 = new THREE.Mesh(benchLeg, legMat); l1.position.set(0, 0.25, -0.8);
    const l2 = new THREE.Mesh(benchLeg, legMat); l2.position.set(0, 0.25, 0.8);
    bg.add(seat, back, l1, l2);
    bg.position.set(PLAT_X - PLAT_W / 2 + 1.45, PLAT_TOP, bz);
    add(bg);
    benchSlots.push({ wrap: bg, rotY: -Math.PI / 2 });
  }
  const binGeo = track(new THREE.CylinderGeometry(0.25, 0.22, 0.75, 12));
  const binSlots: THREE.Group[] = [];
  for (const z of [16, 36, 66, 98, 124, 150, 182, 210, 240]) {
    const bWrap = new THREE.Group();
    const bm = new THREE.Mesh(binGeo, std(0x1f8a82, 0.6));
    bm.position.y = 0.38;
    bWrap.add(bm);
    bWrap.position.set(PLAT_X - PLAT_W / 2 + 1.05, PLAT_TOP, z);
    add(bWrap);
    binSlots.push(bWrap);
  }
  const pyauBlue = std(0x0369a1, 0.35);
  const pyauTile = std(0xe0f2fe, 0.45);
  const tapSteel = std(0xd4d4d8, 0.25, 0.85);
  [60, 190].forEach((z) => {
    // Detailed Indian Railway Drinking Water Kiosk (Pyau)
    const pk = new THREE.Group();
    pk.add(mesh(new THREE.BoxGeometry(0.95, 1.35, 2.2), pyauTile, 0, 0.675, 0));
    pk.add(mesh(new THREE.BoxGeometry(1.02, 0.22, 2.26), pyauBlue, 0, 1.25, 0));
    pk.add(mesh(new THREE.BoxGeometry(0.32, 0.36, 2.1), pyauBlue, 0.45, 0.62, 0));
    for (const tz of [-0.65, 0, 0.65]) {
      pk.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), tapSteel, 0.52, 0.92, tz));
    }
    pk.position.set(PLAT_X - PLAT_W / 2 + 0.65, PLAT_TOP, z);
    add(pk);
  });
  // Parcel & Mail Luggage Trollies along Platform
  for (const tz of [16, 146, 224]) {
    const tr = new THREE.Group();
    tr.add(mesh(new THREE.BoxGeometry(1.1, 0.14, 2.0), std(0x92400e, 0.7), 0, 0.34, 0));
    tr.add(mesh(new THREE.BoxGeometry(1.05, 0.7, 0.08), std(0xb91c1c, 0.6), 0, 0.72, 0.96));
    tr.add(mesh(new THREE.BoxGeometry(0.85, 0.45, 1.35), std(0xd6b582, 0.9), 0, 0.62, -0.15));
    for (const [wx, wz] of [[-0.48, 0.7], [0.48, 0.7], [-0.48, -0.7], [0.48, -0.7]]) {
      const w = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 10), std(0x18181b), wx, 0.16, wz);
      w.rotation.z = Math.PI / 2;
      tr.add(w);
    }
    tr.position.set(PLAT_X - 0.6, PLAT_TOP, tz);
    add(tr);
  }

  // ---- detailed Indian Railway vendor stalls (tea urns, book racks, snack shelves & striped awnings)
  const stalls: Array<[number, string, string, number]> = [[42, 'CHAI', 'चाय', 0xb45309], [128, 'BOOKS', 'पुस्तकें', 0x1d4ed8], [175, 'SNACKS', 'नाश्ता', 0xb91c1c]];
  stalls.forEach(([z, en, hi, col]) => {
    const sg = new THREE.Group();
    const shopTex = track(canvasTex(256, 256, (c) => {
      c.fillStyle = '#fef3c7'; c.fillRect(0, 0, 256, 256);
      c.fillStyle = '#334155'; c.fillRect(18, 28, 220, 148); // open shop interior window
      for (let sy = 56; sy <= 148; sy += 34) {
        c.fillStyle = '#78350f'; c.fillRect(22, sy, 212, 6);
        for (let sx = 28; sx < 224; sx += 22) {
          c.fillStyle = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316'][(sx + sy) % 5];
          c.fillRect(sx, sy - 22, 16, 22); // snack packets / books on shelves
        }
      }
      c.fillStyle = '#e2e8f0'; c.fillRect(0, 176, 256, 80);
      c.fillStyle = `#${col.toString(16).padStart(6, '0')}`; c.fillRect(0, 176, 256, 18);
    }));
    const boxMat = new THREE.MeshStandardMaterial({ map: shopTex, roughness: 0.72 });
    const wallSide = std(0xe2e8f0, 0.75);
    const box = new THREE.Mesh(track(new THREE.BoxGeometry(2.0, 2.25, 2.6)), [boxMat, wallSide, wallSide, wallSide, wallSide, wallSide]);
    box.position.y = 1.125;
    box.castShadow = true; box.receiveShadow = true;
    const counter = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.92, 2.6)), std(col, 0.6));
    counter.position.set(1.26, 0.46, 0);
    counter.castShadow = true;
    const urn = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.18, 0.44, 12)), std(0xcbd5e1, 0.3, 0.75));
    urn.position.set(1.26, 1.14, 0.75);
    const awning = new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 0.08, 2.8)), std(col, 0.6));
    awning.position.set(1.32, 2.28, 0); awning.rotation.z = -0.25;
    const signM = new THREE.MeshBasicMaterial({ map: track(labelTex([[hi, DEVA, 54], [en, LATIN, 50]], '#fde68a', '#1f1305', 256, 128)) });
    const sign = new THREE.Mesh(track(new THREE.PlaneGeometry(1.8, 0.85)), signM);
    sign.position.set(1.03, 2.55, 0); sign.rotation.y = Math.PI / 2;
    sg.add(box, counter, urn, awning, sign);
    sg.position.set(PLAT_X - PLAT_W / 2 + 1.15, PLAT_TOP, z);
    add(sg);
  });

  // ---- realistic articulated passengers, porters, chaiwalas, stall vendors & RPF/TTE staff
  const r = rng(2025);
  const npcSystem = buildStationNpcs(PLAT_TOP);
  add(npcSystem.group);
  const col = new THREE.Color();
  const bagGeo = track(new THREE.BoxGeometry(0.55, 0.4, 0.3));
  const bags = new THREE.InstancedMesh(bagGeo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), 40);
  for (let i = 0; i < 40; i++) {
    const cluster = Math.floor(r() * 8);
    m4.compose(new THREE.Vector3(EDGE_X - 2.2 - r() * 3.6, PLAT_TOP + 0.2, 12 + cluster * 28 + (r() - 0.5) * 10), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 3, 0)), new THREE.Vector3(0.8 + r() * 0.6, 0.8 + r() * 0.7, 1));
    bags.setMatrixAt(i, m4);
    bags.setColorAt(i, col.setHex([0x7f1d1d, 0x1e3a8a, 0x14532d, 0x3f3f46, 0x92400e][Math.floor(r() * 5)]));
  }
  add(bags);

  // ---- station building (behind west loop track x=-12) + per-station architectural landmarks
  const facadeT = track(facadeTex([110 / 8, 1]));
  const bldgWallMat = new THREE.MeshStandardMaterial({ map: facadeT, roughness: 0.85, color: 0xffffff });
  const bldgBandMat = std(0x4a3a33);
  const bldgArcadeMat = std(0xe9dcc0);
  const bMat = [bldgWallMat, std(0xb8a888), std(0x8a3b2a), std(0x3a2a22), std(0xb8a888), std(0xb8a888)];
  add(mesh(new THREE.BoxGeometry(11, 7.2, 110), bMat, -22.5, 3.6, 75));
  add(mesh(new THREE.BoxGeometry(12.4, 0.5, 111.4), bldgBandMat, -22.5, 7.45, 75));
  add(mesh(new THREE.BoxGeometry(2.4, 2.2, 111.4), bldgArcadeMat, -16.5, 6.9, 75));
  const archColGeo = track(new THREE.BoxGeometry(0.6, 4.6, 0.6));
  const arch = new THREE.InstancedMesh(archColGeo, bldgArcadeMat, 14);
  for (let i = 0; i < 14; i++) { m4.setPosition(-16.8, 2.3, 24 + i * 8.1); arch.setMatrixAt(i, m4); }
  add(arch);

  // Heritage Domes & Clock Tower (shown for hero terminals like NDLS, ASR — stepped sandstone Rajasthani dome)
  const heritageDomes = new THREE.Group();
  const domeMat = std(0xd6b582, 0.68);
  const spireMat = std(0xb45309, 0.4, 0.5);
  heritageDomes.add(mesh(new THREE.BoxGeometry(7.2, 4.4, 7.2), bldgWallMat, -22.5, 9.8, 75));
  heritageDomes.add(mesh(new THREE.CylinderGeometry(3.2, 3.5, 1.2, 16), domeMat, -22.5, 12.5, 75));
  const mainDome = mesh(new THREE.SphereGeometry(3.1, 16, 12), domeMat, -22.5, 13.3, 75);
  mainDome.scale.set(1.05, 0.72, 1.05);
  heritageDomes.add(mainDome);
  heritageDomes.add(mesh(new THREE.CylinderGeometry(0.10, 0.32, 2.2, 8), spireMat, -22.5, 16.4, 75));
  for (const dz of [-38, 38]) {
    const subDome = mesh(new THREE.SphereGeometry(2.2, 12, 8), domeMat, -22.5, 8.2, 75 + dz);
    subDome.scale.set(1.05, 0.72, 1.05);
    heritageDomes.add(subDome);
  }
  add(heritageDomes);

  // Overhead Railway Water Tower (shown for major/junction stations like UMB, LDH, JUC)
  const waterTower = new THREE.Group();
  const wtMat = std(0x64748b, 0.6, 0.3);
  for (const dx of [-2.2, 2.2]) {
    for (const dz of [-2.2, 2.2]) {
      waterTower.add(mesh(new THREE.CylinderGeometry(0.28, 0.35, 12, 8), wtMat, -24 + dx, 6.0, -35 + dz));
    }
  }
  waterTower.add(mesh(new THREE.CylinderGeometry(3.8, 3.5, 4.2, 16), std(0xe2e8f0, 0.6), -24, 13.8, -35));
  waterTower.add(mesh(new THREE.ConeGeometry(4.0, 1.6, 16), std(0x1d4ed8, 0.5), -24, 16.6, -35));
  add(waterTower);
  const bigSignMat = new THREE.MeshBasicMaterial({ map: boardTex('NDLS'), side: THREE.DoubleSide });
  const bigSign = new THREE.Mesh(track(new THREE.PlaneGeometry(10, 2.8)), bigSignMat);
  bigSign.position.set(-15.7, 6.9, 75); bigSign.rotation.y = Math.PI / 2;
  add(bigSign);
  // Station Yard Gravel Bed (eliminates green lawn grass under yard rails & turnouts)
  const yardGravel = mesh(new THREE.PlaneGeometry(48, 720), std(0x635b52, 0.96), 6.0, 0.015, 100);
  yardGravel.rotation.x = -Math.PI / 2;
  add(yardGravel);

  // Station City Asphalt Forecourt Plaza, Parking Bays & Boundary Wall (x = -54..-15)
  const plazaTex = track(canvasTex(256, 256, (c) => {
    c.fillStyle = '#3b4047';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      c.fillRect((i * 73) % 254, (i * 119) % 254, 2, 2);
    }
    c.fillStyle = 'rgba(250,204,21,0.55)';
    for (let y = 16; y < 256; y += 64) c.fillRect(40, y, 64, 4);
  }, [3, 18]));
  const plaza = mesh(new THREE.PlaneGeometry(42, 460), new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.90 }), -36, 0.02, 105);
  plaza.rotation.x = -Math.PI / 2;
  add(plaza);
  add(mesh(new THREE.BoxGeometry(0.45, 1.35, 340), std(0x9a4c3a, 0.88), -15.2, 0.67, 80));

  // Station City-Side Entrance Porch, Steps, Street Chai Carts, Auto-Stand, Taxis & Moving Traffic
  add(mesh(new THREE.BoxGeometry(2.4, 0.45, 26), std(0xd6d3cd, 0.8), -29.0, 0.22, 75));
  add(mesh(new THREE.BoxGeometry(3.2, 0.35, 12), std(0xb8332b, 0.6), -29.2, 4.4, 75));

  const wheelGeo = track(new THREE.CylinderGeometry(0.30, 0.30, 0.18, 12));
  const tireMat = std(0x18181b, 0.85);
  const glassDark = std(0x0f172a, 0.15, 0.7);
  const autoGreen = std(0x15803d, 0.45);
  const autoYellow = std(0xfacc15, 0.4);

  function buildAutoRickshaw(): THREE.Group {
    const ag = new THREE.Group();
    ag.add(mesh(new THREE.BoxGeometry(1.3, 0.68, 2.3), autoGreen, 0, 0.52, 0));
    ag.add(mesh(new THREE.BoxGeometry(1.26, 0.65, 1.85), autoYellow, 0, 1.18, -0.15));
    ag.add(mesh(new THREE.BoxGeometry(1.05, 0.45, 0.08), glassDark, 0, 1.12, 0.82));
    for (const [wx, wz] of [[0, 0.88], [-0.58, -0.78], [0.58, -0.78]]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.30, wz);
      ag.add(w);
    }
    return ag;
  }

  function buildCar(colorHex: number, isTaxi = false): THREE.Group {
    const cg = new THREE.Group();
    const bodyM = std(colorHex, 0.35, 0.35);
    cg.add(mesh(new THREE.BoxGeometry(1.75, 0.62, 4.1), bodyM, 0, 0.56, 0));
    cg.add(mesh(new THREE.BoxGeometry(1.56, 0.52, 2.1), isTaxi ? std(0xfacc15, 0.4) : bodyM, 0, 1.12, -0.15));
    cg.add(mesh(new THREE.BoxGeometry(1.48, 0.38, 1.85), glassDark, 0, 1.12, -0.15));
    if (isTaxi) cg.add(mesh(new THREE.BoxGeometry(0.45, 0.16, 0.2), std(0xf8fafc), 0, 1.46, 0.15));
    for (const [wx, wz] of [[-0.82, 1.3], [0.82, 1.3], [-0.82, -1.3], [0.82, -1.3]]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.30, wz);
      cg.add(w);
    }
    return cg;
  }

  function buildBus(): THREE.Group {
    const bg = new THREE.Group();
    bg.add(mesh(new THREE.BoxGeometry(2.45, 2.35, 9.6), std(0xb91c1c, 0.45), 0, 1.62, 0));
    bg.add(mesh(new THREE.BoxGeometry(2.48, 0.35, 9.64), std(0xfacc15, 0.4), 0, 1.35, 0));
    bg.add(mesh(new THREE.BoxGeometry(2.49, 0.72, 8.6), glassDark, 0, 2.15, 0.1));
    for (const [wx, wz] of [[-1.12, 3.1], [1.12, 3.1], [-1.12, -3.0], [1.12, -3.0]]) {
      const w = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.46, 0.24, 14)), tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.46, wz);
      bg.add(w);
    }
    return bg;
  }

  const plazaVehicleHandles: VehicleHandles[] = [];
  const regVehicle = (vh: VehicleHandles) => { plazaVehicleHandles.push(vh); return vh.group; };

  // Parked Auto-Rickshaw Stand beside station west entrance (detailed Indian vehicles)
  for (const az of [24, 30, 36, 56, 62, 88]) {
    const a = regVehicle(buildIndianVehicle('AUTO'));
    a.position.set(-30.5, 0.02, az);
    add(a);
  }
  // Parked Cars & Taxis neatly slotted in yellow parking bays
  const carColors = [0xf8fafc, 0xcbd5e1, 0x1e3a8a, 0x334155, 0xf8fafc, 0x991b1b, 0x64748b, 0xf8fafc];
  [-12, 8, 28, 48, 68, 92, 114, 138, 162].forEach((cz, idx) => {
    const kind = idx % 3 === 0 ? 'SUV' : idx % 3 === 1 ? 'SEDAN' : 'HATCHBACK';
    const c = regVehicle(buildIndianVehicle(kind, carColors[idx % carColors.length]));
    c.position.set(-41.2, 0.02, cz);
    c.rotation.y = Math.PI / 2;
    add(c);
  });
  // Parked Roadways Bus at City Bus Bay
  const parkedBus = regVehicle(buildIndianVehicle('BUS'));
  parkedBus.position.set(-31.8, 0.02, 142);
  add(parkedBus);

  // Street Chai & Samosa Handcarts (Thelas) with colorful umbrellas outside station
  for (const [tz, uCol] of [[52, 0xea580c], [96, 0x2563eb]] as const) {
    const th = new THREE.Group();
    th.add(mesh(new THREE.BoxGeometry(1.1, 0.85, 2.0), std(0x92400e, 0.7), 0, 0.65, 0));
    th.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 8), std(0x475569), 0, 1.4, 0));
    th.add(mesh(new THREE.ConeGeometry(1.3, 0.55, 10), std(uCol, 0.65), 0, 2.45, 0));
    th.position.set(-29.8, 0.02, tz);
    add(th);
  }
  // Forecourt Streetlamps along drop-off lane & parking
  for (const lz of [0, 35, 70, 105, 140, 175]) {
    add(mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), std(0x334155, 0.5), -36.5, 2.6, lz));
    add(mesh(new THREE.BoxGeometry(0.65, 0.12, 0.25), lampGlowMat, -36.2, 5.2, lz));
  }

  // Live Moving Traffic on West Drop-Off Lane & Approach Road + East City Boulevard
  const plazaVehicles: Array<{ obj: THREE.Object3D; speed: number; z: number; zMin: number; zMax: number }> = [];
  for (const [x, z, spd, kind] of [
    [-34.5, -20, 7.5, 'AUTO'],
    [-34.5, 95, 6.8, 'AUTO'],
    [-34.5, 210, 7.2, 'SEDAN'],
    [-48.5, 240, -10.5, 'SUV'],
    [-48.5, 70, -11.0, 'AUTO'],
    [-52.0, -40, 9.2, 'BUS'],
    [-52.0, 160, 11.5, 'HATCHBACK'],
    [33.8, -30, -9.8, 'SUV'],
    [33.8, 120, -8.5, 'AUTO'],
    [33.8, 250, -10.2, 'BIKE'],
    [40.4, 15, 10.6, 'HATCHBACK'],
    [40.4, 150, 9.0, 'BUS'],
    [40.4, 240, 8.2, 'CONTAINER_TRUCK'],
  ] as const) {
    const vObj = regVehicle(buildIndianVehicle(kind, carColors[Math.abs(Math.round(z)) % carColors.length]));
    vObj.position.set(x, 0.02, z);
    vObj.rotation.y = spd < 0 ? Math.PI : 0;
    add(vObj);
    plazaVehicles.push({ obj: vObj, speed: spd, z, zMin: -95, zMax: 300 });
  }

  // ---- EAST-SIDE STATION SECOND ENTRY, CITY BOULEVARD, BUS STAND & URBAN NEIGHBORHOOD (x = +27.5 .. +90)
  // Replaces empty dirt foreground seen in chase view with rich authentic Indian city streetscape!
  add(mesh(new THREE.BoxGeometry(0.45, 1.45, 340), std(0x9a4c3a, 0.88), 27.4, 0.72, 95));
  const eastSidewalk = mesh(new THREE.BoxGeometry(4.0, 0.16, 460), std(0xa8a29e, 0.88), 29.6, 0.08, 105);
  add(eastSidewalk);
  const eastRoadTex = track(canvasTex(256, 256, (c) => {
    c.fillStyle = '#363b42';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2000; i++) {
      c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      c.fillRect((i * 67) % 254, (i * 113) % 254, 2, 2);
    }
    c.fillStyle = '#e2e8f0';
    c.fillRect(10, 0, 5, 256);
    c.fillRect(241, 0, 5, 256);
    c.fillStyle = '#facc15';
    c.fillRect(124, 0, 8, 256);
    c.fillStyle = 'rgba(248,250,252,0.75)';
    for (let y = 12; y < 256; y += 34) {
      c.fillRect(66, y, 4, 16);
      c.fillRect(186, y, 4, 16);
    }
  }, [1, 22]));
  const eastRoad = mesh(new THREE.PlaneGeometry(14.5, 460), new THREE.MeshStandardMaterial({ map: eastRoadTex, roughness: 0.86 }), 37.8, 0.025, 105);
  eastRoad.rotation.x = -Math.PI / 2;
  add(eastRoad);
  // Zebra pedestrian crossing on East Road aligned to FOB steps (z = 118)
  for (let zx = 31.8; zx <= 43.8; zx += 1.4) {
    const zb = mesh(new THREE.PlaneGeometry(0.75, 4.2), std(0xf8fafc, 0.6), zx, 0.032, 118);
    zb.rotation.x = -Math.PI / 2;
    add(zb);
  }
  // Secondary East Ticket Office & Entrance Gate House
  add(mesh(new THREE.BoxGeometry(5.2, 4.4, 22), std(0xfef3c7, 0.85), 29.8, 2.2, 118));
  add(mesh(new THREE.BoxGeometry(5.8, 0.35, 22.8), std(0xb8332b, 0.7), 29.8, 4.5, 118));
  const eastGateSign = new THREE.Mesh(
    track(new THREE.PlaneGeometry(9.0, 1.3)),
    new THREE.MeshBasicMaterial({ map: track(labelTex([['द्वितीय प्रवेश द्वार • टिकट घर', DEVA, 42], ['EAST ENTRY • TICKET HALL', LATIN, 38]], '#1e3a8a', '#facc15', 512, 96)), side: THREE.DoubleSide }),
  );
  eastGateSign.position.set(32.5, 4.1, 118);
  eastGateSign.rotation.y = Math.PI / 2;
  add(eastGateSign);

  // East City Bus Shelter + Streetlamps
  add(mesh(new THREE.BoxGeometry(2.2, 2.6, 8.5), std(0x1d4ed8, 0.55), 31.2, 1.3, 164));
  add(mesh(new THREE.BoxGeometry(2.8, 0.18, 9.2), std(0xfacc15, 0.5), 31.4, 2.75, 164));
  for (const lz of [-45, -5, 35, 75, 115, 155, 195, 235, 275]) {
    add(mesh(new THREE.CylinderGeometry(0.08, 0.11, 5.8, 8), std(0x334155, 0.5), 31.0, 2.9, lz));
    add(mesh(new THREE.BoxGeometry(0.75, 0.12, 0.25), lampGlowMat, 31.35, 5.8, lz));
  }

  // Realistic Botanical Indian Trees (Branched Trunks, Bark + Bump Textures & Alpha-Cutout Foliage)
  const treeLib = track(createRealisticTreeLibrary());
  const stationTreeSpecies: TreeSpecies[] = ['ashoka', 'neem', 'ashoka', 'banyan', 'palm', 'neem'];
  const addSculptedTree = (x: number, z: number, scale = 1.0) => {
    const pickIdx = Math.abs(Math.round(x * 7 + z * 13)) % stationTreeSpecies.length;
    const sp = treeLib.species[stationTreeSpecies[pickIdx]];
    const tr = new THREE.Group();
    const woodM = new THREE.Mesh(sp.woodGeo, treeLib.barkMat);
    const leafM = new THREE.Mesh(sp.leafGeo, sp.leafMat);
    woodM.castShadow = true;
    woodM.receiveShadow = true;
    leafM.castShadow = true;
    leafM.receiveShadow = true;
    leafM.customDepthMaterial = sp.depthMat;
    tr.add(woodM, leafM);
    const s = scale * (0.9 + r() * 0.25);
    tr.scale.set(s, s * (0.94 + r() * 0.14), s);
    tr.rotation.y = r() * Math.PI * 2;
    tr.position.set(x, 0, z);
    add(tr);
  };
  // Station Courtyard & East Park Shade Trees
  addSculptedTree(-27.2, 16, 0.95);
  addSculptedTree(-27.2, 174, 1.0);
  addSculptedTree(46.2, -140, 0.92);

  // Detailed Multi-Storey City Buildings (East Side x=50..88 & West Urban Block x=-62..-92) with shop fronts, balconies & lit night windows
  const cityWindowGlowMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 0.0,
    roughness: 0.25,
    metalness: 0.4,
  });
  const eastParkMat = std(0x4b6334, 0.95);
  add(mesh(new THREE.PlaneGeometry(140, 620), eastParkMat, 114, 0.015, 70)).rotation.x = -Math.PI / 2;
  add(mesh(new THREE.PlaneGeometry(140, 620), eastParkMat, -126, 0.015, 70)).rotation.x = -Math.PI / 2;
  const eastSidewalkR = mesh(new THREE.BoxGeometry(3.2, 0.16, 520), std(0xa8a29e, 0.88), 46.6, 0.08, 95);
  add(eastSidewalkR);

  const cityFacades = [0xfef3c7, 0xe2e8f0, 0xfde68a, 0xfecdd3, 0xdbeafe, 0xe7e5e4];
  const awningPalette = [0xb91c1c, 0x1d4ed8, 0x0f766e, 0xd97706, 0x7c2d12];
  const buildCityBlock = (bx: number, bz: number, floors: number, w: number, d: number, faceEast: boolean) => {
    const bg = new THREE.Group();
    const h = floors * 3.1;
    const wCol = cityFacades[Math.abs(Math.round(bx + bz)) % cityFacades.length];
    bg.add(mesh(new THREE.BoxGeometry(w, h, d), std(wCol, 0.86), 0, h / 2, 0));
    bg.add(mesh(new THREE.BoxGeometry(w + 0.5, 0.45, d + 0.5), std(0x64748b, 0.85), 0, h + 0.2, 0));
    // Roof parapet + water tank + stairwell mumty
    bg.add(mesh(new THREE.BoxGeometry(w + 0.2, 0.55, d + 0.2), std(wCol, 0.86), 0, h + 0.5, 0));
    bg.add(mesh(new THREE.BoxGeometry(w * 0.28, 2.1, d * 0.24), std(0x94a3b8, 0.85), -w * 0.2, h + 1.25, d * 0.15));
    bg.add(mesh(new THREE.CylinderGeometry(0.65, 0.65, 1.3, 10), std(0x18181b, 0.6), w * 0.2, h + 1.0, -d * 0.2));
    // Ground-floor market shopfront + colorful awning facing road
    const dir = faceEast ? -1 : 1;
    bg.add(mesh(new THREE.BoxGeometry(0.9, 0.14, d * 0.86), std(awningPalette[Math.abs(Math.round(bz)) % awningPalette.length], 0.6), dir * (w / 2 + 0.38), 3.1, 0));
    bg.add(mesh(new THREE.BoxGeometry(0.14, 2.3, d * 0.8), std(0x1e293b, 0.5), dir * (w / 2 + 0.03), 1.35, 0));
    // All-around upper floor windows & balconies (no blank back or side facades from any camera orbit!)
    for (let fl = 0; fl < floors; fl++) {
      const wy = fl * 3.1 + 1.5;
      if (fl > 0) {
        bg.add(mesh(new THREE.BoxGeometry(0.45, 0.14, d * 0.72), std(0x94a3b8, 0.7), dir * (w / 2 + 0.22), wy - 0.85, 0));
        bg.add(mesh(new THREE.BoxGeometry(0.35, 0.14, d * 0.66), std(0x94a3b8, 0.7), -dir * (w / 2 + 0.16), wy - 0.85, 0));
      }
      for (const wz of [-d * 0.28, 0, d * 0.28]) {
        bg.add(mesh(new THREE.BoxGeometry(0.08, 1.05, 1.35), cityWindowGlowMat, w / 2 + 0.04, wy, wz));
        bg.add(mesh(new THREE.BoxGeometry(0.08, 1.05, 1.35), cityWindowGlowMat, -w / 2 - 0.04, wy, wz));
      }
      for (const wx of [-w * 0.24, w * 0.24]) {
        bg.add(mesh(new THREE.BoxGeometry(1.3, 1.0, 0.08), cityWindowGlowMat, wx, wy, d / 2 + 0.04));
        bg.add(mesh(new THREE.BoxGeometry(1.3, 1.0, 0.08), cityWindowGlowMat, wx, wy, -d / 2 - 0.04));
      }
    }
    bg.position.set(bx, 0, bz);
    add(bg);
  };

  // East Urban Town Blocks (clean block grid with cross-streets at z = -140, -76, -12, 52, 116, 180, 244, 308 & parallel inner avenues)
  const crossZList = [-140, -76, -12, 52, 116, 180, 244, 308];
  const eastCrossMat = new THREE.MeshStandardMaterial({ map: eastRoadTex, roughness: 0.86 });
  const sideCurbMat = std(0xa8a29e, 0.88);
  const crossSignalRed = std(0xef4444, 0.4);
  const crossSignalGreen = std(0x22c55e, 0.4);

  // Inner Parallel City Avenues (East: x = 66, 96, 128; West: x = -79, -109, -141)
  for (const ax of [66, 96, 128, -79, -109, -141]) {
    const ave = mesh(new THREE.PlaneGeometry(8.8, 560), eastCrossMat, ax, 0.026, 78);
    ave.rotation.x = -Math.PI / 2;
    add(ave);
    for (const sx of [-4.9, 4.9]) {
      add(mesh(new THREE.BoxGeometry(1.0, 0.14, 560), sideCurbMat, ax + sx, 0.07, 78));
    }
  }

  // Perpendicular Cross-Streets going directly INTO East & West Cities + Junction Crosswalks & Streetlamps
  const plazaCrossVehicles: Array<{ obj: THREE.Object3D; speed: number; x: number; xMin: number; xMax: number }> = [];
  for (const cz of crossZList) {
    // East city road branching from boulevard (x = 44 .. 168) with lane lines oriented along X
    const eStr = mesh(new THREE.PlaneGeometry(9.2, 126), eastCrossMat, 106, 0.028, cz);
    eStr.rotation.order = 'YXZ';
    eStr.rotation.y = Math.PI / 2;
    eStr.rotation.x = -Math.PI / 2;
    add(eStr);
    // West city road branching from station forecourt (x = -54 .. -174) with lane lines oriented along X
    const wStr = mesh(new THREE.PlaneGeometry(9.2, 122), eastCrossMat, -114, 0.028, cz);
    wStr.rotation.order = 'YXZ';
    wStr.rotation.y = Math.PI / 2;
    wStr.rotation.x = -Math.PI / 2;
    add(wStr);
    for (const dz of [-5.1, 5.1]) {
      add(mesh(new THREE.BoxGeometry(124, 0.14, 1.0), sideCurbMat, 106, 0.07, cz + dz));
      add(mesh(new THREE.BoxGeometry(120, 0.14, 1.0), sideCurbMat, -114, 0.07, cz + dz));
    }
    // Zebra crosswalks where city roads meet station boulevards + intersection traffic lights
    for (let zz = cz - 3.6; zz <= cz + 3.6; zz += 1.2) {
      const zbe = mesh(new THREE.PlaneGeometry(2.6, 0.6), std(0xf8fafc, 0.6), 46.2, 0.034, zz);
      zbe.rotation.x = -Math.PI / 2;
      const zbw = mesh(new THREE.PlaneGeometry(2.6, 0.6), std(0xf8fafc, 0.6), -56.2, 0.034, zz);
      zbw.rotation.x = -Math.PI / 2;
      add(zbe);
      add(zbw);
    }
    for (const jx of [47.2, -57.2]) {
      add(mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.4, 8), std(0x1e293b, 0.6), jx, 2.2, cz - 5.2));
      add(mesh(new THREE.BoxGeometry(0.4, 0.9, 0.3), jx > 0 ? crossSignalGreen : crossSignalRed, jx, 4.1, cz - 5.2));
    }
    // City streetlamps extending down into the city cross-streets
    for (const lx of [58, 84, 114, 144, -70, -96, -126, -154]) {
      add(mesh(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 6), std(0x334155, 0.5), lx, 2.6, cz - 4.8));
      add(mesh(new THREE.BoxGeometry(0.6, 0.12, 0.24), lampGlowMat, lx, 5.2, cz - 4.5));
    }
  }

  // Vehicles actively driving INTO and out of East & West city cross-streets + inner city avenues
  for (const [cz, sx, spd, kind] of [
    [-12, 62, 9.5, 'AUTO'],
    [-12, 118, -10.5, 'SUV'],
    [52, 74, 11.0, 'HATCHBACK'],
    [52, 134, -8.8, 'BUS'],
    [116, 54, 8.2, 'BIKE'],
    [116, 104, -11.2, 'SEDAN'],
    [180, 88, 9.6, 'CONTAINER_TRUCK'],
    [-12, -88, -10.0, 'AUTO'],
    [52, -72, 10.8, 'SUV'],
    [116, -112, -9.4, 'BUS'],
    [180, -94, 8.5, 'BIKE'],
  ] as const) {
    const isEast = sx > 0;
    const vObj = regVehicle(buildIndianVehicle(kind, carColors[Math.abs(cz + sx) % carColors.length]));
    vObj.position.set(sx, 0.03, cz + (spd > 0 ? 2.2 : -2.2));
    vObj.rotation.y = spd > 0 ? Math.PI / 2 : -Math.PI / 2;
    add(vObj);
    plazaCrossVehicles.push({
      obj: vObj,
      speed: spd,
      x: sx,
      xMin: isEast ? 46 : -170,
      xMax: isEast ? 164 : -58,
    });
  }
  for (const [ax, sz, spd, kind] of [
    [64.2, -30, -9.5, 'SEDAN'],
    [67.8, 130, 10.5, 'AUTO'],
    [94.2, 60, -8.2, 'BUS'],
    [97.8, 210, 11.0, 'SUV'],
    [-77.2, -20, 9.8, 'AUTO'],
    [-80.8, 140, -10.4, 'HATCHBACK'],
    [-107.2, 40, 8.9, 'CONTAINER_TRUCK'],
  ] as const) {
    const vObj = regVehicle(buildIndianVehicle(kind, carColors[Math.abs(Math.round(ax + sz)) % carColors.length]));
    vObj.position.set(ax, 0.03, sz);
    vObj.rotation.y = spd < 0 ? Math.PI : 0;
    add(vObj);
    plazaVehicles.push({ obj: vObj, speed: spd, z: sz, zMin: -180, zMax: 320 });
  }

  // City blocks placed neatly BETWEEN cross-streets & parallel avenues (zero buildings blocking streets!)
  const blockCentersZ = [-108, -44, 20, 84, 148, 212, 276];
  blockCentersZ.forEach((bz, bi) => {
    for (const dzOff of [-13.5, 13.5]) {
      const z = bz + dzOff;
      // East city columns between avenues (53.5, 81, 112, 144)
      buildCityBlock(53.5, z, 1 + ((bi + (dzOff > 0 ? 1 : 0)) % 2), 9.5, 20, true);
      buildCityBlock(81, z, 3 + ((bi + 1) % 3), 13.5, 21, true);
      buildCityBlock(112, z, 4 + (bi % 4), 14, 21, true);
      buildCityBlock(144, z, 5 + ((bi + 2) % 4), 15, 22, true);
      // West city columns between avenues (-66, -94, -125, -158)
      buildCityBlock(-66, z, 3 + (bi % 3), 11, 20, false);
      buildCityBlock(-94, z, 4 + ((bi + 1) % 4), 13.5, 21, false);
      buildCityBlock(-125, z, 5 + ((bi + 2) % 4), 14.5, 22, false);
      buildCityBlock(-158, z, 6 + (bi % 4), 15.5, 22, false);
    }
    addSculptedTree(46.2, bz, 0.95);
    addSculptedTree(60.5, bz + 8, 0.9);
    addSculptedTree(-57.5, bz, 0.95);
    addSculptedTree(-73.5, bz - 6, 1.0);
  });

  // ---- foot overbridge: links Station Building (-17.2) across West Loop (-12), PF1/2, Center Mainlines (0, 6.5), and East Island (11.75)
  const fobZ = 118;
  const fobMat = std(0x8f969e, 0.6, 0.3);
  const railDark = std(0x2b3139);
  const fobRoofMat = new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.6, metalness: 0.3 });

  function buildFobSpan(xStart: number, xEnd: number): THREE.Group {
    const fg = new THREE.Group();
    const w = xEnd - xStart;
    const xc = (xStart + xEnd) / 2;
    fg.add(mesh(new THREE.BoxGeometry(w, 0.3, 3.2), fobMat, xc, 7.3, fobZ));
    fg.add(mesh(new THREE.BoxGeometry(w + 0.4, 0.18, 3.8), fobRoofMat, xc, 10.0, fobZ));
    for (const dz of [-1.5, 1.5]) {
      fg.add(mesh(new THREE.BoxGeometry(w, 0.1, 0.08), railDark, xc, 8.3, fobZ + dz));
      fg.add(mesh(new THREE.BoxGeometry(w, 0.06, 0.06), railDark, xc, 7.8, fobZ + dz));
      for (let x = xStart + 0.5; x <= xEnd - 0.3; x += 2.2) {
        fg.add(mesh(new THREE.BoxGeometry(0.1, 2.7, 0.1), railDark, x, 8.7, fobZ + dz));
      }
    }
    return fg;
  }

  function buildFobStairs(px: number, dir: 1 | -1 = 1) {
    const sg = new THREE.Group();
    const stairLen = 13;
    const st = mesh(new THREE.BoxGeometry(2.4, 0.22, Math.hypot(stairLen, 6.2)), fobMat, px, 4.2, fobZ + dir * (stairLen / 2 + 1.4));
    st.rotation.x = dir * Math.atan2(6.2, stairLen);
    sg.add(st);
    sg.add(mesh(new THREE.BoxGeometry(0.5, 6.2, 0.5), std(0x6b7280, 0.7), px, 3.9, fobZ));
    sg.add(mesh(new THREE.BoxGeometry(2.8, 0.14, 2.8), std(0x4b5560), px, 10.0, fobZ));
    return sg;
  }

  add(buildFobSpan(-17.4, 9.2));
  add(mesh(new THREE.BoxGeometry(0.5, 6.2, 0.5), std(0x6b7280, 0.7), -15.5, 3.9, fobZ));
  add(mesh(new THREE.BoxGeometry(0.5, 6.2, 0.5), std(0x6b7280, 0.7), 3.25, 3.9, fobZ));
  add(buildFobStairs(-5.25, 1));
  add(buildFobStairs(-5.25, -1));
  const fobExt1 = buildFobSpan(9.2, 13.8);
  fobExt1.add(buildFobStairs(11.75, 1));
  add(fobExt1);
  const fobExt2 = buildFobSpan(13.8, 25.5);
  add(fobExt2);

  // ---- locomotive stop board (where the driver should halt)
  const stopPost = mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 8), std(0x2b3139), EDGE_X + 0.55, 1.1, -8);
  const stopBoard = mesh(new THREE.BoxGeometry(0.06, 0.8, 1.1), new THREE.MeshBasicMaterial({ color: 0x22c55e }), EDGE_X + 0.55, 2.3, -8);
  add(stopPost); add(stopBoard);


  // ---- continuous station yard crushed-stone ballast apron (eliminates grass strips between station tracks!)
  const yardGravelTex = track(canvasTex(256, 256, (c) => {
    const rr = rng(99);
    c.fillStyle = '#5a534c';
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      const sh = 65 + Math.floor(rr() * 65);
      c.fillStyle = `rgb(${sh},${sh - 5},${sh - 10})`;
      c.fillRect(rr() * 254, rr() * 254, 2 + rr() * 2, 2 + rr() * 2);
    }
  }, [16, 180]));
  const yardApron = mesh(
    new THREE.PlaneGeometry(42, 860),
    new THREE.MeshStandardMaterial({ map: yardGravelTex, roughness: 0.96 }),
    6.0, 0.018, 105,
  );
  yardApron.rotation.x = -Math.PI / 2;
  yardApron.castShadow = false;
  yardApron.receiveShadow = true;
  add(yardApron);

  // ---- symmetric station yard around center mainlines (x=0 UP, x=6.5 DN):
  // West loop x=-12.0 (shares PF1/2 island at x=-5.25), East loops x=17.2 & x=23.8 (island PF3/4 at x=11.75)
  const YARD_TRACK_X = [-12.0, 17.2, 23.8];
  const ISLAND_X = [11.85];
  const ISLAND_W = 5.4;
  const yard = new THREE.Group();
  add(yard);
  const ballastMat = std(0x57534e, 0.95);
  const railMat = std(0x94a3b8, 0.35, 0.7);
  const slGeo = track(new THREE.BoxGeometry(2.6, 0.12, 0.26));
  const slMat = std(0x6b645d, 0.9);

  function makeYardTrack(
    x: number,
    mergeFromX: number,
    zStartTurnout: number,
    zMergeMain: number,
    zEndStraight: number,
    zExitEnd: number,
    crossovers?: { outZ1: number; outZ2: number; inZ1: number; inZ2: number },
  ) {
    const tg = new THREE.Group();
    const addStraightTrack = (tx: number, zs: number, ze: number) => {
      const segLen = ze - zs;
      const zMid = (zs + ze) / 2;
      tg.add(mesh(new THREE.BoxGeometry(4.2, 0.2, segLen), ballastMat, tx, 0.05, zMid));
      for (const o of [-0.84, 0.84]) tg.add(mesh(new THREE.BoxGeometry(0.1, 0.16, segLen), railMat, tx + o, 0.22, zMid));
      const n = Math.max(4, Math.floor(segLen / 0.9));
      const sl = new THREE.InstancedMesh(slGeo, slMat, n);
      const mm = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { mm.setPosition(tx, 0.15, zs + i * 0.9); sl.setMatrixAt(i, mm); }
      tg.add(sl);
    };

    const addTurnoutConnector = (x1: number, z1: number, x2: number, z2: number) => {
      // Smooth curved cubic-Hermite turnout matching train & bogie trackSplineAt path (zero gaps or diagonal chord drift!)
      const zHigh = Math.max(z1, z2);
      const zLow = Math.min(z1, z2);
      const xHigh = z1 >= z2 ? x1 : x2;
      const xLow = z1 >= z2 ? x2 : x1;
      const steps = 16;
      const cg = new THREE.Group();
      const sleeperMatrices: THREE.Matrix4[] = [];
      const mm = new THREE.Matrix4();
      const mq = new THREE.Quaternion();
      const me = new THREE.Euler();
      const mv = new THREE.Vector3();
      const ms = new THREE.Vector3(1, 1, 1);

      for (let i = 0; i < steps; i++) {
        const za = zHigh - ((zHigh - zLow) * i) / steps;
        const zb = zHigh - ((zHigh - zLow) * (i + 1)) / steps;
        const pa = evalHermite(za, zHigh, xHigh, zLow, xLow);
        const pb = evalHermite(zb, zHigh, xHigh, zLow, xLow);
        const segLen = Math.hypot(pb.x - pa.x, zb - za);
        const angle = Math.atan2(pb.x - pa.x, zb - za);
        const cx = (pa.x + pb.x) / 2;
        const cz = (za + zb) / 2;

        const segGrp = new THREE.Group();
        segGrp.position.set(cx, 0, cz);
        segGrp.rotation.y = angle;
        segGrp.add(mesh(new THREE.BoxGeometry(4.2, 0.19, segLen + 0.35), ballastMat, 0, 0.045, 0));
        for (const o of [-0.84, 0.84]) {
          segGrp.add(mesh(new THREE.BoxGeometry(0.1, 0.16, segLen + 0.25), railMat, o, 0.22, 0));
        }
        // Overhead 25kV contact wire following turnout/crossover curve continuously
        segGrp.add(mesh(new THREE.BoxGeometry(0.045, 0.045, segLen + 0.25), std(0x1e293b), 0, 5.42, 0));
        cg.add(segGrp);

        // Two tangent-aligned sleepers per curved sub-segment
        for (const t of [0.25, 0.75]) {
          const zt = za + (zb - za) * t;
          const pt = evalHermite(zt, zHigh, xHigh, zLow, xLow);
          me.set(0, -pt.yaw, 0);
          mq.setFromEuler(me);
          mv.set(pt.x, 0.145, zt);
          mm.compose(mv, mq, ms);
          sleeperMatrices.push(mm.clone());
        }
      }

      // Trackside railway point-machine motor box + switch blades at both turnout ends
      const pmMat = std(0xfacc15, 0.55);
      cg.add(mesh(new THREE.BoxGeometry(0.55, 0.34, 0.75), pmMat, xHigh + (xLow < xHigh ? -1.75 : 1.75), 0.22, zHigh - 2));
      cg.add(mesh(new THREE.BoxGeometry(0.55, 0.34, 0.75), pmMat, xLow + (xLow < xHigh ? 1.75 : -1.75), 0.22, zLow + 2));

      if (sleeperMatrices.length > 0) {
        const sl = new THREE.InstancedMesh(slGeo, slMat, sleeperMatrices.length);
        sleeperMatrices.forEach((mat, idx) => sl.setMatrixAt(idx, mat));
        cg.add(sl);
      }
      tg.add(cg);
    };

    // Straight platform loop section
    addStraightTrack(x, zStartTurnout, zEndStraight);
    // Clean approach turnout merging directly from mainline/inner-loop
    addTurnoutConnector(mergeFromX, zMergeMain, x, zStartTurnout);
    // Clean departure turnout merging back into mainline/inner-loop
    addTurnoutConnector(x, zEndStraight, mergeFromX, zExitEnd);

    if (crossovers) {
      addTurnoutConnector(0, crossovers.outZ2, 6.5, crossovers.outZ1);
      addTurnoutConnector(6.5, crossovers.inZ1, 0, crossovers.inZ2);
    }

    // Overhead contact wire
    tg.add(mesh(new THREE.BoxGeometry(0.05, 0.05, zEndStraight - zStartTurnout + 60), std(0x1e293b), x, 5.45, (zStartTurnout + zEndStraight) / 2));
    yard.add(tg);
    return tg;
  }

  const yardTracks = [
    // West Loop (-12.0 / PF 1) merges into UP Center Mainline (0) at -195 and 415
    makeYardTrack(YARD_TRACK_X[0], 0, -100, -195, 320, 415),
    // East Loop 1 (+17.2 / PF 4) merges into DN Mainline (6.5) at -195/415 + UP<->DN crossovers (-245..-195 & 415..465 for PF 3/4)
    makeYardTrack(YARD_TRACK_X[1], 6.5, -100, -195, 320, 415, { outZ1: -195, outZ2: -245, inZ1: 415, inZ2: 465 }),
    // East Loop 2 (+23.8 / PF 5) merges into DN Mainline (6.5) at -270/480 + UP<->DN crossovers (-320..-270 & 480..530 for PF 5)
    makeYardTrack(YARD_TRACK_X[2], 6.5, -155, -270, 365, 480, { outZ1: -270, outZ2: -320, inZ1: 480, inZ2: 530 }),
  ];

  // Multi-track OHE steel portal gantries spanning across West Loop (-12), Center Mainlines (0, 6.5), and East Loops (17.2, 23.8)
  const portalSteel = std(0x64748b, 0.45, 0.55);
  const yardPortals = new THREE.Group();
  yard.add(yardPortals);
  for (const pz of [-95, -25, 45, 115, 185, 255, 325]) {
    const pg = new THREE.Group();
    const xMin = -14.5;
    const xMax = 26.5;
    const w = xMax - xMin;
    const xc = (xMin + xMax) / 2;
    pg.add(mesh(new THREE.BoxGeometry(w, 0.28, 0.24), portalSteel, xc, 6.35, pz));
    pg.add(mesh(new THREE.BoxGeometry(w, 0.14, 0.18), portalSteel, xc, 5.9, pz));
    pg.add(mesh(new THREE.BoxGeometry(0.26, 6.6, 0.26), portalSteel, xMin, 3.3, pz));
    pg.add(mesh(new THREE.BoxGeometry(0.26, 6.6, 0.26), portalSteel, xMax, 3.3, pz));
    yardPortals.add(pg);
  }
  const islandTop = track(concreteTex([ISLAND_W / 3, LEN / 3]));
  const islandRoofT = track(roofTex([3, LEN / 14]));
  const islandColGeo = track(new THREE.BoxGeometry(0.3, 4.1, 0.3));
  const islands = ISLAND_X.map((x) => {
    const ig = new THREE.Group();
    const side = std(0x7a736c);
    ig.add(mesh(new THREE.BoxGeometry(ISLAND_W, 1.15, LEN), [side, side, new THREE.MeshStandardMaterial({ map: islandTop, roughness: 0.92 }), side, side, side], x, 0.55, ZC));
    for (const o of [-1, 1]) {
      const iApron = mesh(new THREE.PlaneGeometry(0.7, LEN), redApronMat, x + o * (ISLAND_W / 2 - 0.45), PLAT_TOP + 0.005, ZC);
      iApron.rotation.x = -Math.PI / 2;
      ig.add(iApron);
      ig.add(mesh(new THREE.BoxGeometry(0.24, 0.02, LEN), std(0xe4c313, 0.7), x + o * (ISLAND_W / 2 - 0.92), PLAT_TOP + 0.01, ZC));
      ig.add(mesh(new THREE.BoxGeometry(0.24, 0.1, LEN), std(0xb84a42, 0.7), x + o * (ISLAND_W / 2 - 0.05), PLAT_TOP, ZC));
    }
    ig.add(mesh(new THREE.BoxGeometry(ISLAND_W + 1.2, 0.14, 240), new THREE.MeshStandardMaterial({ map: islandRoofT, roughness: 0.6, metalness: 0.3 }), x, 5.3, 80));
    const cols: number[] = [];
    for (let z = -35; z <= 195; z += 15) cols.push(z);
    const ci = new THREE.InstancedMesh(islandColGeo, std(0x3f4a57, 0.5, 0.4), cols.length);
    const mm = new THREE.Matrix4();
    cols.forEach((z, i) => { mm.setPosition(x, PLAT_TOP + 2.05, z); ci.setMatrixAt(i, mm); });
    ig.add(ci);
    // a few benches & teal dustbins on islands
    for (let z = -10; z < 190; z += 42) {
      const ibWrap = new THREE.Group();
      const b = mesh(new THREE.BoxGeometry(0.5, 0.07, 1.8), benchMat, 0, 0.5, 0);
      ibWrap.add(b);
      ibWrap.position.set(x, PLAT_TOP, z);
      ig.add(ibWrap);
      benchSlots.push({ wrap: ibWrap, rotY: Math.PI / 2 });
      const binW = new THREE.Group();
      const bm = mesh(binGeo, std(0x1f8a82, 0.6), 0, 0.38, 0);
      binW.add(bm);
      binW.position.set(x, PLAT_TOP, z + 2.2);
      ig.add(binW);
      binSlots.push(binW);
    }
    yard.add(ig);
    return ig;
  });
  // platform number boards, one per face (east/west) of each island
  const faceBoards: THREE.Mesh[] = [];
  const faceGeo = track(new THREE.PlaneGeometry(3.4, 0.95));
  const faceMats: THREE.MeshBasicMaterial[] = [];
  ISLAND_X.forEach((x, j) => {
    for (const face of [0, 1]) { // 0 = west face (track 2j), 1 = east face (track 2j+1)
      const mat = new THREE.MeshBasicMaterial({ map: boardTex('', 'PLATFORM  2'), side: THREE.FrontSide });
      faceMats.push(mat);
      const grp = new THREE.Group();
      for (const z of [-5, 60, 125, 190]) {
        const m = new THREE.Mesh(faceGeo, mat);
        m.position.set(x + (face === 0 ? -0.3 : 0.3), 3.9, z);
        m.rotation.y = face === 0 ? -Math.PI / 2 : Math.PI / 2;
        grp.add(m);
      }
      yard.add(grp);
      faceBoards[j * 2 + face] = grp as unknown as THREE.Mesh;
    }
  });
  let yardModels: YardModels | null = null;
  let parked: THREE.Object3D[] = [];
  let yardState: { code: string; player: number; count: number } = { code: '', player: 1, count: 1 };
  const faceTex: THREE.Texture[] = [];

  function hashCode(str: string) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }

  function parkedTrain(m: YardModels, r: () => number, x: number): THREE.Object3D {
    const grp = new THREE.Group();
    const rev = r() < 0.5;
    if (m.vbHead && m.vbTrailer && r() < 0.3) {
      const head = m.vbHead.clone(true); head.position.z = 4.8; grp.add(head);
      let z = 28.8;
      const n = 4 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) { const t = m.vbTrailer.clone(true); t.position.z = z; grp.add(t); z += 24; }
      const tail = m.vbHead.clone(true); tail.rotation.y = Math.PI; tail.position.z = z - 0.4; grp.add(tail);
    } else {
      const locoSrc = m.locos?.length ? m.locos[Math.floor(r() * m.locos.length)] : m.loco;
      const coachSrc = m.coaches?.length ? m.coaches[Math.floor(r() * m.coaches.length)] : m.coach;
      grp.add(locoSrc.clone(true));
      const n = 5 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) { const c = coachSrc.clone(true); c.position.z = 22.8 + 23.4 * i; grp.add(c); }
    }
    grp.position.set(x, 0, rev ? 215 : 5);
    grp.rotation.y = rev ? Math.PI : 0;
    return grp;
  }

  function buildFreightRake(r: () => number, x: number): THREE.Object3D {
    const fg = new THREE.Group();
    const isBlue = r() < 0.5;
    const wagonTex = track(canvasTex(256, 128, (c) => {
      c.fillStyle = isBlue ? '#1d4ed8' : '#7c2d12';
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = 'rgba(0,0,0,0.32)';
      for (let rx = 8; rx < 252; rx += 22) c.fillRect(rx, 6, 6, 114);
      c.fillStyle = '#facc15';
      c.font = 'bold 16px sans-serif';
      c.fillText('BOXN  IR', 84, 72);
    }));
    const wagonMat = new THREE.MeshStandardMaterial({ map: wagonTex, roughness: 0.78, metalness: 0.2 });
    const frameMat = std(0x161d29, 0.75, 0.4);
    const wheelMat = std(0x64748b, 0.4, 0.7);
    const count = 9;
    for (let i = 0; i < count; i++) {
      const wg = new THREE.Group();
      wg.add(mesh(new THREE.BoxGeometry(2.96, 1.95, 10.2), wagonMat, 0, 2.0, 0));
      wg.add(mesh(new THREE.BoxGeometry(2.86, 0.42, 10.5), frameMat, 0, 0.85, 0));
      for (const bz of [-3.4, 3.4]) {
        wg.add(mesh(new THREE.BoxGeometry(2.6, 0.4, 2.2), frameMat, 0, 0.55, bz));
        for (const wx of [-0.92, 0.92]) {
          const wh = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 10)), wheelMat);
          wh.rotation.z = Math.PI / 2;
          wh.position.set(wx, 0.42, bz);
          wg.add(wh);
        }
      }
      wg.position.z = i * 10.9;
      fg.add(wg);
    }
    fg.position.set(x, 0, 15);
    return fg;
  }

  function layoutYard() {
    const { code, player, count } = yardState;
    const showWest = count >= 2 || player === 1;
    const showEast1 = count >= 3 || player === 3 || player === 4;
    const showEast2 = count >= 4 || player >= 5;
    yardTracks[0].visible = showWest;
    yardTracks[1].visible = showEast1;
    yardTracks[2].visible = showEast2;
    islands.forEach((ig, j) => { ig.visible = (j === 0 && showEast1) || (j === 1 && showEast2); });
    fobExt1.visible = showWest || showEast1;
    fobExt2.visible = showEast2;
    yardPortals.visible = showWest || showEast1;
    faceTex.forEach((t) => t.dispose());
    faceTex.length = 0;
    const islandLabels = ['PLATFORM  3', 'PLATFORM  4', 'PLATFORM  5', 'PLATFORM  6'];
    faceMats.forEach((mat, f) => {
      const grp = faceBoards[f] as unknown as THREE.Group;
      if (!grp) return;
      const vis = (f < 2 && showEast1) || (f >= 2 && showEast2);
      grp.visible = vis;
      if (vis) {
        const tx = boardTex('', islandLabels[f] ?? `PLATFORM  ${f + 3}`);
        faceTex.push(tx);
        mat.map = tx;
        mat.needsUpdate = true;
      }
    });
    parked.forEach((p) => yard.remove(p));
    parked = [];
    if (yardModels) {
      const trackFlags = [showWest, showEast1, showEast2];
      for (let f = 0; f < 3; f++) {
        if (!trackFlags[f]) continue;
        // Keep player's assigned platform loop completely clear of parked rakes!
        if (f === 0 && player === 1) continue;
        if (f === 1 && player === 4) continue;
        if (f === 2 && player === 5) continue;
        const r = rng(hashCode(code) + f * 7919);
        if (r() < 0.72) {
          const t = f === 2 && r() < 0.45
            ? buildFreightRake(r, YARD_TRACK_X[f])
            : parkedTrain(yardModels, r, YARD_TRACK_X[f]);
          yard.add(t);
          parked.push(t);
        }
      }
    }
  }
  layoutYard();

  function setModels(m: YardModels) {
    yardModels = m;
    layoutYard();
  }

  function setStation(code: string, info?: StationBoardInfo) {
    yardState = { code, player: info?.platform ?? 1, count: info?.platformCount ?? 1 };
    layoutYard();

    // Per-station architectural variety so every station feels unique
    const h = hashCode(code);
    const isHero = code === 'NDLS' || code === 'ASR';
    const isJunction = !isHero && ((info?.platformCount ?? 2) >= 4 || code === 'UMB' || code === 'LDH' || code === 'JUC');
    heritageDomes.visible = isHero;
    waterTower.visible = !isHero && (isJunction || h % 2 === 0);

    const fasciaPalette = [0xb8332b, 0x1d4ed8, 0x0f766e, 0x92400e, 0x334155];
    const wallTints = [0xffffff, 0xfef3c7, 0xe0f2fe, 0xfde2e4, 0xecfccb];
    const bandPalette = [0x4a3a33, 0x1e3a8a, 0x7c2d12, 0x115e59, 0x374151];
    fasciaMat.color.setHex(isHero ? 0xb8332b : fasciaPalette[h % fasciaPalette.length]);
    bldgWallMat.color.setHex(wallTints[h % wallTints.length]);
    bldgBandMat.color.setHex(bandPalette[h % bandPalette.length]);

    if (info) {
      platTex.dispose();
      platTex = boardTex('', `PLATFORM  ${info.platform}  •  प्लेटफॉर्म  ${info.platform}`);
      platMat.map = platTex;
      platMat.needsUpdate = true;
    }
    nameTex.dispose();
    nameTex = boardTex(code, undefined, info?.name);
    nameMat.map = nameTex;
    nameMat.needsUpdate = true;
    const old = bigSignMat.map;
    old?.dispose();
    bigSignMat.map = boardTex(code, undefined, info?.name);
    bigSignMat.needsUpdate = true;
  }
  setStation('NDLS');
  void nameBoards;

  let disposed = false;
  void loadStationPropModels().then((props) => {
    if (!props || disposed) return;
    for (const slot of benchSlots) {
      slot.wrap.clear();
      const b = props.bench.clone(true);
      b.rotation.y = slot.rotY;
      slot.wrap.add(b);
    }
    for (const bw of binSlots) {
      bw.clear();
      const d = props.dustbin.clone(true);
      d.scale.setScalar(1.1);
      bw.add(d);
    }
  });

  let windClock = 0;
  return {
    group: g,
    setStation,
    setModels,
    update: (dt: number, doorsOpen: boolean, darknessFactor = 0, crowd?: PassengerCrowdVisualState) => {
      windClock += dt;
      treeLib.updateWind(windClock);
      npcSystem.update(dt, doorsOpen, crowd);
      const step = Math.min(0.05, dt);
      lampGlowMat.emissiveIntensity = 0.2 + darknessFactor * 2.2;
      cityWindowGlowMat.emissiveIntensity = darknessFactor * 1.15;
      for (const vh of plazaVehicleHandles) {
        vh.headlightMat.emissiveIntensity = 0.2 + darknessFactor * 2.2;
        vh.taillightMat.emissiveIntensity = 0.25 + darknessFactor * 1.4;
      }
      for (const v of plazaVehicles) {
        v.z += v.speed * step;
        if (v.z > v.zMax) v.z = v.zMin;
        if (v.z < v.zMin) v.z = v.zMax;
        v.obj.position.z = v.z;
      }
      for (const cv of plazaCrossVehicles) {
        cv.x += cv.speed * step;
        if (cv.x > cv.xMax) cv.x = cv.xMin;
        if (cv.x < cv.xMin) cv.x = cv.xMax;
        cv.obj.position.x = cv.x;
      }
    },
    dispose: () => {
      disposed = true;
      npcSystem.dispose();
      faceTex.forEach((t) => t.dispose());
      disposables.forEach((d) => d.dispose());
      nameTex.dispose();
      platTex.dispose();
      bigSignMat.map?.dispose();
    },
  };
}
