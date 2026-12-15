import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type TreeSpecies = 'neem' | 'banyan' | 'ashoka' | 'palm' | 'bamboo';

export interface TreePairSpec {
  woodGeo: THREE.BufferGeometry;
  leafGeo: THREE.BufferGeometry;
  leafMat: THREE.MeshStandardMaterial;
  depthMat: THREE.MeshDepthMaterial;
}

export interface RealisticTreeLibrary {
  barkMat: THREE.MeshStandardMaterial;
  broadLeafMat: THREE.MeshStandardMaterial;
  ashokaLeafMat: THREE.MeshStandardMaterial;
  palmFrondMat: THREE.MeshStandardMaterial;
  species: Record<TreeSpecies, TreePairSpec>;
  bushGeo: THREE.BufferGeometry;
  updateWind: (timeSeconds: number) => void;
  dispose: () => void;
}

function seededRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  opts?: { repeat?: [number, number]; srgb?: boolean; clamp?: boolean }
): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const tex = new THREE.CanvasTexture(cv);
  if (opts?.srgb !== false) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = opts?.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (opts?.repeat) tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  tex.anisotropy = 4;
  return tex;
}

function colorPart(geo: THREE.BufferGeometry, topHex: number | THREE.Color, botHex?: number | THREE.Color, yMin = 0, yMax = 1): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const n = pos.count;
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  const cTop = topHex instanceof THREE.Color ? topHex : new THREE.Color(topHex);
  const cBot = botHex ? (botHex instanceof THREE.Color ? botHex : new THREE.Color(botHex)) : cTop;
  const cols = new Float32Array(n * 3);
  const span = Math.max(0.001, yMax - yMin);
  for (let i = 0; i < n; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - yMin) / span));
    cols[i * 3] = cBot.r + (cTop.r - cBot.r) * t;
    cols[i * 3 + 1] = cBot.g + (cTop.g - cBot.g) * t;
    cols[i * 3 + 2] = cBot.b + (cTop.b - cBot.b) * t;
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

function mergeColorParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const norm = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    if (!g.getAttribute('color')) colorPart(g, 0xffffff);
    return g;
  });
  return mergeGeometries(norm, false) ?? norm[0];
}

/** Draw an individual realistic botanical leaf silhouette with midrib and vein highlights. */
function drawSingleLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  wid: number,
  angle: number,
  fill: string,
  vein: string,
  serrated = false
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (serrated) {
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const w = Math.sin(t * Math.PI) * wid * (0.88 + 0.14 * (i % 2));
      ctx.lineTo(len * t, -w);
    }
    ctx.lineTo(len * 1.06, 0);
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const w = Math.sin(t * Math.PI) * wid * (0.88 + 0.14 * (i % 2));
      ctx.lineTo(len * t, w);
    }
  } else {
    ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.75, len, 0);
    ctx.bezierCurveTo(len * 0.72, wid * 0.75, len * 0.28, wid, 0, 0);
  }
  ctx.closePath();
  ctx.fill();

  // Midrib & delicate secondary veins
  ctx.strokeStyle = vein;
  ctx.lineWidth = Math.max(1, len * 0.032);
  ctx.beginPath();
  ctx.moveTo(len * 0.06, 0);
  ctx.lineTo(len * 0.88, 0);
  ctx.stroke();

  ctx.lineWidth = Math.max(0.7, len * 0.018);
  for (let v = 0.25; v <= 0.75; v += 0.22) {
    const vw = Math.sin(v * Math.PI) * wid * 0.58;
    ctx.beginPath();
    ctx.moveTo(len * v, 0);
    ctx.lineTo(len * (v + 0.13), -vw);
    ctx.moveTo(len * v, 0);
    ctx.lineTo(len * (v + 0.13), vw);
    ctx.stroke();
  }
  ctx.restore();
}

function buildBarkTextures(keep: <T extends { dispose(): void }>(o: T) => T) {
  const r = seededRng(411);
  const diff = keep(makeCanvasTex(256, 256, (g) => {
    g.fillStyle = '#5c4632';
    g.fillRect(0, 0, 256, 256);
    // Vertical fibrous bark furrows and ridges
    for (let i = 0; i < 420; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const w = 1.5 + r() * 4.5;
      const h = 18 + r() * 68;
      const shade = r();
      g.fillStyle =
        shade < 0.35
          ? 'rgba(34, 24, 15, 0.55)'
          : shade < 0.72
            ? 'rgba(116, 92, 68, 0.38)'
            : 'rgba(148, 134, 110, 0.22)';
      g.fillRect(x, y, w, h);
    }
    // Fine bark cracks & subtle dry moss/lichen patches
    for (let i = 0; i < 90; i++) {
      g.fillStyle = i % 3 === 0 ? 'rgba(92, 108, 66, 0.16)' : 'rgba(28, 18, 10, 0.45)';
      g.beginPath();
      g.ellipse(r() * 256, r() * 256, 2 + r() * 5, 6 + r() * 16, (r() - 0.5) * 0.2, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: [2, 3], srgb: true }));

  const bump = keep(makeCanvasTex(256, 256, (g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const h = 16 + r() * 72;
      g.fillStyle = i % 2 === 0 ? 'rgba(30,30,30,0.55)' : 'rgba(225,225,225,0.4)';
      g.fillRect(x, y, 1.5 + r() * 3.5, h);
    }
  }, { repeat: [2, 3], srgb: false }));

  return { diff, bump };
}

function buildBroadLeafTexture(keep: <T extends { dispose(): void }>(o: T) => T) {
  const r = seededRng(701);
  return keep(makeCanvasTex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    // Thin dark twig framework holding foliage clusters
    const stems: Array<[number, number, number, number, number]> = [
      [256, 488, 256, 240, 7],
      [256, 360, 140, 210, 4.5],
      [256, 330, 382, 195, 4.5],
      [256, 250, 195, 105, 3.5],
      [256, 240, 325, 110, 3.5],
      [140, 210, 88, 130, 2.5],
      [382, 195, 434, 128, 2.5],
    ];
    g.strokeStyle = '#473320';
    g.lineCap = 'round';
    for (const [x1, y1, x2, y2, lw] of stems) {
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x1, y1);
      g.quadraticCurveTo((x1 + x2) * 0.5 + (r() - 0.5) * 28, (y1 + y2) * 0.5, x2, y2);
      g.stroke();
    }

    // Crisp multi-layer compound & ovate foliage cluster leaving real sky gaps
    const fills = ['#3e5c24', '#4d702c', '#5e8334', '#6d943b', '#354f1e', '#7aa144'];
    const veins = ['#7aa44e', '#8bb458', '#688f3f'];
    for (let i = 0; i < 62; i++) {
      const anchor = stems[i % stems.length];
      const t = 0.25 + r() * 0.85;
      const cx = anchor[0] + (anchor[2] - anchor[0]) * t + (r() - 0.5) * 95;
      const cy = anchor[1] + (anchor[3] - anchor[1]) * t + (r() - 0.5) * 90;
      const clampedX = Math.max(58, Math.min(454, cx));
      const clampedY = Math.max(54, Math.min(456, cy));
      const ang = -Math.PI * 0.5 + (r() - 0.5) * 2.5;
      const len = 42 + r() * 44;
      const wid = len * (0.28 + r() * 0.14);
      const toneIdx = Math.floor(r() * fills.length);
      drawSingleLeaf(g, clampedX, clampedY, len, wid, ang, fills[toneIdx], veins[toneIdx % veins.length], r() < 0.55);
    }
  }, { clamp: true, srgb: true }));
}

function buildAshokaLeafTexture(keep: <T extends { dispose(): void }>(o: T) => T) {
  const r = seededRng(809);
  return keep(makeCanvasTex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    // Hanging central stemlet + dense pendulous wavy narrow Ashoka/Bamboo lance leaves
    g.strokeStyle = '#4c3a24';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (const sx of [165, 256, 345]) {
      g.beginPath();
      g.moveTo(sx, 26);
      g.quadraticCurveTo(sx + (r() - 0.5) * 32, 240, sx + (r() - 0.5) * 24, 468);
      g.stroke();
    }
    const fills = ['#355823', '#436c2b', '#547f32', '#64923a', '#2b491c', '#72a142'];
    for (let i = 0; i < 84; i++) {
      const colX = i % 3 === 0 ? 165 : i % 3 === 1 ? 256 : 345;
      const cx = colX + (r() - 0.5) * 110;
      const cy = 36 + r() * 320;
      const ang = Math.PI * 0.5 + (r() - 0.5) * 0.72; // drooping downward
      const len = 72 + r() * 68;
      const wid = 9 + r() * 6;
      const f = fills[Math.floor(r() * fills.length)];
      drawSingleLeaf(g, cx, cy, len, wid, ang, f, '#79a749', false);
    }
  }, { clamp: true, srgb: true }));
}

function buildPalmFrondTexture(keep: <T extends { dispose(): void }>(o: T) => T) {
  const r = seededRng(917);
  return keep(makeCanvasTex(512, 512, (g) => {
    g.clearRect(0, 0, 512, 512);
    // Central tapered rachis spine running bottom (y=505) to tip (y=16)
    const grad = g.createLinearGradient(256, 505, 256, 16);
    grad.addColorStop(0, '#6a7c32');
    grad.addColorStop(1, '#849e3e');
    g.strokeStyle = grad;
    g.lineWidth = 8;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(256, 506);
    g.lineTo(256, 20);
    g.stroke();

    // Pinnate leaflets radiating along both sides
    const pairs = 26;
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.5) / pairs; // 0 = base, 1 = tip
      const y = 486 - t * 458;
      const profile = Math.sin(Math.pow(t, 0.75) * Math.PI * 0.94);
      const len = 52 + profile * 195;
      const wid = 6.5 + profile * 4.5;
      for (const sgn of [-1, 1]) {
        const shade = (i + (sgn > 0 ? 1 : 0)) % 3;
        const fill = shade === 0 ? '#426a26' : shade === 1 ? '#537e2e' : '#35591e';
        const ang = sgn < 0 ? Math.PI + (0.28 + t * 0.35 + (r() - 0.5) * 0.08) : -(0.28 + t * 0.35 + (r() - 0.5) * 0.08);
        drawSingleLeaf(g, 256 + sgn * 3, y, len, wid, ang, fill, '#7ca548', false);
      }
    }
  }, { clamp: true, srgb: true }));
}

/** Build a tapered cylinder oriented from local (0,0,0) along p0 -> p1. */
function limbSegment(p0: THREE.Vector3, p1: THREE.Vector3, r0: number, r1: number, radialSegs: number, shade0: number, shade1: number): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const cyl = new THREE.CylinderGeometry(r1, r0, len, radialSegs, 1);
  cyl.translate(0, len * 0.5, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  cyl.applyQuaternion(q);
  cyl.translate(p0.x, p0.y, p0.z);
  const c0 = new THREE.Color().setScalar(shade0);
  const c1 = new THREE.Color().setScalar(shade1);
  return colorPart(cyl, c1, c0, Math.min(p0.y, p1.y), Math.max(p0.y, p1.y));
}

/** Build a cambered/curved botanical leaf-sprig card (3x2 grid gently arched so it reads organically from all camera angles). */
function curvedLeafCard(w: number, h: number, camber = 0.22): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 3, 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const nx = x / (w * 0.5);
    const ny = y / (h * 0.5);
    const zCurve = -(nx * nx * camber * w + ny * ny * camber * h * 0.65);
    pos.setZ(i, zCurve);
  }
  g.computeVertexNormals();
  return g;
}

/** Create a 3D multi-angled foliage tuft rosette around `center` so branches never look like flat crossed cards. */
function leafClusterRosette(
  center: THREE.Vector3,
  radius: number,
  cards: number,
  shade: number,
  r: () => number,
  camber = 0.22
): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (let i = 0; i < cards; i++) {
    const w = radius * (1.25 + r() * 0.45);
    const h = radius * (1.15 + r() * 0.42);
    const card = curvedLeafCard(w, h, camber);
    const yaw = (i / cards) * Math.PI * 2 + (r() - 0.5) * 0.65;
    const pitch = (r() - 0.45) * 0.95;
    const roll = (r() - 0.5) * 0.85;
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll));
    card.applyMatrix4(m);
    const ox = (r() - 0.5) * radius * 0.55;
    const oy = (r() - 0.4) * radius * 0.45;
    const oz = (r() - 0.5) * radius * 0.55;
    card.translate(center.x + ox, center.y + oy, center.z + oz);
    const cardShade = Math.max(0.38, Math.min(1.18, shade * (0.86 + r() * 0.28)));
    out.push(colorPart(card, new THREE.Color().setScalar(cardShade), new THREE.Color().setScalar(cardShade * 0.72), center.y - h * 0.5, center.y + h * 0.5));
  }
  // Top umbrella cap card to seal canopy against high-angle overhead chase cameras
  const cap = curvedLeafCard(radius * 1.4, radius * 1.4, camber * 1.1);
  cap.rotateX(-Math.PI * 0.42 + (r() - 0.5) * 0.25);
  cap.rotateY(r() * Math.PI * 2);
  cap.translate(center.x, center.y + radius * 0.22, center.z);
  out.push(colorPart(cap, new THREE.Color().setScalar(Math.min(1.18, shade * 1.08))));
  return out;
}

function buildNeemSpec(leafMat: THREE.MeshStandardMaterial): Omit<TreePairSpec, 'depthMat'> {
  const r = seededRng(1024);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];

  // Root buttress flare + curved segmented main trunk
  const p0 = new THREE.Vector3(0, 0, 0);
  const p1 = new THREE.Vector3(0.08, 1.15, -0.05);
  const p2 = new THREE.Vector3(-0.06, 2.45, 0.08);
  const p3 = new THREE.Vector3(0.04, 3.35, 0.04);
  wood.push(
    limbSegment(p0, p1, 0.42, 0.27, 8, 0.56, 0.80),
    limbSegment(p1, p2, 0.27, 0.22, 7, 0.78, 0.88),
    limbSegment(p2, p3, 0.22, 0.17, 7, 0.85, 0.92),
  );
  // Subtle exposed root spurs
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + 0.35;
    wood.push(limbSegment(new THREE.Vector3(Math.cos(ang) * 0.48, 0.02, Math.sin(ang) * 0.48), new THREE.Vector3(Math.cos(ang) * 0.16, 0.55, Math.sin(ang) * 0.16), 0.13, 0.08, 5, 0.52, 0.72));
  }

  // Main forked limbs radiating upward into broad irregular Indian Neem/Peepal crown
  const limbs: Array<{ az: number; lift: number; reach: number; r: number }> = [
    { az: 0.2, lift: 2.35, reach: 2.15, r: 0.12 },
    { az: 1.75, lift: 2.05, reach: 2.25, r: 0.11 },
    { az: 3.3, lift: 2.2, reach: 2.05, r: 0.11 },
    { az: 4.85, lift: 1.95, reach: 2.2, r: 0.11 },
    { az: 0.95, lift: 3.1, reach: 0.85, r: 0.10 },
  ];

  for (const lb of limbs) {
    const start = p2.clone().lerp(p3, 0.65);
    const tip = new THREE.Vector3(
      start.x + Math.cos(lb.az) * lb.reach,
      start.y + lb.lift,
      start.z + Math.sin(lb.az) * lb.reach
    );
    wood.push(limbSegment(start, tip, lb.r, lb.r * 0.55, 6, 0.82, 0.92));

    // Inner mid-branch foliage shade + 2 forked sub-twigs with sunlit outer foliage clusters
    const innerPos = start.clone().lerp(tip, 0.68);
    leaves.push(...leafClusterRosette(innerPos, 1.45, 4, 0.56, r));

    for (const sgn of [-1, 1]) {
      const subAz = lb.az + sgn * 0.52 + (r() - 0.5) * 0.25;
      const subReach = 1.05 + r() * 0.55;
      const subTip = new THREE.Vector3(
        tip.x + Math.cos(subAz) * subReach,
        tip.y + 0.45 + r() * 0.65,
        tip.z + Math.sin(subAz) * subReach
      );
      wood.push(limbSegment(tip, subTip, lb.r * 0.52, lb.r * 0.24, 5, 0.86, 0.95));
      const heightShade = 0.72 + ((subTip.y - 4.2) / 3.2) * 0.36;
      leaves.push(...leafClusterRosette(subTip, 1.55 + r() * 0.35, 5, heightShade, r));
    }
  }
  // Upper crown apex clusters
  leaves.push(...leafClusterRosette(new THREE.Vector3(0.05, 6.75, 0.05), 1.65, 5, 1.06, r));

  return { woodGeo: mergeColorParts(wood), leafGeo: mergeColorParts(leaves), leafMat };
}

function buildBanyanSpec(leafMat: THREE.MeshStandardMaterial): Omit<TreePairSpec, 'depthMat'> {
  const r = seededRng(2048);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];

  // Massive gnarled Banyan trunk + root buttresses
  const base = new THREE.Vector3(0, 0, 0);
  const mid = new THREE.Vector3(0.12, 1.5, -0.08);
  const fork = new THREE.Vector3(0, 2.75, 0.05);
  wood.push(
    limbSegment(base, mid, 0.78, 0.48, 9, 0.50, 0.74),
    limbSegment(mid, fork, 0.48, 0.36, 8, 0.72, 0.84),
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.2;
    wood.push(limbSegment(new THREE.Vector3(Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85), new THREE.Vector3(Math.cos(a) * 0.25, 0.95, Math.sin(a) * 0.25), 0.18, 0.11, 5, 0.48, 0.70));
  }

  // Sprawling horizontal Banyan boughs + genuine woody brown aerial prop roots dropping to the soil
  const boughs = 5;
  for (let i = 0; i < boughs; i++) {
    const az = (i / boughs) * Math.PI * 2 + (r() - 0.5) * 0.3;
    const elbow = new THREE.Vector3(Math.cos(az) * 2.6, 3.65 + r() * 0.4, Math.sin(az) * 2.6);
    const tip = new THREE.Vector3(Math.cos(az) * 4.2, 4.2 + r() * 0.65, Math.sin(az) * 4.2);
    wood.push(
      limbSegment(fork, elbow, 0.24, 0.16, 6, 0.78, 0.86),
      limbSegment(elbow, tip, 0.16, 0.08, 5, 0.84, 0.90),
    );
    // Woody aerial prop root hanging down cleanly to the ground
    const propTop = elbow.clone().lerp(tip, 0.32);
    const propBot = new THREE.Vector3(propTop.x + (r() - 0.5) * 0.3, 0, propTop.z + (r() - 0.5) * 0.3);
    wood.push(limbSegment(propBot, propTop, 0.10, 0.065, 5, 0.58, 0.78));

    leaves.push(...leafClusterRosette(elbow.clone().add(new THREE.Vector3(0, 0.45, 0)), 1.85, 5, 0.64, r));
    leaves.push(...leafClusterRosette(tip.clone().add(new THREE.Vector3(0, 0.35, 0)), 1.8, 5, 0.96, r));
    const flank = tip.clone().add(new THREE.Vector3(-Math.sin(az) * 1.45, 0.2, Math.cos(az) * 1.45));
    leaves.push(...leafClusterRosette(flank, 1.55, 4, 0.88, r));
  }
  leaves.push(...leafClusterRosette(new THREE.Vector3(0, 5.45, 0), 2.15, 6, 1.05, r));

  return { woodGeo: mergeColorParts(wood), leafGeo: mergeColorParts(leaves), leafMat };
}

function buildAshokaSpec(leafMat: THREE.MeshStandardMaterial): Omit<TreePairSpec, 'depthMat'> {
  const r = seededRng(3072);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];

  // Slender tall straight avenue trunk (Indian Polyalthia longifolia / Eucalyptus)
  wood.push(
    limbSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.03, 2.2, 0), 0.26, 0.18, 7, 0.58, 0.84),
    limbSegment(new THREE.Vector3(0.03, 2.2, 0), new THREE.Vector3(-0.02, 5.6, 0.02), 0.18, 0.10, 6, 0.82, 0.90),
    limbSegment(new THREE.Vector3(-0.02, 5.6, 0.02), new THREE.Vector3(0, 8.1, 0), 0.10, 0.04, 5, 0.88, 0.95),
  );

  // Spiralling ascending short branchlets + drooping narrow Ashoka leaf cards (never smooth cones!)
  const tiers = 14;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y = 2.15 + t * 5.75;
    const rad = 1.15 * (1 - t * 0.68) + 0.28;
    const cardsInTier = i > 10 ? 3 : 4;
    for (let j = 0; j < cardsInTier; j++) {
      const az = i * 1.35 + (j / cardsInTier) * Math.PI * 2 + (r() - 0.5) * 0.35;
      const bOut = new THREE.Vector3(Math.cos(az) * rad * 0.65, y + 0.35, Math.sin(az) * rad * 0.65);
      wood.push(limbSegment(new THREE.Vector3(0, y, 0), bOut, 0.045, 0.02, 4, 0.72, 0.86));

      const card = curvedLeafCard(1.15 * (1 - t * 0.42) + 0.45, 1.85 * (1 - t * 0.32) + 0.75, 0.16);
      card.rotateX(0.18 + (r() - 0.5) * 0.18);
      card.rotateY(az + Math.PI * 0.5 + (r() - 0.5) * 0.4);
      card.translate(Math.cos(az) * rad * 0.55, y - 0.15, Math.sin(az) * rad * 0.55);
      const shade = 0.62 + t * 0.45 + (r() - 0.5) * 0.12;
      leaves.push(colorPart(card, new THREE.Color().setScalar(Math.min(1.14, shade)), new THREE.Color().setScalar(shade * 0.68), y - 1.0, y + 0.9));
    }
  }
  leaves.push(...leafClusterRosette(new THREE.Vector3(0, 8.35, 0), 0.85, 3, 1.08, r));

  return { woodGeo: mergeColorParts(wood), leafGeo: mergeColorParts(leaves), leafMat };
}

/** Build a single arched, V-folded 3D pinnate palm frond blade. */
function archedPalmFrond(len: number, wid: number, droop: number, az: number, elev: number, shade: number): THREE.BufferGeometry {
  const segsZ = 5;
  const g = new THREE.PlaneGeometry(wid, len, 2, segsZ);
  g.translate(0, len * 0.5, 0);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const t = y / len; // 0 at trunk crown, 1 at frond tip
    const vCrease = Math.abs(x) * 0.36; // realistic V-trough fold along central rib
    const archY = y * Math.sin(elev) - t * t * droop * len;
    const fwdZ = y * Math.cos(elev);
    pos.setXYZ(i, x, archY - vCrease, fwdZ);
  }
  g.computeVertexNormals();
  g.rotateY(az);
  return colorPart(g, new THREE.Color().setScalar(shade * 1.08), new THREE.Color().setScalar(shade * 0.66), -1.0, 2.5);
}

function buildPalmSpec(leafMat: THREE.MeshStandardMaterial): Omit<TreePairSpec, 'depthMat'> {
  const r = seededRng(4096);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];

  // Gracefully curved segmented date/coconut palm trunk
  const segs = 6;
  const totalH = 7.4;
  let prev = new THREE.Vector3(0, 0, 0);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const next = new THREE.Vector3(Math.sin(t * 1.45) * 0.42, t * totalH, Math.cos(t * 0.9) * 0.18 - 0.18);
    const r0 = 0.30 * (1 - (t - 1 / segs) * 0.48);
    const r1 = 0.30 * (1 - t * 0.52);
    wood.push(limbSegment(prev, next, r0, r1, 8, 0.62 + t * 0.24, 0.72 + t * 0.24));
    prev = next;
  }
  const crownCenter = prev.clone();

  // Three overlapping frond whorls (lower drooping, wide horizontal canopy, young upright heart fronds)
  const tiers = [
    { count: 6, elev: 0.28, droop: 0.64, len: 3.1, wid: 1.42, shade: 0.76 },
    { count: 6, elev: 0.62, droop: 0.46, len: 3.05, wid: 1.38, shade: 0.94 },
    { count: 4, elev: 1.02, droop: 0.26, len: 2.35, wid: 1.12, shade: 1.08 },
  ];
  tiers.forEach((tr, ti) => {
    for (let i = 0; i < tr.count; i++) {
      const az = (i / tr.count) * Math.PI * 2 + ti * 0.55 + (r() - 0.5) * 0.22;
      const fr = archedPalmFrond(tr.len + r() * 0.35, tr.wid, tr.droop, az, tr.elev, tr.shade);
      fr.translate(crownCenter.x, crownCenter.y - 0.08, crownCenter.z);
      leaves.push(fr);
    }
  });

  return { woodGeo: mergeColorParts(wood), leafGeo: mergeColorParts(leaves), leafMat };
}

function buildBambooSpec(leafMat: THREE.MeshStandardMaterial): Omit<TreePairSpec, 'depthMat'> {
  const r = seededRng(5120);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];

  const culms = 7;
  for (let i = 0; i < culms; i++) {
    const az = (i / culms) * Math.PI * 2 + (r() - 0.5) * 0.35;
    const baseR = 0.18 + r() * 0.36;
    const h = 5.4 + r() * 2.2;
    const lean = 0.45 + r() * 0.65;
    const b0 = new THREE.Vector3(Math.cos(az) * baseR, 0, Math.sin(az) * baseR);
    const b1 = new THREE.Vector3(b0.x + Math.cos(az) * lean * 0.45, h * 0.55, b0.z + Math.sin(az) * lean * 0.45);
    const b2 = new THREE.Vector3(b0.x + Math.cos(az) * lean * 1.15, h, b0.z + Math.sin(az) * lean * 1.15);
    wood.push(
      limbSegment(b0, b1, 0.075, 0.058, 5, 0.72, 0.90),
      limbSegment(b1, b2, 0.058, 0.028, 5, 0.88, 0.98),
    );
    leaves.push(...leafClusterRosette(b1.clone().lerp(b2, 0.52), 0.95, 3, 0.88, r, 0.14));
    leaves.push(...leafClusterRosette(b2, 1.05, 3, 1.04, r, 0.16));
  }

  return { woodGeo: mergeColorParts(wood), leafGeo: mergeColorParts(leaves), leafMat };
}

function buildTracksideBushGeo(): THREE.BufferGeometry {
  const r = seededRng(6144);
  const parts: THREE.BufferGeometry[] = [];
  const pts = [
    new THREE.Vector3(0, 0.52, 0),
    new THREE.Vector3(0.42, 0.36, 0.25),
    new THREE.Vector3(-0.38, 0.38, -0.22),
    new THREE.Vector3(-0.22, 0.40, 0.38),
  ];
  pts.forEach((p, idx) => {
    parts.push(...leafClusterRosette(p, idx === 0 ? 0.82 : 0.64, 3, idx === 0 ? 0.96 : 0.78, r, 0.24));
  });
  return mergeColorParts(parts);
}

/**
 * Create reusable PBR bark + alpha-cutout botanical foliage materials and 3D Indian tree species
 * (Neem/Peepal, Banyan with woody prop roots, Ashoka/Eucalyptus avenue tree, curved Date/Coconut Palm,
 * Bamboo clump, and Trackside Acacia scrub bush) with subtle vertex-shader wind sway.
 */
export function createRealisticTreeLibrary(): RealisticTreeLibrary {
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  const windUniform = { value: 0 };
  const applyWind = (mat: THREE.MeshStandardMaterial, amplitude: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = `uniform float uWindTime;\n${shader.vertexShader}`;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float windLift = max(0.0, transformed.y - 1.2);
         float phaseSeed = 0.0;
         #ifdef USE_INSTANCING
           phaseSeed = instanceMatrix[3][0] * 0.23 + instanceMatrix[3][2] * 0.19;
         #else
           phaseSeed = modelMatrix[3][0] * 0.23 + modelMatrix[3][2] * 0.19;
         #endif
         float gust = sin(uWindTime * 1.45 + phaseSeed + transformed.x * 0.45);
         transformed.x += gust * windLift * ${amplitude.toFixed(4)};
         transformed.z += cos(uWindTime * 1.15 + phaseSeed * 1.3 + transformed.y * 0.3) * windLift * ${(amplitude * 0.65).toFixed(4)};`
      );
    };
    mat.customProgramCacheKey = () => `tree_wind_${amplitude.toFixed(4)}`;
  };

  const bark = buildBarkTextures(keep);
  const broadLeafTex = buildBroadLeafTexture(keep);
  const ashokaLeafTex = buildAshokaLeafTexture(keep);
  const palmFrondTex = buildPalmFrondTexture(keep);

  const barkMat = keep(
    new THREE.MeshStandardMaterial({
      map: bark.diff,
      bumpMap: bark.bump,
      bumpScale: 0.12,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.02,
      color: 0xffffff,
    })
  );

  const makeFoliageMat = (map: THREE.CanvasTexture, swayAmp: number) => {
    const m = keep(
      new THREE.MeshStandardMaterial({
        map,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.0,
        color: 0xffffff,
      })
    );
    applyWind(m, swayAmp);
    return m;
  };

  const makeDepthMat = (map: THREE.CanvasTexture) =>
    keep(
      new THREE.MeshDepthMaterial({
        depthPacking: THREE.RGBADepthPacking,
        map,
        alphaTest: 0.42,
      })
    );

  const broadLeafMat = makeFoliageMat(broadLeafTex, 0.026);
  const ashokaLeafMat = makeFoliageMat(ashokaLeafTex, 0.032);
  const palmFrondMat = makeFoliageMat(palmFrondTex, 0.038);

  const broadDepthMat = makeDepthMat(broadLeafTex);
  const ashokaDepthMat = makeDepthMat(ashokaLeafTex);
  const palmDepthMat = makeDepthMat(palmFrondTex);

  const attachDepth = (base: Omit<TreePairSpec, 'depthMat'>, depthMat: THREE.MeshDepthMaterial): TreePairSpec => ({
    ...base,
    depthMat,
  });

  const species: Record<TreeSpecies, TreePairSpec> = {
    neem: attachDepth(buildNeemSpec(broadLeafMat), broadDepthMat),
    banyan: attachDepth(buildBanyanSpec(broadLeafMat), broadDepthMat),
    ashoka: attachDepth(buildAshokaSpec(ashokaLeafMat), ashokaDepthMat),
    palm: attachDepth(buildPalmSpec(palmFrondMat), palmDepthMat),
    bamboo: attachDepth(buildBambooSpec(ashokaLeafMat), ashokaDepthMat),
  };

  for (const s of Object.values(species)) {
    keep(s.woodGeo);
    keep(s.leafGeo);
  }
  const bushGeo = keep(buildTracksideBushGeo());

  return {
    barkMat,
    broadLeafMat,
    ashokaLeafMat,
    palmFrondMat,
    species,
    bushGeo,
    updateWind(timeSeconds: number) {
      windUniform.value = timeSeconds;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
