import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type IndianVehicleKind =
  | 'HATCHBACK'
  | 'SEDAN'
  | 'SUV'
  | 'AUTO'
  | 'BIKE'
  | 'BUS'
  | 'CONTAINER_TRUCK'
  | 'TANKER'
  | 'TRACTOR'
  | 'AMBULANCE'
  | 'POLICE';

export interface VehicleHandles {
  group: THREE.Group;
  modelSlot: THREE.Group;
  headlightMat: THREE.MeshStandardMaterial;
  taillightMat: THREE.MeshStandardMaterial;
  wheelRadius: number;
  wheels: THREE.Object3D[];
}

interface BlenderVehiclePool {
  hatchback: THREE.Object3D;
  suv: THREE.Object3D;
  auto: THREE.Object3D;
  bus: THREE.Object3D;
  truck: THREE.Object3D;
  tractor: THREE.Object3D;
  bike: THREE.Object3D;
}

let vehModelCache: Promise<BlenderVehiclePool | null> | null = null;

function loadBlenderVehiclePool(): Promise<BlenderVehiclePool | null> {
  if (!vehModelCache) {
    const base = import.meta.env.BASE_URL;
    const loader = new GLTFLoader();
    const load = (f: string) =>
      loader.loadAsync(`${base}games/train/models/${f}`).then((g) => {
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.castShadow = true;
            m.receiveShadow = true;
          }
        });
        return g.scene;
      });
    vehModelCache = Promise.all([
      load('IR_Veh_Hatchback.glb'),
      load('IR_Veh_SUV.glb'),
      load('IR_Veh_Auto.glb'),
      load('IR_Veh_Bus.glb'),
      load('IR_Veh_Truck.glb'),
      load('IR_Veh_TractorTrolley.glb'),
      load('IR_Veh_Bike.glb'),
    ])
      .then(([hatchback, suv, auto, bus, truck, tractor, bike]) => ({
        hatchback,
        suv,
        auto,
        bus,
        truck,
        tractor,
        bike,
      }))
      .catch((err) => {
        console.warn('Blender vehicle GLBs fallback active:', err);
        return null;
      });
  }
  return vehModelCache;
}

const CAR_COLORS = [0xf8fafc, 0xcbd5e1, 0x1e3a8a, 0x991b1b, 0x334155, 0x0f766e, 0xd97706];

function addWheelPair(
  parent: THREE.Group,
  wheelsOut: THREE.Object3D[],
  radius: number,
  width: number,
  xOffset: number,
  zPos: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
): void {
  const wheelGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
  const rimGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, 10);
  for (const sx of xOffset === 0 ? [0] : [-xOffset, xOffset]) {
    const pivot = new THREE.Group();
    pivot.position.set(sx, radius, zPos);
    const tire = new THREE.Mesh(wheelGeo, tireMat);
    tire.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(rimGeo, rimMat);
    rim.rotation.z = Math.PI / 2;
    pivot.add(tire, rim);
    parent.add(pivot);
    wheelsOut.push(pivot);
  }
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * 3D Indian road vehicle builder (uses sleek Blender GLB geometry once loaded,
 * with detailed multi-part procedural fallback and rotating wheels).
 * Vehicle faces +Z when `rotation.y = 0`.
 */
export function buildIndianVehicle(kind: IndianVehicleKind, colorHex?: number): VehicleHandles {
  const g = new THREE.Group();
  const modelSlot = new THREE.Group();
  g.add(modelSlot);

  const wheels: THREE.Object3D[] = [];
  const bodyHex = colorHex ?? CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.34, metalness: 0.32 });
  const darkTrim = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.72 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, roughness: 0.3, metalness: 0.75 });
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.3,
    roughness: 0.3,
  });

  const attachLights = (wHalf: number, y: number, zFront: number, zBack: number) => {
    for (const sx of [-wHalf, wHalf]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headlightMat);
      hl.position.set(sx, y, zFront);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), taillightMat);
      tl.position.set(sx, y, zBack);
      modelSlot.add(hl, tl);
    }
  };

  let wheelRadius = 0.31;
  if (kind === 'AUTO') {
    wheelRadius = 0.26;
    const green = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.42 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
    addBox(modelSlot, 1.32, 0.56, 2.25, green, 0, 0.52, 0);
    addBox(modelSlot, 1.04, 0.62, 0.52, green, 0, 0.58, 0.92, -0.2);
    addBox(modelSlot, 1.28, 0.68, 1.82, yellow, 0, 1.18, -0.18);
    addBox(modelSlot, 1.08, 0.44, 0.08, glassMat, 0, 1.16, 0.74, -0.22);
    addWheelPair(modelSlot, wheels, 0.28, 0.15, 0, 0.96, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, 0.28, 0.15, 0.56, -0.78, tireMat, rimMat);
    attachLights(0.5, 0.58, 1.12, -1.14);
  } else if (kind === 'BIKE') {
    wheelRadius = 0.31;
    const riderCoat = new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.8 });
    addBox(modelSlot, 0.22, 0.36, 1.15, darkTrim, 0, 0.55, 0);
    addBox(modelSlot, 0.38, 0.52, 0.28, riderCoat, 0, 1.1, -0.08, 0.24);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), rimMat);
    helmet.position.set(0, 1.48, 0.02);
    modelSlot.add(helmet);
    addWheelPair(modelSlot, wheels, 0.31, 0.09, 0, 0.62, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, 0.31, 0.09, 0, -0.62, tireMat, rimMat);
    attachLights(0.0, 0.82, 0.66, -0.65);
  } else if (kind === 'BUS') {
    wheelRadius = 0.48;
    const liveryTop = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.45 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.48 });
    addBox(modelSlot, 2.48, 1.15, 9.55, liveryTop, 0, 1.38, 0);
    addBox(modelSlot, 2.46, 0.92, 9.48, cream, 0, 2.38, 0);
    addBox(modelSlot, 2.49, 0.72, 8.3, glassMat, 0, 2.32, 0.15);
    addWheelPair(modelSlot, wheels, 0.48, 0.26, 1.12, 3.0, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, 0.48, 0.3, 1.12, -2.9, tireMat, rimMat);
    attachLights(0.95, 0.88, 4.82, -4.82);
  } else if (kind === 'CONTAINER_TRUCK' || kind === 'TANKER') {
    wheelRadius = 0.49;
    const cabOrange = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.45 });
    addBox(modelSlot, 2.36, 1.35, 2.2, cabOrange, 0, 1.48, 2.85);
    addBox(modelSlot, 2.38, 0.45, 7.8, darkTrim, 0, 0.88, -1.2);
    addBox(modelSlot, 2.42, 2.35, 6.4, new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.58 }), 0, 2.25, -1.65);
    addWheelPair(modelSlot, wheels, 0.48, 0.24, 1.06, 2.95, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, 0.48, 0.28, 1.06, -1.4, tireMat, rimMat);
    attachLights(0.88, 0.95, 4.0, -5.1);
  } else if (kind === 'TRACTOR') {
    wheelRadius = 0.55;
    const trGreen = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45 });
    addBox(modelSlot, 1.15, 0.9, 1.9, trGreen, 0, 1.08, 0.75);
    addBox(modelSlot, 1.9, 0.9, 3.1, new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 }), 0, 1.1, -2.35);
    addWheelPair(modelSlot, wheels, 0.36, 0.16, 0.68, 1.2, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, 0.72, 0.34, 0.86, -0.75, tireMat, rimMat);
    attachLights(0.45, 1.05, 1.72, -3.8);
  } else {
    const isSuv = kind === 'SUV' || kind === 'POLICE' || kind === 'AMBULANCE';
    wheelRadius = isSuv ? 0.37 : 0.31;
    const len = kind === 'HATCHBACK' ? 3.85 : 4.45;
    const hRoof = isSuv ? 1.56 : 1.38;
    addBox(modelSlot, 1.76, 0.56, len - 0.06, bodyMat, 0, 0.68, 0);
    addBox(modelSlot, 1.54, isSuv ? 0.68 : 0.54, 2.2, bodyMat, 0, hRoof - 0.16, -0.25);
    addBox(modelSlot, 1.46, isSuv ? 0.46 : 0.38, 1.95, glassMat, 0, hRoof - 0.15, -0.25);
    addWheelPair(modelSlot, wheels, wheelRadius, 0.2, 0.82, len * 0.31, tireMat, rimMat);
    addWheelPair(modelSlot, wheels, wheelRadius, 0.2, 0.82, -len * 0.31, tireMat, rimMat);
    attachLights(0.66, 0.68, len / 2, -len / 2);
  }

  return { group: g, modelSlot, headlightMat, taillightMat, wheelRadius, wheels };
}

export interface RoadTrafficSystem {
  group: THREE.Group;
  update(
    dt: number,
    playerVelocityMps: number,
    darknessFactor: number,
    nearStationRelZ: number | null,
    crossingBarrierRelZ: number | null,
    riverRelZ?: number | null,
    trafficDensity?: 'CITY' | 'HIGHWAY' | 'VILLAGE' | 'INDUSTRIAL',
  ): void;
  dispose(): void;
}

interface HighwayVehicle {
  kind: IndianVehicleKind;
  handles: VehicleHandles;
  laneX: number;
  dir: 1 | -1;
  z: number;
  baseSpeed: number;
  curSpeed: number;
  length: number;
  wheelAngle: number;
}

/**
 * Location-aware Indian Highway & City Road Traffic (`RoadVehicleTrafficSystem`).
 * Uses Blender PBR Indian vehicle GLBs once loaded, spins wheels accurately, maintains safe spacing,
 * adjusts active vehicle mix by location zone (City / Village / Industrial / Highway),
 * climbs river/canal highway bridges cleanly, and stops before railway crossing gates.
 */
export function buildRoadTrafficSystem(): RoadTrafficSystem {
  const group = new THREE.Group();
  const kinds: IndianVehicleKind[] = [
    'HATCHBACK',
    'SUV',
    'SEDAN',
    'AUTO',
    'BIKE',
    'BUS',
    'CONTAINER_TRUCK',
    'TRACTOR',
    'TANKER',
    'POLICE',
    'AMBULANCE',
  ];

  const lanes: Array<{ x: number; dir: 1 | -1 }> = [
    { x: -38.4, dir: 1 },
    { x: -33.6, dir: -1 },
    { x: 31.4, dir: -1 },
    { x: 35.8, dir: 1 },
  ];

  const vehicles: HighwayVehicle[] = [];
  const Z_MIN = -560;
  const Z_MAX = 320;
  const SPAN = Z_MAX - Z_MIN;

  lanes.forEach((lane, lIdx) => {
    const count = 8;
    for (let i = 0; i < count; i++) {
      const kind = kinds[(lIdx * 5 + i * 3) % kinds.length];
      const handles = buildIndianVehicle(kind);
      const z = Z_MIN + (i / count) * SPAN + lIdx * 13;
      const baseSpeed =
        kind === 'TRACTOR'
          ? 7.5
          : kind === 'CONTAINER_TRUCK' || kind === 'TANKER'
            ? 14
            : kind === 'BUS'
              ? 16
              : kind === 'AUTO'
                ? 12
                : kind === 'BIKE'
                  ? 15
                  : 19 + ((i + lIdx) % 4) * 2.5;
      handles.group.position.set(lane.x, 0.02, z);
      handles.group.rotation.y = lane.dir === 1 ? 0 : Math.PI;
      group.add(handles.group);
      vehicles.push({
        kind,
        handles,
        laneX: lane.x,
        dir: lane.dir,
        z,
        baseSpeed,
        curSpeed: baseSpeed,
        length: kind === 'BUS' || kind === 'CONTAINER_TRUCK' || kind === 'TANKER' ? 9.8 : kind === 'TRACTOR' ? 6.2 : 4.4,
        wheelAngle: 0,
      });
    }
  });

  // Upgrade highway fleet smoothly to sleek Blender GLB vehicle meshes
  let disposed = false;
  void loadBlenderVehiclePool().then((pool) => {
    if (!pool || disposed) return;
    for (const v of vehicles) {
      const src =
        v.kind === 'AUTO'
          ? pool.auto
          : v.kind === 'BUS'
            ? pool.bus
            : v.kind === 'CONTAINER_TRUCK' || v.kind === 'TANKER'
              ? pool.truck
              : v.kind === 'TRACTOR'
                ? pool.tractor
                : v.kind === 'BIKE'
                  ? pool.bike
                  : v.kind === 'SUV' || v.kind === 'POLICE' || v.kind === 'AMBULANCE'
                    ? pool.suv
                    : pool.hatchback;
      const clone = src.clone(true);
      v.handles.modelSlot.clear();
      v.handles.wheels.length = 0;
      v.handles.modelSlot.add(clone);
      clone.traverse((o) => {
        if (/Wheel|Tire/i.test(o.name) && o.type === 'Mesh') {
          v.handles.wheels.push(o);
        }
      });
    }
  });

  return {
    group,
    update(dt, playerVelocityMps, darknessFactor, nearStationRelZ, crossingBarrierRelZ, riverRelZ = null, trafficDensity = 'HIGHWAY') {
      const hlGlow = 0.25 + darknessFactor * 2.2;
      const tlGlow = 0.28 + darknessFactor * 1.4;
      const clampedDt = Math.min(0.08, Math.max(0, dt));

      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        v.handles.headlightMat.emissiveIntensity = hlGlow;
        v.handles.taillightMat.emissiveIntensity = tlGlow;

        // Location-aware traffic filtering (e.g. fewer buses/trucks on rural quiet periods, more tractors in villages, more trucks in industrial)
        const allowZone =
          trafficDensity === 'VILLAGE'
            ? v.kind === 'TRACTOR' || v.kind === 'BIKE' || v.kind === 'AUTO' || (i % 3 === 0)
            : trafficDensity === 'INDUSTRIAL'
              ? v.kind === 'CONTAINER_TRUCK' || v.kind === 'TANKER' || v.kind === 'SUV' || (i % 2 === 0)
              : trafficDensity === 'HIGHWAY'
                ? v.kind !== 'TRACTOR' || (i % 4 === 0)
                : true;

        // Safe headway spacing & braking behind slower vehicles ahead in same lane
        let targetSpeed = v.baseSpeed;
        for (let j = 0; j < vehicles.length; j++) {
          if (i === j || vehicles[j].laneX !== v.laneX || !vehicles[j].handles.group.visible) continue;
          let dz = (vehicles[j].z - v.z) * v.dir;
          if (dz < -SPAN * 0.5) dz += SPAN;
          const minGap = (v.length + vehicles[j].length) * 0.5 + 11;
          if (dz > 0 && dz < minGap) {
            targetSpeed = Math.min(targetSpeed, dz < minGap * 0.6 ? 0 : vehicles[j].curSpeed * 0.78);
          }
        }

        // Stop safely ahead of closed railway crossing zone
        if (crossingBarrierRelZ !== null) {
          const toCross = (crossingBarrierRelZ - v.z) * v.dir;
          if (toCross > 8 && toCross < 36) targetSpeed = 0;
        }

        v.curSpeed += (targetSpeed - v.curSpeed) * Math.min(1, clampedDt * 4.5);
        v.z += (v.dir * v.curSpeed + playerVelocityMps) * clampedDt;
        if (v.z > Z_MAX) v.z -= SPAN;
        if (v.z < Z_MIN) v.z += SPAN;
        v.handles.group.position.z = v.z;

        // Rotate wheels proportionally to ground speed
        v.wheelAngle += (v.curSpeed * clampedDt) / Math.max(0.2, v.handles.wheelRadius);
        for (const w of v.handles.wheels) w.rotation.x = v.wheelAngle;

        // Climb highway concrete bridge approaches seamlessly over rivers/canals
        let vy = 0.02;
        if (riverRelZ !== null) {
          const distR = Math.abs(v.z - riverRelZ);
          if (distR <= 43) vy = 0.9;
          else if (distR < 57) vy = 0.02 + (1 - (distR - 43) / 14) * 0.88;
        }
        v.handles.group.position.y = vy;

        const inStationFootprint =
          nearStationRelZ !== null &&
          Math.abs(nearStationRelZ) < 650 &&
          v.z > nearStationRelZ - 90 &&
          v.z < nearStationRelZ + 305 &&
          Math.abs(v.laneX) < 39;
        v.handles.group.visible = allowZone && !inStationFootprint;
      }
    },
    dispose() {
      disposed = true;
      group.removeFromParent();
    },
  };
}
