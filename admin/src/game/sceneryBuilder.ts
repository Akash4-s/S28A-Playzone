import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { biomeForChunkIndex } from './world/routeWorldData';
import { geoProfileForRouteKm } from './world/geoProjection';
import {
  buildAlluvialTerrainFlank,
  buildCanalGeometries,
  buildCurvedRiverGeometries,
  buildOrganicPondGeometries,
} from './world/waterGeometry';

/**
 * Lineside scenery for the Punjab plain: crop fields, villages, trees, cattle and goats, ponds,
 * a river with a steel girder bridge, a brick-kiln chimney, distribution poles, plus sky/clouds.
 *
 * World model: scenery repeats every PERIOD metres of track. Three copies are laid out and slid
 * with distance travelled. Items that could clash with a station (near the platform side) or that
 * are single landmarks (river) are hidden whenever the copy's absolute track position falls
 * inside a station zone, so a platform never sits in a river or a house.
 */

const PERIOD = 1000;
const COPIES = [-1, 0, 1];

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

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number], srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

/** Warm earthy North Indian plains terrain (dry soil, dusty grass scrub & field loam — not bright lawn green). */
export function makeGroundMaterial(): THREE.MeshStandardMaterial {
  const r = rng(11);
  const map = canvasTex(512, 512, (g) => {
    g.fillStyle = '#7d6e54'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 80; i++) {
      const gx = r() * 512, gy = r() * 512, gr = 20 + r() * 64;
      const grad = g.createRadialGradient(gx, gy, 2, gx, gy, gr);
      const tone = r();
      grad.addColorStop(0, tone < 0.35 ? 'rgba(104,90,66,0.34)' : tone < 0.7 ? 'rgba(92,102,58,0.28)' : 'rgba(148,132,102,0.30)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
    }
    for (let i = 0; i < 7500; i++) {
      const v = r();
      g.fillStyle = v < 0.35 ? 'rgba(84,92,50,0.30)' : v < 0.7 ? 'rgba(72,60,44,0.34)' : 'rgba(162,146,115,0.28)';
      const s = 2 + r() * 6;
      g.fillRect(r() * 512, r() * 512, s, s);
    }
  }, [180, 195]);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.98 });
}

/** Physically based atmosphere (three Sky) + a procedural cloud dome that drifts and is lit by the sun. */
export function makeSky(rain: boolean) {
  const group = new THREE.Group();
  const sky = new Sky();
  sky.scale.setScalar(1400);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  // own filmic exposure so the sky is not blown out (renderer tone mapping stays off for the rest of the scene)
  sky.material.fragmentShader = sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = vec3(1.0) - exp(-gl_FragColor.rgb * 0.5);');
  const u = sky.material.uniforms;
  u.turbidity.value = rain ? 14 : 1.3;
  u.rayleigh.value = rain ? 0.6 : 1.5;
  u.mieCoefficient.value = rain ? 0.03 : 0.002;
  u.mieDirectionalG.value = rain ? 0.7 : 0.8;
  const elevation = THREE.MathUtils.degToRad(rain ? 38 : 44);
  const azimuth = THREE.MathUtils.degToRad(rain ? 180 : 145);
  const sunDirection = new THREE.Vector3(
    Math.cos(elevation) * Math.sin(azimuth), Math.sin(elevation), Math.cos(elevation) * Math.cos(azimuth),
  ).normalize();
  u.sunPosition.value.copy(sunDirection);
  group.add(sky);

  // cloud dome: fbm noise projected on a plane overhead, fading into the horizon haze
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, fog: false,
    uniforms: {
      uTime: { value: 0 }, uSun: { value: sunDirection.clone() }, uCover: { value: rain ? 0.82 : 0.38 },
      uTint: { value: new THREE.Color(rain ? 0x6b7280 : 0xffffff) }, uShade: { value: new THREE.Color(rain ? 0x4b5563 : 0xdbeafe) },
    },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      varying vec3 vDir; uniform float uTime; uniform vec3 uSun; uniform float uCover; uniform vec3 uTint; uniform vec3 uShade;
      float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*noise(p); p=p*2.03+vec2(17.1,9.2); a*=0.5; } return v; }
      void main(){
        float h = vDir.y;
        if (h < 0.02) discard;
        vec2 uv = vDir.xz / (h + 0.4) * 0.75 + vec2(uTime*0.006, uTime*0.002);
        float base = fbm(uv);
        float detail = fbm(uv*3.1 + 4.0);
        float dens = base*0.8 + detail*0.28;
        float thr = 1.0 - uCover*0.7;
        float c = smoothstep(thr, thr+0.2, dens);
        // light: brighter toward the sun, soft darker base
        float toSun = max(dot(normalize(vDir), normalize(uSun)), 0.0);
        float lit = 0.5 + 0.4*pow(toSun, 3.0) + 0.45*(1.0 - smoothstep(thr, thr+0.3, dens));
        vec3 col = mix(uShade, uTint, clamp(lit, 0.0, 1.0));
        col += vec3(1.0,0.93,0.8) * pow(toSun, 12.0) * 0.45 * c;
        float horizonFade = smoothstep(0.02, 0.1, h);
        gl_FragColor = vec4(col, c * horizonFade * 0.95);
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1300, 32, 16), cloudMat);
  dome.renderOrder = -999;
  dome.frustumCulled = false;
  group.add(dome);

  const update = (dt: number, camPos: THREE.Vector3) => {
    cloudMat.uniforms.uTime.value += dt;
    group.position.copy(camPos);
  };
  const dispose = () => { sky.geometry.dispose(); sky.material.dispose(); dome.geometry.dispose(); cloudMat.dispose(); };
  return { group, update, dispose, sunDirection, sky, cloudMat };
}

interface Inst { m: THREE.Matrix4; c?: THREE.Color; prot: boolean; z: number }
interface Spec { geo: THREE.BufferGeometry; mat: THREE.Material; items: Inst[]; shadowless?: boolean }

export interface Scenery {
  group: THREE.Group;
  update(distanceMeters: number, dt: number, stationRelZ?: number | null, darknessFactor?: number, routeDistanceMeters?: number): void;
  dispose(): void;
}

export function buildScenery(stationPositionsM: number[], quality: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM'): Scenery {
  let r = rng(2024);
  const disposables: Array<{ dispose(): void }> = [];
  const keep = <T extends { dispose(): void }>(o: T) => { disposables.push(o); return o; };
  const density = quality === 'LOW' ? 0.55 : quality === 'HIGH' ? 1.15 : 0.85;

  const specs: Record<string, Spec> = {};
  const spec = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material): Spec => {
    keep(geo); keep(mat);
    return (specs[name] = { geo, mat, items: [] });
  };
  const safeMerge = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
    const normalized = parts.map((g) => (g.index ? g.toNonIndexed() : g));
    return mergeGeometries(normalized) ?? normalized[0];
  };
  const tmpM = new THREE.Matrix4();
  const tmpQ = new THREE.Quaternion();
  const tmpE = new THREE.Euler();
  const add = (s: Spec, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry: number, color?: number, prot?: boolean) => {
    tmpE.set(0, ry, 0);
    tmpQ.setFromEuler(tmpE);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), tmpQ, new THREE.Vector3(sx, sy, sz));
    void tmpM;
    s.items.push({ m, c: color === undefined ? undefined : new THREE.Color(color), prot: prot ?? (x > -52 && x < 46), z });
  };
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];

  // ---------- textures & materials
  const stripe = keep(canvasTex(64, 64, (g) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 64; i += 4) { g.fillStyle = i % 8 === 0 ? '#ffffff' : '#bdbdbd'; g.fillRect(0, i, 64, 3); }
  }, [6, 6]));
  const facade = keep(canvasTex(128, 128, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(0,0,0,0.06)';
    for (let i = 0; i < 120; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 6, 12);
    // Cornice ledge + vertical column plaster trim
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, 0, 128, 8);
    g.fillRect(0, 118, 128, 10);
    // Detailed Indian grilled windows + chajja sunshades + central wooden balcony door
    g.fillStyle = '#253547';
    g.fillRect(14, 34, 28, 40); g.fillRect(86, 34, 28, 40);
    g.fillStyle = '#94a3b8';
    g.fillRect(11, 30, 34, 5); g.fillRect(83, 30, 34, 5);
    g.fillRect(26, 34, 3, 40); g.fillRect(98, 34, 3, 40);
    g.fillRect(14, 52, 28, 3); g.fillRect(86, 52, 28, 3);
    g.fillStyle = '#6b4a2e'; g.fillRect(50, 56, 28, 72);
    g.fillStyle = '#e2e8f0'; g.fillRect(54, 62, 20, 18);
  }));
  const waterTex = keep(canvasTex(256, 256, (g) => {
    g.fillStyle = '#356f8f'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 220; i++) {
      g.strokeStyle = `rgba(${170 + (i % 60)},${210},${235},${0.08 + (i % 5) * 0.03})`;
      g.lineWidth = 1 + (i % 3);
      const y = (i * 37) % 256, x = (i * 91) % 256;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 20, y - 3, x + 44, y); g.stroke();
    }
  }, [16, 3]));
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex,
    vertexColors: true,
    roughness: 0.09,
    metalness: 0.28,
    transparent: true,
    opacity: 0.88,
    color: 0xffffff,
  });
  const bankMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    metalness: 0.02,
  });
  keep(bankMat);

  const fieldMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const wallMat = new THREE.MeshStandardMaterial({
    map: facade,
    roughness: 0.9,
    emissive: new THREE.Color(0x4a3518),
    emissiveIntensity: 0,
  });
  const streetLampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color(0xfde68a),
    emissiveIntensity: 0.25,
    roughness: 0.3,
  });
  keep(streetLampGlowMat);
  const flatMat = new THREE.MeshStandardMaterial({ color: 0xa9a7a1, roughness: 0.95 });
  const clayMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.6 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 1 });
  const leafTex = keep(canvasTex(128, 128, (g) => {
    g.fillStyle = '#d4e2c8';
    g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 650; i++) {
      g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.28)' : i % 3 === 1 ? 'rgba(25,55,20,0.28)' : 'rgba(90,130,50,0.22)';
      g.beginPath();
      g.arc((i * 53) % 128, (i * 97) % 128, 2 + (i % 4), 0, Math.PI * 2);
      g.fill();
    }
  }, [2, 2]));
  const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, color: 0xffffff, roughness: 0.92 });
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x8b8f94, roughness: 0.7 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5a6672, roughness: 0.5, metalness: 0.5 });
  const brickMat = new THREE.MeshStandardMaterial({ color: 0xa8482a, roughness: 0.95 });
  const roadTex = keep(canvasTex(128, 256, (g) => {
    g.fillStyle = '#3b3f45'; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.08)';
      g.fillRect((i * 47) % 126, (i * 89) % 254, 2, 2);
    }
    g.fillStyle = '#cbd5e1'; g.fillRect(6, 0, 4, 256); g.fillRect(118, 0, 4, 256);
    g.fillStyle = '#e2e8f0';
    for (let y = 0; y < 256; y += 36) g.fillRect(62, y, 4, 18);
  }, [1, 45]));
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.90 });
  const gravelMat = new THREE.MeshStandardMaterial({ color: 0x6b6257, roughness: 0.96 });
  keep(roadMat); keep(gravelMat);
  const animalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0xffffff });
  const mudMat = new THREE.MeshStandardMaterial({ color: 0x8a7556, roughness: 1 });
  keep(waterMat); keep(fieldMat); keep(wallMat); keep(flatMat); keep(clayMat); keep(tankMat); keep(trunkMat); keep(leafMat);
  keep(poleMat); keep(steelMat); keep(brickMat); keep(mudMat); keep(animalMat);

  const planeGeo = () => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; };
  const wallGeo = (floors: number) => {
    const parts: THREE.BufferGeometry[] = [];
    const core = new THREE.BoxGeometry(0.94, 1, 0.92);
    core.translate(0, 0.5, 0);
    const uv = core.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * floors);
    parts.push(core);
    for (let f = 1; f <= floors; f++) {
      const y = f / floors;
      const ledge = new THREE.BoxGeometry(1.02, 0.05 / Math.max(1, floors * 0.65), 1.0);
      ledge.translate(0, Math.min(0.99, y), 0);
      parts.push(ledge);
    }
    const ph = 0.09 / Math.max(1, floors * 0.65);
    const pN = new THREE.BoxGeometry(1.02, ph, 0.06); pN.translate(0, 1 + ph * 0.5, -0.47);
    const pS = new THREE.BoxGeometry(1.02, ph, 0.06); pS.translate(0, 1 + ph * 0.5, 0.47);
    const pW = new THREE.BoxGeometry(0.06, ph, 0.92); pW.translate(-0.48, 1 + ph * 0.5, 0);
    const pE = new THREE.BoxGeometry(0.06, ph, 0.92); pE.translate(0.48, 1 + ph * 0.5, 0);
    parts.push(pN, pS, pW, pE);
    return safeMerge(parts);
  };

  const sField = spec('field', planeGeo(), fieldMat);
  const sRoad = spec('road', planeGeo(), roadMat);
  const sGravel = spec('gravel', planeGeo(), gravelMat);
  const sMud = spec('mud', planeGeo(), mudMat);
  const pondSet = buildOrganicPondGeometries(17);
  const sPond = spec('pond', pondSet.waterGeo, waterMat);
  const sPondShore = spec('pondShore', pondSet.shoreGeo, bankMat);
  const sW1 = spec('wall1', wallGeo(1), wallMat);
  const sW2 = spec('wall2', wallGeo(2), wallMat);
  const sW3 = spec('wall3', wallGeo(3), wallMat);
  const sVilla = spec('villa', (() => {
    const body = new THREE.BoxGeometry(0.92, 0.72, 0.88);
    body.translate(0, 0.36, -0.04);
    const porch = new THREE.BoxGeometry(0.96, 0.14, 0.24);
    porch.translate(0, 0.07, 0.44);
    const roof = new THREE.ConeGeometry(0.76, 0.36, 4);
    roof.rotateY(Math.PI / 4);
    roof.translate(0, 0.90, 0);
    const pL = new THREE.CylinderGeometry(0.035, 0.04, 0.68, 6); pL.translate(-0.4, 0.38, 0.46);
    const pR = new THREE.CylinderGeometry(0.035, 0.04, 0.68, 6); pR.translate(0.4, 0.38, 0.46);
    return safeMerge([body, porch, roof, pL, pR]);
  })(), wallMat);
  const sFactory = spec('factory', (() => {
    const base = new THREE.BoxGeometry(1, 0.68, 1);
    base.translate(0, 0.34, 0);
    const parts: THREE.BufferGeometry[] = [base];
    for (let b = -1; b <= 1; b++) {
      const bay = new THREE.CylinderGeometry(0.24, 0.24, 0.98, 3);
      bay.rotateZ(Math.PI / 2);
      bay.translate(0, 0.82, b * 0.31);
      parts.push(bay);
    }
    return safeMerge(parts);
  })(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76 }));
  const sSlab = spec('slab', (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; })(), flatMat);
  const sRoof = spec('roof', (() => { const g = new THREE.ConeGeometry(0.72, 1, 4); g.rotateY(Math.PI / 4); g.translate(0, 0.5, 0); return g; })(), clayMat);
  const sTank = spec('tank', new THREE.CylinderGeometry(0.5, 0.5, 1, 14), tankMat);
  const sTrunk = spec('trunk', (() => { const g = new THREE.CylinderGeometry(0.16, 0.28, 1, 8); g.translate(0, 0.5, 0); return g; })(), trunkMat);
  // Natural faceted multi-lobe Neem / Peepal crown (replaces uniform spheres)
  const sLeaf = spec('leaf', (() => {
    const parts: THREE.BufferGeometry[] = [];
    const offs: Array<[number, number, number, number]> = [
      [0, 0.15, 0, 1.38], [1.05, -0.24, 0.35, 0.98], [-0.95, -0.22, -0.35, 1.05],
      [0.35, -0.18, -0.95, 0.95], [-0.32, -0.22, 0.95, 0.95], [0.15, 0.98, 0.1, 0.92],
      [-0.65, 0.62, 0.52, 0.78], [0.68, 0.55, -0.45, 0.76],
    ];
    for (const [x, y, z, s] of offs) {
      const g = new THREE.IcosahedronGeometry(s, 1);
      g.scale(1.1, 0.78, 1.05);
      g.translate(x, y, z);
      parts.push(g);
    }
    return safeMerge(parts);
  })(), leafMat);
  // Ashoka / Eucalyptus tall slender roadside avenue tree
  const sAshoka = spec('ashoka', (() => {
    const parts: THREE.BufferGeometry[] = [];
    const tiers: Array<[number, number, number]> = [
      [1.1, 1.8, 0.9], [0.95, 3.0, 1.1], [0.78, 4.2, 1.15], [0.58, 5.4, 1.05], [0.35, 6.5, 0.95],
    ];
    for (const [r0, y, h] of tiers) {
      const g = new THREE.ConeGeometry(r0, h * 1.4, 7);
      g.translate(0, y, 0);
      parts.push(g);
    }
    return safeMerge(parts);
  })(), leafMat);
  // Banyan broad canopy + hanging aerial prop roots
  const sBanyan = spec('banyan', (() => {
    const parts: THREE.BufferGeometry[] = [];
    for (const [ox, oz] of [[-1.6, 0.8], [1.7, -0.6], [0.4, 1.7], [-1.1, -1.4]]) {
      const prop = new THREE.CylinderGeometry(0.08, 0.14, 3.4, 6);
      prop.translate(ox, 1.7, oz);
      parts.push(prop);
    }
    for (const [cx, cy, cz, cr] of [[0, 4.1, 0, 2.5], [2.1, 3.7, -0.5, 1.75], [-2.0, 3.8, 0.6, 1.85], [0.3, 3.9, 1.8, 1.7]]) {
      const crown = new THREE.IcosahedronGeometry(cr, 1);
      crown.scale(1.25, 0.62, 1.2);
      crown.translate(cx, cy, cz);
      parts.push(crown);
    }
    return safeMerge(parts);
  })(), leafMat);
  // Roadside highway streetlight pole + glowing luminaire
  const sRoadLamp = spec('roadLamp', (() => {
    const post = new THREE.CylinderGeometry(0.07, 0.11, 6.2, 6);
    post.translate(0, 3.1, 0);
    const arm = new THREE.BoxGeometry(1.4, 0.1, 0.1);
    arm.translate(0.6, 6.1, 0);
    return safeMerge([post, arm]);
  })(), poleMat);
  const sLampBulb = spec('lampBulb', new THREE.BoxGeometry(0.55, 0.12, 0.26), streetLampGlowMat);
  // Indian Temple (Shikhara) & Mosque Dome landmarks
  const sTemple = spec('temple', (() => {
    const base = new THREE.BoxGeometry(5.5, 2.8, 5.5); base.translate(0, 1.4, 0);
    const mid = new THREE.ConeGeometry(2.6, 3.6, 4); mid.rotateY(Math.PI / 4); mid.translate(0, 4.6, 0);
    const kalash = new THREE.CylinderGeometry(0.06, 0.18, 1.3, 6); kalash.translate(0, 7.0, 0);
    return safeMerge([base, mid, kalash]);
  })(), new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72 }));
  const sMosque = spec('mosque', (() => {
    const base = new THREE.BoxGeometry(6.8, 3.2, 6.8); base.translate(0, 1.6, 0);
    const dome = new THREE.SphereGeometry(2.1, 12, 8); dome.scale(1, 0.9, 1); dome.translate(0, 4.0, 0);
    const m1 = new THREE.CylinderGeometry(0.28, 0.36, 6.4, 8); m1.translate(-2.9, 3.2, 2.9);
    const m2 = new THREE.CylinderGeometry(0.28, 0.36, 6.4, 8); m2.translate(2.9, 3.2, 2.9);
    return safeMerge([base, dome, m1, m2]);
  })(), new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 }));
  const sPole = spec('pole', (() => { const g = new THREE.BoxGeometry(0.2, 8, 0.2); g.translate(0, 4, 0); return g; })(), poleMat);
  const sArm = spec('arm', new THREE.BoxGeometry(2.4, 0.12, 0.12), poleMat);
  const sSteel = spec('steel', (() => { const g = new THREE.BoxGeometry(1, 1, 1); return g; })(), steelMat);
  const sChim = spec('chimney', (() => { const g = new THREE.CylinderGeometry(1.1, 2.0, 1, 14, 1, true); g.translate(0, 0.5, 0); return g; })(), brickMat);
  (brickMat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const sKilnBase = spec('kiln', (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); return g; })(), brickMat);
  const sPalm = spec('palm', (() => {
    const parts: THREE.BufferGeometry[] = [];
    const trunk = new THREE.CylinderGeometry(0.14, 0.24, 6.2, 7);
    trunk.translate(0, 3.1, 0);
    parts.push(trunk);
    for (let i = 0; i < 6; i++) {
      const frond = new THREE.ConeGeometry(0.45, 2.6, 4);
      frond.rotateX(Math.PI * 0.42);
      frond.rotateY((i * Math.PI) / 3);
      frond.translate(Math.sin((i * Math.PI) / 3) * 0.9, 6.1, Math.cos((i * Math.PI) / 3) * 0.9);
      parts.push(frond);
    }
    return safeMerge(parts);
  })(), leafMat);
  const sBamboo = spec('bamboo', (() => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.3;
      const st = new THREE.CylinderGeometry(0.08, 0.11, 5.8 + (i % 2) * 1.4, 5);
      st.rotateZ((i % 2 === 0 ? 1 : -1) * 0.08);
      st.translate(Math.cos(a) * 0.45, 2.9, Math.sin(a) * 0.45);
      parts.push(st);
    }
    return safeMerge(parts);
  })(), new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 }));
  const sSilo = spec('silo', (() => {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
    g.translate(0, 0.5, 0);
    return g;
  })(), new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.65, metalness: 0.25 }));
  const sContainer = spec('container', (() => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    return g;
  })(), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0.25 }));
  const sCoal = spec('coal', (() => {
    const g = new THREE.DodecahedronGeometry(1, 1);
    g.scale(1, 0.45, 1);
    g.translate(0, 0.22, 0);
    return g;
  })(), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.98 }));
  const sBoat = spec('boat', (() => {
    const hull = new THREE.CylinderGeometry(0.55, 0.38, 4.4, 8);
    hull.rotateX(Math.PI / 2);
    hull.scale(1.25, 0.45, 1);
    const cabin = new THREE.BoxGeometry(0.95, 0.55, 1.3);
    cabin.translate(0, 0.42, -0.4);
    return safeMerge([hull, cabin]);
  })(), trunkMat);
  const sBird = spec('bird', (() => {
    const lw = new THREE.BoxGeometry(0.7, 0.04, 0.22);
    lw.rotateZ(0.28); lw.translate(-0.32, 0.08, 0);
    const rw = new THREE.BoxGeometry(0.7, 0.04, 0.22);
    rw.rotateZ(-0.28); rw.translate(0.32, 0.08, 0);
    return safeMerge([lw, rw]);
  })(), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 }));

  // ---------- realistic sculpted animals (rounded barrel, neck, head, snout, horns, ears, hooves, tail)
  const shadePart = (g: THREE.BufferGeometry, shade: number) => {
    const col = new Float32Array(g.getAttribute('position').count * 3).fill(shade);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  };
  const cylPart = (rt: number, rb: number, h: number, x: number, y: number, z: number, shade: number, rx = 0, rz = 0) => {
    const g = new THREE.CylinderGeometry(rt, rb, h, 10);
    if (rx) g.rotateX(rx);
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    return shadePart(g, shade);
  };
  const sphPart = (rad: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, shade: number) => {
    const g = new THREE.SphereGeometry(rad, 10, 8);
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return shadePart(g, shade);
  };
  const animal = (k: number, hump: boolean, horn: boolean) => {
    const p: THREE.BufferGeometry[] = [
      // Rounded barrel torso + chest + hindquarters
      cylPart(0.32 * k, 0.34 * k, 1.32 * k, 0, 1.0 * k, 0, 1.0, Math.PI / 2),
      sphPart(0.33 * k, 0, 1.0 * k, 0.56 * k, 1, 1.05, 0.9, 0.96),
      sphPart(0.34 * k, 0, 1.0 * k, -0.58 * k, 1, 1.05, 0.9, 0.92),
      // Neck + sculpted head + snout + ears
      cylPart(0.16 * k, 0.24 * k, 0.54 * k, 0, 1.18 * k, 0.78 * k, 0.9, 0.78),
      sphPart(0.18 * k, 0, 1.32 * k, 1.05 * k, 0.95, 0.95, 1.25, 0.88),
      cylPart(0.1 * k, 0.14 * k, 0.24 * k, 0, 1.22 * k, 1.26 * k, 0.55, Math.PI / 2 - 0.25),
      // Tail
      cylPart(0.03 * k, 0.02 * k, 0.65 * k, 0, 0.78 * k, -0.84 * k, 0.3, 0.22),
    ];
    for (const sx of [-0.18, 0.18]) {
      p.push(sphPart(0.08 * k, sx * k, 1.36 * k, 0.96 * k, 1.2, 0.45, 0.6, 0.75)); // ears
      for (const sz of [-0.48, 0.48]) {
        p.push(cylPart(0.075 * k, 0.055 * k, 0.68 * k, sx * k, 0.38 * k, sz * k, 0.76)); // legs
        p.push(cylPart(0.062 * k, 0.068 * k, 0.08 * k, sx * k, 0.04 * k, sz * k, 0.22)); // hooves
      }
    }
    if (hump) p.push(sphPart(0.22 * k, 0, 1.38 * k, 0.42 * k, 0.85, 0.9, 1.15, 0.95));
    if (horn) {
      for (const sx of [-0.12, 0.12]) {
        p.push(cylPart(0.015 * k, 0.04 * k, 0.24 * k, sx * k, 1.48 * k, 0.96 * k, 0.25, -0.3, sx > 0 ? -0.35 : 0.35));
      }
    }
    return safeMerge(p);
  };
  const sCow = spec('cow', animal(1.05, true, true), animalMat);
  const sBuff = spec('buffalo', animal(1.15, false, true), animalMat);
  const sGoat = spec('goat', animal(0.5, false, true), animalMat);
  const sDog = spec('dog', animal(0.42, false, false), animalMat);
  const sPeacock = spec('peacock', (() => {
    const body = sphPart(0.22, 0, 0.42, 0, 0.6, 0.65, 1.3, 0.95);
    const neck = cylPart(0.05, 0.08, 0.45, 0, 0.66, 0.26, 0.95, -0.25);
    const fan = new THREE.CylinderGeometry(0.58, 0.08, 0.05, 9, 1, false, -Math.PI * 0.4, Math.PI * 0.8);
    fan.rotateX(Math.PI * 0.35);
    fan.translate(0, 0.56, -0.34);
    shadePart(fan, 0.95);
    return safeMerge([body, neck, fan]);
  })(), animalMat);

  // ---------- generate content (local z in [-PERIOD, 0]); location-aware DEM + OSM chunk archetypes
  interface ChunkBundle {
    items: Record<string, Inst[]>;
    waterGeo: THREE.BufferGeometry | null;
    bankGeo: THREE.BufferGeometry | null;
    terrainWestGeo: THREE.BufferGeometry;
    terrainEastGeo: THREE.BufferGeometry;
  }
  const EMPTY_GEO = keep(new THREE.BufferGeometry());
  const used: Array<[number, number, number]> = [];
  let RIVER_Z = 1e6;
  const generate = (seed: number, routeKm?: number): ChunkBundle => {
    r = rng(seed * 7919 + 13);
    for (const k of Object.keys(specs)) specs[k].items = [];
    const geoProf = routeKm !== undefined ? geoProfileForRouteKm(routeKm) : null;
    const { biome } = biomeForChunkIndex(seed, routeKm);
    const isBridgeChunk = biome === 'RIVER_BRIDGE';
    const isCanalChunk = biome === 'CANAL';
    const isVillageChunk = biome === 'VILLAGE';
    const isCityChunk = biome === 'CITY' || seed <= 0;
    const isIndustrialChunk = biome === 'INDUSTRIAL';
    const isForestChunk = biome === 'FOREST';
    const m = ((seed % 12) + 12) % 12;
    RIVER_Z = isBridgeChunk ? (m === 10 ? -250 : -150) : isCanalChunk ? -340 : 1e6;
  used.length = 0;
  const crossRoadsZ = !isBridgeChunk ? [-180, -480, -780].filter((rz) => Math.abs(rz - RIVER_Z) >= 75) : [];
  const free = (x: number, z: number, rad: number) => {
    if (Math.abs(z - RIVER_Z) < 72 + rad) return false;
    // Keep active UP/DN track embankment & OHE masts clear (-18 .. +24)
    if (x > -18 - rad && x < 24 + rad) return false;
    // Keep West National Highway (-36 ± 6.5) & East State Highway (+33.6 ± 6) clear of all buildings/trees/containers!
    if (x > -43 - rad && x < -29 + rad) return false;
    if (x > 27.5 - rad && x < 40 + rad) return false;
    if (Math.abs(x) > 26 && crossRoadsZ.some((rz) => Math.abs(z - rz) < 7.5 + rad)) return false;
    if (isCityChunk && (Math.abs(x - 84) < 6.5 + rad || Math.abs(x + 92) < 6.5 + rad)) return false;
    for (const [ux, uz, ur] of used) if (Math.hypot(ux - x, uz - z) < ur + rad) return false;
    return true;
  };
  const wrapZ = (z: number) => (((z % PERIOD) + PERIOD) % PERIOD) - PERIOD;

  // Earthy railway corridor ballast embankment + divided West National Highway & East State Highway + shoulders/barriers/streetlights
  add(sGravel, 3.25, 0.005, -PERIOD / 2, 19, 1, PERIOD, 0, 0x6a6056, false);
  add(sRoad, -36, 0.016, -PERIOD / 2, 10.6, 1, PERIOD, 0, 0xffffff, true);
  add(sSlab, -36, 0, -PERIOD / 2, 0.45, 0.45, PERIOD, 0, 0xfacc15, true); // highway median divider
  add(sRoad, 33.6, 0.016, -PERIOD / 2, 9.8, 1, PERIOD, 0, 0xffffff, true);
  add(sSlab, 33.6, 0, -PERIOD / 2, 0.4, 0.4, PERIOD, 0, 0xe2e8f0, true); // east divider
  // Perpendicular branch roads leading off both highways INTO open-route towns, villages & city blocks (swapped sx/sz for ry=PI/2)
  for (const rz of crossRoadsZ) {
    add(sRoad, 112, 0.018, rz, 8.2, 1, 146, Math.PI / 2, 0xffffff, true);
    add(sRoad, -118, 0.018, rz, 8.2, 1, 154, Math.PI / 2, 0xffffff, true);
  }
  if (!isBridgeChunk && isCityChunk) {
    // Inner parallel town avenues connecting those branch streets
    add(sRoad, 84, 0.017, -PERIOD / 2, 7.6, 1, PERIOD, 0, 0xffffff, true);
    add(sRoad, -92, 0.017, -PERIOD / 2, 7.6, 1, PERIOD, 0, 0xffffff, true);
  }
  for (let lz = -30; lz > -PERIOD; lz -= 65) {
    if (Math.abs(lz - RIVER_Z) < 62) continue;
    add(sRoadLamp, -41.4, 0, lz, 1, 1, 1, 0, 0xffffff, true);
    add(sLampBulb, -40.3, 6.1, lz, 1, 1, 1, 0, 0xffffff, true);
    add(sRoadLamp, 28.4, 0, lz - 30, 1, 1, 1, 0, 0xffffff, true);
    add(sLampBulb, 29.5, 6.1, lz - 30, 1, 1, 1, 0, 0xffffff, true);
  }
  // Roadside highway fuel pump / dhaba & green highway overhead gantry boards
  if (!isBridgeChunk) {
    add(sSlab, -45.5, 0, -340, 8.5, 4.2, 12, 0, 0xdc2626, true);
    add(sSlab, -45.5, 4.2, -340, 9.6, 0.5, 13.5, 0, 0xfacc15, true);
    add(sPole, -29.8, 0, -680, 1, 0.72, 1, 0, 0xffffff, true);
    add(sSlab, -36, 5.4, -680, 11.5, 1.35, 0.25, 0, 0x15803d, true);
  }

  // fields on both sides extending deep toward horizon (golden wheat, tilled soil, mustard & rich crop green)
  const FIELD_COLS = [
    { side: 1, x0: 41, w: [26, 46] },
    { side: 1, x0: 84, w: [46, 86] },
    { side: 1, x0: 170, w: [75, 130] },
    { side: 1, x0: 295, w: [95, 145] },
    { side: -1, x0: 46, w: [26, 46] },
    { side: -1, x0: 94, w: [48, 88] },
    { side: -1, x0: 182, w: [80, 135] },
    { side: -1, x0: 315, w: [95, 145] },
  ];
  const cropPalette0 = [0x6f7f45, 0x878d4a, 0xc9ab4c, 0xb89f5d, 0x7d6243, 0x5c733d, 0x998256, 0xd4b95e, 0x63523d];
  const cropPalette = r() < 0.5 ? cropPalette0 : cropPalette0.slice().reverse().slice(0, 6 + Math.floor(r() * 3));
  for (const col of FIELD_COLS) {
    let z = 0;
    while (z > -PERIOD) {
      const len = 40 + r() * 80;
      const w = col.w[0] + r() * (col.w[1] - col.w[0]);
      if (Math.abs(z - len / 2 - RIVER_Z) > 55 + len / 2) {
        const cx = col.side * (col.x0 + w / 2);
        add(sField, cx, 0.02, z - len / 2, w - 1.5, 1, len - 1.5, 0, pick(cropPalette), (col.side === -1 && col.x0 < 56) || (col.side === 1 && col.x0 < 50));
      }
      z -= len;
    }
  }

  // Curved River / Lined Irrigation Canal + Steel Railway Truss Bridge + Highway Vehicle Bridges + Tangent River Boats!
  let riverWaterGeo: THREE.BufferGeometry | null = null;
  let riverBankGeo: THREE.BufferGeometry | null = null;
  let activeRiverCurve: ((x: number) => { z: number; halfWidth: number; dzdx: number }) | null = null;
  if (isBridgeChunk && RIVER_Z < 1e5) {
    const built = buildCurvedRiverGeometries(RIVER_Z, 36, seed + 5, 960);
    riverWaterGeo = built.waterGeo;
    riverBankGeo = built.bankGeo;
    activeRiverCurve = built.curveFn;
    for (const px of [-41, -31, -24, -10, 3.25, 16, 28, 39]) {
      add(sSlab, px, -0.5, RIVER_Z, 2.2, 2.5, 12, 0, 0x9ca3af, true);
    }
    for (const tx of [0, 6.5]) {
      for (const sx of [-2.35, 2.35]) {
        const gx = tx + sx;
        add(sSteel, gx, 4.6, RIVER_Z, 0.2, 0.24, 82, 0, 0xffffff, true);
        add(sSteel, gx, 0.55, RIVER_Z, 0.22, 0.26, 82, 0, 0xffffff, true);
        for (let k = -18; k <= 18; k++) add(sSteel, gx, 2.55, RIVER_Z + k * 2.2, 0.14, 4.0, 0.14, 0, 0xffffff, true);
        for (let k = -18; k < 18; k++) add(sSteel, gx, 2.55, RIVER_Z + k * 2.2 + 1.1, 0.08, 4.3, 0.08, (k % 2 ? 1 : -1) * 0.65, 0xffffff, true);
      }
      for (let k = -14; k <= 14; k++) {
        add(sSteel, tx, 4.65, RIVER_Z + k * 2.8, 4.8, 0.14, 0.14, 0, 0xffffff, true);
      }
    }
    for (const [hx, hw] of [[-36, 11.4], [33.6, 10.6]] as const) {
      add(sSlab, hx, 0.15, RIVER_Z, hw + 0.8, 0.72, 86, 0, 0x94a3b8, true);
      add(sRoad, hx, 0.89, RIVER_Z, hw - 0.6, 1, 86, 0, 0xffffff, true);
      for (const sx of [-(hw / 2), hw / 2]) add(sSlab, hx + sx, 0.88, RIVER_Z, 0.35, 0.95, 86, 0, 0xcbd5e1, true);
      for (const pz of [-24, 0, 24]) add(sSlab, hx, -0.5, RIVER_Z + pz, hw * 0.85, 1.38, 2.2, 0, 0x64748b, true);
      for (const endDir of [-1, 1]) add(sSlab, hx, 0.02, RIVER_Z + endDir * 49, hw + 0.4, 0.48, 14, 0, 0x64748b, true);
      for (const lz of [-30, 0, 30]) {
        add(sRoadLamp, hx - hw / 2 + 0.4, 0.88, RIVER_Z + lz, 1, 1, 1, 0, 0xffffff, true);
        add(sLampBulb, hx - hw / 2 + 1.5, 6.98, RIVER_Z + lz, 1, 1, 1, 0, 0xffffff, true);
      }
    }
    const boatColors = [0x92400e, 0x1d4ed8, 0xb91c1c, 0x0f766e, 0xd97706];
    for (let b = 0; b < 10; b++) {
      const side = b % 2 === 0 ? 1 : -1;
      const bx = side * (58 + Math.floor(b / 2) * 34 + r() * 16);
      const rc = activeRiverCurve(bx);
      const bz = rc.z + ((b % 3) - 1) * (rc.halfWidth * 0.32);
      const sc = b % 3 === 0 ? 1.5 : 1.08;
      const yawAlongFlow = Math.atan2(side, side * rc.dzdx);
      add(sBoat, bx, 0.24, bz, sc, sc, sc, yawAlongFlow, pick(boatColors), true);
    }
  } else if (isCanalChunk && RIVER_Z < 1e5) {
    const built = buildCanalGeometries(RIVER_Z, 9.4, 920, 0.045);
    riverWaterGeo = built.waterGeo;
    riverBankGeo = built.liningGeo;
    add(sSlab, 3.25, 0.02, RIVER_Z, 13.5, 0.44, 24, 0, 0x9ca3af, true);
    for (const [hx, hw] of [[-36, 11.4], [33.6, 10.6]] as const) {
      add(sSlab, hx, 0.45, RIVER_Z, hw + 0.6, 0.55, 24, 0, 0x94a3b8, true);
      add(sRoad, hx, 0.82, RIVER_Z, hw - 0.6, 1, 24, 0, 0xffffff, true);
    }
  }

  // industrial factories, cement silos, shipping container yards, coal piles & warehouses
  if (isIndustrialChunk) {
    const boxColors = [0xb91c1c, 0x1d4ed8, 0xd97706, 0x15803d, 0x0f766e, 0x475569];
    for (let f = 0; f < Math.round(6 * density); f++) {
      const side = f % 2 === 0 ? 1 : -1;
      const fx = side * (56 + r() * 52);
      const fz = -90 - f * 145 - r() * 35;
      if (!free(fx, fz, 18)) continue;
      used.push([fx, fz, 18]);
      // Industrial sawtooth factory bay (northlight roof + loading bay)
      add(sFactory, fx, 0, fz, 18 + r() * 10, 8.5 + r() * 3.5, 24 + r() * 12, 0, f % 2 === 0 ? 0x64748b : 0x94a3b8);
      // Cement/grain silos
      for (let s = 0; s < 3; s++) {
        add(sSilo, fx + (side * 14), 0, fz - 8 + s * 8, 5.2, 16 + r() * 5, 5.2, 0, 0xe2e8f0);
      }
      // Tall factory chimney
      add(sChim, fx + side * 12, 0, fz, 1.0, 32 + r() * 12, 1.0, 0, 0xffffff, false);
    }
    // Intermodal freight container stacks & coal storage heaps (safely outside highways!)
    for (let c = 0; c < Math.round(14 * density); c++) {
      const side = c % 2 === 0 ? 1 : -1;
      const cx = side * (46 + r() * 45);
      const cz = -40 - r() * 900;
      if (!free(cx, cz, 6)) continue;
      const tiers = 1 + (c % 3);
      for (let t = 0; t < tiers; t++) {
        add(sContainer, cx, t * 2.6, cz, 2.5, 2.55, 6.1 + (c % 2) * 5.5, 0, pick(boxColors));
      }
      if (c % 4 === 0) add(sCoal, cx + side * 9, 0.05, cz, 6 + r() * 4, 3.2 + r() * 1.8, 7 + r() * 4, r() * 3, 0x1e293b);
    }
  }

  // Flat Indo-Gangetic alluvial terrain flanking corridor (zero fake Himalayan cone mountains in Haryana/Punjab!)
  const terrainWestGeo = buildAlluvialTerrainFlank(-1, seed, geoProf?.westDeltaM ?? 0.8, geoProf?.eastDeltaM ?? -0.5, PERIOD);
  const terrainEastGeo = buildAlluvialTerrainFlank(1, seed, geoProf?.westDeltaM ?? 0.8, geoProf?.eastDeltaM ?? -0.5, PERIOD);

  // cities & villages
  const wallPalette = [0xf2e2c4, 0xe9a8a0, 0x9fc5d9, 0xf5d36b, 0xc7d9a5, 0xd9d4cc, 0xe8c7a0, 0xcb6b5a, 0xf0b27a, 0xbfd8c8];
  const roofPalette = [0xb5543a, 0xa04a32, 0xc2623f, 0x8c4a38];
  const clusters: Array<{ z: number; side: number; dist: number; n: number; urban: boolean }> = [];
  const nCl = Math.round((isCityChunk ? 14 : isVillageChunk ? 9 : 4) * density);
  for (let i = 0; i < nCl; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    clusters.push({
      z: wrapZ(-60 - i * (PERIOD / Math.max(1, nCl)) - r() * 35),
      side,
      dist: side === 1 ? 44 + r() * 95 : 54 + r() * 110,
      n: isCityChunk ? 9 + Math.floor(r() * 8) : 5 + Math.floor(r() * 8),
      urban: isCityChunk && r() < 0.78,
    });
  }
  for (const c of clusters) {
    for (let n = 0; n < c.n; n++) {
      const w = c.urban ? 8 + r() * 9 : 5.5 + r() * 5;
      const d = c.urban ? 8 + r() * 9 : 5.5 + r() * 5;
      const x = c.side * (c.dist + r() * 40);
      const z = c.z + (r() - 0.5) * 75;
      const rad = Math.max(w, d) * 0.75 + 2;
      if (!free(x, z, rad)) continue;
      used.push([x, z, rad]);
      const floors = c.urban ? (r() < 0.4 ? 3 : r() < 0.8 ? 4 : 6) : (r() < 0.55 ? 1 : r() < 0.8 ? 2 : 3);
      const h = floors * 3.1;
      const col = pick(wallPalette);
      const ry = Math.round(r() * 2) * (Math.PI / 2) + (r() - 0.5) * 0.12;
      if (floors === 1 && !c.urban && r() < 0.72) {
        // Pitched-roof verandah rural Indian home
        add(sVilla, x, 0, z, w, h + 1.2, d, ry, col);
      } else {
        add(floors === 1 ? sW1 : floors === 2 ? sW2 : sW3, x, 0, z, w, h, d, ry, col);
        if (c.urban || r() < 0.62) {
          add(sSlab, x, Math.max(2.8, h * 0.48), z, w + 0.9, 0.18, d + 0.9, ry, pick([0xb91c1c, 0x1d4ed8, 0x0f766e, 0xd97706]));
          if (r() < 0.8) add(sTank, x + (r() - 0.5) * w * 0.4, h + 0.75, z + (r() - 0.5) * d * 0.4, 1.0, 1.2, 1.0, 0, 0x15171a);
        } else {
          add(sRoof, x, h, z, w * 1.35, 1.8 + r() * 0.6, d * 1.35, ry, pick(roofPalette));
        }
      }
    }
    if ((isVillageChunk || isCityChunk) && r() < 0.38) {
      const lx = c.side * (c.dist - 6), lz = c.z + 24;
      if (free(lx, lz, 8)) {
        used.push([lx, lz, 8]);
        add(r() < 0.65 ? sTemple : sMosque, lx, 0, lz, 1, 1, 1, 0, 0xffffff);
      }
    }
    // Irregular organic village pond (johad) with sloped earthen shoreline apron!
    if (r() < 0.5) {
      const px = c.side * (c.dist - 10 - r() * 10), pz = c.z + (r() - 0.5) * 60;
      const rx = 10 + r() * 8;
      const rz = 7 + r() * 6;
      const ang = r() * 6.28;
      if (free(px, pz, 14)) {
        used.push([px, pz, 14]);
        add(sPondShore, px, 0.01, pz, rx, 1, rz, ang, 0xffffff);
        add(sPond, px, 0.02, pz, rx, 1, rz, ang, 0xffffff);
      }
    }
  }

  // trees: organic scattered groves & hedgerows (natural muted Indian olive/neem/sage foliage — no straight military tree walls!)
  const leafPalette = [0x3b542b, 0x465e32, 0x536638, 0x334824, 0x5f6b3a, 0x6c6e3b];
  const tree = (x: number, z: number, tall: boolean) => {
    const s = 0.8 + r() * 0.95;
    if (tall && r() < 0.42) {
      // Ashoka / Eucalyptus highway avenue tree
      add(sTrunk, x, 0, z, 0.75 * s, 2.2 * s, 0.75 * s, 0, 0x5a3b22);
      add(sAshoka, x, 0, z, s, s, s, r() * 6, pick(leafPalette));
      return;
    }
    if (!tall && r() < 0.16) {
      // Wide spreading Banyan tree with prop roots
      add(sTrunk, x, 0, z, 1.3 * s, 3.0 * s, 1.3 * s, 0, 0x523620);
      add(sBanyan, x, 0, z, s, s, s, r() * 6, pick(leafPalette));
      return;
    }
    const th = tall ? 4.4 * s : 2.5 * s;
    add(sTrunk, x, 0, z, s, th, s, 0, 0x5a3b22);
    if (tall) add(sLeaf, x, th + 2.1 * s, z, 1.3 * s, 1.55 * s, 1.3 * s, r() * 6, pick(leafPalette));
    else add(sLeaf, x, th + 1.4 * s, z, 1.6 * s, 1.25 * s, 1.6 * s, r() * 6, pick(leafPalette));
  };
  const treeMult = isForestChunk ? 2.1 : 1.15;
  for (let i = 0; i < Math.round((95 + r() * 150) * density * treeMult); i++) {
    const side = r() < 0.55 ? 1 : -1;
    const x = side * (side === 1 ? 42 + Math.pow(r(), 1.2) * 265 : 46 + Math.pow(r(), 1.2) * 265);
    const z = -r() * PERIOD;
    if (!free(x, z, 4)) continue;
    if ((isForestChunk || isVillageChunk) && r() < 0.18) {
      add(sPalm, x, 0, z, 1, 0.85 + r() * 0.45, 1, r() * 6.28, 0xffffff);
    } else if (isForestChunk && r() < 0.24) {
      add(sBamboo, x, 0, z, 1, 0.9 + r() * 0.4, 1, r() * 6.28, 0x4d7c0f);
    } else {
      tree(x, z, r() < 0.35);
    }
  }
  if (isBridgeChunk && activeRiverCurve) {
    // Riverbank acacia/reeds & mud-bank shrubs tracing the curved river shoreline!
    for (let x = -280; x <= 280; x += 26) {
      if (Math.abs(x) < 48) continue;
      const rc = activeRiverCurve(x);
      for (const sgn of [-1, 1]) {
        const bz = rc.z + sgn * (rc.halfWidth + 5.5 + r() * 8);
        tree(x + (r() - 0.5) * 8, bz, r() < 0.35);
      }
    }
  }
  if (isVillageChunk) {
    // Rural village school & parked tractors cleanly outside West Highway (-43..-29)
    if (free(-58, -420, 9)) {
      used.push([-58, -420, 9]);
      add(sW1, -58, 0, -420, 14, 4.2, 10, 0, 0xfef3c7);
      add(sSlab, -58, 4.2, -420, 14.6, 0.35, 10.6, 0, 0xb91c1c);
    }
    for (let t = 0; t < 4; t++) {
      const tz = -150 - t * 210;
      if (free(-49, tz, 3)) add(sContainer, -49 + (t % 2) * 2, 0, tz, 1.8, 1.4, 3.1, 0, t % 2 === 0 ? 0x16a34a : 0x2563eb);
    }
  }
  // scattered irregular hedgerow clumps along field borders (broken natural spacing)
  for (let i = 0; i < Math.round(28 * density); i++) {
    const side = r() < 0.5 ? 1 : -1;
    const x = side * (42 + r() * 85);
    const z = -r() * PERIOD;
    if (Math.abs(z - RIVER_Z) < 80 || !free(x, z, 4)) continue;
    tree(x, z, r() < 0.45);
  }
  // near-track dry scrub bushes along embankment edge
  for (let i = 0; i < Math.round(70 * density); i++) {
    const x = (r() < 0.5 ? 11 + r() * 4 : -4.5 - r() * 3.5);
    const z = -r() * PERIOD;
    if (Math.abs(z - RIVER_Z) < 55) continue;
    add(sLeaf, x, 0.38, z, 0.48 + r() * 0.35, 0.32 + r() * 0.2, 0.48 + r() * 0.35, r() * 6, pick(leafPalette), true);
  }

  // distribution poles on the right
  for (let z = -10; z > -PERIOD; z -= 45) {
    if (Math.abs(z - RIVER_Z) < 60) continue;
    add(sPole, 9.4, 0, z, 1, 1, 1, 0, 0xffffff, false);
    add(sArm, 9.4, 7.6, z, 1, 1, 1, 0, 0xffffff, false);
  }

  // brick kiln + chimney
  if (r() < 0.3) {
    const kz = -150 - r() * 700;
    const kx = (r() < 0.5 ? 1 : -1) * (75 + r() * 40);
    add(sChim, kx, 0, kz, 1, 34 + r() * 8, 1, 0, 0xffffff, false);
    add(sKilnBase, kx, 0, kz + 26, 34, 3.5, 20, 0, 0xffffff, false);
    used.push([kx, kz, 25]);
  }

  // animals: herds on grass and near ponds / roadside
  const coat = {
    cow: [0xf1ece1, 0xd8b88a, 0x9c6a3a, 0xe8d8c0, 0x5c3b22],
    buff: [0x1a1a1c, 0x2a2523, 0x3a3331],
    goat: [0xf0f0ea, 0x7a5a3a, 0x222222, 0xc9a77a, 0xeeeeee],
  };
  const herds = Math.round((4 + r() * 16) * density);
  for (let h = 0; h < herds; h++) {
    const side = r() < 0.6 ? 1 : -1;
    const hx = side * (side === 1 ? 12 + r() * 45 : 54 + r() * 40);
    const hz = -r() * PERIOD;
    if (Math.abs(hz - RIVER_Z) < 90) continue;
    const kind = r();
    const n = kind < 0.45 ? 3 + Math.floor(r() * 4) : kind < 0.7 ? 3 + Math.floor(r() * 3) : 5 + Math.floor(r() * 6);
    const heading = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const x = hx + (r() - 0.5) * 14, z = hz + (r() - 0.5) * 14;
      const ry = heading + (r() - 0.5) * 1.1;
      if (kind < 0.40) add(sCow, x, 0.02, z, 1, 1, 1, ry, pick(coat.cow));
      else if (kind < 0.62) add(sBuff, x, 0.02, z, 1, 1, 1, ry, pick(coat.buff));
      else if (kind < 0.82) add(sGoat, x, 0.02, z, 1, 1, 1, ry, pick(coat.goat));
      else if (kind < 0.92) add(sDog, x, 0.02, z, 1, 1, 1, ry, pick([0xd97706, 0x18181b, 0xfef3c7]));
      else add(sPeacock, x, 0.02, z, 1, 1, 1, ry, pick([0x1d4ed8, 0x0f766e]));
    }
  }
  // a few cows loitering close to the track
  for (let i = 0; i < 5; i++) if (r() < 0.5 && Math.abs(-100 - i * 190 - RIVER_Z) > 130) add(sCow, 11 + r() * 3, 0.02, -100 - i * 190 - r() * 20, 1, 1, 1, r() * 6.28, pick(coat.cow));

  // Overhead bird flocks (gliding V-shapes high above sky/fields)
  for (let b = 0; b < 12; b++) {
    const bx = (r() - 0.5) * 120;
    const by = 24 + r() * 20;
    const bz = -80 - r() * 820;
    add(sBird, bx, by, bz, 1, 1, 1, r() * 6.28, 0xffffff, false);
  }

    const out: Record<string, Inst[]> = {};
    for (const k of Object.keys(specs)) out[k] = specs[k].items;
    return { items: out, waterGeo: riverWaterGeo, bankGeo: riverBankGeo, terrainWestGeo, terrainEastGeo };
  };

  // ---------- instantiate three copies; each shows the chunk generated for its absolute index
  let capacity: Record<string, number> = {};
  for (let probe = 0; probe < 12; probe++) {
    const b = generate(probe);
    for (const k of Object.keys(b.items)) capacity[k] = Math.max(capacity[k] ?? 0, b.items[k].length);
    b.waterGeo?.dispose();
    b.bankGeo?.dispose();
    b.terrainWestGeo.dispose();
    b.terrainEastGeo.dispose();
  }
  capacity = Object.fromEntries(Object.entries(capacity).map(([k, v]) => [k, Math.ceil(v * 1.5) + 60]));

  const cache = new Map<number, ChunkBundle>();
  const chunkData = (c: number, routeKm?: number) => {
    let d = cache.get(c);
    if (!d) {
      d = generate(c, routeKm);
      cache.set(c, d);
      if (cache.size > 6) {
        const oldKey = cache.keys().next().value as number;
        const old = cache.get(oldKey);
        if (old) {
          old.waterGeo?.dispose();
          old.bankGeo?.dispose();
          old.terrainWestGeo.dispose();
          old.terrainEastGeo.dispose();
        }
        cache.delete(oldKey);
      }
    }
    return d;
  };

  const root = new THREE.Group();
  const white = new THREE.Color(0xffffff);
  const copies = COPIES.map((k) => {
    const g = new THREE.Group();
    const meshes: Array<{ name: string; mesh: THREE.InstancedMesh }> = [];
    for (const name of Object.keys(specs)) {
      const cap = capacity[name];
      if (!cap) continue;
      const mesh = new THREE.InstancedMesh(specs[name].geo, specs[name].mat, cap);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.setColorAt(0, white);
      g.add(mesh);
      meshes.push({ name, mesh });
    }
    const waterMesh = new THREE.Mesh(EMPTY_GEO, waterMat);
    waterMesh.frustumCulled = false;
    waterMesh.receiveShadow = true;
    const bankMesh = new THREE.Mesh(EMPTY_GEO, bankMat);
    bankMesh.frustumCulled = false;
    bankMesh.receiveShadow = true;
    const terrainWest = new THREE.Mesh(EMPTY_GEO, bankMat);
    terrainWest.frustumCulled = false;
    terrainWest.receiveShadow = true;
    const terrainEast = new THREE.Mesh(EMPTY_GEO, bankMat);
    terrainEast.frustumCulled = false;
    terrainEast.receiveShadow = true;
    g.add(terrainWest, terrainEast, bankMesh, waterMesh);
    root.add(g);
    return { k, g, meshes, waterMesh, bankMesh, terrainWest, terrainEast, chunk: Number.NaN };
  });
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  const fill = (cp: (typeof copies)[number], c: number, stationRelZ: number | null, routeKm?: number) => {
    const bundle = chunkData(c, routeKm);
    const data = bundle.items;
    for (const { name, mesh } of cp.meshes) {
      const items = data[name] ?? [];
      const n = Math.min(items.length, capacity[name]);
      mesh.count = n;
      for (let i = 0; i < n; i++) {
        const it = items[i];
        let hidden = false;
        if (it.prot && stationRelZ !== null) {
          const worldZ = it.z + (cp.g.position.z || 0);
          if (worldZ > stationRelZ - 350 && worldZ < stationRelZ + 560) {
            hidden = true;
          }
        }
        mesh.setMatrixAt(i, hidden ? ZERO : it.m);
        mesh.setColorAt(i, it.c ?? white);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    cp.terrainWest.geometry = bundle.terrainWestGeo;
    cp.terrainEast.geometry = bundle.terrainEastGeo;
    const hideBridgeWater = stationRelZ !== null && Math.abs(stationRelZ) < 620;
    if (bundle.waterGeo && bundle.bankGeo && !hideBridgeWater) {
      cp.waterMesh.geometry = bundle.waterGeo;
      cp.bankMesh.geometry = bundle.bankGeo;
      cp.waterMesh.visible = true;
      cp.bankMesh.visible = true;
    } else {
      cp.waterMesh.visible = false;
      cp.bankMesh.visible = false;
    }
    cp.chunk = c;
  };

  const ANIMAL_NAMES = new Set(['cow', 'buffalo', 'goat', 'dog', 'peacock', 'bird', 'boat']);
  const animMat = new THREE.Matrix4();
  const animPos = new THREE.Vector3();
  const animQuat = new THREE.Quaternion();
  const animScale = new THREE.Vector3();
  const animEuler = new THREE.Euler();
  let animClock = 0;

  return {
    group: root,
    update(d: number, dt: number, stationRelZ: number | null = null, darknessFactor = 0, routeDistanceMeters?: number) {
      animClock += dt;
      wallMat.emissiveIntensity = darknessFactor * 0.48;
      streetLampGlowMat.emissiveIntensity = 0.2 + darknessFactor * 2.2;
      const idx = Math.floor(d / PERIOD);
      const w = d - idx * PERIOD;
      const inStationWindow = stationRelZ !== null && Math.abs(stationRelZ) < 1050;
      const baseRouteKm = routeDistanceMeters !== undefined ? routeDistanceMeters / 1000 : undefined;
      for (const cp of copies) {
        const c = idx - cp.k;
        const estChunkKm = baseRouteKm !== undefined ? Math.max(0, baseRouteKm + (c - idx) * 8) : undefined;
        cp.g.position.z = w + cp.k * PERIOD;
        if (c !== cp.chunk || inStationWindow) fill(cp, c, stationRelZ, estChunkKm);

        // Animate cows, buffaloes, goats grazing & overhead birds soaring
        const data = chunkData(c, estChunkKm).items;
        for (const { name, mesh } of cp.meshes) {
          if (!ANIMAL_NAMES.has(name)) continue;
          const items = data[name] ?? [];
          const n = Math.min(items.length, capacity[name]);
          for (let i = 0; i < n; i++) {
            const it = items[i];
            if (it.prot && stationRelZ !== null) {
              const worldZ = it.z + cp.g.position.z;
              if (worldZ > stationRelZ - 350 && worldZ < stationRelZ + 560) continue;
            }
            it.m.decompose(animPos, animQuat, animScale);
            const seed = i * 1.37 + c * 3.1;
            if (name === 'boat') {
              const dir = it.m.elements[2] < 0 ? 1 : -1;
              animPos.x += Math.sin(animClock * 0.22 + seed) * 24 * dir;
              animPos.y += Math.sin(animClock * 1.9 + seed) * 0.08;
              animEuler.set(Math.sin(animClock * 1.6 + seed) * 0.03, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
            } else if (name === 'bird') {
              const ang = animClock * 0.55 + seed;
              animPos.x += Math.cos(ang) * 18;
              animPos.z += Math.sin(ang) * 18;
              animPos.y += Math.sin(animClock * 3.5 + seed) * 1.1;
              animEuler.set(0, -ang + Math.PI / 2, Math.sin(animClock * 6 + seed) * 0.22);
            } else {
              const speed = name === 'goat' ? 0.45 : 0.28;
              const walkR = 2.4;
              const ang = animClock * speed + seed;
              animPos.x += Math.cos(ang) * walkR;
              animPos.z += Math.sin(ang) * walkR;
              const grazePitch = Math.sin(animClock * 2.2 + seed) * 0.08;
              animEuler.set(grazePitch, -ang, 0);
            }
            animQuat.setFromEuler(animEuler);
            animMat.compose(animPos, animQuat, animScale);
            mesh.setMatrixAt(i, animMat);
          }
          mesh.instanceMatrix.needsUpdate = true;
        }
      }
      waterTex.offset.x += dt * 0.075;
      waterTex.offset.y += dt * 0.015;
    },
    dispose() {
      for (const b of cache.values()) {
        b.waterGeo?.dispose();
        b.bankGeo?.dispose();
        b.terrainWestGeo.dispose();
        b.terrainEastGeo.dispose();
      }
      cache.clear();
      for (const d of disposables) d.dispose();
      root.removeFromParent();
    },
  };
}
