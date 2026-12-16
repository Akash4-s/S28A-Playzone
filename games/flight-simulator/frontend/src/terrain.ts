import * as THREE from 'three';

/** Real-elevation terrain (SRTM-derived grids built offline by tools/build_terrain.py). Grid is north-up, GRID×GRID Int16, 90 km square centred on the airport reference point. */
const BASE = `${import.meta.env.BASE_URL ?? '/'}data/terrain/`.replace('//', '/');
interface Index { grid: number; halfSizeM: number }
let indexP: Promise<Index | null> | null = null;
const dataCache = new Map<string, Promise<Int16Array | null>>();
const loadIndex = () => (indexP ??= fetch(`${BASE}index.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
const loadGrid = (iata: string) => { let p = dataCache.get(iata); if (!p) { p = fetch(`${BASE}${iata}.bin`).then(async (r) => (r.ok ? new Int16Array(await r.arrayBuffer()) : null)).catch(() => null); dataCache.set(iata, p); } return p; };

export interface Terrain { mesh: THREE.Mesh; /** metres relative to the runway (0 = runway level); positive up */ heightAt(x: number, z: number): number }
const smooth = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
const hash = (a: number, b: number) => { let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Builds a terrain mesh in the world frame used by world.ts (runway along z, aircraft heads -z, +x right of the runway heading).
 *  Relief is blended to flat around the runway/apron so the procedural airport sits on level ground. Returns null if no data (caller keeps the flat ground). */
export async function buildTerrain(iata: string, headingDeg: number, runwayLen: number, baseColor: number): Promise<Terrain | null> {
  const [idx, grid] = await Promise.all([loadIndex(), loadGrid(iata)]);
  if (!idx || !grid || grid.length !== idx.grid * idx.grid) return null;
  const N = idx.grid, half = idx.halfSizeM, cell = (2 * half) / (N - 1), SIZE = 60000, SEG = 240;
  const h = (headingDeg * Math.PI) / 180, fN = Math.cos(h), fE = Math.sin(h), rN = -Math.sin(h), rE = Math.cos(h);
  const ref = grid[((N - 1) / 2) * N + (N - 1) / 2];
  const sample = (x: number, z: number) => { // world (x right, z back) → bilinear grid sample (metres ASL)
    const north = x * rN + -z * fN, east = x * rE + -z * fE;
    const gx = Math.min(N - 1.001, Math.max(0, (east + half) / cell)), gy = Math.min(N - 1.001, Math.max(0, (half - north) / cell));
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    return (grid[y0 * N + x0] * (1 - fx) + grid[y0 * N + x0 + 1] * fx) * (1 - fy) + (grid[(y0 + 1) * N + x0] * (1 - fx) + grid[(y0 + 1) * N + x0 + 1] * fx) * fy;
  };
  const flatX = 1500, flatZ = runwayLen / 2 + 1500, blend = 4500;
  const rel = (x: number, z: number) => { const d = Math.hypot(Math.max(Math.abs(x) - flatX, 0), Math.max(Math.abs(z) - flatZ, 0)); return (Math.max(sample(x, z), 0) - Math.max(ref, 0)) * smooth(d / blend); };
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute; const col = new Float32Array(pos.count * 3); const base = new THREE.Color(baseColor);
  const water = new THREE.Color(0x2a5d8a), rock = new THREE.Color(0x7d7468), snow = new THREE.Color(0xf2f5f8), scree = new THREE.Color(0x9a8f7c), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), abs = sample(x, z), y = rel(x, z); pos.setY(i, y - 0.1);
    if (abs <= 1 && Math.abs(x) > flatX) { c.copy(water); pos.setY(i, Math.min(y, -Math.max(ref, 0)) - 0.1); }
    else { const absBlend = Math.max(abs, 0); c.copy(base); if (absBlend > 2200) c.lerp(scree, smooth((absBlend - 2200) / 1200)); if (absBlend > 3600) c.lerp(rock, smooth((absBlend - 3600) / 800)); if (absBlend > 4900) c.lerp(snow, smooth((absBlend - 4900) / 500));
      const k = 0.92 + hash(Math.round(x / 150), Math.round(z / 150)) * 0.16; c.multiplyScalar(k); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); mesh.receiveShadow = true;
  return { mesh, heightAt: rel };
}
