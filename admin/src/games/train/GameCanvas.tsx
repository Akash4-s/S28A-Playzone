import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { apiClient } from './apiBridge';
import { TrainAudioEngine } from './audio';
import { useFullscreen } from './useFullscreen';
import { Icon, type IconName } from '../../shared/icons';
import { loadArrivalPlatform, saveArrivalPlatform } from './sessionStore';
import { SwipeDismiss } from './hud/SwipeDismiss';
import { SimulatorHud, TIME_SCALES, type HudActions, type YardTrainMarker } from './hud/SimulatorHud';
import { buildCabInterior } from './cabBuilder';
import { buildStation } from './stationBuilder';
import { buildLhbGeneratorCarMesh, buildRealCoachMesh, buildRealWap7Mesh, buildWap4Mesh, buildWdp4dMesh, liveryFor, loadBlenderIRModels, loadVandeModels, type CoachLivery } from './trainModels';
import { buildScenery, makeGroundMaterial, makeSky } from './sceneryBuilder';
import {
  CAMERA_MODE_LIST,
  clampCameraBounds,
  resolveInspectHit,
  tagInspectPart,
  type CameraControlState,
  type InspectPartMeta,
} from './cameraController';
import { buildCorridorWorldPlan, biomeForChunkIndex } from './world/routeWorldData';
import { buildCorridorWorldSystem } from './world/corridorWorldSystem';
import { buildRoadTrafficSystem } from './world/roadTrafficSystem';
import { WeatherSystem, type TimeOfDayMode, type WeatherKind } from './world/weatherSystem';
import { trackNetworkManager } from './world/trackNetwork';
import type { PlatformSelection } from './world/signalTypes';
import {
  HIGH_SPEED_CRITICAL_KMH,
  HIGH_SPEED_WARN_KMH,
  FIXED_DT,
  TrainSimulatorEngine,
  type CameraMode,
  type DriveMode,
  type EngineSnapshot,
  type ReverserMode,
  type SignallingRegime,
  type SimulationState,
} from './simulation';
import type {
  StationMeta,
  GameResultRecord,
  RouteGraphResponse,
  ScenarioItem,
  TimetableResponse,
  TrainFormationResponse,
} from './types';
import type { PassengerHudSnapshot } from './world/passengerSimulation';

export interface InitialCabControls {
  throttle: number;
  serviceBrake: number;
  reverser: ReverserMode;
  doorsOpen: boolean;
  headlights: boolean;
  emergencyBrake: boolean;
  muted: boolean;
}

interface GameCanvasProps {
  sessionId: string;
  timetable: TimetableResponse;
  graph: RouteGraphResponse;
  formation: TrainFormationResponse;
  scenario: ScenarioItem;
  stations?: Record<string, StationMeta>;
  quality: 'HIGH' | 'MEDIUM' | 'LOW';
  initialControls?: InitialCabControls;
  /** Recovery: restore this progress (train is held stationary & safe) and open paused. */
  initialSnapshot?: EngineSnapshot | null;
  initialCamera?: CameraMode | null;
  /** Called ~every 2 s and on page hide with a serialisable snapshot for refresh recovery. */
  onSnapshot?: (snap: EngineSnapshot, cameraMode: CameraMode) => void;
  onExitToMenu: () => void;
  onJourneyCompleted: (result: GameResultRecord, passengerSummary?: PassengerHudSnapshot) => void;
}

type ToastKind = 'info' | 'success' | 'warn' | 'danger';
interface Toast {
  id: number;
  key: string;
  text: string;
  kind: ToastKind;
  icon: IconName;
  ttl: number;
}

/** Stable platform assignment on UP corridor (PF 1..5). */
export function platformFor(trainNumber: string, code: string, count: number): number {
  if (count <= 1) return 2;
  let h = 2166136261;
  for (const ch of trainNumber + code) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const avail = Math.min(5, Math.max(2, count));
  const pool = avail >= 5 ? [1, 2, 3, 4, 5] : avail === 4 ? [1, 2, 3, 4] : avail === 3 ? [1, 2, 3] : [1, 2];
  return pool[Math.abs(h) % pool.length];
}

/** Queries continuous connected `TrackNetworkManager` spline for Platforms 1..5 (curved Hermite turnouts). */
function trackSplineAt(localZ: number, targetPf: number): { x: number; yaw: number; bankRad: number; onLoop: boolean; trackId: 'UP' | 'DN' | 'LOOP_W' | 'LOOP_E1' | 'LOOP_E2' } {
  const s = trackNetworkManager.sampleRouteSpline(localZ, targetPf);
  return { x: s.x, yaw: s.yaw, bankRad: s.bankRad, onLoop: s.onLoop, trackId: s.trackId };
}

function classifyMessage(msg: string): { kind: ToastKind; icon: IconName } {
  const m = msg.toLowerCase();
  if (m.includes('emergency brake applied') || m.includes('violation') || m.includes('overspeed')) return { kind: 'danger', icon: 'alert' };
  if (m.includes('cannot') || m.includes('interlock') || m.includes('overshot')) return { kind: 'warn', icon: 'alert' };
  if (m.includes('doors opened')) return { kind: 'success', icon: 'doorOpen' };
  if (m.includes('doors closed')) return { kind: 'success', icon: 'doorClosed' };
  if (m.includes('released')) return { kind: 'success', icon: 'check' };
  if (m.includes('stopped at') || m.includes('boarding') || m.includes('arrived')) return { kind: 'success', icon: 'station' };
  return { kind: 'info', icon: 'info' };
}

export function GameCanvas({
  sessionId,
  timetable,
  graph,
  formation,
  scenario,
  stations,
  quality,
  initialControls,
  initialSnapshot,
  initialCamera,
  onSnapshot,
  onExitToMenu,
  onJourneyCompleted,
}: GameCanvasProps) {
  const onSnapshotRef = useRef(onSnapshot);
  onSnapshotRef.current = onSnapshot;
  const initialSnapshotRef = useRef(initialSnapshot ?? null);
  const initialCameraRef = useRef(initialCamera ?? null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const fullscreen = useFullscreen(viewportRef);
  const engineRef = useRef<TrainSimulatorEngine | null>(null);
  const audioRef = useRef<TrainAudioEngine | null>(null);
  const cameraModeRef = useRef<CameraMode>('CHASE');
  const rakeRef = useRef<'WAP7' | 'VANDE'>('WAP7');
  const [hudHidden, setHudHidden] = useState(false);
  const driveModeRef = useRef<(m: DriveMode) => void>(() => {});
  const cycleTimeScaleRef = useRef<(dir: 1 | -1) => void>(() => {});
  const setTimeScaleRef = useRef<(v: number) => void>(() => {});
  const switchRakeRef = useRef<() => void>(() => {});
  const toggleWalkRef = useRef<() => void>(() => {});
  const switchTrackRef = useRef<(pf?: number) => void>(() => {});
  const clearSharedOncomingRef = useRef<() => void>(() => {});
  const pfOverridesRef = useRef<Record<string, number>>({});
  const [pfOverrideVersion, setPfOverrideVersion] = useState(0);
  const weatherSysRef = useRef<WeatherSystem | null>(null);
  const [weatherKind, setWeatherKind] = useState<WeatherKind>(scenario.weather === 'RAIN' ? 'LIGHT_RAIN' : 'SUNNY');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDayMode>('AUTO');
  const walkPadRef = useRef<{ fwd: number; str: number }>({ fwd: 0, str: 0 });
  const walkInteractRef = useRef<() => void>(() => {});
  const pausedRef = useRef(false);
  const completedSentRef = useRef(false);

  const [hud, setHud] = useState<SimulationState | null>(null);
  const [cameraMode, setCameraMode] = useState<CameraMode>('CHASE');
  const [camState, setCamState] = useState<CameraControlState>({
    mode: 'CHASE',
    inspectMode: false,
    panTool: false,
    zoomPct: 100,
    coachIdx: 0,
    coachCount: 9,
    coachTitle: 'Locomotive WAP-7',
    inspectedPart: null,
  });
  const inspectModeRef = useRef(false);
  const panToolRef = useRef(false);
  const setCameraModeRef = useRef<(m: CameraMode) => void>(() => {});
  const zoomByRef = useRef<(factor: number) => void>(() => {});
  const stepCoachRef = useRef<(delta: number) => void>(() => {});
  const toggleInspectRef = useRef<() => void>(() => {});
  const togglePanToolRef = useRef<() => void>(() => {});
  const clearInspectRef = useRef<() => void>(() => {});
  const [walkHint, setWalkHint] = useState<string | null>(null);
  const [yardTrains, setYardTrains] = useState<YardTrainMarker[]>([]);
  const [rake, setRake] = useState<'WAP7' | 'VANDE'>('WAP7');
  const [paused, setPaused] = useState(false);
  const [showRouteMap, setShowRouteMap] = useState(() => (typeof window !== 'undefined' ? window.innerWidth > 920 : true));
  const [muted, setMuted] = useState(Boolean(initialControls?.muted));
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastIdRef = useRef(0);
  const lastMsgKeyRef = useRef('');
  const resetViewRef = useRef<() => void>(() => {});
  const announceRef = useRef<() => void>(() => {});
  const notifyRef = useRef<(text: string, kind?: ToastKind, icon?: IconName, key?: string, ttl?: number) => void>(() => {});

  const pushToast = useCallback((text: string, kind: ToastKind = 'info', icon: IconName = 'info', key: string = text, ttlOverride?: number) => {
    const ttl = ttlOverride ?? (kind === 'danger' ? 5200 : 3400);
    setToasts((prev) => {
      const id = ++toastIdRef.current;
      if (prev.some((t) => t.key === key)) return prev.map((t) => (t.key === key ? { ...t, id, text, kind, icon, ttl } : t));
      return [...prev.slice(-2), { id, key, text, kind, icon, ttl }];
    });
  }, []);
  notifyRef.current = pushToast;
  const dismissToast = useCallback((id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)), []);

  useEffect(() => {
    const engine = new TrainSimulatorEngine(
      timetable,
      graph,
      formation,
      scenario.startTime,
      scenario.simulatedAiTrafficCount,
      stations,
    );
    if (initialControls) {
      engine.setReverser(initialControls.reverser);
      if (initialControls.doorsOpen !== engine.state.doorsOpen) engine.toggleDoors();
      engine.state.headlights = initialControls.headlights;
      engine.setServiceBrake(initialControls.serviceBrake);
      if (initialControls.emergencyBrake !== engine.state.emergencyBrake) engine.toggleEmergencyBrake();
      if (!engine.state.emergencyBrake && initialControls.throttle > 0) {
        engine.setThrottle(initialControls.throttle);
      }
    }
    if (initialSnapshotRef.current) {
      engine.restoreSnapshot(initialSnapshotRef.current);
      const cam = initialCameraRef.current;
      if (cam && cam !== 'WALK') {
        cameraModeRef.current = cam;
        setCameraMode(cam);
      }
      pausedRef.current = true;
      setPaused(true);
    }
    // Career/next journey continuity: start on the platform the previous journey ended on at this station
    {
      const originCode = timetable.stops[0]?.stationCode;
      const savedPf = originCode && !initialSnapshotRef.current ? loadArrivalPlatform(originCode) : null;
      if (originCode && savedPf) {
        const count = Math.min(5, Math.max(2, stations?.[originCode]?.platformCount ?? 2));
        pfOverridesRef.current[originCode] = Math.min(savedPf, count);
      }
    }
    engineRef.current = engine;
    const audio = new TrainAudioEngine();
    audio.muted = Boolean(initialControls?.muted);
    audioRef.current = audio;
    setHud({ ...engine.state });

    const container = mountRef.current!;
    const scene = new THREE.Scene();
    const isRain = scenario.weather === 'RAIN';
    const weatherSys = new WeatherSystem(isRain ? 'LIGHT_RAIN' : 'SUNNY');
    weatherSysRef.current = weatherSys;
    const sky = makeSky(isRain);
    const skyBgColor = new THREE.Color(isRain ? 0x8a97a6 : 0x9ec7ea);
    scene.background = skyBgColor;
    scene.add(sky.group);
    const sceneFog = new THREE.FogExp2(isRain ? 0x7c8795 : 0xc7d8e6, isRain ? 0.0022 : 0.00128);
    scene.fog = sceneFog;

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      1600,
    );

    const renderer = new THREE.WebGLRenderer({ antialias: quality !== 'LOW', powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'HIGH' ? 2 : quality === 'MEDIUM' ? 1.5 : 1.1));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = quality !== 'LOW';
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = quality === 'HIGH' ? 0.78 : quality === 'MEDIUM' ? 0.64 : 0.45;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Lighting with real sun shadows + balanced sky fill (adaptive shadow resolution)
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3b442b, isRain ? 0.55 : 0.72);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xfff5e4, isRain ? 0.85 : 2.55);
    sun.position.copy(sky.sunDirection).multiplyScalar(180);
    if (quality !== 'LOW') {
      const shadowRes = quality === 'HIGH' ? 2048 : 1024;
      sun.castShadow = true;
      sun.shadow.mapSize.set(shadowRes, shadowRes);
      sun.shadow.camera.near = 20;
      sun.shadow.camera.far = 420;
      sun.shadow.camera.left = -95;
      sun.shadow.camera.right = 95;
      sun.shadow.camera.top = 95;
      sun.shadow.camera.bottom = -95;
      sun.shadow.bias = -0.0005;
    }
    scene.add(sun);

    // Ground plane (stays centered under train Z=0)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2600),
      makeGroundMaterial(),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    scene.add(ground);

    // Crushed-stone ballast texture for Up & Down broad-gauge tracks (Screenshot 2 look)
    const ballastCanvas = document.createElement('canvas');
    ballastCanvas.width = 256;
    ballastCanvas.height = 256;
    const bCtx = ballastCanvas.getContext('2d')!;
    bCtx.fillStyle = '#5c554e';
    bCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4200; i++) {
      const shade = 65 + ((i * 37) % 68);
      bCtx.fillStyle = `rgb(${shade},${shade - 4},${shade - 9})`;
      bCtx.fillRect((i * 73) % 254, (i * 139) % 254, 2 + (i % 3), 2 + ((i + 1) % 3));
    }
    const ballastTex = new THREE.CanvasTexture(ballastCanvas);
    ballastTex.colorSpace = THREE.SRGBColorSpace;
    ballastTex.wrapS = ballastTex.wrapT = THREE.RepeatWrapping;
    ballastTex.repeat.set(2, 520);
    const ballastMat = new THREE.MeshStandardMaterial({ map: ballastTex, roughness: 0.96 });
    const ballastMain = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 2000), ballastMat);
    ballastMain.position.set(0, 0.05, -600);
    ballastMain.receiveShadow = true;
    const ballastDown = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.2, 2000), ballastMat);
    ballastDown.position.set(6.5, 0.05, -600);
    ballastDown.receiveShadow = true;
    scene.add(ballastMain, ballastDown);

    // Steel rails (1.676m broad gauge — brushed steel gleam)
    const railMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.86, roughness: 0.24 });
    for (const trackX of [0, 6.5]) {
      for (const offset of [-0.84, 0.84]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 2000), railMat);
        rail.position.set(trackX + offset, 0.22, -600);
        scene.add(rail);
      }
    }

    // OHE Wires for both tracks + catenary messenger wire
    const oheWireMat = new THREE.MeshBasicMaterial({ color: 0x1e293b });
    for (const wx of [0, 6.5]) {
      const contactWire = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2000), oheWireMat);
      contactWire.position.set(wx, 5.4, -600);
      const catWire = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 2000), oheWireMat);
      catWire.position.set(wx, 6.05, -600);
      scene.add(contactWire, catWire);
    }

    // Repeating world props (sleepers, OHE steel portal gantries) wrapped around train
    const worldWrapGroup = new THREE.Group();
    scene.add(worldWrapGroup);

    const sleeperCanvas = document.createElement('canvas');
    sleeperCanvas.width = 128;
    sleeperCanvas.height = 32;
    const sCtx = sleeperCanvas.getContext('2d')!;
    sCtx.fillStyle = '#736d67';
    sCtx.fillRect(0, 0, 128, 32);
    for (let i = 0; i < 400; i++) {
      sCtx.fillStyle = i % 2 === 0 ? 'rgba(40,36,32,0.22)' : 'rgba(185,180,175,0.14)';
      sCtx.fillRect((i * 41) % 126, (i * 19) % 30, 3, 2);
    }
    sCtx.fillStyle = '#2b2520';
    sCtx.fillRect(16, 0, 12, 32);
    sCtx.fillRect(100, 0, 12, 32);
    const sleeperTex = new THREE.CanvasTexture(sleeperCanvas);
    sleeperTex.colorSpace = THREE.SRGBColorSpace;
    const mastMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.58, roughness: 0.42 });
    const sleeperMat = new THREE.MeshStandardMaterial({ map: sleeperTex, roughness: 0.92 });

    const CHUNK_LEN = 1200;
    const mastGeo = new THREE.BoxGeometry(0.24, 6.8, 0.24);
    const portalTopGeo = new THREE.BoxGeometry(11.4, 0.26, 0.22);
    const portalSubGeo = new THREE.BoxGeometry(11.4, 0.14, 0.16);
    const dropperGeo = new THREE.BoxGeometry(0.12, 0.75, 0.12);
    const sleeperGeo = new THREE.BoxGeometry(2.6, 0.12, 0.26);

    const masts: THREE.Group[] = [];
    const strutGeo = new THREE.BoxGeometry(0.08, 0.65, 0.08);
    for (let z = 100; z > -CHUNK_LEN; z -= 55) {
      const mastObj = new THREE.Group();
      const postL = new THREE.Mesh(mastGeo, mastMat);
      postL.position.set(-2.3, 3.4, 0);
      const postR = new THREE.Mesh(mastGeo, mastMat);
      postR.position.set(8.8, 3.4, 0);
      const topBeam = new THREE.Mesh(portalTopGeo, mastMat);
      topBeam.position.set(3.25, 6.65, 0);
      const subBeam = new THREE.Mesh(portalSubGeo, mastMat);
      subBeam.position.set(3.25, 6.1, 0);
      mastObj.add(postL, postR, topBeam, subBeam);
      // Steel lattice diagonal web struts along the overhead gantry (Screenshot 2 style)
      for (let bx = -1.7; bx <= 8.2; bx += 0.95) {
        const st = new THREE.Mesh(strutGeo, mastMat);
        st.position.set(bx, 6.38, 0);
        st.rotation.z = Math.round(bx * 2) % 2 === 0 ? 0.55 : -0.55;
        mastObj.add(st);
      }
      const dropA = new THREE.Mesh(dropperGeo, mastMat);
      dropA.position.set(0, 5.75, 0);
      const dropB = new THREE.Mesh(dropperGeo, mastMat);
      dropB.position.set(6.5, 5.75, 0);
      mastObj.add(dropA, dropB);

      mastObj.userData.baseZ = z;
      worldWrapGroup.add(mastObj);
      masts.push(mastObj);
    }

    const sleepers: THREE.Mesh[] = [];
    const sleeperStep = quality === 'LOW' ? 4 : 2;
    for (const tx of [0, 6.5]) {
      for (let z = 40; z > -240; z -= sleeperStep) {
        const sl = new THREE.Mesh(sleeperGeo, sleeperMat);
        sl.position.set(tx, 0.15, z);
        sl.userData.baseZ = z;
        worldWrapGroup.add(sl);
        sleepers.push(sl);
      }
    }

    const scenery = buildScenery(
      timetable.stops.map((st) => st.distanceFromOriginKm * 1000),
      quality,
    );
    scene.add(scenery.group);

    // Living Railway World (non-stop stations, interactive level crossings, construction zones, ROB/RUB/viaducts/tunnels)
    const worldPlan = buildCorridorWorldPlan(timetable);
    const corridor = buildCorridorWorldSystem(worldPlan);
    scene.add(corridor.group);

    // Parallel Highway Traffic (West National Highway & East State Highway)
    const roadTraffic = buildRoadTrafficSystem();
    scene.add(roadTraffic.group);

    // Player train: Authentic Indian Railways WAP-7 + LHB/ICF passenger coaches
    const playerLv = liveryFor(timetable.trainNumber, timetable.officialName);
    const doorMeshes: THREE.Object3D[] = [];
    let disposed = false;

    const trainGroup = new THREE.Group();
    const playerLoco = new THREE.Group();
    playerLoco.add(buildRealWap7Mesh('30264', 'GZB'));
    // External seated human Loco Pilot visible through windshield/side window in chase/drone/trackside views
    const makeExternalDriver = (): THREE.Group => {
      const g = new THREE.Group();
      const shirt = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.72 });
      const vest = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.58 });
      const skin = new THREE.MeshStandardMaterial({ color: 0x9c6b49, roughness: 0.65 });
      const cap = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 });
      const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.44, 0.22), shirt);
      torso.position.y = 0.22;
      const hiVis = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.23), vest);
      hiVis.position.y = 0.26;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 10), skin);
      head.position.y = 0.54;
      const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.115, 0.06, 10), cap);
      peak.position.set(0, 0.61, 0);
      g.add(torso, hiVis, head, peak);
      g.position.set(0.56, 2.66, -8.36);
      return g;
    };
    const extDriver = makeExternalDriver();
    tagInspectPart(extDriver, {
      id: 'ext_loco_pilot',
      name: 'Seated Indian Loco Pilot',
      category: 'CABIN',
      description: 'Chief Loco Pilot in blue uniform & hi-vis vest operating right-hand driving desk.',
      focusRadius: 2.2,
      focusDir: [0.55, 0.25, -0.8],
      coachIdx: 0,
    });
    playerLoco.add(extDriver);

    const playerWheelMeshes: THREE.Mesh[] = [];
    const collectWheelMeshes = () => {
      playerWheelMeshes.length = 0;
      trainGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.userData?.isTrainWheel === true) {
          playerWheelMeshes.push(m);
        }
      });
    };
    const wap7Headlight = new THREE.SpotLight(0xfffbeb, 70, 240, Math.PI / 6, 0.35, 1.2);
    wap7Headlight.position.set(0, 3.6, -10.3);
    const hlTarget = new THREE.Object3D();
    hlTarget.position.set(0, 0.8, -90);
    trainGroup.add(playerLoco, wap7Headlight, hlTarget);
    wap7Headlight.target = hlTarget;

    // 3D Loco Cab Interior (shown when cameraMode === 'CAB')
    const cabRig = buildCabInterior();
    scene.add(cabRig.group);

    const paxSeatGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.56, 6);
    const paxSeatMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.85 });
    const paxSeatColors = [new THREE.Color(0x60a5fa), new THREE.Color(0xfbbf24), new THREE.Color(0xf87171), new THREE.Color(0x34d399), new THREE.Color(0xe2e8f0)];
    const paxSeatMtx = new THREE.Matrix4();
    const SEATS_PER_COACH_VIS = 14;
    const playerCoachSlots: Array<{ wrapper: THREE.Group; isGuard: boolean; z: number; vehicleIdx: number; paxMesh?: THREE.InstancedMesh }> = [];
    let coachZ = 22.8;
    for (let i = 1; i < Math.min(formation.vehicles.length, 9); i++) {
      const role = formation.vehicles[i].role;
      const isGuard = role.includes('GUARD');
      const isPantry = role.includes('PANTRY');
      const wrapper = new THREE.Group();
      const roleTitle = isGuard ? `EOG / Guard Van` : isPantry ? `Pantry Car` : `${role.replace(/_/g, ' ')}`;
      wrapper.userData.inspectCoachIdx = i;
      wrapper.userData.inspectCoachTitle = `C${i} · ${roleTitle}`;
      const coach = isGuard
        ? buildLhbGeneratorCarMesh()
        : buildRealCoachMesh(role.includes('AC') ? 'LHB_RED' : playerLv.coach);
      wrapper.add(coach);
      let paxMesh: THREE.InstancedMesh | undefined;
      if (!isGuard && !isPantry) {
        paxMesh = new THREE.InstancedMesh(paxSeatGeo, paxSeatMat, SEATS_PER_COACH_VIS);
        for (let s = 0; s < SEATS_PER_COACH_VIS; s++) {
          const sx = s % 2 === 0 ? -0.95 : 0.95;
          const sz = -8.4 + Math.floor(s / 2) * 2.75;
          paxSeatMtx.makeTranslation(sx, 2.02, sz);
          paxMesh.setMatrixAt(s, paxSeatMtx);
          paxMesh.setColorAt(s, paxSeatColors[(i + s) % paxSeatColors.length]);
        }
        paxMesh.instanceMatrix.needsUpdate = true;
        if (paxMesh.instanceColor) paxMesh.instanceColor.needsUpdate = true;
        paxMesh.count = 0;
        wrapper.add(paxMesh);
      }
      wrapper.position.z = coachZ;
      trainGroup.add(wrapper);
      playerCoachSlots.push({ wrapper, isGuard, z: coachZ, vehicleIdx: i, paxMesh });
      coachZ += 23.4;
    }
    let lastPaxVisualStamp = -1;
    scene.add(trainGroup);
    collectWheelMeshes();

    // Vande Bharat rake (alternative visual): driving car + trailers + driving car. Built once models load.
    const vbGroup = new THREE.Group();
    vbGroup.visible = false;
    scene.add(vbGroup);
    const vbHeadlight = new THREE.SpotLight(0xfffbeb, 70, 240, Math.PI / 6, 0.35, 1.2);
    vbHeadlight.position.set(0, 2.2, -11);
    const vbTarget = new THREE.Object3D();
    vbTarget.position.set(0, 1.5, -80);
    vbGroup.add(vbHeadlight, vbTarget);
    vbHeadlight.target = vbTarget;
    let vbHeadCar: THREE.Object3D | null = null;
    const vbCars: Array<{ obj: THREE.Object3D; z: number; rev?: boolean }> = [];
    let vbReady = false;
    const stationModels: {
      loco: THREE.Object3D;
      coach: THREE.Object3D;
      locos: THREE.Object3D[];
      coaches: THREE.Object3D[];
    } = {
      loco: buildRealWap7Mesh('30218', 'LGD'),
      coach: buildRealCoachMesh('LHB_RED'),
      locos: [buildWap4Mesh(), buildWdp4dMesh(), buildRealWap7Mesh('30264', 'GZB')],
      coaches: [buildRealCoachMesh('ICF_BLUE'), buildRealCoachMesh('LHB_RED'), buildRealCoachMesh('SHATABDI')],
    };
    let vbModels: { head: THREE.Object3D; trailer: THREE.Object3D } | null = null;

    void loadVandeModels().then((vb) => {
      if (!vb || disposed) return;
      const head = vb.head.clone(true);
      head.position.z = 4.8;
      vbGroup.add(head);
      vbHeadCar = head;
      vbCars.push({ obj: head, z: 4.8 });
      let z = 4.8 + 24.0;
      for (let i = 0; i < 6; i++) {
        const t = vb.trailer.clone(true);
        t.position.z = z;
        vbGroup.add(t);
        vbCars.push({ obj: t, z });
        z += 24.0;
      }
      const tail = vb.head.clone(true);
      tail.rotation.y = Math.PI;
      tail.position.z = z - 0.4;
      vbGroup.add(tail);
      vbCars.push({ obj: tail, z: z - 0.4, rev: true });
      vbGroup.traverse((o) => {
        if (/_Door_[LR]\d+(_Glass)?$/.test(o.name)) doorMeshes.push(o);
      });
      head.userData.inspectCoachIdx = 0;
      head.userData.inspectCoachTitle = 'Vande Bharat Driving Cab (DTC)';
      tagInspectPart(head, {
        id: 'vb_head_car',
        name: 'Vande Bharat Aerodynamic Driving Car',
        category: 'LOCOMOTIVE',
        description: 'Self-propelled semi-high-speed Train 18 aerodynamic cab with sealed gangways & LED DRL.',
        focusRadius: 11.5,
        focusDir: [0.68, 0.25, -0.68],
        coachIdx: 0,
      });
      vbCars.forEach((vc, idx) => {
        if (idx === 0) return;
        vc.obj.userData.inspectCoachIdx = idx;
        vc.obj.userData.inspectCoachTitle = idx === vbCars.length - 1 ? 'Rear Driving Car (DTC)' : `Vande Coach C${idx}`;
        tagInspectPart(vc.obj, {
          id: `vb_car_${idx}`,
          name: vc.obj.userData.inspectCoachTitle as string,
          category: 'COACH',
          description: 'Underslung 3-phase IGBT propulsion trailer coach with automatic plug doors & panorama windows.',
          focusRadius: 12.0,
          focusDir: [0.88, 0.24, -0.4],
          coachIdx: idx,
        });
      });
      vbReady = true;
      vbModels = vb;
      station.setModels({ ...stationModels, vbHead: vbModels.head, vbTrailer: vbModels.trailer });
    });
    switchRakeRef.current = () => {
      const next = rakeRef.current === 'WAP7' ? 'VANDE' : 'WAP7';
      if (next === 'VANDE' && !vbReady) {
        notifyRef.current('Vande Bharat model still loading…', 'warn', 'info', 'rake');
        return;
      }
      rakeRef.current = next;
      setRake(next);
      notifyRef.current(next === 'VANDE' ? 'Rake: Vande Bharat (EMU)' : 'Rake: WAP-7 + LHB coaches', 'info', 'station', 'rake');
    };

    // Station: platform, canopy, FOB, building, name boards (EN/HI/PA), people
    const effectivePlatform = (code: string, count: number) =>
      pfOverridesRef.current[code] ?? platformFor(timetable.trainNumber, code, count);
    const stationInfo = (code: string) => {
      const m = stations?.[code];
      const count = m?.platformCount ?? 2;
      return { name: m?.name ?? code, platformCount: count, platform: effectivePlatform(code, count) };
    };
    let curTrainX = 0;
    let curTrainYaw = 0;
    let curTrackId: YardTrainMarker['track'] = 'UP';
    let curTargetPf: PlatformSelection = 2;
    switchTrackRef.current = (explicitPf?: number) => {
      const nextStop = timetable.stops[engine.state.nextStopIndex];
      if (!nextStop) return;
      const code = nextStop.stationCode;
      const localZ = nextStop.distanceFromOriginKm * 1000 - engine.state.distanceMeters;
      if (localZ < 540 && localZ > -330) {
        notifyRef.current('Points locked while train is inside station yard turnout!', 'warn', 'alert', 'pf-lock');
        return;
      }
      const count = stations?.[code]?.platformCount ?? 2;
      const maxPf = Math.min(5, Math.max(2, count));
      const cur = effectivePlatform(code, count);
      const nextPf = explicitPf != null && explicitPf >= 1 && explicitPf <= maxPf
        ? explicitPf
        : (cur % maxPf) + 1;
      const switched = trackNetworkManager.setPlatformRoute(code, nextPf as 1 | 2 | 3 | 4 | 5, localZ);
      const check = trackNetworkManager.validateConnectivity(code, nextPf as 1 | 2 | 3 | 4 | 5);
      if (!switched || !check.valid) {
        notifyRef.current(check.reason ?? 'Route locked by track interlocking.', 'warn', 'alert', 'pf-lock');
        return;
      }
      pfOverridesRef.current[code] = nextPf;
      setPfOverrideVersion((v) => v + 1);
      lastSignStation = '';
      const routeHint =
        nextPf === 1 ? 'West Loop (-12m)'
          : nextPf === 2 ? 'UP Mainline'
            : nextPf === 3 ? 'DN Center Line'
              : nextPf === 4 ? 'East Island Loop 1'
                : 'East Loop 2';
      notifyRef.current(`${code} Route Set: Platform ${nextPf} (${routeHint})`, 'info', 'station', 'pf-switch');
    };
    const station = buildStation();
    station.setModels(stationModels);
    const stationGroup = station.group;
    scene.add(stationGroup);

    // Fixed trackside signal masts (Indian Railways 4-aspect MACLS). A pool of masts is re-assigned to the nearest
    // real signals each frame; every mast is placed from the signal's FIXED route coordinate, never from the train.
    const sigBaseMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    const sigHeadMat = new THREE.MeshStandardMaterial({ color: 0x0b0f17, roughness: 0.7 });
    const sigPlateMat = new THREE.MeshStandardMaterial({ color: 0x111827 });
    const sigLampGeo = new THREE.SphereGeometry(0.17, 12, 12);
    const makeSignalMast = () => {
      const g = new THREE.Group();
      const lamp = (y: number) => {
        const m = new THREE.Mesh(sigLampGeo, new THREE.MeshBasicMaterial({ color: 0x0f172a }));
        m.position.set(0, y, 0.24);
        return m;
      };
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 6.0, 8), mastMat);
      pole.position.set(0, 3.0, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), sigBaseMat);
      base.position.set(0, 0.2, 0);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.68, 2.35, 0.45), sigHeadMat);
      head.position.set(0, 5.25, 0);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.98, 2.6, 0.08), sigPlateMat);
      plate.position.set(0, 5.25, -0.2);
      const yTop = lamp(6.05), green = lamp(5.52), yellow = lamp(4.98), red = lamp(4.44);
      const feather = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.08), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
      feather.position.set(0.38, 6.62, 0.22);
      feather.rotation.z = -0.65;
      feather.visible = false;
      g.add(pole, base, head, plate, yTop, green, yellow, red, feather);
      g.visible = false;
      scene.add(g);
      return { g, yTop, green, yellow, red, feather };
    };
    const signalMasts = Array.from({ length: 12 }, makeSignalMast);

    // AI Train visual meshes (real WAP-4 / WDP-4D / WAP-7 + coaches)
    const aiUpgradeSlots: Array<{ locoWrap: THREE.Group; coachWraps: THREE.Group[]; variant: number }> = [];
    const aiMeshes: THREE.Group[] = engine.state.aiTrains.map((_, idx) => {
      const g = new THREE.Group();
      const locoWrap = new THREE.Group();
      const aiKind = engine.state.aiTrains[idx]?.kind;
      // Electric corridor: Shatabdis run WAP-7, mail/express services alternate WAP-4 / WAP-7
      locoWrap.add(
        aiKind === 'SHTB' || idx % 2 === 1
          ? buildRealWap7Mesh(`3${(engine.state.aiTrains[idx]?.trainNumber ?? '0310').slice(-4)}`, 'GZB')
          : buildWap4Mesh(),
      );
      const c1 = new THREE.Group();
      c1.add(buildRealCoachMesh(idx % 2 === 0 ? 'ICF_BLUE' : 'LHB_RED'));
      c1.position.z = 22.8;
      const c2 = new THREE.Group();
      c2.add(buildRealCoachMesh(idx % 2 === 0 ? 'ICF_BLUE' : 'LHB_RED'));
      c2.position.z = 46.2;
      g.add(locoWrap, c1, c2);
      scene.add(g);
      aiUpgradeSlots.push({ locoWrap, coachWraps: [c1, c2], variant: idx });
      return g;
    });

    // Oncoming passenger trains on the neighbouring (down) line, spawned repeatedly ahead of the player
    interface Oncoming { group: THREE.Group; z: number; speed: number; length: number; delay: number; active: boolean }
    const oncoming: Oncoming[] = [];
    const oncomingUpgradeSlots: Array<{ locoWrap: THREE.Group; coachWraps: THREE.Group[]; variant: number }> = [];
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group();
      const coachL: CoachLivery = k === 0 ? 'ICF_BLUE' : 'LHB_RED';
      const locoWrap = new THREE.Group();
      locoWrap.add(k === 0 ? buildWap4Mesh() : buildWdp4dMesh());
      g.add(locoWrap);
      const n = 7 + (k * 2);
      const coachWraps: THREE.Group[] = [];
      for (let i = 0; i < n; i++) {
        const cWrap = new THREE.Group();
        cWrap.add(buildRealCoachMesh(coachL));
        cWrap.position.z = 22.8 + 23.4 * i;
        g.add(cWrap);
        coachWraps.push(cWrap);
      }
      g.rotation.y = Math.PI;
      g.visible = false;
      scene.add(g);
      oncomingUpgradeSlots.push({ locoWrap, coachWraps, variant: k });
      oncoming.push({ group: g, z: -2000, speed: 24 + Math.random() * 14, length: 22.8 + 23.4 * n, delay: 4 + k * 14 + Math.random() * 6, active: false });
    }
    clearSharedOncomingRef.current = () => {
      for (const o of oncoming) {
        if (o.active && o.z < 120 && o.z > -1250) {
          o.active = false;
          o.z = -2000;
          o.delay = 14 + Math.random() * 12;
          o.group.visible = false;
        }
      }
    };

    // Upgrade player, station, AI & oncoming consists to photorealistic Blender GLBs once loaded
    void loadBlenderIRModels().then((ir) => {
      if (!ir || disposed) return;
      playerLoco.clear();
      playerLoco.add(ir.wap7.clone(true));
      playerLoco.add(extDriver);
      for (const slot of playerCoachSlots) {
        if (!slot.isGuard) {
          slot.wrapper.clear();
          slot.wrapper.add(ir.lhbCoach.clone(true));
        }
      }
      collectWheelMeshes();
      stationModels.loco = ir.wap7;
      stationModels.coach = ir.lhbCoach;
      stationModels.locos = [ir.wap7, ir.wap5, ir.wag9];
      stationModels.coaches = [ir.lhbCoach, ir.lhbCoach, buildRealCoachMesh('SHATABDI')];
      station.setModels(vbModels ? { ...stationModels, vbHead: vbModels.head, vbTrailer: vbModels.trailer } : stationModels);

      const locoPool = [ir.wap5, ir.wag9, ir.wap7];
      for (const slot of aiUpgradeSlots) {
        slot.locoWrap.clear();
        slot.locoWrap.add(locoPool[slot.variant % locoPool.length].clone(true));
        for (const cw of slot.coachWraps) {
          cw.clear();
          cw.add(ir.lhbCoach.clone(true));
        }
      }
      for (const slot of oncomingUpgradeSlots) {
        slot.locoWrap.clear();
        slot.locoWrap.add((slot.variant === 0 ? ir.wap5 : ir.wap7).clone(true));
        for (const cw of slot.coachWraps) {
          cw.clear();
          cw.add(ir.lhbCoach.clone(true));
        }
      }
    });

    // Rain particles (always allocated so runtime weather selector toggles seamlessly)
    const rainCount = quality === 'LOW' ? 700 : 1400;
    const rainPos = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      rainPos[i * 3] = (Math.random() - 0.5) * 95;
      rainPos[i * 3 + 1] = Math.random() * 45;
      rainPos[i * 3 + 2] = (Math.random() - 0.5) * 145;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    const rainMat = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.22, transparent: true, opacity: 0.72 });
    const rainPoints = new THREE.Points(rainGeo, rainMat);
    rainPoints.visible = isRain;
    scene.add(rainPoints);

    // Advanced 8-mode camera orbit, zoom, pan, raycast part inspection & walk state
    const orbit = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0, panZ: 0 };
    const walk = { x: -2.7, y: 2.75, z: 1.5, yaw: 0.35, pitch: 0 };
    const camPos = new THREE.Vector3();
    const camTgt = new THREE.Vector3();
    const _focusBox = new THREE.Box3();
    const _focusCenter = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let camInit = false;
    let coachIdx = 0;
    let focusedObj: THREE.Object3D | null = null;
    let focusedMeta: InspectPartMeta | null = null;
    const selectionHighlight = new THREE.BoxHelper(new THREE.Object3D(), 0x38bdf8);
    selectionHighlight.visible = false;
    selectionHighlight.raycast = () => {};
    scene.add(selectionHighlight);

    const coachLabelFor = (idx: number): string => {
      if (rakeRef.current === 'VANDE' && vbCars[idx]) {
        return (vbCars[idx].obj.userData?.inspectCoachTitle as string) || (idx === 0 ? 'Vande Bharat Cab' : `Coach C${idx}`);
      }
      if (idx <= 0) return 'Locomotive WAP-7';
      return (playerCoachSlots[idx - 1]?.wrapper.userData?.inspectCoachTitle as string) || `Coach C${idx}`;
    };

    const syncCamUi = () => {
      const vbOn = rakeRef.current === 'VANDE' && vbReady;
      const totalCars = vbOn ? vbCars.length : 1 + playerCoachSlots.length;
      setCamState({
        mode: cameraModeRef.current,
        inspectMode: inspectModeRef.current,
        panTool: panToolRef.current,
        zoomPct: Math.round((1 / orbit.zoom) * 100),
        coachIdx,
        coachCount: Math.max(1, totalCars),
        coachTitle: coachLabelFor(coachIdx),
        inspectedPart: focusedMeta
          ? {
              id: focusedMeta.id,
              name: focusedMeta.name,
              category: focusedMeta.category,
              description: focusedMeta.description,
              coachIdx: focusedMeta.coachIdx,
              coachTitle: focusedMeta.coachTitle,
            }
          : null,
      });
    };

    toggleWalkRef.current = () => {
      if (cameraModeRef.current === 'WALK') {
        cameraModeRef.current = 'CAB';
        setCameraMode('CAB');
        setWalkHint(null);
        orbit.yaw = 0; orbit.pitch = 0; orbit.zoom = 1;
        notifyRef.current('Boarded Engine Cab', 'info', 'train', 'walk');
        return;
      }
      if (engine.state.velocityMps > 0.35) {
        notifyRef.current('Stop train first to step out onto platform!', 'warn', 'alert', 'walk-warn');
        return;
      }
      const nearPlatform = stationGroup.visible && Math.abs(stationGroup.position.z) < 280;
      const onWestLoop = Math.abs(curTrainX + 12) < 4;
      walk.x = nearPlatform ? (onWestLoop ? -9.4 : -2.7) : curTrainX - 3.5;
      walk.y = nearPlatform ? 2.75 : 1.75;
      walk.z = 1.5;
      walk.yaw = onWestLoop ? -0.35 : 0.25;
      walk.pitch = 0;
      cameraModeRef.current = 'WALK';
      setCameraMode('WALK');
      notifyRef.current('Stepped out: WASD / D-Pad to walk platforms, shops & outside (G to board)', 'info', 'pin', 'walk');
    };

    walkInteractRef.current = () => {
      if (cameraModeRef.current !== 'WALK') return;
      if (Math.abs(walk.x - curTrainX) < 3.6 && Math.abs(walk.z) < 10) {
        toggleWalkRef.current();
        return;
      }
      engine.state.score += 10;
      setHud({ ...engine.state });
      notifyRef.current('Visited station stall (+10 pts)!', 'success', 'station', 'stall');
    };
    driveModeRef.current = (m) => {
      engine.setDriveMode(m);
      if (m !== 'CRUISE') { engine.state.throttle = m === 'NORMAL' ? engine.state.throttle : engine.state.throttle; engine.state.serviceBrake = 0; }
      setHud({ ...engine.state });
      const label = { NORMAL: 'Normal acceleration', FAST: 'FAST boost', SLOW: 'SLOW boost (gentle)', CRUISE: `Cruise control ${engine.state.cruiseTargetKmh} km/h` }[m];
      notifyRef.current(label, 'info', 'speed', 'drivemode');
    };
    setTimeScaleRef.current = (v) => {
      engine.state.timeScale = v;
      setHud({ ...engine.state });
      notifyRef.current(`Simulation speed ${v}×`, 'info', 'speed', 'simspeed');
    };
    cycleTimeScaleRef.current = (dir) => {
      const cur = Math.max(0, TIME_SCALES.indexOf(engine.state.timeScale));
      setTimeScaleRef.current(TIME_SCALES[(cur + dir + TIME_SCALES.length) % TIME_SCALES.length]);
    };
    const clearInspection = (quiet = false) => {
      focusedObj = null;
      focusedMeta = null;
      selectionHighlight.visible = false;
      syncCamUi();
      if (!quiet) notifyRef.current('Cleared component focus', 'info', 'reset', 'inspect-clear');
    };
    clearInspectRef.current = () => clearInspection(false);

    const resetView = () => {
      orbit.yaw = 0; orbit.pitch = 0; orbit.zoom = 1;
      orbit.panX = 0; orbit.panY = 0; orbit.panZ = 0;
      focusedObj = null;
      focusedMeta = null;
      selectionHighlight.visible = false;
      syncCamUi();
      notifyRef.current('Camera reset to default', 'info', 'reset', 'view-reset');
    };
    resetViewRef.current = resetView;

    const applyCameraMode = (next: CameraMode, resetOrbit = true) => {
      cameraModeRef.current = next;
      if (resetOrbit) {
        orbit.yaw = 0; orbit.pitch = 0; orbit.zoom = 1;
        orbit.panX = 0; orbit.panY = 0; orbit.panZ = 0;
        focusedObj = null;
        focusedMeta = null;
        selectionHighlight.visible = false;
      }
      setCameraMode(next);
      setWalkHint(null);
      syncCamUi();
      const label = CAMERA_MODE_LIST.find((c) => c.mode === next)?.label ?? next;
      notifyRef.current(`Camera: ${label}`, 'info', 'camera', 'camera');
    };
    setCameraModeRef.current = (m: CameraMode) => {
      if (m === 'WALK') {
        toggleWalkRef.current();
        return;
      }
      applyCameraMode(m, true);
    };

    zoomByRef.current = (factor: number) => {
      orbit.zoom = THREE.MathUtils.clamp(orbit.zoom * factor, 0.16, 3.8);
      syncCamUi();
    };

    stepCoachRef.current = (delta: number) => {
      const vbOn = rakeRef.current === 'VANDE' && vbReady;
      const totalCars = Math.max(1, vbOn ? vbCars.length : 1 + playerCoachSlots.length);
      coachIdx = (coachIdx + delta + totalCars) % totalCars;
      focusedObj = null;
      focusedMeta = null;
      selectionHighlight.visible = false;
      if (cameraModeRef.current !== 'COACH') {
        applyCameraMode('COACH', false);
      } else {
        syncCamUi();
      }
      notifyRef.current(`Inspecting ${coachLabelFor(coachIdx)}`, 'info', 'train', 'coach-step');
    };

    toggleInspectRef.current = () => {
      inspectModeRef.current = !inspectModeRef.current;
      dom.style.cursor = inspectModeRef.current ? 'crosshair' : panToolRef.current ? 'move' : 'grab';
      syncCamUi();
      notifyRef.current(
        inspectModeRef.current ? 'Inspection Mode ON — Click or double-click any train part' : 'Inspection Mode OFF',
        'info',
        'search',
        'inspect-toggle',
      );
    };

    togglePanToolRef.current = () => {
      panToolRef.current = !panToolRef.current;
      dom.style.cursor = panToolRef.current ? 'move' : inspectModeRef.current ? 'crosshair' : 'grab';
      syncCamUi();
    };
    const announce = () => {
      const msg = engine.state.statusMessage;
      const c = classifyMessage(msg);
      const key = msg.replace(/\d+(\.\d+)?/g, '#');
      lastMsgKeyRef.current = key;
      notifyRef.current(msg, c.kind, c.icon, key);
    };
    announceRef.current = announce;

    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.style.cursor = 'grab';
    let dragging = false;
    let isPanDrag = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;

    const pickAndInspect = (clientX: number, clientY: number, focusCamera: boolean): boolean => {
      const rect = dom.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const targets: THREE.Object3D[] = [];
      if (cabRig.group.visible) targets.push(cabRig.group);
      if (trainGroup.visible) targets.push(trainGroup);
      if (vbGroup.visible) targets.push(vbGroup);
      const hits = raycaster.intersectObjects(targets, true);
      for (const h of hits) {
        const resolved = resolveInspectHit(h.object);
        if (resolved) {
          focusedObj = resolved.obj;
          focusedMeta = resolved.meta;
          selectionHighlight.setFromObject(resolved.obj);
          selectionHighlight.visible = true;
          if (focusCamera) {
            const [fx, fy, fz] = resolved.meta.focusDir;
            orbit.yaw = Math.atan2(fx, fz);
            orbit.pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(fy, -0.9, 0.9)), 0.08, 1.35);
            orbit.zoom = 1;
            orbit.panX = 0; orbit.panY = 0; orbit.panZ = 0;
          }
          if (resolved.meta.coachIdx !== undefined) coachIdx = resolved.meta.coachIdx;
          syncCamUi();
          notifyRef.current(`Inspecting: ${resolved.meta.name}`, 'info', 'search', 'inspect-hit');
          return true;
        }
      }
      return false;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      isPanDrag = e.button === 2 || e.button === 1 || e.shiftKey || panToolRef.current;
      downX = e.clientX; downY = e.clientY;
      lastX = e.clientX; lastY = e.clientY;
      dom.setPointerCapture(e.pointerId);
      dom.style.cursor = isPanDrag ? 'move' : 'grabbing';
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      if (cameraModeRef.current === 'WALK') {
        walk.yaw += dx * 0.005;
        walk.pitch = Math.max(-1.1, Math.min(1.1, walk.pitch + dy * 0.004));
        return;
      }
      if (isPanDrag && cameraModeRef.current !== 'CAB') {
        const panScale = 0.028 * orbit.zoom;
        const cosY = Math.cos(orbit.yaw);
        const sinY = Math.sin(orbit.yaw);
        orbit.panX = THREE.MathUtils.clamp(orbit.panX + (-dx * cosY) * panScale, -26, 26);
        orbit.panZ = THREE.MathUtils.clamp(orbit.panZ + (dx * sinY) * panScale, -24, 210);
        orbit.panY = THREE.MathUtils.clamp(orbit.panY + dy * panScale, -1.2, 16);
        return;
      }
      const sgn = cameraModeRef.current === 'CAB' ? 1 : -1;
      orbit.yaw += sgn * dx * 0.0055;
      const minPitch = cameraModeRef.current === 'CAB' ? -1.1 : -0.35;
      orbit.pitch = Math.max(minPitch, Math.min(1.38, orbit.pitch + dy * 0.0045));
    };
    const onPointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      dragging = false;
      isPanDrag = false;
      dom.style.cursor = inspectModeRef.current ? 'crosshair' : panToolRef.current ? 'move' : 'grab';
      if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
      if (dist < 6 && e.button === 0 && inspectModeRef.current) {
        pickAndInspect(e.clientX, e.clientY, true);
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      orbit.zoom = Math.max(0.16, Math.min(3.8, orbit.zoom * Math.exp(e.deltaY * 0.001)));
      syncCamUi();
    };
    const onDblClick = (e: MouseEvent) => {
      if (cameraModeRef.current === 'WALK') {
        resetView();
        return;
      }
      if (!pickAndInspect(e.clientX, e.clientY, true)) {
        resetView();
      }
    };
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchMidX = 0;
    let pinchMidY = 0;
    const touchDist = (e: TouchEvent) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
    const touchMid = (e: TouchEvent): [number, number] => [
      (e.touches[0].clientX + e.touches[1].clientX) * 0.5,
      (e.touches[0].clientY + e.touches[1].clientY) * 0.5,
    ];
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        pinchStartDist = Math.max(1, touchDist(e));
        pinchStartZoom = orbit.zoom;
        [pinchMidX, pinchMidY] = touchMid(e);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const scale = pinchStartDist / Math.max(1, touchDist(e));
        orbit.zoom = Math.max(0.16, Math.min(3.8, pinchStartZoom * scale));
        const [mx, my] = touchMid(e);
        const dx = mx - pinchMidX;
        const dy = my - pinchMidY;
        pinchMidX = mx; pinchMidY = my;
        if (cameraModeRef.current !== 'CAB' && cameraModeRef.current !== 'WALK') {
          const ps = 0.024 * orbit.zoom;
          orbit.panX = THREE.MathUtils.clamp(orbit.panX - dx * ps * Math.cos(orbit.yaw), -26, 26);
          orbit.panY = THREE.MathUtils.clamp(orbit.panY + dy * ps, -1.2, 16);
        }
        syncCamUi();
      }
    };
    dom.addEventListener('contextmenu', onContextMenu);
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('dblclick', onDblClick);
    dom.addEventListener('touchstart', onTouchStart, { passive: true });
    dom.addEventListener('touchmove', onTouchMove, { passive: false });

    // Keyboard controls (Section 5.4 & Appendix B)
    const keysDown = new Set<string>();
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'TEXTAREA' || tag === 'SELECT' || (tag === 'INPUT' && (el as HTMLInputElement).type !== 'range') || el.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const code = e.code;
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(code)) e.preventDefault();
      audio.ensureStarted();

      if (code === 'Escape') {
        pausedRef.current = !pausedRef.current;
        setPaused(pausedRef.current);
        return;
      }
      if (pausedRef.current) return;

      if (code === 'KeyH' && !keysDown.has(code)) {
        engine.state.hornActive = true;
        audio.setHorn(true);
        notifyRef.current('Horn sounding', 'info', 'horn', 'horn');
      }
      if (code === 'KeyL' && !keysDown.has(code)) {
        engine.state.headlights = !engine.state.headlights;
        notifyRef.current(engine.state.headlights ? 'Headlights ON' : 'Headlights OFF', 'info', 'light', 'lights');
      }
      if (code === 'KeyC' && !keysDown.has(code)) {
        const cycleOrder: CameraMode[] = ['CAB', 'FRONT', 'SIDE', 'REAR', 'TOP', 'FREE', 'COACH', 'CHASE', 'TRACKSIDE', 'DRONE'];
        const curIdx = cycleOrder.indexOf(cameraModeRef.current);
        applyCameraMode(cycleOrder[(curIdx + 1 + cycleOrder.length) % cycleOrder.length], true);
      }
      if (code === 'KeyI' && !keysDown.has(code)) {
        toggleInspectRef.current();
      }
      if (!e.shiftKey && ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8'].includes(code) && !keysDown.has(code)) {
        const idx = Number(code.slice(5)) - 1;
        if (CAMERA_MODE_LIST[idx]) applyCameraMode(CAMERA_MODE_LIST[idx].mode, true);
      }
      if (code === 'KeyG' && !keysDown.has(code)) {
        toggleWalkRef.current();
      }
      if (code === 'KeyY' && !keysDown.has(code)) {
        switchTrackRef.current();
      }
      if (code === 'KeyZ' && !keysDown.has(code)) resetView();
      if (code === 'KeyT' && !keysDown.has(code)) switchRakeRef.current();
      if (code === 'KeyU' && !keysDown.has(code)) setHudHidden((v) => !v);
      if (code === 'KeyK' && !keysDown.has(code)) { engine.toggleAutoStop(); announce(); }
      if (code === 'KeyB' && !keysDown.has(code)) {
        const order: DriveMode[] = ['NORMAL', 'FAST', 'SLOW', 'CRUISE'];
        driveModeRef.current(order[(order.indexOf(engine.state.driveMode) + 1) % order.length]);
      }
      if ((code === 'Equal' || code === 'Minus') && engine.state.driveMode === 'CRUISE') {
        engine.adjustCruise(code === 'Equal' ? 10 : -10);
        notifyRef.current(`Cruise target ${engine.state.cruiseTargetKmh} km/h`, 'info', 'speed', 'cruise');
      }
      if ((code === 'Period' || code === 'Comma') && !keysDown.has(code)) cycleTimeScaleRef.current(code === 'Period' ? 1 : -1);
      if (code === 'KeyM' && !keysDown.has(code)) {
        setShowRouteMap((prev) => !prev);
      }
      if (code === 'KeyE' && !keysDown.has(code)) {
        engine.toggleDoors();
        announce();
      }
      if (code === 'Space' && !keysDown.has(code)) {
        engine.toggleEmergencyBrake();
        announce();
      }
      if (code === 'KeyR' || code === 'KeyF' || code === 'KeyV') {
        const mode: ReverserMode = code === 'KeyR' ? -1 : code === 'KeyF' ? 0 : 1;
        if (!keysDown.has(code)) {
          if (engine.setReverser(mode)) {
            notifyRef.current(`Reverser: ${mode === -1 ? 'REVERSE' : mode === 0 ? 'NEUTRAL' : 'FORWARD'}`, 'info', mode === -1 ? 'rev' : mode === 0 ? 'neutral' : 'fwd', 'reverser');
          } else announce();
        }
      }

      keysDown.add(code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysDown.delete(e.code);
      if (e.code === 'KeyH') {
        engine.state.hornActive = false;
        audio.setHorn(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    // Prevent accidental body pull-to-refresh or page scrolling during active gameplay
    document.documentElement.classList.add('irts-playing-lock');

    const onResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'HIGH' ? 2 : quality === 'MEDIUM' ? 1.5 : 1.1));
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(container);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);

    // Simulation + render loop
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;
    let checkpointTimer = 0;
    let snapshotTimer = 0;
    let lastSignStation = '';
    let lastWarnLevel = 0;
    let wasAccident = false;
    let animId = 0;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const frameDt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (!pausedRef.current) {
        if (cameraModeRef.current !== 'WALK') {
          if (keysDown.has('KeyW')) engine.setThrottle(engine.state.throttle + frameDt * 0.45);
          if (keysDown.has('KeyS')) engine.setThrottle(engine.state.throttle - frameDt * 0.55);
        }
        if (keysDown.has('ArrowLeft')) {
          if (cameraModeRef.current === 'WALK') walk.yaw += frameDt * 1.6;
          else orbit.yaw += frameDt * 1.4;
        }
        if (keysDown.has('ArrowRight')) {
          if (cameraModeRef.current === 'WALK') walk.yaw -= frameDt * 1.6;
          else orbit.yaw -= frameDt * 1.4;
        }
        if (keysDown.has('ArrowUp')) orbit.pitch = Math.max(-1.2, orbit.pitch - frameDt * 1.0);
        if (keysDown.has('ArrowDown')) orbit.pitch = Math.min(1.3, orbit.pitch + frameDt * 1.0);
        if (keysDown.has('KeyX')) {
          engine.setServiceBrake(engine.state.serviceBrake + frameDt * 0.6);
        }

        // Compute true active station (prevStop while clearing departure turnout, else nextStop) BEFORE signal check
        const preD = engine.state.distanceMeters;
        const preNext = timetable.stops[engine.state.nextStopIndex];
        const prePrev = timetable.stops[Math.max(0, engine.state.nextStopIndex - 1)];
        const preActiveSt =
          prePrev && Math.abs(prePrev.distanceFromOriginKm * 1000 - preD) < 580
            ? prePrev
            : preNext;
        const preLocalNoseZ = preActiveSt ? preActiveSt.distanceFromOriginKm * 1000 - preD : 9999;
        if (preActiveSt) {
          curTargetPf = effectivePlatform(preActiveSt.stationCode, stations?.[preActiveSt.stationCode]?.platformCount ?? 2) as PlatformSelection;
        }
        engine.setPlayerTrackContext(curTrackId, curTargetPf);
        const routeScaleEst = Math.max(1, engine.state.routeScale);
        engine.setExternalTraffic(
          oncoming
            .filter((o) => o.active)
            .map((o, idx) => {
              const headM = Math.max(0, engine.state.distanceMeters + -o.z * routeScaleEst);
              const lenM = o.length * routeScaleEst;
              return {
                id: `ONC_${idx}`,
                name: `Down Express DN-${idx + 1}`,
                trackId: 'DN' as const,
                direction: -1 as const,
                headMeters: headM,
                tailMeters: headM + lenM,
                speedMps: o.speed,
                lengthMeters: lenM,
                timestampSec: engine.state.simTimeSec,
              };
            }),
        );
        let minSharedDist: number | null = null;
        let maxSharedClosing = 0;
        let sharedZone: 'FRONT' | 'REAR' = 'FRONT';
        const halfLen = 11.4;
        const consistCars: Array<{ x: number; z: number; isRear: boolean }> = [
          { x: curTrainX, z: 0, isRear: false },
          ...playerCoachSlots.map((slot, idx) => ({
            x: slot.wrapper.position.x,
            z: slot.wrapper.position.z,
            isRear: idx >= Math.floor(playerCoachSlots.length / 2),
          })),
        ];
        // Also check upcoming/active DN crossover route conflict when assigned PF 3/4/5 inside yard (-330 < localNoseZ < 550)
        const routeUsesDnCrossover = curTargetPf >= 3 && preLocalNoseZ > -330 && preLocalNoseZ < 580;
        const anyCarOnDn = curTrackId === 'DN' || consistCars.some((c) => Math.abs(c.x - 6.5) < 2.65);
        for (const o of oncoming) {
          if (!o.active) continue;
          const oMinZ = o.z - o.length;
          const oMaxZ = o.z;
          // 1. Direct physical overlap / distance to any car already on DN (x ≈ 6.5)
          for (const car of consistCars) {
            if (Math.abs(car.x - 6.5) >= 2.65) continue;
            const cMinZ = car.z - halfLen;
            const cMaxZ = car.z + halfLen;
            const distZ =
              oMaxZ < cMinZ ? cMinZ - oMaxZ : oMinZ > cMaxZ ? oMinZ - cMaxZ : 0;
            if (distZ < 1200 && (minSharedDist === null || distZ < minSharedDist)) {
              minSharedDist = distZ;
              maxSharedClosing = o.speed + Math.abs(engine.state.velocityMps);
              sharedZone = car.isRear ? 'REAR' : 'FRONT';
            }
          }
          // 2. Route-locking pre-warning: if exiting/entering PF 3/4/5 crosses DN, review moving or yard-occupying oncoming DN trains out to 1.6 km!
          if (routeUsesDnCrossover && oMaxZ > -1600 && oMinZ < 260 && (oMaxZ > -420 || o.speed > 2.0)) {
            const preGap = Math.max(22, oMaxZ < 0 ? -oMaxZ : 22);
            if (minSharedDist === null || preGap < minSharedDist) {
              minSharedDist = preGap;
              maxSharedClosing = o.speed + Math.abs(engine.state.velocityMps);
              sharedZone = 'FRONT';
            }
          }
        }
        engine.state.sharedTrackObstacleDistM = minSharedDist;
        engine.state.sharedTrackClosingMps = maxSharedClosing;
        engine.state.sharedTrackImpactZone = sharedZone;

        accumulator += frameDt * engine.state.timeScale;
        let subSteps = 0;
        while (accumulator >= FIXED_DT && subSteps < 120) {
          engine.step(FIXED_DT);
          accumulator -= FIXED_DT;
          subSteps++;
        }

        if (engine.state.warning.level > lastWarnLevel && engine.state.warning.level > 0) {
          audio.playWarningBeep(engine.state.warning.level as 1 | 2 | 3 | 4);
        }
        lastWarnLevel = engine.state.warning.level;
        if (engine.state.accident && !wasAccident) {
          const sev01 = engine.state.collisionSeverity === 'SEVERE' ? 1 : engine.state.collisionSeverity === 'MODERATE' ? 0.65 : 0.35;
          audio.playCollisionImpact(sev01);
          // Halt any colliding oncoming train cleanly at impact point so it never ghosts through coaches
          for (const o of oncoming) {
            if (o.active && o.z >= -40 && o.z - o.length <= 260) o.speed = 0;
          }
          setHud({ ...engine.state });
        }
        wasAccident = engine.state.accident;
        void anyCarOnDn;
      }

      const d = engine.state.distanceMeters;
      const vd = engine.state.visualDistanceMeters;

      // Position upcoming station relative to player train (1:1 inside 1.2km approach)
      const nextStop = timetable.stops[engine.state.nextStopIndex];
      const prevStop = timetable.stops[Math.max(0, engine.state.nextStopIndex - 1)];
      const activeStation =
        prevStop && Math.abs(prevStop.distanceFromOriginKm * 1000 - d) < 580
          ? prevStop
          : nextStop;

      let stationRelZ: number | null = null;
      let activePf = 2;
      if (activeStation) {
        const relZ = d - activeStation.distanceFromOriginKm * 1000;
        stationGroup.visible = Math.abs(relZ) < 1100;
        stationGroup.position.z = relZ;
        if (stationGroup.visible) stationRelZ = relZ;
        const stInfo = stationInfo(activeStation.stationCode);
        activePf = stInfo.platform;
        if (lastSignStation !== activeStation.stationCode) {
          lastSignStation = activeStation.stationCode;
          station.setStation(activeStation.stationCode, stInfo);
        }
      }

      // Keep train dead centered on rails through curved turnouts with curve banking, coupler slack, suspension & wheel spin
      const localNoseZ = stationRelZ !== null ? -stationRelZ : 9999;
      const locoOff = stationRelZ !== null ? trackSplineAt(localNoseZ, activePf) : { x: 0, yaw: 0, bankRad: 0, onLoop: false, trackId: 'UP' as const };
      const vibAmp = Math.min(0.012, engine.state.velocityMps * 0.00035);
      const locoHeave = Math.sin(vd * 0.9) * vibAmp;
      curTrainX = locoOff.x;
      curTrainYaw = locoOff.yaw;
      curTrackId = locoOff.trackId;
      playerLoco.position.set(locoOff.x, locoHeave, 0);
      playerLoco.rotation.set(0, curTrainYaw, locoOff.bankRad * 0.65);
      cabRig.group.position.set(locoOff.x, locoHeave, 0);
      cabRig.group.rotation.set(0, curTrainYaw, locoOff.bankRad * 0.65);
      wap7Headlight.position.set(locoOff.x, 3.6, -10.3);
      hlTarget.position.set(locoOff.x - Math.sin(curTrainYaw) * 90, 0.8, -Math.cos(curTrainYaw) * 90);
      playerCoachSlots.forEach((slot, idx) => {
        const slackZ = engine.state.coachCouplerOffsets[idx] ?? 0;
        const joltYaw = engine.state.collisionCoachJoltYaw[idx] ?? 0;
        const cz = localNoseZ + slot.z + slackZ;
        const cOff = stationRelZ !== null ? trackSplineAt(cz, activePf) : { x: 0, yaw: 0, bankRad: 0, onLoop: false, trackId: 'UP' as const };
        const heave = Math.sin(vd * 0.9 + idx * 0.85) * vibAmp;
        slot.wrapper.position.set(cOff.x + joltYaw * 1.4, heave, slot.z + slackZ);
        slot.wrapper.rotation.set(0, cOff.yaw + joltYaw, cOff.bankRad * 0.65 + joltYaw * 0.45);
      });
      for (const wm of playerWheelMeshes) {
        wm.rotation.x = -engine.state.wheelAngleRad;
      }
      for (const vc of vbCars) {
        const cOff = stationRelZ !== null ? trackSplineAt(localNoseZ + vc.z, activePf) : { x: 0, yaw: 0, bankRad: 0, onLoop: false, trackId: 'UP' as const };
        vc.obj.position.x = cOff.x;
        vc.obj.rotation.y = (vc.rev ? Math.PI : 0) + cOff.yaw;
      }
      vbHeadlight.position.set(locoOff.x, 2.2, -11);
      vbTarget.position.set(locoOff.x - Math.sin(curTrainYaw) * 80, 1.5, -Math.cos(curTrainYaw) * 80);

      // Update living corridor world (level crossings, work zones, bridges/tunnels, non-stop halts)
      const nearMajorStation = stationRelZ !== null && Math.abs(stationRelZ) < 620;
      const playerTrainLengthM = rakeRef.current === 'VANDE' ? 195 : 22.8 + playerCoachSlots.length * 23.4;
      const wdtWorld = pausedRef.current ? 0 : frameDt * engine.state.timeScale;
      const corridorState = corridor.update(vd, wdtWorld, playerTrainLengthM, nearMajorStation);
      if (corridorState.crossingBellPulse) audio.playCrossingBell(1);

      engine.state.temporarySpeedLimitKmh = corridorState.activeWorkZone?.speedLimitKmh ?? null;
      engine.state.passingStation = corridorState.passingStation
        ? {
            code: corridorState.passingStation.code,
            name: corridorState.passingStation.name,
            platforms: corridorState.passingStation.platforms,
            assignedTrack: corridorState.passingStation.assignedTrack,
            distanceMeters: corridorState.passingStation.distanceMeters,
          }
        : null;
      engine.state.activeCrossing = corridorState.activeCrossing
        ? {
            name: corridorState.activeCrossing.name,
            distanceMeters: corridorState.activeCrossing.distanceMeters,
            gateClosed: corridorState.activeCrossing.gateClosed,
          }
        : null;
      engine.state.activeWorkZone = corridorState.activeWorkZone
        ? {
            title: corridorState.activeWorkZone.title,
            distanceMeters: corridorState.activeWorkZone.distanceMeters,
            speedLimitKmh: corridorState.activeWorkZone.speedLimitKmh,
          }
        : null;
      engine.state.activeBridge = corridorState.activeBridge
        ? {
            name: corridorState.activeBridge.name,
            kind: corridorState.activeBridge.kind,
            distanceMeters: corridorState.activeBridge.distanceMeters,
          }
        : null;

      weatherSys.apply(
        {
          sky: sky.sky,
          cloudMat: sky.cloudMat,
          sunDirection: sky.sunDirection,
          scene,
          sunLight: sun,
          hemiLight: hemi,
          renderer,
          wetMaterials: [railMat, ground.material as THREE.MeshStandardMaterial],
          rainPoints,
        },
        engine.state.simTimeSec,
        frameDt,
        corridorState.tunnelFactor,
      );
      scenery.update(vd, frameDt, stationRelZ, weatherSys.darknessFactor, engine.state.distanceMeters);
      if (stationGroup.visible) {
        const ps = engine.state.passengers;
        station.update(frameDt, engine.state.doorsOpen, weatherSys.darknessFactor, {
          waitingRatio: Math.min(1, ps.waitingAtCurrentStation / Math.max(36, ps.totalCapacity * 0.14)),
          phase: ps.exchangePhase,
          hasAlighting: ps.plannedAlighting > ps.alightedHere,
          hasBoarding: ps.waitingAtCurrentStation > 0,
        });
      }
      // Update window-visible instanced seated coach silhouettes strictly when passenger counts change
      const paxStamp = engine.state.passengers.totalBoarded + engine.state.passengers.totalAlighted;
      if (paxStamp !== lastPaxVisualStamp) {
        lastPaxVisualStamp = paxStamp;
        for (const slot of playerCoachSlots) {
          if (!slot.paxMesh) continue;
          const cState = engine.state.passengers.coaches[slot.vehicleIdx];
          const pct = cState?.occupancyPct ?? 0;
          slot.paxMesh.count = Math.min(SEATS_PER_COACH_VIS, Math.round((pct / 100) * SEATS_PER_COACH_VIS));
        }
      }
      // Determine nearest river/canal center (relative Z) so highway vehicles smoothly traverse river vehicle bridges!
      const riverChunk = Math.floor(vd / 1000);
      const chunkBiome = biomeForChunkIndex(riverChunk, engine.state.distanceMeters / 1000).biome;
      const nearRiverRelZ =
        corridorState.activeBridge?.kind === 'RIVER_TRUSS' || corridorState.activeBridge?.kind === 'CANAL'
          ? -corridorState.activeBridge.distanceMeters
          : chunkBiome === 'RIVER_BRIDGE'
            ? -(riverChunk * 1000 + (((riverChunk % 12) + 12) % 12 === 10 ? 250 : 150) - vd)
            : chunkBiome === 'CANAL'
              ? -(riverChunk * 1000 + 340 - vd)
              : null;
      const trafficZone =
        engine.state.environmentZone === 'CITY'
          ? 'CITY'
          : engine.state.environmentZone === 'INDUSTRIAL'
            ? 'INDUSTRIAL'
            : engine.state.environmentZone === 'VILLAGE' || engine.state.environmentZone === 'CANAL'
              ? 'VILLAGE'
              : 'HIGHWAY';
      roadTraffic.update(
        wdtWorld,
        engine.state.velocityMps,
        weatherSys.darknessFactor,
        stationRelZ,
        corridorState.activeCrossing?.gateClosed ? -corridorState.activeCrossing.distanceMeters : null,
        nearRiverRelZ,
        trafficZone,
      );
      sky.update(frameDt, camera.position);
      engine.state.weatherLabel = `${weatherSys.weather.replace(/_/g, ' ')} · ${weatherSys.visibilityLabel}`;
      ground.material.map!.offset.y = (vd / 7.647) % 1;
      ballastTex.offset.y = -(vd / 3.84) % 1;
      audio.setTunnelEcho(corridorState.tunnelFactor);
      audio.updateTelemetry(engine.state.speedKmh, engine.state.throttle, vd, engine.state.serviceBrake);

      // Wrap sleepers & masts seamlessly at true visual speed
      const wrapOffset = vd % CHUNK_LEN;
      for (const m of masts) {
        let z = m.userData.baseZ + wrapOffset;
        if (z > 120) z -= CHUNK_LEN;
        m.position.z = z;
      }
      const slWrap = vd % 240;
      for (const sl of sleepers) {
        let z = sl.userData.baseZ + slWrap;
        if (z > 40) z -= 240;
        sl.position.z = z;
      }

      // Fixed signal masts: world z = (visual position of the signal) - (visual position of the train)
      {
        const travelDir: 1 | -1 = engine.state.reverser === -1 ? -1 : 1;
        const vTrain = engine.routeToVisual(engine.state.distanceMeters);
        const flashPulse = Math.floor(now / 360) % 2 === 0;
        const near: Array<{ sig: (typeof engine.trackSignals)[number]; dz: number }> = [];
        for (const sig of engine.trackSignals) {
          if (sig.direction !== travelDir) continue;
          const dz = (engine.routeToVisual(sig.distanceMeters) - vTrain) * travelDir;
          if (dz > -120 && dz < 1500) near.push({ sig, dz });
        }
        near.sort((a, b) => a.dz - b.dz);
        signalMasts.forEach((m, i) => {
          const e = near[i];
          if (!e) { m.g.visible = false; return; }
          const lamps = e.sig.lamps;
          const dn = e.sig.trackId === 'DN';
          m.g.visible = true;
          m.g.position.set(dn ? 4.3 : 2.2, 0, -e.dz);
          m.g.rotation.y = dn || travelDir === -1 ? Math.PI : 0;
          (m.yTop.material as THREE.MeshBasicMaterial).color.setHex(lamps.yellowTop ? 0xfacc15 : 0x0f172a);
          (m.green.material as THREE.MeshBasicMaterial).color.setHex(lamps.green ? 0x22c55e : 0x0f172a);
          (m.yellow.material as THREE.MeshBasicMaterial).color.setHex(lamps.yellow && (!lamps.flashing || flashPulse) ? 0xfacc15 : 0x0f172a);
          (m.red.material as THREE.MeshBasicMaterial).color.setHex(lamps.red ? 0xef4444 : 0x0f172a);
          m.feather.visible = lamps.routeFeather;
        });
      }

      // Headlights & inside-cab interior toggle
      if (cameraModeRef.current === 'WALK' && engine.state.velocityMps > 0.4) {
        cameraModeRef.current = 'CAB';
        setCameraMode('CAB');
        setWalkHint(null);
      }
      const inCab = cameraModeRef.current === 'CAB';
      const walkInCab = cameraModeRef.current === 'WALK' && walk.z < -6.8 && Math.abs(walk.x - curTrainX) < 1.85;
      const vbOn = rakeRef.current === 'VANDE' && vbReady;
      trainGroup.visible = !vbOn;
      vbGroup.visible = vbOn;
      cabRig.group.visible = inCab || walkInCab;
      playerLoco.visible = !(inCab || walkInCab);
      if (vbHeadCar) vbHeadCar.visible = !(inCab || walkInCab);
      const hlBoost = corridorState.tunnelFactor > 0.15 ? 240 : weatherSys.isNight ? 150 : 70;
      const wiperActive =
        engine.state.wipersOn ||
        weatherSys.weather === 'LIGHT_RAIN' ||
        weatherSys.weather === 'HEAVY_RAIN' ||
        weatherSys.weather === 'THUNDERSTORM';
      const totalRouteM = Math.max(1000, timetable.totalDistanceKm * 1000);
      const rainLevel =
        weatherSys.weather === 'THUNDERSTORM' ? 1.0 :
        weatherSys.weather === 'HEAVY_RAIN' ? 0.92 :
        weatherSys.weather === 'LIGHT_RAIN' ? 0.58 :
        weatherSys.weather === 'FOG' || weatherSys.weather === 'DENSE_FOG' ? 0.14 : 0;
      cabRig.update({
        dt: pausedRef.current ? 0 : frameDt,
        speedKmh: engine.state.speedKmh,
        throttle: engine.state.throttle,
        brake: engine.state.serviceBrake,
        reverser: engine.state.reverser,
        aspect: engine.state.nextSignalAspect,
        wipersOn: wiperActive,
        cabLightOn: engine.state.cabLight || weatherSys.isNight || corridorState.tunnelFactor > 0.15,
        simTimeSec: engine.state.simTimeSec,
        clockHhMmSs: engine.state.clockHhMmSs,
        emergencyBrake: engine.state.emergencyBrake,
        hornActive: engine.state.hornActive,
        headlightsOn: engine.state.headlights,
        bpPressureBar: engine.state.bpPressureBar,
        mrPressureBar: engine.state.mrPressureBar,
        warningLevel: engine.state.warning.level,
        nextStopCode: nextStop?.stationCode ?? timetable.stops[timetable.stops.length - 1]?.stationCode ?? 'END',
        nextStopEta: nextStop?.arrival ?? nextStop?.departure ?? '--:--',
        nextStopDep: nextStop?.departure ?? nextStop?.arrival ?? '--:--',
        progressPct: Math.min(100, Math.max(0, (d / totalRouteM) * 100)),
        rainLevel,
      });
      // Auto-illuminate locomotive beams inside tunnels so tunnel tracks & walls light up realistically
      vbHeadlight.intensity = engine.state.headlights || corridorState.tunnelFactor > 0.15 ? hlBoost : 0;
      wap7Headlight.intensity = engine.state.headlights || corridorState.tunnelFactor > 0.15 ? hlBoost : 0;
      const doorsShown = !engine.state.doorsOpen;
      for (const dm of doorMeshes) dm.visible = doorsShown;

      // oncoming traffic on the down line (x = 6.5): review DN yard occupancy, headway vs other DN trains, brake cleanly & never overlap!
      {
        const wdt = pausedRef.current ? 0 : frameDt * engine.state.timeScale;
        const tailOnDn = playerCoachSlots.some((slot) => Math.abs(slot.wrapper.position.x - 6.5) < 2.65);
        const playerOnDnYard = curTrackId === 'DN' || tailOnDn || (stationGroup.visible && curTargetPf >= 3 && Math.abs(stationGroup.position.z) < 580);
        const dnScale = Math.max(1, engine.state.routeScale);
        if (stationGroup.visible && engine.state.velocityMps < 0.5 && !oncoming[0].active && !playerOnDnYard) {
          oncoming[0].delay = Math.min(oncoming[0].delay, 5);
        }
        // Gather all visible DN AI trains on x = 6.5 so oncoming never overtakes or clips through them
        const dnAiObstacles = engine.state.aiTrains
          .filter((ai) => ai.direction === -1)
          .map((ai) => {
            const headZ = (d - ai.distanceMeters) / dnScale;
            return { tailZ: headZ - 72, headZ, speed: ai.speedMps / dnScale };
          })
          .filter((x) => Math.abs(x.headZ) < 1800);

        const spawnOccupied = () =>
          oncoming.some((other) => other.active && other.z > -1650 && other.z - other.length < -750) ||
          dnAiObstacles.some((a) => a.headZ > -1650 && a.tailZ < -750);

        for (const o of oncoming) {
          if (!o.active) {
            o.delay -= wdt;
            if (o.delay <= 0 && !playerOnDnYard && !spawnOccupied()) {
              o.active = true;
              o.z = -1300;
              o.speed = 24 + Math.random() * 14;
            }
          } else {
            // Find closest DN train ahead (+Z direction) to maintain strict safe headway (>= 45m)
            let closestTailAhead: number | null = null;
            let leadSpeed = 26;
            for (const other of oncoming) {
              if (other === o || !other.active) continue;
              const otherTail = other.z - other.length;
              if (other.z > o.z - 5 && (closestTailAhead === null || otherTail - o.z < closestTailAhead - o.z)) {
                closestTailAhead = otherTail;
                leadSpeed = other.speed;
              }
            }
            for (const aiObs of dnAiObstacles) {
              if (aiObs.headZ > o.z - 5 && (closestTailAhead === null || aiObs.tailZ - o.z < closestTailAhead - o.z)) {
                closestTailAhead = aiObs.tailZ;
                leadSpeed = aiObs.speed;
              }
            }

            const gapAhead = closestTailAhead !== null ? closestTailAhead - o.z : 9999;

            if (engine.state.accident && o.speed === 0) {
              // stay halted at impact point during accident
            } else if (playerOnDnYard && o.z <= -450) {
              // Smoothly brake oncoming train to a standstill outside DN Home (-450m)
              o.speed = Math.max(0, o.speed - 3.2 * wdt);
              if (o.speed > 0.05) {
                o.z = Math.min(-450, o.z + (o.speed + engine.state.velocityMps * (engine.state.reverser === -1 ? -1 : 1)) * wdt);
              }
            } else if (gapAhead < 420) {
              // Maintain safe block separation behind lead DN train — brake to stop smoothly >= 45m behind its tail
              const desiredSpeed = gapAhead <= 65 ? 0 : Math.min(leadSpeed + 2, (gapAhead - 45) * 0.08);
              if (o.speed > desiredSpeed) o.speed = Math.max(desiredSpeed, o.speed - 4.5 * wdt);
              else if (o.speed < desiredSpeed) o.speed = Math.min(desiredSpeed, o.speed + 1.5 * wdt);
              const nextZ = o.z + (o.speed + engine.state.velocityMps * (engine.state.reverser === -1 ? -1 : 1)) * wdt;
              o.z = closestTailAhead !== null ? Math.min(closestTailAhead - 45, nextZ) : nextZ;
            } else {
              if (o.speed < 26) o.speed = Math.min(26, o.speed + 2.0 * wdt);
              o.z += (o.speed + engine.state.velocityMps * (engine.state.reverser === -1 ? -1 : 1)) * wdt;
            }
            if (o.z - o.length > 320 && !engine.state.accident) { o.active = false; o.delay = 8 + Math.random() * 25; }
          }
          o.group.visible = o.active;
          o.group.position.set(6.5, 0, o.z);
        }
      }

      // AI trains relative positions
      engine.state.aiTrains.forEach((ai, idx) => {
        const mesh = aiMeshes[idx];
        const relZ = (d - ai.distanceMeters) / Math.max(1, engine.state.routeScale);
        mesh.visible = Math.abs(relZ) < 1500;
        mesh.position.set(ai.direction === -1 ? 6.5 : 0, 0, relZ);
        mesh.rotation.y = ai.direction === -1 ? Math.PI : 0;
      });

      // Rain animation (dynamic per WeatherSystem)
      if (rainPoints.visible) {
        const heavy = weatherSys.weather === 'HEAVY_RAIN';
        const attr = rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < attr.count; i++) {
          let y = attr.getY(i) - frameDt * (heavy ? 40 : 28);
          if (y < 0) y = 45;
          attr.setY(i, y);
        }
        attr.needsUpdate = true;
      }

      // Camera: 8 professional modes + WALK + live raycast component focus & boundary clamping
      const mode = cameraModeRef.current;
      const wantPos = new THREE.Vector3();
      const wantTgt = new THREE.Vector3();
      let wantFov = 62;
      if (mode === 'WALK') {
        const fwdInput = (keysDown.has('KeyW') ? 1 : 0) - (keysDown.has('KeyS') ? 1 : 0) + walkPadRef.current.fwd;
        const strInput = (keysDown.has('KeyD') ? 1 : 0) - (keysDown.has('KeyA') ? 1 : 0) + walkPadRef.current.str;
        const spd = 6.0 * frameDt;
        const sinY = Math.sin(walk.yaw);
        const cosY = Math.cos(walk.yaw);
        walk.x = Math.max(-165, Math.min(160, walk.x + (-sinY * fwdInput + cosY * strInput) * spd));
        walk.z = Math.max(-160, Math.min(310, walk.z + (-cosY * fwdInput - sinY * strInput) * spd));

        const sZ = stationGroup.visible ? stationGroup.position.z : 9999;
        const localZ = walk.z - sZ;
        let targetY = 1.75;
        if (Math.abs(walk.x - curTrainX) < 1.35 && walk.z > -10 && walk.z < 180) {
          targetY = 3.05;
        } else if (stationGroup.visible && Math.abs(localZ - 118) < 2.2 && walk.x > -17.4 && walk.x < 14.5) {
          targetY = 8.95;
        } else if (stationGroup.visible && ((Math.abs(walk.x + 5.25) < 1.8) || (Math.abs(walk.x - 11.85) < 1.8)) && Math.abs(localZ - 118) <= 15 && Math.abs(localZ - 118) >= 2.2) {
          const climb = 1 - (Math.abs(localZ - 118) - 2.2) / 12.8;
          targetY = 2.75 + Math.max(0, Math.min(1, climb)) * 6.2;
        } else if (stationGroup.visible && ((walk.x >= -9.0 && walk.x <= -1.55) || (walk.x >= 9.1 && walk.x <= 14.6)) && localZ >= -70 && localZ <= 290) {
          targetY = 2.75;
        }
        walk.y += (targetY - walk.y) * Math.min(1, frameDt * 12);

        wantPos.set(walk.x, walk.y, walk.z);
        wantTgt.set(
          walk.x - Math.sin(walk.yaw) * Math.cos(walk.pitch) * 10,
          walk.y - Math.sin(walk.pitch) * 10,
          walk.z - Math.cos(walk.yaw) * Math.cos(walk.pitch) * 10,
        );
        wantFov = 68;
      } else if (focusedObj && focusedMeta && mode !== 'CAB') {
        // Focus directly on clicked/double-clicked train component in real world space even while moving!
        _focusBox.setFromObject(focusedObj);
        if (!_focusBox.isEmpty()) {
          _focusBox.getCenter(_focusCenter);
        } else {
          _focusCenter.set(curTrainX, 2.2, 0);
        }
        selectionHighlight.update();
        selectionHighlight.visible = true;
        const len = Math.max(1.4, focusedMeta.focusRadius * orbit.zoom);
        const pitch = THREE.MathUtils.clamp(orbit.pitch, -0.25, 1.42);
        wantTgt.set(_focusCenter.x + orbit.panX, Math.max(0.3, _focusCenter.y + orbit.panY), _focusCenter.z + orbit.panZ);
        wantPos.set(
          wantTgt.x + len * Math.cos(pitch) * Math.sin(orbit.yaw),
          wantTgt.y + len * Math.sin(pitch),
          wantTgt.z + len * Math.cos(pitch) * Math.cos(orbit.yaw),
        );
      } else if (mode === 'CAB') {
        if (focusedObj && selectionHighlight.visible) {
          selectionHighlight.update();
        }
        const P = new THREE.Vector3(curTrainX + 0.56, 3.24, -8.56);
        const T = new THREE.Vector3(curTrainX + 0.16, 2.55, -75);
        const dir = T.sub(P);
        dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), curTrainYaw + orbit.yaw);
        const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
        dir.applyAxisAngle(right, -orbit.pitch);
        wantPos.copy(P);
        wantTgt.copy(P).add(dir);
        wantFov = THREE.MathUtils.clamp(62 * orbit.zoom, 24, 88);
      } else {
        const tailZ = vbOn
          ? (vbCars[vbCars.length - 1]?.z ?? 150)
          : (playerCoachSlots[playerCoachSlots.length - 1]?.wrapper.position.z ?? 24);
        const tailX = vbOn
          ? (vbCars[vbCars.length - 1]?.obj.position.x ?? curTrainX)
          : (playerCoachSlots[playerCoachSlots.length - 1]?.wrapper.position.x ?? curTrainX);
        const cSlot = coachIdx > 0 ? playerCoachSlots[Math.min(coachIdx - 1, playerCoachSlots.length - 1)] : null;
        const coachX = vbOn ? (vbCars[Math.min(coachIdx, vbCars.length - 1)]?.obj.position.x ?? curTrainX) : (cSlot ? cSlot.wrapper.position.x : curTrainX);
        const coachZ = vbOn ? (vbCars[Math.min(coachIdx, vbCars.length - 1)]?.z ?? 0) : (cSlot ? cSlot.wrapper.position.z : 0);

        const presetMap: Record<Exclude<CameraMode, 'CAB' | 'WALK'>, { p: [number, number, number]; t: [number, number, number]; fov?: number }> = {
          FRONT: { p: [curTrainX + 3.2, 2.9, -24.5], t: [curTrainX, 2.2, -9.0], fov: 56 },
          SIDE: { p: [curTrainX + 19, 3.2, 16], t: [curTrainX, 2.2, 14], fov: 58 },
          REAR: { p: [tailX - 4.2, 4.6, tailZ + 22], t: [tailX, 2.2, tailZ - 14], fov: 60 },
          TOP: { p: [curTrainX + 0.8, 30, 18], t: [curTrainX, 2.6, 17], fov: 62 },
          FREE: { p: [curTrainX + 14, 7.5, 42], t: [curTrainX, 2.3, 18], fov: 62 },
          COACH: { p: [coachX + 13.5, 3.6, coachZ + 6.5], t: [coachX, 2.3, coachZ], fov: 56 },
          CHASE: corridorState.tunnelFactor > 0.2
            ? { p: [curTrainX + 2.2, 5.2, 24], t: [curTrainX, 2.3, -24], fov: 62 }
            : { p: [curTrainX + 8.5, 6.5, 46], t: [curTrainX, 2.3, -24], fov: 62 },
          TRACKSIDE: { p: [curTrainX - 11, 2.1, -24], t: [curTrainX, 2.4, 0], fov: 58 },
          DRONE: corridorState.tunnelFactor > 0.2
            ? { p: [curTrainX + 2.8, 5.8, 18], t: [curTrainX, 2.4, -30], fov: 64 }
            : { p: [curTrainX + 26, 28, 34], t: [curTrainX, 2, -25], fov: 64 },
        };
        const chosen = presetMap[mode];
        wantFov = chosen.fov ?? 62;
        const P = new THREE.Vector3(...chosen.p);
        const T = new THREE.Vector3(...chosen.t);
        T.x += orbit.panX; T.y = Math.max(0.3, T.y + orbit.panY); T.z += orbit.panZ;
        P.x += orbit.panX; P.y += orbit.panY; P.z += orbit.panZ;
        const off = P.clone().sub(T);
        const len = Math.max(1.5, off.length() * orbit.zoom);
        const yaw0 = Math.atan2(off.x, off.z);
        const pitch0 = Math.asin(THREE.MathUtils.clamp(off.y / Math.max(0.001, off.length()), -0.95, 0.98));
        const yaw = yaw0 + orbit.yaw;
        const minPitch = mode === 'FREE' || mode === 'COACH' || mode === 'FRONT' || mode === 'SIDE' ? -0.15 : 0.08;
        const pitch = THREE.MathUtils.clamp(pitch0 + orbit.pitch, minPitch, 1.48);
        wantPos.set(
          T.x + len * Math.cos(pitch) * Math.sin(yaw),
          T.y + len * Math.sin(pitch),
          T.z + len * Math.cos(pitch) * Math.cos(yaw),
        );
        wantTgt.copy(T);
      }
      if (!camInit) {
        camPos.copy(wantPos); camTgt.copy(wantTgt); camInit = true;
      } else {
        const k = 1 - Math.exp(-9 * frameDt);
        camPos.lerp(wantPos, k);
        camTgt.lerp(wantTgt, k);
      }
      camera.fov += (wantFov - camera.fov) * (1 - Math.exp(-9 * frameDt));
      camera.updateProjectionMatrix();
      clampCameraBounds(camPos, mode, corridorState.tunnelFactor, curTrainX, Boolean(focusedObj));
      if (engine.state.collisionShake > 0.002) {
        const sAmp = engine.state.collisionShake * 0.22;
        camPos.x += (Math.random() - 0.5) * sAmp;
        camPos.y += (Math.random() - 0.5) * sAmp * 0.7;
        camTgt.x += (Math.random() - 0.5) * sAmp * 0.4;
      }
      camera.position.copy(camPos);
      camera.lookAt(camTgt);

      renderer.render(scene, camera);

      // Update React HUD at ~12 Hz for smooth performance
      hudTimer += frameDt;
      if (hudTimer >= 0.08) {
        hudTimer = 0;
        setHud({ ...engine.state });

        // Populate live yard/corridor train traffic for the HUD diagram
        const inStation = stationGroup.visible && stationRelZ !== null && Math.abs(stationRelZ) < 900;
        const refZ = inStation ? (stationRelZ as number) : 0;
        const span = 850;
        const markers: YardTrainMarker[] = [
          {
            id: 'PLAYER',
            track: curTrackId,
            relPos: Math.max(-0.92, Math.min(0.92, inStation ? refZ / span : -0.45)),
            direction: 1,
            moving: engine.state.velocityMps > 0.2,
            color: '#2563eb',
          },
        ];

        // Oncoming passenger expresses on DN MAIN
        oncoming.forEach((o, idx) => {
          if (!o.active) return;
          const rel = (refZ - o.z) / span + (inStation ? 0 : -0.45);
          if (Math.abs(rel) <= 0.98) {
            markers.push({
              id: `ONC_${idx}`,
              track: 'DN',
              relPos: rel,
              direction: -1,
              moving: true,
              color: '#ef4444',
            });
          }
        });

        // AI trains on UP / DN lines
        engine.state.aiTrains.forEach((ai) => {
          const zRelPlayer = d - ai.distanceMeters;
          const rel = (refZ - zRelPlayer) / span + (inStation ? 0 : -0.45);
          if (Math.abs(rel) <= 0.98) {
            markers.push({
              id: ai.id,
              track: ai.direction === -1 ? 'DN' : 'UP',
              relPos: rel,
              direction: ai.direction,
              moving: true,
              color: ai.direction === -1 ? '#f97316' : '#f59e0b',
            });
          }
        });

        if (inStation && activeStation) {
          const stPf = stationInfo(activeStation.stationCode).platform;
          if (stPf !== 1) {
            markers.push({ id: 'PARK_W', track: 'LOOP_W', relPos: 0.02, direction: 1, moving: false, color: '#eab308' });
          }
          markers.push(
            { id: 'PARK_E1', track: 'LOOP_E1', relPos: -0.05, direction: -1, moving: false, color: '#94a3b8' },
            { id: 'PARK_E2', track: 'LOOP_E2', relPos: 0.08, direction: 1, moving: false, color: '#a16207' },
          );
        }
        setYardTrains(markers);

        if (cameraModeRef.current === 'WALK') {
          const sZ = stationGroup.visible ? stationGroup.position.z : 9999;
          const lz = walk.z - sZ;
          if (Math.abs(walk.x - curTrainX) < 3.6 && Math.abs(walk.z) < 10) {
            setWalkHint('Engine Cab Door — Click or press G to Board');
          } else if (stationGroup.visible && Math.abs(walk.x + 7.75) < 3.5 && Math.abs(lz - 42) < 5) {
            setWalkHint('Chai Stall — Click to Grab Masala Chai (+10 pts)');
          } else if (stationGroup.visible && Math.abs(walk.x + 7.75) < 3.5 && Math.abs(lz - 128) < 5) {
            setWalkHint('Book Stall — Click to Browse Books (+10 pts)');
          } else if (stationGroup.visible && Math.abs(walk.x + 7.75) < 3.5 && Math.abs(lz - 175) < 5) {
            setWalkHint('Snacks Stall — Click to Grab Snacks (+10 pts)');
          } else if (stationGroup.visible && Math.abs(walk.x + 29.8) < 3.5 && (Math.abs(lz - 52) < 5 || Math.abs(lz - 96) < 5)) {
            setWalkHint('Outside Street Chai Cart — Click to Grab Masala Chai (+10 pts)');
          } else if (stationGroup.visible && walk.x < -28) {
            setWalkHint('Outside Station Plaza & Auto-Stand — Walk east to re-enter platform');
          } else if (stationGroup.visible && walk.x < -14) {
            setWalkHint('Outside Station Forecourt — Walk east to re-enter platform');
          } else {
            setWalkHint(null);
          }
        }
      }

      // Recovery snapshot (serialisable only) every ~2s
      snapshotTimer += frameDt;
      if (snapshotTimer >= 2) {
        snapshotTimer = 0;
        if (engine.shouldPersist()) onSnapshotRef.current?.(engine.exportSnapshot(), cameraModeRef.current);
      }

      // Persist checkpoint every 15s (Section 12.1)
      checkpointTimer += frameDt;
      if (checkpointTimer >= 15 && sessionId) {
        checkpointTimer = 0;
        const edge = graph.edges[engine.state.currentEdgeIndex];
        void apiClient.saveCheckpoint(sessionId, {
          simulationTimeSec: Math.round(engine.state.simTimeSec),
          currentEdgeId: edge?.edgeId ?? graph.edges[0]?.edgeId ?? '',
          distanceAlongEdgeMeters: Math.round(engine.state.distanceMeters),
          speedMps: Number(engine.state.velocityMps.toFixed(2)),
          nextStopSequence: engine.state.nextStopIndex + 1,
        });
      }

      if (engine.state.journeyFinished && !completedSentRef.current) {
        completedSentRef.current = true;
        {
          const endCode = timetable.stops[timetable.stops.length - 1]?.stationCode;
          if (endCode) saveArrivalPlatform(endCode, effectivePlatform(endCode, stations?.[endCode]?.platformCount ?? 2));
        }
        void apiClient
          .completeSession(sessionId, {
            score: engine.state.score,
            onTimeStops: engine.state.onTimeStops,
            totalStops: timetable.stops.length,
            overspeedViolations: engine.state.overspeedViolations,
            signalViolations: engine.state.signalViolations,
            journeyFinished: true,
          })
          .then((res) => onJourneyCompleted(res, engine.state.passengers));
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      document.documentElement.classList.remove('irts-playing-lock');
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      disposed = true;
      dom.removeEventListener('contextmenu', onContextMenu);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('dblclick', onDblClick);
      dom.removeEventListener('touchstart', onTouchStart);
      dom.removeEventListener('touchmove', onTouchMove);
      station.dispose();
      corridor.dispose();
      roadTraffic.dispose();
      cabRig.dispose();
      paxSeatGeo.dispose();
      paxSeatMat.dispose();
      scenery.dispose();
      sky.dispose();
      ballastTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      audio.dispose();
      renderer.dispose();
    };
  }, [formation, graph, onJourneyCompleted, quality, scenario, sessionId, stations, timetable]);

  // Flush a final snapshot when the tab is refreshed/closed/hidden
  useEffect(() => {
    const flush = () => {
      const e = engineRef.current;
      if (e && e.shouldPersist()) onSnapshotRef.current?.(e.exportSnapshot(), cameraModeRef.current);
    };
    const onHide = () => flush();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
    };
  }, []);

  useEffect(() => {
    if (fullscreen.fullscreenNotice) {
      pushToast(fullscreen.fullscreenNotice, 'info', 'maximize', 'fs-notice');
    }
  }, [fullscreen.fullscreenNotice, pushToast]);
  const speedLevel = (hud?.speedKmh ?? 0) > HIGH_SPEED_CRITICAL_KMH ? 2 : (hud?.speedKmh ?? 0) > HIGH_SPEED_WARN_KMH ? 1 : 0;
  useEffect(() => {
    if (speedLevel === 1) pushToast(`High speed! Over ${HIGH_SPEED_WARN_KMH} km/h`, 'warn', 'alert', 'highspeed');
    if (speedLevel === 2) pushToast(`CRITICAL speed! Over ${HIGH_SPEED_CRITICAL_KMH} km/h`, 'danger', 'alert', 'critspeed');
  }, [speedLevel, pushToast]);

  const statusMessage = hud?.statusMessage;
  useEffect(() => {
    if (!statusMessage) return;
    const key = statusMessage.replace(/\d+(\.\d+)?/g, '#');
    if (key === lastMsgKeyRef.current) return;
    lastMsgKeyRef.current = key;
    const c = classifyMessage(statusMessage);
    pushToast(statusMessage, c.kind, c.icon, key);
  }, [statusMessage, pushToast]);

  // Gentle reminders: if the driver leaves something applied/incorrect for a while, flash a short 2 s alert
  const remindRef = useRef<Record<string, { since: number | null; last: number }>>({});
  useEffect(() => {
    if (!hud || paused || hud.accident) return;
    const now = performance.now();
    const check = (id: string, active: boolean, afterMs: number, repeatMs: number, text: string, icon: IconName) => {
      const r = (remindRef.current[id] ??= { since: null, last: 0 });
      if (!active) { r.since = null; return; }
      if (r.since === null) r.since = now;
      if (now - r.since >= afterMs && now - r.last >= repeatMs) {
        r.last = now;
        pushToast(text, 'warn', icon, `remind-${id}`, 2000);
      }
    };
    const stopped = hud.speedKmh < 1;
    check('ebrake', hud.emergencyBrake && stopped, 6000, 25000, 'Emergency brake is still applied — release it (Space) to move.', 'ebrake');
    check('sbrake', !hud.emergencyBrake && hud.serviceBrake >= 0.25 && hud.throttle > 0.05 && hud.speedKmh < 3, 4000, 15000, 'Brake is applied — release the brake (X) before accelerating.', 'brake');
    check('neutral', hud.reverser === 0 && hud.throttle > 0.05 && stopped, 3000, 15000, 'Reverser is in Neutral — select Forward (V) to move.', 'rev');
    check('doors', hud.doorsOpen && hud.throttle > 0.05 && stopped && hud.passengers.exchangePhase !== 'BOARDING' && hud.passengers.exchangePhase !== 'ALIGHTING', 2500, 12000, 'Doors are open — close the doors (E) before departing.', 'doorOpen');
    check('idle', !hud.doorsOpen && !hud.emergencyBrake && stopped && hud.throttle < 0.02 && hud.serviceBrake < 0.05 && hud.nextSignalAspect !== 'STOP' && hud.passengers.exchangePhase !== 'BOARDING' && hud.stopPhase === 'EN_ROUTE', 30000, 60000, 'Signal is clear — set throttle (W) to continue the journey.', 'throttle');
  }, [hud, paused, pushToast]);

  function handleFinishEarly() {
    const engine = engineRef.current;
    if (!engine || completedSentRef.current) return;
    completedSentRef.current = true;
    void apiClient
      .completeSession(sessionId, {
        score: engine.state.score,
        onTimeStops: engine.state.onTimeStops,
        totalStops: timetable.stops.length,
        overspeedViolations: engine.state.overspeedViolations,
        signalViolations: engine.state.signalViolations,
        journeyFinished: engine.state.journeyFinished,
      })
      .then((res) => onJourneyCompleted(res, engine.state.passengers));
  }

  const nextStop = hud ? timetable.stops[hud.nextStopIndex] : timetable.stops[1];
  const distToNextKm = hud && nextStop ? Math.max(0, nextStop.distanceFromOriginKm - hud.distanceMeters / 1000) : 0;

  const switchCamera = () => {
    const order: CameraMode[] = ['CAB', 'FRONT', 'SIDE', 'REAR', 'TOP', 'FREE', 'COACH', 'CHASE', 'TRACKSIDE', 'DRONE'];
    const next = order[(order.indexOf(cameraModeRef.current) + 1) % order.length];
    setCameraModeRef.current(next);
  };
  const eng = () => engineRef.current;

  const hudActions: HudActions = {
    setThrottle: (v) => { audioRef.current?.ensureStarted(); eng()?.setThrottle(v); },
    setBrake: (v) => { audioRef.current?.ensureStarted(); eng()?.setServiceBrake(v); },
    setReverser: (rev) => {
      if (eng()?.setReverser(rev)) {
        pushToast(`Reverser: ${rev === -1 ? 'REVERSE' : rev === 0 ? 'NEUTRAL' : 'FORWARD'}`, 'info', rev === -1 ? 'rev' : rev === 0 ? 'neutral' : 'fwd', 'reverser');
      } else announceRef.current();
    },
    toggleDoors: () => { eng()?.toggleDoors(); announceRef.current(); },
    hornDown: () => {
      audioRef.current?.ensureStarted();
      audioRef.current?.setHorn(true);
      const e = eng();
      if (e) e.state.hornActive = true;
    },
    hornUp: () => {
      audioRef.current?.setHorn(false);
      const e = eng();
      if (e) e.state.hornActive = false;
    },
    toggleLights: () => {
      const e = eng();
      if (!e) return;
      e.state.headlights = !e.state.headlights;
      pushToast(e.state.headlights ? 'Headlights ON' : 'Headlights OFF', 'info', 'light', 'lights');
    },
    toggleCabLight: () => {
      const e = eng();
      if (!e) return;
      e.state.cabLight = !e.state.cabLight;
      setHud({ ...e.state });
      pushToast(e.state.cabLight ? 'Cab Light ON' : 'Cab Light OFF', 'info', 'light', 'cablight');
    },
    toggleWipers: () => {
      const e = eng();
      if (!e) return;
      e.state.wipersOn = !e.state.wipersOn;
      setHud({ ...e.state });
      pushToast(e.state.wipersOn ? 'Wipers ON' : 'Wipers OFF', 'info', 'info', 'wipers');
    },
    toggleEBrake: () => { eng()?.toggleEmergencyBrake(); announceRef.current(); if (engineRef.current) setHud({ ...engineRef.current.state }); },
    stopTrain: () => { eng()?.toggleAutoStop(); announceRef.current(); if (engineRef.current) setHud({ ...engineRef.current.state }); },
    clearAccident: () => {
      clearSharedOncomingRef.current();
      eng()?.clearAccident();
      announceRef.current();
      if (engineRef.current) setHud({ ...engineRef.current.state });
    },
    setDriveMode: (m) => driveModeRef.current(m),
    adjustCruise: (d) => { eng()?.adjustCruise(d); if (engineRef.current) setHud({ ...engineRef.current.state }); },
    setTimeScale: (v) => setTimeScaleRef.current(v),
    switchCamera,
    setCameraMode: (m: CameraMode) => setCameraModeRef.current(m),
    zoomIn: () => zoomByRef.current(0.8),
    zoomOut: () => zoomByRef.current(1.25),
    toggleInspectMode: () => toggleInspectRef.current(),
    togglePanTool: () => togglePanToolRef.current(),
    stepCoach: (delta: number) => stepCoachRef.current(delta),
    clearInspection: () => clearInspectRef.current(),
    toggleWalk: () => toggleWalkRef.current(),
    switchTrack: () => switchTrackRef.current(),
    selectPlatform: (pf: number) => switchTrackRef.current(pf),
    setSignallingRegime: (regime: SignallingRegime) => {
      const e = eng();
      if (!e) return;
      e.setSignallingRegime(regime);
      setHud({ ...e.state });
      pushToast(`Signalling: ${regime.replace(/_/g, ' ')}`, 'info', 'info', 'sig-regime');
    },
    setWeather: (w: WeatherKind) => {
      if (weatherSysRef.current) weatherSysRef.current.weather = w;
      setWeatherKind(w);
      notifyRef.current(`Weather: ${w.replace('_', ' ')}`, 'info', 'info', 'weather');
    },
    setTimeOfDay: (t: TimeOfDayMode) => {
      if (weatherSysRef.current) weatherSysRef.current.timeOfDay = t;
      setTimeOfDay(t);
      notifyRef.current(`Time of Day: ${t}`, 'info', 'clock', 'tod');
    },
    walkStep: (fwd, str) => { walkPadRef.current = { fwd, str }; },
    interactWorld: () => walkInteractRef.current(),
    resetView: () => resetViewRef.current(),
    switchRake: () => switchRakeRef.current(),
    toggleMute: () => {
      if (!audioRef.current) return;
      audioRef.current.muted = !audioRef.current.muted;
      setMuted(audioRef.current.muted);
    },
    pause: () => { pausedRef.current = true; setPaused(true); },
    finish: handleFinishEarly,
  };

  return (
    <div ref={viewportRef} className={`game-viewport ${fullscreen.isFullscreen || fullscreen.immersiveMode ? 'is-fullscreen' : ''}`}>
      <div ref={mountRef} className="three-canvas-host" />

      <div className="toast-stack" aria-live="polite">
        {toasts.map((t) => (
          <ToastItem key={t.key} toast={t} onDone={dismissToast} />
        ))}
      </div>

      {hud && (
        <SimulatorHud
          hud={hud}
          timetable={timetable}
          stations={stations}
          platformOf={(code) => {
            void pfOverrideVersion;
            return pfOverridesRef.current[code] ?? platformFor(timetable.trainNumber, code, stations?.[code]?.platformCount ?? 2);
          }}
          cameraMode={cameraMode}
          cameraState={camState}
          fullscreen={fullscreen}
          rake={rake}
          weather={weatherKind}
          timeOfDay={timeOfDay}
          muted={muted}
          walkHint={walkHint}
          yardTrains={yardTrains}
          panelsHidden={hudHidden}
          onTogglePanels={() => setHudHidden((v) => !v)}
          mapOpen={showRouteMap}
          onToggleMap={() => setShowRouteMap((v) => !v)}
          actions={hudActions}
        />
      )}

      {paused && (
        <div className="pause-overlay">
          <div className="pause-modal">
            <h2>Simulation Paused</h2>
            <p>
              Train {timetable.trainNumber} • {(hud ? hud.distanceMeters / 1000 : 0).toFixed(1)} km covered • Score{' '}
              {hud?.score ?? 0}
            </p>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  pausedRef.current = false;
                  setPaused(false);
                }}
              >
                Resume Driving
              </button>
              <button type="button" className="btn" onClick={handleFinishEarly}>
                Save & View Results
              </button>
              <button type="button" className="btn" onClick={onExitToMenu}>
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function ToastItem({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  useEffect(() => {
    const t = window.setTimeout(() => onDone(toast.id), toast.ttl);
    return () => window.clearTimeout(t);
  }, [toast.id, toast.ttl, onDone]);
  return (
    <SwipeDismiss onDismiss={() => onDone(toast.id)}>
      <div className={`toast toast-${toast.kind}`} role="status" key={toast.id}>
        <span className="toast-icon">
          <Icon name={toast.icon} size={18} />
        </span>
        <span className="toast-text">{toast.text}</span>
      </div>
    </SwipeDismiss>
  );
}

interface CtrlTileProps {
  icon: IconName;
  label: string;
  keyHint: string;
  active?: boolean;
  tone?: 'warn' | 'danger' | 'light';
  onClick?: () => void;
  onDown?: () => void;
  onUp?: () => void;
}

function CtrlTile({ icon, label, keyHint, active, tone, onClick, onDown, onUp }: CtrlTileProps) {
  return (
    <button
      type="button"
      className={`ctrl-tile ${active ? 'on' : ''} ${tone ? `tone-${tone}` : ''}`}
      title={`${label} (${keyHint})`}
      onClick={onClick}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerLeave={onUp}
      onPointerCancel={onUp}
    >
      <Icon name={icon} size={26} />
      <span className="ctrl-label">{label}</span>
      <kbd className="ctrl-key">{keyHint}</kbd>
    </button>
  );
}
