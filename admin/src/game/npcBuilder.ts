import * as THREE from 'three';
import { loadHumanModels } from './trainModels';

export type NpcRole =
  | 'BOARDING'
  | 'ALIGHTING'
  | 'PORTER'
  | 'CHAIWALA'
  | 'STALL_VENDOR'
  | 'STAFF_TTE'
  | 'FOB_WALKER'
  | 'WAITING'
  | 'EXT_WALKER'
  | 'EXT_PORTER'
  | 'EXT_STAND'
  | 'EXT_VENDOR';

interface NpcActor {
  root: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftShin?: THREE.Object3D;
  rightShin?: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftForearm?: THREE.Object3D;
  rightForearm?: THREE.Object3D;
  headGroup: THREE.Object3D;
  torsoGroup: THREE.Object3D;
  isBlender?: boolean;
  role: NpcRole;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  speed: number;
  phase: number;
  targetZ: number;
  targetX: number;
  doorZ: number;
}

export interface PassengerCrowdVisualState {
  waitingRatio: number; // 0..1 station crowd density
  phase: 'IDLE' | 'ALIGHTING' | 'BOARDING' | 'COMPLETED';
  hasAlighting: boolean;
  hasBoarding: boolean;
}

export interface StationNpcSystem {
  group: THREE.Group;
  update: (dt: number, doorsOpen: boolean, crowd?: PassengerCrowdVisualState) => void;
  dispose: () => void;
}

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

function makeTex(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Equirectangular full-head wrap texture: hair crown/back, sideburns, shaded eyes, nose bridge, lips, facial hair. */
function makeHeadTexture(skinHex: string, hairHex: string, glasses: boolean, mustache: boolean): THREE.CanvasTexture {
  return makeTex(256, 128, (c) => {
    // Base skin
    c.fillStyle = skinHex;
    c.fillRect(0, 0, 256, 128);

    // Hair covering top & back of head (in SphereGeometry UV: u=0.5 is +X/+Z depending on rotation; let's center face at u=0.75 -> x=192 or rotate head so u=0.5 is front +Z)
    c.fillStyle = hairHex;
    c.fillRect(0, 0, 256, 38); // top crown hair
    // Back of head hair (u in [0..0.28] and [0.72..1.0])
    c.fillRect(0, 34, 84, 62);
    c.fillRect(172, 34, 84, 62);
    // Sideburns
    c.fillRect(82, 42, 10, 28);
    c.fillRect(164, 42, 10, 28);

    // Face centered at x = 128 (u = 0.5)
    // Subtle cheek/eye-socket shading
    c.fillStyle = 'rgba(0,0,0,0.09)';
    c.beginPath(); c.ellipse(112, 58, 10, 7, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(144, 58, 10, 7, 0, 0, Math.PI * 2); c.fill();

    // Eyebrows
    c.strokeStyle = hairHex; c.lineWidth = 3;
    c.beginPath(); c.moveTo(104, 51); c.quadraticCurveTo(112, 48, 120, 52); c.stroke();
    c.beginPath(); c.moveTo(136, 52); c.quadraticCurveTo(144, 48, 152, 51); c.stroke();

    // Eyes (sclera + dark iris)
    c.fillStyle = '#f8fafc';
    c.beginPath(); c.ellipse(112, 58, 6, 3.2, 0, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.ellipse(144, 58, 6, 3.2, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111827';
    c.beginPath(); c.arc(112, 58, 2.8, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(144, 58, 2.8, 0, Math.PI * 2); c.fill();

    if (glasses) {
      c.strokeStyle = '#1e293b'; c.lineWidth = 2;
      c.strokeRect(104, 53, 16, 10);
      c.strokeRect(136, 53, 16, 10);
      c.beginPath(); c.moveTo(120, 57); c.lineTo(136, 57); c.stroke();
    }

    // Nose shadow & nostrils
    c.fillStyle = 'rgba(0,0,0,0.16)';
    c.fillRect(126, 58, 4, 15);
    c.fillRect(123, 71, 10, 3);

    if (mustache) {
      c.fillStyle = hairHex;
      c.beginPath(); c.ellipse(128, 79, 13, 3.2, 0, 0, Math.PI * 2); c.fill();
    }

    // Lips
    c.fillStyle = '#7c2d12';
    c.beginPath(); c.ellipse(128, 86, 8, 2.6, 0, 0, Math.PI * 2); c.fill();
  });
}

/** Shirt / Kurta / Uniform torso texture with collar, buttons, pocket, fabric folds & belt. */
function makeTorsoTexture(clothHex: string, role: NpcRole, skinHex: string): THREE.CanvasTexture {
  return makeTex(256, 256, (c) => {
    c.fillStyle = clothHex;
    c.fillRect(0, 0, 256, 256);

    // Subtle vertical cloth shading & folds
    for (let x = 0; x < 256; x += 16) {
      c.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      c.fillRect(x, 0, 12, 256);
    }

    // Neck V-collar centered at u=0.5 (x=128)
    c.fillStyle = skinHex;
    c.beginPath(); c.moveTo(108, 0); c.lineTo(148, 0); c.lineTo(128, 34); c.closePath(); c.fill();

    // Collar flaps & button placket
    c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(104, 0); c.lineTo(128, 36); c.lineTo(152, 0); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.15)'; c.fillRect(125, 36, 6, 185);
    c.fillStyle = '#e2e8f0';
    for (let by = 52; by <= 200; by += 36) {
      c.beginPath(); c.arc(128, by, 2.5, 0, Math.PI * 2); c.fill();
    }

    // Chest pocket
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2;
    c.strokeRect(150, 64, 34, 38);

    if (role === 'PORTER') {
      // Brass arm/chest badge on Coolie red shirt
      c.fillStyle = '#facc15';
      c.fillRect(154, 70, 24, 14);
      c.fillStyle = '#111827'; c.font = 'bold 10px sans-serif';
      c.fillText('248', 157, 81);
    } else if (role === 'STAFF_TTE') {
      // Tie & name tag
      c.fillStyle = '#7f1d1d';
      c.beginPath(); c.moveTo(124, 24); c.lineTo(132, 24); c.lineTo(135, 145); c.lineTo(128, 160); c.lineTo(121, 145); c.closePath(); c.fill();
      c.fillStyle = '#f8fafc'; c.fillRect(152, 68, 28, 10);
    }

    // Waist belt & buckle
    c.fillStyle = '#111827';
    c.fillRect(0, 224, 256, 22);
    c.fillStyle = '#cbd5e1';
    c.fillRect(120, 226, 16, 18);
  });
}

function makeTrousersTexture(pantHex: string): THREE.CanvasTexture {
  return makeTex(128, 128, (c) => {
    c.fillStyle = pantHex;
    c.fillRect(0, 0, 128, 128);
    // Denim/cotton weave & crease lines
    for (let i = 0; i < 600; i++) {
      c.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.07)';
      c.fillRect((i * 29) % 126, (i * 47) % 126, 3, 2);
    }
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(62, 0, 3, 128);
  });
}

/**
 * Builds realistic contoured 3D humans using LatheGeometry organic torsos,
 * full-wrap textured sculpted heads with 3D noses & ears, articulated elbows & knees,
 * textured shirts/uniforms/trousers, and authentic Indian railway props.
 */
export function buildStationNpcs(platTop = 1.125): StationNpcSystem {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // Organic contoured human torso profile via LatheGeometry (hip -> waist -> chest -> shoulders -> neck base)
  const torsoProfile = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.165, 0.02),
    new THREE.Vector2(0.15, 0.14),  // waist
    new THREE.Vector2(0.175, 0.32), // ribcage
    new THREE.Vector2(0.205, 0.48), // broad shoulders
    new THREE.Vector2(0.14, 0.56),
    new THREE.Vector2(0.06, 0.58),  // neck socket
  ];
  const torsoGeo = keep(new THREE.LatheGeometry(torsoProfile, 16));
  const headGeo = keep(new THREE.SphereGeometry(0.108, 20, 16));
  headGeo.scale(0.88, 1.1, 0.96);
  const noseGeo = keep(new THREE.ConeGeometry(0.018, 0.055, 6));
  const earGeo = keep(new THREE.SphereGeometry(0.024, 6, 6));
  const neckGeo = keep(new THREE.CylinderGeometry(0.052, 0.062, 0.1, 10));
  const turbanGeo = keep(new THREE.TorusGeometry(0.095, 0.048, 8, 16));
  const turbanTopGeo = keep(new THREE.SphereGeometry(0.115, 12, 8));

  const shoulderGeo = keep(new THREE.SphereGeometry(0.062, 10, 8));
  const upperArmGeo = keep(new THREE.CylinderGeometry(0.054, 0.044, 0.28, 10));
  const elbowGeo = keep(new THREE.SphereGeometry(0.043, 8, 8));
  const foreArmGeo = keep(new THREE.CylinderGeometry(0.042, 0.032, 0.26, 10));
  const handGeo = keep(new THREE.SphereGeometry(0.038, 8, 8));
  handGeo.scale(0.8, 1.2, 0.55);

  const hipBallGeo = keep(new THREE.SphereGeometry(0.085, 10, 8));
  const thighGeo = keep(new THREE.CylinderGeometry(0.078, 0.058, 0.42, 10));
  const kneeGeo = keep(new THREE.SphereGeometry(0.056, 8, 8));
  const shinGeo = keep(new THREE.CylinderGeometry(0.055, 0.04, 0.4, 10));
  const shoeGeo = keep(new THREE.BoxGeometry(0.095, 0.058, 0.22));
  const soleGeo = keep(new THREE.BoxGeometry(0.1, 0.018, 0.23));

  const suitcaseGeo = keep(new THREE.BoxGeometry(0.2, 0.46, 0.36));
  const trunkGeo = keep(new THREE.BoxGeometry(0.56, 0.26, 0.38));
  const backpackGeo = keep(new THREE.BoxGeometry(0.28, 0.36, 0.14));
  const trayGeo = keep(new THREE.CylinderGeometry(0.2, 0.18, 0.04, 12));
  const kettleGeo = keep(new THREE.CylinderGeometry(0.08, 0.1, 0.2, 10));

  const r = rng(4049);
  const skins = ['#8d5524', '#a86f48', '#c68642', '#7a4b2a', '#d29a6a'];
  const shirtHexes = ['#2563eb', '#0f766e', '#d97706', '#7c3aed', '#e11d48', '#16a34a', '#f1f5f9', '#334155', '#0284c7'];
  const pantHexes = ['#1e293b', '#1e3a8a', '#374151', '#4b5563', '#c2b280', '#111827'];

  const hairMat = keep(new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9 }));
  const shoeMat = keep(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.72 }));
  const soleMat = keep(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 }));
  const redTurbanMat = keep(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.8 }));
  const metalMat = keep(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.75 }));
  const bagMats = [0x7f1d1d, 0x1e3a8a, 0x14532d, 0x3f3f46, 0x92400e].map((c) =>
    keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.72 })),
  );

  const skinMats = skins.map((hex) => keep(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7 })));
  const headMats = skins.map((hex, i) => {
    const t = keep(makeHeadTexture(hex, '#18181b', i % 2 === 0, i % 3 === 0));
    return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.68 }));
  });
  const pantMats = pantHexes.map((hex) =>
    keep(new THREE.MeshStandardMaterial({ map: keep(makeTrousersTexture(hex)), roughness: 0.85 })),
  );
  const dhotiMat = keep(new THREE.MeshStandardMaterial({ map: keep(makeTrousersTexture('#f1f5f9')), roughness: 0.85 }));

  const coachDoorsZ = [14, 34, 58, 82, 105, 128, 152, 175];

  function createPersonMesh(role: NpcRole, scale: number) {
    const root = new THREE.Group();
    const sIdx = Math.floor(r() * skins.length);
    const skinMat = skinMats[sIdx];
    const hMat = headMats[sIdx];

    let shirtHex = shirtHexes[Math.floor(r() * shirtHexes.length)];
    let pantMat = pantMats[Math.floor(r() * pantMats.length)];
    let hasTurban = r() < 0.2;

    if (role === 'PORTER' || role === 'EXT_PORTER') {
      shirtHex = '#dc2626';
      pantMat = dhotiMat;
      hasTurban = true;
    } else if (role === 'STAFF_TTE') {
      shirtHex = r() < 0.5 ? '#0f172a' : '#9c8253';
      pantMat = r() < 0.5 ? pantMats[0] : pantMats[4];
      hasTurban = false;
    } else if (role === 'CHAIWALA' || role === 'EXT_VENDOR') {
      shirtHex = '#d97706';
    } else if (role === 'STALL_VENDOR') {
      shirtHex = '#f1f5f9';
    }

    const shirtMat = keep(new THREE.MeshStandardMaterial({ map: keep(makeTorsoTexture(shirtHex, role, skins[sIdx])), roughness: 0.78 }));
    const sleeveMat = keep(new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.8 }));

    // Contoured Torso
    const torsoGroup = new THREE.Group();
    torsoGroup.position.y = 0.86;
    const torso = new THREE.Mesh(torsoGeo, shirtMat);
    torso.scale.set(1.0, 1.0, 0.68);
    torso.rotation.y = Math.PI / 2; // align Lathe UV u=0.5 (chest/buttons) to +Z forward!
    torso.castShadow = true;
    torsoGroup.add(torso);
    root.add(torsoGroup);

    // Sculpted Head + Neck + 3D Nose + Ears + Optional Sikh/Coolie Turban
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.44, 0);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.y = 0.04;
    const head = new THREE.Mesh(headGeo, hMat);
    head.position.y = 0.175;
    head.rotation.y = -Math.PI / 2; // align SphereGeometry u=0.5 face to +Z forward!
    head.castShadow = true;

    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.rotation.x = Math.PI / 2 - 0.15;
    nose.position.set(0, 0.165, 0.105);

    const earL = new THREE.Mesh(earGeo, skinMat);
    earL.position.set(-0.095, 0.175, 0);
    const earR = earL.clone();
    earR.position.x = 0.095;
    headGroup.add(neck, head, nose, earL, earR);

    if (hasTurban) {
      const tMat = role === 'PORTER' ? redTurbanMat : sleeveMat;
      const turbWrap = new THREE.Mesh(turbanGeo, tMat);
      turbWrap.rotation.x = Math.PI / 2 - 0.12;
      turbWrap.position.set(0, 0.245, -0.005);
      const turbCap = new THREE.Mesh(turbanTopGeo, tMat);
      turbCap.scale.set(0.95, 0.68, 1.0);
      turbCap.position.set(0, 0.25, -0.01);
      headGroup.add(turbWrap, turbCap);
    }

    if (role === 'PORTER' || role === 'EXT_PORTER') {
      const trunk = new THREE.Mesh(trunkGeo, bagMats[Math.floor(r() * bagMats.length)]);
      trunk.position.y = 0.43;
      trunk.castShadow = true;
      headGroup.add(trunk);
    }
    root.add(headGroup);

    // Articulated Legs with Hip Ball, Thigh, Knee Joint, Shin & Shoe + White Sole
    const makeLeg = (lx: number) => {
      const lg = new THREE.Group();
      lg.position.set(lx, 0.86, 0);
      const hip = new THREE.Mesh(hipBallGeo, pantMat);
      const thigh = new THREE.Mesh(thighGeo, pantMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;

      const shinGrp = new THREE.Group();
      shinGrp.position.y = -0.42;
      const knee = new THREE.Mesh(kneeGeo, pantMat);
      const shin = new THREE.Mesh(shinGeo, pantMat);
      shin.position.y = -0.2;
      shin.castShadow = true;
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, -0.405, 0.045);
      const sole = new THREE.Mesh(soleGeo, soleMat);
      sole.position.set(0, -0.43, 0.045);
      shinGrp.add(knee, shin, shoe, sole);
      lg.add(hip, thigh, shinGrp);
      root.add(lg);
      return { lg, shinGrp };
    };
    const lLeg = makeLeg(-0.095);
    const rLeg = makeLeg(0.095);

    // Articulated Arms with Shoulder, Short Sleeve, Elbow Joint, Skin Forearm, Hand & Optional Prop
    const makeArm = (ax: number, holdSuitcase: boolean, isChai: boolean) => {
      const ag = new THREE.Group();
      ag.position.set(ax, 1.37, 0);
      const sh = new THREE.Mesh(shoulderGeo, sleeveMat);
      const up = new THREE.Mesh(upperArmGeo, sleeveMat);
      up.position.y = -0.14;
      up.castShadow = true;

      const foreGrp = new THREE.Group();
      foreGrp.position.y = -0.28;
      foreGrp.rotation.x = -0.18; // natural slight elbow bend
      const elb = new THREE.Mesh(elbowGeo, skinMat);
      const fo = new THREE.Mesh(foreArmGeo, skinMat);
      fo.position.y = -0.13;
      const hd = new THREE.Mesh(handGeo, skinMat);
      hd.position.y = -0.28;
      foreGrp.add(elb, fo, hd);

      if (holdSuitcase) {
        const sc = new THREE.Mesh(suitcaseGeo, bagMats[Math.floor(r() * bagMats.length)]);
        sc.position.set(ax > 0 ? 0.07 : -0.07, -0.46, 0.05);
        sc.castShadow = true;
        foreGrp.add(sc);
      } else if (isChai) {
        const tray = new THREE.Mesh(trayGeo, metalMat);
        tray.position.set(0, -0.26, 0.18);
        const kettle = new THREE.Mesh(kettleGeo, metalMat);
        kettle.position.set(0, -0.14, 0.18);
        foreGrp.add(tray, kettle);
      }
      ag.add(sh, up, foreGrp);
      root.add(ag);
      return { ag, foreGrp };
    };

    const hasSuitcase = (role === 'BOARDING' || role === 'ALIGHTING' || role === 'FOB_WALKER' || role === 'EXT_WALKER') && r() < 0.6;
    const lArm = makeArm(-0.23, false, false);
    const rArm = makeArm(0.23, hasSuitcase, role === 'CHAIWALA');

    if ((role === 'BOARDING' || role === 'FOB_WALKER' || role === 'EXT_WALKER') && r() < 0.45) {
      const bp = new THREE.Mesh(backpackGeo, bagMats[Math.floor(r() * bagMats.length)]);
      bp.position.set(0, 0.34, -0.17);
      torsoGroup.add(bp);
    }

    // Natural Coolie pose: only RIGHT arm raised with bent elbow steadying the trunk, LEFT arm down!
    if (role === 'PORTER' || role === 'EXT_PORTER') {
      rArm.ag.rotation.x = -1.65;
      rArm.ag.rotation.z = 0.25;
      rArm.foreGrp.rotation.x = -1.45;
    }

    root.scale.setScalar(scale);
    group.add(root);
    return {
      root,
      leftLeg: lLeg.lg,
      rightLeg: rLeg.lg,
      leftShin: lLeg.shinGrp,
      rightShin: rLeg.shinGrp,
      leftArm: lArm.ag,
      rightArm: rArm.ag,
      leftForearm: lArm.foreGrp,
      rightForearm: rArm.foreGrp,
      headGroup,
      torsoGroup,
    };
  }

  const actors: NpcActor[] = [];
  let disposed = false;
  const spawn = (role: NpcRole, x: number, y: number, z: number, speed: number, doorZ = 34) => {
    const sc = 0.93 + r() * 0.13;
    const rig = createPersonMesh(role, sc);
    rig.root.position.set(x, y, z);
    actors.push({
      ...rig,
      role,
      x,
      y,
      z,
      vx: 0,
      vz: 0,
      speed,
      phase: r() * Math.PI * 2,
      targetZ: z,
      targetX: x,
      doorZ,
    });
  };

  const boardingList: NpcActor[] = [];
  const alightingList: NpcActor[] = [];
  const waitingList: NpcActor[] = [];

  for (let i = 0; i < 24; i++) {
    const dz = coachDoorsZ[i % coachDoorsZ.length];
    const idx = actors.length;
    spawn('BOARDING', -5.6 + r() * 2.1, platTop, dz + (r() - 0.5) * 10, 1.28 + r() * 0.42, dz);
    boardingList.push(actors[idx]);
  }
  for (let i = 0; i < 18; i++) {
    const dz = coachDoorsZ[(i + 1) % coachDoorsZ.length];
    const idx = actors.length;
    spawn('ALIGHTING', -1.85, platTop, dz + (r() - 0.5) * 1.4, 1.32 + r() * 0.45, dz);
    alightingList.push(actors[idx]);
  }
  for (let i = 0; i < 6; i++) {
    spawn('PORTER', -4.2 - r() * 2.4, platTop, 10 + i * 32, 1.35 + r() * 0.25);
  }
  for (let i = 0; i < 4; i++) {
    spawn('CHAIWALA', -2.35, platTop, 18 + i * 44, 1.15);
  }
  for (const sz of [42, 128, 175]) {
    spawn('STALL_VENDOR', -7.2, platTop, sz, 0);
    for (let k = 0; k < 5; k++) {
      const idx = actors.length;
      spawn('WAITING', -5.2 - r() * 1.4, platTop, sz + (k - 2) * 1.3, 0);
      waitingList.push(actors[idx]);
    }
  }
  for (let i = 0; i < 4; i++) {
    spawn('STAFF_TTE', -3.3 - r() * 1.4, platTop, 25 + i * 48, 1.05);
  }
  for (let i = 0; i < 6; i++) {
    spawn('FOB_WALKER', -14 + i * 5.0, 7.45, 117.5 + (r() - 0.5) * 1.4, 1.25);
  }

  // ---- Exterior Station Forecourt / Parking Plaza / Auto-Stand Crowds (west of station building x = -28.6..-53, ground y = 0.02)
  for (let i = 0; i < 20; i++) {
    const startX = -29.2 - r() * 22;
    const startZ = 14 + r() * 145;
    const tx = i % 2 === 0 ? -29.2 - r() * 2.0 : -39 - r() * 12;
    const tz = i % 2 === 0 ? 40 + r() * 75 : 10 + r() * 150;
    const sIdx = actors.length;
    spawn('EXT_WALKER', startX, 0.02, startZ, 1.15 + r() * 0.45);
    actors[sIdx].targetX = tx;
    actors[sIdx].targetZ = tz;
  }
  for (let i = 0; i < 6; i++) {
    const sIdx = actors.length;
    spawn('EXT_PORTER', -30 - r() * 16, 0.02, 32 + i * 18, 1.25 + r() * 0.25);
    actors[sIdx].targetX = i % 2 === 0 ? -29.2 : -42;
    actors[sIdx].targetZ = 42 + i * 15;
  }
  for (let i = 0; i < 14; i++) {
    // Commuters waiting at Entrance Steps (-29), Auto Stand (-31), Bus Stop (-32, z=135), & Outside Chai Thela (-30, z=52/96)
    const spots: Array<[number, number]> = [
      [-29.2, 68], [-29.2, 76], [-29.5, 84], [-31.5, 36], [-31.5, 60], [-31.5, 86],
      [-31.2, 130], [-31.6, 140], [-29.0, 52], [-29.0, 96], [-40.5, 65], [-40.5, 98],
      [-37.5, 42], [-37.5, 118],
    ];
    const [sx, sz] = spots[i % spots.length];
    spawn('EXT_STAND', sx + (r() - 0.5) * 1.4, 0.02, sz + (r() - 0.5) * 2.0, 0);
  }
  for (const vz of [52, 96]) {
    spawn('EXT_VENDOR', -30.2, 0.02, vz, 0);
  }

  const update = (dt: number, doorsOpen: boolean, crowd?: PassengerCrowdVisualState) => {
    const step = Math.min(0.05, dt);
    const waitingRatio = crowd ? Math.max(0.15, Math.min(1, crowd.waitingRatio)) : 0.65;
    const phase = crowd?.phase ?? (doorsOpen ? 'BOARDING' : 'IDLE');
    const canAlight = doorsOpen && (crowd ? crowd.phase === 'ALIGHTING' && crowd.hasAlighting : true);
    const canBoard = doorsOpen && (crowd ? crowd.phase === 'BOARDING' && crowd.hasBoarding : true);

    const activeBoardVis = Math.max(3, Math.round(boardingList.length * waitingRatio));
    for (let i = 0; i < boardingList.length; i++) {
      boardingList[i].root.visible = i < activeBoardVis && (phase !== 'COMPLETED' || !doorsOpen);
    }
    const activeWaitVis = Math.max(3, Math.round(waitingList.length * waitingRatio));
    for (let i = 0; i < waitingList.length; i++) {
      waitingList[i].root.visible = i < activeWaitVis;
    }
    const activeAlightVis = canAlight ? alightingList.length : 0;
    for (let i = 0; i < alightingList.length; i++) {
      alightingList[i].root.visible = i < activeAlightVis || (!doorsOpen && i < Math.round(6 * waitingRatio));
    }

    for (const a of actors) {
      if (!a.root.visible) continue;
      let moving = false;

      if (a.role === 'BOARDING') {
        if (canBoard) {
          const dx = -1.75 - a.x;
          const dz = a.doorZ - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.5) {
            a.x = -7.6 + r() * 1.8;
            a.z = a.doorZ + (r() - 0.5) * 14;
          } else {
            a.vx = (dx / dist) * a.speed;
            a.vz = (dz / dist) * a.speed;
            moving = true;
          }
        } else {
          // Wait politely behind yellow safety line while alighting or doors closed
          if (a.x > -3.4) {
            a.x = -3.8 - r() * 1.6;
            a.root.position.x = a.x;
          }
          a.vx = 0;
          a.vz = 0;
          a.root.rotation.y = Math.PI / 2;
        }
      } else if (a.role === 'ALIGHTING') {
        if (canAlight) {
          const dx = -7.2 - a.x;
          const dz = 118 - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1.8) {
            a.x = -1.85;
            a.z = a.doorZ + (r() - 0.5) * 1.6;
          } else {
            a.vx = (dx / dist) * a.speed;
            a.vz = (dz / dist) * a.speed;
            moving = true;
          }
        } else {
          a.vx = 0;
          a.vz = 0;
        }
      } else if (a.role === 'PORTER' || a.role === 'CHAIWALA' || a.role === 'STAFF_TTE') {
        if (a.vz === 0) a.vz = r() < 0.5 ? a.speed : -a.speed;
        if (a.z > 200) a.vz = -Math.abs(a.speed);
        if (a.z < 5) a.vz = Math.abs(a.speed);
        a.vx = 0;
        moving = true;
      } else if (a.role === 'FOB_WALKER') {
        if (a.vx === 0) a.vx = r() < 0.5 ? a.speed : -a.speed;
        if (a.x > 13.5) a.vx = -Math.abs(a.speed);
        if (a.x < -16.2) a.vx = Math.abs(a.speed);
        a.vz = 0;
        moving = true;
      } else if (a.role === 'EXT_WALKER' || a.role === 'EXT_PORTER') {
        const dx = a.targetX - a.x;
        const dz = a.targetZ - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 1.0) {
          if (a.targetX > -33) {
            // Was heading to station entrance -> walk back out to parking bays / auto stand
            a.targetX = -37 - r() * 15;
            a.targetZ = 15 + r() * 145;
          } else {
            // Was heading to parking -> walk back toward station west entrance
            a.targetX = -29.0 - r() * 2.2;
            a.targetZ = 35 + r() * 92;
          }
        } else {
          a.vx = (dx / dist) * a.speed;
          a.vz = (dz / dist) * a.speed;
          moving = true;
        }
      } else if (a.role === 'STALL_VENDOR' || a.role === 'WAITING' || a.role === 'EXT_STAND' || a.role === 'EXT_VENDOR') {
        a.root.rotation.y = (a.role === 'STALL_VENDOR' || a.role === 'EXT_VENDOR') ? Math.PI / 2 : -Math.PI / 2;
        a.phase += step * 1.8;
        a.headGroup.rotation.y = Math.sin(a.phase) * 0.25;
        a.rightArm.rotation.x = (a.role === 'STALL_VENDOR' || a.role === 'EXT_VENDOR')
          ? (a.isBlender ? 0.5 : -0.45) + Math.sin(a.phase * 2) * 0.22
          : 0;
        continue;
      }

      if (moving) {
        a.x += a.vx * step;
        a.z += a.vz * step;
        a.root.position.set(a.x, a.y, a.z);
        a.root.rotation.y = Math.atan2(a.vx, a.vz);

        a.phase += step * a.speed * 5.2;
        const swing = Math.sin(a.phase) * 0.52;
        a.leftLeg.rotation.x = swing;
        a.rightLeg.rotation.x = -swing;
        if (a.leftShin) a.leftShin.rotation.x = Math.max(0, -swing * 0.65);
        if (a.rightShin) a.rightShin.rotation.x = Math.max(0, swing * 0.65);
        a.leftArm.rotation.x = -swing * 0.65;
        if (a.role !== 'PORTER' && a.role !== 'EXT_PORTER' && a.role !== 'CHAIWALA') {
          a.rightArm.rotation.x = swing * 0.65;
        } else if (a.role === 'CHAIWALA') {
          a.rightArm.rotation.x = a.isBlender ? 0.85 : -0.65;
        }
        a.torsoGroup.rotation.y = Math.sin(a.phase) * 0.06;
        a.root.position.y = a.y + Math.abs(Math.cos(a.phase)) * 0.03;
      } else {
        a.leftLeg.rotation.x *= 0.85;
        a.rightLeg.rotation.x *= 0.85;
        if (a.leftShin) a.leftShin.rotation.x *= 0.85;
        if (a.rightShin) a.rightShin.rotation.x *= 0.85;
        a.phase += step * 1.5;
        a.headGroup.rotation.y = Math.sin(a.phase) * 0.2;
      }
    }
  };

  // Upgrade procedural humans to sculpted Blender GLB characters once loaded
  void loadHumanModels().then((hm) => {
    if (!hm || disposed) return;
    actors.forEach((a, idx) => {
      const tmpl =
        (a.role === 'PORTER' || a.role === 'EXT_PORTER')
          ? hm.coolie
          : a.role === 'STAFF_TTE'
            ? hm.tte
            : idx % 2 === 0
              ? hm.kurta
              : hm.casual;
      const model = tmpl.clone(true);
      // Blender +Y forward becomes -Z in Three.js glTF; rotate PI so forward matches +Z atan2(vx, vz)
      model.rotation.y = Math.PI;

      const torsoGroup = model.getObjectByName('Torso');
      const headGroup = model.getObjectByName('Head');
      const leftArm = model.getObjectByName('ArmL');
      const rightArm = model.getObjectByName('ArmR');
      const leftLeg = model.getObjectByName('LegL');
      const rightLeg = model.getObjectByName('LegR');
      if (!torsoGroup || !headGroup || !leftArm || !rightArm || !leftLeg || !rightLeg) return;

      const sc = a.root.scale.x || 1;
      a.root.clear();
      a.root.add(model);
      a.root.scale.setScalar(sc);

      // Attach role-specific Indian Railway props to the Blender joints
      if (a.role === 'PORTER' || a.role === 'EXT_PORTER') {
        const trunk = new THREE.Mesh(trunkGeo, bagMats[idx % bagMats.length]);
        trunk.position.set(0, 0.42, 0);
        trunk.castShadow = true;
        headGroup.add(trunk);
        rightArm.rotation.x = 2.45;
        rightArm.rotation.z = -0.18;
      } else if (a.role === 'CHAIWALA') {
        const tray = new THREE.Mesh(trayGeo, metalMat);
        tray.position.set(0, -0.5, -0.2);
        const kettle = new THREE.Mesh(kettleGeo, metalMat);
        kettle.position.set(0, -0.38, -0.2);
        rightArm.add(tray, kettle);
        rightArm.rotation.x = 0.85;
      } else if ((a.role === 'BOARDING' || a.role === 'ALIGHTING' || a.role === 'FOB_WALKER' || a.role === 'EXT_WALKER') && idx % 3 !== 0) {
        const scMesh = new THREE.Mesh(suitcaseGeo, bagMats[idx % bagMats.length]);
        scMesh.position.set(0.09, -0.58, 0);
        scMesh.castShadow = true;
        rightArm.add(scMesh);
      }
      if ((a.role === 'BOARDING' || a.role === 'FOB_WALKER' || a.role === 'EXT_WALKER') && idx % 2 === 0) {
        const bp = new THREE.Mesh(backpackGeo, bagMats[(idx + 1) % bagMats.length]);
        bp.position.set(0, 0.34, 0.17);
        torsoGroup.add(bp);
      }

      a.torsoGroup = torsoGroup;
      a.headGroup = headGroup;
      a.leftArm = leftArm;
      a.rightArm = rightArm;
      a.leftLeg = leftLeg;
      a.rightLeg = rightLeg;
      a.leftShin = undefined;
      a.rightShin = undefined;
      a.leftForearm = undefined;
      a.rightForearm = undefined;
      a.isBlender = true;
    });
  });

  return {
    group,
    update,
    dispose: () => {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}
