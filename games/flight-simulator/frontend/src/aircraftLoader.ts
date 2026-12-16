import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** Sim aircraft id → asset folder under /assets/aircraft. Add a line here (plus config.json/orientation.json) to add a model. */
export const MODEL_PATHS: Record<string, string> = { A20N: 'airbus/a320', B738: 'boeing/b737', A359: 'airbus/a350', A388: 'airbus/a380', B789: 'boeing/b787' };
const BASE = `${import.meta.env.BASE_URL ?? '/'}assets/aircraft/`.replace('//', '/');

interface Orientation { basis: number[][]; centre: number[]; lengthM: number; heightM: number }
export interface LoadedAircraft { root: THREE.Group; wheelBaseM: number; attribution: string }
const cache = new Map<string, Promise<LoadedAircraft | null>>();

/** Loads a licensed GLB, orients it nose = -z / up = +y, scales to `lengthM`, centres it. Resolves null on any failure (caller keeps the procedural model). */
export function loadAircraftGLB(simId: string, lengthM: number): Promise<LoadedAircraft | null> {
  const path = MODEL_PATHS[simId]; if (!path) return Promise.resolve(null);
  const key = `${simId}:${lengthM}`; const hit = cache.get(key); if (hit) return hit.then((r) => r && { ...r, root: r.root.clone(true) });
  const p = (async () => {
    try {
      const [cfg, ori] = await Promise.all([fetch(`${BASE}${path}/config.json`).then((r) => r.json()), fetch(`${BASE}${path}/orientation.json`).then((r) => r.json() as Promise<Orientation>)]);
      const gltf = await new GLTFLoader().loadAsync(`${BASE}${path}/${cfg.model}`);
      gltf.scene.updateMatrixWorld(true);
      const [r, u, b] = ori.basis; const k = lengthM / ori.lengthM;
      // rows are model-space → (right, up, back). three's Matrix4.set is row-major.
      const m = new THREE.Matrix4().set(r[0], r[1], r[2], 0, u[0], u[1], u[2], 0, b[0], b[1], b[2], 0, 0, 0, 0, 1);
      const pivot = new THREE.Group(); pivot.add(gltf.scene);
      gltf.scene.position.set(-ori.centre[0], -ori.centre[1], -ori.centre[2]); // note: centre is in post-node-transform space, node transform is applied by three
      const wrap = new THREE.Group(); wrap.add(pivot); wrap.applyMatrix4(m); wrap.scale.multiplyScalar(k);
      const root = new THREE.Group(); root.add(wrap);
      root.traverse((o) => { const me = o as THREE.Mesh; if (me.isMesh) { me.castShadow = true; me.frustumCulled = true; } });
      return { root, wheelBaseM: (ori.heightM * k) / 2, attribution: cfg.source.attribution as string };
    } catch (e) { console.warn('[aircraft] GLB load failed, using procedural model', e); return null; }
  })();
  cache.set(key, p); return p;
}
