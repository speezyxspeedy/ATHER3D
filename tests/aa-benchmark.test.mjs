import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from '../packages/math/dist/index.js';
import { BoxGeometry } from '../packages/geometry/dist/index.js';
import { MeshStandardMaterial } from '../packages/materials/dist/index.js';
import { InstancedMesh, PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import { Heightmap, Noise2D, TerrainChunk } from '../packages/terrain/dist/index.js';
import { WaterSurface } from '../packages/water/dist/index.js';
import { ParticleEmitter, ParticleSystem } from '../packages/particles/dist/index.js';
import { NavAgent, NavGrid } from '../packages/navigation/dist/index.js';
import { AssetRegistry } from '../packages/assets/dist/index.js';
import { Profiler } from '../packages/profiler/dist/index.js';
import { createMockRenderer } from '../packages/testing/dist/index.js';

test('Phase 6 AA system stress test: large terrain, 256 instanced props, water, particles, 8 nav agents, async assets, and profiler', async () => {
  const profiler = new Profiler(10);
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 500);
  camera.position.set(0, 20, 40);
  scene.add(camera);

  // 1. Large terrain (65x65 = 4,225 vertices, 8,192 triangles)
  const noise = new Noise2D(101);
  const terrain = new TerrainChunk(Heightmap.fromNoise(65, 65, noise, { amplitude: 8, octaves: 4 }), {
    width: 128,
    depth: 128,
    segmentsX: 64,
    segmentsZ: 64,
  });
  scene.add(terrain);

  // 2. 256 instanced vegetation/rock props
  const propMesh = new InstancedMesh(
    new BoxGeometry(1, 3, 1),
    new MeshStandardMaterial({ color: 0x336633 }),
    256,
  );
  const m = new Matrix4();
  for (let i = 0; i < 256; i++) {
    const x = (i % 16) * 6 - 45;
    const z = Math.floor(i / 16) * 6 - 45;
    const y = terrain.getHeightAtWorld(x, z);
    m.makeTranslation(x, y + 1.5, z);
    propMesh.setMatrixAt(i, m);
  }
  scene.add(propMesh);

  // 3. Water & particles
  const water = new WaterSurface({ width: 128, depth: 128, segmentsX: 16, segmentsZ: 16 });
  const particles = new ParticleSystem();
  const weather = new ParticleEmitter({ maxParticles: 128, emissionRate: 64, shape: 'box', boxExtents: [32, 0, 32] });
  particles.add(weather);
  scene.add(water, weather);

  // 4. 32x32 Navigation grid + 8 agents
  const grid = new NavGrid(32, 32, { cellSize: 4, originX: -64, originZ: -64 });
  const agents = Array.from({ length: 8 }, (_, idx) => {
    const agent = new NavAgent({ speed: 5 });
    const start = new Vector3(-50 + idx * 4, 0, -50);
    const goal = new Vector3(40, 0, 40 - idx * 4);
    agent.position.copy(start);
    const path = grid.findPath(start, goal);
    assert.ok(path && path.length > 0);
    agent.setPath(path);
    return agent;
  });

  // 5. Async AssetRegistry streaming
  const assets = new AssetRegistry();
  assets.registerType('chunk', async (desc) => ({ id: desc.id, loaded: true }));
  assets.register({ id: 'sector-0-0', uri: '/chunks/0-0.json', type: 'chunk' });
  const chunkAsset = await assets.load('sector-0-0');
  assert.deepEqual(chunkAsset, { id: 'sector-0-0', loaded: true });

  // 6. Simulate 5 profiled frames
  const renderer = createMockRenderer();
  for (let frame = 0; frame < 5; frame++) {
    profiler.beginFrame();
    profiler.measure('simulation', () => {
      water.update(frame * 0.016);
      particles.update(0.016);
      for (const a of agents) a.update(0.016);
    });
    profiler.measure('render', () => {
      renderer.render(scene, camera);
    });
    profiler.endFrame();
  }

  const snapshot = profiler.getSnapshot();
  assert.equal(snapshot.frameCount, 5);
  assert.ok(snapshot.avgFrameMs >= 0);
  assert.equal(snapshot.scopes.length, 2);

  renderer.dispose();
  particles.dispose();
  water.dispose();
  terrain.dispose();
  assets.dispose();
});
