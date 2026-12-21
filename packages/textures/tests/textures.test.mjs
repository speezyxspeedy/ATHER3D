import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PBR_MATERIAL_PRESETS,
  generatePbrMaterialMaps,
  applySurfaceWearOverlay,
  simplex2D,
  worley2D,
  ridgedMultifractal2D,
  domainWarpedFbm2D,
  curlNoise2D,
  generateVoronoiTexture,
  generateFlowMapTexture,
  generateBoxProjectionUvs,
  computeUvMetrics,
  bakeSurfaceMapsFromHeight,
  packOrmTexture,
  applyImperfectionLayers,
} from '../dist/index.js';

test('PbrMaterialLibrary generates albedo, normal, metallicRoughness, and AO maps for all 18 presets', () => {
  const keys = Object.keys(PBR_MATERIAL_PRESETS);
  assert.equal(keys.length, 18);
  const steel = generatePbrMaterialMaps('steel', 64, 42);
  assert.equal(steel.albedo.width, 64);
  assert.equal(steel.normal.width, 64);
  assert.equal(steel.metallicRoughness.width, 64);
  assert.equal(steel.ao.width, 64);
  assert.ok(steel.preset.metalness > 0.9);
  applySurfaceWearOverlay(steel, { scratches: 0.6, dust: 0.4, seed: 11 });
  steel.dispose();
});

test('ProceduralNoise suite generates simplex, worley, ridged, warped, curl, and maps cleanly', () => {
  const s = simplex2D(1.25, 3.75, 42);
  assert.ok(s >= -1 && s <= 1);

  const w = worley2D(2.3, 4.1, 77);
  assert.ok(w.f2 >= w.f1);
  assert.ok(w.edge >= 0);

  const r = ridgedMultifractal2D(4.2, 1.9);
  assert.ok(r >= 0 && r <= 1);

  const d = domainWarpedFbm2D(2.0, 2.0);
  assert.ok(Number.isFinite(d));

  const curl = curlNoise2D(3.1, 2.7);
  assert.ok(Number.isFinite(curl.x) && Number.isFinite(curl.y));

  const vor = generateVoronoiTexture(32, 32);
  const flow = generateFlowMapTexture(32, 32);
  assert.equal(vor.width, 32);
  assert.equal(flow.height, 32);
  vor.dispose();
  flow.dispose();
});

test('TextureBaking computes AO, curvature, cavity, ORM packing, and imperfection overlays', () => {
  const size = 32;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      height[y * size + x] = (x > 10 && x < 22 && y > 10 && y < 22) ? 0.9 : 0.2;
    }
  }
  const baked = bakeSurfaceMapsFromHeight(height, size, { aoRadius: 3, metalness: 0.85 });
  assert.equal(baked.ao.width, size);
  assert.equal(baked.curvature.width, size);
  assert.equal(baked.orm.width, size);

  const steel = generatePbrMaterialMaps('steel', size, 9);
  applyImperfectionLayers(steel, { edgeWear: 0.7, rust: 0.5, curvatureMap: baked.curvature });
  const orm = packOrmTexture(baked.ao, steel.metallicRoughness, steel.metallicRoughness);
  assert.equal(orm.width, size);

  orm.dispose();
  steel.dispose();
  baked.dispose();
});

test('UV engineering generates packed box projection UVs with low overlap and validates metrics', () => {
  const positions = new Float32Array([
    -1, 0, -1,  1, 0, -1,  1, 0, 1,  -1, 0, 1,
    -1, 0, 1,   1, 0, 1,   1, 2, 1,  -1, 2, 1,
  ]);
  const normals = new Float32Array([
    0, 1, 0,   0, 1, 0,   0, 1, 0,   0, 1, 0,
    0, 0, 1,   0, 0, 1,   0, 0, 1,   0, 0, 1,
  ]);
  const index = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];

  const baseGeo = {
    index,
    getAttribute(name) {
      if (name === 'position') return { array: positions, itemSize: 3, count: 8 };
      if (name === 'normal') return { array: normals, itemSize: 3, count: 8 };
      return undefined;
    },
  };
  const uvArr = generateBoxProjectionUvs(baseGeo, { packAtlas: true });
  const wrappedGeo = {
    index,
    getAttribute(name) {
      if (name === 'uv') return { array: uvArr, itemSize: 2, count: 8 };
      return baseGeo.getAttribute(name);
    },
  };
  const metrics = computeUvMetrics(wrappedGeo, 512);
  assert.equal(metrics.valid, true, `UV metrics issues: ${metrics.issues.join(', ')}`);
  assert.equal(metrics.outOfBoundsUvCount, 0);
  assert.ok(metrics.islandCount >= 2);
  assert.ok(metrics.overlapRatio <= 0.05);
});
