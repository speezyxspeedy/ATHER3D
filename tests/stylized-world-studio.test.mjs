import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MeshPhysicalMaterial,
  MeshToonMaterial,
  ShaderMaterial,
  VISUAL_STYLE_LIBRARY,
  applyVisualStyleToToonMaterial,
  createMaterialFromVisualStyle,
  createMaterialVariation,
  getVisualStyle,
  listVisualStyles,
} from '../packages/materials/dist/index.js';
import { preprocessShader } from '../packages/shaders/dist/index.js';
import {
  generateHandPaintedMaterialMaps,
  generateStylizedGradientRampTexture,
  generateStylizedSkyGradientTexture,
} from '../packages/textures/dist/index.js';
import {
  applyStylizedErosion,
  generateStylizedTerrain,
} from '../packages/terrain/dist/index.js';
import {
  SEASONAL_NATURE_PALETTES,
  createAquaticLilyPadGeometry,
  createFallenLogGeometry,
  createFernFrondClumpGeometry,
  createRiverReedClumpGeometry,
  createStylizedBushGeometry,
  createStylizedCherryBlossomCrownGeometry,
  createStylizedNatureLayer,
  createStylizedTrunkGeometry,
} from '../packages/vegetation/dist/index.js';
import {
  createRiverSplineGeometry,
  createStylizedLakeMesh,
  createStylizedWaterfall,
} from '../packages/water/dist/index.js';
import {
  createArchedWoodenBridgeAssembly,
  createJapanesePagodaAssembly,
  createStoneLanternAssembly,
  createStylizedCottageAssembly,
  createStylizedLodChain,
  createToriiGateAssembly,
} from '../packages/modeling/dist/index.js';
import {
  createStylizedInstancedVfx,
  createStylizedParticleEmitterPreset,
} from '../packages/particles/dist/index.js';
import {
  buildStylizedShotAnchors,
  createValleyCinematicTourRail,
  evaluateStylizedCameraTransition,
} from '../packages/cameras/dist/index.js';
import {
  StylizedWorldAuthoringSession,
} from '../packages/editor/dist/index.js';
import {
  AmbientLight,
  BloomPass,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  ToneMappingPass,
  Vector3,
  applyVisualStyleToScene,
  defaultKnowledgeBase,
  evaluateStylizedWorldQuality,
  evaluateWorldComposition,
  generateWorldArtDirectionPlan,
} from '../packages/engine/dist/index.js';

function triCount(geo) {
  const pos = geo.getAttribute('position');
  return geo.index ? Math.floor(geo.index.length / 3) : pos ? Math.floor(pos.count / 3) : 0;
}

test('Shader chunks and extended MeshToonMaterial subsurface/distance/painterly options compile cleanly', () => {
  const glsl = preprocessShader(
    `#include <stylized_distance_tint>\n#include <stylized_sss_wrap>\n#include <stylized_gradient_ramp>\n#include <stylized_painterly_brush>`,
    { language: 'glsl' },
  );
  const wgsl = preprocessShader(
    `#include <stylized_distance_tint>\n#include <stylized_sss_wrap>\n#include <stylized_gradient_ramp>\n#include <stylized_painterly_brush>`,
    { language: 'wgsl' },
  );
  assert.ok(glsl.code.includes('evalDistanceColorBlend'));
  assert.ok(glsl.code.includes('evalStylizedSubsurface'));
  assert.ok(wgsl.code.includes('evalStylizedGradientRamp'));
  assert.ok(wgsl.code.includes('evalPainterlyBrushMod'));

  const mat = new MeshToonMaterial({
    toonStyle: 'painterly',
    bands: 4,
    subsurface: 0.45,
    subsurfaceColor: 0xffd1e0,
    distanceTintColor: 0x99bde0,
    distanceTintStrength: 0.4,
    distanceTintRange: [30, 180],
    painterlyBrushStrength: 0.25,
    warmKeyBias: 0.16,
  });
  assert.equal(mat.subsurface, 0.45);
  assert.equal(mat.distanceTintStrength, 0.4);
  assert.deepEqual(mat.distanceTintRange, [30, 180]);
  assert.equal(mat.painterlyBrushStrength, 0.25);
  mat.dispose();
});

test('Visual Style Library provides all 13 profiles, material factories, runtime variations, and scene updates', () => {
  const styles = listVisualStyles();
  assert.equal(styles.length, 13);
  const ids = styles.map((s) => s.id);
  for (const expected of [
    'hand_painted_fantasy',
    'anime_inspired_3d',
    'cel_shaded_cartoon',
    'painterly_environment',
    'stylized_japanese_landscape',
    'stylized_nature',
    'low_poly_diorama',
    'storybook_fantasy',
    'soft_pastel',
    'dark_fantasy',
    'stylized_scifi',
    'hybrid_realistic_stylized',
    'photorealistic_pbr',
  ]) {
    assert.ok(ids.includes(expected), `Missing style ${expected}`);
    assert.equal(getVisualStyle(expected).id, expected);
  }

  const toonMat = createMaterialFromVisualStyle({
    styleId: 'stylized_japanese_landscape',
    role: 'blossom',
  });
  assert.ok(toonMat instanceof MeshToonMaterial);
  assert.equal(toonMat.bands, VISUAL_STYLE_LIBRARY.stylized_japanese_landscape.defaultBands);

  const pbrMat = createMaterialFromVisualStyle({
    styleId: 'photorealistic_pbr',
    role: 'stone',
  });
  assert.ok(pbrMat instanceof MeshPhysicalMaterial);

  const hybridWood = createMaterialFromVisualStyle({
    styleId: 'hybrid_realistic_stylized',
    role: 'wood',
  });
  assert.ok(hybridWood instanceof MeshPhysicalMaterial);

  const variant = createMaterialVariation(toonMat, 42, { hueJitterDeg: 14 });
  assert.ok(variant instanceof MeshToonMaterial);
  assert.notEqual(variant.color.getHex(), toonMat.color.getHex());

  applyVisualStyleToToonMaterial(toonMat, 'cel_shaded_cartoon', { outlineScale: 1 });
  assert.equal(toonMat.bands, 2);

  toonMat.dispose();
  variant.dispose();
  pbrMat.dispose();
  hybridWood.dispose();
});

test('Hand-painted brushwork textures generate albedo, linear normal, roughness, cavity AO, and gradient LUTs', () => {
  for (const kind of ['mossy_shrine_stone', 'vermilion_lacquer', 'cypress_timber', 'cherry_blossom_cluster', 'shoji_screen']) {
    const maps = generateHandPaintedMaterialMaps(kind, { size: 64, mossAmount: 0.4, wearAmount: 0.3 });
    assert.equal(maps.map.colorSpace, 'srgb');
    assert.equal(maps.normal.colorSpace, 'linear');
    assert.equal(maps.roughnessMap.colorSpace, 'linear');
    assert.equal(maps.aoMap.colorSpace, 'linear');
    assert.equal(maps.map.width, 64);
    assert.equal(maps.normal.width, 64);
    maps.dispose();
  }

  const lut = generateStylizedGradientRampTexture([
    { position: 0, hex: 0x3b4d78 },
    { position: 1, hex: 0xffebc2 },
  ], 64);
  assert.equal(lut.width, 64);
  assert.equal(lut.height, 4);
  lut.dispose();

  const sky = generateStylizedSkyGradientTexture(0x3b86e0, 0x8bc7f5, 0xfde2d2, { width: 64, height: 32 });
  assert.equal(sky.width, 64);
  assert.equal(sky.height, 32);
  sky.dispose();
});

test('Stylized Terrain generates valleys, splat masks, spline trails, sculpt brushstrokes, and 3-tier LODs', () => {
  const terrain = generateStylizedTerrain({
    preset: 'japanese_valley',
    columns: 48,
    rows: 48,
    width: 120,
    depth: 120,
  });

  const beforeH = terrain.sampleHeightAtWorld(0, 0);
  terrain.sculptBrush(0, 0, 8, 1.5, 'raise');
  const afterH = terrain.sampleHeightAtWorld(0, 0);
  assert.ok(afterH > beforeH + 0.5);

  const splat = terrain.sampleSplatAtWorld(5, 5);
  const sum = splat.grass + splat.rock + splat.path + splat.shore;
  assert.ok(Math.abs(sum - 1) < 1e-3);

  applyStylizedErosion(terrain.heightmap, { iterations: 2, terraceStep: 2.0 });
  const lods = terrain.buildLodGeometries();
  assert.ok(lods.lod0.getAttribute('color') !== undefined);
  assert.ok(triCount(lods.lod0) > triCount(lods.lod1));
  assert.ok(triCount(lods.lod1) > triCount(lods.lod2));
  lods.lod0.dispose();
  lods.lod1.dispose();
  lods.lod2.dispose();
});

test('Stylized Nature builds seasonal cherry blossoms, pines, reeds, lilies, logs, and wind animation', () => {
  const terrain = generateStylizedTerrain({ preset: 'japanese_valley', columns: 40, rows: 40 });
  const crownGeo = createStylizedCherryBlossomCrownGeometry();
  const trunkGeo = createStylizedTrunkGeometry('cherry_blossom');
  const bushGeo = createStylizedBushGeometry();
  const reedGeo = createRiverReedClumpGeometry();
  const lilyGeo = createAquaticLilyPadGeometry(true);
  const fernGeo = createFernFrondClumpGeometry();
  const logGeo = createFallenLogGeometry();
  for (const g of [crownGeo, trunkGeo, bushGeo, reedGeo, lilyGeo, fernGeo, logGeo]) {
    assert.ok(triCount(g) > 4);
    assert.ok(g.getAttribute('color') !== undefined);
    g.dispose();
  }

  const nature = createStylizedNatureLayer({
    width: terrain.width,
    depth: terrain.depth,
    waterLevel: terrain.waterLevel,
    pondCenter: terrain.pondCenter,
    pondRadius: terrain.pondRadius,
    season: 'spring_sakura',
    sakuraCount: 8,
    pineCount: 8,
    broadleafCount: 6,
    bushCount: 14,
    flowerCount: 16,
    reedCount: 12,
    lilyCount: 8,
    rockCount: 8,
    fernCount: 10,
    sampleHeight: (x, z) => terrain.sampleHeightAtWorld(x, z),
    sampleSlope: (x, z) => terrain.sampleSlopeAtWorld(x, z),
  });

  assert.equal(nature.season, 'spring_sakura');
  assert.ok(nature.totalInstanceCount > 30);
  nature.updateWind(1.25, 1.0);
  nature.setSeason('autumn_maple');
  assert.equal(nature.season, 'autumn_maple');
  assert.equal(nature.blossomMaterial.color.getHex(), SEASONAL_NATURE_PALETTES.autumn_maple.blossomPrimary);
  nature.dispose();
});

test('Stylized Water, River Splines, and Waterfall update shader uniforms cleanly', () => {
  const lake = createStylizedLakeMesh(40, 40, { preset: 'anime_lagoon' });
  assert.ok(lake.mesh.material instanceof ShaderMaterial);
  lake.update(2.4);
  assert.equal(lake.mesh.material.uniforms.uTime.value, 2.4);
  lake.setFog(0xa6d2f2, 0.004);
  assert.equal(lake.mesh.material.uniforms.uFogDensity.value, 0.004);

  const riverGeo = createRiverSplineGeometry(
    [{ x: -10, z: -20 }, { x: 0, z: 0 }, { x: 10, z: 20 }],
    3.0,
    -1.2,
  );
  assert.ok(triCount(riverGeo) >= 24);
  riverGeo.dispose();

  const waterfall = createStylizedWaterfall({ width: 5, height: 8, curveForward: 2 });
  waterfall.update(1.7);
  assert.equal(waterfall.material.uniforms.uTime.value, 1.7);
  waterfall.dispose();
  lake.dispose();
});

test('Japanese Stylized Architecture (Torii, Pagoda, Arched Bridge, Lantern) & QEM LODs generate valid meshes', () => {
  const torii = createToriiGateAssembly({ spanWidth: 5, height: 6 });
  assert.ok(triCount(torii.frameGeometry) >= 24);
  assert.ok(triCount(torii.roofGeometry) >= 12);

  const pagoda = createJapanesePagodaAssembly({ tiers: 3, baseWidth: 7, baseDepth: 7 });
  assert.ok(triCount(pagoda.roofGeometry) >= 24);
  assert.ok(pagoda.totalHeight > 8);

  const bridge = createArchedWoodenBridgeAssembly({ spanLength: 10, archHeight: 1.5 });
  assert.ok(triCount(bridge.deckGeometry) >= 60);
  assert.ok(triCount(bridge.railingGeometry) >= 40);

  const lantern = createStoneLanternAssembly(2.1);
  assert.ok(triCount(lantern.stoneGeometry) >= 24);
  assert.ok(lantern.lightLocalPosition.y > 1.0);

  const cottage = createStylizedCottageAssembly(1.0);
  assert.ok(triCount(cottage.wallGeometry) >= 12);

  const lodChain = createStylizedLodChain(bridge.deckGeometry, [0.55, 0.25]);
  assert.ok(triCount(lodChain.lod0) >= triCount(lodChain.lod1));
  assert.ok(triCount(lodChain.lod1) >= triCount(lodChain.lod2));
  lodChain.lod1.dispose();
  lodChain.lod2.dispose();

  torii.dispose();
  pagoda.dispose();
  bridge.dispose();
  lantern.dispose();
  cottage.dispose();
});

test('Stylized VFX, Framing Rails, Authoring Undo/Redo, Composition Intelligence & Knowledge Registry integrate cleanly', () => {
  const petals = createStylizedInstancedVfx({ preset: 'cherry_petals', count: 60 });
  const fireflies = createStylizedInstancedVfx({ preset: 'fireflies', count: 40 });
  const wind = createStylizedInstancedVfx({ preset: 'wind_trails', count: 24 });
  const mist = createStylizedParticleEmitterPreset('waterfall_mist');
  petals.update(0.016, 1.0, 1.2, 0.3);
  fireflies.update(0.016, 1.0);
  wind.update(0.016, 1.0);
  mist.update(0.05);
  assert.equal(petals.count, 60);
  petals.dispose();
  fireflies.dispose();
  wind.dispose();
  mist.dispose();

  const anchors = buildStylizedShotAnchors([4, 2, 0]);
  const rail = createValleyCinematicTourRail(anchors);
  const cam = new PerspectiveCamera(46, 16 / 9, 0.2, 400);
  cam.position.copy(rail.evaluatePosition(0));
  const trans = evaluateStylizedCameraTransition(cam, anchors[1], 0.016, 0.5);
  assert.ok(trans.focusDistance > 1);

  const terrain = generateStylizedTerrain({ preset: 'japanese_valley', columns: 48, rows: 48 });
  const authoring = new StylizedWorldAuthoringSession();
  authoring.activeTool = 'sculpt_raise';
  const origVal = terrain.sampleHeightAtWorld(0, 0);
  authoring.applyTerrainStroke(terrain.heightmap, terrain.width, terrain.depth, 0, 0);
  const sculptedVal = terrain.sampleHeightAtWorld(0, 0);
  assert.ok(sculptedVal > origVal + 0.5);
  assert.equal(authoring.undo(), true);
  assert.equal(terrain.sampleHeightAtWorld(0, 0), origVal);
  assert.equal(authoring.redo(), true);
  assert.equal(terrain.sampleHeightAtWorld(0, 0), sculptedVal);

  const scene = new Scene();
  const sun = new DirectionalLight(0xffe6bd, 2.9);
  sun.castShadow = true;
  scene.add(sun, new AmbientLight(0xc2d4eb, 0.35), new HemisphereLight(0xb8d9f5, 0x3b4a42, 0.65));

  const torii = createToriiGateAssembly();
  const tMat = createMaterialFromVisualStyle({ styleId: 'stylized_japanese_landscape', role: 'wood' });
  const tMesh = new Mesh(torii.frameGeometry, tMat);
  tMesh.position.set(12, 2, -6);
  const lantern = createStoneLanternAssembly();
  const lMesh = new Mesh(lantern.stoneGeometry, tMat);
  lMesh.position.set(-8, 1, 14);
  const lake = createStylizedLakeMesh(36, 36);
  lake.mesh.position.set(6, -1.35, 8);
  const nature = createStylizedNatureLayer({
    width: terrain.width,
    depth: terrain.depth,
    waterLevel: terrain.waterLevel,
    pondCenter: terrain.pondCenter,
    pondRadius: terrain.pondRadius,
    sakuraCount: 6,
    pineCount: 6,
    broadleafCount: 4,
    bushCount: 10,
    flowerCount: 12,
    reedCount: 8,
    lilyCount: 6,
    rockCount: 6,
    fernCount: 6,
    sampleHeight: (x, z) => terrain.sampleHeightAtWorld(x, z),
  });
  const bgPin = new Mesh(lantern.stoneGeometry, tMat);
  bgPin.position.set(0, 6, -95);
  scene.add(tMesh, lMesh, bgPin, lake.mesh, nature.root);

  const plan = generateWorldArtDirectionPlan({
    theme: 'Serene Sakura Shrine Valley',
    styleId: 'stylized_japanese_landscape',
  });
  assert.equal(plan.biome, 'japanese_valley');
  assert.ok(plan.keyLandmarks.includes('Vermilion Torii Gate'));

  const comp = evaluateWorldComposition(scene, cam);
  assert.ok(comp.score >= 60);
  const quality = evaluateStylizedWorldQuality(scene, 'stylized_japanese_landscape', cam);
  assert.ok(quality.overallScore >= 65);
  assert.equal(quality.styleConsistencyRatio, 1);

  applyVisualStyleToScene(scene, 'dark_fantasy', null);
  assert.equal(scene.fogDensity, VISUAL_STYLE_LIBRARY.dark_fantasy.palette.fogDensity);
  assert.equal(tMat.bands, VISUAL_STYLE_LIBRARY.dark_fantasy.defaultBands);

  const krHits = defaultKnowledgeBase.search('sakura torii composition');
  assert.ok(krHits.some((e) => e.id === 'stylized-world-studio-environment'));

  const perfStart = performance.now();
  for (let f = 0; f < 120; f++) {
    nature.updateWind(f * 0.016);
    petals.update(0.016, f * 0.016);
  }
  const perfMs = performance.now() - perfStart;
  assert.ok(perfMs < 1500, `Expected 120-frame nature+VFX update under 1500ms, got ${perfMs.toFixed(2)}ms`);

  torii.dispose();
  lantern.dispose();
  lake.dispose();
  nature.dispose();
  tMat.dispose();
});
