import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { buildRealCoachMesh, buildRealWap7Mesh, liveryFor } from '../trainModels';
import { createRealisticTreeLibrary } from '../world/realisticTrees';

interface LobbyBackdropProps {
  trainNumber: string;
  trainName: string;
  weather: string;
  headlights: boolean;
  reverser: -1 | 0 | 1;
  quality: 'HIGH' | 'MEDIUM' | 'LOW';
}

export function LobbyBackdrop({ trainNumber, trainName, weather, headlights, reverser, quality }: LobbyBackdropProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef({ weather, headlights, reverser, livery: liveryFor(trainName, trainNumber) });
  stateRef.current = { weather, headlights, reverser, livery: liveryFor(trainName, trainNumber) };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: quality !== 'LOW', powerPreference: 'low-power' });
    } catch {
      return;
    }

    const r = renderer;
    const isRain = stateRef.current.weather === 'RAIN';
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === 'HIGH' ? 1.75 : 1.15));
    r.setSize(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    host.innerHTML = '';
    host.appendChild(r.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x1f2d42, 0.0048);
    scene.fog = fog;
    scene.background = new THREE.Color(0x172438);

    const camera = new THREE.PerspectiveCamera(
      48,
      (host.clientWidth || window.innerWidth) / Math.max(1, host.clientHeight || window.innerHeight),
      0.3,
      900,
    );
    camera.position.set(1.4, 2.35, 18);

    const disposables: Array<{ dispose: () => void }> = [];
    const track = <T extends { dispose: () => void }>(o: T): T => {
      disposables.push(o);
      return o;
    };

    // Sunrise / Golden-hour sky
    const sky = new Sky();
    sky.scale.setScalar(1000);
    const sunDir = new THREE.Vector3(0.28, 0.14, -1).normalize();
    sky.material.uniforms.turbidity.value = isRain ? 12 : 4.2;
    sky.material.uniforms.rayleigh.value = isRain ? 0.9 : 2.3;
    sky.material.uniforms.mieCoefficient.value = 0.012;
    sky.material.uniforms.mieDirectionalG.value = 0.86;
    sky.material.uniforms.sunPosition.value.copy(sunDir);
    scene.add(sky);
    track(sky.geometry);
    track(sky.material);

    const hemi = new THREE.HemisphereLight(0xfde68a, 0x1e293b, 0.9);
    const sun = new THREE.DirectionalLight(0xffcf87, 2.2);
    sun.position.set(40, 24, -160);
    const fill = new THREE.DirectionalLight(0x60a5fa, 0.55);
    fill.position.set(-40, 20, 40);
    scene.add(hemi, sun, fill);

    // Earth & Ballast Embankment
    const groundMat = track(new THREE.MeshStandardMaterial({ color: 0x3f4a32, roughness: 0.98 }));
    const ground = new THREE.Mesh(track(new THREE.PlaneGeometry(520, 620)), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.04, -140);
    scene.add(ground);

    const ballastMat = track(new THREE.MeshStandardMaterial({ color: 0x4b4640, roughness: 0.95 }));
    for (const tx of [-5.2, 0, 5.2]) {
      const b = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.24, 540)), ballastMat);
      b.position.set(tx, 0.08, -140);
      scene.add(b);
    }

    // Steel Rails & Concrete Sleepers (Instanced)
    const sleeperGeo = track(new THREE.BoxGeometry(2.45, 0.13, 0.28));
    const sleeperMat = track(new THREE.MeshStandardMaterial({ color: 0x7c7f85, roughness: 0.9 }));
    const railGeo = track(new THREE.BoxGeometry(0.11, 0.16, 540));
    const railMat = track(new THREE.MeshStandardMaterial({ color: 0xb8c0cc, roughness: 0.3, metalness: 0.8 }));
    const sleepInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, 3 * 220);
    const mtx = new THREE.Matrix4();
    let si = 0;
    for (const tx of [-5.2, 0, 5.2]) {
      for (const rx of [-0.84, 0.84]) {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(tx + rx, 0.28, -140);
        scene.add(rail);
      }
      for (let z = 30; z >= -360; z -= 1.8) {
        if (si < sleepInst.count) {
          mtx.makeTranslation(tx, 0.20, z);
          sleepInst.setMatrixAt(si++, mtx);
        }
      }
    }
    sleepInst.count = si;
    sleepInst.instanceMatrix.needsUpdate = true;
    scene.add(sleepInst);

    // OHE Masts & Overhead Catenary Wire
    const mastMat = track(new THREE.MeshStandardMaterial({ color: 0x264b3b, roughness: 0.65, metalness: 0.35 }));
    const wireMat = track(new THREE.MeshBasicMaterial({ color: 0x94a3b8 }));
    const mastPostGeo = track(new THREE.BoxGeometry(0.22, 6.8, 0.22));
    const mastArmGeo = track(new THREE.BoxGeometry(3.2, 0.14, 0.14));
    for (let z = 14; z >= -290; z -= 42) {
      const mL = new THREE.Mesh(mastPostGeo, mastMat);
      mL.position.set(-8.1, 3.4, z);
      const aL = new THREE.Mesh(mastArmGeo, mastMat);
      aL.position.set(-6.4, 5.65, z);
      const mR = new THREE.Mesh(mastPostGeo, mastMat);
      mR.position.set(8.1, 3.4, z);
      const aR = new THREE.Mesh(mastArmGeo, mastMat);
      aR.position.set(6.4, 5.65, z);
      scene.add(mL, aL, mR, aR);
    }
    const wireGeo = track(new THREE.BoxGeometry(0.03, 0.03, 520));
    for (const tx of [-5.2, 0, 5.2]) {
      const w = new THREE.Mesh(wireGeo, wireMat);
      w.position.set(tx, 5.45, -140);
      scene.add(w);
    }

    // Distant Signal Gantry Silhouette
    const fobDeck = new THREE.Mesh(track(new THREE.BoxGeometry(34, 1.0, 2.8)), mastMat);
    fobDeck.position.set(0, 7.6, -118);
    scene.add(fobDeck);

    // Botanical Indian Trees Flanking Tracks
    const treeLib = track(createRealisticTreeLibrary());
    const treeCoords: Array<[number, number, 'neem' | 'ashoka' | 'banyan' | 'palm', number]> = [
      [-14.5, -16, 'neem', 1.15],
      [-17.5, -48, 'ashoka', 1.1],
      [-15.0, -84, 'banyan', 0.95],
      [-16.5, -128, 'neem', 1.1],
      [-14.8, -168, 'palm', 1.05],
      [14.2, -12, 'ashoka', 1.15],
      [16.0, -44, 'neem', 1.1],
      [15.2, -78, 'palm', 1.05],
      [18.2, -114, 'banyan', 0.98],
      [14.5, -155, 'neem', 1.1],
    ];
    for (const [tx, tz, spName, sc] of treeCoords) {
      const sp = treeLib.species[spName];
      const g = new THREE.Group();
      g.add(new THREE.Mesh(sp.woodGeo, treeLib.barkMat), new THREE.Mesh(sp.leafGeo, sp.leafMat));
      g.position.set(tx, 0, tz);
      g.scale.setScalar(sc);
      g.rotation.y = (tx * 1.7 + tz) % 6.28;
      scene.add(g);
    }

    // Featured Indian Locomotive + Coaches on parallel track
    const consist = new THREE.Group();
    const loco = buildRealWap7Mesh(trainNumber || '12497', 'GZB');
    loco.position.set(0, 0.34, 0);
    consist.add(loco);
    const coachLivery = stateRef.current.livery.coach;
    for (let i = 1; i <= 3; i++) {
      const c = buildRealCoachMesh(coachLivery);
      c.position.set(0, 0.34, -i * 23.8 - 1.5);
      consist.add(c);
    }
    consist.position.set(-5.2, 0, -56);
    scene.add(consist);

    // Dynamic Headlight Spot + Warm Corona Glow
    const headBeam = new THREE.SpotLight(0xfffbeb, 0, 190, Math.PI / 6, 0.45, 1.1);
    headBeam.position.set(-5.2, 2.7, -45);
    const beamTarget = new THREE.Object3D();
    beamTarget.position.set(-3.2, 0.8, 12);
    scene.add(headBeam, beamTarget);
    headBeam.target = beamTarget;

    const lampGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xfef9c3, transparent: true, opacity: 0.9 }));
    const lampDisc = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 10, 10)), lampGlowMat);
    lampDisc.position.set(-5.2, 2.75, -45.5);
    scene.add(lampDisc);

    // Rain particle curtain (shown during Monsoon scenario)
    const rainCount = 450;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 44;
      rainPos[i * 3 + 1] = Math.random() * 18;
      rainPos[i * 3 + 2] = 16 - Math.random() * 90;
    }
    const rainGeo = track(new THREE.BufferGeometry());
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = track(new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.16, transparent: true, opacity: 0.52 }));
    const rainPts = new THREE.Points(rainGeo, rainMat);
    scene.add(rainPts);

    const onResize = () => {
      const w = host.clientWidth || window.innerWidth;
      const h = Math.max(1, host.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      r.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let raf = 0;
    let clock = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      raf = window.requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      clock += dt;

      treeLib.updateWind(clock);
      const st = stateRef.current;
      const rain = st.weather === 'RAIN';
      sky.material.uniforms.turbidity.value = rain ? 13 : 4.2;
      sky.material.uniforms.rayleigh.value = rain ? 0.85 : 2.3;
      hemi.intensity = rain ? 0.55 : 0.95;
      sun.intensity = rain ? 0.75 : 2.25;
      fog.color.setHex(rain ? 0x1e293b : 0x1f2d42);
      fog.density = rain ? 0.0085 : 0.0046;
      rainPts.visible = rain;
      if (rain) {
        const attr = rainGeo.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < rainCount; i++) {
          let y = attr.getY(i) - dt * 18;
          if (y < 0) y = 18;
          attr.setY(i, y);
        }
        attr.needsUpdate = true;
      }

      // Gentle locomotive glide on parallel track responding subtly to headlights & reverser
      const zDrift = -56 + Math.sin(clock * 0.22) * 14 + (st.reverser === -1 ? -4 : st.reverser === 1 ? 4 : 0);
      consist.position.z = THREE.MathUtils.lerp(consist.position.z, zDrift, dt * 1.4);
      headBeam.position.z = consist.position.z + 10.6;
      beamTarget.position.z = consist.position.z + 65;
      lampDisc.position.z = consist.position.z + 10.6;
      headBeam.intensity = st.headlights ? 95 : 8;
      lampDisc.scale.setScalar(st.headlights ? 1.05 : 0.35);
      lampGlowMat.opacity = st.headlights ? 0.92 : 0.28;

      camera.position.x = 1.3 + Math.sin(clock * 0.14) * 0.55;
      camera.position.y = 2.35 + Math.cos(clock * 0.18) * 0.12;
      camera.lookAt(-1.2, 2.15, -52);

      r.render(scene, camera);
    };
    raf = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      consist.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) {
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          for (const mat of mats) mat.dispose();
        }
      });
      for (const d of disposables) d.dispose();
      r.dispose();
    };
  }, [quality, trainNumber]);

  return <div ref={hostRef} className="lb-backdrop-canvas" aria-hidden="true" />;
}
