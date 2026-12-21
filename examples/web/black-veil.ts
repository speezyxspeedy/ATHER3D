import { StateMachine } from '@aether3d/ai';
import {
  AmbientLight,
  BoxGeometry,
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
import { NavAgent, NavGrid } from '@aether3d/navigation';
import { ParticleEmitter } from '@aether3d/particles';
import { Profiler } from '@aether3d/profiler';
import { QuestRegistry, QuestTracker, type SerializedQuestState } from '@aether3d/quests';
import { QUALITY_PROFILES, type QualityPresetId } from '@aether3d/rendering';
import { LocalStorageSaveStorage, SaveManager } from '@aether3d/save';
import { SurvivalStats } from '@aether3d/survival';
import { Heightmap, Noise2D, TerrainChunk } from '@aether3d/terrain';
import { generateNoiseTexture, generateNormalMapFromHeight, generateStoneTexture, generateWoodGrainTexture } from '@aether3d/textures';
import { WaterSurface } from '@aether3d/water';

type MapId = 'dead-city' | 'black-forest' | 'iron-fortress' | 'eclipse-facility';
type AttachmentId = 'scope' | 'suppressor' | 'foregrip' | 'extmag' | 'laser';
type EnemyType = 'rifle' | 'heavy' | 'sniper' | 'shotgun' | 'elite' | 'alien' | 'juggernaut' | 'archon';

interface WeaponConfig {
  readonly id: string;
  readonly keyLabel: string;
  readonly name: string;
  damage: number;
  readonly fireInterval: number;
  readonly pellets: number;
  readonly baseSpread: number;
  readonly baseMag: number;
  readonly reloadTime: number;
  readonly baseRecoil: number;
  readonly range: number;
  readonly isProjectile?: boolean;
  level: number;
  mag: number;
  reserve: number;
  attachments: Set<AttachmentId>;
}

interface ArticulatedRig {
  root: SceneNode;
  torso: SceneNode;
  head: Mesh;
  bodyMesh: Mesh;
  leftLeg: Mesh;
  rightLeg: Mesh;
  rightArm: SceneNode;
}

interface EnemyUnit {
  archetype: EnemyType;
  rig: ArticulatedRig;
  hp: number;
  maxHp: number;
  speed: number;
  cooldown: number;
  stagger: number;
  phase: number;
  alive: boolean;
  navAgent: NavAgent;
  fsm: StateMachine<{ dist: number; dt: number; heard: boolean }, 'patrol' | 'investigate' | 'chase' | 'attack'>;
}

interface Projectile {
  mesh: Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  damage: number;
}

interface BlackVeilSave {
  mapId: MapId;
  hp: number;
  armor: number;
  xp: number;
  level: number;
  sp: number;
  credits: number;
  skills: Record<string, number>;
  weapons: Array<{ level: number; attachments: AttachmentId[]; mag: number; reserve: number }>;
  quests: SerializedQuestState;
  quality: QualityPresetId;
}

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const menuOverlay = document.querySelector<HTMLElement>('#menu-overlay')!;
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')!;
const mapModal = document.querySelector<HTMLElement>('#map-modal')!;
const armoryModal = document.querySelector<HTMLElement>('#armory-modal')!;
const skillModal = document.querySelector<HTMLElement>('#skill-modal')!;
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
const btnCloseMap = document.querySelector<HTMLButtonElement>('#btn-close-map')!;
const btnCloseArmory = document.querySelector<HTMLButtonElement>('#btn-close-armory')!;
const btnUpgradeWeapon = document.querySelector<HTMLButtonElement>('#btn-upgrade-weapon')!;
const btnCloseSkills = document.querySelector<HTMLButtonElement>('#btn-close-skills')!;
const lvlText = document.querySelector<HTMLElement>('#lvl-text')!;
const mapText = document.querySelector<HTMLElement>('#map-text')!;
const hpVal = document.querySelector<HTMLElement>('#hp-val')!;
const hpFill = document.querySelector<HTMLElement>('#hp-fill')!;
const armorVal = document.querySelector<HTMLElement>('#armor-val')!;
const armorFill = document.querySelector<HTMLElement>('#armor-fill')!;
const stamFill = document.querySelector<HTMLElement>('#stam-fill')!;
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
const weaponNameEl = document.querySelector<HTMLElement>('#weapon-name')!;
const ammoText = document.querySelector<HTMLElement>('#ammo-text')!;
const attachText = document.querySelector<HTMLElement>('#attach-text')!;
const armoryCr = document.querySelector<HTMLElement>('#armory-cr')!;
const armoryWeaponTitle = document.querySelector<HTMLElement>('#armory-weapon-title')!;
const attachmentList = document.querySelector<HTMLElement>('#attachment-list')!;
const spBadge = document.querySelector<HTMLElement>('#sp-badge')!;
const skillList = document.querySelector<HTMLElement>('#skill-list')!;
const saveFeedback = document.querySelector<HTMLElement>('#save-feedback')!;

const engine = new Engine({ renderer: 'auto', antialias: true });
await engine.initialize(canvas);

const scene = new Scene();
const camera = new PerspectiveCamera(62, 16 / 9, 0.2, 260);
scene.activeCamera = camera;

scene.add(new AmbientLight(0x7d96b8, 0.25));
scene.add(new HemisphereLight(0x9ac4ff, 0x2a2420, 0.45));
const sun = new DirectionalLight(0xffe4c4, 1.45);
sun.position.set(40, 60, 30);
sun.lookAt(new Vector3(0, 0, 0));
sun.castShadow = true;
scene.add(sun);

let currentQuality: QualityPresetId = 'high';
function applyQuality(preset: QualityPresetId): void {
  currentQuality = preset;
  const p = QUALITY_PROFILES[preset];
  sun.setShadow({ resolution: Math.min(2048, p.shadowResolution), size: 96, cascades: p.shadowCascades, bias: 0.0014 });
}
applyQuality('high');

// Procedural PBR Textures
const stoneTex = generateStoneTexture(64, 64, { seed: 311 });
const stoneNorm = generateNormalMapFromHeight(stoneTex, 2.2);
const woodTex = generateWoodGrainTexture(64, 64, { seed: 77 });
const alienTex = generateNoiseTexture(64, 64, { seed: 808, scale: 6, colorA: [24, 18, 46], colorB: [48, 165, 195] });

const concreteMat = new MeshStandardMaterial({ color: 0xb8c0c8, map: stoneTex, normalMap: stoneNorm, roughness: 0.85 });
const woodMat = new MeshStandardMaterial({ color: 0xffffff, map: woodTex, roughness: 0.8 });
const metalMat = new MeshStandardMaterial({ color: 0x3b4858, roughness: 0.35, metalness: 0.82 });
const alienMat = new MeshPhysicalMaterial({ color: 0xffffff, map: alienTex, clearcoat: 0.8, emissive: 0x157799, emissiveIntensity: 0.7 });

// Articulated Character Rig Builder (non-capsule single primitive)
function createArticulatedRig(armorColor: number, helmetColor: number, scale = 1): ArticulatedRig {
  const root = new SceneNode();
  const torso = new SceneNode();
  torso.position.set(0, 0.95 * scale, 0);
  root.add(torso);

  const armorMat = new MeshStandardMaterial({ color: armorColor, roughness: 0.45, metalness: 0.45 });
  const clothMat = new MeshStandardMaterial({ color: 0x242a34, roughness: 0.85 });
  const bootMat = new MeshStandardMaterial({ color: 0x15181e, roughness: 0.75 });
  const helmetMat = new MeshPhysicalMaterial({ color: helmetColor, roughness: 0.25, metalness: 0.6, clearcoat: 0.5 });

  const bodyMesh = new Mesh(new BoxGeometry(0.68 * scale, 0.78 * scale, 0.42 * scale), armorMat);
  bodyMesh.castShadow = true;
  const backpack = new Mesh(new BoxGeometry(0.46 * scale, 0.52 * scale, 0.24 * scale), clothMat);
  backpack.position.set(0, 0.04 * scale, 0.3 * scale);
  const head = new Mesh(new BoxGeometry(0.38 * scale, 0.38 * scale, 0.4 * scale), helmetMat);
  head.position.set(0, 0.62 * scale, 0);
  head.castShadow = true;

  const leftArm = new Mesh(new BoxGeometry(0.2 * scale, 0.65 * scale, 0.2 * scale), clothMat);
  leftArm.position.set(-0.46 * scale, -0.05 * scale, -0.1 * scale);
  const rightArm = new SceneNode();
  rightArm.position.set(0.46 * scale, 0.1 * scale, 0);
  const rightArmMesh = new Mesh(new BoxGeometry(0.2 * scale, 0.62 * scale, 0.2 * scale), clothMat);
  rightArmMesh.position.set(0, -0.2 * scale, -0.15 * scale);
  rightArm.add(rightArmMesh);

  torso.add(bodyMesh, backpack, head, leftArm, rightArm);

  const leftLeg = new Mesh(new BoxGeometry(0.24 * scale, 0.78 * scale, 0.26 * scale), bootMat);
  leftLeg.position.set(-0.18 * scale, 0.39 * scale, 0);
  leftLeg.castShadow = true;
  const rightLeg = new Mesh(new BoxGeometry(0.24 * scale, 0.78 * scale, 0.26 * scale), bootMat);
  rightLeg.position.set(0.18 * scale, 0.39 * scale, 0);
  rightLeg.castShadow = true;
  root.add(leftLeg, rightLeg);

  return { root, torso, head, bodyMesh, leftLeg, rightLeg, rightArm };
}

const playerRig = createArticulatedRig(0x2d6a8e, 0x1d3557, 1);
scene.add(playerRig.root);

// 3D Multi-Part Weapon Rig with Attachment Meshes
const weaponRoot = new SceneNode();
weaponRoot.position.set(0, -0.22, -0.45);
playerRig.rightArm.add(weaponRoot);

const weaponBodyMesh = new Mesh(new BoxGeometry(0.12, 0.16, 0.68), metalMat);
const weaponBarrelMesh = new Mesh(new CylinderGeometry(0.03, 0.03, 0.42, 8), metalMat);
weaponBarrelMesh.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
weaponBarrelMesh.position.set(0, 0.02, -0.48);
const weaponMagMesh = new Mesh(new BoxGeometry(0.08, 0.22, 0.12), new MeshStandardMaterial({ color: 0x181c22, roughness: 0.6 }));
weaponMagMesh.position.set(0, -0.14, -0.05);
const attachScopeMesh = new Mesh(new CylinderGeometry(0.035, 0.035, 0.22, 8), new MeshPhysicalMaterial({ color: 0x22ccff, emissive: 0x115577, emissiveIntensity: 0.6 }));
attachScopeMesh.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
attachScopeMesh.position.set(0, 0.12, -0.05);
const attachSuppressorMesh = new Mesh(new CylinderGeometry(0.045, 0.045, 0.28, 8), new MeshStandardMaterial({ color: 0x14171c, roughness: 0.4 }));
attachSuppressorMesh.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
attachSuppressorMesh.position.set(0, 0.02, -0.78);
const attachForegripMesh = new Mesh(new BoxGeometry(0.06, 0.16, 0.06), new MeshStandardMaterial({ color: 0x22262c }));
attachForegripMesh.position.set(0, -0.14, -0.32);
const attachLaserMesh = new Mesh(new BoxGeometry(0.04, 0.04, 0.14), new MeshPhysicalMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 1.0 }));
attachLaserMesh.position.set(0.07, 0.02, -0.35);

weaponRoot.add(weaponBodyMesh, weaponBarrelMesh, weaponMagMesh, attachScopeMesh, attachSuppressorMesh, attachForegripMesh, attachLaserMesh);

// 10 Weapons
function createWeapons(): WeaponConfig[] {
  return [
    { id: 'ar', keyLabel: '1', name: '[1] VX-11 ASSAULT RIFLE', damage: 24, fireInterval: 0.11, pellets: 1, baseSpread: 0.016, baseMag: 30, reloadTime: 1.3, baseRecoil: 0.024, range: 80, level: 1, mag: 30, reserve: 180, attachments: new Set() },
    { id: 'br', keyLabel: '2', name: '[2] SCAR-H BATTLE RIFLE', damage: 42, fireInterval: 0.24, pellets: 1, baseSpread: 0.008, baseMag: 20, reloadTime: 1.5, baseRecoil: 0.045, range: 95, level: 1, mag: 20, reserve: 100, attachments: new Set() },
    { id: 'smg', keyLabel: '3', name: '[3] KESTREL-9 SMG', damage: 17, fireInterval: 0.075, pellets: 1, baseSpread: 0.028, baseMag: 36, reloadTime: 1.1, baseRecoil: 0.018, range: 48, level: 1, mag: 36, reserve: 216, attachments: new Set() },
    { id: 'sg', keyLabel: '4', name: '[4] BREACHER-12 SHOTGUN', damage: 18, fireInterval: 0.68, pellets: 6, baseSpread: 0.085, baseMag: 8, reloadTime: 1.8, baseRecoil: 0.08, range: 28, level: 1, mag: 8, reserve: 48, attachments: new Set() },
    { id: 'sr', keyLabel: '5', name: '[5] LONGBOW .338 SNIPER', damage: 110, fireInterval: 1.05, pellets: 1, baseSpread: 0.001, baseMag: 5, reloadTime: 2.1, baseRecoil: 0.12, range: 160, level: 1, mag: 5, reserve: 25, attachments: new Set() },
    { id: 'dmr', keyLabel: '6', name: '[6] MK14 MARKSMAN DMR', damage: 58, fireInterval: 0.34, pellets: 1, baseSpread: 0.004, baseMag: 12, reloadTime: 1.6, baseRecoil: 0.055, range: 120, level: 1, mag: 12, reserve: 72, attachments: new Set() },
    { id: 'lmg', keyLabel: '7', name: '[7] VALKYRIE LMG', damage: 26, fireInterval: 0.10, pellets: 1, baseSpread: 0.032, baseMag: 80, reloadTime: 2.6, baseRecoil: 0.032, range: 75, level: 1, mag: 80, reserve: 240, attachments: new Set() },
    { id: 'pistol', keyLabel: '8', name: '[8] P220 TACTICAL PISTOL', damage: 28, fireInterval: 0.20, pellets: 1, baseSpread: 0.012, baseMag: 15, reloadTime: 0.95, baseRecoil: 0.022, range: 55, level: 1, mag: 15, reserve: 90, attachments: new Set() },
    { id: 'energy', keyLabel: '9', name: '[9] HELIOS ENERGY RIFLE', damage: 46, fireInterval: 0.19, pellets: 1, baseSpread: 0.006, baseMag: 24, reloadTime: 1.4, baseRecoil: 0.014, range: 90, level: 1, mag: 24, reserve: 144, attachments: new Set() },
    { id: 'rocket', keyLabel: '0', name: '[0] HYDRA ROCKET LAUNCHER', damage: 160, fireInterval: 1.35, pellets: 1, baseSpread: 0.01, baseMag: 2, reloadTime: 2.5, baseRecoil: 0.15, range: 110, isProjectile: true, level: 1, mag: 2, reserve: 12, attachments: new Set() },
  ];
}
let weapons = createWeapons();
let activeWeaponIdx = 0;

function syncWeaponVisuals(): void {
  const w = weapons[activeWeaponIdx]!;
  attachScopeMesh.visible = w.attachments.has('scope');
  attachSuppressorMesh.visible = w.attachments.has('suppressor');
  attachForegripMesh.visible = w.attachments.has('foregrip');
  attachLaserMesh.visible = w.attachments.has('laser');
  weaponMagMesh.scale.y = w.attachments.has('extmag') ? 1.45 : 1;
}

// Particles & Projectiles
const muzzleLight = new PointLight(0xffcc66, 0, 10);
scene.add(muzzleLight);
const muzzleFx = new ParticleEmitter({ maxParticles: 60, emissionRate: 0, lifetime: [0.05, 0.12], speed: [2, 5], startSize: 0.22, endSize: 0.04, color: 0xffcc44 });
const sparkFx = new ParticleEmitter({ maxParticles: 120, emissionRate: 0, lifetime: [0.15, 0.35], speed: [2, 7], startSize: 0.18, endSize: 0.04, color: 0xff6633 });
const blastFx = new ParticleEmitter({ maxParticles: 160, emissionRate: 0, lifetime: [0.25, 0.75], speed: [4, 15], startSize: 1.0, endSize: 0.1, color: 0xff5522 });
const weatherFx = new ParticleEmitter({ maxParticles: 90, emissionRate: 0, shape: 'box', boxExtents: [26, 0, 26], gravity: [0, -6, 0], startSize: 0.1, endSize: 0.04, color: 0x88bbdd, opacity: 0.5 });
weatherFx.position.set(0, 14, 0);
scene.add(muzzleFx, sparkFx, blastFx, weatherFx);

// Map Group, Obstacles, Barrels, Enemies, Projectiles
const mapGroup = new SceneNode();
scene.add(mapGroup);
let navGrid = new NavGrid(32, 32, { cellSize: 2, originX: -32, originZ: -32 });
const obstacles: Array<{ x: number; z: number; hw: number; hd: number }> = [];
const barrels: Array<{ mesh: Mesh; hp: number; exploded: boolean }> = [];
const enemies: EnemyUnit[] = [];
const projectiles: Projectile[] = [];
let activeWater: WaterSurface | null = null;
let currentMap: MapId = 'dead-city';

function clearMap(): void {
  for (const c of [...mapGroup.children]) mapGroup.remove(c);
  for (const e of enemies) scene.remove(e.rig.root);
  for (const p of projectiles) scene.remove(p.mesh);
  enemies.length = 0;
  projectiles.length = 0;
  obstacles.length = 0;
  barrels.length = 0;
  if (activeWater) {
    activeWater.dispose();
    activeWater = null;
  }
  navGrid = new NavGrid(32, 32, { cellSize: 2, originX: -32, originZ: -32 });
}

function addBoxObstacle(x: number, y: number, z: number, w: number, h: number, d: number, mat: MeshStandardMaterial): void {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  mapGroup.add(m);
  obstacles.push({ x, z, hw: w * 0.5 + 0.45, hd: d * 0.5 + 0.45 });
  const [gx0, gz0] = navGrid.worldToGrid(x - w * 0.5, z - d * 0.5);
  const [gx1, gz1] = navGrid.worldToGrid(x + w * 0.5, z + d * 0.5);
  for (let gz = gz0; gz <= gz1; gz++) {
    for (let gx = gx0; gx <= gx1; gx++) {
      if (navGrid.inBounds(gx, gz)) navGrid.setWalkable(gx, gz, false);
    }
  }
}

function addBarrel(x: number, z: number): void {
  const b = new Mesh(new CylinderGeometry(0.45, 0.45, 1.25, 12), new MeshStandardMaterial({ color: 0xd93829, roughness: 0.4, metalness: 0.5 }));
  b.position.set(x, 0.62, z);
  b.castShadow = true;
  mapGroup.add(b);
  barrels.push({ mesh: b, hp: 30, exploded: false });
}

function spawnEnemyUnit(archetype: EnemyType, x: number, z: number): void {
  const isBoss = archetype === 'juggernaut' || archetype === 'archon';
  const scale = isBoss ? 1.85 : archetype === 'heavy' ? 1.3 : 1;
  const armorCol = archetype === 'juggernaut' ? 0xcc5522 : archetype === 'archon' ? 0x7722cc : archetype === 'elite' ? 0x22aadd : archetype === 'alien' ? 0x22cc77 : 0xaa3333;
  const helmCol = isBoss ? 0x44ffff : 0x22262e;
  const rig = createArticulatedRig(armorCol, helmCol, scale);
  rig.root.position.set(x, 0, z);
  scene.add(rig.root);

  const maxHp = archetype === 'archon' ? 750 : archetype === 'juggernaut' ? 600 : archetype === 'heavy' ? 160 : archetype === 'elite' ? 130 : 80;
  const speed = archetype === 'alien' ? 5.6 : archetype === 'heavy' ? 2.8 : 4.1;
  const navAgent = new NavAgent({ speed });
  navAgent.position.set(x, 0, z);

  const unit: EnemyUnit = {
    archetype, rig, hp: maxHp, maxHp, speed, cooldown: 0, stagger: 0, phase: 1, alive: true,
    navAgent, fsm: new StateMachine(),
  };

  let repath = 0;
  unit.fsm
    .addState('patrol', {
      onUpdate(ctx) {
        if (ctx.heard) unit.fsm.transitionTo('investigate', ctx);
        if (ctx.dist < (isBoss ? 32 : 22)) unit.fsm.transitionTo('chase', ctx);
      },
    })
    .addState('investigate', {
      onUpdate(ctx) {
        if (ctx.dist < 24) unit.fsm.transitionTo('chase', ctx);
      },
    })
    .addState('chase', {
      onUpdate(ctx) {
        repath -= ctx.dt;
        if (repath <= 0) {
          repath = 0.4;
          const path = navGrid.findPath(unit.navAgent.position, playerRig.root.position);
          if (path) unit.navAgent.setPath(path);
        }
        unit.navAgent.update(ctx.dt);
        unit.rig.root.position.copy(unit.navAgent.position);
        unit.rig.root.lookAt(playerRig.root.position);
        const atkRange = archetype === 'sniper' ? 24 : archetype === 'rifle' || isBoss ? 15 : 3;
        if (ctx.dist <= atkRange) unit.fsm.transitionTo('attack', ctx);
      },
    })
    .addState('attack', {
      onUpdate(ctx) {
        unit.rig.root.lookAt(playerRig.root.position);
        if (unit.cooldown <= 0) {
          unit.cooldown = isBoss ? (unit.phase === 2 ? 0.85 : 1.35) : 1.25;
          stats.applyDamage(isBoss ? 24 : archetype === 'heavy' ? 18 : 10);
          playTone(135, 0.18);
        }
        const atkRange = archetype === 'sniper' ? 26 : archetype === 'rifle' || isBoss ? 17 : 3.5;
        if (ctx.dist > atkRange) unit.fsm.transitionTo('chase', ctx);
      },
    });
  unit.fsm.transitionTo('patrol', { dist: 99, dt: 0, heard: false });
  enemies.push(unit);
}

function loadMap(mapId: MapId): void {
  clearMap();
  currentMap = mapId;
  weatherFx.emissionRate = mapId === 'black-forest' ? 40 : 0;

  if (mapId === 'dead-city') {
    scene.backgroundColor = 0x1a2230;
    mapText.textContent = 'DEAD CITY';
    const floor = new Mesh(new BoxGeometry(64, 1, 64), concreteMat);
    floor.position.set(0, -0.5, 0);
    floor.receiveShadow = true;
    mapGroup.add(floor);
    addBoxObstacle(-12, 4, -6, 6, 8, 6, concreteMat);
    addBoxObstacle(12, 5, -10, 7, 10, 6, concreteMat);
    addBoxObstacle(-5, 1.1, 4, 4, 2.2, 2, metalMat);
    addBoxObstacle(6, 1.1, -2, 4, 2.2, 2, metalMat);
    addBarrel(0, -8);
    addBarrel(-8, -14);
    spawnEnemyUnit('rifle', -6, -12);
    spawnEnemyUnit('sniper', 10, -16);
    spawnEnemyUnit('shotgun', 2, -20);
  } else if (mapId === 'black-forest') {
    scene.backgroundColor = 0x263846;
    mapText.textContent = 'BLACK FOREST';
    const hm = Heightmap.fromNoise(33, 33, new Noise2D(777), { scale: 0.12, amplitude: 2.2 });
    for (let i = 0; i < hm.data.length; i++) hm.data[i] = Math.max(-0.2, (hm.data[i] ?? 0) * 0.4);
    const tc = new TerrainChunk(hm, { width: 64, depth: 64, segmentsX: 32, segmentsZ: 32, material: new MeshStandardMaterial({ color: 0x2d4a30, roughness: 0.92 }) });
    tc.receiveShadow = true;
    mapGroup.add(tc);
    activeWater = new WaterSurface({ width: 12, depth: 64, segmentsX: 6, segmentsZ: 16 });
    activeWater.position.set(16, 0.05, 0);
    mapGroup.add(activeWater);
    const treeCoords: ReadonlyArray<readonly [number, number]> = [[-12, -8], [-16, 6], [-8, -18], [4, -14], [-20, -12]];
    for (const [tx, tz] of treeCoords) {
      addBoxObstacle(tx, 2.5, tz, 1.2, 5, 1.2, woodMat);
      const canopy = new Mesh(new SphereGeometry(2.2, 10, 8), new MeshStandardMaterial({ color: 0x24552b, roughness: 0.88 }));
      canopy.position.set(tx, 5.5, tz);
      canopy.castShadow = true;
      mapGroup.add(canopy);
    }
    spawnEnemyUnit('alien', -6, -14);
    spawnEnemyUnit('rifle', 2, -18);
    spawnEnemyUnit('elite', -14, -20);
  } else if (mapId === 'iron-fortress') {
    scene.backgroundColor = 0x1b1e24;
    mapText.textContent = 'IRON FORTRESS';
    const floor = new Mesh(new BoxGeometry(64, 1, 64), metalMat);
    floor.position.set(0, -0.5, 0);
    floor.receiveShadow = true;
    mapGroup.add(floor);
    addBoxObstacle(-10, 2, -8, 6, 4, 3, metalMat);
    addBoxObstacle(10, 2, -8, 6, 4, 3, metalMat);
    addBoxObstacle(0, 1.5, -2, 5, 3, 2, woodMat);
    addBarrel(-4, -12);
    addBarrel(4, -12);
    spawnEnemyUnit('heavy', -6, -10);
    spawnEnemyUnit('shotgun', 6, -10);
    spawnEnemyUnit('juggernaut', 0, -22);
  } else {
    scene.backgroundColor = 0x0c1324;
    mapText.textContent = 'ECLIPSE FACILITY';
    const floor = new Mesh(new BoxGeometry(64, 1, 64), alienMat);
    floor.position.set(0, -0.5, 0);
    floor.receiveShadow = true;
    mapGroup.add(floor);
    const monolith = new Mesh(new CylinderGeometry(1.8, 2.5, 9, 8), alienMat);
    monolith.position.set(0, 4.5, -24);
    mapGroup.add(monolith);
    addBoxObstacle(-10, 2.5, -10, 4, 5, 4, metalMat);
    addBoxObstacle(10, 2.5, -10, 4, 5, 4, metalMat);
    addBarrel(0, -14);
    spawnEnemyUnit('elite', -7, -12);
    spawnEnemyUnit('alien', 7, -12);
    spawnEnemyUnit('archon', 0, -20);
  }

  playerRig.root.position.set(0, 0, 18);
}

// Quests & Stats
const questRegistry = new QuestRegistry();
questRegistry.register({ id: 'q1', title: 'MISSION 1: DEAD CITY RECON', objectives: [{ id: 'k', description: 'Clear Dead City Hostiles', targetCount: 3 }] });
questRegistry.register({ id: 'q2', title: 'MISSION 2: BLACK FOREST PURGE', prerequisites: ['q1'], objectives: [{ id: 'k', description: 'Clear Black Forest Threats', targetCount: 3 }] });
questRegistry.register({ id: 'q3', title: 'MISSION 3: IRON JUGGERNAUT', prerequisites: ['q2'], objectives: [{ id: 'b', description: 'Defeat Iron Juggernaut', targetCount: 1 }] });
questRegistry.register({ id: 'q4', title: 'MISSION 4: ECLIPSE FACILITY', prerequisites: ['q3'], objectives: [{ id: 'b', description: 'Defeat Veil Archon', targetCount: 1 }] });
let questTracker = new QuestTracker(questRegistry);

const stats = new SurvivalStats({ maxHealth: 120, maxArmor: 80, maxStamina: 100, hungerDrainPerSecond: 0, thirstDrainPerSecond: 0, staminaRegenPerSecond: 22 });
stats.armor = 80;
let xp = 0;
let level = 1;
let sp = 2;
let credits = 250;
let skills: Record<string, number> = { hp: 0, dmg: 0, reload: 0, crit: 0 };

// Audio
let audioCtx: AudioContext | null = null;
function playTone(freq: number, dur = 0.08): void {
  if (!optAudio.checked || typeof AudioContext === 'undefined') return;
  audioCtx ??= new AudioContext();
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.055, audioCtx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(g).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

const profiler = new Profiler(30);
const raycaster = new Raycaster();
const saveManager = new SaveManager<BlackVeilSave>(new LocalStorageSaveStorage('aether3d:black-veil:'), { schemaVersion: 1 });

let mode: 'menu' | 'playing' | 'paused' | 'map' | 'armory' | 'skills' | 'gameover' | 'victory' = 'menu';
let yaw = 0;
let pitch = 0.12;
let fireTimer = 0;
let reloadTimer = 0;
let slideTimer = 0;
let muzzleTimer = 0;
let hitMarkerTimer = 0;
let walkPhase = 0;
let vy = 0;
let aiming = false;
let crouching = false;

const input = new InputManager(window)
  .bindKey('forward', 'KeyW').bindKey('backward', 'KeyS')
  .bindKey('left', 'KeyA').bindKey('right', 'KeyD')
  .bindKey('sprint', 'ShiftLeft').bindKey('jump', 'Space')
  .bindKey('crouch', 'KeyC').bindKey('slide', 'KeyV')
  .bindKey('fire', 'KeyF').bindKey('aim', 'KeyQ')
  .bindKey('reload', 'KeyR').bindKey('pause', 'Escape')
  .bindKey('map', 'KeyM').bindKey('armory', 'KeyU').bindKey('skills', 'KeyK')
  .bindKey('w1', 'Digit1').bindKey('w2', 'Digit2').bindKey('w3', 'Digit3')
  .bindKey('w4', 'Digit4').bindKey('w5', 'Digit5').bindKey('w6', 'Digit6')
  .bindKey('w7', 'Digit7').bindKey('w8', 'Digit8').bindKey('w9', 'Digit9').bindKey('w0', 'Digit0');

canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'playing') return;
  if (e.button === 0) fireActiveWeapon();
  if (e.button === 2) aiming = true;
});
canvas.addEventListener('mouseup', (e) => { if (e.button === 2) aiming = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  if (mode === 'playing' && (document.pointerLockElement === canvas || e.buttons === 2)) {
    yaw -= e.movementX * 0.0025;
    pitch = clamp(pitch - e.movementY * 0.002, -0.45, 0.75);
  }
});

function showDamage(worldPos: Vector3, amount: number, crit: boolean): void {
  const el = document.createElement('div');
  el.className = crit ? 'dmg-num crit' : 'dmg-num';
  el.textContent = crit ? `${amount}!` : `${amount}`;
  const p = worldPos.clone().applyMatrix4(camera.getViewMatrix()).applyMatrix4(camera.projectionMatrix);
  el.style.left = `${(p.x * 0.5 + 0.5) * window.innerWidth}px`;
  el.style.top = `${(-p.y * 0.5 + 0.5) * window.innerHeight}px`;
  damageLayer.appendChild(el);
  setTimeout(() => el.remove(), 500);
}

function getEffectiveMagSize(w: WeaponConfig): number {
  return w.attachments.has('extmag') ? Math.ceil(w.baseMag * 1.5) : w.baseMag;
}

function fireActiveWeapon(): void {
  const w = weapons[activeWeaponIdx]!;
  if (fireTimer > 0 || reloadTimer > 0 || w.mag <= 0) return;

  w.mag--;
  fireTimer = w.fireInterval;
  const suppressed = w.attachments.has('suppressor');
  muzzleTimer = suppressed ? 0.02 : 0.06;
  muzzleLight.intensity = suppressed ? 5 : 18;
  muzzleLight.position.set(playerRig.root.position.x, 1.4, playerRig.root.position.z);
  muzzleFx.position.set(playerRig.root.position.x - Math.sin(yaw) * 0.8, 1.25, playerRig.root.position.z - Math.cos(yaw) * 0.8);
  muzzleFx.burst(suppressed ? 1 : 4);
  playTone(suppressed ? 580 : w.isProjectile ? 110 : 280, 0.07);

  const recoilMult = w.attachments.has('foregrip') ? 0.65 : 1;
  pitch = clamp(pitch + w.baseRecoil * recoilMult * 0.4, -0.45, 0.75);

  // Alert nearby enemies via sound
  const hearingRadius = suppressed ? 10 : 28;
  for (const e of enemies) {
    if (e.alive && e.rig.root.position.distanceTo(playerRig.root.position) < hearingRadius) {
      e.fsm.update({ dist: e.rig.root.position.distanceTo(playerRig.root.position), dt: 0, heard: true }, 0);
    }
  }

  if (w.isProjectile) {
    const rocket = new Mesh(new CylinderGeometry(0.08, 0.08, 0.5, 8), new MeshPhysicalMaterial({ color: 0xff5522, emissive: 0xff3300, emissiveIntensity: 1.0 }));
    rocket.position.set(playerRig.root.position.x, 1.35, playerRig.root.position.z);
    rocket.setRotationFromEuler(new Euler(Math.PI / 2, yaw, 0));
    scene.add(rocket);
    const dir = new Vector3(-Math.sin(yaw), -Math.sin(pitch) * 0.5, -Math.cos(yaw)).normalize();
    projectiles.push({ mesh: rocket, vx: dir.x * 32, vy: dir.y * 32, vz: dir.z * 32, life: 3, damage: w.damage });
    return;
  }

  const targets = [...enemies.filter((e) => e.alive).map((e) => e.rig.root), ...barrels.filter((b) => !b.exploded).map((b) => b.mesh)];
  const spreadMult = (aiming ? 0.35 : 1) * (w.attachments.has('laser') ? 0.65 : 1) * (w.attachments.has('scope') && aiming ? 0.45 : 1);

  for (let p = 0; p < w.pellets; p++) {
    const sx = (Math.random() - 0.5) * w.baseSpread * spreadMult;
    const sy = (Math.random() - 0.5) * w.baseSpread * spreadMult;
    raycaster.setFromCamera(sx, sy, camera);
    raycaster.far = w.range;
    const hit = raycaster.intersectObjects(targets, true)[0];
    if (!hit) continue;

    sparkFx.position.copy(hit.point);
    sparkFx.burst(4);

    const barrel = barrels.find((b) => !b.exploded && b.mesh === hit.object);
    if (barrel) {
      barrel.hp -= w.damage;
      if (barrel.hp <= 0) triggerExplosion(barrel.mesh.position, 130);
      if (barrel.hp <= 0) {
        barrel.exploded = true;
        barrel.mesh.visible = false;
      }
      continue;
    }

    const enemy = enemies.find((e) => e.alive && (e.rig.bodyMesh === hit.object || e.rig.head === hit.object));
    if (enemy) {
      const headshot = enemy.rig.head === hit.object;
      const crit = Math.random() < 0.12 + (skills.crit ?? 0) * 0.08;
      const dmg = Math.round(w.damage * (1 + (skills.dmg ?? 0) * 0.15) * (headshot ? 2 : 1) * (crit ? 1.5 : 1));
      damageEnemy(enemy, dmg, hit.point, headshot || crit);
    }
  }
}

function triggerExplosion(pos: Vector3, dmg: number): void {
  blastFx.position.copy(pos);
  blastFx.burst(28);
  playTone(80, 0.35);
  for (const e of enemies) {
    if (e.alive && e.rig.root.position.distanceTo(pos) < 8) {
      damageEnemy(e, dmg, e.rig.root.position, true);
    }
  }
}

function damageEnemy(e: EnemyUnit, dmg: number, hitPos: Vector3, crit: boolean): void {
  e.hp -= dmg;
  e.stagger = 0.22;
  hitMarkerTimer = 0.12;
  showDamage(hitPos, dmg, crit);
  if ((e.archetype === 'juggernaut' || e.archetype === 'archon') && e.hp <= e.maxHp * 0.5 && e.phase === 1) {
    e.phase = 2;
    bossName.textContent = `${e.archetype.toUpperCase()} — PHASE 2`;
  }
  if (e.hp <= 0) {
    e.alive = false;
    e.rig.root.visible = false;
    credits += e.archetype === 'juggernaut' || e.archetype === 'archon' ? 350 : 50;
    xp += e.archetype === 'juggernaut' || e.archetype === 'archon' ? 250 : 45;
    while (xp >= level * 100) {
      xp -= level * 100;
      level++;
      sp++;
      stats.heal(35);
    }
    if (currentMap === 'dead-city') {
      questTracker.advanceObjective('q1', 'k', 1);
      if (questTracker.getStatus('q1') === 'completed' && questTracker.canAccept('q2')) questTracker.acceptQuest('q2');
    } else if (currentMap === 'black-forest') {
      questTracker.advanceObjective('q2', 'k', 1);
      if (questTracker.getStatus('q2') === 'completed' && questTracker.canAccept('q3')) questTracker.acceptQuest('q3');
    } else if (e.archetype === 'juggernaut') {
      questTracker.advanceObjective('q3', 'b', 1);
      if (questTracker.getStatus('q3') === 'completed' && questTracker.canAccept('q4')) questTracker.acceptQuest('q4');
    } else if (e.archetype === 'archon') {
      questTracker.advanceObjective('q4', 'b', 1);
      mode = 'victory';
      hud.classList.add('hidden');
      menuTitle.textContent = 'BLACK VEIL COMPLETED';
      menuSubtitle.textContent = 'All 4 sectors secured and both bosses defeated!';
      menuOverlay.classList.remove('hidden');
    }
  }
}

function renderArmory(): void {
  const w = weapons[activeWeaponIdx]!;
  armoryCr.textContent = `(${credits} CR)`;
  armoryWeaponTitle.textContent = `Active: ${w.name} · DMG: ${w.damage} · MAG: ${getEffectiveMagSize(w)}`;
  attachmentList.innerHTML = '';
  const items: Array<{ id: AttachmentId; label: string }> = [
    { id: 'scope', label: 'Tactical Scope (+ADS Zoom & Tighter Spread) [60 CR]' },
    { id: 'suppressor', label: 'Suppressor (Reduced Enemy Hearing Radius) [60 CR]' },
    { id: 'foregrip', label: 'Angled Foregrip (-35% Recoil) [60 CR]' },
    { id: 'extmag', label: 'Extended Magazine (+50% Mag Capacity) [60 CR]' },
    { id: 'laser', label: 'Tactical Laser (-35% Hipfire Spread) [60 CR]' },
  ];
  for (const item of items) {
    const equipped = w.attachments.has(item.id);
    const btn = document.createElement('button');
    btn.textContent = equipped ? `✓ ${item.label} (EQUIPPED)` : item.label;
    btn.disabled = !equipped && credits < 60;
    btn.onclick = () => {
      if (equipped) {
        w.attachments.delete(item.id);
      } else if (credits >= 60) {
        credits -= 60;
        w.attachments.add(item.id);
        if (item.id === 'extmag') w.mag = getEffectiveMagSize(w);
      }
      syncWeaponVisuals();
      renderArmory();
    };
    attachmentList.appendChild(btn);
  }
  btnUpgradeWeapon.disabled = credits < 100;
}

function renderSkills(): void {
  spBadge.textContent = `(${sp} SP)`;
  skillList.innerHTML = '';
  const defs = [
    { k: 'hp', l: 'Combat Conditioning (+25 Max HP)' },
    { k: 'dmg', l: 'Weapon Proficiency (+15% Damage)' },
    { k: 'reload', l: 'Tactical Reload (-15% Reload Time)' },
    { k: 'crit', l: 'Weakpoint Optics (+8% Crit Chance)' },
  ];
  for (const d of defs) {
    const lvl = skills[d.k] ?? 0;
    const btn = document.createElement('button');
    btn.textContent = `${d.l} [Rank ${lvl}]`;
    btn.disabled = sp <= 0;
    btn.onclick = () => {
      if (sp <= 0) return;
      sp--;
      skills[d.k] = lvl + 1;
      renderSkills();
    };
    skillList.appendChild(btn);
  }
}

function resetGame(saved?: BlackVeilSave): void {
  weapons = createWeapons();
  questTracker = new QuestTracker(questRegistry);
  stats.respawn();
  stats.armor = saved?.armor ?? 80;
  stats.health = saved?.hp ?? 120;
  xp = saved?.xp ?? 0;
  level = saved?.level ?? 1;
  sp = saved?.sp ?? 2;
  credits = saved?.credits ?? 250;
  skills = saved?.skills ?? { hp: 0, dmg: 0, reload: 0, crit: 0 };
  if (saved) {
    saved.weapons.forEach((sw, i) => {
      const w = weapons[i];
      if (w) {
        w.level = sw.level;
        w.damage = Math.round(w.damage * Math.pow(1.2, sw.level - 1));
        w.attachments = new Set(sw.attachments);
        w.mag = sw.mag;
        w.reserve = sw.reserve;
      }
    });
    questTracker.loadSerialized(saved.quests);
    applyQuality(saved.quality);
  } else {
    questTracker.acceptQuest('q1');
  }
  syncWeaponVisuals();
  loadMap(saved?.mapId ?? 'dead-city');
}

async function refreshContinue(): Promise<void> {
  try {
    const rec = await saveManager.load('op1');
    btnContinue.disabled = rec === null;
  } catch {
    btnContinue.disabled = true;
  }
}
void refreshContinue();

btnStart.onclick = () => { resetGame(); mode = 'playing'; menuOverlay.classList.add('hidden'); hud.classList.remove('hidden'); };
btnContinue.onclick = async () => {
  const rec = await saveManager.load('op1');
  if (!rec) return;
  resetGame(rec.data);
  mode = 'playing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
};
btnSettings.onclick = () => { menuButtons.classList.add('hidden'); settingsPanel.classList.remove('hidden'); };
btnSettingsBack.onclick = () => { applyQuality(optQuality.value as QualityPresetId); settingsPanel.classList.add('hidden'); menuButtons.classList.remove('hidden'); };
btnResume.onclick = () => { mode = 'playing'; pauseOverlay.classList.add('hidden'); saveFeedback.textContent = ''; };
btnSave.onclick = async () => {
  await saveManager.save('op1', {
    mapId: currentMap, hp: stats.health, armor: stats.armor, xp, level, sp, credits, skills,
    weapons: weapons.map((w) => ({ level: w.level, attachments: [...w.attachments], mag: w.mag, reserve: w.reserve })),
    quests: questTracker.serialize(), quality: currentQuality,
  });
  saveFeedback.textContent = 'Operation saved.';
  void refreshContinue();
};
btnRestart.onclick = () => { resetGame(); mode = 'playing'; pauseOverlay.classList.add('hidden'); menuOverlay.classList.add('hidden'); hud.classList.remove('hidden'); };
btnMainMenu.onclick = () => { mode = 'menu'; pauseOverlay.classList.add('hidden'); hud.classList.add('hidden'); menuOverlay.classList.remove('hidden'); };
btnCloseMap.onclick = () => { mode = 'playing'; mapModal.classList.add('hidden'); };
btnCloseArmory.onclick = () => { mode = 'playing'; armoryModal.classList.add('hidden'); };
btnCloseSkills.onclick = () => { mode = 'playing'; skillModal.classList.add('hidden'); };
btnUpgradeWeapon.onclick = () => {
  const w = weapons[activeWeaponIdx]!;
  if (credits < 100) return;
  credits -= 100;
  w.level++;
  w.damage = Math.round(w.damage * 1.2);
  renderArmory();
};
document.querySelectorAll<HTMLButtonElement>('[data-map]').forEach((btn) => {
  btn.onclick = () => {
    const id = btn.dataset.map as MapId;
    loadMap(id);
    mode = 'playing';
    mapModal.classList.add('hidden');
  };
});

function resizeCanvas(): void {
  const w = Math.max(1, Math.floor(window.innerWidth));
  const h = Math.max(1, Math.floor(window.innerHeight));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

engine.systems.add({
  id: 'black-veil-loop',
  update(_world, dt) {
    profiler.beginFrame();
    input.update();
    try {
      if (input.wasPressed('pause') && (mode === 'playing' || mode === 'paused')) {
        mode = mode === 'playing' ? 'paused' : 'playing';
        pauseOverlay.classList.toggle('hidden', mode !== 'paused');
        saveFeedback.textContent = '';
      }
      if (input.wasPressed('map') && (mode === 'playing' || mode === 'map')) {
        mode = mode === 'playing' ? 'map' : 'playing';
        mapModal.classList.toggle('hidden', mode !== 'map');
      }
      if (input.wasPressed('armory') && (mode === 'playing' || mode === 'armory')) {
        mode = mode === 'playing' ? 'armory' : 'playing';
        if (mode === 'armory') renderArmory();
        armoryModal.classList.toggle('hidden', mode !== 'armory');
      }
      if (input.wasPressed('skills') && (mode === 'playing' || mode === 'skills')) {
        mode = mode === 'playing' ? 'skills' : 'playing';
        if (mode === 'skills') renderSkills();
        skillModal.classList.toggle('hidden', mode !== 'skills');
      }

      if (mode !== 'playing') return;

      for (let i = 0; i < 10; i++) {
        const key = i === 9 ? 'w0' : `w${i + 1}`;
        if (input.wasPressed(key)) {
          activeWeaponIdx = i;
          reloadTimer = 0;
          syncWeaponVisuals();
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
          const need = Math.min(getEffectiveMagSize(w) - w.mag, w.reserve);
          w.mag += need;
          w.reserve -= need;
        }
      } else if (input.wasPressed('reload')) {
        const w = weapons[activeWeaponIdx]!;
        if (w.mag < getEffectiveMagSize(w) && w.reserve > 0) {
          reloadTimer = w.reloadTime * Math.max(0.4, 1 - (skills.reload ?? 0) * 0.15);
          playTone(420, 0.1);
        }
      }

      if (input.isPressed('fire')) fireActiveWeapon();
      aiming = input.isPressed('aim');
      if (input.wasPressed('crouch')) crouching = !crouching;
      if (input.wasPressed('slide') && slideTimer <= 0 && stats.consumeStamina(22)) slideTimer = 0.35;
      slideTimer = Math.max(0, slideTimer - dt);

      const moveF = (input.isPressed('forward') ? 1 : 0) - (input.isPressed('backward') ? 1 : 0);
      const moveR = (input.isPressed('right') ? 1 : 0) - (input.isPressed('left') ? 1 : 0);
      const sprinting = input.isPressed('sprint') && moveF > 0 && !aiming && !crouching && stats.consumeStamina(18 * dt);
      stats.update(dt, sprinting);

      const fwdX = -Math.sin(yaw);
      const fwdZ = -Math.cos(yaw);
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const speed = slideTimer > 0 ? 14 : sprinting ? 9.5 : crouching ? 3.5 : aiming ? 4.2 : 6.5;
      const len = Math.hypot(moveF, moveR) || 1;
      const moving = moveF !== 0 || moveR !== 0;
      const nx = playerRig.root.position.x + ((fwdX * moveF + rightX * moveR) / len) * speed * (moving ? 1 : 0) * dt;
      const nz = playerRig.root.position.z + ((fwdZ * moveF + rightZ * moveR) / len) * speed * (moving ? 1 : 0) * dt;

      let blocked = false;
      for (const o of obstacles) {
        if (Math.abs(nx - o.x) < o.hw && Math.abs(nz - o.z) < o.hd) blocked = true;
      }
      if (!blocked) {
        playerRig.root.position.x = clamp(nx, -29, 29);
        playerRig.root.position.z = clamp(nz, -29, 29);
      }

      if (input.wasPressed('jump') && playerRig.root.position.y <= 0.01) vy = 7.2;
      vy -= 18 * dt;
      playerRig.root.position.y = Math.max(0, playerRig.root.position.y + vy * dt);
      if (playerRig.root.position.y === 0 && vy < 0) vy = 0;

      // Procedural articulated leg swing & crouch/slide posture
      if (moving) walkPhase += dt * (sprinting ? 14 : 9);
      const legSwing = moving ? Math.sin(walkPhase) * 0.45 : 0;
      playerRig.leftLeg.setRotationFromEuler(new Euler(legSwing, 0, 0));
      playerRig.rightLeg.setRotationFromEuler(new Euler(-legSwing, 0, 0));
      playerRig.torso.position.y = crouching || slideTimer > 0 ? 0.65 : 0.95;
      playerRig.torso.setRotationFromEuler(new Euler(slideTimer > 0 ? -0.35 : 0, 0, 0));
      playerRig.rightArm.setRotationFromEuler(new Euler(aiming ? 0.25 : 0, 0, 0));
      playerRig.root.setRotationFromEuler(new Euler(0, yaw, 0));

      // Projectiles (rockets)
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const pr = projectiles[i]!;
        pr.life -= dt;
        pr.mesh.position.x += pr.vx * dt;
        pr.mesh.position.y += pr.vy * dt;
        pr.mesh.position.z += pr.vz * dt;
        let hit = pr.life <= 0 || pr.mesh.position.y <= 0.2;
        for (const e of enemies) {
          if (e.alive && e.rig.root.position.distanceTo(pr.mesh.position) < 1.8) hit = true;
        }
        if (hit) {
          triggerExplosion(pr.mesh.position, pr.damage);
          scene.remove(pr.mesh);
          projectiles.splice(i, 1);
        }
      }

      // Enemies update
      let activeBoss: EnemyUnit | null = null;
      for (const e of enemies) {
        if (!e.alive) continue;
        e.cooldown = Math.max(0, e.cooldown - dt);
        e.stagger = Math.max(0, e.stagger - dt);
        if (e.stagger <= 0) {
          e.fsm.update({ dist: e.rig.root.position.distanceTo(playerRig.root.position), dt, heard: false }, dt);
        }
        if (e.archetype === 'juggernaut' || e.archetype === 'archon') activeBoss = e;
      }

      if (!stats.isAlive) {
        mode = 'gameover';
        hud.classList.add('hidden');
        menuTitle.textContent = 'MIA — OPERATION FAILED';
        menuSubtitle.textContent = 'You were overwhelmed in Black Veil.';
        menuOverlay.classList.remove('hidden');
      }

      // Camera
      const activeW = weapons[activeWeaponIdx]!;
      const targetFov = aiming ? (activeW.attachments.has('scope') ? 32 : 44) : 62;
      if (Math.abs(camera.fov - targetFov) > 0.1) {
        camera.fov = lerp(camera.fov, targetFov, Math.min(1, dt * 10));
        camera.updateProjectionMatrix();
      }
      const camDist = aiming ? 2.5 : 4.9;
      const eyeH = crouching ? 1.25 : 1.85;
      camera.position.set(
        lerp(camera.position.x, playerRig.root.position.x - fwdX * camDist + rightX * 0.7, Math.min(1, dt * 12)),
        lerp(camera.position.y, playerRig.root.position.y + eyeH + Math.sin(pitch) * 2.2, Math.min(1, dt * 12)),
        lerp(camera.position.z, playerRig.root.position.z - fwdZ * camDist + rightZ * 0.7, Math.min(1, dt * 12)),
      );
      camera.lookAt(new Vector3(playerRig.root.position.x + fwdX * 12, playerRig.root.position.y + eyeH - Math.sin(pitch) * 4, playerRig.root.position.z + fwdZ * 12));

      activeWater?.update(performance.now() * 0.001);
      muzzleFx.update(dt);
      sparkFx.update(dt);
      blastFx.update(dt);
      weatherFx.update(dt);

      // HUD
      lvlText.textContent = `LVL ${level}`;
      hpVal.textContent = `${Math.ceil(stats.health)}/${stats.maxHealth}`;
      hpFill.style.width = `${(stats.health / stats.maxHealth) * 100}%`;
      armorVal.textContent = `${Math.ceil(stats.armor)}/${stats.maxArmor}`;
      armorFill.style.width = `${(stats.armor / stats.maxArmor) * 100}%`;
      stamFill.style.width = `${(stats.stamina / stats.maxStamina) * 100}%`;
      xpVal.textContent = `${xp}/${level * 100}`;
      xpFill.style.width = `${(xp / (level * 100)) * 100}%`;
      creditsText.textContent = `CREDITS: ${credits} · SP: ${sp}`;
      weaponNameEl.textContent = activeW.name;
      ammoText.textContent = reloadTimer > 0 ? 'RELOADING...' : `${activeW.mag} / ${activeW.reserve}`;
      attachText.textContent = `Attachments: ${activeW.attachments.size > 0 ? [...activeW.attachments].join(', ') : 'None'}`;

      const activeQ = ['q1', 'q2', 'q3', 'q4'].find((id) => questTracker.getStatus(id) === 'active') ?? 'q4';
      const qDef = questRegistry.get(activeQ);
      const qObj = qDef.objectives[0]!;
      missionTitle.textContent = qDef.title;
      missionObj.textContent = `${qObj.description} (${questTracker.getObjectiveProgress(activeQ, qObj.id)}/${qObj.targetCount})`;

      bossHud.classList.toggle('hidden', activeBoss === null);
      if (activeBoss) {
        bossName.textContent = activeBoss.archetype === 'juggernaut' ? 'IRON JUGGERNAUT' : 'VEIL ARCHON';
        bossFill.style.width = `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%`;
      }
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
