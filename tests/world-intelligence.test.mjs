import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Ray, Vector3 } from '../packages/math/dist/index.js';
import { BoxGeometry, BufferAttribute, BufferGeometry, SphereGeometry } from '../packages/geometry/dist/index.js';
import { MeshBasicMaterial, MeshStandardMaterial } from '../packages/materials/dist/index.js';
import { BVHTree, LODGroup, Mesh, PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import { Profiler } from '../packages/profiler/dist/index.js';
import {
  DestructibleSystem,
  WeatherController,
  analyzeSceneQuality,
  applySafeSceneFixes,
  createFractureShards,
  generateProceduralEnvironment,
  resolveWeatherPreset,
} from '../packages/engine/dist/index.js';

test('LODGroup switches visibility by camera distance with hysteresis and BVHTree accelerates queries', () => {
  const lod = new LODGroup();
  const hi = new Mesh(new SphereGeometry(1, 16, 12), new MeshBasicMaterial());
  const mid = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  const lo = new Mesh(new BoxGeometry(0.5, 0.5, 0.5), new MeshBasicMaterial());

  lod.addLevel(lo, 40).addLevel(hi, 0).addLevel(mid, 15);
  assert.equal(lod.levels[0].distance, 0);
  assert.equal(lod.levels[1].distance, 15);
  assert.equal(lod.levels[2].distance, 40);

  lod.updateLod(new Vector3(0, 0, 5));
  assert.equal(lod.activeLevelIndex, 0);
  assert.equal(hi.visible, true);
  assert.equal(mid.visible, false);

  lod.updateLod(new Vector3(0, 0, 22));
  assert.equal(lod.activeLevelIndex, 1);
  assert.equal(hi.visible, false);
  assert.equal(mid.visible, true);

  lod.updateLod(new Vector3(0, 0, 60));
  assert.equal(lod.activeLevelIndex, 2);
  assert.equal(lo.visible, true);

  const scene = new Scene();
  const boxA = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
  boxA.position.set(0, 0, -5);
  const boxB = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial());
  boxB.position.set(18, 0, -5);
  scene.add(boxA, boxB);

  const bvh = BVHTree.fromScene(scene);
  assert.equal(bvh.size, 2);
  const rayHits = bvh.queryRay(new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1)));
  assert.equal(rayHits.length, 1);
  assert.equal(rayHits[0], boxA);

  const boxHits = bvh.queryBox(new Box3(new Vector3(16, -2, -7), new Vector3(20, 2, -3)));
  assert.deepEqual(boxHits, [boxB]);
});

test('SceneVisualAdvisor diagnoses scene defects and applySafeSceneFixes improves quality score', () => {
  const scene = new Scene();
  const srcBox = new BoxGeometry(25, 1, 25);
  // Intentionally build position-only geometry (no normals) and leave scene unlit + missing atmosphere
  const bareGeo = new BufferGeometry();
  const srcPos = srcBox.getAttribute('position');
  assert.ok(srcPos);
  bareGeo.setAttribute('position', srcPos);
  if (srcBox.index) bareGeo.setIndex(srcBox.index);
  const bareMat = new MeshStandardMaterial({ color: 0xffffff });
  const floor = new Mesh(bareGeo, bareMat);
  floor.name = 'UnlitFloor';
  scene.add(floor);

  const before = analyzeSceneQuality(scene);
  assert.ok(before.issues.some((i) => i.category === 'geometry_normals'));
  assert.ok(before.issues.some((i) => i.category === 'lighting_quality'));
  assert.ok(before.issues.some((i) => i.category === 'environment_atmosphere'));

  const fixResult = applySafeSceneFixes(scene);
  assert.ok(fixResult.fixedIssues >= 3);
  assert.ok(bareGeo.getAttribute('normal'));
  assert.equal(scene.skyAtmosphere, true);
  assert.ok(scene.fogDensity > 0);

  const after = analyzeSceneQuality(scene);
  assert.ok(after.score > before.score, `Expected score > ${before.score}, got ${after.score}`);
});

test('WeatherController, DestructibleSystem, generateProceduralEnvironment, and Profiler budget work cleanly', () => {
  const rainSpec = resolveWeatherPreset('day', 'rain');
  assert.ok(rainSpec.wetness > 0.5);
  assert.equal(rainSpec.precipitationKind, 'rain');

  const scene = new Scene();
  const weather = new WeatherController({ scene, maxParticles: 64, initialCondition: 'clear' });
  weather.setWeather('thunderstorm', 'night', false);
  for (let i = 0; i < 8; i += 1) {
    weather.update(0.1, new Vector3(0, 2, 0));
  }
  assert.ok(scene.weatherWetness > 0.2);
  weather.setWeather('snow', 'dusk', true);
  assert.ok(scene.weatherSnow > 0.7);
  weather.update(0.2, new Vector3(0, 2, 0));

  const shards = createFractureShards({ sectors: 4, layers: 2, seed: 11 });
  assert.equal(shards.length, 8);
  for (const s of shards) {
    assert.ok(s.index && s.index.length > 0);
    assert.ok(s.getAttribute('normal') && s.getAttribute('uv') && s.getAttribute('tangent'));
    s.dispose();
  }

  // Non-indexed triangle geometry must also compute tangents cleanly for normal-mapped decals/shards
  const unindexed = new BufferGeometry();
  const sampleBox = new BoxGeometry(1, 1, 1);
  const sPos = sampleBox.getAttribute('position');
  const sNorm = sampleBox.getAttribute('normal');
  const sUv = sampleBox.getAttribute('uv');
  assert.ok(sPos && sNorm && sUv);
  const idx = sampleBox.index;
  assert.ok(idx);
  const flatPos = new Float32Array(idx.length * 3);
  const flatNorm = new Float32Array(idx.length * 3);
  const flatUv = new Float32Array(idx.length * 2);
  for (let i = 0; i < idx.length; i++) {
    const vi = idx[i];
    flatPos.set(sPos.array.subarray(vi * 3, vi * 3 + 3), i * 3);
    flatNorm.set(sNorm.array.subarray(vi * 3, vi * 3 + 3), i * 3);
    flatUv.set(sUv.array.subarray(vi * 2, vi * 2 + 2), i * 2);
  }
  unindexed.setAttribute('position', new BufferAttribute(flatPos, 3));
  unindexed.setAttribute('normal', new BufferAttribute(flatNorm, 3));
  unindexed.setAttribute('uv', new BufferAttribute(flatUv, 2));
  unindexed.computeTangents();
  assert.equal(unindexed.getAttribute('tangent')?.count, idx.length);
  unindexed.dispose();
  sampleBox.dispose();

  const destructibles = new DestructibleSystem(scene, { maxActiveShards: 30 });
  const crateMesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xaa8855 }));
  const damagedMat = new MeshStandardMaterial({ color: 0x332211 });
  scene.add(crateMesh);
  const prop = destructibles.register({ mesh: crateMesh, maxHp: 50, damagedMaterial: damagedMat });

  assert.equal(destructibles.damageProp(prop, 30), false);
  assert.equal(crateMesh.material, damagedMat);
  assert.equal(destructibles.damageProp(prop, 25, new Vector3(0, 1, 3)), true);
  assert.equal(prop.shattered, true);
  assert.equal(crateMesh.visible, false);
  assert.ok(destructibles.shardCount > 0);
  destructibles.update(0.1);
  destructibles.resetAll();
  assert.equal(prop.shattered, false);
  assert.equal(crateMesh.visible, true);

  const urban = generateProceduralEnvironment(scene, {
    preset: 'urban_district',
    radius: 48,
    density: 0.6,
    seed: 99,
  });
  assert.ok(urban.lodGroups.length > 0);
  assert.ok(urban.colliderBoxes.length > 0);

  const prof = new Profiler(10);
  prof.beginFrame(100);
  prof.beginScope('render', 100);
  prof.endScope('render', 105);
  prof.recordResourceMetrics({ drawCalls: 42, triangles: 12000, culledMeshes: 4 });
  prof.endFrame(108);
  const budget = prof.evaluateFrameBudget(16.67);
  assert.equal(budget.withinBudget, true);
  assert.equal(budget.bottleneckScope, 'render');
  assert.equal(budget.resources?.drawCalls, 42);

  urban.dispose();
  destructibles.dispose();
  weather.dispose();
});
