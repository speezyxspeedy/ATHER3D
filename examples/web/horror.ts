import { StateMachine } from '@aether3d/ai';
import {
  AmbientLight,
  BoxCollider,
  BoxGeometry,
  CapsuleGeometry,
  DirectionalLight,
  Engine,
  InputManager,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PhysicsWorld,
  RigidBody,
  Scene,
  SphereCollider,
  SphereGeometry,
  SpotLight,
  Vector3,
} from '@aether3d/engine';
import { Inventory, ItemRegistry } from '@aether3d/inventory';
import { NavAgent, NavGrid } from '@aether3d/navigation';
import { ParticleEmitter } from '@aether3d/particles';
import { LocalStorageSaveStorage, SaveManager } from '@aether3d/save';
import { SurvivalStats } from '@aether3d/survival';

interface HorrorSaveData {
  playerPos: [number, number, number];
  health: number;
  stamina: number;
  collectedRelics: number[];
  flashlightOn: boolean;
}

const canvas = document.querySelector<HTMLCanvasElement>('#viewport')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const menuOverlay = document.querySelector<HTMLElement>('#menu-overlay')!;
const pauseOverlay = document.querySelector<HTMLElement>('#pause-overlay')!;
const menuTitle = document.querySelector<HTMLElement>('#menu-title')!;
const menuSubtitle = document.querySelector<HTMLElement>('#menu-subtitle')!;
const menuButtons = document.querySelector<HTMLElement>('#menu-buttons')!;
const settingsPanel = document.querySelector<HTMLElement>('#settings-panel')!;
const btnPlay = document.querySelector<HTMLButtonElement>('#btn-play')!;
const btnContinue = document.querySelector<HTMLButtonElement>('#btn-continue')!;
const btnSettings = document.querySelector<HTMLButtonElement>('#btn-settings')!;
const btnSettingsBack = document.querySelector<HTMLButtonElement>('#btn-settings-back')!;
const btnResume = document.querySelector<HTMLButtonElement>('#btn-resume')!;
const btnSave = document.querySelector<HTMLButtonElement>('#btn-save')!;
const btnRestart = document.querySelector<HTMLButtonElement>('#btn-restart')!;
const btnMainMenu = document.querySelector<HTMLButtonElement>('#btn-main-menu')!;
const optAudio = document.querySelector<HTMLInputElement>('#opt-audio')!;
const optFlashlight = document.querySelector<HTMLInputElement>('#opt-flashlight')!;
const healthFill = document.querySelector<HTMLElement>('#health-fill')!;
const staminaFill = document.querySelector<HTMLElement>('#stamina-fill')!;
const objectiveText = document.querySelector<HTMLElement>('#objective-text')!;
const inventoryText = document.querySelector<HTMLElement>('#inventory-text')!;
const aiAlertText = document.querySelector<HTMLElement>('#ai-alert-text')!;
const promptText = document.querySelector<HTMLElement>('#prompt-text')!;
const saveFeedback = document.querySelector<HTMLElement>('#save-feedback')!;

const engine = new Engine({ renderer: 'auto', antialias: true });
await engine.initialize(canvas);

const scene = new Scene();
scene.backgroundColor = 0x05080f;

const camera = new PerspectiveCamera(62, 16 / 9, 0.1, 120);
scene.activeCamera = camera;

scene.add(new AmbientLight(0x283850, 0.22));
const moon = new DirectionalLight(0x88aaff, 0.45);
moon.position.set(10, 16, 8);
moon.lookAt(new Vector3(0, 0, 0));
moon.castShadow = true;
moon.setShadow({ resolution: 1024, size: 32, cascades: 2, bias: 0.002 });
scene.add(moon);

// Ground & boundary walls
const ground = new Mesh(
  new BoxGeometry(36, 1, 36),
  new MeshStandardMaterial({ color: 0x1a222b, roughness: 0.9, metalness: 0.05 }),
);
ground.position.set(0, -0.5, 0);
ground.receiveShadow = true;
scene.add(ground);

const physics = new PhysicsWorld({ fixedDeltaSeconds: 1 / 60 });
const groundBody = new RigidBody(ground, new BoxCollider(new Vector3(18, 0.5, 18)), { type: 'static' });
physics.addBody(groundBody);

const navGrid = new NavGrid(18, 18, { cellSize: 2, originX: -18, originZ: -18 });
const pillarPositions: Array<[number, number]> = [
  [-6, -6], [6, -6], [-6, 6], [6, 6], [0, -8], [0, 8],
];
for (const [px, pz] of pillarPositions) {
  const pillar = new Mesh(
    new BoxGeometry(2, 4, 2),
    new MeshStandardMaterial({ color: 0x2a313b, roughness: 0.85 }),
  );
  pillar.position.set(px, 2, pz);
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  scene.add(pillar);
  physics.addBody(new RigidBody(pillar, new BoxCollider(new Vector3(1, 2, 1)), { type: 'static' }));
  const [gx, gz] = navGrid.worldToGrid(px, pz);
  if (navGrid.inBounds(gx, gz)) navGrid.setWalkable(gx, gz, false);
}

// Atmosphere ash/rain particles
const atmosphereParticles = new ParticleEmitter({
  maxParticles: 90,
  emissionRate: 24,
  shape: 'box',
  boxExtents: [14, 0, 14],
  gravity: [0, -1.5, 0],
  speed: [0.2, 0.8],
  startSize: 0.1,
  endSize: 0.04,
  color: 0x99bbee,
  opacity: 0.45,
});
atmosphereParticles.position.set(0, 7, 0);
scene.add(atmosphereParticles);

// Player
const playerMesh = new Mesh(
  new CapsuleGeometry(0.42, 1.0, 4, 12),
  new MeshStandardMaterial({ color: 0x5588bb, roughness: 0.55 }),
);
playerMesh.position.set(0, 1.2, 11);
playerMesh.castShadow = true;
scene.add(playerMesh);
const playerBody = new RigidBody(playerMesh, new SphereCollider(0.55), { type: 'dynamic', restitution: 0 });
physics.addBody(playerBody);

const flashlight = new SpotLight(0xfff4d6, 16, 22, Math.PI / 4, 0.45);
scene.add(flashlight);

// Relics & Exit Gate
const relicCoords: Array<[number, number]> = [[-11, -10], [11, -10], [-10, 8]];
const relicMeshes = relicCoords.map(([rx, rz]) => {
  const m = new Mesh(
    new SphereGeometry(0.38, 16, 12),
    new MeshStandardMaterial({ color: 0x44ffcc, roughness: 0.2, metalness: 0.6 }),
  );
  m.position.set(rx, 0.8, rz);
  m.castShadow = true;
  scene.add(m);
  return m;
});

const exitGate = new Mesh(
  new BoxGeometry(2.6, 3.2, 0.5),
  new MeshStandardMaterial({ color: 0x883333, roughness: 0.4 }),
);
exitGate.position.set(0, 1.6, -15);
scene.add(exitGate);

// Stalker Enemy AI
const stalkerMesh = new Mesh(
  new CapsuleGeometry(0.5, 1.3, 4, 12),
  new MeshStandardMaterial({ color: 0xaa2222, roughness: 0.4, metalness: 0.2 }),
);
stalkerMesh.position.set(10, 1.15, 0);
stalkerMesh.castShadow = true;
scene.add(stalkerMesh);

const navAgent = new NavAgent({ speed: 3.4 });
navAgent.position.copy(stalkerMesh.position);
const patrolWaypoints = [new Vector3(-11, 1.15, -11), new Vector3(11, 1.15, -11), new Vector3(11, 1.15, 11), new Vector3(-11, 1.15, 11)];
let patrolIndex = 0;
let repathTimer = 0;

const stalkerAI = new StateMachine<{ distanceToPlayer: number; alertRange: number }, 'patrol' | 'chase'>();
stalkerAI
  .addState('patrol', {
    onUpdate(ctx, dt) {
      navAgent.speed = 3.0;
      if (!navAgent.isMoving) {
        const target = patrolWaypoints[patrolIndex % patrolWaypoints.length]!;
        patrolIndex++;
        const path = navGrid.findPath(navAgent.position, target);
        if (path) navAgent.setPath(path);
      }
      navAgent.update(dt);
      if (ctx.distanceToPlayer < ctx.alertRange) {
        stalkerAI.transitionTo('chase', ctx);
      }
    },
  })
  .addState('chase', {
    onUpdate(ctx, dt) {
      navAgent.speed = 5.1;
      repathTimer -= dt;
      if (repathTimer <= 0) {
        repathTimer = 0.4;
        const path = navGrid.findPath(navAgent.position, playerMesh.position);
        if (path) navAgent.setPath(path);
      }
      navAgent.update(dt);
      if (ctx.distanceToPlayer > ctx.alertRange * 1.45) {
        stalkerAI.transitionTo('patrol', ctx);
      }
    },
  });
stalkerAI.transitionTo('patrol', { distanceToPlayer: 99, alertRange: 9 });

// Gameplay state
const items = new ItemRegistry();
items.register({ id: 'relic', name: 'Ritual Relic', maxStack: 3, weight: 1 });
let inventory = new Inventory(items, { capacity: 8, maxWeight: 20 });
const stats = new SurvivalStats({ hungerDrainPerSecond: 0, thirstDrainPerSecond: 0, staminaRegenPerSecond: 16 });
const saveManager = new SaveManager<HorrorSaveData>(new LocalStorageSaveStorage('aether3d:horror:'), { schemaVersion: 1 });

let collectedRelics = new Set<number>();
let flashlightOn = true;
let gameMode: 'menu' | 'playing' | 'paused' | 'gameover' | 'victory' = 'menu';
let attackCooldown = 0;
let elapsed = 0;

const input = new InputManager(window)
  .bindKey('forward', 'KeyW')
  .bindKey('forward', 'ArrowUp')
  .bindKey('backward', 'KeyS')
  .bindKey('backward', 'ArrowDown')
  .bindKey('left', 'KeyA')
  .bindKey('left', 'ArrowLeft')
  .bindKey('right', 'KeyD')
  .bindKey('right', 'ArrowRight')
  .bindKey('sprint', 'ShiftLeft')
  .bindKey('sprint', 'ShiftRight')
  .bindKey('jump', 'Space')
  .bindKey('interact', 'KeyE')
  .bindKey('flashlight', 'KeyF')
  .bindKey('pause', 'Escape');

let audioCtx: AudioContext | null = null;
function playTone(freq: number, duration = 0.14): void {
  if (!optAudio.checked || typeof AudioContext === 'undefined') return;
  audioCtx ??= new AudioContext();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
  osc.connect(gain).connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
}

function resetRun(saved?: HorrorSaveData): void {
  inventory = new Inventory(items, { capacity: 8, maxWeight: 20 });
  stats.respawn();
  collectedRelics = new Set(saved?.collectedRelics ?? []);
  if (collectedRelics.size > 0) inventory.addItem('relic', collectedRelics.size);
  stats.health = saved?.health ?? stats.maxHealth;
  stats.stamina = saved?.stamina ?? stats.maxStamina;
  flashlightOn = saved?.flashlightOn ?? optFlashlight.checked;
  const p = saved?.playerPos ?? [0, 1.2, 11];
  playerMesh.position.set(p[0], p[1], p[2]);
  playerBody.velocity.set(0, 0, 0);
  stalkerMesh.position.set(10, 1.15, -6);
  navAgent.position.copy(stalkerMesh.position);
  navAgent.clearPath();
  relicMeshes.forEach((m, idx) => {
    m.visible = !collectedRelics.has(idx);
  });
  exitGate.material.color.setHex(collectedRelics.size >= 3 ? 0x33aa66 : 0x883333);
}

async function refreshContinueButton(): Promise<void> {
  try {
    const existing = await saveManager.load('slot1');
    btnContinue.disabled = existing === null;
  } catch {
    btnContinue.disabled = true;
  }
}
void refreshContinueButton();

btnPlay.addEventListener('click', () => {
  resetRun();
  gameMode = 'playing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
});

btnContinue.addEventListener('click', async () => {
  const loaded = await saveManager.load('slot1');
  if (!loaded) return;
  resetRun(loaded.data);
  gameMode = 'playing';
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
});

btnSettings.addEventListener('click', () => {
  menuButtons.classList.add('hidden');
  settingsPanel.classList.remove('hidden');
});
btnSettingsBack.addEventListener('click', () => {
  settingsPanel.classList.add('hidden');
  menuButtons.classList.remove('hidden');
});

btnResume.addEventListener('click', () => {
  gameMode = 'playing';
  pauseOverlay.classList.add('hidden');
  saveFeedback.textContent = '';
});

btnSave.addEventListener('click', async () => {
  await saveManager.save('slot1', {
    playerPos: [playerMesh.position.x, playerMesh.position.y, playerMesh.position.z],
    health: stats.health,
    stamina: stats.stamina,
    collectedRelics: [...collectedRelics],
    flashlightOn,
  });
  saveFeedback.textContent = 'Saved to slot1.';
  void refreshContinueButton();
});

btnRestart.addEventListener('click', () => {
  resetRun();
  gameMode = 'playing';
  pauseOverlay.classList.add('hidden');
  menuOverlay.classList.add('hidden');
  hud.classList.remove('hidden');
});

btnMainMenu.addEventListener('click', () => {
  gameMode = 'menu';
  pauseOverlay.classList.add('hidden');
  hud.classList.add('hidden');
  menuTitle.textContent = 'SHADOW HOLLOW';
  menuSubtitle.textContent = 'Aether3D Survival Horror Reference Game';
  menuOverlay.classList.remove('hidden');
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

engine.systems.add({
  id: 'horror-gameplay',
  update(_world, dt) {
    input.update();
    try {
      elapsed += dt;

      if (input.wasPressed('pause') && (gameMode === 'playing' || gameMode === 'paused')) {
        gameMode = gameMode === 'playing' ? 'paused' : 'playing';
        pauseOverlay.classList.toggle('hidden', gameMode !== 'paused');
        saveFeedback.textContent = '';
      }

      if (gameMode !== 'playing') return;

    if (input.wasPressed('flashlight')) {
      flashlightOn = !flashlightOn;
      playTone(520, 0.06);
    }
    flashlight.intensity = flashlightOn ? 16 : 0;

    const moveX = (input.isPressed('right') ? 1 : 0) - (input.isPressed('left') ? 1 : 0);
    const moveZ = (input.isPressed('backward') ? 1 : 0) - (input.isPressed('forward') ? 1 : 0);
    const wantsSprint = input.isPressed('sprint') && (moveX !== 0 || moveZ !== 0);
    const sprinting = wantsSprint && stats.consumeStamina(22 * dt);
    stats.update(dt, sprinting);

    const speed = sprinting ? 8.2 : 4.8;
    const len = Math.hypot(moveX, moveZ) || 1;
    playerBody.velocity.x = (moveX / len) * speed * (moveX !== 0 || moveZ !== 0 ? 1 : 0);
    playerBody.velocity.z = (moveZ / len) * speed * (moveX !== 0 || moveZ !== 0 ? 1 : 0);
    if (input.wasPressed('jump') && playerMesh.position.y <= 0.72) {
      playerBody.velocity.y = 6.2;
    }

    physics.advance(dt);
    playerMesh.position.x = Math.max(-16.5, Math.min(16.5, playerMesh.position.x));
    playerMesh.position.z = Math.max(-16.5, Math.min(16.5, playerMesh.position.z));

    // Third-person camera & flashlight
    camera.position.set(playerMesh.position.x, playerMesh.position.y + 4.4, playerMesh.position.z + 6.4);
    camera.lookAt(playerMesh.position);
    flashlight.position.set(playerMesh.position.x, playerMesh.position.y + 0.8, playerMesh.position.z);
    flashlight.lookAt(new Vector3(playerMesh.position.x + moveX * 4, playerMesh.position.y + 0.4, playerMesh.position.z - 6 + moveZ * 4));

    // Relics & Exit Gate interaction
    let nearRelic = -1;
    relicMeshes.forEach((m, idx) => {
      if (!m.visible) return;
      m.position.y = 0.8 + Math.sin(elapsed * 2.5 + idx) * 0.14;
      if (m.position.distanceTo(playerMesh.position) < 2.1) nearRelic = idx;
    });

    if (nearRelic !== -1) {
      promptText.textContent = 'Press [E] to collect Ritual Relic';
      promptText.classList.remove('hidden');
      if (input.wasPressed('interact')) {
        collectedRelics.add(nearRelic);
        relicMeshes[nearRelic]!.visible = false;
        inventory.addItem('relic', 1);
        playTone(760, 0.18);
        if (collectedRelics.size >= 3) {
          exitGate.material.color.setHex(0x33aa66);
        }
      }
    } else if (collectedRelics.size >= 3 && exitGate.position.distanceTo(playerMesh.position) < 2.6) {
      promptText.textContent = 'Press [E] to escape Shadow Hollow';
      promptText.classList.remove('hidden');
      if (input.wasPressed('interact')) {
        gameMode = 'victory';
        hud.classList.add('hidden');
        menuTitle.textContent = 'ESCAPED';
        menuSubtitle.textContent = 'You collected all 3 relics and escaped Shadow Hollow.';
        menuOverlay.classList.remove('hidden');
      }
    } else {
      promptText.classList.add('hidden');
    }

    // Stalker AI perception & damage
    const distToPlayer = stalkerMesh.position.distanceTo(playerMesh.position);
    const alertRange = (flashlightOn ? 11 : 6.5) + (sprinting ? 4 : 0);
    stalkerAI.update({ distanceToPlayer: distToPlayer, alertRange }, dt);
    stalkerMesh.position.copy(navAgent.position);

    attackCooldown = Math.max(0, attackCooldown - dt);
    if (distToPlayer < 1.35 && attackCooldown === 0) {
      attackCooldown = 1.1;
      stats.applyDamage(25);
      playTone(140, 0.25);
      if (!stats.isAlive) {
        gameMode = 'gameover';
        hud.classList.add('hidden');
        menuTitle.textContent = 'YOU DIED';
        menuSubtitle.textContent = 'The stalker caught you in Shadow Hollow.';
        menuOverlay.classList.remove('hidden');
      }
    }

    atmosphereParticles.update(dt);

    // Update HUD
    healthFill.style.width = `${(stats.health / stats.maxHealth) * 100}%`;
    staminaFill.style.width = `${(stats.stamina / stats.maxStamina) * 100}%`;
    objectiveText.textContent = collectedRelics.size >= 3 ? 'Escape through the Green Gate!' : `Relics: ${collectedRelics.size} / 3`;
    inventoryText.textContent = `Inventory: ${inventory.getCount('relic')} Relic(s)`;
    aiAlertText.textContent = stalkerAI.currentState === 'chase' ? 'Stalker: CHASING YOU!' : 'Stalker: Patrolling';
    aiAlertText.className = stalkerAI.currentState === 'chase' ? 'alert-chase' : 'alert-quiet';
    } finally {
      input.endFrame();
    }
  },
});

engine.setScene(scene);
engine.setCamera(camera);
engine.start();
