import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  STYLIZED_ART_PROFILES,
  STYLIZED_SCENE_PRESETS,
  convertPbrToToonMaterial,
  createStylizedToonMaterial,
} from '../packages/materials/dist/index.js';
import {
  KuwaharaPainterlyPass,
  OutlineEdgePass,
  PostProcessComposer,
  ScreenSpaceReflectionPass,
  ToneMappingPass,
} from '../packages/postprocessing/dist/index.js';
import { RenderTarget2D } from '../packages/rendering/dist/index.js';
import { PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import { preprocessShader } from '../packages/shaders/dist/index.js';
import {
  DataTexture,
  applySurfaceWearOverlay,
  generatePbrMaterialMaps,
  generateStylizedTexture,
} from '../packages/textures/dist/index.js';
import { defaultKnowledgeBase } from '../packages/core/dist/index.js';

function makeSolidTexture(colorSpace = 'linear', value = 128) {
  const pixels = new Uint8Array(4 * 4 * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = value;
    pixels[i + 1] = value;
    pixels[i + 2] = 255;
    pixels[i + 3] = 255;
  }
  return new DataTexture(4, 4, pixels, { colorSpace });
}

test('MeshToonMaterial supports all 7 toonStyle modes, normalMap, emissive, and strict validation', () => {
  const styles = ['cel', 'hair', 'skin', 'eye', 'cloth', 'metal', 'painterly'];
  const linearNormal = makeSolidTexture('linear', 128);
  const srgbTex = makeSolidTexture('srgb', 200);

  for (const toonStyle of styles) {
    const mat = new MeshToonMaterial({
      toonStyle,
      bands: 4,
      rampSoftness: 0.12,
      shadowThreshold: 0.45,
      specularColor: 0xffeedd,
      specularSize: 0.3,
      specularSoftness: 0.08,
      hairHighlightShift: 0.18,
      rimThreshold: 0.38,
      outlineWidth: 1.8,
      outlineColor: 0x111122,
      normalMap: linearNormal,
      emissive: 0xff6622,
      emissiveIntensity: 1.25,
    });
    assert.equal(mat.toonStyle, toonStyle);
    assert.equal(mat.bands, 4);
    assert.equal(mat.normalMap, linearNormal);
    assert.equal(mat.emissiveIntensity, 1.25);
    mat.dispose();
  }

  assert.throws(() => new MeshToonMaterial({ bands: 1 }), /bands/);
  assert.throws(() => new MeshToonMaterial({ bands: 9 }), /bands/);
  assert.throws(() => new MeshToonMaterial({ rimPower: 0 }), /rimPower/);
  assert.throws(() => new MeshToonMaterial({ rimStrength: 2.5 }), /rimStrength/);
  assert.throws(() => new MeshToonMaterial({ emissiveIntensity: -0.1 }), /emissiveIntensity/);
  assert.throws(() => new MeshToonMaterial({ normalMap: srgbTex }), /linear/);

  linearNormal.dispose();
  srgbTex.dispose();
  assert.throws(() => new MeshToonMaterial({ normalMap: linearNormal }), /disposed/);
});

test('STYLIZED_ART_PROFILES, STYLIZED_SCENE_PRESETS (10), and convertPbrToToonMaterial preserve materials', () => {
  const profileIds = Object.keys(STYLIZED_ART_PROFILES);
  assert.equal(profileIds.length, 8);
  for (const id of profileIds) {
    const toon = createStylizedToonMaterial(id);
    assert.ok(toon instanceof MeshToonMaterial);
    assert.equal(toon.outlineWidth, STYLIZED_ART_PROFILES[id].outlineWidthPx);
    toon.dispose();
  }

  const presetIds = Object.keys(STYLIZED_SCENE_PRESETS);
  assert.equal(presetIds.length, 10);
  for (const id of presetIds) {
    const p = STYLIZED_SCENE_PRESETS[id];
    assert.ok(p.defaultBands >= 2 && p.defaultBands <= 6);
    assert.ok(p.saturation > 0.5 && p.saturation <= 2.0);
    assert.ok(p.outlineScale >= 0);
  }

  const normal = makeSolidTexture('linear', 128);
  const pbrMetal = new MeshPhysicalMaterial({
    color: 0xcc9944,
    metalness: 0.9,
    roughness: 0.2,
    normalMap: normal,
    opacity: 0.85,
    side: 'double',
  });
  const convertedMetal = convertPbrToToonMaterial(pbrMetal);
  assert.equal(convertedMetal.toonStyle, 'metal');
  assert.equal(convertedMetal.normalMap, normal);
  assert.equal(convertedMetal.opacity, 0.85);
  assert.equal(convertedMetal.side, 'double');

  const pbrRock = new MeshStandardMaterial({ color: 0x778899, metalness: 0.1, roughness: 0.8 });
  const convertedRock = convertPbrToToonMaterial(pbrRock, { toonStyle: 'painterly', bands: 4 });
  assert.equal(convertedRock.toonStyle, 'painterly');
  assert.equal(convertedRock.bands, 4);

  convertedMetal.dispose();
  convertedRock.dispose();
  pbrMetal.dispose();
  pbrRock.dispose();
  normal.dispose();
});

test('Stylized shader chunks compile for both GLSL and WGSL via preprocessShader', () => {
  const hairGlsl = preprocessShader('#version 300 es\n#include <stylized_hair_highlight>\nvoid main(){}', {
    language: 'glsl',
  });
  const hairWgsl = preprocessShader('#include <stylized_hair_highlight>\n@fragment fn main(){}', {
    language: 'wgsl',
  });
  assert.deepEqual(hairGlsl.includedChunks, ['stylized_hair_highlight']);
  assert.deepEqual(hairWgsl.includedChunks, ['stylized_hair_highlight']);
  assert.ok(hairGlsl.code.includes('evalAnimeHairCel'));
  assert.ok(hairWgsl.code.includes('fn evalAnimeHairCel'));

  const eyeGlsl = preprocessShader('#version 300 es\n#include <stylized_anime_eye>\nvoid main(){}', {
    language: 'glsl',
  });
  const eyeWgsl = preprocessShader('#include <stylized_anime_eye>\n@fragment fn main(){}', {
    language: 'wgsl',
  });
  assert.ok(eyeGlsl.code.includes('evalAnimeEyeGloss'));
  assert.ok(eyeWgsl.code.includes('fn evalAnimeEyeGloss'));
});

test('ScreenSpaceReflectionPass, OutlineEdgePass, and KuwaharaPainterlyPass compose cleanly with depth preservation', () => {
  const passCalls = [];
  const mockRenderer = {
    backend: 'webgl2',
    capabilities: null,
    createRenderTarget(width, height, options) {
      return new RenderTarget2D(width, height, options);
    },
    setRenderTarget() {},
    render() {},
    renderScreenPass(options) {
      passCalls.push({
        hasDepth: Boolean(options.depthTarget),
        uniformKeys: Object.keys(options.uniforms ?? {}),
      });
    },
    dispose() {},
  };

  const ssr = new ScreenSpaceReflectionPass({ intensity: 0.75, steps: 24, maxDistance: 20 });
  const edge = new OutlineEdgePass({ strength: 0.6, thickness: 1.5 });
  const kuwahara = new KuwaharaPainterlyPass({ radius: 2, strength: 0.7 });
  const tone = new ToneMappingPass({ mode: 'aces-filmic' });

  assert.equal(ssr.readsDepth, true);
  assert.equal(edge.readsDepth, true);

  assert.ok(ssr.getShaderSource('glsl').includes('uIntensity'));
  assert.ok(edge.getShaderSource('glsl').includes('uEdgeColor'));
  assert.ok(kuwahara.getShaderSource('glsl').includes('uPaperGrain'));
  for (const pass of [ssr, edge, kuwahara]) {
    assert.ok(pass.getShaderSource('wgsl').includes('fragmentMain'));
  }

  const composer = new PostProcessComposer(mockRenderer, { width: 640, height: 360 });
  composer.addPass(ssr).addPass(edge).addPass(kuwahara).addPass(tone);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(0, 2, 6);
  camera.lookAt({ x: 0, y: 1, z: 0 });
  scene.add(camera);

  composer.render(scene, camera, 0.016);
  assert.equal(passCalls.length, 4);
  assert.equal(passCalls[0].hasDepth, true);
  assert.equal(passCalls[1].hasDepth, true);

  composer.dispose();
  assert.equal(ssr.disposed, true);
  assert.equal(edge.disposed, true);
  assert.equal(kuwahara.disposed, true);
});

test('generateStylizedTexture (8 kinds) and expanded applySurfaceWearOverlay produce valid linear/srgb DataTextures', () => {
  const kinds = [
    'hand_painted_wood',
    'hand_painted_stone',
    'anime_grass',
    'painterly_rock',
    'cel_fabric',
    'painterly_bark',
    'anime_sky_gradient',
    'watercolor_paper',
  ];

  for (const kind of kinds) {
    const texSet = generateStylizedTexture(kind, 64, 123);
    assert.equal(texSet.map.width, 64);
    assert.equal(texSet.map.colorSpace, 'srgb');
    assert.equal(texSet.normal.width, 64);
    assert.equal(texSet.normal.colorSpace, 'linear');
    assert.equal(texSet.map.pixels.length, 64 * 64 * 4);
    texSet.dispose();
    assert.equal(texSet.map.disposed, true);
    assert.equal(texSet.normal.disposed, true);
  }

  const baseMaps = generatePbrMaterialMaps('steel', 64, 45);
  const beforeAlbedo = baseMaps.albedo.pixels.slice();
  const beforeMr = baseMaps.metallicRoughness.pixels.slice();
  const wornMaps = applySurfaceWearOverlay(baseMaps, {
    scratches: 0.5,
    dust: 0.35,
    rust: 0.75,
    mud: 0.55,
    moss: 0.45,
    oil: 0.5,
    peelingPaint: 0.65,
    seed: 91,
  });

  let diffBytes = 0;
  for (let i = 0; i < beforeAlbedo.length; i += 4) {
    if (
      beforeAlbedo[i] !== wornMaps.albedo.pixels[i] ||
      beforeMr[i + 1] !== wornMaps.metallicRoughness.pixels[i + 1]
    ) {
      diffBytes++;
    }
  }
  assert.ok(diffBytes > 500, `Expected wear overlay to visibly alter steel pixels (changed ${diffBytes})`);

  wornMaps.dispose();
  assert.equal(baseMaps.albedo.disposed, true);
});

test('defaultKnowledgeBase indexes stylized-anime-and-ssr-engine under anime-rendering skill', () => {
  const matches = defaultKnowledgeBase.search('anime kuwahara ssr outline');
  const entry = matches.find((m) => m.id === 'stylized-anime-and-ssr-engine');
  assert.ok(entry);
  assert.equal(entry.skill, 'anime-rendering');
  assert.ok(entry.symbols.includes('ScreenSpaceReflectionPass'));
  assert.ok(entry.symbols.includes('STYLIZED_SCENE_PRESETS'));
});
