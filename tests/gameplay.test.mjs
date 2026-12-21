import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AnimationClip,
  AnimationPlayer,
  AudioClip,
  AudioSystem,
  AssetKey,
  AssetManager,
  BoxCollider,
  InputManager,
  PhysicsWorld,
  RigidBody,
  SceneNode,
  SphereCollider,
  Vector3,
} from '../packages/engine/dist/index.js';

class FakeAudioParam {
  value = 0;
}

class FakeAudioNode {
  connections = [];
  connect(node) { this.connections.push(node); }
  disconnect() { this.connections.length = 0; }
}

class FakeAudioContext {
  state = 'suspended';
  destination = {};
  listener = Object.fromEntries([
    'positionX', 'positionY', 'positionZ',
    'forwardX', 'forwardY', 'forwardZ',
    'upX', 'upY', 'upZ',
  ].map((name) => [name, new FakeAudioParam()]));
  sources = [];
  panners = [];
  decodedByteLength = 0;

  createGain() {
    return Object.assign(new FakeAudioNode(), { gain: new FakeAudioParam() });
  }
  createBufferSource() {
    const source = Object.assign(new FakeAudioNode(), {
      playbackRate: new FakeAudioParam(),
      loop: false,
      buffer: null,
      onended: null,
      started: null,
      start(when, offset) { this.started = { when, offset }; },
      stop() { this.onended?.(); },
    });
    this.sources.push(source);
    return source;
  }
  createPanner() {
    const panner = Object.assign(new FakeAudioNode(), {
      positionX: new FakeAudioParam(),
      positionY: new FakeAudioParam(),
      positionZ: new FakeAudioParam(),
      orientationX: new FakeAudioParam(),
      orientationY: new FakeAudioParam(),
      orientationZ: new FakeAudioParam(),
    });
    this.panners.push(panner);
    return panner;
  }
  async decodeAudioData(data) {
    this.decodedByteLength = data.byteLength;
    return { duration: 3, numberOfChannels: 2 };
  }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
}

test('input actions track edges, alternate bindings, focus loss, and disposal', () => {
  const target = new EventTarget();
  const input = new InputManager(target);
  input.bindKey('move-forward', 'KeyW').bindKey('move-forward', 'ArrowUp');
  input.bindKey('move-backward', 'KeyS');

  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW', repeat: false }));
  assert.equal(input.isPressed('move-forward'), true);
  assert.equal(input.wasPressed('move-forward'), true);
  assert.equal(input.getAxis('move-forward', 'move-backward'), 1);
  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowUp', repeat: false }));
  target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyW' }));
  assert.equal(input.isPressed('move-forward'), true);
  target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'ArrowUp' }));
  assert.equal(input.wasReleased('move-forward'), true);

  input.endFrame();
  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyS', repeat: false }));
  target.dispatchEvent(new Event('blur'));
  assert.equal(input.isPressed('move-backward'), false);
  assert.equal(input.wasReleased('move-backward'), true);
  input.dispose();
  assert.throws(() => input.bindKey('jump', 'Space'), /disposed/);
});

test('input manager combines mouse and gamepad actions and polls analog axes', () => {
  const target = new EventTarget();
  const pad = {
    buttons: [{ pressed: false, value: 0 }],
    axes: [0],
  };
  const input = new InputManager(target, { gamepadProvider: () => [pad] });
  input.bindKey('fire', 'KeyF')
    .bindMouseButton('fire', 0)
    .bindGamepadButton('confirm', 0, 0)
    .bindGamepadAxis('look-x', 0, 0, { deadzone: 0.2 });

  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF', repeat: false }));
  target.dispatchEvent(Object.assign(new Event('mousedown'), { button: 0 }));
  target.dispatchEvent(Object.assign(new Event('keyup'), { code: 'KeyF' }));
  assert.equal(input.isPressed('fire'), true);
  target.dispatchEvent(Object.assign(new Event('mouseup'), { button: 0 }));
  assert.equal(input.isPressed('fire'), false);
  assert.equal(input.wasPressed('fire'), true);
  assert.equal(input.wasReleased('fire'), true);

  target.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: 5, movementY: -2 }));
  target.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: 120 }));
  assert.deepEqual(input.getPointerDelta(), { x: 5, y: -2 });
  assert.equal(input.getWheelDelta(), 120);

  pad.buttons[0] = { pressed: true, value: 1 };
  pad.axes[0] = 0.6;
  input.update();
  assert.equal(input.isPressed('confirm'), true);
  assert.equal(input.wasPressed('confirm'), true);
  assert.equal(input.isPressed('look-x'), true);
  assert.ok(Math.abs(input.getValue('look-x') - 0.5) < 1e-9);

  pad.buttons[0] = { pressed: false, value: 0 };
  pad.axes[0] = 0.1;
  input.update();
  assert.equal(input.isPressed('confirm'), false);
  assert.equal(input.wasReleased('confirm'), true);
  assert.equal(input.isPressed('look-x'), false);
  assert.equal(input.getValue('look-x'), 0);
  pad.connected = true;
  pad.buttons[0] = { pressed: true, value: 1 };
  pad.axes[0] = 0.8;
  input.update();
  assert.equal(input.isPressed('confirm'), true);
  pad.connected = false;
  input.update();
  assert.equal(input.isPressed('confirm'), false);
  assert.equal(input.getValue('look-x'), 0);
  input.endFrame();
  assert.deepEqual(input.getPointerDelta(), { x: 0, y: 0 });
  assert.equal(input.getWheelDelta(), 0);
  assert.throws(() => input.bindGamepadButton('bad', -1, 0), /index/);
  assert.throws(() => input.bindGamepadButton('alternate-confirm', 0, 0, 0.7), /same threshold/);
  assert.throws(() => input.bindGamepadAxis('look-x', 0, 0, { deadzone: 0.3 }), /same options/);
  input.dispose();
});

test('asset manager deduplicates loads, reference-counts releases, and retries failures', async () => {
  const manager = new AssetManager();
  const key = new AssetKey('environment');
  let loadCount = 0;
  let disposeCount = 0;
  const asset = { dispose() { disposeCount++; } };
  const first = manager.load(key, async () => { loadCount++; return asset; });
  const second = manager.load(key, async () => { loadCount++; return {}; });
  assert.equal(await first, asset);
  assert.equal(await second, asset);
  assert.equal(loadCount, 1);
  assert.equal(manager.get(key), asset);
  assert.equal(manager.release(key), true);
  assert.equal(disposeCount, 0);
  assert.equal(manager.release(key), true);
  assert.equal(disposeCount, 1);
  assert.equal(manager.release(key), false);

  const retryKey = new AssetKey('retry');
  await assert.rejects(manager.load(retryKey, async () => { throw new Error('network'); }), /network/);
  assert.equal(manager.has(retryKey), false);
  assert.equal(await manager.load(retryKey, async () => 42), 42);
  manager.dispose();
  assert.throws(() => manager.load(new AssetKey('late'), async () => null), /disposed/);
});

test('released in-flight assets abort and dispose late results', async () => {
  const manager = new AssetManager();
  const key = new AssetKey('slow');
  let finish;
  let disposed = 0;
  const pending = manager.load(
    key,
    () => new Promise((resolve) => { finish = resolve; }),
    () => { disposed++; },
  );
  await Promise.resolve();
  assert.equal(manager.release(key), true);
  finish({ payload: true });
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(disposed, 1);
});

test('audio system decodes, spatializes, controls, and cleans up audio voices', async () => {
  const context = new FakeAudioContext();
  const audio = new AudioSystem({ context, masterVolume: 0.5 });
  const sourceData = new Uint8Array([1, 2, 3]).buffer;
  const clip = await audio.decode(sourceData);
  assert.equal(clip.durationSeconds, 3);
  assert.equal(context.decodedByteLength, 3);
  await audio.resume();
  assert.equal(context.state, 'running');
  audio.setMasterVolume(0.75);
  assert.equal(audio.masterGain.gain.value, 0.75);

  const root = new SceneNode();
  root.position.x = 10;
  const listener = new SceneNode();
  listener.position.x = 1;
  const emitter = new SceneNode();
  emitter.position.z = -2;
  root.add(listener, emitter);
  audio.setListener(listener);
  const voice = audio.play(clip, {
    loop: true,
    offsetSeconds: 0.5,
    playbackRate: 1.25,
    spatialNode: emitter,
  });
  assert.equal(voice.isPlaying, true);
  assert.equal(voice.playbackRate, 1.25);
  assert.equal(context.sources[0].started.offset, 0.5);
  audio.update();
  assert.equal(context.listener.positionX.value, 11);
  assert.equal(context.panners[0].positionX.value, 10);
  assert.equal(context.panners[0].positionZ.value, -2);
  assert.equal(context.panners[0].orientationZ.value, -1);
  voice.volume = 0.2;
  assert.equal(voice.volume, 0.2);
  voice.stop();
  assert.equal(voice.isPlaying, false);
  assert.throws(() => audio.play(clip, { offsetSeconds: 3 }), /offset/);
  assert.throws(() => audio.play({}, {}), /AudioClip/);
  await audio.dispose();
  assert.equal(context.state, 'running');
  assert.throws(() => audio.update(), /disposed/);
});

test('animation player interpolates transforms, loops, and finishes finite clips', () => {
  const node = new SceneNode();
  const clip = new AnimationClip('walk', [
    { node, property: 'position', times: [0, 1], values: [0, 0, 0, 2, 0, 0] },
    { node, property: 'scale', times: [0, 1], values: [1, 1, 1, 2, 2, 2] },
    { node, property: 'rotation', times: [0, 1], values: [0, 0, 0, 1, 0, 0, 1, 0] },
  ]);
  const player = new AnimationPlayer().play(clip, { loop: false });
  player.update(0.5);
  assert.equal(node.position.x, 1);
  assert.equal(node.scale.x, 1.5);
  assert.ok(Math.abs(Math.hypot(
    node.rotation.x, node.rotation.y, node.rotation.z, node.rotation.w,
  ) - 1) < 1e-6);
  player.update(0.5);
  assert.equal(player.finished, true);
  assert.equal(player.playing, false);
  assert.equal(node.position.x, 2);

  player.play(clip, { loop: true });
  player.update(1.25);
  assert.equal(player.timeSeconds, 0.25);
  assert.equal(node.position.x, 0.5);
  assert.throws(() => player.update(-1), /delta/);
  const paddedClip = new AnimationClip('hold-final-pose', [
    { node, property: 'position', times: [0, 1], values: [0, 0, 0, 2, 0, 0] },
  ], 2);
  paddedClip.apply(1.5);
  assert.equal(node.position.x, 2);
  assert.throws(() => new AnimationClip('bad', [
    { node, property: 'position', times: [0, 1], values: [0, 0, 0, 1, 0, 0] },
    { node, property: 'position', times: [0, 1], values: [0, 0, 0, 1, 0, 0] },
  ]), /duplicate/);
});

test('fixed-step physics resolves sphere and box contacts with explicit transform limits', () => {
  const root = new SceneNode();
  const ground = new SceneNode();
  ground.position.y = -0.5;
  root.add(ground);
  const ball = new SceneNode();
  ball.position.y = 0.3;
  root.add(ball);

  const world = new PhysicsWorld({ fixedDeltaSeconds: 1 / 60, maxSubsteps: 2 });
  world.addBody(new RigidBody(ground, new BoxCollider(new Vector3(5, 0.5, 5)), { type: 'static' }));
  const body = new RigidBody(ball, new SphereCollider(0.5));
  world.addBody(body);
  assert.equal(world.advance(1 / 60), 1);
  assert.ok(ball.position.y > 0.3);
  assert.equal(world.contactCount, 1);
  assert.equal(world.advance(0.2), 2);
  assert.ok(world.droppedTimeSeconds > 0);
  assert.throws(() => world.addBody(body), /already/);

  const transformedParent = new SceneNode();
  transformedParent.position.x = 1;
  const unsupportedNode = new SceneNode();
  transformedParent.add(unsupportedNode);
  assert.throws(() => world.addBody(new RigidBody(unsupportedNode, new SphereCollider(1))), /identity-transformed/);
  const zeroScaleNode = new SceneNode();
  zeroScaleNode.scale.y = 0;
  assert.throws(() => world.addBody(new RigidBody(zeroScaleNode, new SphereCollider(1))), /non-zero/);
  const nonFiniteRotationNode = new SceneNode();
  nonFiniteRotationNode.rotation.x = Number.NaN;
  assert.throws(() => world.addBody(new RigidBody(nonFiniteRotationNode, new SphereCollider(1))), /finite/);
  assert.throws(() => new BoxCollider(new Vector3(1, 0, 1)), /half-extents/);
});

test('physics spatial hash prunes sparse pairs and handles oversized colliders', () => {
  const sparseWorld = new PhysicsWorld({ broadphaseCellSize: 2 });
  sparseWorld.gravity.set(0, 0, 0);
  for (let index = 0; index < 32; index++) {
    const node = new SceneNode();
    node.position.x = index * 10;
    sparseWorld.addBody(new RigidBody(node, new SphereCollider(0.5)));
  }
  sparseWorld.step();
  assert.equal(sparseWorld.broadphasePairCount, 0);

  const largeWorld = new PhysicsWorld({ broadphaseCellSize: 1 });
  largeWorld.gravity.set(0, 0, 0);
  const largeBox = new SceneNode();
  const nearbySphere = new SceneNode();
  nearbySphere.position.x = 99.5;
  largeWorld.addBody(new RigidBody(
    largeBox,
    new BoxCollider(new Vector3(100, 100, 100)),
    { type: 'static' },
  ));
  largeWorld.addBody(new RigidBody(nearbySphere, new SphereCollider(0.5)));
  largeWorld.step();
  assert.equal(largeWorld.broadphasePairCount, 1);
  assert.equal(largeWorld.contactCount, 1);
});

test('physics raycasts return nearest sphere and box surface hits', () => {
  const world = new PhysicsWorld();
  const sphereNode = new SceneNode();
  const boxNode = new SceneNode();
  boxNode.position.x = 4;
  world.addBody(new RigidBody(sphereNode, new SphereCollider(1), { type: 'static' }));
  world.addBody(new RigidBody(
    boxNode,
    new BoxCollider(new Vector3(1, 1, 1)),
    { type: 'static' },
  ));

  const nearest = world.raycast(new Vector3(-3, 0, 0), new Vector3(4, 0, 0));
  assert.equal(nearest.body.node, sphereNode);
  assert.equal(nearest.distance, 2);
  assert.equal(nearest.normal.x, -1);
  assert.equal(world.raycast(new Vector3(-3, 0, 0), new Vector3(1, 0, 0), 1), null);

  const boxHit = world.raycast(new Vector3(2, 0, 0), new Vector3(1, 0, 0));
  assert.equal(boxHit.body.node, boxNode);
  assert.equal(boxHit.distance, 1);
  assert.equal(boxHit.normal.x, -1);
  assert.throws(() => world.raycast(new Vector3(), new Vector3()), /direction/);
});
