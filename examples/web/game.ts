import {
  AmbientLight,
  BoxCollider,
  BoxGeometry,
  DirectionalLight,
  Engine,
  Group,
  InputManager,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  PhysicsWorld,
  RigidBody,
  Scene,
  SphereCollider,
  SphereGeometry,
  Vector3,
} from '@aether3d/engine';

type GameState = 'ready' | 'playing' | 'paused' | 'won';

interface Crystal {
  readonly node: Mesh;
  readonly baseY: number;
  collected: boolean;
}

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Crystal Run page is missing required element "${selector}".`);
  return element;
}

const canvas = requiredElement<HTMLCanvasElement>('#viewport');
const scoreElement = requiredElement<HTMLElement>('#score');
const timerElement = requiredElement<HTMLElement>('#timer');
const objectiveElement = requiredElement<HTMLElement>('#objective');
const noticeElement = requiredElement<HTMLElement>('#notice');
const overlay = requiredElement<HTMLElement>('#overlay');
const overlayKicker = requiredElement<HTMLElement>('#overlay-kicker');
const overlayTitle = requiredElement<HTMLElement>('#overlay-title');
const overlayDescription = requiredElement<HTMLElement>('#overlay-description');
const overlayAction = requiredElement<HTMLButtonElement>('#overlay-action');
const pauseButton = requiredElement<HTMLButtonElement>('#pause');

const rendererSelection = new URLSearchParams(location.search).get('renderer') === 'webgpu' ? 'webgpu' : 'auto';
const engine = new Engine({ renderer: rendererSelection, antialias: rendererSelection !== 'webgpu' });
const scene = new Scene();
scene.backgroundColor = 0x09131c;
scene.add(new AmbientLight(0xbde9ef, 0.33));
const sunlight = new DirectionalLight(0xffe6bd, 1.7);
sunlight.position.set(-5, 9, 7);
sunlight.lookAt(new Vector3(0, 0, 0));
scene.add(sunlight);

const physics = new PhysicsWorld({ fixedDeltaSeconds: 1 / 60, maxSubsteps: 8, broadphaseCellSize: 3 });
const input = new InputManager(window)
  .bindKey('forward', 'KeyW')
  .bindKey('forward', 'ArrowUp')
  .bindKey('backward', 'KeyS')
  .bindKey('backward', 'ArrowDown')
  .bindKey('left', 'KeyA')
  .bindKey('left', 'ArrowLeft')
  .bindKey('right', 'KeyD')
  .bindKey('right', 'ArrowRight')
  .bindKey('jump', 'Space')
  .bindKey('pause', 'Escape')
  .bindKey('reset', 'KeyR')
  .bindGamepadAxis('right', 0, 0, { deadzone: 0.18, pressThreshold: 0.08 })
  .bindGamepadAxis('left', 0, 0, { deadzone: 0.18, pressThreshold: 0.08, scale: -1 })
  .bindGamepadAxis('backward', 0, 1, { deadzone: 0.18, pressThreshold: 0.08 })
  .bindGamepadAxis('forward', 0, 1, { deadzone: 0.18, pressThreshold: 0.08, scale: -1 })
  .bindGamepadButton('jump', 0, 0);

const colors = {
  floor: new MeshLambertMaterial(0x122632),
  wall: new MeshLambertMaterial(0x28414a),
  obstacle: new MeshLambertMaterial(0x41616a),
  player: new MeshLambertMaterial(0x5de3c0),
  playerAccent: new MeshLambertMaterial(0xe9f8ef),
  crystal: new MeshLambertMaterial(0xffc66b),
  gate: new MeshLambertMaterial(0x49cdb2),
  gateTop: new MeshLambertMaterial(0x85e9d1),
};

function addStaticBox(
  name: string,
  position: readonly [number, number, number],
  size: readonly [number, number, number],
  material: MeshLambertMaterial,
): Mesh {
  const [width, height, depth] = size;
  const mesh = new Mesh(new BoxGeometry(width, height, depth), material);
  mesh.name = name;
  mesh.position.set(...position);
  scene.add(mesh);
  physics.addBody(new RigidBody(
    mesh,
    new BoxCollider(new Vector3(width / 2, height / 2, depth / 2)),
    { type: 'static' },
  ));
  return mesh;
}

addStaticBox('arena-floor', [0, -0.5, 0], [24, 1, 18], colors.floor);
addStaticBox('north-wall', [0, 0.8, -8.7], [24, 1.6, 0.6], colors.wall);
addStaticBox('south-wall', [0, 0.8, 8.7], [24, 1.6, 0.6], colors.wall);
addStaticBox('west-wall', [-11.7, 0.8, 0], [0.6, 1.6, 18], colors.wall);
addStaticBox('east-wall', [11.7, 0.8, 0], [0.6, 1.6, 18], colors.wall);

const obstacles: ReadonlyArray<{
  position: readonly [number, number, number];
  size: readonly [number, number, number];
}> = [
  { position: [-7, 0.65, -1.5], size: [2.4, 1.3, 1.8] },
  { position: [-2.4, 0.45, 1.1], size: [1.5, 0.9, 2.8] },
  { position: [3.1, 0.7, -1.7], size: [2.7, 1.4, 1.6] },
  { position: [7.2, 0.5, 3.2], size: [1.8, 1, 2.3] },
  { position: [-6.5, 0.5, 5], size: [2.2, 1, 1.4] },
];
obstacles.forEach(({ position, size }, index) => {
  addStaticBox(`cover-${index + 1}`, position, size, colors.obstacle);
});

const gateX = 0;
const gateZ = -7.65;
addStaticBox('exit-left-post', [-0.9, 1.3, gateZ], [0.32, 2.6, 0.36], colors.gate);
addStaticBox('exit-right-post', [0.9, 1.3, gateZ], [0.32, 2.6, 0.36], colors.gate);
addStaticBox('exit-header', [0, 2.55, gateZ], [2.1, 0.34, 0.4], colors.gateTop);
const exitPad = new Mesh(new BoxGeometry(2.4, 0.08, 1.3), new MeshLambertMaterial(0x1e6158));
exitPad.position.set(gateX, 0.04, gateZ + 0.55);
scene.add(exitPad);

const player = new Group();
player.name = 'player';
player.position.set(0, 0.44, 7.1);
const torso = new Mesh(new SphereGeometry(0.34, 20, 14), colors.player);
torso.scale.set(0.78, 1.12, 0.72);
const head = new Mesh(new SphereGeometry(0.19, 16, 12), colors.playerAccent);
head.position.y = 0.39;
const visor = new Mesh(new BoxGeometry(0.2, 0.09, 0.06), new MeshLambertMaterial(0x18323b));
visor.position.set(0, 0.42, -0.16);
const leftFoot = new Mesh(new BoxGeometry(0.16, 0.13, 0.27), colors.playerAccent);
leftFoot.position.set(-0.15, -0.34, -0.03);
const rightFoot = new Mesh(new BoxGeometry(0.16, 0.13, 0.27), colors.playerAccent);
rightFoot.position.set(0.15, -0.34, -0.03);
player.add(torso, head, visor, leftFoot, rightFoot);
scene.add(player);
const playerBody = new RigidBody(player, new SphereCollider(0.39), { friction: 0.75 });
physics.addBody(playerBody);

const crystalPositions: ReadonlyArray<readonly [number, number]> = [
  [-9, -5.8], [-4.3, -5.2], [2, -5.7], [8.8, -5.2],
  [-9, 2], [-3.9, 5.2], [3.4, 4.7], [9, 0.3],
];
const crystals: Crystal[] = crystalPositions.map(([x, z], index) => {
  const baseY = 0.95;
  const node = new Mesh(new SphereGeometry(0.24, 16, 12), colors.crystal);
  node.name = `crystal-${index + 1}`;
  node.position.set(x, baseY, z);
  scene.add(node);
  return { node, baseY, collected: false };
});

const camera = new PerspectiveCamera(50, 1, 0.1, 100);
camera.position.set(0, 9, 11);
camera.lookAt(player.position);
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);

let state: GameState = 'ready';
let collectedCount = 0;
let elapsedSeconds = 0;
let noticeTimeout: ReturnType<typeof setTimeout> | null = null;
const upAxis = new Vector3(0, 1, 0);

function setNotice(message: string): void {
  noticeElement.textContent = message;
  if (noticeTimeout !== null) clearTimeout(noticeTimeout);
  noticeTimeout = message ? setTimeout(() => { noticeElement.textContent = ''; }, 1800) : null;
}

function syncHud(): void {
  scoreElement.textContent = `${collectedCount} / ${crystals.length}`;
  const totalSeconds = Math.floor(elapsedSeconds);
  timerElement.textContent = `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
  objectiveElement.textContent = collectedCount === crystals.length
    ? 'All crystals found — reach the glowing gate!'
    : 'Find every crystal, then reach the exit.';
}

function showOverlay(): void {
  overlay.hidden = state === 'playing';
  pauseButton.disabled = state === 'ready' || state === 'won';
  if (state === 'ready') {
    overlayKicker.textContent = 'AETHER3D GAMEPLAY SAMPLE';
    overlayTitle.textContent = 'Crystal Run';
    overlayDescription.textContent = 'Collect all eight crystals and make it to the gate. Watch your footing around the blocks.';
    overlayAction.textContent = 'Start game';
  } else if (state === 'paused') {
    overlayKicker.textContent = 'TAKE A BREATHER';
    overlayTitle.textContent = 'Paused';
    overlayDescription.textContent = 'Your progress is safe. Jump back in when you are ready.';
    overlayAction.textContent = 'Resume';
  } else if (state === 'won') {
    overlayKicker.textContent = 'RUN COMPLETE';
    overlayTitle.textContent = 'Gate reached!';
    overlayDescription.textContent = `You gathered every crystal in ${timerElement.textContent}. Run it again and beat your time.`;
    overlayAction.textContent = 'Play again';
  }
}

function respawnPlayer(): void {
  player.position.set(0, 0.44, 7.1);
  playerBody.velocity.set(0, 0, 0);
}

function startNewRun(): void {
  collectedCount = 0;
  elapsedSeconds = 0;
  for (const crystal of crystals) {
    crystal.collected = false;
    crystal.node.visible = true;
  }
  respawnPlayer();
  state = 'playing';
  setNotice('');
  syncHud();
  showOverlay();
}

overlayAction.addEventListener('click', () => {
  if (state === 'won') startNewRun();
  else if (state === 'ready') {
    state = 'playing';
    showOverlay();
  } else if (state === 'paused') {
    state = 'playing';
    showOverlay();
  }
});

pauseButton.addEventListener('click', () => {
  if (state === 'playing') state = 'paused';
  else if (state === 'paused') state = 'playing';
  showOverlay();
});

engine.systems.add({
  id: 'crystal-run',
  update(_world, deltaSeconds) {
    input.update();
    if (input.wasPressed('pause')) {
      if (state === 'playing') state = 'paused';
      else if (state === 'paused') state = 'playing';
      showOverlay();
    }
    if (input.wasPressed('reset') && (state === 'playing' || state === 'paused')) startNewRun();
    if (state !== 'playing') {
      input.endFrame();
      return;
    }

    elapsedSeconds += deltaSeconds;
    let moveX = input.getValue('right') - input.getValue('left');
    let moveZ = input.getValue('backward') - input.getValue('forward');
    const magnitude = Math.hypot(moveX, moveZ);
    if (magnitude > 1) {
      moveX /= magnitude;
      moveZ /= magnitude;
    }
    playerBody.velocity.x = moveX * 5.1;
    playerBody.velocity.z = moveZ * 5.1;

    const grounded = player.position.y <= 0.47 && playerBody.velocity.y <= 0.2;
    if (input.wasPressed('jump') && grounded) playerBody.velocity.y = 7.1;

    physics.advance(deltaSeconds);
    if (player.position.y < -3 || Math.abs(player.position.x) > 13 || Math.abs(player.position.z) > 11) {
      respawnPlayer();
      setNotice('Back to the start — try another route.');
    }

    for (const crystal of crystals) {
      if (crystal.collected) continue;
      crystal.node.position.y = crystal.baseY + Math.sin(elapsedSeconds * 2.2 + crystal.baseY) * 0.12;
      crystal.node.rotation.setFromAxisAngle(upAxis, elapsedSeconds * 1.7);
      if (player.position.distanceToSquared(crystal.node.position) < 0.76 * 0.76) {
        crystal.collected = true;
        crystal.node.visible = false;
        collectedCount++;
        setNotice(`Crystal found · ${collectedCount} / ${crystals.length}`);
        syncHud();
      }
    }

    camera.position.set(player.position.x, player.position.y + 8.2, player.position.z + 10.2);
    camera.lookAt(new Vector3(player.position.x, player.position.y + 0.2, player.position.z - 1));
    if (collectedCount === crystals.length &&
        Math.hypot(player.position.x - gateX, player.position.z - gateZ) < 1.25) {
      state = 'won';
      showOverlay();
    }
    syncHud();
    input.endFrame();
  },
});

function resize(): void {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  engine.resize(Math.round(window.innerWidth * pixelRatio), Math.round(window.innerHeight * pixelRatio));
}

try {
  await engine.initialize(canvas);
  resize();
  window.addEventListener('resize', resize, { passive: true });
  window.addEventListener('pagehide', () => {
    if (noticeTimeout !== null) clearTimeout(noticeTimeout);
    input.dispose();
    engine.dispose();
  }, { once: true });
  engine.start();
  syncHud();
} catch (error) {
  overlay.hidden = false;
  overlayKicker.textContent = 'RENDERER ERROR';
  overlayTitle.textContent = 'Unable to start';
  overlayDescription.textContent = error instanceof Error ? error.message : String(error);
  overlayAction.hidden = true;
  throw error;
}
