import { StateMachine } from '@aether3d/ai';
import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  DirectionalLight,
  Engine,
  Euler,
  HemisphereLight,
  InputManager,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Raycaster,
  Scene,
  SceneNode,
  SphereGeometry,
  Vector3,
  clamp,
  lerp,
} from '@aether3d/engine';
import { Inventory, ItemRegistry, type SerializedInventory } from '@aether3d/inventory';
import { NavAgent, NavGrid } from '@aether3d/navigation';
import { ParticleEmitter } from '@aether3d/particles';
import { Profiler } from '@aether3d/profiler';
import { QuestRegistry, QuestTracker, type SerializedQuestState } from '@aether3d/quests';
import { QUALITY_PROFILES, type QualityPresetId } from '@aether3d/rendering';
import { LocalStorageSaveStorage, SaveManager } from '@aether3d/save';
import { SurvivalStats } from '@aether3d/survival';
import { Heightmap, Noise2D, TerrainChunk } from '@aether3d/terrain';
import { generateNoiseTexture, generateNormalMapFromHeight, generateStoneTexture } from '@aether3d/textures';

interface WeaponDef {
  readonly id: string;
  readonly name: string;
  damage: number;
  readonly fireInterval: number;
  readonly pellets: number;
  readonly spread: number;
  readonly magSize: number;
  reloadTime: number;
  readonly recoil: number;
  readonly color: number;
  readonly range: number;
  level: number;
  mag: number;
  reserve: number;
}

type EnemyArchetype = 'runner' | 'brute' | 'hunter' | 'stalker' | 'boss';

interface EnemyEntity {
  id: string;
  archetype: EnemyArchetype;
  zone: number;
  root: SceneNode;
  bodyMesh: Mesh;
  headMesh: Mesh;
  hp: number;
  maxHp: number;
  speed: number;
  attackCooldown: number;
  staggerTimer: number;
  phase: number;
  alive: boolean;
  navAgent: NavAgent;
  fsm: StateMachine<{ dist: number; dt: number }, 'patrol' | 'chase' | 'attack' | 'reposition'>;
}

interface BarrelEntity {
  mesh: Mesh;
  hp: number;
  exploded: boolean;
}

interface EclipseSaveData {
  playerPos: [number, number, number];
  yaw: number;
  health: number;
  armor: number;
  xp: number;
  level: number;
  skillPoints: number;
  credits: number;
  skills: Record<string, number>;
  weaponLevels: number[];
  inventory: SerializedInventory;
  quests: SerializedQuestState;
  quality: QualityPresetId;
}

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const menuOverlay = document.querySelector<HTMLElement>('#menu-overlay')!;
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')!;
const skillModal = document.querySelector<HTMLElement>('#skill-modal')!;
const inventoryModal = document.querySelector<HTMLElement>('#inventory-modal')!;
const dialogueModal = document.querySelector<HTMLElement>('#dialogue-modal')!;
const menuTitle = document.querySelector<HTMLElement>('#menu-title')!;
const menuSubtitle = document.querySelector<HTMLElement>('#menu-subtitle')!;
const menuButtons = document.querySelector<HTMLElement>('#menu-buttons')!;
const settingsPanel = document.querySelector<HTMLElement>('#settings-panel')!;
const optQuality = document.querySelector<HTMLSelectElement>('#opt-quality')!;
const optAudio = document.querySelector<HTMLInputElement>('#opt-audio')!;
const btnStart = document.querySelector<HTMLButtonElement>('#btn-start')!;
const btnContinue = document.querySelector<HTMLButtonElement>('#btn-continue')!;
const btnSettings = document.querySelector<HTMLButtonElement>('#btn-settings')!;
const btnSettingsBack = document.querySelector<HTMLButtonElement>('#btn-settings-back')!;
const btnResume = document.querySelector<HTMLButtonElement>('#btn-resume')!;
const btnSave = document.querySelector<HTMLButtonElement>('#btn-save')!;
const btnRestart = document.querySelector<HTMLButtonElement>('#btn-restart')!;
const btnMainMenu = document.querySelector<HTMLButtonElement>('#btn-main-menu')!;
const btnCloseSkills = document.querySelector<HTMLButtonElement>('#btn-close-skills')!;
const btnCloseInv = document.querySelector<HTMLButtonElement>('#btn-close-inv')!;
const btnDlgNext = document.querySelector<HTMLButtonElement>('#btn-dlg-next')!;
const levelText = document.querySelector<HTMLElement>('#level-text')!;
const zoneText = document.querySelector<HTMLElement>('#zone-text')!;
const hpVal = document.querySelector<HTMLElement>('#hp-val')!;
const hpFill = document.querySelector<HTMLElement>('#hp-fill')!;
const armorVal = document.querySelector<HTMLElement>('#armor-val')!;
const armorFill = document.querySelector<HTMLElement>('#armor-fill')!;
const staminaFill = document.querySelector<HTMLElement>('#stamina-fill')!;
const xpVal = document.querySelector<HTMLElement>('#xp-val')!;
const xpFill = document.querySelector<HTMLElement>('#xp-fill')!;
const missionTitle = document.querySelector<HTMLElement>('#mission-title')!;
const missionObj = document.querySelector<HTMLElement>('#mission-obj')!;
const creditsText = document.querySelector<HTMLElement>('#credits-text')!;
const perfText = document.querySelector<HTMLElement>('#perf-text')!;
const bossHud = document.querySelector<HTMLElement>('#boss-hud')!;
const bossName = document.querySelector<HTMLElement>('#boss-name')!;
const bossFill = document.querySelector<HTMLElement>('#boss-fill')!;
const hitMarker = document.querySelector<HTMLElement>('#hit-marker')!;
const damageLayer = document.querySelector<HTMLElement>('#damage-layer')!;
const promptBanner = document.querySelector<HTMLElement>('#prompt-banner')!;
const weaponNameEl = document.querySelector<HTMLElement>('#weapon-name')!;
const ammoText = document.querySelector<HTMLElement>('#ammo-text')!;
const spBadge = document.querySelector<HTMLElement>('#sp-badge')!;
const skillList = document.querySelector<HTMLElement>('#skill-list')!;
const invCredits = document.querySelector<HTMLElement>('#inv-credits')!;
const inventoryList = document.querySelector<HTMLElement>('#inventory-list')!;
const upgradeList = document.querySelector<HTMLElement>('#upgrade-list')!;
const dlgSpeaker = document.querySelector<HTMLElement>('#dlg-speaker')!;
const dlgText = document.querySelector<HTMLElement>('#dlg-text')!;
const saveFeedback = document.querySelector<HTMLElement>('#save-feedback')!;

const engine = new Engine({ renderer: 'auto', antialias: true });
await engine.initialize(canvas);

const scene = new Scene();
scene.backgroundColor = 0x0b111c;

const camera = new PerspectiveCamera(62, 16 / 9, 0.2, 260);
scene.activeCamera = camera;

scene.add(new AmbientLight(0x6d89aa, 0.26));
scene.add(new HemisphereLight(0x88b4e6, 0x262124, 0.42));
const sun = new DirectionalLight(0xffe1c0, 1.35);
sun.position.set(35, 55, 25);
sun.lookAt(new Vector3(0, 0, -40));
sun.castShadow = true;
scene.add(sun);

let currentQuality: QualityPresetId = 'high';
function applyQualityPreset(presetId: QualityPresetId): void {
  currentQuality = presetId;
  const profile = QUALITY_PROFILES[presetId];
  sun.setShadow({
    resolution: Math.min(2048, profile.shadowResolution),
    size: 110,
    cascades: profile.shadowCascades,
    bias: 0.0015,
  });
}
applyQualityPreset('high');

// Procedural PBR Textures
const stoneTex = generateStoneTexture(64, 64, { seed: 404 });
const stoneNorm = generateNormalMapFromHeight(stoneTex, 2.2);
const alienTex = generateNoiseTexture(64, 64, {
  seed: 909,
  scale: 6,
  colorA: [28, 18, 48],
  colorB: [44, 145, 165],
});
const concreteMat = new MeshStandardMaterial({
  color: 0xb8c2cc,
  map: stoneTex,
  normalMap: stoneNorm,
  roughness: 0.85,
  metalness: 0.08,
});
const metalMat = new MeshStandardMaterial({ color: 0x3b4859, roughness: 0.35, metalness: 0.82 });
const alienMat = new MeshPhysicalMaterial({
  color: 0xffffff,
  map: alienTex,
  roughness: 0.25,
  metalness: 0.4,
  clearcoat: 0.7,
  emissive: 0x116688,
  emissiveIntensity: 0.65,
});

// World Zones along Z:
// Zone 0 (Fallen District): z = +20 to -20
// Zone 1 (Infected Wilds): z = -20 to -60
// Zone 2 (Underground Facility): z = -60 to -100
// Zone 3 (Eclipse Core Boss Arena): z = -100 to -145
const noise = new Noise2D(551);
const wildsHeight = Heightmap.fromNoise(33, 33, noise, { scale: 0.14, amplitude: 1.4 });
for (let r = 0; r < 33; r++) {
  for (let c = 0; c < 33; c++) {
    // Keep central path flatter for smooth combat
    const nx = Math.abs(c / 32 - 0.5) * 2;
    wildsHeight.data[r * 33 + c] = (wildsHeight.data[r * 33 + c] ?? 0) * Math.max(0.15, nx);
  }
}
const wildsTerrain = new TerrainChunk(wildsHeight, {
  width: 64,
  depth: 42,
  segmentsX: 32,
  segmentsZ: 32,
  material: new MeshStandardMaterial({ color: 0x263a2e, roughness: 0.92 }),
});
wildsTerrain.position.set(0, -0.1, -40);
wildsTerrain.receiveShadow = true;
scene.add(wildsTerrain);

const cityFloor = new Mesh(new BoxGeometry(64, 1, 44), concreteMat);
cityFloor.position.set(0, -0.5, 0);
cityFloor.receiveShadow = true;
const facilityFloor = new Mesh(new BoxGeometry(50, 1, 42), metalMat);
facilityFloor.position.set(0, -0.5, -80);
facilityFloor.receiveShadow = true;
const coreFloor = new Mesh(new BoxGeometry(64, 1, 48), alienMat);
coreFloor.position.set(0, -0.5, -124);
coreFloor.receiveShadow = true;
scene.add(cityFloor, facilityFloor, coreFloor);

// Obstacles, Ruins, Alien Crystals, Facility Door & Core Monolith
const navGrid = new NavGrid(32, 84, { cellSize: 2, originX: -32, originZ: -148 });
const obstacles: Array<{ x: number; z: number; hw: number; hd: number }> = [];

function addStructure(x: number, y: number, z: number, w: number, h: number, d: number, mat: MeshStandardMaterial): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
  obstacles.push({ x, z, hw: w * 0.5 + 0.45, hd: d * 0.5 + 0.45 });
  const [gx0, gz0] = navGrid.worldToGrid(x - w * 0.5, z - d * 0.5);
  const [gx1, gz1] = navGrid.worldToGrid(x + w * 0.5, z + d * 0.5);
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      if (navGrid.inBounds(gx, gz)) navGrid.setWalkable(gx, gz, false);
    }
  }
  return m;
}

// Fallen District ruins & cover
addStructure(-10, 2.5, 4, 5, 5, 5, concreteMat);
addStructure(11, 3.5, -4, 6, 7, 5, concreteMat);
addStructure(-4, 0.8, -8, 3.2, 1.6, 1.4, metalMat); // broken vehicle hull
addStructure(5, 0.8, 6, 3.2, 1.6, 1.4, metalMat);

// Infected Wilds alien spires
const spireCoords: ReadonlyArray<readonly [number, number]> = [[-12, -32], [12, -36], [-8, -50], [9, -48]];
for (const [cx, cz] of spireCoords) {
  addStructure(cx, 2.2, cz, 2.2, 4.4, 2.2, alienMat);
}

// Underground Facility walls & locked gate
addStructure(-14, 3, -80, 18, 6, 2, metalMat);
addStructure(14, 3, -80, 18, 6, 2, metalMat);
const facilityGate = new Mesh(
  new BoxGeometry(10, 5, 1.2),
  new MeshPhysicalMaterial({ color: 0xff4455, alphaMode: 'blend', opacity: 0.65, emissive: 0xaa1122, emissiveIntensity: 0.8 }),
);
facilityGate.position.set(0, 2.5, -80);
scene.add(facilityGate);
let facilityUnlocked = false;

// Eclipse Core Arena Monolith + PointLight
const coreMonolith = new Mesh(
  new CylinderGeometry(1.6, 2.4, 9, 8),
  new MeshPhysicalMaterial({ color: 0x33ddff, clearcoat: 0.9, emissive: 0x22aadd, emissiveIntensity: 1.2 }),
);
coreMonolith.position.set(0, 4.5, -138);
scene.add(coreMonolith);
const coreLight = new PointLight(0x44e6ff, 22, 35);
coreLight.position.set(0, 6, -134);
scene.add(coreLight);

// NPC Commander Vex at spawn
const npcMesh = new Mesh(
  new CapsuleGeometry(0.4, 1.0, 4, 10),
  new MeshStandardMaterial({ color: 0x44ccaa, roughness: 0.5 }),
);
npcMesh.position.set(-4, 0.9, 14);
npcMesh.castShadow = true;
scene.add(npcMesh);

// Explosive Barrels
const barrels: BarrelEntity[] = [];
const barrelMat = new MeshStandardMaterial({ color: 0xd93829, roughness: 0.4, metalness: 0.5 });
const barrelCoords: ReadonlyArray<readonly [number, number]> = [[2, -2], [-6, -38], [4, -72], [-8, -118], [8, -118]];
for (const [bx, bz] of barrelCoords) {
  const b = new Mesh(new CylinderGeometry(0.45, 0.45, 1.2, 12), barrelMat);
  b.position.set(bx, 0.6, bz);
  b.castShadow = true;
  scene.add(b);
  barrels.push({ mesh: b, hp: 25, exploded: false });
}

// Player Rig
const playerRoot = new SceneNode();
playerRoot.position.set(0, 0, 14);
const playerBody = new Mesh(
  new CapsuleGeometry(0.42, 0.95, 4, 12),
  new MeshStandardMaterial({ color: 0x3a7ca5, roughness: 0.45, metalness: 0.35 }),
);
playerBody.position.set(0, 0.9, 0);
playerBody.castShadow = true;
const weaponMesh = new Mesh(new BoxGeometry(0.14, 0.18, 0.75), metalMat);
weaponMesh.position.set(0.42, 1.15, -0.35);
playerRoot.add(playerBody, weaponMesh);
scene.add(playerRoot);

const muzzleLight = new PointLight(0xffcc66, 0, 10);
scene.add(muzzleLight);

// Particles
const muzzleParticles = new ParticleEmitter({ maxParticles: 60, emissionRate: 0, lifetime: [0.06, 0.14], speed: [2, 5], startSize: 0.25, endSize: 0.05, color: 0xffcc44 });
const impactParticles = new ParticleEmitter({ maxParticles: 120, emissionRate: 0, lifetime: [0.15, 0.4], speed: [2, 7], startSize: 0.2, endSize: 0.04, color: 0xff6633 });
const explosionParticles = new ParticleEmitter({ maxParticles: 160, emissionRate: 0, lifetime: [0.3, 0.8], speed: [4, 14], startSize: 0.9, endSize: 0.1, color: 0xff5522 });
const weatherParticles = new ParticleEmitter({ maxParticles: 100, emissionRate: 28, shape: 'box', boxExtents: [20, 0, 20], gravity: [0, -2.5, 0], startSize: 0.12, endSize: 0.05, color: 0x66e6cc, opacity: 0.45 });
weatherParticles.position.set(0, 10, -40);
scene.add(muzzleParticles, impactParticles, explosionParticles, weatherParticles);

// Weapons (5 distinct archetypes)
function createDefaultWeapons(): WeaponDef[] {
  return [
    { id: 'ar', name: '[1] VX-9 ASSAULT RIFLE', damage: 22, fireInterval: 0.12, pellets: 1, spread: 0.015, magSize: 30, reloadTime: 1.3, recoil: 0.025, color: 0x3a7ca5, range: 70, level: 1, mag: 30, reserve: 180 },
    { id: 'sg', name: '[2] M4 BREACHER SHOTGUN', damage: 16, fireInterval: 0.65, pellets: 6, spread: 0.09, magSize: 8, reloadTime: 1.8, recoil: 0.075, color: 0xd97724, range: 28, level: 1, mag: 8, reserve: 48 },
    { id: 'sr', name: '[3] LANCE SNIPER RIFLE', damage: 85, fireInterval: 0.95, pellets: 1, spread: 0.002, magSize: 5, reloadTime: 2.1, recoil: 0.11, color: 0x54e6ff, range: 140, level: 1, mag: 5, reserve: 25 },
    { id: 'plasma', name: '[4] ARC PLASMA RIFLE', damage: 34, fireInterval: 0.22, pellets: 1, spread: 0.01, magSize: 20, reloadTime: 1.5, recoil: 0.02, color: 0x44ffcc, range: 65, level: 1, mag: 20, reserve: 120 },
    { id: 'heavy', name: '[5] TITAN HEAVY CANNON', damage: 110, fireInterval: 1.15, pellets: 1, spread: 0.02, magSize: 4, reloadTime: 2.4, recoil: 0.14, color: 0xff4466, range: 80, level: 1, mag: 4, reserve: 20 },
  ];
}
let weapons = createDefaultWeapons();
let activeWeaponIdx = 0;

// RPG Inventory, Quests & Stats
const itemRegistry = new ItemRegistry();
itemRegistry.register({ id: 'medkit', name: 'Nano Medkit', maxStack: 10, weight: 0.5 });
itemRegistry.register({ id: 'core_shard', name: 'Eclipse Shard', maxStack: 20, weight: 0.2 });
itemRegistry.register({ id: 'keycard', name: 'Facility Keycard', maxStack: 1, weight: 0.1 });
let inventory = new Inventory(itemRegistry, { capacity: 16, maxWeight: 50 });

const questRegistry = new QuestRegistry();
questRegistry.register({ id: 'm1', title: 'MISSION 1: BREACH THE RUINS', objectives: [{ id: 'kill', description: 'Eliminate Fallen Patrol', targetCount: 3 }], reward: { experience: 80 } });
questRegistry.register({ id: 'm2', title: 'MISSION 2: INFECTED WILDS', prerequisites: ['m1'], objectives: [{ id: 'kill', description: 'Purge Wilds Creatures', targetCount: 3 }], reward: { experience: 110 } });
questRegistry.register({ id: 'm3', title: 'MISSION 3: FACILITY KEYCARD', prerequisites: ['m2'], objectives: [{ id: 'key', description: 'Defeat Facility Brute & Unlock Gate', targetCount: 1 }], reward: { experience: 130 } });
questRegistry.register({ id: 'm4', title: 'MISSION 4: SECURE THE LABS', prerequisites: ['m3'], objectives: [{ id: 'kill', description: 'Clear Facility Guards', targetCount: 2 }], reward: { experience: 150 } });
questRegistry.register({ id: 'm5', title: 'MISSION 5: THE ECLIPSE WARDEN', prerequisites: ['m4'], objectives: [{ id: 'boss', description: 'Defeat The Eclipse Warden', targetCount: 1 }], reward: { experience: 300 } });
let questTracker = new QuestTracker(questRegistry);

const stats = new SurvivalStats({ maxHealth: 100, maxArmor: 60, maxStamina: 100, hungerDrainPerSecond: 0, thirstDrainPerSecond: 0, staminaRegenPerSecond: 20 });
stats.armor = 60;

let xp = 0;
let level = 1;
let skillPoints = 1;
let credits = 150;
let skills: Record<string, number> = { health: 0, damage: 0, reload: 0, crit: 0, armor: 0 };

// Enemies
const enemies: EnemyEntity[] = [];
function spawnEnemy(id: string, archetype: EnemyArchetype, zone: number, x: number, z: number): void {
  const isBoss = archetype === 'boss';
  const isBrute = archetype === 'brute';
  const color = isBoss ? 0x9922ff : isBrute ? 0xd96629 : archetype === 'hunter' ? 0x22cc88 : archetype === 'stalker' ? 0x554477 : 0xcc3344;
  const scale = isBoss ? 2.2 : isBrute ? 1.35 : 1;

  const root = new SceneNode();
  root.position.set(x, 0, z);
  const bodyMesh = new Mesh(
    new CapsuleGeometry(0.4 * scale, 0.95 * scale, 4, 10),
    new MeshStandardMaterial({ color, roughness: 0.45, metalness: isBrute || isBoss ? 0.5 : 0.1 }),
  );
  bodyMesh.position.set(0, 0.9 * scale, 0);
  bodyMesh.castShadow = true;
  const headMesh = new Mesh(
    new SphereGeometry(0.28 * scale, 10, 8),
    new MeshPhysicalMaterial({ color: isBoss ? 0x44ffff : 0xffccaa, emissive: isBoss ? 0x2288aa : 0x000000, emissiveIntensity: isBoss ? 0.9 : 0 }),
  );
  headMesh.position.set(0, 1.65 * scale, 0);
  root.add(bodyMesh, headMesh);
  scene.add(root);

  const maxHp = isBoss ? 650 : isBrute ? 150 : archetype === 'hunter' ? 85 : 65;
  const speed = isBoss ? 3.8 : archetype === 'runner' ? 5.6 : archetype === 'stalker' ? 5.2 : 3.2;
  const navAgent = new NavAgent({ speed });
  navAgent.position.set(x, 0, z);

  const entity: EnemyEntity = {
    id, archetype, zone, root, bodyMesh, headMesh,
    hp: maxHp, maxHp, speed, attackCooldown: 0, staggerTimer: 0, phase: 1, alive: true,
    navAgent,
    fsm: new StateMachine(),
  };

  let repath = 0;
  entity.fsm
    .addState('patrol', {
      onUpdate(ctx) {
        if (ctx.dist < (isBoss ? 28 : 22)) entity.fsm.transitionTo('chase', ctx);
      },
    })
    .addState('chase', {
      onUpdate(ctx) {
        repath -= ctx.dt;
        if (repath <= 0) {
          repath = 0.45;
          const path = navGrid.findPath(entity.navAgent.position, playerRoot.position);
          if (path) entity.navAgent.setPath(path);
        }
        entity.navAgent.update(ctx.dt);
        entity.root.position.copy(entity.navAgent.position);
        entity.root.lookAt(playerRoot.position);
        const attackRange = archetype === 'hunter' || isBoss ? 14 : 2.1;
        if (ctx.dist <= attackRange) entity.fsm.transitionTo('attack', ctx);
      },
    })
    .addState('attack', {
      onUpdate(ctx) {
        entity.root.lookAt(playerRoot.position);
        if (entity.attackCooldown <= 0) {
          entity.attackCooldown = isBoss ? (entity.phase === 2 ? 0.9 : 1.4) : 1.2;
          const dmg = isBoss ? 22 : isBrute ? 18 : 10;
          stats.applyDamage(dmg);
          playTone(130, 0.2);
        }
        const attackRange = archetype === 'hunter' || isBoss ? 16 : 2.5;
        if (ctx.dist > attackRange) entity.fsm.transitionTo('chase', ctx);
      },
    })
    .addState('reposition', {
      onUpdate(ctx) {
        entity.fsm.transitionTo('chase', ctx);
      },
    });
  entity.fsm.transitionTo('patrol', { dist: 99, dt: 0 });
  enemies.push(entity);
}

function populateEnemies(): void {
  for (const e of enemies) scene.remove(e.root);
  enemies.length = 0;
  // Zone 0: Fallen District
  spawnEnemy('z0-1', 'runner', 0, -6, -2);
  spawnEnemy('z0-2', 'runner', 0, 6, -6);
  spawnEnemy('z0-3', 'hunter', 0, 0, -14);
  // Zone 1: Infected Wilds
  spawnEnemy('z1-1', 'runner', 1, -8, -34);
  spawnEnemy('z1-2', 'hunter', 1, 8, -42);
  spawnEnemy('z1-3', 'stalker', 1, 0, -52);
  // Zone 2: Underground Facility
  spawnEnemy('z2-1', 'brute', 2, 0, -70);
  spawnEnemy('z2-2', 'stalker', 2, -6, -90);
  spawnEnemy('z2-3', 'hunter', 2, 6, -92);
  // Zone 3: Eclipse Core Boss
  spawnEnemy('boss', 'boss', 3, 0, -128);
}

// Audio
let audioCtx: AudioContext | null = null;
function playTone(freq: number, duration = 0.09): void {
  if (!optAudio.checked || typeof AudioContext === 'undefined') return;
  audioCtx ??= new AudioContext();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

// State & Input
const profiler = new Profiler(30);
const raycaster = new Raycaster();
const saveManager = new SaveManager<EclipseSaveData>(new LocalStorageSaveStorage('aether3d:eclipse:'), { schemaVersion: 1 });

let gameMode: 'menu' | 'playing' | 'paused' | 'skills' | 'inventory' | 'dialogue' | 'gameover' | 'victory' = 'menu';
let yaw = 0;
let pitch = 0.15;
let fireTimer = 0;
let reloadTimer = 0;
let dodgeTimer = 0;
let muzzleTimer = 0;
let hitMarkerTimer = 0;
let vy = 0;
let aiming = false;
let crouching = false;

const input = new InputManager(window)
  .bindKey('forward', 'KeyW')
  .bindKey('backward', 'KeyS')
  .bindKey('left', 'KeyA')
  .bindKey('right', 'KeyD')
  .bindKey('sprint', 'ShiftLeft')
  .bindKey('jump', 'Space')
  .bindKey('crouch', 'KeyC')
  .bindKey('dodge', 'KeyV')
  .bindKey('fire', 'KeyF')
  .bindKey('aim', 'KeyQ')
  .bindKey('reload', 'KeyR')
  .bindKey('interact', 'KeyE')
  .bindKey('skills', 'KeyK')
  .bindKey('inventory', 'KeyI')
  .bindKey('pause', 'Escape')
  .bindKey('w1', 'Digit1')
  .bindKey('w2', 'Digit2')
  .bindKey('w3', 'Digit3')
  .bindKey('w4', 'Digit4')
  .bindKey('w5', 'Digit5');

canvas.addEventListener('mousedown', (e) => {
  if (gameMode !== 'playing') return;
  if (e.button === 0) fireWeapon();
  if (e.button === 2) aiming = true;
});
canvas.addEventListener('mouseup', (e) => {
  if (e.button === 2) aiming = false;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  if (gameMode !== 'playing') return;
  if (document.pointerLockElement === canvas || e.buttons === 2) {
    yaw -= e.movementX * 0.0025;
    pitch = clamp(pitch - e.movementY * 0.002, -0.45, 0.75);
  }
});

function showDamageNumber(worldPos: Vector3, amount: number, isCrit: boolean): void {
  const el = document.createElement('div');
  el.className = isCrit ? 'dmg-num crit' : 'dmg-num';
  el.textContent = isCrit ? `${amount}!` : `${amount}`;
  const projected = worldPos.clone().applyMatrix4(camera.getViewMatrix()).applyMatrix4(camera.projectionMatrix);
  el.style.left = `${(projected.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-projected.y * 0.5 + 0.5) * window.innerHeight}px`;
  damageLayer.appendChild(el);
  setTimeout(() => el.remove(), 550);
}

function grantXp(amount: number): void {
  xp += amount;
  while (xp >= level * 100) {
    xp -= level * 100;
    level++;
    skillPoints++;
    stats.heal(30);
  }
}

function advanceMissionForKill(e: EnemyEntity): void {
  if (e.zone === 0) {
    questTracker.advanceObjective('m1', 'kill', 1);
    if (questTracker.getStatus('m1') === 'completed' && questTracker.canAccept('m2')) questTracker.acceptQuest('m2');
  } else if (e.zone === 1) {
    questTracker.advanceObjective('m2', 'kill', 1);
    if (questTracker.getStatus('m2') === 'completed' && questTracker.canAccept('m3')) questTracker.acceptQuest('m3');
  } else if (e.archetype === 'brute') {
    inventory.addItem('keycard', 1);
    facilityUnlocked = true;
    facilityGate.visible = false;
    questTracker.advanceObjective('m3', 'key', 1);
    if (questTracker.getStatus('m3') === 'completed' && questTracker.canAccept('m4')) questTracker.acceptQuest('m4');
  } else if (e.zone === 2) {
    questTracker.advanceObjective('m4', 'kill', 1);
    if (questTracker.getStatus('m4') === 'completed' && questTracker.canAccept('m5')) questTracker.acceptQuest('m5');
  } else if (e.archetype === 'boss') {
    questTracker.advanceObjective('m5', 'boss', 1);
    gameMode = 'victory';
    hud.classList.add('hidden');
    menuTitle.textContent = 'ECLIPSE CONQUERED';
    menuSubtitle.textContent = 'You defeated The Eclipse Warden and completed the campaign!';
    menuOverlay.classList.remove('hidden');
  }
}

function fireWeapon(): void {
  const w = weapons[activeWeaponIdx]!;
  if (fireTimer > 0 || reloadTimer > 0 || w.mag <= 0) return;

  w.mag--;
  fireTimer = w.fireInterval;
  muzzleTimer = 0.06;
  muzzleLight.intensity = 18;
  muzzleLight.position.set(playerRoot.position.x, 1.3, playerRoot.position.z);
  muzzleParticles.position.set(playerRoot.position.x - Math.sin(yaw) * 0.8, 1.2, playerRoot.position.z - Math.cos(yaw) * 0.8);
  muzzleParticles.burst(4);
  playTone(w.id === 'sr' ? 220 : w.id === 'sg' ? 140 : w.id === 'plasma' ? 680 : 320, 0.07);
  pitch = clamp(pitch + w.recoil * 0.4, -0.45, 0.75);

  const targets = [...enemies.filter((e) => e.alive).map((e) => e.root), ...barrels.filter((b) => !b.exploded).map((b) => b.mesh)];

  for (let p = 0; p < w.pellets; p++) {
    const sx = (Math.random() - 0.5) * w.spread * (aiming ? 0.35 : 1);
    const sy = (Math.random() - 0.5) * w.spread * (aiming ? 0.35 : 1);
    raycaster.setFromCamera(sx, sy, camera);
    raycaster.far = w.range;
    const hits = raycaster.intersectObjects(targets, true);
    const hit = hits[0];
    if (!hit) continue;

    impactParticles.position.copy(hit.point);
    impactParticles.burst(4);

    // Check barrel hit
    const barrel = barrels.find((b) => !b.exploded && b.mesh === hit.object);
    if (barrel) {
      barrel.hp -= w.damage;
      if (barrel.hp <= 0) {
        barrel.exploded = true;
        barrel.mesh.visible = false;
        explosionParticles.position.copy(barrel.mesh.position);
        explosionParticles.burst(28);
        playTone(85, 0.3);
        for (const e of enemies) {
          if (e.alive && e.root.position.distanceTo(barrel.mesh.position) < 7) {
            e.hp -= 120;
            if (e.hp <= 0) handleEnemyKilled(e);
          }
        }
      }
      continue;
    }

    // Check enemy hit
    const enemy = enemies.find((e) => e.alive && (e.bodyMesh === hit.object || e.headMesh === hit.object));
    if (enemy) {
      const isHeadshot = enemy.headMesh === hit.object;
      const critRoll = Math.random() < 0.12 + (skills.crit ?? 0) * 0.08;
      const mult = (isHeadshot ? 2.0 : 1.0) * (critRoll ? 1.5 : 1.0);
      const dmg = Math.round(w.damage * (1 + (skills.damage ?? 0) * 0.15) * mult);
      enemy.hp -= dmg;
      enemy.staggerTimer = 0.25;
      hitMarkerTimer = 0.12;
      showDamageNumber(hit.point, dmg, isHeadshot || critRoll);
      if (enemy.archetype === 'boss' && enemy.hp <= enemy.maxHp * 0.5 && enemy.phase === 1) {
        enemy.phase = 2;
        bossName.textContent = 'ECLIPSE WARDEN — PHASE 2 (ENRAGED)';
      }
      if (enemy.hp <= 0) handleEnemyKilled(enemy);
    }
  }
}

function handleEnemyKilled(e: EnemyEntity): void {
  e.alive = false;
  e.root.visible = false;
  credits += e.archetype === 'boss' ? 400 : 45;
  grantXp(e.archetype === 'boss' ? 250 : 40);
  inventory.addItem('core_shard', e.archetype === 'boss' ? 5 : 1);
  advanceMissionForKill(e);
}

function renderSkillModal(): void {
  spBadge.textContent = `(${skillPoints} SP)`;
  skillList.innerHTML = '';
  const defs = [
    { key: 'health', label: 'Vitality Core (+25 Max HP)' },
    { key: 'damage', label: 'Ballistics Mastery (+15% Damage)' },
    { key: 'reload', label: 'Sleight of Hand (-15% Reload Time)' },
    { key: 'crit', label: 'Precision Optics (+8% Crit Chance)' },
    { key: 'armor', label: 'Reactive Plating (+20 Max Armor)' },
  ];
  for (const d of defs) {
    const btn = document.createElement('button');
    const lvl = skills[d.key] ?? 0;
    btn.textContent = `${d.label} [Rank ${lvl}]`;
    btn.disabled = skillPoints <= 0;
    btn.onclick = () => {
      if (skillPoints <= 0) return;
      skillPoints--;
      skills[d.key] = lvl + 1;
      if (d.key === 'armor') stats.armor += 20;
      renderSkillModal();
    };
    skillList.appendChild(btn);
  }
}

function renderInventoryModal(): void {
  invCredits.textContent = `(${credits} CR)`;
  inventoryList.innerHTML = '';
  for (const id of ['medkit', 'core_shard', 'keycard']) {
    const count = inventory.getCount(id);
    const row = document.createElement('div');
    row.className = 'muted';
    row.textContent = `${itemRegistry.get(id).name}: ${count}`;
    inventoryList.appendChild(row);
  }
  upgradeList.innerHTML = '';
  weapons.forEach((w) => {
    const btn = document.createElement('button');
    btn.textContent = `Upgrade ${w.name} (Lvl ${w.level} -> ${w.level + 1}) [100 CR]`;
    btn.disabled = credits < 100;
    btn.onclick = () => {
      if (credits < 100) return;
      credits -= 100;
      w.level++;
      w.damage = Math.round(w.damage * 1.2);
      renderInventoryModal();
    };
    upgradeList.appendChild(btn);
  });
}

function resetCampaign(saved?: EclipseSaveData): void {
  weapons = createDefaultWeapons();
  inventory = new Inventory(itemRegistry, { capacity: 16, maxWeight: 50 });
  questTracker = new QuestTracker(questRegistry);
  stats.respawn();
  stats.armor = saved?.armor ?? 60;
  stats.health = saved?.health ?? 100;
  xp = saved?.xp ?? 0;
  level = saved?.level ?? 1;
  skillPoints = saved?.skillPoints ?? 1;
  credits = saved?.credits ?? 150;
  skills = saved?.skills ?? { health: 0, damage: 0, reload: 0, crit: 0, armor: 0 };
  if (saved) {
    inventory = Inventory.deserialize(itemRegistry, saved.inventory);
    questTracker.loadSerialized(saved.quests);
    saved.weaponLevels.forEach((lvl, i) => {
      const w = weapons[i];
      if (w) {
        w.level = lvl;
        w.damage = Math.round(w.damage * Math.pow(1.2, lvl - 1));
      }
    });
    applyQualityPreset(saved.quality);
  } else {
    inventory.addItem('medkit', 2);
    questTracker.acceptQuest('m1');
  }
  facilityUnlocked = inventory.getCount('keycard') > 0;
  facilityGate.visible = !facilityUnlocked;
  const p = saved?.playerPos ?? [0, 0, 14];
  playerRoot.position.set(p[0], p[1], p[2]);
  yaw = saved?.yaw ?? 0;
  populateEnemies();
}

async function refreshContinue(): Promise<void> {
  try {
    const rec = await saveManager.load('campaign');
    btnContinue.disabled = rec === null;
  } catch {
    btnContinue.disabled = true;
  }
}
void refreshContinue();

btnStart.onclick = () => {
  resetCampaign();
  gameMode = 'playing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
};
btnContinue.onclick = async () => {
  const rec = await saveManager.load('campaign');
  if (!rec) return;
  resetCampaign(rec.data);
  gameMode = 'playing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
};
btnSettings.onclick = () => { menuButtons.classList.add('hidden'); settingsPanel.classList.remove('hidden'); };
btnSettingsBack.onclick = () => {
  applyQualityPreset(optQuality.value as QualityPresetId);
  settingsPanel.classList.add('hidden');
  menuButtons.classList.remove('hidden');
};
btnResume.onclick = () => { gameMode = 'playing'; pauseOverlay.classList.add('hidden'); saveFeedback.textContent = ''; };
btnSave.onclick = async () => {
  await saveManager.save('campaign', {
    playerPos: [playerRoot.position.x, playerRoot.position.y, playerRoot.position.z],
    yaw,
    health: stats.health,
    armor: stats.armor,
    xp,
    level,
    skillPoints,
    credits,
    skills,
    weaponLevels: weapons.map((w) => w.level),
    inventory: inventory.serialize(),
    quests: questTracker.serialize(),
    quality: currentQuality,
  });
  saveFeedback.textContent = 'Campaign saved.';
  void refreshContinue();
};
btnRestart.onclick = () => {
  resetCampaign();
  gameMode = 'playing';
  pauseOverlay.classList.add('hidden');
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
};
btnMainMenu.onclick = () => {
  gameMode = 'menu';
  pauseOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  menuOverlay.classList.remove('hidden');
};
btnCloseSkills.onclick = () => { gameMode = 'playing'; skillModal.classList.add('hidden'); };
btnCloseInv.onclick = () => { gameMode = 'playing'; inventoryModal.classList.add('hidden'); };
btnDlgNext.onclick = () => { gameMode = 'playing'; dialogueModal.classList.add('hidden'); };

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

engine.systems.add({
  id: 'eclipse-loop',
  update(_world, dt) {
    profiler.beginFrame();
    input.update();
    try {
      if (input.wasPressed('pause') && (gameMode === 'playing' || gameMode === 'paused')) {
        gameMode = gameMode === 'playing' ? 'paused' : 'playing';
        pauseOverlay.classList.toggle('hidden', gameMode !== 'paused');
        saveFeedback.textContent = '';
      }
      if (input.wasPressed('skills') && (gameMode === 'playing' || gameMode === 'skills')) {
        gameMode = gameMode === 'playing' ? 'skills' : 'playing';
        if (gameMode === 'skills') renderSkillModal();
        skillModal.classList.toggle('hidden', gameMode !== 'skills');
      }
      if (input.wasPressed('inventory') && (gameMode === 'playing' || gameMode === 'inventory')) {
        gameMode = gameMode === 'playing' ? 'inventory' : 'playing';
        if (gameMode === 'inventory') renderInventoryModal();
        inventoryModal.classList.toggle('hidden', gameMode !== 'inventory');
      }

      if (gameMode !== 'playing') return;

      // Weapon switching 1-5
      for (let i = 0; i < 5; i++) {
        if (input.wasPressed(`w${i + 1}`)) {
          activeWeaponIdx = i;
          reloadTimer = 0;
        }
      }

      fireTimer = Math.max(0, fireTimer - dt);
      muzzleTimer = Math.max(0, muzzleTimer - dt);
      if (muzzleTimer === 0) muzzleLight.intensity = 0;
      hitMarkerTimer = Math.max(0, hitMarkerTimer - dt);
      hitMarker.classList.toggle('hidden', hitMarkerTimer <= 0);

      if (reloadTimer > 0) {
        reloadTimer -= dt;
        if (reloadTimer <= 0) {
          const w = weapons[activeWeaponIdx]!;
          const need = Math.min(w.magSize - w.mag, w.reserve);
          w.mag += need;
          w.reserve -= need;
        }
      } else if (input.wasPressed('reload')) {
        const w = weapons[activeWeaponIdx]!;
        if (w.mag < w.magSize && w.reserve > 0) {
          reloadTimer = w.reloadTime * Math.max(0.4, 1 - (skills.reload ?? 0) * 0.15);
          playTone(420, 0.12);
        }
      }

      if (input.isPressed('fire')) fireWeapon();
      aiming = input.isPressed('aim');

      // Movement, crouch, dodge, jump
      if (input.wasPressed('crouch')) crouching = !crouching;
      if (input.wasPressed('dodge') && dodgeTimer <= 0 && stats.consumeStamina(25)) {
        dodgeTimer = 0.28;
      }
      dodgeTimer = Math.max(0, dodgeTimer - dt);

      const moveF = (input.isPressed('forward') ? 1 : 0) - (input.isPressed('backward') ? 1 : 0);
      const moveR = (input.isPressed('right') ? 1 : 0) - (input.isPressed('left') ? 1 : 0);
      const sprinting = input.isPressed('sprint') && moveF > 0 && !aiming && !crouching && stats.consumeStamina(18 * dt);
      stats.update(dt, sprinting);

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const speed = dodgeTimer > 0 ? 15 : sprinting ? 9.5 : crouching ? 3.5 : aiming ? 4.2 : 6.5;
      const len = Math.hypot(moveF, moveR) || 1;
      const nx = playerRoot.position.x + ((fwdX * moveF + rightX * moveR) / len) * speed * (moveF !== 0 || moveR !== 0 ? 1 : 0) * dt;
      const nz = playerRoot.position.z + ((fwdZ * moveF + rightZ * moveR) / len) * speed * (moveF !== 0 || moveR !== 0 ? 1 : 0) * dt;

      let blocked = !facilityUnlocked && nz < -79 && playerRoot.position.z >= -79;
      for (const o of obstacles) {
        if (Math.abs(nx - o.x) < o.hw && Math.abs(nz - o.z) < o.hd) blocked = true;
      }
      if (!blocked) {
        playerRoot.position.x = clamp(nx, -28, 28);
        playerRoot.position.z = clamp(nz, -144, 18);
      }

      if (input.wasPressed('jump') && playerRoot.position.y <= 0.01) vy = 7.2;
      vy -= 18 * dt;
      playerRoot.position.y = Math.max(0, playerRoot.position.y + vy * dt);
      if (playerRoot.position.y === 0 && vy < 0) vy = 0;

      playerRoot.setRotationFromEuler(new Euler(0, yaw, 0));
      playerBody.scale.y = crouching ? 0.65 : 1;

      // NPC interaction
      if (playerRoot.position.distanceTo(npcMesh.position) < 3.2) {
        promptBanner.textContent = 'Press [E] to speak with Commander Vex';
        promptBanner.classList.remove('hidden');
        if (input.wasPressed('interact')) {
          gameMode = 'dialogue';
          dlgSpeaker.textContent = 'COMMANDER VEX';
          dlgText.textContent = 'The Eclipse Core lies beyond the Underground Facility. Eliminate the patrols, secure the Facility Keycard from the Armored Brute, and shut down the Warden.';
          dialogueModal.classList.remove('hidden');
        }
      } else {
        promptBanner.classList.add('hidden');
      }

      // Enemies AI update
      let activeBoss: EnemyEntity | null = null;
      for (const e of enemies) {
        if (!e.alive) continue;
        e.attackCooldown = Math.max(0, e.attackCooldown - dt);
        e.staggerTimer = Math.max(0, e.staggerTimer - dt);
        if (e.staggerTimer <= 0) {
          e.fsm.update({ dist: e.root.position.distanceTo(playerRoot.position), dt }, dt);
        }
        if (e.archetype === 'boss' && e.root.position.distanceTo(playerRoot.position) < 34) {
          activeBoss = e;
        }
      }

      if (!stats.isAlive) {
        gameMode = 'gameover';
        hud.classList.add('hidden');
        menuTitle.textContent = 'SIGNAL LOST';
        menuSubtitle.textContent = 'You fell in the Ashes of the Last World.';
        menuOverlay.classList.remove('hidden');
      }

      // Camera smooth over-the-shoulder
      const targetFov = aiming ? 44 : 62;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 10));
        camera.updateProjectionMatrix();
      }
      const camDist = aiming ? 2.6 : 4.8;
      const shoulder = aiming ? 0.85 : 0.7;
      const eyeH = crouching ? 1.2 : 1.75;
      const targetCamX = playerRoot.position.x - fwdX * camDist + rightX * shoulder;
      const targetCamY = playerRoot.position.y + eyeH + Math.sin(pitch) * 2.2;
      const targetCamZ = playerRoot.position.z - fwdZ * camDist + rightZ * shoulder;
      camera.position.set(
        lerp(camera.position.x, targetCamX, Math.min(1, dt * 12)),
        lerp(camera.position.y, targetCamY, Math.min(1, dt * 12)),
        lerp(camera.position.z, targetCamZ, Math.min(1, dt * 12)),
      );
      camera.lookAt(new Vector3(playerRoot.position.x + fwdX * 12, playerRoot.position.y + eyeH - Math.sin(pitch) * 4, playerRoot.position.z + fwdZ * 12));

      muzzleParticles.update(dt);
      impactParticles.update(dt);
      explosionParticles.update(dt);
      weatherParticles.update(dt);

      // HUD sync
      const z = playerRoot.position.z;
      zoneText.textContent = z > -20 ? 'THE FALLEN DISTRICT' : z > -60 ? 'THE INFECTED WILDS' : z > -100 ? 'UNDERGROUND FACILITY' : 'THE ECLIPSE CORE';
      levelText.textContent = `LVL ${level}`;
      hpVal.textContent = `${Math.ceil(stats.health)}/${stats.maxHealth}`;
      hpFill.style.width = `${(stats.health / stats.maxHealth) * 100}%`;
      armorVal.textContent = `${Math.ceil(stats.armor)}/${stats.maxArmor}`;
      armorFill.style.width = `${(stats.armor / stats.maxArmor) * 100}%`;
      staminaFill.style.width = `${(stats.stamina / stats.maxStamina) * 100}%`;
      xpVal.textContent = `${xp}/${level * 100}`;
      xpFill.style.width = `${(xp / (level * 100)) * 100}%`;
      creditsText.textContent = `CREDITS: ${credits} · SP: ${skillPoints}`;

      const activeQ = ['m1', 'm2', 'm3', 'm4', 'm5'].find((id) => questTracker.getStatus(id) === 'active') ?? 'm5';
      const qDef = questRegistry.get(activeQ);
      const qObj = qDef.objectives[0]!;
      missionTitle.textContent = qDef.title;
      missionObj.textContent = `${qObj.description} (${questTracker.getObjectiveProgress(activeQ, qObj.id)}/${qObj.targetCount})`;

      const w = weapons[activeWeaponIdx]!;
      weaponNameEl.textContent = w.name;
      ammoText.textContent = reloadTimer > 0 ? 'RELOADING...' : `${w.mag} / ${w.reserve}`;

      bossHud.classList.toggle('hidden', activeBoss === null);
      if (activeBoss) bossFill.style.width = `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`;
    } finally {
      input.endFrame();
      profiler.endFrame();
      const snap = profiler.getSnapshot();
      perfText.textContent = `FPS: ${Math.round(snap.fps)} · ${snap.avgFrameMs.toFixed(1)} ms`;
    }
  },
});

engine.setScene(scene);
engine.setCamera(camera);
engine.start();
