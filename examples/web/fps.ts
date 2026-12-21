import { StateMachine } from '@aether3d/ai';
import {
  AmbientLight,
  BloomPass,
  BoxGeometry,
  ChromaticAberrationPass,
  ColorGradingPass,
  DestructibleProp,
  DestructibleSystem,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  FootprintAndTrackSpawner,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Raycaster,
  SSAOPass,
  Scene,
  SharpenPass,
  SpotLight,
  SurfaceDecalSystem,
  ToneMappingPass,
  Vector3,
  VignettePass,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  VolumetricLightShaftPass,
  WeatherController,
  WebGL2Renderer,
  WorldWindField,
  analyzeSceneQuality,
  auditAssetQuality,
  evaluateWorldComposition,
  clamp,
  lerp,
  type VolumetricPresetId,
  type WeatherCondition,
} from '@aether3d/engine';
import { Profiler } from '@aether3d/profiler';
import { NavAgent } from '@aether3d/navigation';
import { ParticleEmitter } from '@aether3d/particles';
import { QUALITY_PROFILES, type QualityPresetId } from '@aether3d/rendering';
import { buildTacticalArena, type ExplosiveBarrel } from './fps/arena.js';
import { TacticalAudioEngine } from './fps/audio.js';
import {
  SOLDIER_ARCHETYPES,
  buildEnemySoldierRig,
  updateEnemySoldierAnimation,
  type HitZone,
  type SoldierArchetype,
  type SoldierRig,
} from './fps/character.js';
import { createTacticalMaterialPalette } from './fps/materials.js';
import {
  WEAPON_SPECS,
  buildTacticalWeaponViewmodel,
  type FireMode,
  type WeaponId,
} from './fps/rifle.js';

interface WeaponRuntimeState {
  mag: number;
  reserve: number;
  fireMode: FireMode;
}

interface TracerBolt {
  mesh: Mesh;
  velocity: Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

type SoldierAiState = 'advance' | 'engage' | 'reposition';

interface EnemyEntity {
  id: number;
  rig: SoldierRig;
  hp: number;
  maxHp: number;
  yaw: number;
  speed: number;
  alive: boolean;
  despawnTimer: number;
  fireTimer: number;
  burstRemaining: number;
  burstSpacing: number;
  strafeSign: number;
  strafeTimer: number;
  repathTimer: number;
  navAgent: NavAgent;
  fsm: StateMachine<{ dist: number; hasLos: boolean; dt: number }, SoldierAiState>;
}

// DOM Elements
const canvas = document.getElementById('fps-canvas') as HTMLCanvasElement;
const hudEl = document.getElementById('hud')!;
const menuOverlay = document.getElementById('menu-overlay')!;
const menuTitle = document.getElementById('menu-title')!;
const menuSubtitle = document.getElementById('menu-subtitle')!;
const btnDeploy = document.getElementById('btn-deploy') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;

const optSens = document.getElementById('opt-sens') as HTMLInputElement;
const optFov = document.getElementById('opt-fov') as HTMLInputElement;
const optQuality = document.getElementById('opt-quality') as HTMLSelectElement;
const optWeather = document.getElementById('opt-weather') as HTMLSelectElement;
const optAtmosphere = document.getElementById('opt-atmosphere') as HTMLSelectElement;
const optAudio = document.getElementById('opt-audio') as HTMLInputElement;
const valSens = document.getElementById('val-sens')!;
const valFov = document.getElementById('val-fov')!;

const crosshairEl = document.getElementById('crosshair')!;
const hitmarkerEl = document.getElementById('hitmarker')!;
const damageVignette = document.getElementById('damage-vignette')!;
const killFeedEl = document.getElementById('kill-feed')!;
const waveBannerEl = document.getElementById('wave-banner')!;
const bannerTitleEl = document.getElementById('banner-title')!;
const bannerSubEl = document.getElementById('banner-sub')!;

const waveTextEl = document.getElementById('wave-text')!;
const hostilesTextEl = document.getElementById('hostiles-text')!;
const postureBadgeEl = document.getElementById('posture-badge')!;
const compassHeadingEl = document.getElementById('compass-heading')!;
const perfTextEl = document.getElementById('perf-text')!;

const hpTextEl = document.getElementById('hp-text')!;
const hpFillEl = document.getElementById('hp-fill')!;
const armorTextEl = document.getElementById('armor-text')!;
const armorFillEl = document.getElementById('armor-fill')!;
const staminaTextEl = document.getElementById('stamina-text')!;
const staminaFillEl = document.getElementById('stamina-fill')!;

const weaponNameEl = document.getElementById('weapon-name')!;
const fireModeBadgeEl = document.getElementById('fire-mode-badge')!;
const magTextEl = document.getElementById('mag-text')!;
const reserveTextEl = document.getElementById('reserve-text')!;
const reloadWrapEl = document.getElementById('reload-bar-wrap')!;
const reloadFillEl = document.getElementById('reload-fill')!;
const scoreTextEl = document.getElementById('score-text')!;
const killsTextEl = document.getElementById('kills-text')!;
const bootErrorEl = document.getElementById('boot-error');

function showBootError(message: string): void {
  if (!bootErrorEl) return;
  bootErrorEl.classList.remove('hidden');
  bootErrorEl.textContent = `Startup Error: ${message}`;
}

window.addEventListener('error', (ev) => {
  showBootError(ev.message || 'Unexpected runtime error.');
});
window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev.reason instanceof Error ? ev.reason.message : String(ev.reason);
  showBootError(reason);
});

// Initialize Engine & Realistic 3D PBR + Shadow Pipeline
const engine = new Engine({ renderer: 'webgl2', antialias: true });
try {
  await engine.initialize(canvas);
} catch (err) {
  showBootError(err instanceof Error ? err.message : String(err));
  throw err;
}

const ssaoPass = new SSAOPass({ radius: 13, intensity: 0.48 });
const volFogPass = new VolumetricFogPass({
  quality: 'high',
  density: 0.0042,
  baseHeight: 2.0,
  heightFalloff: 0.16,
  layerDensity: 0.014,
  layerHeight: 1.5,
  anisotropy: 0.72,
  sunScatterStrength: 1.15,
  pointLightScatterStrength: 1.2,
  spotLightScatterStrength: 1.65,
  nearClearDistance: 0.92,
  maxDistance: 165,
  volumetricShadows: true,
  temporalReprojection: true,
  cloudShadows: true,
});
const bloomPass = new BloomPass({ threshold: 0.96, strength: 0.32, radius: 0.55 });
const volumetricPass = new VolumetricLightShaftPass({
  density: 0.62,
  weight: 0.036,
  decay: 0.93,
  exposure: 0.36,
  threshold: 0.78,
  colorTint: [1.0, 0.91, 0.75],
});
volumetricPass.enabled = false; // True 3D shadowed god rays now handled by VolumetricFogPass
const colorGradingPass = new ColorGradingPass({
  temperature: 0.035,
  tint: 0.0,
  lift: 0.0,
  gamma: 1.02,
  gain: 1.03,
  filmGrain: 0.008,
});
const toneMappingPass = new ToneMappingPass({
  mode: 'aces-filmic',
  exposure: 1.06,
  contrast: 1.07,
  saturation: 1.06,
});
const vignettePass = new VignettePass({ offset: 1.04, darkness: 0.22 });
const chromaticPass = new ChromaticAberrationPass({ intensity: 0 });
chromaticPass.enabled = false;
const fxaaPass = new FXAAPass();
const sharpenPass = new SharpenPass({ amount: 0.36 });
const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: Math.max(1, canvas.width || window.innerWidth),
  height: Math.max(1, canvas.height || window.innerHeight),
});
composer
  .addPass(ssaoPass)
  .addPass(volFogPass)
  .addPass(bloomPass)
  .addPass(volumetricPass)
  .addPass(colorGradingPass)
  .addPass(toneMappingPass)
  .addPass(vignettePass)
  .addPass(chromaticPass)
  .addPass(fxaaPass)
  .addPass(sharpenPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.backgroundColor = 0x8fb0d0; // Warm daylight sky with atmospheric horizon lift
scene.fogColor = 0xa2bdd6;
scene.fogDensity = 0.0046;
scene.skyAtmosphere = true;

let baseFov = Number(optFov.value) || 74;
const camera = new PerspectiveCamera(baseFov, 16 / 9, 0.04, 340);
scene.add(camera);
scene.activeCamera = camera;
engine.setScene(scene);
engine.setCamera(camera);

// Late-afternoon golden key sunlight + cool atmospheric sky bounce + compound floodlights
const ambientLight = new AmbientLight(0xd9e8fa, 0.2);
const hemiLight = new HemisphereLight(0xa8d0ff, 0x323029, 0.56);
const sunLight = new DirectionalLight(0xffe6bd, 2.95);
sunLight.position.set(28, 44, 24);
sunLight.lookAt(new Vector3(0, 0, 0));
sunLight.castShadow = true;
const bounceFillLight = new DirectionalLight(0x8eb8e8, 0.45);
bounceFillLight.position.set(-24, 18, -22);
bounceFillLight.lookAt(new Vector3(0, 0, 0));
const bunkerSpot = new SpotLight(0xffcb85, 6.8, 42, Math.PI * 0.28, 0.55);
bunkerSpot.position.set(25.5, 9.2, 25.5);
bunkerSpot.lookAt(new Vector3(4, 1.2, 4));
const catwalkSpot = new SpotLight(0x9ed2ff, 5.4, 38, Math.PI * 0.28, 0.5);
catwalkSpot.position.set(-25.5, 9.2, -25.5);
catwalkSpot.lookAt(new Vector3(-6, 1.4, -6));
scene.add(ambientLight, hemiLight, sunLight, bounceFillLight, bunkerSpot, catwalkSpot);

function applyShadowPreset(id: QualityPresetId): void {
  const profile = QUALITY_PROFILES[id];
  sunLight.setShadow({
    resolution: Math.min(2048, profile.shadowResolution),
    size: 68,
    cascades: profile.shadowCascades,
    bias: 0.0009,
  });
  ssaoPass.enabled = id === 'high' || id === 'ultra';
  volFogPass.enabled = true;
  const volQuality =
    id === 'low' || id === 'medium' || id === 'high' || id === 'ultra' || id === 'cinematic'
      ? id
      : 'high';
  volumetricCtrl?.setQuality(volQuality);
  bloomPass.enabled = id !== 'low';
  volumetricPass.enabled = false;
  colorGradingPass.enabled = id !== 'low';
  fxaaPass.enabled = id !== 'low';
  sharpenPass.enabled = id === 'high' || id === 'ultra';
}

// Universal Volumetric Rendering Controller (Raymarched Fog, Shadows, Light Cones & Volumes)
const volumetricCtrl = new VolumetricAtmosphereController({
  scene,
  pass: volFogPass,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  initialPreset: 'clear_atmosphere',
  quality: 'high',
});
volumetricCtrl.createDustVolume([0, 1.35, -2], [15, 1.9, 13], 0.022);
volumetricCtrl.createSmokeVolume([-16, 2.2, -16], 5.2, 0.042, 0x737b85);
volumetricCtrl.createGroundMist([16, 1.1, 15], 10, 2.2, 0.028);

applyShadowPreset('high');

// Reusable Engine-Wide Weather & Dynamic Surface Controller
const weather = new WeatherController({
  scene,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  maxParticles: 420,
  precipitationRadius: 28,
  initialTime: 'day',
  initialCondition: 'clear',
});
weather.setTransitionSpeed(3.0);
// Preserve verified late-afternoon golden key baseline with layered volumetric tactical haze
sunLight.position.set(28, 44, 24);
sunLight.lookAt(new Vector3(0, 0, 0));
scene.fogDensity = 0.0046;
scene.volumetricLighting.density = 0.0042;
scene.volumetricLighting.layerDensity = 0.012;
scene.volumetricLighting.sunScatterStrength = 1.15;
scene.volumetricLighting.spotLightScatterStrength = 1.55;
scene.volumetricLighting.nearClearDistance = 0.92;

const WEATHER_CYCLE: readonly WeatherCondition[] = ['clear', 'rain', 'thunderstorm', 'fog', 'snow'];
let weatherCycleIndex = 0;

const ATMOSPHERE_CYCLE: readonly VolumetricPresetId[] = [
  'clear_atmosphere',
  'morning_mist',
  'heavy_urban_fog',
  'industrial_smoke',
  'dusty_environment',
  'rainy_atmosphere',
  'night_fog',
  'cinematic_atmosphere',
];
let atmosphereCycleIndex = 0;

function setArenaWeather(condition: WeatherCondition, immediate = false): void {
  const time = condition === 'snow' ? 'dusk' : condition === 'fog' ? 'dawn' : 'day';
  weather.setWeather(condition, time, immediate);
  const vDensity =
    condition === 'fog'
      ? 0.018
      : condition === 'snow'
        ? 0.013
        : condition === 'clear'
          ? 0.0042
          : 0.011;
  scene.volumetricLighting.density = vDensity;
  volFogPass.density = vDensity;
  if (optWeather.value !== condition) optWeather.value = condition;
}

function setAtmospherePreset(presetId: VolumetricPresetId, immediate = false): void {
  volumetricCtrl.applyPreset(presetId, immediate);
  if (presetId === 'rainy_atmosphere' && weather.state.condition !== 'rain') {
    weather.setWeather('rain', 'day', immediate);
    optWeather.value = 'rain';
  }
  if (optAtmosphere.value !== presetId) optAtmosphere.value = presetId;
}

// Shared Materials, Tactical Arena, Rifle Viewmodel, & Audio
let mats: ReturnType<typeof createTacticalMaterialPalette>;
let audio: TacticalAudioEngine;
let arena: ReturnType<typeof buildTacticalArena>;
let viewmodel: ReturnType<typeof buildTacticalWeaponViewmodel>;
try {
  mats = createTacticalMaterialPalette();
  audio = new TacticalAudioEngine();
  arena = buildTacticalArena(scene, mats);
  viewmodel = buildTacticalWeaponViewmodel(scene, mats);
  camera.add(viewmodel.root);
} catch (err) {
  showBootError(err instanceof Error ? err.message : String(err));
  throw err;
}

// Reusable Physics-Debris Destruction System for Top Supply Crates
const destructibles = new DestructibleSystem(scene, { maxActiveShards: 72 });
const damagedCrateMat = new MeshStandardMaterial({
  color: 0x624d39,
  map: mats.woodCrate.map,
  normalMap: mats.woodCrate.normalMap,
  roughness: 0.94,
});
const crateLookup = new Map<Mesh, DestructibleProp>();
for (const cMesh of arena.destructibleCrates) {
  const dProp = destructibles.register({
    mesh: cMesh,
    maxHp: 45,
    materialKind: 'wood',
    lodDistanceCutoff: 85,
    damagedMaterial: damagedCrateMat,
    shardMaterial: mats.woodCrate,
    halfExtents: [0.62, 0.55, 0.62],
    floorY: 0.06,
  });
  crateLookup.set(cMesh, dProp);
}
const footprintDecals = new SurfaceDecalSystem(scene, { maxDecals: 36, defaultOffset: 0.01 });
const footprintSpawner = new FootprintAndTrackSpawner(footprintDecals, 1.3, 0x1d1b18);
const windField = new WorldWindField();
const windSample = new Vector3();
let simClockSeconds = 0;
const fpsProfiler = new Profiler(40);

// Particle Burst Pools (Non-teleporting impact sparks, blood mist, explosion clouds)
const impactPool = Array.from({ length: 5 }, () => {
  const e = new ParticleEmitter({
    maxParticles: 24,
    emissionRate: 0,
    loop: false,
    lifetime: [0.18, 0.38],
    speed: [2.2, 6.5],
    shape: 'cone',
    coneAngle: Math.PI * 0.32,
    gravity: [0, -11, 0],
    startSize: 0.14,
    endSize: 0.02,
    color: 0xe6e0d4,
    map: mats.particlePuff,
    opacity: 0.85,
  });
  e.playing = false;
  scene.add(e);
  return e;
});
let impactCursor = 0;

const bloodPool = Array.from({ length: 4 }, () => {
  const e = new ParticleEmitter({
    maxParticles: 22,
    emissionRate: 0,
    loop: false,
    lifetime: [0.16, 0.34],
    speed: [1.8, 5.2],
    shape: 'sphere',
    shapeRadius: 0.1,
    gravity: [0, -9, 0],
    startSize: 0.16,
    endSize: 0.03,
    color: 0xb91c1c,
    map: mats.particlePuff,
    opacity: 0.88,
  });
  e.playing = false;
  scene.add(e);
  return e;
});
let bloodCursor = 0;

const blastParticles = new ParticleEmitter({
  maxParticles: 90,
  emissionRate: 0,
  loop: false,
  lifetime: [0.45, 1.05],
  speed: [4.5, 14.0],
  shape: 'sphere',
  shapeRadius: 0.45,
  gravity: [0, 2.2, 0],
  drag: 1.8,
  startSize: 0.95,
  endSize: 2.1,
  color: 0xff8c2a,
  map: mats.particlePuff,
  opacity: 0.9,
});
blastParticles.playing = false;
scene.add(blastParticles);

const blastLight = new PointLight(0xff7b29, 0, 24);
blastLight.visible = false;
scene.add(blastLight);
let blastLightIntensity = 0;

// Muzzle propellant smoke wisps + atmospheric courtyard dust motes
const muzzleSmoke = new ParticleEmitter({
  maxParticles: 32,
  emissionRate: 0,
  loop: false,
  lifetime: [0.2, 0.42],
  speed: [0.6, 1.8],
  shape: 'sphere',
  shapeRadius: 0.035,
  gravity: [0, 1.2, 0],
  drag: 3.2,
  startSize: 0.055,
  endSize: 0.22,
  color: 0xd8dee6,
  map: mats.particlePuff,
  opacity: 0.22,
});
muzzleSmoke.playing = false;
scene.add(muzzleSmoke);

const dustMotes = new ParticleEmitter({
  maxParticles: 65,
  emissionRate: 14,
  loop: true,
  lifetime: [2.8, 5.4],
  speed: [0.12, 0.36],
  shape: 'sphere',
  shapeRadius: 18,
  gravity: [0.06, 0.08, -0.04],
  startSize: 0.065,
  endSize: 0.02,
  color: 0xfef3c7,
  map: mats.particlePuff,
  opacity: 0.26,
});
dustMotes.position.set(0, 2.2, 0);
scene.add(dustMotes);

// 3D Ballistic Tracer Bolt Pool
const tracerGeo = new BoxGeometry(0.018, 0.018, 1.45);
const playerTracerMat = new MeshBasicMaterial({ color: 0xffe484, alphaMode: 'blend', opacity: 0.9 });
const enemyTracerMat = new MeshBasicMaterial({ color: 0xff6247, alphaMode: 'blend', opacity: 0.88 });
const tracerPool: TracerBolt[] = Array.from({ length: 24 }, (_, idx) => {
  const mesh = new Mesh(tracerGeo, idx < 16 ? playerTracerMat : enemyTracerMat);
  mesh.visible = false;
  scene.add(mesh);
  return {
    mesh,
    velocity: new Vector3(),
    life: 0,
    maxLife: 0.25,
    active: false,
  };
});
let tracerCursor = 0;

// Persistent Surface-Aligned Bullet Crater & Blast Scorch Decal Pools via Aether3D SurfaceDecalSystem
const bulletDecalGeo = new PlaneGeometry(0.24, 0.24);
const bulletDecalSystem = new SurfaceDecalSystem(scene, { maxDecals: 40, defaultOffset: 0.008 });

const scorchDecalGeo = new PlaneGeometry(4.6, 4.6);
const scorchDecalSystem = new SurfaceDecalSystem(scene, { maxDecals: 8, defaultOffset: 0.024 });
const scorchUpNormal = new Vector3(0, 1, 0);
const scorchPoint = new Vector3();

function spawnImpactDecal(point: Vector3, normal: Vector3, rayDir: Vector3): void {
  bulletDecalSystem.spawnDecal({
    geometry: bulletDecalGeo,
    material: mats.bulletDecal,
    point,
    normal,
    rayDirection: rayDir,
    scale: 0.8 + Math.random() * 0.45,
    offset: 0.008,
    rollRadians: Math.random() * Math.PI * 2,
  });
}

function spawnBlastScorch(x: number, y: number, z: number): void {
  scorchDecalSystem.spawnDecal({
    geometry: scorchDecalGeo,
    material: mats.scorchDecal,
    point: scorchPoint.set(x, Math.max(0.02, y - 0.56), z),
    normal: scorchUpNormal,
    scale: 0.92 + Math.random() * 0.25,
    offset: 0.012,
    rollRadians: Math.random() * Math.PI * 2,
  });
}

function addVecScaled(dst: Vector3, dir: Vector3, scale: number): Vector3 {
  dst.x += dir.x * scale;
  dst.y += dir.y * scale;
  dst.z += dir.z * scale;
  return dst;
}

function spawnTracer(origin: Vector3, targetPoint: Vector3, speed: number, isEnemy: boolean): void {
  const startIdx = isEnemy ? 16 : 0;
  const span = isEnemy ? 8 : 16;
  const slot = tracerPool[startIdx + (tracerCursor % span)]!;
  tracerCursor++;
  const delta = targetPoint.clone().sub(origin);
  const dist = Math.max(0.5, delta.length());
  const dir = delta.divideScalar(dist);
  addVecScaled(slot.mesh.position.copy(origin), dir, 0.75);
  slot.mesh.lookAt(targetPoint);
  slot.velocity.copy(dir).multiplyScalar(speed);
  slot.maxLife = Math.min(0.45, Math.max(0.014, (dist - 0.65) / speed));
  slot.life = slot.maxLife;
  slot.active = true;
  slot.mesh.visible = true;
}

// Player & Combat State
const playerPos = new Vector3(0, 0, 22);
let playerVelY = 0;
let grounded = true;
let yaw = 0;
let pitch = 0;
let eyeHeight = 1.68;
let leanAmount = 0;
let mouseSensitivity = 1.0;

let hp = 100;
let armor = 60;
let stamina = 100;
let score = 0;
let kills = 0;
let wave = 0;
let nextWaveDelay = 0;
let bannerTimer = 0;
let hitmarkerTimer = 0;
let damageFlash = 0;
let screenShake = 0;
let chromaticPulse = 0;

let recoilCamPitch = 0;
let recoilCamYaw = 0;
let recoilGunZ = 0;
let recoilGunRotX = 0;

let activeWeapon: WeaponId = 'carbine';
const weaponStates: Record<WeaponId, WeaponRuntimeState> = {
  carbine: { mag: WEAPON_SPECS.carbine.magSize, reserve: WEAPON_SPECS.carbine.maxReserve, fireMode: 'AUTO' },
  dmr: { mag: WEAPON_SPECS.dmr.magSize, reserve: WEAPON_SPECS.dmr.maxReserve, fireMode: 'SEMI' },
};

let fireCooldown = 0;
let semiFireConsumed = false;
let reloading = false;
let reloadTimer = 0;
let reloadStagePlayed = 0;
let equipBlend = 1;
let adsBlend = 0;
let adsToggle = false;
let rmbHeld = false;
let lmbHeld = false;
let draggingLook = false;
let lastPointerX = 0;
let lastPointerY = 0;
let lookDeltaAccumX = 0;
let lookDeltaAccumY = 0;
let stepDistanceAccum = 0;

let paused = true;
let hasDeployed = false;
let gameOver = false;
let wasPointerLocked = false;
let elapsed = 0;
let enemyIdCounter = 1;

// Active Enemies & Fast Raycast Hitbox Lookup
const enemies: EnemyEntity[] = [];
const hitboxMap = new Map<Mesh, { enemy: EnemyEntity; zone: HitZone }>();
const barrelMap = new Map<Mesh, ExplosiveBarrel>();
for (const b of arena.barrels) barrelMap.set(b.mesh, b);

function pushKillFeed(text: string, isHeadshot: boolean): void {
  const div = document.createElement('div');
  div.className = `kill-entry${isHeadshot ? ' headshot' : ''}`;
  div.textContent = text;
  killFeedEl.prepend(div);
  while (killFeedEl.children.length > 4) {
    killFeedEl.lastElementChild?.remove();
  }
  window.setTimeout(() => div.remove(), 4200);
}

function showHitmarker(kind: 'normal' | 'headshot' | 'kill'): void {
  hitmarkerTimer = 0.16;
  hitmarkerEl.classList.remove('hidden', 'headshot', 'kill');
  if (kind === 'headshot') hitmarkerEl.classList.add('headshot');
  else if (kind === 'kill') hitmarkerEl.classList.add('kill');
}

function showWaveBanner(title: string, subtitle: string): void {
  bannerTitleEl.textContent = title;
  bannerSubEl.textContent = subtitle;
  waveBannerEl.classList.remove('hidden');
  bannerTimer = 3.0;
}

// Spawn Enemies with AI StateMachine & NavGrid Pathing
const losRaycaster = new Raycaster(new Vector3(), new Vector3(), 0.2, 120);
const tmpEnemyOrigin = new Vector3();
const tmpToPlayer = new Vector3();

function hasLineOfSight(from: Vector3, to: Vector3): boolean {
  const dir = tmpToPlayer.copy(to).sub(from);
  const dist = dir.length();
  if (dist < 0.3) return true;
  dir.divideScalar(dist);
  losRaycaster.set(from, dir);
  losRaycaster.far = dist - 0.15;
  const hits = losRaycaster.intersectObjects(arena.worldRaycastMeshes, false);
  return hits.length === 0;
}

function spawnSoldier(archetype: SoldierArchetype, spawnPos: Vector3): void {
  const stats = SOLDIER_ARCHETYPES[archetype];
  const rig = buildEnemySoldierRig(archetype, mats);
  rig.rootBone.position.copy(spawnPos);
  scene.add(rig.rootBone);

  const navAgent = new NavAgent({ speed: stats.speed, arrivalThreshold: 0.45 });
  navAgent.position.copy(spawnPos);

  const fsm = new StateMachine<{ dist: number; hasLos: boolean; dt: number }, SoldierAiState>();
  const entity: EnemyEntity = {
    id: enemyIdCounter++,
    rig,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    yaw: Math.atan2(playerPos.x - spawnPos.x, playerPos.z - spawnPos.z),
    speed: stats.speed,
    alive: true,
    despawnTimer: 0,
    fireTimer: 0.8 + Math.random() * 0.9,
    burstRemaining: 0,
    burstSpacing: 0,
    strafeSign: Math.random() < 0.5 ? -1 : 1,
    strafeTimer: 1.5 + Math.random() * 1.5,
    repathTimer: 0.1,
    navAgent,
    fsm,
  };

  for (const hb of rig.hitboxMeshes) {
    hitboxMap.set(hb.mesh, { enemy: entity, zone: hb.zone });
  }

  fsm
    .addState('advance', {
      onUpdate(ctx) {
        if (ctx.hasLos && ctx.dist <= stats.preferredRange + 3.0) {
          fsm.transitionTo('engage', ctx);
        }
      },
    })
    .addState('engage', {
      onUpdate(ctx) {
        if (!ctx.hasLos || ctx.dist > stats.preferredRange + 8.0) {
          fsm.transitionTo('advance', ctx);
          return;
        }
        if (archetype !== 'marksman' && ctx.dist < 4.5) {
          fsm.transitionTo('reposition', ctx);
        }
      },
    })
    .addState('reposition', {
      onUpdate(ctx) {
        if (ctx.dist > 8.5) {
          fsm.transitionTo('engage', ctx);
        }
      },
    });
  fsm.transitionTo('advance', { dist: 25, hasLos: false, dt: 0 });
  enemies.push(entity);
}

function clearEnemies(): void {
  for (const e of enemies) {
    for (const hb of e.rig.hitboxMeshes) hitboxMap.delete(hb.mesh);
    scene.remove(e.rig.rootBone);
    e.rig.dispose();
  }
  enemies.length = 0;
}

function spawnWave(waveNum: number): void {
  wave = waveNum;
  const count = Math.min(10, 3 + waveNum);
  for (let i = 0; i < count; i++) {
    let arch: SoldierArchetype = 'rifleman';
    if (waveNum >= 2 && i % 4 === 1) arch = 'breacher';
    if (waveNum >= 3 && i === count - 1) arch = 'heavy';
    if (waveNum >= 3 && i === 0) arch = 'marksman';

    const spawnAnchor =
      arch === 'marksman' && arena.sniperPerches.length > 0
        ? arena.sniperPerches[i % arena.sniperPerches.length]!
        : arena.spawnPoints[(i + waveNum * 2) % arena.spawnPoints.length]!;
    spawnSoldier(arch, spawnAnchor);
  }

  // Wave completion rewards between rounds
  if (waveNum > 1) {
    hp = Math.min(100, hp + 28);
    armor = Math.min(100, armor + 25);
    weaponStates.carbine.reserve = WEAPON_SPECS.carbine.maxReserve;
    weaponStates.dmr.reserve = WEAPON_SPECS.dmr.maxReserve;
  }

  showWaveBanner(`WAVE ${waveNum} · ENGAGEMENT`, `${count} Hostiles Deploying Across Compound`);
}

function resetOperation(): void {
  clearEnemies();
  playerPos.set(0, 0, 22);
  playerVelY = 0;
  grounded = true;
  yaw = 0;
  pitch = 0;
  leanAmount = 0;
  hp = 100;
  armor = 60;
  stamina = 100;
  score = 0;
  kills = 0;
  gameOver = false;
  reloading = false;
  reloadTimer = 0;
  activeWeapon = 'carbine';
  weaponStates.carbine = { mag: WEAPON_SPECS.carbine.magSize, reserve: WEAPON_SPECS.carbine.maxReserve, fireMode: 'AUTO' };
  weaponStates.dmr = { mag: WEAPON_SPECS.dmr.magSize, reserve: WEAPON_SPECS.dmr.maxReserve, fireMode: 'SEMI' };
  for (const b of arena.barrels) {
    b.exploded = false;
    b.hp = 55;
    b.mesh.visible = true;
  }
  bulletDecalSystem.clear();
  scorchDecalSystem.clear();
  destructibles.resetAll();
  btnRestart.classList.add('hidden');
  spawnWave(1);
}

// Damage Application & Fuel Barrel Explosions
function applyPlayerDamage(amount: number): void {
  if (gameOver) return;
  const absorbed = Math.min(armor, amount * 0.65);
  armor = Math.max(0, armor - absorbed);
  const remain = amount - absorbed;
  hp = Math.max(0, hp - remain);
  damageFlash = Math.min(1, damageFlash + 0.58);
  screenShake = Math.min(0.08, screenShake + 0.028);
  chromaticPulse = Math.max(chromaticPulse, 0.0028);

  if (hp <= 0) {
    gameOver = true;
    paused = true;
    document.exitPointerLock?.();
    menuTitle.textContent = 'KIA · OPERATION FAILED';
    menuSubtitle.textContent = `Survived to Wave ${wave} · Eliminations: ${kills} · Final Score: ${score}`;
    btnDeploy.classList.add('hidden');
    btnRestart.classList.remove('hidden');
    hudEl.classList.add('hidden');
    menuOverlay.classList.remove('hidden');
  }
}

function damageEnemy(
  enemy: EnemyEntity,
  rawDamage: number,
  zone: HitZone,
  dirX: number,
  dirZ: number,
  hitPoint: Vector3,
): void {
  if (!enemy.alive) return;
  const mult = zone === 'head' ? 2.5 : zone === 'torso' ? 1.0 : 0.75;
  const finalDmg = Math.round(rawDamage * mult);
  enemy.hp -= finalDmg;
  enemy.rig.staggerTimer = zone === 'head' ? 0.32 : 0.18;

  const blood = bloodPool[bloodCursor]!;
  bloodCursor = (bloodCursor + 1) % bloodPool.length;
  blood.position.copy(hitPoint);
  blood.lookAt(camera.position);
  blood.burst(zone === 'head' ? 16 : 9);

  if (enemy.hp <= 0) {
    enemy.alive = false;
    enemy.rig.deathDirX = dirX;
    enemy.rig.deathDirZ = dirZ;
    kills++;
    const bonus = SOLDIER_ARCHETYPES[enemy.rig.archetype].scoreValue + (zone === 'head' ? 100 : 0);
    score += bonus;
    showHitmarker(zone === 'head' ? 'headshot' : 'kill');
    audio.playHit(zone === 'head', true);
    pushKillFeed(
      `${SOLDIER_ARCHETYPES[enemy.rig.archetype].label} ELIMINATED +${bonus}${zone === 'head' ? ' [HEADSHOT]' : ''}`,
      zone === 'head',
    );
  } else {
    showHitmarker(zone === 'head' ? 'headshot' : 'normal');
    audio.playHit(zone === 'head', false);
  }
}

function detonateBarrel(barrel: ExplosiveBarrel): void {
  if (barrel.exploded) return;
  barrel.exploded = true;
  barrel.mesh.visible = false;
  audio.playExplosion();
  screenShake = Math.min(0.14, screenShake + 0.08);
  chromaticPulse = Math.max(chromaticPulse, 0.0042);

  const center = new Vector3(barrel.x, barrel.y + 0.4, barrel.z);
  spawnBlastScorch(barrel.x, barrel.y, barrel.z);
  blastParticles.position.copy(center);
  blastParticles.lookAt(camera.position);
  blastParticles.burst(42);
  volumetricCtrl.triggerExplosionVolume(center, {
    baseRadius: 1.9,
    maxRadius: 7.4,
    durationSeconds: 6.2,
    smokeDensity: 0.14,
  });
  windField.addBlastPulse(center, simClockSeconds, 24, 28);
  for (const [, crateProp] of crateLookup) {
    if (crateProp.shattered) continue;
    const dx = crateProp.mesh.position.x - barrel.x;
    const dz = crateProp.mesh.position.z - barrel.z;
    const cDist = Math.hypot(dx, dz);
    if (cDist < 7.0) {
      destructibles.damageProp(crateProp, Math.round(95 * (1 - cDist / 7.0)), center, camera.position);
    }
  }
  blastLight.position.copy(center);
  blastLight.visible = true;
  blastLightIntensity = 18;

  // AoE Splash Damage to Enemies, Player, & Chain-Reaction Barrels
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const dx = enemy.rig.rootBone.position.x - barrel.x;
    const dz = enemy.rig.rootBone.position.z - barrel.z;
    const dist = Math.hypot(dx, enemy.rig.rootBone.position.y - barrel.y, dz);
    if (dist < 7.8) {
      const dmg = Math.round(240 * (1 - dist / 7.8));
      damageEnemy(enemy, dmg, 'torso', dx, dz, enemy.rig.rootBone.position);
    }
  }
  const pDist = Math.hypot(playerPos.x - barrel.x, playerPos.z - barrel.z);
  if (pDist < 5.5) {
    applyPlayerDamage(Math.round(52 * (1 - pDist / 5.5)));
  }
  for (const other of arena.barrels) {
    if (!other.exploded && Math.hypot(other.x - barrel.x, other.z - barrel.z) < 5.2) {
      other.hp = 0;
      detonateBarrel(other);
    }
  }
}

// Player Ballistic Shooting
const shootRaycaster = new Raycaster(new Vector3(), new Vector3(), 0.1, 220);

function startReload(): void {
  const st = weaponStates[activeWeapon];
  const spec = WEAPON_SPECS[activeWeapon];
  if (reloading || st.mag >= spec.magSize || st.reserve <= 0) return;
  reloading = true;
  reloadTimer = 0;
  reloadStagePlayed = 0;
  audio.playReloadStage('mag_out');
}

function firePlayerWeapon(movingSpeedRatio: number, crouching: boolean): void {
  const st = weaponStates[activeWeapon];
  const spec = WEAPON_SPECS[activeWeapon];
  if (reloading) return;
  if (st.mag <= 0) {
    audio.playDryFire();
    fireCooldown = 0.22;
    if (st.reserve > 0) startReload();
    return;
  }

  st.mag--;
  fireCooldown = 60 / spec.rpm;
  audio.playPlayerShot(activeWeapon);
  viewmodel.triggerFireEffect(activeWeapon);

  // Recoil Kick
  const adsFactor = lerp(1.0, 0.56, adsBlend);
  recoilCamPitch = Math.min(0.18, recoilCamPitch + spec.recoilPitchRad * adsFactor);
  recoilCamYaw += (Math.random() - 0.5) * spec.recoilYawJitter * adsFactor;
  recoilGunZ = spec.recoilKickZ;
  recoilGunRotX = 0.08;
  screenShake = Math.min(0.05, screenShake + 0.008);

  // Exact world transforms right before Raycaster test
  scene.updateWorldMatrix(true);

  const postureFactor = crouching ? 0.68 : 1.0;
  const spread =
    lerp(spec.hipSpreadRad, spec.adsSpreadRad, adsBlend) * postureFactor +
    movingSpeedRatio * (1 - adsBlend * 0.7) * 0.015;

  shootRaycaster.setFromCamera(
    (Math.random() - 0.5) * spread * 2.2,
    (Math.random() - 0.5) * spread * 2.2,
    camera,
  );

  // Collect active meshes to test: World Cover + Barrels + Live Soldier Hitboxes
  const candidates: Mesh[] = [...arena.worldRaycastMeshes];
  for (const b of arena.barrels) {
    if (!b.exploded) candidates.push(b.mesh);
  }
  for (const e of enemies) {
    if (e.alive) {
      for (const hb of e.rig.hitboxMeshes) candidates.push(hb.mesh);
    }
  }

  const hits = shootRaycaster.intersectObjects(candidates, false);
  const m = viewmodel.muzzlePoint.worldMatrix.elements;
  const muzzleOrigin = new Vector3(m[12]!, m[13]!, m[14]!);
  addVecScaled(muzzleSmoke.position.copy(muzzleOrigin), shootRaycaster.ray.direction, 0.22);
  muzzleSmoke.lookAt(camera.position);
  muzzleSmoke.burst(5);

  if (hits.length === 0) {
    const farPoint = addVecScaled(
      shootRaycaster.ray.origin.clone(),
      shootRaycaster.ray.direction,
      95,
    );
    spawnTracer(muzzleOrigin, farPoint, 195, false);
    return;
  }

  const first = hits[0]!;
  spawnTracer(muzzleOrigin, first.point, 195, false);

  const hitMesh = first.object as Mesh;
  const barrelHit = barrelMap.get(hitMesh);
  if (barrelHit && !barrelHit.exploded) {
    barrelHit.hp -= spec.damage;
    const spark = impactPool[impactCursor]!;
    impactCursor = (impactCursor + 1) % impactPool.length;
    spark.position.copy(first.point);
    spark.lookAt(camera.position);
    spark.burst(12);
    if (barrelHit.hp <= 0) detonateBarrel(barrelHit);
    return;
  }

  const enemyHit = hitboxMap.get(hitMesh);
  if (enemyHit && enemyHit.enemy.alive) {
    damageEnemy(
      enemyHit.enemy,
      spec.damage,
      enemyHit.zone,
      shootRaycaster.ray.direction.x,
      shootRaycaster.ray.direction.z,
      first.point,
    );
    return;
  }

  const crateProp = crateLookup.get(hitMesh);
  if (crateProp && !crateProp.shattered) {
    destructibles.damageProp(crateProp, spec.damage, first.point, camera.position);
  }

  // World Cover Concrete/Metal Spark Burst & Normal-Aligned Bullet Crater Decal
  const hitNormal = first.normal ?? shootRaycaster.ray.direction.clone().negate();
  spawnImpactDecal(first.point, hitNormal, shootRaycaster.ray.direction);
  const spark = impactPool[impactCursor]!;
  impactCursor = (impactCursor + 1) % impactPool.length;
  spark.position.copy(first.point);
  spark.lookAt(camera.position);
  spark.burst(10);
}

// Input Bindings (Keyboard + Pointer Lock + Drag Look Fallback + ADS)
const keys = new Set<string>();

function requestLockSafely(): void {
  try {
    const maybePromise = canvas.requestPointerLock?.() as unknown as Promise<void> | undefined;
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch(() => {});
    }
  } catch {
    // Allow drag fallback when pointer lock is unavailable
  }
}

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Escape' && !gameOver) {
    paused = !paused;
    if (paused) {
      document.exitPointerLock?.();
      menuOverlay.classList.remove('hidden');
      hudEl.classList.add('hidden');
      btnDeploy.classList.remove('hidden');
      btnRestart.classList.remove('hidden');
      btnDeploy.textContent = 'RESUME OPERATION';
    } else {
      menuOverlay.classList.add('hidden');
      hudEl.classList.remove('hidden');
      requestLockSafely();
    }
    return;
  }
  if (paused || gameOver) return;

  if (e.code === 'KeyR' && !e.repeat) startReload();
  if (e.code === 'KeyV' && !e.repeat) adsToggle = !adsToggle;
  if (e.code === 'KeyB' && !e.repeat) {
    const spec = WEAPON_SPECS[activeWeapon];
    if (spec.allowAuto) {
      weaponStates[activeWeapon].fireMode =
        weaponStates[activeWeapon].fireMode === 'AUTO' ? 'SEMI' : 'AUTO';
    }
  }
  if (e.code === 'KeyT' && !e.repeat) {
    weatherCycleIndex = (weatherCycleIndex + 1) % WEATHER_CYCLE.length;
    setArenaWeather(WEATHER_CYCLE[weatherCycleIndex]!);
  }
  if (e.code === 'KeyG' && !e.repeat) {
    atmosphereCycleIndex = (atmosphereCycleIndex + 1) % ATMOSPHERE_CYCLE.length;
    setAtmospherePreset(ATMOSPHERE_CYCLE[atmosphereCycleIndex]!);
  }
  if (e.code === 'Digit1' && activeWeapon !== 'carbine') {
    activeWeapon = 'carbine';
    reloading = false;
    equipBlend = 0;
  }
  if (e.code === 'Digit2' && activeWeapon !== 'dmr') {
    activeWeapon = 'dmr';
    reloading = false;
    equipBlend = 0;
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('mousedown', (e) => {
  if (paused || gameOver) return;
  audio.unlock();
  if (document.pointerLockElement !== canvas) {
    requestLockSafely();
  }
  if (e.button === 0) {
    lmbHeld = true;
    semiFireConsumed = false;
    draggingLook = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  } else if (e.button === 2) {
    rmbHeld = true;
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    lmbHeld = false;
    draggingLook = false;
  } else if (e.button === 2) {
    rmbHeld = false;
  }
});

window.addEventListener('mousemove', (e) => {
  if (paused || gameOver) return;
  let dx = 0;
  let dy = 0;
  if (document.pointerLockElement === canvas) {
    dx = e.movementX;
    dy = e.movementY;
  } else if (draggingLook) {
    dx = e.clientX - lastPointerX;
    dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  } else {
    return;
  }

  const sensScale = 0.0021 * mouseSensitivity * lerp(1.0, 0.52, adsBlend);
  yaw -= dx * sensScale;
  pitch = clamp(pitch - dy * sensScale, -1.42, 1.42);
  lookDeltaAccumX += dx;
  lookDeltaAccumY += dy;
});

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (wasPointerLocked && !locked && !paused && !gameOver) {
    paused = true;
    menuOverlay.classList.remove('hidden');
    hudEl.classList.add('hidden');
    btnDeploy.textContent = 'RESUME OPERATION';
    btnRestart.classList.remove('hidden');
  }
  wasPointerLocked = locked;
});

// Menu Controls
optSens.addEventListener('input', () => {
  mouseSensitivity = Number(optSens.value);
  valSens.textContent = `${mouseSensitivity.toFixed(2)}x`;
});
optFov.addEventListener('input', () => {
  baseFov = Number(optFov.value);
  valFov.textContent = `${baseFov}°`;
});
optQuality.addEventListener('change', () => {
  applyShadowPreset(optQuality.value as QualityPresetId);
});
optWeather.addEventListener('change', () => {
  setArenaWeather(optWeather.value as WeatherCondition);
});
optAtmosphere.addEventListener('change', () => {
  setAtmospherePreset(optAtmosphere.value as VolumetricPresetId);
});
optAudio.addEventListener('change', () => {
  audio.muted = !optAudio.checked;
});

btnDeploy.addEventListener('click', () => {
  try {
    audio.unlock();
    if (wave === 0 || gameOver) resetOperation();
    hasDeployed = true;
    paused = false;
    menuOverlay.classList.add('hidden');
    hudEl.classList.remove('hidden');
    btnDeploy.textContent = 'RESUME OPERATION';
    btnRestart.classList.remove('hidden');
    requestLockSafely();
  } catch (err) {
    showBootError(err instanceof Error ? err.message : String(err));
  }
});

btnRestart.addEventListener('click', () => {
  try {
    audio.unlock();
    resetOperation();
    hasDeployed = true;
    paused = false;
    btnDeploy.classList.remove('hidden');
    btnDeploy.textContent = 'RESUME OPERATION';
    menuOverlay.classList.add('hidden');
    hudEl.classList.remove('hidden');
    requestLockSafely();
  } catch (err) {
    showBootError(err instanceof Error ? err.message : String(err));
  }
});

// Resize Handler
function handleResize(): void {
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  engine.resize(Math.max(1, window.innerWidth * pr), Math.max(1, window.innerHeight * pr));
}
window.addEventListener('resize', handleResize);
handleResize();

// Initial Briefing World Look (before clicking Deploy)
resetOperation();
paused = true;
hudEl.classList.add('hidden');
menuOverlay.classList.remove('hidden');
btnDeploy.textContent = 'DEPLOY TO OPERATION';
btnRestart.classList.add('hidden');

// Reusable scratch vectors for frame loop
const camEuler = new Euler(0, 0, 0, 'YXZ');
const fwdVec = new Vector3();
const rightVec = new Vector3();
let fpsSmooth = 60;

engine.systems.add({
  id: 'vanguard-zero-tick',
  update(_world, rawDt) {
    const dt = Math.min(rawDt, 0.05);
    if (dt > 0) fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.08);
    elapsed += dt;

    // Gentle orbital preview behind cover while awaiting initial deployment
    if (paused && !hasDeployed && !gameOver) {
      viewmodel.root.visible = false;
      arena.update(elapsed);
      dustMotes.update(dt);
      volumetricCtrl.update(dt);
      const a = elapsed * 0.12;
      camera.position.set(Math.sin(a) * 18, 4.5, Math.cos(a) * 20);
      camera.lookAt(new Vector3(0, 1.4, -4));
      for (const e of enemies) {
        updateEnemySoldierAnimation(
          e.rig,
          dt,
          e.rig.rootBone.position.x,
          e.rig.rootBone.position.y,
          e.rig.rootBone.position.z,
          e.yaw,
          0,
          camera.position,
          true,
          elapsed,
        );
      }
      scene.updateWorldMatrix(true);
      return;
    }
    if (paused) return;
    fpsProfiler.beginFrame();
    simClockSeconds = elapsed;
    windField.sampleAt(playerPos, simClockSeconds, windSample);
    viewmodel.root.visible = true;
    arena.update(elapsed, playerPos);
    weather.update(dt, playerPos);
    volumetricCtrl.update(dt);
    destructibles.update(dt);

    // Update FX pools regardless
    for (const e of impactPool) e.update(dt);
    for (const b of bloodPool) b.update(dt);
    blastParticles.lookAt(camera.position);
    blastParticles.update(dt);
    muzzleSmoke.lookAt(camera.position);
    muzzleSmoke.update(dt);
    dustMotes.lookAt(camera.position);
    dustMotes.update(dt);
    if (blastLightIntensity > 0) {
      blastLightIntensity = Math.max(0, blastLightIntensity - dt * 36);
      blastLight.intensity = blastLightIntensity;
      if (blastLightIntensity === 0) blastLight.visible = false;
    }
    for (const t of tracerPool) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        addVecScaled(t.mesh.position, t.velocity, dt);
      }
    }

    // Player Movement, Sprint, Crouch, Lean, Gravity
    const crouching = keys.has('KeyC') || keys.has('ControlLeft');
    const wantSprint = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !crouching && !rmbHeld && !adsToggle;
    const isMovingKeys = keys.has('KeyW') || keys.has('KeyS') || keys.has('KeyA') || keys.has('KeyD');
    const sprinting = wantSprint && stamina > 5 && isMovingKeys;

    if (sprinting) stamina = Math.max(0, stamina - dt * 24);
    else stamina = Math.min(100, stamina + dt * 18);

    const leanTarget = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    leanAmount = lerp(leanAmount, leanTarget, Math.min(1, dt * 12));

    let fIn = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    let rIn = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (fIn !== 0 && rIn !== 0) {
      fIn *= Math.SQRT1_2;
      rIn *= Math.SQRT1_2;
    }

    const totalYaw = yaw + recoilCamYaw;
    fwdVec.set(-Math.sin(totalYaw), 0, -Math.cos(totalYaw)).normalize();
    rightVec.set(Math.cos(totalYaw), 0, -Math.sin(totalYaw)).normalize();

    const moveSpeed = sprinting ? 7.4 : crouching ? 2.8 : adsBlend > 0.35 ? 3.2 : 5.0;
    addVecScaled(playerPos, fwdVec, fIn * moveSpeed * dt);
    addVecScaled(playerPos, rightVec, rIn * moveSpeed * dt);

    arena.resolveHorizontal(playerPos, playerPos.y, 0.45);

    if (keys.has('Space') && grounded && !crouching) {
      playerVelY = 6.2;
      grounded = false;
    }
    playerVelY -= 17.5 * dt;
    playerPos.y += playerVelY * dt;
    const floorY = arena.groundHeightAt(playerPos.x, playerPos.z, playerPos.y);
    if (playerPos.y <= floorY) {
      playerPos.y = floorY;
      playerVelY = 0;
      grounded = true;
    } else {
      grounded = false;
    }

    const targetEyeY = crouching ? 1.08 : 1.68;
    eyeHeight = lerp(eyeHeight, targetEyeY, Math.min(1, dt * 11));

    const speedRatio = clamp(Math.hypot(fIn, rIn) * (sprinting ? 1.35 : crouching ? 0.6 : 1.0), 0, 1.4);
    if (grounded && speedRatio > 0.15) {
      footprintSpawner.update(playerPos, totalYaw, grounded);
      stepDistanceAccum += speedRatio * dt;
      const cadence = sprinting ? 0.34 : 0.48;
      if (stepDistanceAccum >= cadence) {
        stepDistanceAccum = 0;
        audio.playFootstep(sprinting);
      }
    }

    // ADS Zoom + Camera FOV & Transform
    const aiming = (rmbHeld || adsToggle) && !reloading && !sprinting;
    adsBlend = lerp(adsBlend, aiming ? 1 : 0, Math.min(1, dt * 13));
    equipBlend = Math.min(1, equipBlend + dt * 4.5);

    // Recoil & Screen Shake Decay
    recoilCamPitch = lerp(recoilCamPitch, 0, Math.min(1, dt * 11));
    recoilCamYaw = lerp(recoilCamYaw, 0, Math.min(1, dt * 12));
    recoilGunZ = lerp(recoilGunZ, 0, Math.min(1, dt * 16));
    recoilGunRotX = lerp(recoilGunRotX, 0, Math.min(1, dt * 14));
    screenShake = Math.max(0, screenShake - dt * 0.25);
    if (chromaticPulse > 0) {
      chromaticPulse = Math.max(0, chromaticPulse - dt * 0.011);
      chromaticPass.intensity = chromaticPulse;
      chromaticPass.enabled = chromaticPulse > 0.00015;
    }

    const shakeX = (Math.random() - 0.5) * screenShake;
    const shakeY = (Math.random() - 0.5) * screenShake;
    const headBobY =
      grounded && speedRatio > 0.1
        ? Math.abs(Math.sin(elapsed * (sprinting ? 11.5 : 8.2))) *
          speedRatio *
          (sprinting ? 0.036 : 0.018) *
          (1 - adsBlend * 0.85)
        : 0;

    const spec = WEAPON_SPECS[activeWeapon];
    camera.fov = lerp(baseFov, spec.adsFov, adsBlend);
    volFogPass.nearClearDistance = lerp(0.92, 3.6, adsBlend);
    camera.updateProjectionMatrix();

    camera.position.set(
      playerPos.x + rightVec.x * (leanAmount * 0.32),
      playerPos.y + eyeHeight + headBobY,
      playerPos.z + rightVec.z * (leanAmount * 0.32),
    );
    camEuler.set(
      clamp(pitch + recoilCamPitch + shakeY, -1.46, 1.46),
      yaw + recoilCamYaw + shakeX,
      -leanAmount * 0.11,
      'YXZ',
    );
    camera.rotation.setFromEuler(camEuler);

    // Weapon Fire & Animated Tactical Reload
    if (reloading) {
      reloadTimer += dt;
      const prog = reloadTimer / spec.reloadSec;
      if (prog > 0.42 && reloadStagePlayed < 1) {
        reloadStagePlayed = 1;
        audio.playReloadStage('mag_in');
      }
      if (prog > 0.78 && reloadStagePlayed < 2) {
        reloadStagePlayed = 2;
        audio.playReloadStage('bolt_release');
      }
      if (reloadTimer >= spec.reloadSec) {
        reloading = false;
        const st = weaponStates[activeWeapon];
        const needed = spec.magSize - st.mag;
        const take = Math.min(needed, st.reserve);
        st.mag += take;
        st.reserve -= take;
      }
    }

    fireCooldown = Math.max(0, fireCooldown - dt);
    const wantsFire = lmbHeld || keys.has('KeyF');
    const st = weaponStates[activeWeapon];
    if (wantsFire && fireCooldown <= 0 && !sprinting) {
      if (st.fireMode === 'AUTO' || !semiFireConsumed) {
        firePlayerWeapon(speedRatio, crouching);
        if (st.fireMode === 'SEMI') semiFireConsumed = true;
      }
    }

    viewmodel.update(dt, {
      weaponId: activeWeapon,
      adsBlend,
      moveSpeedRatio: speedRatio,
      sprinting,
      reloading,
      reloadProgress: reloading ? reloadTimer / spec.reloadSec : 0,
      equipBlend,
      emptyMag: st.mag === 0,
      lookDeltaX: lookDeltaAccumX,
      lookDeltaY: lookDeltaAccumY,
      elapsed,
      recoilOffsetZ: recoilGunZ,
      recoilRotX: recoilGunRotX,
    });
    lookDeltaAccumX = 0;
    lookDeltaAccumY = 0;

    // Update World Matrices Once Before Enemy AI LOS & Skeletal Updates
    scene.updateWorldMatrix(true);

    // Update All Enemy Soldiers (NavGrid Pathfinding + StateMachine + Two-Bone IK + Combat Fire)
    const playerEye = camera.position;
    let aliveCount = 0;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i]!;
      const ePos = enemy.rig.rootBone.position;

      if (!enemy.alive) {
        updateEnemySoldierAnimation(
          enemy.rig,
          dt,
          ePos.x,
          ePos.y,
          ePos.z,
          enemy.yaw,
          0,
          playerEye,
          false,
          elapsed,
        );
        enemy.despawnTimer += dt;
        if (enemy.despawnTimer > 3.6) {
          for (const hb of enemy.rig.hitboxMeshes) hitboxMap.delete(hb.mesh);
          scene.remove(enemy.rig.rootBone);
          enemy.rig.dispose();
          enemies.splice(i, 1);
        }
        continue;
      }

      aliveCount++;
      const stats = SOLDIER_ARCHETYPES[enemy.rig.archetype];
      const dist = Math.hypot(playerPos.x - ePos.x, playerPos.z - ePos.z);

      tmpEnemyOrigin.set(ePos.x, ePos.y + 1.48, ePos.z);
      const hasLos = hasLineOfSight(tmpEnemyOrigin, playerEye);

      enemy.fsm.update({ dist, hasLos, dt }, dt);

      let moveSpeed = 0;
      const isPerched = ePos.y > 1.5;

      if (!isPerched && enemy.fsm.currentState === 'advance') {
        enemy.repathTimer -= dt;
        if (enemy.repathTimer <= 0) {
          enemy.repathTimer = 0.55;
          const startCell = arena.findNearestWalkable(ePos);
          const goalCell = arena.findNearestWalkable(playerPos);
          const path = arena.navGrid.findPath(startCell, goalCell);
          if (path && path.length > 0) enemy.navAgent.setPath(path);
        }
        enemy.navAgent.position.set(ePos.x, 0, ePos.z);
        enemy.navAgent.update(dt);
        const dx = enemy.navAgent.position.x - ePos.x;
        const dz = enemy.navAgent.position.z - ePos.z;
        moveSpeed = Math.hypot(dx, dz) / Math.max(1e-4, dt);
        ePos.x = enemy.navAgent.position.x;
        ePos.z = enemy.navAgent.position.z;
        arena.resolveHorizontal(ePos, ePos.y, 0.42);
      } else if (!isPerched && enemy.fsm.currentState === 'engage') {
        // Lateral combat strafe while keeping sights locked on player
        enemy.strafeTimer -= dt;
        if (enemy.strafeTimer <= 0) {
          enemy.strafeTimer = 1.1 + Math.random() * 1.4;
          enemy.strafeSign *= -1;
        }
        const toPlayerX = (playerPos.x - ePos.x) / Math.max(0.5, dist);
        const toPlayerZ = (playerPos.z - ePos.z) / Math.max(0.5, dist);
        const perpX = -toPlayerZ * enemy.strafeSign;
        const perpZ = toPlayerX * enemy.strafeSign;
        const sSpeed = stats.speed * 0.55;
        ePos.x += perpX * sSpeed * dt;
        ePos.z += perpZ * sSpeed * dt;
        arena.resolveHorizontal(ePos, ePos.y, 0.42);
        moveSpeed = sSpeed;
      } else if (!isPerched && enemy.fsm.currentState === 'reposition') {
        const awayX = (ePos.x - playerPos.x) / Math.max(0.5, dist);
        const awayZ = (ePos.z - playerPos.z) / Math.max(0.5, dist);
        const rSpeed = stats.speed * 0.8;
        ePos.x += awayX * rSpeed * dt;
        ePos.z += awayZ * rSpeed * dt;
        arena.resolveHorizontal(ePos, ePos.y, 0.42);
        moveSpeed = rSpeed;
      }

      // Smooth yaw tracking toward player
      const targetYaw = Math.atan2(playerPos.x - ePos.x, playerPos.z - ePos.z);
      let dYaw = targetYaw - enemy.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      enemy.yaw += dYaw * Math.min(1, dt * 8.5);

      updateEnemySoldierAnimation(
        enemy.rig,
        dt,
        ePos.x,
        ePos.y,
        ePos.z,
        enemy.yaw,
        moveSpeed,
        playerEye,
        true,
        elapsed,
      );

      // Combat Firing & Muzzle Flash + Enemy Tracer
      if (hasLos && dist < 44) {
        if (enemy.burstRemaining > 0) {
          enemy.burstSpacing -= dt;
          if (enemy.burstSpacing <= 0) {
            enemy.burstRemaining--;
            enemy.burstSpacing = enemy.rig.archetype === 'heavy' ? 0.14 : 0.17;
            enemy.rig.flashTimer = 0.055;
            enemy.rig.muzzleFlash.visible = true;
            enemy.rig.recoilKick = 1.0;
            audio.playEnemyShot(dist);

            const mEl = enemy.rig.muzzleFlash.worldMatrix.elements;
            const eMuzzle = new Vector3(mEl[12]!, mEl[13]!, mEl[14]!);
            const jitter = new Vector3(
              (Math.random() - 0.5) * (0.4 + speedRatio * 0.45),
              (Math.random() - 0.5) * 0.35 - 0.15,
              (Math.random() - 0.5) * (0.4 + speedRatio * 0.45),
            );
            const aimSpot = playerEye.clone().add(jitter);
            spawnTracer(eMuzzle, aimSpot, 115, true);

            // Accuracy scales down when player is moving/crouching/far away
            const hitChance =
              clamp(0.58 - dist * 0.011 - speedRatio * 0.16 - (crouching ? 0.08 : 0), 0.12, 0.55);
            if (Math.random() < hitChance) {
              applyPlayerDamage(stats.damage);
            }
          }
        } else {
          enemy.fireTimer -= dt;
          if (enemy.fireTimer <= 0) {
            enemy.burstRemaining = stats.burstCount;
            enemy.burstSpacing = 0;
            enemy.fireTimer = stats.fireInterval + Math.random() * 0.55;
          }
        }
      }
    }

    // Wave Escalation Check
    if (aliveCount === 0) {
      nextWaveDelay += dt;
      if (nextWaveDelay >= 2.2) {
        nextWaveDelay = 0;
        spawnWave(wave + 1);
      }
    } else {
      nextWaveDelay = 0;
    }

    // Update UI Readouts
    if (hitmarkerTimer > 0) {
      hitmarkerTimer = Math.max(0, hitmarkerTimer - dt);
      if (hitmarkerTimer === 0) hitmarkerEl.classList.add('hidden');
    }
    if (bannerTimer > 0) {
      bannerTimer = Math.max(0, bannerTimer - dt);
      if (bannerTimer === 0) waveBannerEl.classList.add('hidden');
    }
    damageFlash = Math.max(0, damageFlash - dt * 2.2);
    damageVignette.style.opacity = String(
      Math.max(damageFlash, hp < 30 ? (0.35 + Math.sin(elapsed * 5) * 0.15) * (1 - hp / 30) : 0),
    );

    // Crosshair dynamically tracks movement + recoil + ADS fade-out
    const crosshairPx = Math.round(9 + speedRatio * 12 + recoilGunZ * 260 + (crouching ? -3 : 0));
    crosshairEl.style.setProperty('--spread', `${Math.max(5, crosshairPx)}px`);
    crosshairEl.style.opacity = String(clamp(1 - adsBlend * 1.15, 0, 1));

    waveTextEl.textContent = `WAVE ${wave} · ENGAGEMENT`;
    hostilesTextEl.textContent = `Hostiles Remaining: ${aliveCount}`;
    const deg = ((((-yaw * 180) / Math.PI) % 360) + 360) % 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const cardinal = dirs[Math.round(deg / 45) % 8]!;
    compassHeadingEl.textContent = `${String(Math.round(deg)).padStart(3, '0')}° ${cardinal}`;
    postureBadgeEl.textContent =
      Math.abs(leanAmount) > 0.25
        ? leanAmount < 0
          ? 'LEAN L'
          : 'LEAN R'
        : crouching
          ? 'CROUCH'
          : sprinting
            ? 'SPRINT'
            : 'STAND';
    perfTextEl.textContent = `${Math.round(fpsSmooth)} FPS`;

    hpTextEl.textContent = String(Math.ceil(hp));
    hpFillEl.style.width = `${clamp(hp, 0, 100)}%`;
    armorTextEl.textContent = String(Math.ceil(armor));
    armorFillEl.style.width = `${clamp(armor, 0, 100)}%`;
    staminaTextEl.textContent = `${Math.round(stamina)}%`;
    staminaFillEl.style.width = `${clamp(stamina, 0, 100)}%`;

    weaponNameEl.textContent = spec.name;
    fireModeBadgeEl.textContent = st.fireMode;
    magTextEl.textContent = String(st.mag);
    magTextEl.classList.toggle('low', st.mag <= Math.ceil(spec.magSize * 0.25));
    reserveTextEl.textContent = String(st.reserve);
    reloadWrapEl.classList.toggle('hidden', !reloading);
    if (reloading) {
      reloadFillEl.style.width = `${Math.min(100, (reloadTimer / spec.reloadSec) * 100)}%`;
    }
    scoreTextEl.textContent = String(score);
    killsTextEl.textContent = String(kills);

    const glr = engine.getRenderer() as WebGL2Renderer | null;
    if (glr) {
      fpsProfiler.recordResourceMetrics({
        drawCalls: glr.info.drawCalls,
        triangles: Math.round(glr.info.triangles),
        culledMeshes: glr.info.culledMeshes,
        instancedDrawCalls: glr.info.instancedDrawCalls,
        textures: glr.info.textures,
        geometries: glr.info.geometries,
      });
    }
    fpsProfiler.endFrame();
  },
});

engine.start();

(window as unknown as Record<string, unknown>).__FPS_DIAG__ = {
  setWeather: (c: WeatherCondition) => setArenaWeather(c, true),
  setAtmosphere: (p: VolumetricPresetId) => setAtmospherePreset(p, true),
  setQuality: (q: QualityPresetId) => applyShadowPreset(q),
  analyzeScene: () => analyzeSceneQuality(scene),
  evaluateComposition: () => evaluateWorldComposition(scene, camera),
  auditAssets: () => auditAssetQuality(scene),
  getStats: () => ({
    weather: weather.state,
    volumetric: volumetricCtrl.getStats(),
    lodCount: arena.lodGroups.length,
    destructibleCrates: destructibles.propCount,
    shards: destructibles.shardCount,
    footprints: footprintSpawner.count,
    windSpeed: Math.hypot(windSample.x, windSample.z),
    budget: fpsProfiler.evaluateFrameBudget(33.3),
    info: (engine.getRenderer() as WebGL2Renderer | null)?.info,
  }),
};
