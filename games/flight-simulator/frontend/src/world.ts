import * as THREE from 'three';
import { buildTerrain } from './terrain';
import type { AircraftSpec, Airport, Airline, Runway, TimeOfDay, WeatherPreset } from '@s28a/flight-contracts';

/** Procedural airport + aircraft models. Layout varies by airport category/environment (not terrain-accurate). */
function rng(seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }

export interface AirportWorld { group: THREE.Group; runwayLen: number; runwayWidth: number; thresholdZ: number; endZ: number; update(t: number): void; dispose(): void; /** terrain height relative to runway level once real terrain has loaded, else null */ terrainAt(x: number, z: number): number | null }

const mat = (c: number | string, o: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, ...o });

function labelTexture(text: string): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#2b2f36'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f5f5f5'; g.font = 'bold 150px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 138);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

export function buildAirportWorld(ap: Airport, rwy: Runway, end: 'le' | 'he', weather: WeatherPreset, time: TimeOfDay): AirportWorld {
  const g = new THREE.Group(); const r = rng(ap.iata + end);
  const L = Math.max(600, rwy.lengthM); const W = Math.max(18, rwy.widthM ?? (L > 2500 ? 45 : 30));
  const tz = L / 2, ez = -L / 2; // threshold (start) at +z, far end at -z; aircraft heads -z
  const night = time === 'NIGHT';
  const env = ap.environment;
  // ground
  const groundCol = env === 'DESERT' ? 0xc9a96a : env === 'MOUNTAIN' ? 0x7a8a5a : env === 'NORTHEAST' ? 0x2f6b2f : env === 'METRO' ? 0x6b7a4d : 0x587a3a;
  const gtex = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!; const base = new THREE.Color(groundCol); x.fillStyle = `#${base.getHexString()}`; x.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`; x.fillRect(r() * 256, r() * 256, 8 + r() * 30, 8 + r() * 30); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(160, 160); t.anisotropy = 4; return t; })();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000), new THREE.MeshStandardMaterial({ map: gtex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.05; ground.receiveShadow = true; g.add(ground);
  // runway
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(W, L), mat(0x35383d, { roughness: 0.95 })); rw.rotation.x = -Math.PI / 2; rw.position.y = 0.02; g.add(rw);
  const mark = mat(0xf2f2f2, { roughness: 0.8 });
  const addMark = (w: number, l: number, x: number, z: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mark); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.04, z); g.add(m); };
  for (let z = ez + 60; z < tz - 60; z += 50) addMark(0.9, 28, 0, z); // centreline
  for (const sz of [tz - 14, ez + 14]) for (let i = -4; i <= 4; i++) if (i) addMark(1.8, 24, i * (W / 10), sz - Math.sign(sz) * 0); // threshold bars
  for (const k of [300, 450]) { addMark(3, 22, -W * 0.27, tz - k); addMark(3, 22, W * 0.27, tz - k); } // aiming points / zone marks
  const numTex = labelTexture(rwy[end]); const num = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.5, W * 0.5), new THREE.MeshBasicMaterial({ map: numTex, transparent: true, opacity: 0.85 })); num.rotation.set(-Math.PI / 2, 0, 0); num.position.set(0, 0.05, tz - 60); g.add(num);
  // shoulders / overrun
  for (const sz of [tz + 60, ez - 60]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(W, 120), mat(0x2b2e33)); o.rotation.x = -Math.PI / 2; o.position.set(0, 0.015, sz); g.add(o); }
  // taxiway + apron on the right side
  const tx = W / 2 + 60;
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(22, L * 0.8), mat(0x3d4046)); tw.rotation.x = -Math.PI / 2; tw.position.set(tx, 0.02, 0); g.add(tw);
  for (const z of [tz - L * 0.1, ez + L * 0.1]) { const c = new THREE.Mesh(new THREE.PlaneGeometry(tx - W / 2, 18), mat(0x3d4046)); c.rotation.x = -Math.PI / 2; c.position.set((tx + W / 2) / 2, 0.02, z); g.add(c); }
  const apronW = ap.category === 'INTERNATIONAL' ? 260 : ap.category === 'DOMESTIC' ? 170 : 110; const apronL = ap.category === 'INTERNATIONAL' ? 900 : ap.category === 'DOMESTIC' ? 520 : 260;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(apronW, apronL), mat(0x4a4d53)); apron.rotation.x = -Math.PI / 2; apron.position.set(tx + 11 + apronW / 2, 0.02, 0); g.add(apron);
  // terminal(s)
  const tcol = [0xdfe6ee, 0xc9d3de, 0xe8dcc6][Math.floor(r() * 3)];
  const tH = ap.category === 'INTERNATIONAL' ? 22 : ap.category === 'DOMESTIC' ? 14 : 8;
  const tLen = ap.category === 'INTERNATIONAL' ? 520 : ap.category === 'DOMESTIC' ? 260 : 90; const tWid = ap.category === 'INTERNATIONAL' ? 70 : ap.category === 'DOMESTIC' ? 46 : 28;
  const tx0 = tx + 11 + apronW + tWid / 2 + 10;
  const term = new THREE.Mesh(new THREE.BoxGeometry(tWid, tH, tLen), mat(tcol, { roughness: 0.6 })); term.position.set(tx0, tH / 2, 0); term.castShadow = true; g.add(term);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(tWid * 1.02, tH * 0.35, tLen * 0.98), mat(0x2d4a63, { roughness: 0.2, metalness: 0.5 })); glass.position.set(tx0 - 0.5, tH * 0.55, 0); g.add(glass);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(tWid + 14, 2.5, tLen + 14), mat(env === 'MOUNTAIN' ? 0x8b3a3a : 0x6b7f94)); roof.position.set(tx0, tH + 1.2, 0); g.add(roof);
  if (ap.category === 'INTERNATIONAL') { // second pier + jet bridges
    const pier = new THREE.Mesh(new THREE.BoxGeometry(24, 9, 480), mat(tcol)); pier.position.set(tx + 11 + apronW * 0.55, 4.5, 0); g.add(pier);
  }
  // control tower
  const tower = new THREE.Group(); const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, ap.category === 'INTERNATIONAL' ? 46 : 28, 12), mat(0xe9eef3)); shaft.position.y = (ap.category === 'INTERNATIONAL' ? 23 : 14); tower.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(7, 5, 7, 12), mat(0x3a5b78, { metalness: 0.4, roughness: 0.25 })); cab.position.y = (ap.category === 'INTERNATIONAL' ? 49 : 31); tower.add(cab); tower.position.set(tx + 40, 0, L * 0.18); g.add(tower);
  // hangars
  const nH = ap.category === 'INTERNATIONAL' ? 4 : ap.category === 'DOMESTIC' ? 2 : 1;
  for (let i = 0; i < nH; i++) { const h = new THREE.Mesh(new THREE.BoxGeometry(44, 16, 60), mat(0x8e98a3)); h.position.set(tx0 + 20, 8, -L * 0.3 - i * 90); g.add(h); }
  // parked aircraft (simple), ground vehicles
  const parked = ap.category === 'INTERNATIONAL' ? 9 : ap.category === 'DOMESTIC' ? 4 : 1;
  for (let i = 0; i < parked; i++) { const m = miniAirliner(ap.category === 'REGIONAL' ? 0.55 : 1, [0xe8eef5, 0xd34a3a, 0x2f5fb0, 0xf29b30][i % 4]); m.position.set(tx + 11 + apronW * 0.5 + (r() - 0.5) * 20, 0, -apronL / 2 + 60 + i * (apronL - 100) / Math.max(1, parked)); m.rotation.y = Math.PI / 2 * (r() > 0.5 ? 1 : 3) + (r() - 0.5) * 0.15; g.add(m); }
  for (let i = 0; i < 14; i++) { const v = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.8, 4.5), mat([0xf5c518, 0xffffff, 0xd94a3a][i % 3])); v.position.set(tx + 20 + r() * (apronW - 10), 0.9, (r() - 0.5) * apronL); v.rotation.y = r() * 6; g.add(v); }
  // environment dressing
  const dress = new THREE.Group(); g.add(dress);
  const hills = env === 'MOUNTAIN' || env === 'NORTHEAST' ? 34 : 6;
  for (let i = 0; i < hills; i++) { const ang = r() * Math.PI * 2; const dist = 4500 + r() * 9000; const hgt = (env === 'MOUNTAIN' ? 900 + r() * 2600 : env === 'NORTHEAST' ? 300 + r() * 700 : 80 + r() * 200); const rad = hgt * (1.3 + r());
    const cone = new THREE.Mesh(new THREE.ConeGeometry(rad, hgt, 7), mat(env === 'MOUNTAIN' && hgt > 1600 ? 0xdfe6ee : 0x4f6b3a)); cone.position.set(Math.cos(ang) * dist, hgt / 2 - 5, Math.sin(ang) * dist); dress.add(cone); }
  if (env === 'COASTAL' || env === 'ISLAND') { const sea = new THREE.Mesh(new THREE.PlaneGeometry(env === 'ISLAND' ? 60000 : 30000, 60000), mat(0x1c5f8a, { roughness: 0.3, metalness: 0.2 })); sea.rotation.x = -Math.PI / 2; sea.position.set(env === 'ISLAND' ? 0 : -16000, 0.0, 0); dress.add(sea); if (env === 'ISLAND') { ground.scale.set(0.12, 0.12, 0.12); } }
  if (env === 'METRO') for (let i = 0; i < 160; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(30 + r() * 60, 20 + r() * 110, 30 + r() * 60), mat([0xbfc7d1, 0xa8b2bf, 0xd8cdb8][i % 3])); const ang = r() * Math.PI * 2; const dist = 2200 + r() * 3800; b.position.set(Math.cos(ang) * dist, b.geometry.parameters.height / 2, Math.sin(ang) * dist); dress.add(b); }
  if (env === 'DESERT') for (let i = 0; i < 20; i++) { const d = new THREE.Mesh(new THREE.SphereGeometry(120 + r() * 200, 12, 6), mat(0xc4a265)); d.scale.y = 0.18; d.position.set((r() - 0.5) * 12000, 0, (r() - 0.5) * 12000); dress.add(d); }
  // trees / fields around
  const treeG = new THREE.ConeGeometry(4, 12, 6); const trunk = mat(0x2f5d2a);
  const trees = new THREE.InstancedMesh(treeG, trunk, 500); const dm = new THREE.Object3D();
  for (let i = 0; i < 500; i++) { const ang = r() * Math.PI * 2; const dist = 250 + r() * 5000; dm.position.set(Math.cos(ang) * dist, 6, Math.sin(ang) * dist); if (Math.abs(dm.position.x) < 400 && Math.abs(dm.position.z) < L * 0.8) dm.position.x += 700; dm.scale.setScalar(0.7 + r() * 1.2); dm.updateMatrix(); trees.setMatrixAt(i, dm.matrix); }
  if (env !== 'DESERT' && env !== 'ISLAND') dress.add(trees);
  // lights
  const lightPts: THREE.Vector3[] = []; const lc: number[] = [];
  for (let z = ez; z <= tz; z += 30) { for (const x of [-W / 2 - 1, W / 2 + 1]) { lightPts.push(new THREE.Vector3(x, 0.4, z)); lc.push(1, 1, 0.9); } }
  for (let i = 0; i < 12; i++) for (const x of [-W / 2 - 1, W / 2 + 1]) { lightPts.push(new THREE.Vector3(x, 0.4, tz + 10 + i * 4)); lc.push(0.2, 1, 0.2); } // green threshold
  for (let k = 1; k <= 18; k++) { for (const x of [0, -4, 4]) { lightPts.push(new THREE.Vector3(x, 0.8, tz + 120 + k * 60)); lc.push(1, 1, 1); } } // approach lights
  const lg = new THREE.BufferGeometry().setFromPoints(lightPts); lg.setAttribute('color', new THREE.Float32BufferAttribute(lc, 3));
  const lightsMat = new THREE.PointsMaterial({ size: night ? 3.2 : 1.5, vertexColors: true, sizeAttenuation: true, transparent: true, opacity: night ? 1 : 0.35 });
  g.add(new THREE.Points(lg, lightsMat));
  // PAPI-ish glide lights (red/white) left of runway
  // ---- sky / light / fog
  const sky = weather.sky;
  const dayCol = new THREE.Color(sky); const nightCol = new THREE.Color(0x050a18); const duskCol = new THREE.Color(0xe08a4c);
  const skyCol = time === 'NIGHT' ? nightCol : time === 'DAWN' || time === 'DUSK' ? dayCol.clone().lerp(duskCol, 0.55) : dayCol;
  const fogFar = Math.max(1500, weather.visibilityKm * 1000 * 1.4);
  const scene = { skyCol, fogFar };
  g.userData.scene = scene;
  const sun = new THREE.DirectionalLight(time === 'NIGHT' ? 0x6688cc : time === 'DAY' ? 0xffffff : 0xffb36b, time === 'NIGHT' ? 0.25 : 1.15); sun.position.set(-3000, time === 'DAY' ? 5000 : 1200, 1500); g.add(sun);
  g.add(new THREE.HemisphereLight(skyCol, 0x3a4a2a, time === 'NIGHT' ? 0.3 : 0.75));
  // real terrain (async; flat procedural ground stays until it loads or if unavailable)
  let terrain: { heightAt(x: number, z: number): number } | null = null; let gone = false;
  const hdg = (end === 'le' ? rwy.leHeading : rwy.heHeading) ?? 0;
  buildTerrain(ap.iata, hdg, L, groundCol).then((t) => {
    if (!t || gone) return; terrain = t; ground.visible = false; g.add(t.mesh);
    dress.children.forEach((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && (m.geometry.type === 'ConeGeometry' || m.geometry.type === 'PlaneGeometry')) m.visible = false; });
  });
  let acc = 0;
  return { terrainAt: (x: number, z: number) => (terrain ? terrain.heightAt(x, z) : null), group: g, runwayLen: L, runwayWidth: W, thresholdZ: tz, endZ: ez, update(t) { acc += t; lightsMat.opacity = night ? 0.85 + 0.15 * Math.sin(acc * 3) : 0.35; },
    dispose() { gone = true; g.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); const mm = m.material as THREE.Material | THREE.Material[] | undefined; if (mm) (Array.isArray(mm) ? mm : [mm]).forEach((x) => x.dispose()); }); } };
}

function miniAirliner(scale: number, color: number): THREE.Group {
  const g = new THREE.Group(); const body = mat(0xf2f4f7, { roughness: 0.5 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 38 * scale, 10), body); fus.rotation.x = Math.PI / 2; fus.position.y = 3.5; g.add(fus);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2, 10, 8), body); nose.position.set(0, 3.5, -19 * scale); g.add(nose);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34 * scale, 0.5, 6 * scale), mat(0xdfe5ea)); wing.position.set(0, 3, 2 * scale); g.add(wing);
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.6, 7 * scale, 5 * scale), mat(color)); tail.position.set(0, 7, 17 * scale); g.add(tail);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(12 * scale, 0.4, 3 * scale), body); stab.position.set(0, 4, 17 * scale); g.add(stab);
  return g;
}

/** Aircraft model: different silhouettes for jet / turboprop / piston, with livery colours. */
export function buildAircraftModel(ac: AircraftSpec, airline: Airline | null): { group: THREE.Group; gearGroup: THREE.Group; props: THREE.Object3D[]; navLights: THREE.PointLight[] } {
  const g = new THREE.Group(); const [c1, c2, c3] = airline?.colors ?? ['#e8edf2', '#1677ff', '#ffb800'];
  const sc = ac.lengthM / 38;
  const white = mat(c1, { roughness: 0.4, metalness: 0.15 }); const accent = mat(c2, { roughness: 0.5 }); const trim = mat(c3, { roughness: 0.5 }); const dark = mat(0x1b1f26, { roughness: 0.6 }); const glass = mat(0x0c1a2b, { roughness: 0.1, metalness: 0.6 });
  const L = ac.lengthM, span = ac.wingspanM; const fr = ac.kind === 'piston' ? 0.65 : ac.kind === 'turboprop' ? 1.35 : 1.9;
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(fr, fr * (ac.kind === 'piston' ? 0.8 : 0.9), L * 0.82, 16), white); fus.rotation.x = Math.PI / 2; fus.position.z = 0; g.add(fus);
  const noseM = new THREE.Mesh(new THREE.SphereGeometry(fr, 16, 12), white); noseM.scale.set(1, 1, ac.kind === 'jet' ? 1.8 : 1.3); noseM.position.z = -L * 0.41 - fr * 0.4; g.add(noseM);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(fr * 0.9, L * 0.18, 16), white); tailCone.rotation.x = -Math.PI / 2; tailCone.position.z = L * 0.5; g.add(tailCone);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(fr * 1.01, fr * 1.01, L * 0.62, 16, 1, true), accent); stripe.rotation.x = Math.PI / 2; stripe.scale.set(1, 1, 1); stripe.position.set(0, -fr * 0.05, 0.02 * L); const stripeS = new THREE.Mesh(new THREE.CylinderGeometry(fr * 1.012, fr * 1.012, L * 0.62, 16, 1, true, 0, 0.5), trim); stripeS.rotation.x = Math.PI / 2; stripeS.position.copy(stripe.position); g.add(stripe, stripeS);
  const wingY = ac.kind === 'jet' ? -fr * 0.55 : fr * 0.75; const sweep = ac.kind === 'jet' ? 0.35 : 0.05;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(span, 0.35, L * (ac.kind === 'jet' ? 0.17 : 0.13)), white); wing.position.set(0, wingY, L * 0.02); g.add(wing);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.BoxGeometry(span / 2 * 0.98, 0.3, L * 0.14), white); w.position.set(s * span * 0.25, wingY, L * 0.02 + sweep * span * 0.25); w.rotation.z = s * -0.03; g.add(w);
    if (ac.kind === 'jet') { const wl = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.4 * sc, 1.6 * sc), accent); wl.position.set(s * span * 0.495, wingY + 1.1 * sc, L * 0.02 + sweep * span * 0.5); g.add(wl); } }
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.4, L * 0.17, L * 0.15), accent); fin.position.set(0, fr + L * 0.07, L * 0.42); fin.rotation.x = -0.15; g.add(fin);
  const stab = new THREE.Mesh(new THREE.BoxGeometry(span * 0.36, 0.3, L * 0.07), white); stab.position.set(0, ac.kind === 'turboprop' ? fr + L * 0.16 : fr * 0.2, L * 0.44); g.add(stab);
  const wind = new THREE.Mesh(new THREE.BoxGeometry(fr * 1.5, fr * 0.45, fr * 1.1), glass); wind.position.set(0, fr * 0.55, -L * 0.41 - fr * 0.3); g.add(wind);
  const props: THREE.Object3D[] = [];
  if (ac.kind === 'jet') { for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * sc * 1.1, 1.0 * sc * 1.1, 4.2 * sc, 14), dark); e.rotation.x = Math.PI / 2; e.position.set(s * span * 0.2, wingY - 1.2 * sc, L * 0.0 - 1.8 * sc); g.add(e); const f = new THREE.Mesh(new THREE.CylinderGeometry(1.0 * sc, 1.0 * sc, 0.2, 14), mat(0x9aa3ad, { metalness: 0.8 })); f.rotation.x = Math.PI / 2; f.position.set(s * span * 0.2, wingY - 1.2 * sc, -4 * sc); g.add(f); } }
  else if (ac.kind === 'turboprop') { for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 4.2, 10), dark); e.rotation.x = Math.PI / 2; e.position.set(s * span * 0.18, wingY, -L * 0.02); g.add(e); const p = new THREE.Group(); for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 3.4, 0.05), dark); b.rotation.z = (i / 6) * Math.PI * 2; p.add(b); } p.position.set(s * span * 0.18, wingY, -L * 0.02 - 2.2); g.add(p); props.push(p); } }
  else { const p = new THREE.Group(); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.9, 0.04), dark); b.rotation.z = i * Math.PI / 2; p.add(b); } p.position.set(0, 0, -L * 0.5 - 0.1); g.add(p); props.push(p); }
  const gearGroup = new THREE.Group();
  const gearAt = (x: number, y: number, z: number, r: number) => { const w = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 0.55, 12), dark); w.rotation.z = Math.PI / 2; w.position.set(x, y, z); const strut = new THREE.Mesh(new THREE.BoxGeometry(0.18, Math.abs(y) - fr * 0.3, 0.18), dark); strut.position.set(x, y / 2 - fr * 0.1, z); gearGroup.add(w, strut); };
  const gy = -(fr + (ac.kind === 'piston' ? 0.2 : ac.kind === 'turboprop' ? 0.9 : 1.1 * sc * 1.4)); const wr = ac.kind === 'piston' ? 0.28 : ac.kind === 'turboprop' ? 0.42 : 0.55;
  gearAt(0, gy, -L * 0.3, wr); gearAt(-fr * 1.6, gy, L * 0.06, wr); gearAt(fr * 1.6, gy, L * 0.06, wr);
  g.add(gearGroup);
  const nav: THREE.PointLight[] = [];
  const nl = (x: number, y: number, z: number, c: number) => { const l = new THREE.PointLight(c, 0.6, 60); l.position.set(x, y, z); g.add(l); const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: c })); s.position.copy(l.position); g.add(s); nav.push(l); };
  nl(-span / 2, wingY, L * 0.03, 0xff2222); nl(span / 2, wingY, L * 0.03, 0x22ff44); nl(0, fr + 0.2, L * 0.5, 0xffffff);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  g.userData.groundY = -gy + wr; // wheel base below CG
  return { group: g, gearGroup, props, navLights: nav };
}
