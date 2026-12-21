import test from 'node:test';
import assert from 'node:assert/strict';
import { PlaneGeometry } from '@aether3d/geometry';
import {
  seededLcg,
  buildSurfaceSampler,
  scatterPointsOnGeometry,
  createGrassBladeGeometry,
  createGrassField,
  updateGrassFieldWind,
  evaluateTramplingInfluence,
} from '../dist/index.js';

test('seededLcg is deterministic', () => {
  const a = seededLcg(42);
  const b = seededLcg(42);
  assert.equal(a(), b());
  assert.equal(a(), b());
});

test('scatterPointsOnGeometry produces deterministic area-weighted samples', () => {
  const plane = new PlaneGeometry(10, 10, 2, 2);
  const sampler = buildSurfaceSampler(plane);
  assert.ok(Math.abs(sampler.totalArea - 100) < 1e-4);

  const s1 = scatterPointsOnGeometry(plane, { density: 2, seed: 7 });
  const s2 = scatterPointsOnGeometry(plane, { density: 2, seed: 7 });
  assert.equal(s1.length, 200);
  assert.equal(s1[0].position.x, s2[0].position.x);
  assert.equal(s1[0].position.z, s2[0].position.z);
});

test('createGrassBladeGeometry and createGrassField build InstancedMesh with wind & trampling', () => {
  const blade = createGrassBladeGeometry(3, 0.1, 0.8);
  assert.equal(blade.getAttribute('position')?.count, 7);

  const ground = new PlaneGeometry(8, 8, 1, 1);
  const field = createGrassField(ground, {
    density: 3,
    preset: 'enchanted',
    obstacles: [{ x: 0, y: 0, z: 0, radius: 1.5 }],
  });
  assert.ok(field.instanceCount > 0);
  updateGrassFieldWind(field, 1.25);

  const trample = evaluateTramplingInfluence(0.2, 0.1, [{ x: 0, y: 0, z: 0, radius: 1.5 }]);
  assert.equal(trample.influence, 1);
});
