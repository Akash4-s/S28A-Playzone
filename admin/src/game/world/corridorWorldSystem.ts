import * as THREE from 'three';
import type {
  BridgeFeatureDef,
  ConstructionZoneDef,
  CorridorWorldPlan,
  LevelCrossingDef,
  NonStopStationDef,
} from './routeWorldData';
import { upcomingCyclicFeature } from './routeWorldData';
import { stationNames } from '../stationNames';
import { buildIndianVehicle, type IndianVehicleKind } from './roadTrafficSystem';
import { buildCanalGeometries } from './waterGeometry';

export interface CorridorWorldState {
  passingStation: { code: string; name: string; platforms: number; assignedTrack: 1 | 2; distanceMeters: number } | null;
  activeCrossing: { name: string; distanceMeters: number; gateClosed: boolean } | null;
  activeWorkZone: { title: string; distanceMeters: number; speedLimitKmh: number } | null;
  activeBridge: { name: string; kind: BridgeFeatureDef['kind']; distanceMeters: number } | null;
  tunnelFactor: number;
  crossingBellPulse: boolean;
}

export interface CorridorWorldSystem {
  group: THREE.Group;
  update(
    visualMeters: number,
    dt: number,
    trainLengthMeters: number,
    nearMajorStation: boolean,
  ): CorridorWorldState;
  dispose(): void;
}

function makeCanvasTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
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
 * Interactive Corridor Systems:
 * - Level Crossings (gates, lights, bells, waiting & moving Indian traffic waiting for FULL train length)
 * - Railway Construction Zones (excavator, crane, ballast, sleepers, TSR signs, safe workers)
 * - ROB Flyovers (with overhead traffic), RUB Underpasses, Valley Viaducts & Mountain Rock Tunnel
 * - Small Non-Stop Pass-Through Stations
 */
export function buildCorridorWorldSystem(plan: CorridorWorldPlan): CorridorWorldSystem {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };
  const std = (color: number, roughness = 0.78, metalness = 0.1) =>
    track(new THREE.MeshStandardMaterial({ color, roughness, metalness }));

  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(track(geo), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // Shared materials
  const asphaltMat = std(0x363a42, 0.9);
  const concreteMat = std(0x9ca3af, 0.85);
  const darkSteel = std(0x1f2937, 0.5, 0.6);
  const rustSteel = std(0x52392b, 0.75, 0.35);
  const yellowMat = std(0xfacc15, 0.45);
  const orangeMat = std(0xea580c, 0.55);
  const redMat = std(0xdc2626, 0.45);
  const brickMat = std(0xa14933, 0.88);
  const creamMat = std(0xece0c8, 0.82);
  const makeRoadVehicle = (kind: IndianVehicleKind): THREE.Group => buildIndianVehicle(kind).group;

  const boomTex = track(makeCanvasTex(256, 32, (c) => {
    for (let x = 0; x < 256; x += 32) {
      c.fillStyle = (x / 32) % 2 === 0 ? '#facc15' : '#111827';
      c.fillRect(x, 0, 32, 32);
    }
  }));
  const boomMat = track(new THREE.MeshStandardMaterial({ map: boomTex, roughness: 0.5 }));

  // =========================================================================
  // 1. INTERACTIVE LEVEL CROSSINGS (Reused Pool of 2 Crossings)
  // =========================================================================
  interface CrossingRig {
    group: THREE.Group;
    armWest: THREE.Group;
    armEast: THREE.Group;
    lampWest: THREE.Mesh;
    lampEast: THREE.Mesh;
    gateAngle: number; // 0 = open vertical, Math.PI/2 = closed horizontal
    vehicles: Array<{ obj: THREE.Object3D; dir: 1 | -1; x: number; baseSpeed: number }>;
  }

  const createCrossingRig = (): CrossingRig => {
    const g = new THREE.Group();
    // Asphalt road crossing UP (x=0) & DN (x=6.5) tracks perpendicular along X (-70..+76)
    g.add(mesh(new THREE.BoxGeometry(140, 0.08, 9.2), asphaltMat, 3.25, 0.04, 0));
    // Flush track concrete check-rail apron between rails
    g.add(mesh(new THREE.BoxGeometry(10.5, 0.14, 9.0), concreteMat, 3.25, 0.14, 0));
    // White stop lines before gates
    g.add(mesh(new THREE.BoxGeometry(0.45, 0.1, 8.8), std(0xf8fafc), -5.4, 0.05, 0));
    g.add(mesh(new THREE.BoxGeometry(0.45, 0.1, 8.8), std(0xf8fafc), 11.9, 0.05, 0));

    // Gatekeeper cabin + yellow Phatak sign
    g.add(mesh(new THREE.BoxGeometry(3.4, 2.9, 3.4), creamMat, -7.2, 1.45, -6.8));
    g.add(mesh(new THREE.BoxGeometry(3.8, 0.35, 3.8), brickMat, -7.2, 3.05, -6.8));
    g.add(mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), darkSteel, -5.2, 0.8, -5.2));
    g.add(mesh(new THREE.BoxGeometry(0.15, 0.85, 0.85), yellowMat, -5.2, 1.8, -5.2));

    const buildGateArm = (gx: number, gz: number, sign: 1 | -1) => {
      g.add(mesh(new THREE.BoxGeometry(0.32, 1.5, 0.32), darkSteel, gx, 0.75, gz));
      const pivot = new THREE.Group();
      pivot.position.set(gx, 1.25, gz);
      // Pole extends along +Y when open (rot.x=0), rotates forward into -Z/+Z across the road when closed!
      const pole = mesh(new THREE.BoxGeometry(0.14, 8.2, 0.14), boomMat, 0, 4.1, 0);
      const disc = mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 12), redMat, 0, 4.2, 0);
      disc.rotation.z = Math.PI / 2;
      pivot.add(pole, disc);
      g.add(pivot);

      const lampPole = mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.2, 8), darkSteel, gx, 1.6, gz - sign * 0.8);
      const lamp = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.22, 10, 8)),
        track(new THREE.MeshBasicMaterial({ color: 0x334155 })),
      );
      lamp.position.set(gx, 3.2, gz - sign * 0.8);
      g.add(lampPole, lamp);
      return { pivot, lamp };
    };

    const wGate = buildGateArm(-3.8, -4.8, 1);
    const eGate = buildGateArm(10.3, 4.8, -1);

    // Road vehicles (westbound & eastbound lanes using detailed 3D Indian vehicles)
    const kinds: IndianVehicleKind[] = ['AUTO', 'BIKE', 'SUV', 'BUS', 'BIKE', 'CONTAINER_TRUCK', 'TRACTOR', 'SEDAN'];
    const vehicles: CrossingRig['vehicles'] = [];
    for (let i = 0; i < 8; i++) {
      const dir: 1 | -1 = i < 4 ? 1 : -1;
      const idx = i % 4;
      const vObj = makeRoadVehicle(kinds[i]);
      const startX = dir === 1 ? -14 - idx * 12 : 21 + idx * 12;
      vObj.position.set(startX, 0.06, dir === 1 ? 2.2 : -2.2);
      vObj.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      g.add(vObj);
      vehicles.push({ obj: vObj, dir, x: startX, baseSpeed: 7.5 + (idx % 3) * 1.4 });
    }
    g.visible = false;
    root.add(g);
    return {
      group: g,
      armWest: wGate.pivot,
      armEast: eGate.pivot,
      lampWest: wGate.lamp,
      lampEast: eGate.lamp,
      gateAngle: 0,
      vehicles,
    };
  };
  const crossingRig = createCrossingRig();

  // =========================================================================
  // 2. RAILWAY CONSTRUCTION & MAINTENANCE ZONE RIG
  // =========================================================================
  const buildWorkZoneRig = () => {
    const g = new THREE.Group();
    const excArm = new THREE.Group();

    // Ballast heaps, stacked sleepers & spare rail bundles safely along WEST & EAST shoulders (x = -6.5..-13 & +11..+16)
    for (let z = -85; z <= 85; z += 18) {
      g.add(mesh(new THREE.ConeGeometry(2.2, 1.1, 8), std(0x6b6257, 0.96), -7.5, 0.5, z));
      g.add(mesh(new THREE.BoxGeometry(2.6, 0.75, 1.4), concreteMat, 12.2, 0.38, z + 6));
      // Orange barrier cones along shoulder edge (clear of trains!)
      g.add(mesh(new THREE.ConeGeometry(0.24, 0.68, 8), orangeMat, -3.4, 0.34, z));
      g.add(mesh(new THREE.ConeGeometry(0.24, 0.68, 8), orangeMat, 9.8, 0.34, z + 9));
    }
    // Spare rails beside shoulder
    for (const rx of [-5.2, 10.6]) {
      g.add(mesh(new THREE.BoxGeometry(0.18, 0.18, 42), rustSteel, rx, 0.14, 0));
    }
    // Yellow Articulated Excavator (JCB) on West Shoulder
    const jcb = new THREE.Group();
    jcb.position.set(-8.2, 0.05, 12);
    jcb.add(mesh(new THREE.BoxGeometry(2.4, 0.6, 3.6), darkSteel, 0, 0.35, 0));
    jcb.add(mesh(new THREE.BoxGeometry(2.1, 1.6, 2.2), yellowMat, 0, 1.45, -0.3));
    excArm.position.set(0, 1.5, 1.0);
    excArm.add(mesh(new THREE.BoxGeometry(0.38, 2.8, 0.38), yellowMat, 0, 1.2, 0.5));
    excArm.add(mesh(new THREE.BoxGeometry(0.32, 0.35, 2.4), yellowMat, 0, 2.4, 1.4));
    excArm.add(mesh(new THREE.BoxGeometry(0.75, 0.65, 0.7), darkSteel, 0, 1.6, 2.5));
    jcb.add(excArm);
    g.add(jcb);

    // Track Crane & Flatbed Wagon on East Maintenance Siding (+12.5m)
    g.add(mesh(new THREE.BoxGeometry(2.6, 1.3, 9.5), yellowMat, 12.8, 0.9, -22));
    g.add(mesh(new THREE.BoxGeometry(0.35, 0.35, 7.5), orangeMat, 12.8, 3.1, -19));

    // High-Vis Railway Track Workers safely on shoulder
    for (const [wx, wz] of [[-4.8, -18], [-5.2, 4], [-5.4, 24], [10.4, -10], [10.8, 16]]) {
      const wk = new THREE.Group();
      wk.add(mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.72, 8), orangeMat, 0, 1.18, 0));
      wk.add(mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.82, 8), std(0x1e3a8a), 0, 0.41, 0));
      wk.add(mesh(new THREE.SphereGeometry(0.12, 8, 8), yellowMat, 0, 1.72, 0)); // safety helmet
      wk.position.set(wx, 0.05, wz);
      g.add(wk);
    }

    // Yellow TSR ("60") speed warning sign ahead of work zone
    g.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6), darkSteel, -3.2, 1.4, 105));
    g.add(mesh(new THREE.BoxGeometry(0.9, 0.9, 0.08), yellowMat, -3.2, 2.7, 105));
    g.visible = false;
    root.add(g);
    return { group: g, excArm };
  };
  const workRig = buildWorkZoneRig();

  // =========================================================================
  // 3. BRIDGES (ROB FLYOVER, RUB UNDERPASS, VALLEY VIADUCT, MOUNTAIN TUNNEL)
  // =========================================================================
  const buildRobRig = () => {
    const g = new THREE.Group();
    // Elevated concrete road bridge crossing above OHE at y = 9.2m
    g.add(mesh(new THREE.BoxGeometry(110, 0.8, 10.5), concreteMat, 3.25, 9.2, 0));
    g.add(mesh(new THREE.BoxGeometry(110, 0.12, 9.4), asphaltMat, 3.25, 9.65, 0));
    for (const px of [-26, -11, 17, 32]) {
      g.add(mesh(new THREE.BoxGeometry(1.6, 9.2, 2.2), concreteMat, px, 4.6, 0));
    }
    for (const dz of [-4.9, 4.9]) {
      g.add(mesh(new THREE.BoxGeometry(110, 0.9, 0.3), concreteMat, 3.25, 10.05, dz));
    }
    // Flyover streetlights & highway median stripe
    g.add(mesh(new THREE.BoxGeometry(110, 0.04, 0.28), yellowMat, 3.25, 9.72, 0));
    for (let lx = -38; lx <= 42; lx += 20) {
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6), darkSteel, lx, 11.8, -4.6));
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.1, 0.65), track(new THREE.MeshBasicMaterial({ color: 0xfef3c7 })), lx, 13.9, -4.3));
    }
    const cars: Array<{ obj: THREE.Object3D; dir: 1 | -1; x: number; speed: number }> = [];
    const robKinds: IndianVehicleKind[] = ['BUS', 'CONTAINER_TRUCK', 'SUV', 'POLICE'];
    for (let i = 0; i < 4; i++) {
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const v = makeRoadVehicle(robKinds[i]);
      const sx = -45 + i * 24;
      v.position.set(sx, 9.72, dir * 2.2);
      v.rotation.y = dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      g.add(v);
      cars.push({ obj: v, dir, x: sx, speed: 12 + i * 2 });
    }
    g.visible = false;
    root.add(g);
    return { group: g, cars };
  };
  const robRig = buildRobRig();

  const buildRubRig = () => {
    const g = new THREE.Group();
    // Concrete girder bridge deck carrying rails over cross-road + concrete abutment walls
    g.add(mesh(new THREE.BoxGeometry(14, 0.45, 11.5), std(0x475569, 0.6, 0.45), 3.25, 0.12, 0));
    for (const rx of [-4.2, 10.7]) {
      g.add(mesh(new THREE.BoxGeometry(1.4, 2.4, 14), concreteMat, rx, 0.9, 0));
    }
    g.add(mesh(new THREE.BoxGeometry(120, 0.08, 8.6), asphaltMat, 3.25, 0.02, 0));
    g.visible = false;
    root.add(g);
    return g;
  };
  const rubGroup = buildRubRig();

  const buildViaductRig = () => {
    const g = new THREE.Group();
    const stoneMat = std(0x7c746a, 0.92);
    g.add(mesh(new THREE.BoxGeometry(13.5, 0.7, 78), stoneMat, 3.25, 0.02, 0));
    for (const sx of [-3.4, 9.9]) {
      g.add(mesh(new THREE.BoxGeometry(0.45, 1.15, 78), stoneMat, sx, 0.6, 0));
    }
    // Valley piers + green gorge slopes flanking tracks
    for (let z = -30; z <= 30; z += 15) {
      g.add(mesh(new THREE.BoxGeometry(11.5, 9.0, 2.6), stoneMat, 3.25, -4.6, z));
    }
    for (const side of [-1, 1]) {
      const cliff = mesh(new THREE.ConeGeometry(24, 22, 7), std(0x3f5b2f, 0.94), side === -1 ? -46 : 52, 7.5, 0);
      cliff.scale.set(1.15, 1.0, 2.4);
      g.add(cliff);
    }
    g.visible = false;
    root.add(g);
    return g;
  };
  const viaductGroup = buildViaductRig();

  // =========================================================================
  // 3B. LINED IRRIGATION CANAL RIG (Western Yamuna / Bhakra / Sirhind Canal)
  // =========================================================================
  const buildCanalRig = () => {
    const g = new THREE.Group();
    const { waterGeo, liningGeo } = buildCanalGeometries(0, 9.2, 820, 0.04);
    const canalWaterMat = track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.14,
        metalness: 0.18,
        transparent: true,
        opacity: 0.9,
      }),
    );
    const canalLiningMat = track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.92,
      }),
    );
    const wMesh = new THREE.Mesh(track(waterGeo), canalWaterMat);
    wMesh.receiveShadow = true;
    const lMesh = new THREE.Mesh(track(liningGeo), canalLiningMat);
    lMesh.receiveShadow = true;
    g.add(lMesh, wMesh);

    // Concrete girder rail bridge & wingwalls spanning the canal
    g.add(mesh(new THREE.BoxGeometry(13.2, 0.45, 22), concreteMat, 3.25, 0.02, 0));
    for (const sx of [-3.3, 9.8]) {
      g.add(mesh(new THREE.BoxGeometry(0.4, 0.85, 22), concreteMat, sx, 0.44, 0));
    }
    // Concrete canal bridges on West NH (-36) & East Highway (+33.6)
    for (const [hx, hw] of [[-36, 11.4], [33.6, 10.6]] as const) {
      g.add(mesh(new THREE.BoxGeometry(hw + 0.6, 0.55, 24), concreteMat, hx, 0.5, 0));
      g.add(mesh(new THREE.BoxGeometry(hw - 0.6, 0.12, 24), asphaltMat, hx, 0.82, 0));
      for (const sx of [-hw / 2, hw / 2]) {
        g.add(mesh(new THREE.BoxGeometry(0.32, 0.8, 24), concreteMat, hx + sx, 1.15, 0));
      }
    }
    g.visible = false;
    root.add(g);
    return g;
  };
  const canalGroup = buildCanalRig();

  const buildTunnelRig = () => {
    const g = new THREE.Group();
    const rockMat = std(0x4f4a43, 0.96);
    const hillGreen = std(0x365229, 0.94);
    const tunLen = 140;
    // Twin dark concrete tunnel walls (x=-4.4 & +10.9) + vaulted ceiling (y=8.4m) strictly clear above 6.05m OHE!
    const darkVault = track(new THREE.MeshStandardMaterial({ color: 0x11151d, roughness: 0.95, side: THREE.DoubleSide }));
    for (const wx of [-4.4, 10.9]) {
      g.add(mesh(new THREE.BoxGeometry(2.2, 8.4, tunLen), darkVault, wx, 4.2, 0));
    }
    g.add(mesh(new THREE.BoxGeometry(17.5, 1.2, tunLen), darkVault, 3.25, 8.4, 0));
    // Warm amber tunnel interior wall lamps every 18m so inside tunnel looks realistic & illuminated!
    const tunLampMat = track(new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 1.6,
      roughness: 0.3,
    }));
    for (let lz = -tunLen / 2 + 12; lz <= tunLen / 2 - 12; lz += 18) {
      for (const lx of [-3.2, 9.7]) {
        g.add(mesh(new THREE.BoxGeometry(0.14, 0.35, 1.2), tunLampMat, lx, 4.8, lz));
      }
    }
    // Framed tunnel concrete portals at z = +-70m (overhead lintel strictly ABOVE y=8.2m opening + flanking pillars!)
    for (const pz of [-tunLen / 2, tunLen / 2]) {
      g.add(mesh(new THREE.BoxGeometry(26, 4.2, 2.4), concreteMat, 3.25, 10.5, pz));
      for (const px of [-5.2, 11.7]) {
        g.add(mesh(new THREE.BoxGeometry(3.2, 12.6, 2.6), concreteMat, px, 6.3, pz));
      }
      g.add(mesh(new THREE.BoxGeometry(11.4, 0.85, 2.6), yellowMat, 3.25, 8.6, pz));
    }
    // Outer mountain slopes strictly outside tunnel walls (|x| >= 46) + high overhead saddle ABOVE y=9.2m!
    for (const sx of [-48, 54]) {
      const mtn = mesh(new THREE.ConeGeometry(34, 30, 7), rockMat, sx, 13, 0);
      mtn.scale.set(1.05, 1.0, 2.6);
      g.add(mtn);
      const cap = mesh(new THREE.ConeGeometry(26, 20, 7), hillGreen, sx + Math.sign(sx) * 6, 16, 16);
      cap.scale.set(1.05, 1.0, 2.1);
      g.add(cap);
    }
    // High green mountain ridge covering tunnel ceiling (center y=19, vert radius 9.8 -> bottom y=9.2m, clear of 8.4m roof!)
    const ridge = mesh(new THREE.CylinderGeometry(14, 18, tunLen - 6, 8), hillGreen, 3.25, 19.2, 0);
    ridge.rotation.x = Math.PI / 2;
    ridge.scale.set(1.4, 1.0, 0.52);
    g.add(ridge);
    // Cascading cliff waterfall safely on outer east ridge (x=+22.5)
    g.add(mesh(new THREE.PlaneGeometry(5.5, 22), track(new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.78 })), 22.5, 10, -28));
    g.visible = false;
    root.add(g);
    return g;
  };
  const tunnelGroup = buildTunnelRig();

  // =========================================================================
  // 4. SMALL NON-STOP PASS-THROUGH HALT STATION
  // =========================================================================
  const buildHaltRig = () => {
    const g = new THREE.Group();
    const len = 140;
    // PF 1/2 platform (-5.25) & small East platform (+11.2)
    g.add(mesh(new THREE.BoxGeometry(5.6, 1.1, len), concreteMat, -4.6, 0.55, 0));
    g.add(mesh(new THREE.BoxGeometry(0.45, 0.03, len), yellowMat, -2.05, 1.12, 0));
    g.add(mesh(new THREE.BoxGeometry(4.2, 1.1, len), concreteMat, 11.1, 0.55, 0));
    g.add(mesh(new THREE.BoxGeometry(0.45, 0.03, len), yellowMat, 9.25, 1.12, 0));
    // Small Station Master office & corrugated shelters
    g.add(mesh(new THREE.BoxGeometry(4.4, 3.4, 14), creamMat, -8.2, 1.7, 0));
    g.add(mesh(new THREE.BoxGeometry(5.0, 0.25, 15), brickMat, -8.2, 3.55, 0));
    g.add(mesh(new THREE.BoxGeometry(4.8, 0.14, 36), std(0x4b5563), -4.5, 4.5, 0));
    for (let z = -14; z <= 14; z += 14) {
      g.add(mesh(new THREE.BoxGeometry(0.24, 3.4, 0.24), darkSteel, -4.5, 2.8, z));
    }
    // Yellow nameboard + benches + small waiting passengers
    const signMat = track(new THREE.MeshBasicMaterial({
      map: track(makeCanvasTex(256, 72, (c) => {
        c.fillStyle = '#facc15'; c.fillRect(0, 0, 256, 72);
        c.strokeStyle = '#111827'; c.lineWidth = 4; c.strokeRect(4, 4, 248, 64);
        c.fillStyle = '#111827'; c.font = 'bold 26px sans-serif'; c.textAlign = 'center';
        c.fillText('HALT STATION', 128, 46);
      })),
      side: THREE.DoubleSide,
    }));
    const board = new THREE.Mesh(track(new THREE.PlaneGeometry(4.2, 1.1)), signMat);
    board.position.set(-2.3, 3.2, -38);
    board.rotation.y = Math.PI / 2;
    g.add(board);
    for (let z = -42; z <= 42; z += 21) {
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.5, 1.8), redMat, -5.2, 1.35, z));
      // Waiting commuter silhouettes
      g.add(mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.45, 8), std(0x2563eb), -3.2, 1.85, z + 3));
      g.add(mesh(new THREE.SphereGeometry(0.12, 8, 8), std(0x8d5524), -3.2, 2.68, z + 3));
    }
    g.visible = false;
    root.add(g);
    return { group: g, signMat, board };
  };
  const haltRig = buildHaltRig();
  let lastHaltCode = '';

  let bellAccum = 0;

  return {
    group: root,
    update(visualMeters, dt, trainLengthMeters, nearMajorStation) {
      const cycle = plan.cycleLengthMeters;
      const step = Math.min(0.05, dt);
      const state: CorridorWorldState = {
        passingStation: null,
        activeCrossing: null,
        activeWorkZone: null,
        activeBridge: null,
        tunnelFactor: 0,
        crossingBellPulse: false,
      };

      // ---- 1. Small Non-Stop Station Halt
      const upHalt = !nearMajorStation
        ? upcomingCyclicFeature<NonStopStationDef>(plan.nonStopStations, visualMeters, cycle, 1800, 320)
        : null;
      if (upHalt) {
        const relZ = -upHalt.relMeters; // ahead is negative Z
        haltRig.group.visible = Math.abs(relZ) < 950;
        haltRig.group.position.z = relZ;
        if (lastHaltCode !== upHalt.item.code) {
          lastHaltCode = upHalt.item.code;
          const names = stationNames[upHalt.item.code];
          haltRig.signMat.map?.dispose();
          haltRig.signMat.map = makeCanvasTex(256, 72, (c) => {
            c.fillStyle = '#facc15'; c.fillRect(0, 0, 256, 72);
            c.strokeStyle = '#111827'; c.lineWidth = 4; c.strokeRect(4, 4, 248, 64);
            c.fillStyle = '#111827'; c.font = 'bold 24px sans-serif'; c.textAlign = 'center';
            c.fillText(names?.en ?? upHalt.item.name, 128, 45);
          });
          haltRig.signMat.needsUpdate = true;
        }
        if (upHalt.relMeters > -140) {
          state.passingStation = {
            code: upHalt.item.code,
            name: upHalt.item.name,
            platforms: upHalt.item.platforms,
            assignedTrack: upHalt.item.assignedTrack,
            distanceMeters: Math.max(0, upHalt.relMeters),
          };
        }
      } else {
        haltRig.group.visible = false;
      }

      // ---- 2. Level Crossings + Full Train-Length Barrier & Road Traffic Queue
      const upLc = !nearMajorStation
        ? upcomingCyclicFeature<LevelCrossingDef>(plan.levelCrossings, visualMeters, cycle, 1200, trainLengthMeters + 160)
        : null;
      if (upLc) {
        const relZ = -upLc.relMeters;
        crossingRig.group.visible = Math.abs(relZ) < 1000;
        crossingRig.group.position.z = relZ;
        // Train approaching within 650m ahead OR still passing (last coach hasn't cleared +28m beyond crossing!)
        const wantClosed = upLc.relMeters <= 650 && upLc.relMeters >= -(trainLengthMeters + 28);
        const targetAng = wantClosed ? Math.PI / 2 : 0;
        crossingRig.gateAngle += (targetAng - crossingRig.gateAngle) * Math.min(1, step * 3.8);
        crossingRig.armWest.rotation.x = crossingRig.gateAngle;
        crossingRig.armEast.rotation.x = -crossingRig.gateAngle;

        const flashOn = wantClosed && Math.floor(performance.now() / 320) % 2 === 0;
        (crossingRig.lampWest.material as THREE.MeshBasicMaterial).color.setHex(flashOn ? 0xef4444 : 0x334155);
        (crossingRig.lampEast.material as THREE.MeshBasicMaterial).color.setHex(!flashOn && wantClosed ? 0xef4444 : 0x334155);

        if (wantClosed && Math.abs(upLc.relMeters) < 420) {
          bellAccum += step;
          if (bellAccum >= 0.72) {
            bellAccum = 0;
            state.crossingBellPulse = true;
          }
        }

        const gateBlocksTraffic = crossingRig.gateAngle > 0.12 || wantClosed;
        for (const v of crossingRig.vehicles) {
          let blocked = false;
          if (gateBlocksTraffic) {
            if (v.dir === 1 && v.x <= -5.8 && v.x > -42) blocked = true;
            if (v.dir === -1 && v.x >= 12.2 && v.x < 48) blocked = true;
          }
          // Maintain gap behind car ahead in same lane
          for (const other of crossingRig.vehicles) {
            if (other === v || other.dir !== v.dir) continue;
            const dAhead = (other.x - v.x) * v.dir;
            if (dAhead > 0 && dAhead < 7.2) blocked = true;
          }
          if (!blocked) {
            v.x += v.dir * v.baseSpeed * step;
            if (v.x > 64) v.x = -62;
            if (v.x < -64) v.x = 62;
          }
          v.obj.position.x = v.x;
        }

        if (upLc.relMeters > -40) {
          state.activeCrossing = {
            name: upLc.item.name,
            distanceMeters: Math.max(0, upLc.relMeters),
            gateClosed: wantClosed,
          };
        }
      } else {
        crossingRig.group.visible = false;
      }

      // ---- 3. Construction & Maintenance Zones (with TSR)
      const upWork = !nearMajorStation
        ? upcomingCyclicFeature<ConstructionZoneDef>(plan.constructionZones, visualMeters, cycle, 1200, 260)
        : null;
      if (upWork) {
        workRig.group.visible = Math.abs(upWork.relMeters) < 950;
        workRig.group.position.z = -upWork.relMeters;
        workRig.excArm.rotation.y = Math.sin(performance.now() * 0.0011) * 0.42;
        if (upWork.relMeters >= -upWork.item.lengthMeters && upWork.relMeters <= 900) {
          state.activeWorkZone = {
            title: upWork.item.title,
            distanceMeters: Math.max(0, upWork.relMeters),
            speedLimitKmh: upWork.item.speedLimitKmh,
          };
        }
      } else {
        workRig.group.visible = false;
      }

      // ---- 4. ROB, RUB, Valley Viaduct & Mountain Rock Tunnel
      const upBridge = !nearMajorStation
        ? upcomingCyclicFeature<BridgeFeatureDef>(plan.bridgesAndTunnels, visualMeters, cycle, 1200, 260)
        : null;

      robRig.group.visible = false;
      rubGroup.visible = false;
      viaductGroup.visible = false;
      tunnelGroup.visible = false;
      canalGroup.visible = false;

      if (upBridge) {
        const relZ = -upBridge.relMeters;
        if (upBridge.item.kind === 'ROB') {
          robRig.group.visible = true;
          robRig.group.position.z = relZ;
          for (const c of robRig.cars) {
            c.x += c.dir * c.speed * step;
            if (c.x > 52) c.x = -52;
            if (c.x < -52) c.x = 52;
            c.obj.position.x = c.x;
          }
        } else if (upBridge.item.kind === 'RUB') {
          rubGroup.visible = true;
          rubGroup.position.z = relZ;
        } else if (upBridge.item.kind === 'CANAL') {
          canalGroup.visible = true;
          canalGroup.position.z = relZ;
        } else if (upBridge.item.kind === 'VALLEY_VIADUCT') {
          viaductGroup.visible = true;
          viaductGroup.position.z = relZ;
        } else if (upBridge.item.kind === 'MOUNTAIN_TUNNEL') {
          tunnelGroup.visible = true;
          tunnelGroup.position.z = relZ;
          const half = upBridge.item.lengthMeters / 2;
          // Track tunnelFactor while locomotive is approaching portal (-20m) or inside length + tail clearing
          if (upBridge.relMeters <= half + 20 && upBridge.relMeters >= -half - 24) {
            const distFromEdge = Math.min(half + 20 - upBridge.relMeters, upBridge.relMeters + half + 24);
            state.tunnelFactor = Math.max(0, Math.min(1, distFromEdge / 18));
          }
        }
        if (upBridge.relMeters > -upBridge.item.lengthMeters && upBridge.relMeters <= 950) {
          state.activeBridge = {
            name: upBridge.item.name,
            kind: upBridge.item.kind,
            distanceMeters: Math.max(0, upBridge.relMeters),
          };
        }
      }

      return state;
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
