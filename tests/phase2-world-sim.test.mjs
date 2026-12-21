import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Vector3 } from '../packages/math/dist/index.js';
import { BoxGeometry, PlaneGeometry } from '../packages/geometry/dist/index.js';
import { MeshStandardMaterial } from '../packages/materials/dist/index.js';
import {
  FloatingOriginController,
  Group,
  HierarchicalLODCluster,
  Mesh,
  Scene,
  SceneNode,
  SurfaceDecalSystem,
  WorldStreamingManager,
  createImpostorCardGeometry,
} from '../packages/scene/dist/index.js';
import { WorldGenerator } from '../packages/terrain/dist/index.js';
import {
  createBollardGeometry,
  createStreetBenchGeometry,
  createStreetSignGeometry,
  generateProceduralBuildingGeometry,
} from '../packages/modeling/dist/index.js';
import {
  CapsuleCollider,
  CharacterController,
  ClothSimulation,
  PhysicsBodyPro,
  PhysicsSimulationPro,
  PlaneCollider,
  RopeSimulation,
  canLayersCollide,
  sweepSphereAABB,
} from '../packages/gameplay/dist/index.js';
import { ShallowWaterField, WaterSurface } from '../packages/water/dist/index.js';
import { FluidSmokeGrid2D } from '../packages/particles/dist/index.js';
import {
  DestructibleSystem,
  FootprintAndTrackSpawner,
  InteractiveDoor,
  SurfaceDisplacementGrid,
  WorldWindField,
  generateCityDistrict,
} from '../packages/engine/dist/index.js';

test('WorldGenerator builds deterministic biomes, overrides, caves, POIs, and roads', () => {
  const gen = new WorldGenerator({ seed: 2026, maxElevation: 38, canyonStrength: 0.9, riverStrength: 0.8 });
  const t0 = performance.now();
  const regA = gen.generateWorldRegion(0, 0, 96, 32, { generateCaves: true, scatterDensity: 0.5 });
  const genMs = performance.now() - t0;

  const genDup = new WorldGenerator({ seed: 2026, maxElevation: 38, canyonStrength: 0.9, riverStrength: 0.8 });
  const regB = genDup.generateWorldRegion(0, 0, 96, 32);
  assert.equal(regA.samples.length, 33 * 33);
  assert.equal(regA.samples[100].height, regB.samples[100].height);
  assert.ok(regA.caveMesh && regA.caveMesh.getAttribute('position').count > 0);
  const caveD = gen.sampleCaveDensity(12, -8, 14);
  assert.ok(caveD >= 0 && caveD <= 1);

  gen.addOverride({
    id: 'airstrip',
    kind: 'flatten',
    centerX: 10,
    centerZ: 10,
    radius: 12,
    falloff: 2,
    targetHeight: 12.5,
  });
  gen.addOverride({
    id: 'city_zone',
    kind: 'biome_pin',
    centerX: 40,
    centerZ: -20,
    radius: 14,
    biome: 'urban',
  });
  gen.addOverride({
    id: 'clear_yard',
    kind: 'clear_foliage',
    centerX: 10,
    centerZ: 10,
    radius: 12,
  });
  const flatSample = gen.sampleAt(10, 10);
  assert.ok(Math.abs(flatSample.height - 12.5) < 0.01);
  assert.equal(flatSample.foliageAllowed, false);
  const urbanSample = gen.sampleAt(40, -20);
  assert.equal(urbanSample.dominantBiome, 'urban');

  const pois = [
    { id: 'p1', kind: 'settlement', x: 0, y: 2, z: 0, radius: 10, biome: 'plains' },
    { id: 'p2', kind: 'watchtower', x: 55, y: 8, z: 40, radius: 10, biome: 'mountain' },
    { id: 'p3', kind: 'harbor', x: -60, y: 1, z: 45, radius: 10, biome: 'coast' },
  ];
  const roads = gen.generateRoadNetwork(pois, 160, 12);
  assert.ok(roads.length >= 2);
  assert.ok(roads[0].points.length === 13 && roads[0].length > 30);

  regA.dispose();
  regB.dispose();
  console.log(`TEST_BENCHMARK WorldGenerator.generateWorldRegion(96m,32res+caves)=${genMs.toFixed(2)}ms`);
});

test('WorldStreamingManager, FloatingOriginController, HLOD, and Impostor cards manage budget & precision', () => {
  let unloadedCount = 0;
  const streamer = new WorldStreamingManager(
    {
      loadCell(cx, cz) {
        return { cx, cz };
      },
      unloadCell() {
        unloadedCount++;
      },
      estimateBytes() {
        return 700 * 1024; // 700 KB per cell
      },
    },
    { cellSize: 64, loadRadius: 1, unloadRadius: 5, maxLoadsPerFrame: 2, maxResidentBytes: 1024 * 1024 },
  );

  streamer.update(new Vector3(0, 0, 0), new Vector3(1, 0, 0));
  streamer.update(new Vector3(192, 0, 0), new Vector3(1, 0, 0));
  const stats = streamer.getStats();
  assert.ok(stats.totalBytes <= 1024 * 1024 + 700 * 1024, 'LRU eviction constrains total resident bytes');
  assert.ok(unloadedCount >= 2 && stats.loadsExecuted >= 4);

  const origin = new FloatingOriginController(500);
  const worldRoot = new SceneNode();
  const camPos = new Vector3(1200, 10, -800);
  const shift = origin.update(camPos, [worldRoot]);
  assert.ok(shift !== null);
  assert.ok(Math.hypot(camPos.x, camPos.z) < 500);
  const absPos = origin.toWorldPosition(camPos);
  assert.ok(Math.abs(absPos.x - 1200) < 1e-4 && Math.abs(absPos.z + 800) < 1e-4);

  const hlod = new HierarchicalLODCluster(45);
  const detailMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial());
  const proxyGeo = createImpostorCardGeometry(2.4, 3.6, true);
  assert.equal(proxyGeo.getAttribute('position').count, 8);
  hlod.detailedRoot.add(detailMesh);
  hlod.proxyRoot.add(new Mesh(proxyGeo, new MeshStandardMaterial()));

  hlod.update(new Vector3(0, 0, 10));
  assert.equal(hlod.detailedRoot.visible, true);
  assert.equal(hlod.proxyRoot.visible, false);

  hlod.update(new Vector3(0, 0, 90));
  assert.equal(hlod.detailedRoot.visible, false);
  assert.equal(hlod.proxyRoot.visible, true);
  streamer.dispose();
  proxyGeo.dispose();
});

test('ProceduralArchitecture & CityGenerator produce navigable multi-floor buildings, props, and urban districts', () => {
  const sky = generateProceduralBuildingGeometry({
    kind: 'skyscraper',
    style: 'modern_glass',
    floors: 4,
    includeInterior: true,
    includeBalconies: true,
    includeRooftopDetails: true,
    seed: 12,
  });
  assert.equal(sky.floors, 4);
  assert.ok(sky.rooms.length >= 4);
  assert.ok(sky.colliders.length >= 6);
  assert.ok(sky.structureGeometry.getAttribute('position').count > 24);
  assert.ok(sky.glassGeometry.getAttribute('position').count > 24);
  assert.ok(sky.interiorGeometry.getAttribute('position').count > 24);
  sky.dispose();

  const ruined = generateProceduralBuildingGeometry({
    kind: 'industrial',
    floors: 2,
    damageLevel: 0.75,
    seed: 99,
  });
  assert.ok(ruined.structureGeometry.getAttribute('position').count > 0);
  ruined.dispose();

  const bench = createStreetBenchGeometry();
  const bollard = createBollardGeometry();
  const sign = createStreetSignGeometry();
  assert.ok(bench.getAttribute('position').count > 0);
  assert.ok(bollard.getAttribute('position').count > 0);
  assert.ok(sign.getAttribute('position').count > 0);
  bench.dispose();
  bollard.dispose();
  sign.dispose();

  const district = generateCityDistrict({
    blocksX: 2,
    blocksZ: 2,
    style: 'residential_midrise',
    damageRatio: 0.35,
    seed: 77,
  });
  assert.equal(district.buildingCount, 8);
  assert.ok(district.colliders.length >= 8);
  district.dispose();
});

test('PhysicsSimulationPro, CharacterController, CCD, Cloth, and Rope solve stably', () => {
  assert.equal(canLayersCollide({ layer: 1, mask: 2 }, { layer: 2, mask: 1 }), true);
  assert.equal(canLayersCollide({ layer: 1, mask: 4 }, { layer: 2, mask: 1 }), false);
  const cap = new CapsuleCollider(0.4, 0.9);
  const pl = new PlaneCollider(new Vector3(0, 1, 0), 0);
  assert.equal(cap.kind, 'capsule');
  assert.equal(pl.kind, 'plane');

  const sweep = sweepSphereAABB(new Vector3(-5, 1, 0), new Vector3(10, 0, 0), 0.5, new Vector3(0, 1, 0), new Vector3(1, 1, 1));
  assert.equal(sweep.hit, true);
  assert.ok(sweep.toi > 0.25 && sweep.toi < 0.45);

  const world = new PhysicsSimulationPro();
  const ground = new SceneNode();
  world.addBody(new PhysicsBodyPro('floor', ground, { kind: 'plane', isStatic: true }));

  const trigNode = new SceneNode();
  trigNode.position.set(0, 1, 0);
  let entered = 0;
  let exited = 0;
  const triggerBody = new PhysicsBodyPro('zone', trigNode, { kind: 'sphere', radius: 1.5, isStatic: true, isTrigger: true });
  triggerBody.triggerCallbacks = {
    onEnter: () => entered++,
    onExit: () => exited++,
  };
  world.addBody(triggerBody);

  const ballNode = new SceneNode();
  ballNode.position.set(0, 1.2, 0);
  const ball = new PhysicsBodyPro('ball', ballNode, { kind: 'sphere', radius: 0.45, ccdEnabled: true, filter: { layer: 2, mask: 1 | 2 } });
  const anchorNode = new SceneNode();
  anchorNode.position.set(0, 2.5, 0);
  const anchor = new PhysicsBodyPro('anchor', anchorNode, { kind: 'sphere', radius: 0.25, isStatic: true });
  world.addBody(ball).addBody(anchor);
  world.addJoint({ kind: 'distance', bodyA: anchor, bodyB: ball, restDistance: 1.5, stiffness: 0.9, damping: 0.1 });

  const hitCast = world.sphereCast(new Vector3(-4, 1, 0), new Vector3(1, 0, 0), 0.3, 10);
  assert.ok(hitCast !== null);
  assert.ok(world.overlapSphere(new Vector3(0, 1, 0), 2).length >= 2);
  assert.equal(world.extractDebugAabbs().length, 3);

  world.step(0.016, 2);
  assert.equal(entered, 1);
  ballNode.position.set(8, 1.2, 0);
  world.step(0.016, 1);
  assert.equal(exited, 1);

  const ctrlNode = new SceneNode();
  const ctrl = new CharacterController(ctrlNode, new Vector3(0, 0, 0));
  ctrl.stepOffset = 0.45;
  ctrl.moveAndSlide(new Vector3(0, -0.05, 0), [{ minX: -2, maxX: 2, minY: 0, maxY: 0.35, minZ: -2, maxZ: 2 }]);
  assert.equal(ctrl.grounded, true);
  assert.ok(Math.abs(ctrl.position.y - 0.35) < 1e-4);

  const cloth = new ClothSimulation(8, 8, 2, 2, true);
  cloth.step(0.016, new Vector3(8, 0, 4), -9.81, 4);
  assert.equal(cloth.positions[1], 2); // pinned top row stays anchored
  assert.ok(cloth.positions[(7 * 8 + 4) * 3 + 2] !== 0); // bottom deflects in wind

  const rope = new RopeSimulation(8, new Vector3(0, 5, 0), new Vector3(4, 5, 0), true);
  rope.step(0.016, -9.81, 4);
  assert.equal(rope.nodes[0].y, 5);
  assert.equal(rope.nodes[rope.nodes.length - 1].y, 5);
  assert.ok(rope.nodes[4].y < 5);
});

test('DestructibleSystem Phase 2 supports materials, vertex denting, dependency cascade, and destruction LOD', () => {
  const scene = new Scene();
  const ds = new DestructibleSystem(scene, { maxActiveShards: 40 });
  const baseGeo = new BoxGeometry(1, 1, 1);
  const supportMesh = new Mesh(baseGeo, new MeshStandardMaterial({ color: 0x6b5842 }));
  supportMesh.position.set(0, 0.5, 0);
  const roofMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x88bbee }));
  roofMesh.position.set(0, 1.5, 0);
  const farMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x7a7f86 }));
  farMesh.position.set(200, 0.5, 0);
  scene.add(supportMesh, roofMesh, farMesh);

  const support = ds.register({ mesh: supportMesh, maxHp: 60, materialKind: 'metal', floorY: 0 });
  const roof = ds.register({ mesh: roofMesh, maxHp: 40, materialKind: 'glass', floorY: 0 });
  const farConcrete = ds.register({ mesh: farMesh, maxHp: 20, materialKind: 'concrete', lodDistanceCutoff: 50 });
  support.addDependent(roof);

  assert.equal(support.damageStage, 'pristine');
  ds.damageProp(support, 20, new Vector3(0, 0.5, 0.4));
  assert.equal(support.damageStage, 'cracked');
  ds.damageProp(support, 25, new Vector3(0, 0.5, 0.4));
  assert.equal(support.damageStage, 'breached');

  // Destroying support cascades collapse to dependent glass roof
  ds.damageProp(support, 30, new Vector3(0, 0.5, 0.4), new Vector3(0, 1, 6));
  assert.equal(support.shattered, true);
  assert.equal(roof.shattered, true);
  assert.ok(ds.shardCount > 0);

  // Far prop beyond lodDistanceCutoff shatters without spawning shard meshes
  const shardsBeforeFar = ds.shardCount;
  ds.damageProp(farConcrete, 50, farMesh.position, new Vector3(0, 1, 6));
  assert.equal(farConcrete.shattered, true);
  assert.equal(ds.shardCount, shardsBeforeFar);
  ds.dispose();
});

test('ShallowWaterField PDE, FluidSmokeGrid2D combustion, Wind, SurfaceDisplacement, Door & Footprints work cleanly', () => {
  const water = new WaterSurface({ width: 12, depth: 12, segmentsX: 16, segmentsZ: 16 });
  const sw = new ShallowWaterField({ cols: 32, rows: 32, width: 12, depth: 12 });
  assert.equal(sw.simulationType, 'shallow_water_pde');
  sw.setObstacleCircle(2, 2, 1.2, true);
  sw.addSplashImpulse(0, 0, 1.8, -1.1, true);
  assert.ok(sw.droplets.length >= 3);
  sw.step(0.016);
  sw.applyToWaterSurface(water, true);
  assert.notEqual(sw.sampleHeightAt(0, 0), 0);

  const fluid = new FluidSmokeGrid2D({ width: 24, height: 32 });
  assert.equal(fluid.simulationType, 'eulerian_grid_pde');
  fluid.injectPlume(0.5, 0.2, 3, 1.0, 1.2, 0.2, 2.5);
  fluid.applyWind(0.3, 0);
  fluid.step(0.03);
  const comb = fluid.evaluateCombustionOutputs();
  assert.ok(comb.intensity > 0 && comb.peakTemp > 0 && comb.heatDistortionStrength > 0);
  const rgba = fluid.toRgbaSmokeTextureBytes();
  assert.equal(rgba.length, 24 * 32 * 4);

  const wind = new WorldWindField();
  wind.addBlastPulse(new Vector3(0, 0, 0), 0, 22, 30);
  const wSample = wind.sampleAt(new Vector3(2.8, 0, 0), 0.1);
  assert.ok(wSample.length() > 5);

  const disp = new SurfaceDisplacementGrid(24, 24, 12, 12);
  disp.stampDepression(1, 1, 0.8, 0.22);
  assert.ok(disp.sampleDisplacementAt(1, 1) < -0.05);

  const doorNode = new SceneNode();
  const door = new InteractiveDoor('bay_door', doorNode, 90);
  assert.equal(door.toggle(), true);
  door.update(0.2);
  assert.ok(door.currentAngle > 0.5);

  const scene = new Scene();
  const decals = new SurfaceDecalSystem(scene, { maxDecals: 16 });
  const fp = new FootprintAndTrackSpawner(decals, 1.0);
  assert.equal(fp.update(new Vector3(0, 0, 0), 0, true, disp), false);
  assert.equal(fp.update(new Vector3(0, 0, 1.4), 0, true, disp), true);
  assert.equal(fp.count, 1);

  disp.dispose();
  fp.dispose();
  water.dispose();
});
