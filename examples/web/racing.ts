import {
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  DataTexture,
  DirectionalLight,
  Engine,
  Euler,
  HemisphereLight,
  InputManager,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SceneNode,
  Vector3,
  clamp,
} from '@aether3d/engine';
import { ParticleEmitter } from '@aether3d/particles';
import { LocalStorageSaveStorage, SaveManager } from '@aether3d/save';
import { Heightmap, Noise2D, TerrainChunk } from '@aether3d/terrain';
import {
  DEFAULT_CUSTOMIZATION,
  TrafficManager,
  VEHICLE_CATALOG,
  VehicleAudioEngine,
  VehicleCameraController,
  VehicleDynamics,
  applyVehicleStateToRig,
  buildDetailedVehicle,
  buildRichEnvironment,
  computeEffectiveVehicleSpec,
  createAsphaltPbrSet,
  createTerrainGrassPbrSet,
  getWeatherAndSkyConfig,
  type DetailedVehicleRig,
  type PaintFinish,
  type TimeOfDayMode,
  type TireCompound,
  type VehicleClassId,
  type VehicleControlInput,
  type VehicleCustomization,
  type WeatherMode,
} from '@aether3d/vehicles';

type GameMode = 'circuit' | 'freeroam' | 'timetrial' | 'drift' | 'drag';

interface RacingRecord {
  bestLapMs: number;
  bestDriftScore: number;
  credits: number;
  customization: VehicleCustomization;
}

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const menuOverlay = document.querySelector<HTMLElement>('#menu-overlay')!;
const garageOverlay = document.querySelector<HTMLElement>('#garage-overlay')!;
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')!;
const menuTitle = document.querySelector<HTMLElement>('#menu-title')!;
const menuSubtitle = document.querySelector<HTMLElement>('#menu-subtitle')!;
const menuBest = document.querySelector<HTMLElement>('#menu-best')!;
const btnStart = document.querySelector<HTMLButtonElement>('#btn-start')!;
const btnGarage = document.querySelector<HTMLButtonElement>('#btn-garage')!;
const btnQuality = document.querySelector<HTMLButtonElement>('#btn-quality')!;
const btnOpenGarage = document.querySelector<HTMLButtonElement>('#btn-open-garage')!;
const minimapCanvas = document.querySelector<HTMLCanvasElement>('#minimap')!;
const minimapCtx = minimapCanvas.getContext('2d');
const btnAudio = document.querySelector<HTMLButtonElement>('#btn-audio')!;
const btnResume = document.querySelector<HTMLButtonElement>('#btn-resume')!;
const btnRestart = document.querySelector<HTMLButtonElement>('#btn-restart')!;
const btnMenu = document.querySelector<HTMLButtonElement>('#btn-menu')!;
const lapText = document.querySelector<HTMLElement>('#lap-text')!;
const posText = document.querySelector<HTMLElement>('#pos-text')!;
const timerText = document.querySelector<HTMLElement>('#timer-text')!;
const bestText = document.querySelector<HTMLElement>('#best-text')!;
const modeBadge = document.querySelector<HTMLElement>('#mode-badge')!;
const speedText = document.querySelector<HTMLElement>('#speed-text')!;
const gearText = document.querySelector<HTMLElement>('#gear-text')!;
const assistText = document.querySelector<HTMLElement>('#assist-text')!;
const healthText = document.querySelector<HTMLElement>('#health-text')!;
const rpmFill = document.querySelector<HTMLElement>('#rpm-fill')!;
const nitroFill = document.querySelector<HTMLElement>('#nitro-fill')!;
const raceBanner = document.querySelector<HTMLElement>('#race-banner')!;

const btnCam = document.querySelector<HTMLButtonElement>('#btn-cam')!;
const btnTrans = document.querySelector<HTMLButtonElement>('#btn-trans')!;
const btnWeather = document.querySelector<HTMLButtonElement>('#btn-weather')!;
const btnTime = document.querySelector<HTMLButtonElement>('#btn-time')!;
const btnLights = document.querySelector<HTMLButtonElement>('#btn-lights')!;

const garVehicle = document.querySelector<HTMLSelectElement>('#gar-vehicle')!;
const garFinish = document.querySelector<HTMLSelectElement>('#gar-finish')!;
const garColor = document.querySelector<HTMLSelectElement>('#gar-color')!;
const garRim = document.querySelector<HTMLSelectElement>('#gar-rim')!;
const garTire = document.querySelector<HTMLSelectElement>('#gar-tire')!;
const garSpoiler = document.querySelector<HTMLSelectElement>('#gar-spoiler')!;
const garEngine = document.querySelector<HTMLSelectElement>('#gar-engine')!;
const garSusp = document.querySelector<HTMLSelectElement>('#gar-susp')!;
const garStats = document.querySelector<HTMLElement>('#gar-stats')!;
const btnGarageApply = document.querySelector<HTMLButtonElement>('#btn-garage-apply')!;
const btnGarageClose = document.querySelector<HTMLButtonElement>('#btn-garage-close')!;

const engine = new Engine({ renderer: 'auto', antialias: true });
await engine.initialize(canvas);

const scene = new Scene();
scene.backgroundColor = 0x7aa6d6;

const camera = new PerspectiveCamera(62, 16 / 9, 0.2, 420);
scene.activeCamera = camera;

const ambientLight = new AmbientLight(0xdceeff, 0.45);
scene.add(ambientLight);
const hemiLight = new HemisphereLight(0x9ac8ff, 0x3b4836, 0.42);
scene.add(hemiLight);
const sunLight = new DirectionalLight(0xfff3dc, 1.75);
sunLight.position.set(45, 65, 35);
sunLight.lookAt(new Vector3(0, 0, 0));
sunLight.castShadow = true;
sunLight.setShadow({ resolution: 2048, size: 130, cascades: 4, bias: 0.0014 });
scene.add(sunLight);

// Procedural surrounding hills outside the track
const noise = new Noise2D(2026);
const hillsMap = Heightmap.fromNoise(49, 49, noise, { scale: 0.08, amplitude: 7.5 });
for (let r = 0; r < 49; r++) {
  for (let c = 0; c < 49; c++) {
    const wx = (c / 48 - 0.5) * 280;
    const wz = (r / 48 - 0.5) * 280;
    const distNorm = Math.hypot(wx / 62, wz / 48);
    const blend = clamp((distNorm - 0.95) * 2.5, 0, 1);
    hillsMap.data[r * 49 + c] = Math.max(-0.2, hillsMap.data[r * 49 + c]! * blend - 0.35 * (1 - blend));
  }
}
const terrainPbr = createTerrainGrassPbrSet(256);
const terrain = new TerrainChunk(hillsMap, {
  width: 280,
  depth: 280,
  segmentsX: 48,
  segmentsZ: 48,
  material: new MeshStandardMaterial({
    color: 0xffffff,
    map: terrainPbr.albedo,
    normalMap: terrainPbr.normal,
    metallicRoughnessMap: terrainPbr.roughness,
    roughness: 0.9,
    metalness: 0.02,
  }),
});
terrain.receiveShadow = true;
const terrainUv = terrain.geometry.getAttribute('uv');
if (terrainUv) {
  for (let i = 0; i < terrainUv.array.length; i++) {
    terrainUv.array[i] = (terrainUv.array[i] ?? 0) * 26;
  }
}
scene.add(terrain);

// High-detail PBR Asphalt texture set (albedo + normal + roughness + lane markings)
const asphaltPbr = createAsphaltPbrSet(256);

// 24-waypoint circuit (preserved)
const TRACK_HALF_WIDTH = 7.4;
const WAYPOINTS: Vector3[] = [];
const WP_COUNT = 24;
for (let i = 0; i < WP_COUNT; i++) {
  const angle = (i / WP_COUNT) * Math.PI * 2;
  const rx = 46 + Math.sin(angle * 2) * 5;
  const rz = 32;
  WAYPOINTS.push(new Vector3(Math.cos(angle) * rx, 0, Math.sin(angle) * rz));
}

const roadMat = new MeshStandardMaterial({
  color: 0xffffff,
  map: asphaltPbr.albedo,
  normalMap: asphaltPbr.normal,
  metallicRoughnessMap: asphaltPbr.roughness,
  roughness: 0.78,
  metalness: 0.05,
});
const curbRedMat = new MeshStandardMaterial({ color: 0xd93838, roughness: 0.7 });
const curbWhiteMat = new MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.7 });

for (let i = 0; i < WP_COUNT; i++) {
  const a = WAYPOINTS[i]!;
  const b = WAYPOINTS[(i + 1) % WP_COUNT]!;
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const segLen = a.distanceTo(b) + 1.5;
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);

  const roadSeg = new Mesh(new BoxGeometry(TRACK_HALF_WIDTH * 2, 0.16, segLen), roadMat);
  roadSeg.position.set(mid.x, 0.02, mid.z);
  roadSeg.setRotationFromEuler(new Euler(0, yaw, 0));
  roadSeg.receiveShadow = true;
  scene.add(roadSeg);

  const rightX = Math.cos(yaw);
  const rightZ = -Math.sin(yaw);
  const curbMat = i % 2 === 0 ? curbRedMat : curbWhiteMat;
  for (const side of [-1, 1]) {
    const curb = new Mesh(new BoxGeometry(0.9, 0.35, segLen), curbMat);
    curb.position.set(mid.x + rightX * (TRACK_HALF_WIDTH + 0.45) * side, 0.16, mid.z + rightZ * (TRACK_HALF_WIDTH + 0.45) * side);
    curb.setRotationFromEuler(new Euler(0, yaw, 0));
    curb.castShadow = true;
    curb.receiveShadow = true;
    scene.add(curb);
  }
}

// Start/Finish Arch
const startPos = WAYPOINTS[0]!;
const archGroup = new SceneNode();
archGroup.position.set(startPos.x, 0, startPos.z);
const archMat = new MeshStandardMaterial({ color: 0x1d2633, roughness: 0.4, metalness: 0.5 });
const leftPost = new Mesh(new BoxGeometry(0.6, 5.5, 0.6), archMat);
leftPost.position.set(-TRACK_HALF_WIDTH - 0.5, 2.75, 0);
leftPost.castShadow = true;
const rightPost = new Mesh(new BoxGeometry(0.6, 5.5, 0.6), archMat);
rightPost.position.set(TRACK_HALF_WIDTH + 0.5, 2.75, 0);
rightPost.castShadow = true;
const topBanner = new Mesh(
  new BoxGeometry(TRACK_HALF_WIDTH * 2 + 1.6, 1.1, 0.8),
  new MeshStandardMaterial({ color: 0x14b89a, roughness: 0.3, metalness: 0.4 }),
);
topBanner.position.set(0, 5.2, 0);
topBanner.castShadow = true;
archGroup.add(leftPost, rightPost, topBanner);
scene.add(archGroup);

// Rich Architectural City Skyline, Organic Multi-Cluster Trees, Guardrails & Streetlamps
const richEnv = buildRichEnvironment(scene, WAYPOINTS, TRACK_HALF_WIDTH);

// Service Pit / Fuel Station inside infield
const pitCanopy = new Mesh(new BoxGeometry(10, 0.4, 5), new MeshStandardMaterial({ color: 0x0f766e, roughness: 0.4 }));
pitCanopy.position.set(0, 3.6, -12);
pitCanopy.castShadow = true;
const pitPad = new Mesh(new BoxGeometry(12, 0.15, 7), new MeshStandardMaterial({ color: 0x475569, roughness: 0.75 }));
pitPad.position.set(0, 0.05, -12);
pitPad.receiveShadow = true;
scene.add(pitCanopy, pitPad);

// Checkpoints
const CHECKPOINT_INDICES = [4, 8, 12, 16, 20, 0];
const checkpointBeacons = CHECKPOINT_INDICES.map((wpIdx, idx) => {
  const wp = WAYPOINTS[wpIdx]!;
  const beacon = new Mesh(
    new BoxGeometry(1.4, 0.45, 1.4),
    new MeshStandardMaterial({
      color: idx === 0 ? 0x44ffd2 : 0x3377aa,
      alphaMode: 'blend',
      opacity: 0.55,
      roughness: 0.2,
    }),
  );
  beacon.position.set(wp.x, 0.3, wp.z);
  scene.add(beacon);
  return beacon;
});

// Save / Persistence
const saveManager = new SaveManager<RacingRecord>(new LocalStorageSaveStorage('aether3d:racing:'), { schemaVersion: 2 });
let bestLapMs = Infinity;
let bestDriftScore = 0;
let credits = 0;
let activeCustomization: VehicleCustomization = { ...DEFAULT_CUSTOMIZATION };

function formatTime(ms: number): string {
  if (!Number.isFinite(ms)) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function saveRecord(): void {
  void saveManager.save('best-lap', {
    bestLapMs,
    bestDriftScore,
    credits,
    customization: activeCustomization,
  });
}

// Player Vehicle Rig, Dynamics, Cameras, Audio, Traffic
let playerSpec = computeEffectiveVehicleSpec(activeCustomization);
const dynamics = new VehicleDynamics(playerSpec);
let playerRig: DetailedVehicleRig = buildDetailedVehicle(playerSpec, activeCustomization, true);
scene.add(playerRig.root);

function rebuildPlayerVehicle(): void {
  scene.remove(playerRig.root);
  playerRig.dispose();
  playerSpec = computeEffectiveVehicleSpec(activeCustomization);
  dynamics.setSpec(playerSpec);
  playerRig = buildDetailedVehicle(playerSpec, activeCustomization, true);
  scene.add(playerRig.root);
}

// 2 AI Rivals using detailed vehicles
const rivalSpecs = [
  { cust: { ...DEFAULT_CUSTOMIZATION, vehicleId: 'supercar' as VehicleClassId, paintHex: 0x2b9eff }, wpIndex: 1, speed: 25.5, progress: 0 },
  { cust: { ...DEFAULT_CUSTOMIZATION, vehicleId: 'hatchback' as VehicleClassId, paintHex: 0xf4a261 }, wpIndex: 1, speed: 23.2, progress: 0 },
];
const rivalRigs = rivalSpecs.map((r) => {
  const spec = computeEffectiveVehicleSpec(r.cust);
  const rig = buildDetailedVehicle(spec, r.cust, false);
  scene.add(rig.root);
  return { ...r, rig };
});

// Traffic Manager (cars, buses, trucks)
const traffic = new TrafficManager(scene, WAYPOINTS, 5);

// Particles: Tire Smoke, Nitro Flame, Weather Precipitation
const tireSmoke = new ParticleEmitter({
  maxParticles: 180,
  emissionRate: 0,
  lifetime: [0.35, 0.75],
  speed: [0.4, 1.6],
  shape: 'sphere',
  shapeRadius: 0.35,
  gravity: [0, 1.2, 0],
  drag: 1.5,
  startSize: 0.45,
  endSize: 1.35,
  color: 0xd9e0e8,
  opacity: 0.42,
});
scene.add(tireSmoke);

const nitroFlame = new ParticleEmitter({
  maxParticles: 90,
  emissionRate: 0,
  lifetime: [0.12, 0.25],
  speed: [1.5, 3.5],
  shape: 'point',
  gravity: [0, 0.2, 0],
  startSize: 0.35,
  endSize: 0.05,
  color: 0x33ddff,
  opacity: 0.85,
});
scene.add(nitroFlame);

const weatherParticles = new ParticleEmitter({
  maxParticles: 400,
  emissionRate: 0,
  lifetime: [0.45, 0.85],
  speed: [12, 18],
  shape: 'sphere',
  shapeRadius: 22,
  gravity: [0, -18, 0],
  startSize: 0.14,
  endSize: 0.08,
  color: 0xa8d4ff,
  opacity: 0.55,
});
scene.add(weatherParticles);

const cameraCtrl = new VehicleCameraController();
const audioEngine = new VehicleAudioEngine();

// Environment & Simulation State
const WEATHER_ORDER: WeatherMode[] = ['clear', 'rain', 'heavy_rain', 'fog', 'thunderstorm', 'snow'];
const TIME_ORDER: TimeOfDayMode[] = ['day', 'sunrise', 'sunset', 'night'];
let weatherIdx = 0;
let timeIdx = 0;
let headlightsOn = true;
let wipersOn = false;
let leftIndicator = false;
let rightIndicator = false;
let currentGameMode: GameMode = 'circuit';

function applyEnvironment(): void {
  const wMode = WEATHER_ORDER[weatherIdx]!;
  const tMode = TIME_ORDER[timeIdx]!;
  const env = getWeatherAndSkyConfig(tMode, wMode);
  scene.backgroundColor = env.skyHex;
  ambientLight.color.setHex(env.ambientHex);
  ambientLight.intensity = env.ambientIntensity;
  sunLight.color.setHex(env.sunHex);
  sunLight.intensity = env.sunIntensity;
  sunLight.position.set(env.sunPosition[0], env.sunPosition[1], env.sunPosition[2]);
  sunLight.lookAt(new Vector3(0, 0, 0));
  weatherParticles.emissionRate = env.precipitationRate;
  roadMat.color.setHex(env.roadSurface === 'wet_asphalt' ? 0x9ab0c8 : 0xffffff);
  richEnv.updateSkyColor(env.skyHex, tMode === 'night');
  btnWeather.textContent = `${wMode.replace('_', ' ').toUpperCase()} (T)`;
  btnTime.textContent = `${tMode.toUpperCase()} (N)`;
}
applyEnvironment();

// Load saved records & garage build
async function loadSaved(): Promise<void> {
  try {
    const rec = await saveManager.load('best-lap');
    if (rec) {
      if (Number.isFinite(rec.data.bestLapMs)) bestLapMs = rec.data.bestLapMs;
      if (Number.isFinite(rec.data.bestDriftScore)) bestDriftScore = rec.data.bestDriftScore;
      if (Number.isFinite(rec.data.credits)) credits = rec.data.credits;
      if (rec.data.customization) {
        activeCustomization = { ...DEFAULT_CUSTOMIZATION, ...rec.data.customization };
        rebuildPlayerVehicle();
      }
      bestText.textContent = `BEST ${formatTime(bestLapMs)}`;
      menuBest.textContent = `Best Lap: ${formatTime(bestLapMs)} · Drift Best: ${Math.round(bestDriftScore)} pts · Credits: ${credits} CR`;
    }
  } catch {
    // ignore corrupt save
  }
}
void loadSaved();

let raceMode: 'menu' | 'racing' | 'paused' | 'finished' = 'menu';
let lap = 1;
const TOTAL_LAPS = 3;
let nextCheckpoint = 0;
let lapStartMs = 0;
let raceElapsedMs = 0;
let driftScore = 0;
let elapsedSec = 0;
let countdownSec = 0;
let bannerTimer = 0;
let pitCooldown = 0;

const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'] as const;
let qualityIdx = 2;

function applyQualityPreset(): void {
  const q = QUALITY_ORDER[qualityIdx]!;
  const shadowRes = q === 'low' ? 512 : q === 'medium' ? 1024 : 2048;
  sunLight.setShadow({ resolution: shadowRes, size: 130, cascades: 4, bias: 0.0014 });
  btnQuality.textContent = `Quality: ${q.toUpperCase()}`;
  resizeCanvas();
}

btnQuality.addEventListener('click', () => {
  qualityIdx = (qualityIdx + 1) % QUALITY_ORDER.length;
  applyQualityPreset();
});

function showBanner(msg: string, durationSec = 1.6): void {
  raceBanner.textContent = msg;
  raceBanner.classList.remove('hidden');
  bannerTimer = durationSec;
}

function drawMinimap(): void {
  if (!minimapCtx) return;
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;
  minimapCtx.clearRect(0, 0, w, h);

  const toMapX = (wx: number) => w * 0.5 + wx * 1.2;
  const toMapY = (wz: number) => h * 0.5 + wz * 1.2;

  // Circuit loop
  minimapCtx.strokeStyle = 'rgba(180, 205, 235, 0.55)';
  minimapCtx.lineWidth = 5;
  minimapCtx.beginPath();
  WAYPOINTS.forEach((wp, i) => {
    const mx = toMapX(wp.x);
    const my = toMapY(wp.z);
    if (i === 0) minimapCtx.moveTo(mx, my);
    else minimapCtx.lineTo(mx, my);
  });
  minimapCtx.closePath();
  minimapCtx.stroke();

  // Next checkpoint
  const cp = WAYPOINTS[CHECKPOINT_INDICES[nextCheckpoint]!]!;
  minimapCtx.fillStyle = '#44ffd2';
  minimapCtx.beginPath();
  minimapCtx.arc(toMapX(cp.x), toMapY(cp.z), 4, 0, Math.PI * 2);
  minimapCtx.fill();

  // Traffic
  minimapCtx.fillStyle = '#94a3b8';
  for (const t of traffic.agents) {
    minimapCtx.fillRect(toMapX(t.mesh.position.x) - 2, toMapY(t.mesh.position.z) - 2, 4, 4);
  }

  // Rivals
  if (currentGameMode === 'circuit') {
    minimapCtx.fillStyle = '#f59e0b';
    for (const r of rivalRigs) {
      minimapCtx.beginPath();
      minimapCtx.arc(toMapX(r.rig.root.position.x), toMapY(r.rig.root.position.z), 3.2, 0, Math.PI * 2);
      minimapCtx.fill();
    }
  }

  // Player dot
  minimapCtx.fillStyle = '#ef4444';
  minimapCtx.beginPath();
  minimapCtx.arc(toMapX(dynamics.state.x), toMapY(dynamics.state.z), 4.2, 0, Math.PI * 2);
  minimapCtx.fill();
}

function resetSession(): void {
  const startWp = WAYPOINTS[0]!;
  const nextWp = WAYPOINTS[1]!;
  const startYaw = Math.atan2(nextWp.x - startWp.x, nextWp.z - startWp.z);
  dynamics.reset(startWp.x - 2.2, 0.08, startWp.z, startYaw);
  cameraCtrl.reset(startWp.x - 2.2, startWp.z, startYaw);

  lap = 1;
  nextCheckpoint = 0;
  lapStartMs = performance.now();
  raceElapsedMs = 0;
  driftScore = 0;

  rivalRigs.forEach((r, idx) => {
    r.wpIndex = 1;
    r.progress = 0;
    r.rig.root.position.set(startWp.x + 2.2 * (idx + 1), 0.08, startWp.z - idx * 4.5);
  });

  modeBadge.textContent = `MODE: ${currentGameMode.toUpperCase()}`;
  countdownSec = currentGameMode === 'circuit' || currentGameMode === 'timetrial' || currentGameMode === 'drag' ? 3.0 : 0;
  pitCooldown = 0;
  if (countdownSec > 0) showBanner('3', 1.0);
  else raceBanner.classList.add('hidden');
}

// Garage UI bindings
function syncGarageSelectors(): void {
  garVehicle.value = activeCustomization.vehicleId;
  garFinish.value = activeCustomization.paintFinish;
  garColor.value = `0x${activeCustomization.paintHex.toString(16).padStart(6, '0')}`;
  garRim.value = activeCustomization.rimStyle;
  garTire.value = activeCustomization.tireCompound;
  garSpoiler.value = String(activeCustomization.spoilerTier);
  garEngine.value = String(activeCustomization.engineStage);
  garSusp.value = String(activeCustomization.suspensionStage);
  updateGarageStatsPreview();
}

function readGarageCustomization(): VehicleCustomization {
  return {
    vehicleId: garVehicle.value as VehicleClassId,
    paintFinish: garFinish.value as PaintFinish,
    paintHex: Number(garColor.value),
    rimStyle: garRim.value as VehicleCustomization['rimStyle'],
    tireCompound: garTire.value as TireCompound,
    spoilerTier: Number(garSpoiler.value) as 0 | 1 | 2,
    engineStage: Number(garEngine.value) as 1 | 2 | 3,
    suspensionStage: Number(garSusp.value) as 1 | 2 | 3,
    brakeStage: Number(garSusp.value) as 1 | 2 | 3,
    gearboxStage: Number(garEngine.value) as 1 | 2 | 3,
  };
}

function updateGarageStatsPreview(): void {
  const spec = computeEffectiveVehicleSpec(readGarageCustomization());
  const peakTorque = Math.max(...spec.torqueCurve.map((t) => t.torqueNm));
  garStats.textContent = `Mass: ${spec.massKg} kg · Peak: ${peakTorque} Nm · ${spec.drivetrain} · Grip ${spec.baseTireGrip}`;
}

[garVehicle, garFinish, garColor, garRim, garTire, garSpoiler, garEngine, garSusp].forEach((el) => {
  el.addEventListener('change', updateGarageStatsPreview);
});

btnGarage.addEventListener('click', () => {
  syncGarageSelectors();
  menuOverlay.classList.add('hidden');
  garageOverlay.classList.remove('hidden');
});
btnOpenGarage.addEventListener('click', () => {
  syncGarageSelectors();
  pauseOverlay.classList.add('hidden');
  garageOverlay.classList.remove('hidden');
});
btnGarageApply.addEventListener('click', () => {
  activeCustomization = readGarageCustomization();
  rebuildPlayerVehicle();
  saveRecord();
  garageOverlay.classList.add('hidden');
  if (raceMode === 'paused') {
    pauseOverlay.classList.remove('hidden');
  } else {
    menuOverlay.classList.remove('hidden');
  }
});
btnGarageClose.addEventListener('click', () => {
  garageOverlay.classList.add('hidden');
  if (raceMode === 'paused') pauseOverlay.classList.remove('hidden');
  else menuOverlay.classList.remove('hidden');
});

document.getElementById('mode-select-row')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-gamemode]');
  if (!btn?.dataset.gamemode) return;
  currentGameMode = btn.dataset.gamemode as GameMode;
  document.querySelectorAll<HTMLButtonElement>('#mode-select-row .mode-btn').forEach((b) => {
    b.classList.toggle('active', b === btn);
  });
});

// Input bindings (preserving existing + adding real-drive controls)
const input = new InputManager(window)
  .bindKey('accel', 'KeyW')
  .bindKey('accel', 'ArrowUp')
  .bindKey('brake', 'KeyS')
  .bindKey('brake', 'ArrowDown')
  .bindKey('left', 'KeyA')
  .bindKey('left', 'ArrowLeft')
  .bindKey('right', 'KeyD')
  .bindKey('right', 'ArrowRight')
  .bindKey('nitro', 'ShiftLeft')
  .bindKey('nitro', 'ShiftRight')
  .bindKey('drift', 'Space')
  .bindKey('reset', 'KeyR')
  .bindKey('pause', 'Escape')
  .bindKey('camera', 'KeyC')
  .bindKey('trans', 'KeyM')
  .bindKey('shiftUp', 'KeyX')
  .bindKey('shiftDown', 'KeyZ')
  .bindKey('lights', 'KeyL')
  .bindKey('wipers', 'KeyK')
  .bindKey('indL', 'KeyQ')
  .bindKey('indR', 'KeyE')
  .bindKey('horn', 'KeyH')
  .bindKey('weather', 'KeyT')
  .bindKey('time', 'KeyN');

btnAudio.addEventListener('click', () => {
  audioEngine.enabled = !audioEngine.enabled;
  btnAudio.textContent = `Engine Audio: ${audioEngine.enabled ? 'ON' : 'OFF'}`;
});
btnStart.addEventListener('click', () => {
  audioEngine.ensureStarted();
  resetSession();
  raceMode = 'racing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
});
btnResume.addEventListener('click', () => {
  raceMode = 'racing';
  pauseOverlay.classList.add('hidden');
});
btnRestart.addEventListener('click', () => {
  resetSession();
  raceMode = 'racing';
  pauseOverlay.classList.add('hidden');
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
});
btnMenu.addEventListener('click', () => {
  raceMode = 'menu';
  audioEngine.update({ active: false, rpmRatio: 0, throttle: 0, driftSlip: 0, rainIntensity: 0 });
  pauseOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  menuTitle.textContent = 'PROJECT REAL DRIVE';
  menuSubtitle.textContent = 'Aether3D 3D Driving Simulator · 4-Wheel Suspension · 6 Vehicle Classes · 7 Cameras';
  menuOverlay.classList.remove('hidden');
});

btnCam.addEventListener('click', () => {
  btnCam.textContent = `CAM: ${cameraCtrl.cycleMode().toUpperCase()} (C)`;
});
btnTrans.addEventListener('click', () => {
  dynamics.state.transmissionMode = dynamics.state.transmissionMode === 'auto' ? 'manual' : 'auto';
  btnTrans.textContent = `${dynamics.state.transmissionMode.toUpperCase()} (M)`;
});
btnWeather.addEventListener('click', () => {
  weatherIdx = (weatherIdx + 1) % WEATHER_ORDER.length;
  applyEnvironment();
});
btnTime.addEventListener('click', () => {
  timeIdx = (timeIdx + 1) % TIME_ORDER.length;
  applyEnvironment();
});
btnLights.addEventListener('click', () => {
  headlightsOn = !headlightsOn;
  btnLights.textContent = `LIGHTS: ${headlightsOn ? 'ON' : 'OFF'} (L)`;
});

function resizeCanvas(): void {
  const width = Math.max(1, Math.floor(window.innerWidth));
  const height = Math.max(1, Math.floor(window.innerHeight));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function closestTrackPoint(pos: Vector3): { distance: number; nearest: Vector3 } {
  let minDist = Infinity;
  const nearest = new Vector3();
  for (let i = 0; i < WP_COUNT; i++) {
    const a = WAYPOINTS[i]!;
    const b = WAYPOINTS[(i + 1) % WP_COUNT]!;
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = clamp(((pos.x - a.x) * abx + (pos.z - a.z) * abz) / abLenSq, 0, 1);
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const d = Math.hypot(pos.x - px, pos.z - pz);
    if (d < minDist) {
      minDist = d;
      nearest.set(px, 0, pz);
    }
  }
  return { distance: minDist, nearest };
}

engine.systems.add({
  id: 'real-drive-loop',
  update(_world, dt) {
    input.update();
    try {
      elapsedSec += dt;

      if (input.wasPressed('pause') && (raceMode === 'racing' || raceMode === 'paused')) {
        raceMode = raceMode === 'racing' ? 'paused' : 'racing';
        pauseOverlay.classList.toggle('hidden', raceMode !== 'paused');
        if (raceMode === 'paused') {
          audioEngine.update({ active: false, rpmRatio: 0, throttle: 0, driftSlip: 0, rainIntensity: 0 });
        }
      }

      if (raceMode !== 'racing') return;

      if (input.wasPressed('reset')) {
        resetSession();
        return;
      }
      if (input.wasPressed('camera')) btnCam.textContent = `CAM: ${cameraCtrl.cycleMode().toUpperCase()} (C)`;
      if (input.wasPressed('trans')) btnTrans.click();
      if (input.wasPressed('weather')) btnWeather.click();
      if (input.wasPressed('time')) btnTime.click();
      if (input.wasPressed('lights')) btnLights.click();
      if (input.wasPressed('wipers')) wipersOn = !wipersOn;
      if (input.wasPressed('indL')) leftIndicator = !leftIndicator;
      if (input.wasPressed('indR')) rightIndicator = !rightIndicator;
      if (input.wasPressed('horn')) audioEngine.playHorn(true);
      if (dynamics.state.transmissionMode === 'manual') {
        if (input.wasPressed('shiftUp')) dynamics.shiftUp();
        if (input.wasPressed('shiftDown')) dynamics.shiftDown();
      }

      if (bannerTimer > 0) {
        bannerTimer = Math.max(0, bannerTimer - dt);
        if (bannerTimer === 0 && countdownSec <= 0) raceBanner.classList.add('hidden');
      }

      if (countdownSec > 0) {
        const prevCeil = Math.ceil(countdownSec);
        countdownSec = Math.max(0, countdownSec - dt);
        const curCeil = Math.ceil(countdownSec);
        if (curCeil !== prevCeil && curCeil > 0) showBanner(String(curCeil), 1.0);
        if (countdownSec === 0) {
          lapStartMs = performance.now();
          showBanner('GO!', 0.9);
        }
        cameraCtrl.update(camera, dynamics.state, playerSpec, dt, elapsedSec, false);
        drawMinimap();
        return;
      }

      raceElapsedMs += dt * 1000;
      const ctrl: VehicleControlInput = {
        throttle: input.isPressed('accel') ? 1 : 0,
        brake: input.isPressed('brake') ? 1 : 0,
        steer: (input.isPressed('left') ? 1 : 0) - (input.isPressed('right') ? 1 : 0),
        handbrake: input.isPressed('drift'),
        nitro: input.isPressed('nitro'),
      };

      const env = getWeatherAndSkyConfig(TIME_ORDER[timeIdx]!, WEATHER_ORDER[weatherIdx]!);
      const trackInfo = closestTrackPoint(new Vector3(dynamics.state.x, 0, dynamics.state.z));
      const offroad = trackInfo.distance > TRACK_HALF_WIDTH - 0.5;
      const surface = offroad ? 'grass' : env.roadSurface;

      dynamics.step(dt, ctrl, surface);
      const sim = dynamics.state;

      // Curb boundary collision & damage (in non-freeroam or outer grass fence)
      const maxCorridor = currentGameMode === 'freeroam' ? TRACK_HALF_WIDTH + 14 : TRACK_HALF_WIDTH;
      if (trackInfo.distance > maxCorridor) {
        const pushX = (trackInfo.nearest.x - sim.x) / trackInfo.distance;
        const pushZ = (trackInfo.nearest.z - sim.z) / trackInfo.distance;
        sim.x = trackInfo.nearest.x - pushX * maxCorridor;
        sim.z = trackInfo.nearest.z - pushZ * maxCorridor;
        dynamics.applyCollisionImpulse(pushX, pushZ, sim.speedMs);
        cameraCtrl.addImpactShake(0.24);
        audioEngine.playCollision(sim.speedMs / 30);
      }

      // Traffic AI & Player collision
      const trafficHit = traffic.update(dt, WAYPOINTS, sim.x, sim.z);
      if (trafficHit.collision) {
        dynamics.applyCollisionImpulse(trafficHit.pushX, trafficHit.pushZ, sim.speedMs);
        cameraCtrl.addImpactShake(0.32);
        audioEngine.playCollision(0.14);
      }

      // Drift challenge scoring
      if (sim.isDrifting && currentGameMode === 'drift') {
        driftScore += Math.abs(sim.lateralSpeedMs) * 18 * dt;
        if (driftScore > bestDriftScore) {
          bestDriftScore = driftScore;
        }
      }

      // Update Detailed Vehicle Rig
      applyVehicleStateToRig(playerRig, playerSpec, sim, ctrl, elapsedSec, {
        headlightsOn,
        wipersOn,
        leftIndicator,
        rightIndicator,
      });

      // Tire smoke, Nitro flame, Weather particles
      const fwdX = Math.sin(sim.yaw);
      const fwdZ = Math.cos(sim.yaw);
      if (sim.isDrifting) {
        tireSmoke.position.set(sim.x - fwdX * 1.4, 0.25, sim.z - fwdZ * 1.4);
        tireSmoke.burst(2);
      }
      tireSmoke.update(dt);

      const usingNitro = ctrl.nitro && sim.nitro > 2 && ctrl.throttle > 0.2;
      if (usingNitro) {
        nitroFlame.position.set(sim.x - fwdX * (playerSpec.lengthM * 0.5), 0.42, sim.z - fwdZ * (playerSpec.lengthM * 0.5));
        nitroFlame.burst(2);
      }
      nitroFlame.update(dt);

      weatherParticles.position.set(sim.x, 12, sim.z);
      weatherParticles.update(dt);

      // Update AI Rivals
      for (const rival of rivalRigs) {
        if (currentGameMode !== 'circuit') {
          rival.rig.root.visible = false;
          continue;
        }
        rival.rig.root.visible = true;
        const targetWp = WAYPOINTS[rival.wpIndex]!;
        const rPos = rival.rig.root.position;
        const dx = targetWp.x - rPos.x;
        const dz = targetWp.z - rPos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 4.5) {
          rival.wpIndex = (rival.wpIndex + 1) % WP_COUNT;
          rival.progress++;
        } else {
          const rYaw = Math.atan2(dx, dz);
          rPos.x += (dx / dist) * rival.speed * dt;
          rPos.z += (dz / dist) * rival.speed * dt;
          rival.rig.root.setRotationFromEuler(new Euler(0, rYaw, 0));
        }
      }

      // Infield Service Pit Repair at (0, -12)
      pitCooldown = Math.max(0, pitCooldown - dt);
      if (pitCooldown === 0 && Math.hypot(sim.x, sim.z + 12) < 5.0 && (sim.damage.bodyHealth < 0.99 || sim.damage.engineHealth < 0.99)) {
        sim.damage.bodyHealth = 1;
        sim.damage.engineHealth = 1;
        sim.damage.steeringBiasRad = 0;
        sim.damage.leftHeadlightBroken = false;
        sim.damage.rightHeadlightBroken = false;
        sim.damage.puncturedWheelIndex = -1;
        pitCooldown = 5.0;
        showBanner('PIT SERVICE: REPAIRED', 1.8);
      }

      // Checkpoints & Laps
      const targetCpPos = WAYPOINTS[CHECKPOINT_INDICES[nextCheckpoint]!]!;
      if (Math.hypot(sim.x - targetCpPos.x, sim.z - targetCpPos.z) < 10.0) {
        nextCheckpoint++;
        if (nextCheckpoint >= CHECKPOINT_INDICES.length) {
          nextCheckpoint = 0;
          const lapTime = performance.now() - lapStartMs;
          lapStartMs = performance.now();
          if (lapTime < bestLapMs) {
            bestLapMs = lapTime;
            bestText.textContent = `BEST ${formatTime(bestLapMs)}`;
            menuBest.textContent = `Best Lap: ${formatTime(bestLapMs)} · Drift Best: ${Math.round(bestDriftScore)} pts`;
            saveRecord();
          }
          if (currentGameMode === 'circuit' && lap >= TOTAL_LAPS) {
            const reward = 250;
            credits += reward;
            saveRecord();
            raceMode = 'finished';
            audioEngine.update({ active: false, rpmRatio: 0, throttle: 0, driftSlip: 0, rainIntensity: 0 });
            hud.classList.add('hidden');
            menuTitle.textContent = 'RACE FINISHED!';
            menuSubtitle.textContent = `Total Time: ${formatTime(raceElapsedMs)} · Best Lap: ${formatTime(bestLapMs)} · +${reward} CR`;
            menuBest.textContent = `Best Lap: ${formatTime(bestLapMs)} · Drift Best: ${Math.round(bestDriftScore)} pts · Credits: ${credits} CR`;
            menuOverlay.classList.remove('hidden');
            return;
          }
          lap++;
        }
      }

      checkpointBeacons.forEach((b, idx) => {
        b.material.color.setHex(idx === nextCheckpoint ? 0x44ffd2 : 0x264866);
      });

      // Camera & Replay Buffer
      if (cameraCtrl.mode !== 'replay') {
        cameraCtrl.recordReplay(sim);
      }
      cameraCtrl.update(camera, sim, playerSpec, dt, elapsedSec, usingNitro);

      // Audio
      audioEngine.update({
        active: true,
        rpmRatio: (sim.rpm - playerSpec.idleRpm) / Math.max(1, playerSpec.redlineRpm - playerSpec.idleRpm),
        throttle: ctrl.throttle,
        driftSlip: sim.isDrifting ? 0.8 : 0,
        rainIntensity: env.precipitationRate / 420,
      });

      // Telemetry HUD
      const kmh = Math.round(sim.speedMs * 3.6);
      const gearLabel = sim.gear === -1 ? 'R' : sim.gear === 0 ? 'N' : String(sim.gear);
      const playerProgress = (lap - 1) * CHECKPOINT_INDICES.length + nextCheckpoint;
      const aheadRivals =
        currentGameMode === 'circuit'
          ? rivalRigs.filter((r) => Math.floor(r.progress / 4) > playerProgress).length
          : 0;

      lapText.textContent =
        currentGameMode === 'drift'
          ? `DRIFT ${Math.round(driftScore)} PTS`
          : currentGameMode === 'freeroam'
            ? 'FREE ROAM'
            : `LAP ${lap} / ${TOTAL_LAPS}`;
      posText.textContent = currentGameMode === 'circuit' ? `POS ${aheadRivals + 1} / 3` : playerSpec.name;
      timerText.textContent = `TIME ${formatTime(raceElapsedMs)}`;
      speedText.textContent = `${kmh} KM/H`;
      gearText.textContent = `GEAR ${gearLabel} · ${Math.round(sim.rpm)} RPM · ${sim.horsepower} HP`;
      assistText.textContent = `ABS ${sim.absTriggered ? 'ACT' : 'ON'} · TCS ${sim.tcsTriggered ? 'ACT' : 'ON'} · ESC ${sim.escTriggered ? 'ACT' : 'ON'}`;
      const avgTireTemp = Math.round(
        (sim.wheels[0].temperatureC + sim.wheels[1].temperatureC + sim.wheels[2].temperatureC + sim.wheels[3].temperatureC) * 0.25,
      );
      healthText.textContent = `BODY ${Math.round(sim.damage.bodyHealth * 100)}% · TIRE ${avgTireTemp}°C · ${sim.surface.toUpperCase()}`;
      rpmFill.style.width = `${clamp((sim.rpm / playerSpec.redlineRpm) * 100, 5, 100)}%`;
      nitroFill.style.width = `${sim.nitro}%`;
      drawMinimap();
    } finally {
      input.endFrame();
    }
  },
});

engine.setScene(scene);
engine.setCamera(camera);
engine.start();
