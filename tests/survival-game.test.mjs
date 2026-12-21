import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../packages/math/dist/index.js';
import { DirectionalLight, PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import { EditableMesh } from '../packages/modeling/dist/index.js';
import { ScriptGraph } from '../packages/visual-scripting/dist/index.js';
import { exportBinaryStl, exportObj } from '../packages/exporters/dist/index.js';
import { parseObj, parseStl } from '../packages/loaders/dist/index.js';
import { Heightmap, Noise2D, TerrainChunk } from '../packages/terrain/dist/index.js';
import { WaterSurface } from '../packages/water/dist/index.js';
import { ParticleEmitter } from '../packages/particles/dist/index.js';
import { PrefabRegistry } from '../packages/prefabs/dist/index.js';
import { Inventory, ItemRegistry } from '../packages/inventory/dist/index.js';
import { CraftingStation, SurvivalStats } from '../packages/survival/dist/index.js';
import { QuestRegistry, QuestTracker } from '../packages/quests/dist/index.js';
import { NavAgent, NavGrid } from '../packages/navigation/dist/index.js';
import { StateMachine } from '../packages/ai/dist/index.js';
import { UIProgressBar, UIRoot } from '../packages/ui/dist/index.js';
import { MemorySaveStorage, SaveManager } from '../packages/save/dist/index.js';
import { createMockRenderer } from '../packages/testing/dist/index.js';

test('EditableMesh modeling + OBJ/STL export + loader roundtrip', () => {
  const box = EditableMesh.createBox(1, 1, 1);
  box.insetFace(2, 0.25);
  box.extrudeFace(2, 0.5);
  box.subdivide();
  const geo = box.toBufferGeometry();
  assert.ok(geo.getAttribute('position').count > 24);
  const expectedTriangleVertexCount = geo.index ? geo.index.length : geo.getAttribute('position').count;

  const objText = exportObj(geo, 'ModeledCrate');
  const reloadedObj = parseObj(objText);
  assert.equal(reloadedObj.name, 'ModeledCrate');
  assert.equal(reloadedObj.geometry.getAttribute('position').count, expectedTriangleVertexCount);

  const stlBytes = exportBinaryStl(geo);
  const reloadedStl = parseStl(stlBytes);
  assert.equal(reloadedStl.geometry.getAttribute('position').count, expectedTriangleVertexCount);
});

test('ScriptGraph evaluates data pins, branches, and serializes/deserializes cleanly', () => {
  const graph = new ScriptGraph();
  graph.setVariable('score', 10);
  graph.addNode('start', 'OnEvent', { event: 'pickup' });
  graph.addNode('getScore', 'GetVariable', { name: 'score' });
  graph.addNode('add', 'MathAdd', { b: 5 });
  graph.addNode('setScore', 'SetVariable', { name: 'score' });
  graph.addNode('cmp', 'Compare', { op: '>=', b: 15 });
  graph.addNode('branch', 'Branch');
  graph.addNode('unlock', 'SetVariable', { name: 'unlocked', value: true });

  graph.connectData('getScore', 'value', 'add', 'a');
  graph.connectData('add', 'result', 'setScore', 'value');
  graph.connectData('add', 'result', 'cmp', 'a');
  graph.connectData('cmp', 'result', 'branch', 'condition');

  graph.connectExec('start', 'out', 'setScore');
  graph.connectExec('setScore', 'out', 'branch');
  graph.connectExec('branch', 'true', 'unlock');

  graph.trigger('pickup');
  assert.equal(graph.getVariable('score'), 15);
  assert.equal(graph.getVariable('unlocked'), true);

  const reloaded = ScriptGraph.deserialize(graph.serialize());
  reloaded.trigger('pickup');
  assert.equal(reloaded.getVariable('score'), 20);
});

test('Reference Survival Game integrates terrain, water, weather, AI, crafting, building, HUD, and save/load', async () => {
  // 1. World: Terrain + Water + Weather Particles + Day/Night Sun
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 200);
  camera.position.set(0, 8, 12);
  scene.activeCamera = camera;

  const sun = new DirectionalLight(0xfff2cc, 1);
  scene.add(sun);

  const noise = new Noise2D(777);
  const terrain = new TerrainChunk(Heightmap.fromNoise(17, 17, noise, { amplitude: 3 }), {
    width: 32,
    depth: 32,
  });
  const water = new WaterSurface({ width: 32, depth: 32, segmentsX: 8, segmentsZ: 8 });
  water.position.set(0, -0.5, 0);
  const rain = new ParticleEmitter({ maxParticles: 32, emissionRate: 16, shape: 'box', boxExtents: [8, 0, 8] });
  scene.add(camera, terrain, water, rain);

  // 2. Prefabs + Building
  const prefabs = new PrefabRegistry();
  prefabs.register({ id: 'shelter', mesh: { geometry: 'box', size: 2, color: 0x886644 } });

  // 3. Player Survival + Inventory + Crafting + Quests
  const items = new ItemRegistry();
  items.register({ id: 'wood', name: 'Wood', maxStack: 20, weight: 0.5 });
  items.register({ id: 'shelter_kit', name: 'Shelter Kit', maxStack: 1, weight: 3 });

  const inventory = new Inventory(items, { capacity: 12, maxWeight: 50 });
  inventory.addItem('wood', 6);

  const crafting = new CraftingStation();
  crafting.registerRecipe({
    id: 'build_shelter_kit',
    ingredients: [{ itemId: 'wood', quantity: 4 }],
    outputItemId: 'shelter_kit',
    outputQuantity: 1,
  });
  assert.equal(crafting.startCraft('build_shelter_kit', inventory), true);
  assert.equal(inventory.getCount('shelter_kit'), 1);

  // Place built shelter prefab in world
  const shelterNode = prefabs.instantiate('shelter', { position: [4, terrain.getHeightAtWorld(4, 4), 4] });
  scene.add(shelterNode);

  // 4. Quests
  const quests = new QuestRegistry();
  quests.register({
    id: 'survive_night',
    title: 'Build Shelter',
    objectives: [{ id: 'place_shelter', description: 'Place a shelter', targetCount: 1 }],
  });
  const questTracker = new QuestTracker(quests);
  questTracker.acceptQuest('survive_night');
  questTracker.advanceObjective('survive_night', 'place_shelter', 1);
  assert.equal(questTracker.getStatus('survive_night'), 'completed');

  // 5. Enemy AI + Navigation
  const navGrid = new NavGrid(10, 10, { cellSize: 1 });
  const enemyAgent = new NavAgent({ speed: 3 });
  const path = navGrid.findPath(new Vector3(0.5, 0, 0.5), new Vector3(4.5, 0, 4.5));
  assert.ok(path);
  enemyAgent.setPath(path);
  const enemyAI = new StateMachine();
  enemyAI.addState('chase', { onUpdate: (_ctx, dt) => enemyAgent.update(dt) });
  enemyAI.transitionTo('chase', {});
  enemyAI.update({}, 0.5);
  assert.ok(enemyAgent.position.x > 0 || enemyAgent.position.z > 0);

  // 6. Survival stats + UI HUD + Render frame + Save/Load
  const stats = new SurvivalStats();
  stats.update(1, false);
  rain.update(0.25);
  water.update(0.25);

  const hud = new UIRoot(1280, 720);
  const healthBar = new UIProgressBar(stats.health / stats.maxHealth, { x: 16, y: 16, width: 200, height: 16 });
  hud.add(healthBar);
  hud.resize(1280, 720);
  assert.equal(healthBar.value, 1);

  const renderer = createMockRenderer();
  renderer.render(scene, camera);
  assert.equal(renderer.renderCalls.length, 1);

  const saveManager = new SaveManager(new MemorySaveStorage());
  await saveManager.autosave({
    health: stats.health,
    inventory: inventory.serialize(),
    quests: questTracker.serialize(),
  });
  const loaded = await saveManager.load('autosave');
  assert.ok(loaded);
  assert.equal(loaded.data.health, stats.health);

  hud.dispose();
  renderer.dispose();
  terrain.dispose();
  water.dispose();
  rain.dispose();
});
