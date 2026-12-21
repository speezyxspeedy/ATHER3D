import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Vector3 } from '../packages/math/dist/index.js';
import { Mesh, SceneNode } from '../packages/scene/dist/index.js';
import { Heightmap, Noise2D, TerrainChunk } from '../packages/terrain/dist/index.js';
import { NavAgent, NavGrid } from '../packages/navigation/dist/index.js';
import { Profiler } from '../packages/profiler/dist/index.js';
import { createProject, runCli } from '../packages/cli/dist/index.js';
import {
  AddNodeCommand,
  EditorSession,
  SetTransformCommand,
} from '../packages/editor/dist/index.js';

test('Noise2D, Heightmap, and TerrainChunk generate deterministic terrain geometry and dispose', () => {
  const noiseA = new Noise2D(42);
  const noiseB = new Noise2D(42);
  assert.equal(noiseA.fbm(1.25, 2.5), noiseB.fbm(1.25, 2.5));

  const map = Heightmap.fromNoise(9, 9, noiseA, { amplitude: 4, scale: 0.2 });
  const chunk = new TerrainChunk(map, { width: 16, depth: 16, segmentsX: 8, segmentsZ: 8 });
  const pos = chunk.geometry.getAttribute('position');
  assert.ok(pos);
  assert.equal(pos.count, 81);
  assert.ok(Number.isFinite(chunk.getHeightAtWorld(0, 0)));

  chunk.dispose();
  assert.equal(chunk.geometry.disposed, true);
  assert.equal(chunk.material.disposed, true);
});

test('NavGrid finds A* paths around obstacles and NavAgent follows waypoints', () => {
  const grid = new NavGrid(6, 6, { cellSize: 1 });
  // Vertical wall at x = 2 from z = 0..4
  for (let z = 0; z < 5; z++) grid.setWalkable(2, z, false);

  const path = grid.findPath(new Vector3(0.5, 0, 0.5), new Vector3(4.5, 0, 0.5));
  assert.ok(path);
  assert.ok(path.length >= 6);
  // Path must go around z=5
  assert.ok(path.some((p) => p.z > 5));

  // Completely block x = 2
  grid.setWalkable(2, 5, false);
  assert.equal(grid.findPath(new Vector3(0.5, 0, 0.5), new Vector3(4.5, 0, 0.5)), null);

  const agent = new NavAgent({ speed: 10 });
  agent.position.set(0, 0, 0);
  agent.setPath([new Vector3(5, 0, 0), new Vector3(5, 0, 5)]);
  assert.equal(agent.isMoving, true);
  agent.update(0.5);
  assert.ok(Math.abs(agent.position.x - 5) < 1e-4);
  agent.update(0.5);
  assert.ok(Math.abs(agent.position.z - 5) < 1e-4);
  assert.equal(agent.isMoving, false);
});

test('Profiler tracks frame timing and nested CPU scopes', () => {
  const profiler = new Profiler(10);
  profiler.beginFrame(100);
  profiler.beginScope('physics', 102);
  profiler.endScope('physics', 107);
  profiler.measure('render', () => {});
  const frameMs = profiler.endFrame(116);
  assert.equal(frameMs, 16);

  const snap = profiler.getSnapshot();
  assert.equal(snap.frameCount, 1);
  assert.equal(snap.lastFrameMs, 16);
  assert.ok(Math.abs(snap.fps - 62.5) < 0.01);
  assert.equal(snap.scopes.find((s) => s.name === 'physics')?.lastMs, 5);
});

test('CLI scaffolds a project and runs info, list-templates, and doctor', () => {
  const out = [];
  const err = [];
  const io = { stdout: (l) => out.push(l), stderr: (l) => err.push(l) };

  assert.equal(runCli(['info'], io), 0);
  assert.equal(runCli(['list-templates'], io), 0);
  assert.equal(runCli(['doctor'], io), 0);
  assert.equal(err.length, 0);

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aether-cli-test-'));
  try {
    const projectDir = path.join(tempDir, 'my-game');
    const files = createProject(projectDir, { template: 'physics-game', name: 'my-game' });
    assert.equal(files.length, 4);
    assert.ok(fs.existsSync(path.join(projectDir, 'package.json')));
    assert.ok(fs.existsSync(path.join(projectDir, 'src', 'main.ts')));
    assert.throws(() => createProject(projectDir), /not empty/);

    const fpsDir = path.join(tempDir, 'fps-starter');
    createProject(fpsDir, { template: 'fps-arena', name: 'fps-starter' });
    assert.ok(fs.readFileSync(path.join(fpsDir, 'src', 'main.ts'), 'utf8').includes('enablePostProcessing'));

    const carDir = path.join(tempDir, 'car-starter');
    createProject(carDir, { template: 'automotive-showcase', name: 'car-starter' });
    assert.ok(fs.readFileSync(path.join(carDir, 'package.json'), 'utf8').includes('@aether3d/vehicles'));
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('EditorSession supports undo/redo, save/load, and isolated play/stop runtime', () => {
  const session = new EditorSession();
  const box = Mesh.createBox({ size: 2 });
  box.name = 'HeroBox';

  session.execute(new AddNodeCommand(session.scene, box));
  assert.equal(session.scene.children.length, 1);

  session.execute(new SetTransformCommand(box, { position: new Vector3(3, 4, 5) }));
  assert.equal(box.position.x, 3);

  session.history.undo();
  assert.equal(box.position.x, 0);
  session.history.redo();
  assert.equal(box.position.x, 3);

  // Play mode isolates runtime mutations from authoring scene
  const runtimeScene = session.play();
  assert.equal(session.mode, 'play');
  const runtimeBox = runtimeScene.children[0];
  assert.ok(runtimeBox instanceof SceneNode);
  runtimeBox.position.set(99, 99, 99);
  assert.throws(() => session.execute(new SetTransformCommand(box, { position: new Vector3(1, 1, 1) })), /play mode/);

  session.stop();
  assert.equal(session.mode, 'edit');
  assert.equal(box.position.x, 3);

  const saved = session.saveSceneJson();
  const reloaded = session.loadSceneJson(saved);
  assert.equal(reloaded.children.length, 1);
  assert.equal(reloaded.children[0].position.x, 3);
});
