import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { interpolateGC } from './geo';
import type { Airport } from '@s28a/flight-contracts';

const R = 1;
const toVec = (lat: number, lon: number, r = R) => { const phi = ((90 - lat) * Math.PI) / 180, th = ((lon + 180) * Math.PI) / 180; return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)); };

/** Real 3D globe (NASA Blue Marble relief texture, public domain) with airports and the planned great-circle route. */
export function Globe({ airports, from, to, onPick, height = 360 }: { airports: Airport[]; from?: string; to?: string; onPick?: (iata: string) => void; height?: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const pickRef = useRef(onPick); pickRef.current = onPick;
  useEffect(() => {
    const el = ref.current!; const w = el.clientWidth || 600, h = height;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio)); renderer.setSize(w, h); el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(); const cam = new THREE.PerspectiveCamera(40, w / h, 0.05, 50);
    const A = airports.find((a) => a.iata === from), B = airports.find((a) => a.iata === to);
    const focus = A && B ? interpolateGC(A.lat, A.lon, B.lat, B.lon, 0.5) : A ? [A.lat, A.lon] : [22, 79];
    const dist = A && B ? 2.3 : 2.6; cam.position.copy(toVec(focus[0], focus[1], dist));
    const tex = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/earth_2048.jpg`); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const globe = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 })); scene.add(globe);
    const atm = new THREE.Mesh(new THREE.SphereGeometry(R * 1.025, 64, 48), new THREE.MeshBasicMaterial({ color: 0x3b9cff, transparent: true, opacity: 0.12, side: THREE.BackSide })); scene.add(atm);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9)); const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(3, 2, 4); scene.add(sun);
    const pick: THREE.Mesh[] = [];
    for (const a of airports) {
      const hot = a.iata === from || a.iata === to;
      const m = new THREE.Mesh(new THREE.SphereGeometry(hot ? 0.016 : 0.009, 10, 8), new THREE.MeshBasicMaterial({ color: hot ? 0xffb800 : a.category === 'INTERNATIONAL' ? 0x00a8ff : 0xffffff }));
      m.position.copy(toVec(a.lat, a.lon, R * 1.004)); m.userData.iata = a.iata; globe.add(m); pick.push(m);
    }
    if (A && B) { const pts: THREE.Vector3[] = []; for (let i = 0; i <= 64; i++) { const [la, lo] = interpolateGC(A.lat, A.lon, B.lat, B.lon, i / 64); pts.push(toVec(la, lo, R * (1.004 + 0.03 * Math.sin((i / 64) * Math.PI)))); }
      globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xffb800 }))); }
    const controls = new OrbitControls(cam, renderer.domElement); controls.enablePan = false; controls.minDistance = 1.15; controls.maxDistance = 4; controls.enableDamping = true; controls.rotateSpeed = 0.5; controls.zoomSpeed = 0.6;
    const ray = new THREE.Raycaster(); ray.params.Points = { threshold: 0.02 };
    const onClick = (e: MouseEvent) => { const r = renderer.domElement.getBoundingClientRect(); const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(v, cam); const hit = ray.intersectObjects(pick, false)[0]; if (hit) pickRef.current?.(hit.object.userData.iata as string); };
    renderer.domElement.addEventListener('click', onClick);
    let raf = 0; const loop = () => { raf = requestAnimationFrame(loop); controls.update(); renderer.render(scene, cam); }; loop();
    const onResize = () => { const nw = el.clientWidth; renderer.setSize(nw, h); cam.aspect = nw / h; cam.updateProjectionMatrix(); };
    window.addEventListener('resize', onResize);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); renderer.domElement.removeEventListener('click', onClick); controls.dispose(); tex.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); };
  }, [airports, from, to, height]);
  return <div ref={ref} className="fl-globe" style={{ height }} />;
}
