import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshToonMaterial } from '../packages/materials/dist/index.js';
import {
  PBR_MATERIAL_PRESETS,
  TEXTURE_QUALITY_PROFILES,
  applyBurnAndCrackWeathering,
  applyImperfectionLayers,
  applySurfaceWearOverlay,
  blendSurfaceTextureLayers,
  blueNoise2D,
  extractHeightFromNormal,
  generateBlueNoiseTexture,
  generateCheckerTexture,
  generateDecalTexture,
  generateNoiseTexture,
  generateNormalMapFromHeight,
  generatePbrMaterialMaps,
  generateStoneTexture,
  generateWoodGrainTexture,
  packTextureAtlas,
  perlin2D,
  resizeDataTexture,
  tileableFbm2D,
  turbulence2D,
  waveNoise2D,
} from '../packages/textures/dist/index.js';
import { QUALITY_PROFILES, adviseVisualContext } from '../packages/rendering/dist/index.js';
import { defaultKnowledgeBase } from '../packages/core/dist/index.js';

test('MeshToonMaterial validates bands, rimPower, and rimStrength', () => {
  const toon = new MeshToonMaterial({
    color: 0xff99aa,
    bands: 4,
    rimColor: 0xffffff,
    rimPower: 2.5,
    rimStrength: 0.6,
    shadowTint: 0x334466,
  });
  assert.equal(toon.bands, 4);
  assert.equal(toon.rimPower, 2.5);
  assert.equal(toon.rimStrength, 0.6);
  assert.throws(() => new MeshToonMaterial({ bands: 1 }), /between 2 and 8/);
});

test('Procedural texture and Sobel normal-map generators are deterministic', () => {
  const a = generateNoiseTexture(16, 16, { seed: 42 });
  const b = generateNoiseTexture(16, 16, { seed: 42 });
  assert.deepEqual(a.pixels, b.pixels);

  const wood = generateWoodGrainTexture(16, 16, { seed: 7 });
  const stone = generateStoneTexture(16, 16, { seed: 9 });
  const checker = generateCheckerTexture(16, 16);
  assert.equal(wood.pixels.length, 16 * 16 * 4);
  assert.equal(stone.colorSpace, 'srgb');
  assert.equal(checker.colorSpace, 'srgb');

  const normalMap = generateNormalMapFromHeight(stone, 2.0);
  assert.equal(normalMap.colorSpace, 'linear');
  assert.equal(normalMap.pixels.length, 16 * 16 * 4);
});

test('Quality profiles and VisualContextAdvisor produce explainable material recommendations', () => {
  assert.equal(QUALITY_PROFILES['anime-stylized'].artDirection, 'anime');
  assert.equal(QUALITY_PROFILES.ultra.shadowCascades, 4);

  const animeChar = adviseVisualContext({
    category: 'character',
    surface: 'cloth',
    style: 'anime',
  });
  assert.equal(animeChar.materialClass, 'MeshToonMaterial');
  assert.equal(animeChar.toonBands, 3);

  const wetStone = adviseVisualContext({
    category: 'architecture',
    surface: 'stone',
    biome: 'forest',
    weather: 'rain',
    age: 0.8,
  });
  assert.equal(wetStone.materialClass, 'MeshPhysicalMaterial');
  assert.ok(wetStone.clearcoat >= 0.5);
  assert.ok(wetStone.rationale.length >= 2);
});

test('tileableFbm2D wraps seamlessly across UV boundaries and dielectric imperfections avoid chrome patches', () => {
  for (const t of [0.13, 0.47, 0.82]) {
    assert.ok(Math.abs(tileableFbm2D(0, t, 6, 6, { octaves: 4, seed: 505 }) - tileableFbm2D(1, t, 6, 6, { octaves: 4, seed: 505 })) < 1e-9);
    assert.ok(Math.abs(tileableFbm2D(t, 0, 6, 6, { octaves: 4, seed: 505 }) - tileableFbm2D(t, 1, 6, 6, { octaves: 4, seed: 505 })) < 1e-9);
  }

  const asphalt = generatePbrMaterialMaps('asphalt', 64, 606);
  applySurfaceWearOverlay(asphalt, { scratches: 0.22, dust: 0.24, seed: 623 });
  applyImperfectionLayers(asphalt, { edgeWear: 0.2, rust: 0.02, waterStains: 0.3, fingerprints: 0, seed: 685 });

  let maxMetalByte = 0;
  for (let i = 0; i < asphalt.metallicRoughness.pixels.length; i += 4) {
    maxMetalByte = Math.max(maxMetalByte, asphalt.metallicRoughness.pixels[i + 2] ?? 0);
  }
  assert.ok(maxMetalByte <= 40, `Expected dielectric asphalt metalness <= 40/255, got ${maxMetalByte}`);
  asphalt.dispose();
});

test('Expanded procedural noise, 57 PBR presets, weathering layers, atlas packing, and KB advisor work', () => {
  assert.ok(Number.isFinite(perlin2D(1.4, -0.7, 17)));
  assert.ok(turbulence2D(2.1, 3.3, { octaves: 4, seed: 5 }) >= 0);
  const wv = waveNoise2D(1.5, 2.2, { seed: 9 });
  assert.ok(wv >= 0 && wv <= 1);
  assert.ok(blueNoise2D(3, 5, 11) >= 0 && blueNoise2D(3, 5, 11) <= 1);
  const bnTex = generateBlueNoiseTexture(16, 16, 11);
  assert.equal(bnTex.pixels.length, 16 * 16 * 4);
  bnTex.dispose();

  const presetKeys = Object.keys(PBR_MATERIAL_PRESETS);
  assert.ok(presetKeys.length >= 57, `Expected >= 57 presets, got ${presetKeys.length}`);
  for (const k of ['stainless_steel', 'gold', 'oak', 'skin', 'water_ripples', 'denim', 'granite']) {
    assert.ok(presetKeys.includes(k), `Missing PBR preset ${k}`);
  }

  const steel = generatePbrMaterialMaps('steel', 64, 101);
  const rust = generatePbrMaterialMaps('rust', 64, 202);
  const blended = blendSurfaceTextureLayers(steel, rust, { mode: 'rust', amount: 0.55, seed: 303 });
  assert.equal(blended.normal.colorSpace, 'linear');
  applyBurnAndCrackWeathering(blended, { scorch: 0.5, cracks: 0.6, seed: 404 });

  assert.equal(TEXTURE_QUALITY_PROFILES.ultra.maxResolution, 1024);
  const resized = resizeDataTexture(steel.albedo, 32, 32);
  assert.equal(resized.width, 32);
  const atlas = packTextureAtlas([
    { id: 'steel', texture: steel.albedo },
    { id: 'rust', texture: rust.albedo },
  ], { maxAtlasWidth: 256, padding: 4 });
  assert.ok(atlas.utilization > 0 && atlas.regions.has('steel') && atlas.regions.has('rust'));
  const heightTex = extractHeightFromNormal(steel.normal, 6);
  assert.equal(heightTex.colorSpace, 'linear');

  const advice = adviseVisualContext({ category: 'architecture', surface: 'stone', biome: 'forest', age: 0.75 });
  assert.equal(advice.recommendedLayerMode, 'moss');
  assert.ok((advice.detailNormalStrength ?? 0) > 0.5);
  assert.ok((advice.recommendedPostPasses ?? []).includes('VolumetricLightShaftPass'));

  const kbHits = defaultKnowledgeBase.search('weathering hologram volumetric');
  assert.ok(kbHits.length >= 2);

  steel.dispose();
  rust.dispose();
  blended.dispose();
  resized.dispose();
  atlas.atlas.dispose();
  heightTex.dispose();
});

test('generateDecalTexture generates valid sRGB albedo+alpha and linear normal maps for all 8 decal types', () => {
  for (const kind of ['bullet_hole', 'scorch', 'crack', 'oil_stain', 'mud_splatter', 'tire_track', 'warning_stripe', 'rust_patch']) {
    const decal = generateDecalTexture(kind, 32, 77);
    assert.equal(decal.map.colorSpace, 'srgb');
    assert.equal(decal.normal.colorSpace, 'linear');
    assert.equal(decal.map.pixels.length, 32 * 32 * 4);
    decal.dispose();
  }
});
