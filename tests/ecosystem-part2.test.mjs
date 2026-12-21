import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from '../packages/math/dist/index.js';
import { AssetRegistry } from '../packages/assets/dist/index.js';
import { WaterSurface } from '../packages/water/dist/index.js';
import { UIButton, UILabel, UIProgressBar, UIRoot } from '../packages/ui/dist/index.js';
import {
  NetworkChannel,
  StateReplicator,
  createLoopbackTransports,
} from '../packages/networking/dist/index.js';

test('AssetRegistry resolves dependency graphs, detects cycles, tracks ref-counts, and unloads', async () => {
  const disposed = [];
  const registry = new AssetRegistry();
  registry.registerType(
    'json',
    async (desc, ctx) => ({ id: desc.id, deps: [...ctx.dependencies.keys()] }),
    (_asset, desc) => disposed.push(desc.id),
  );

  registry.register({ id: 'tex', uri: '/tex.png', type: 'json' });
  registry.register({ id: 'mat', uri: '/mat.json', type: 'json', dependencies: ['tex'] });
  registry.register({ id: 'model', uri: '/model.glb', type: 'json', dependencies: ['mat'] });

  const progress = [];
  const model = await registry.load('model', { onProgress: (p) => progress.push(p) });
  assert.deepEqual(model.deps, ['mat']);
  assert.equal(progress.length, 3);
  assert.equal(registry.getRefCount('tex'), 1);

  registry.release('model');
  assert.deepEqual(disposed, ['model', 'mat', 'tex']);

  // Cycle detection
  registry.register({ id: 'a', uri: '/a', type: 'json', dependencies: ['b'] });
  registry.register({ id: 'b', uri: '/b', type: 'json', dependencies: ['a'] });
  assert.throws(() => registry.resolveLoadOrder('a'), /Circular asset dependency/);
});

test('WaterSurface animates waves, updates normals, and disposes cleanly', () => {
  const water = new WaterSurface({ width: 10, depth: 10, segmentsX: 4, segmentsZ: 4 });
  const v0 = water.geometry.version;
  const h0 = water.getHeightAt(1, 2, 0);
  water.update(1.25);
  const h1 = water.getHeightAt(1, 2, 1.25);
  assert.ok(water.geometry.version > v0);
  assert.notEqual(h0, h1);

  water.dispose();
  assert.equal(water.geometry.disposed, true);
  assert.equal(water.material.disposed, true);
});

test('UIRoot computes anchored layouts and dispatches pointer hover/click events', () => {
  const root = new UIRoot(800, 600);
  const label = new UILabel('Score: 0', { x: 16, y: 16, width: 120, height: 24 });
  const bar = new UIProgressBar(0.75, { anchor: 'top-center', y: 16, width: 200, height: 16 });
  const btn = new UIButton('Play', { anchor: 'center', width: 140, height: 40 });
  root.add(label, bar, btn);
  root.resize(800, 600);

  assert.equal(bar.computedRect.x, 300);
  assert.equal(btn.computedRect.x, 330);
  assert.equal(btn.computedRect.y, 280);

  let clicks = 0;
  btn.events.on('click', () => clicks++);

  root.handlePointerMove(350, 300);
  assert.equal(btn.hovered, true);
  root.handlePointerDown(350, 300);
  assert.equal(btn.pressed, true);
  root.handlePointerUp(350, 300);
  assert.equal(btn.pressed, false);
  assert.equal(clicks, 1);

  root.dispose();
});

test('NetworkChannel exchanges packets over loopback and StateReplicator interpolates snapshots', async () => {
  const [clientTransport, serverTransport] = createLoopbackTransports();
  await clientTransport.connect();
  await serverTransport.connect();

  const clientChannel = new NetworkChannel(clientTransport);
  const serverChannel = new NetworkChannel(serverTransport);

  const received = [];
  serverChannel.on('input', (data, seq) => received.push({ data, seq }));
  clientChannel.send('input', { jump: true });

  assert.equal(received.length, 1);
  assert.deepEqual(received[0], { data: { jump: true }, seq: 1 });

  const replicator = new StateReplicator();
  replicator.pushSnapshot('player-1', {
    timestampMs: 100,
    position: [0, 0, 0],
    rotation: [0, 0, 0, 1],
  });
  replicator.pushSnapshot('player-1', {
    timestampMs: 200,
    position: [10, 0, 0],
    rotation: [0, 0, 0, 1],
  });

  const pos = new Vector3();
  const rot = new Quaternion();
  assert.equal(replicator.sample('player-1', 150, pos, rot), true);
  assert.ok(Math.abs(pos.x - 5) < 1e-5);

  clientChannel.dispose();
  serverChannel.dispose();
  clientTransport.close();
  serverTransport.close();
});
