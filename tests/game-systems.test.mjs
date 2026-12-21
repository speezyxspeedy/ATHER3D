import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, Scene } from '../packages/scene/dist/index.js';
import { MeshPhysicalMaterial } from '../packages/materials/dist/index.js';
import { PrefabRegistry, createDefaultGamePrefabRegistry } from '../packages/prefabs/dist/index.js';
import { Inventory, ItemRegistry } from '../packages/inventory/dist/index.js';
import { QuestRegistry, QuestTracker } from '../packages/quests/dist/index.js';
import { MemorySaveStorage, SaveManager } from '../packages/save/dist/index.js';
import { CraftingStation, SurvivalStats } from '../packages/survival/dist/index.js';
import { deserializeScene, serializeScene } from '../packages/serialization/dist/index.js';

test('PrefabRegistry resolves inheritance, nested children, overrides, and detects cycles', () => {
  const prefabs = new PrefabRegistry();
  prefabs.register({
    id: 'crate-base',
    mesh: { geometry: 'box', size: 1, color: 0x885522 },
  });
  prefabs.register({
    id: 'crate-gold',
    baseId: 'crate-base',
    mesh: { geometry: 'box', color: 0xffcc33, metalness: 0.9 },
  });
  prefabs.register({
    id: 'camp',
    children: [{ prefabId: 'crate-gold', name: 'LootCrate', position: [2, 0, 0] }],
  });

  const camp = prefabs.instantiate('camp', { position: [10, 0, 0] });
  assert.equal(camp.position.x, 10);
  assert.equal(camp.children.length, 1);
  const child = camp.children[0];
  assert.ok(child instanceof Mesh);
  assert.equal(child.name, 'LootCrate');
  assert.equal(child.worldMatrix.elements[12], 12);

  prefabs.register({ id: 'cyc-a', baseId: 'cyc-b' });
  prefabs.register({ id: 'cyc-b', baseId: 'cyc-a' });
  assert.throws(() => prefabs.instantiate('cyc-a'), /Circular prefab inheritance/);

  const gamePrefabs = createDefaultGamePrefabRegistry();
  const barrier = gamePrefabs.instantiate('armored-barrier', { rotationEuler: [0, Math.PI / 2, 0] });
  assert.ok(barrier instanceof Mesh);
  assert.ok(barrier.geometry.getAttribute('position').count > 24);
  assert.ok(Math.abs(barrier.rotation.y) > 0.6);

  const bollard = gamePrefabs.instantiate('street-bollard');
  assert.ok(bollard instanceof Mesh);
  assert.ok(bollard.material instanceof MeshPhysicalMaterial);
  assert.equal(bollard.material.anisotropy, 0.35);
});

test('Survival + Inventory + Crafting + Quests + Save integration workflow', async () => {
  const items = new ItemRegistry();
  items.register({ id: 'wood', name: 'Wood', maxStack: 20, weight: 0.5 });
  items.register({ id: 'stone', name: 'Stone', maxStack: 20, weight: 1 });
  items.register({ id: 'campfire', name: 'Campfire', maxStack: 5, weight: 2 });
  items.register({ id: 'axe', name: 'Stone Axe', equipSlot: 'hand', maxDurability: 50, weight: 1.5 });

  const inventory = new Inventory(items, { capacity: 10, maxWeight: 30 });
  assert.equal(inventory.addItem('wood', 5), 5);
  assert.equal(inventory.addItem('stone', 3), 3);
  assert.equal(inventory.addItem('axe', 1), 1);
  inventory.equipFromSlot(2);
  assert.equal(inventory.getEquipped('hand')?.itemId, 'axe');

  const station = new CraftingStation();
  station.registerRecipe({
    id: 'craft-campfire',
    ingredients: [
      { itemId: 'wood', quantity: 3 },
      { itemId: 'stone', quantity: 2 },
    ],
    outputItemId: 'campfire',
    outputQuantity: 1,
    durationSeconds: 1.5,
  });

  assert.equal(station.startCraft('craft-campfire', inventory), true);
  assert.equal(inventory.getCount('wood'), 2);
  assert.equal(station.update(1.0, inventory), false);
  assert.equal(station.update(0.6, inventory), true);
  assert.equal(inventory.getCount('campfire'), 1);

  const quests = new QuestRegistry();
  quests.register({
    id: 'first-fire',
    title: 'Build a Campfire',
    objectives: [{ id: 'craft', description: 'Craft a campfire', targetCount: 1 }],
    reward: { experience: 50 },
  });
  const tracker = new QuestTracker(quests);
  tracker.acceptQuest('first-fire');
  tracker.advanceObjective('first-fire', 'craft', 1);
  assert.equal(tracker.getStatus('first-fire'), 'completed');

  const stats = new SurvivalStats();
  stats.armor = 20;
  stats.applyDamage(30); // absorbs 15 in armor, 15 in health -> health=85, armor=5
  assert.equal(stats.health, 85);
  assert.equal(stats.armor, 5);

  // Save & restore full game state (scene + inventory + quests)
  const scene = new Scene();
  scene.add(Mesh.createBox({ size: 1 }));
  const storage = new MemorySaveStorage();
  const saveManager = new SaveManager(storage, { schemaVersion: 1 });
  await saveManager.save('slot-1', {
    scene: serializeScene(scene),
    inventory: inventory.serialize(),
    quests: tracker.serialize(),
  });

  const loaded = await saveManager.load('slot-1');
  assert.ok(loaded);
  const restoredScene = deserializeScene(loaded.data.scene);
  const restoredInv = Inventory.deserialize(items, loaded.data.inventory);
  const restoredQuests = new QuestTracker(quests);
  restoredQuests.loadSerialized(loaded.data.quests);

  assert.equal(restoredScene.children.length, 1);
  assert.equal(restoredInv.getCount('campfire'), 1);
  assert.equal(restoredInv.getEquipped('hand')?.itemId, 'axe');
  assert.equal(restoredQuests.getStatus('first-fire'), 'completed');

  // Verify corruption detection
  const raw = await storage.read('slot-1');
  await storage.write('slot-1', raw.replace('"campfire"', '"tampered"'));
  await assert.rejects(saveManager.load('slot-1'), /integrity checksum verification/);
});
