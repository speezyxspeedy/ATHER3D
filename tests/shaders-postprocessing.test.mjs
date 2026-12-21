import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SPECIAL_EFFECT_SHADERS,
  ShaderLibrary,
  createSpecialEffectShader,
  preprocessShader,
} from '../packages/shaders/dist/index.js';
import {
  BloomPass,
  ColorGradingPass,
  DepthOfFieldPass,
  FXAAPass,
  MotionBlurPass,
  PostProcessComposer,
  SSAOPass,
  SharpenPass,
  ToneMappingPass,
  VignettePass,
  VolumetricFogPass,
  VolumetricLightShaftPass,
} from '../packages/postprocessing/dist/index.js';
import { RenderTarget2D } from '../packages/rendering/dist/index.js';
import { PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';

test('preprocessShader expands GLSL and WGSL includes, injects defines, and detects cycles', () => {
  const glsl = preprocessShader('#version 300 es\n#include <color_space>\nvoid main() {}', {
    language: 'glsl',
    defines: { USE_TONE_MAP: true, MAX_LIGHTS: 4 },
  });
  assert.ok(glsl.code.startsWith('#version 300 es\n#define USE_TONE_MAP 1\n#define MAX_LIGHTS 4\n'));
  assert.ok(glsl.code.includes('srgbToLinear'));
  assert.deepEqual(glsl.includedChunks, ['color_space']);

  const wgsl = preprocessShader('#include <pbr_ggx>\n@fragment fn main() {}', {
    language: 'wgsl',
    defines: { USE_PBR: true },
  });
  assert.ok(wgsl.code.includes('const USE_PBR: bool = true;'));
  assert.ok(wgsl.code.includes('fn distributionGGX'));

  const lib = new ShaderLibrary(false);
  lib.register('a', { glsl: '#include <b>', wgsl: '#include <b>' });
  lib.register('b', { glsl: '#include <a>', wgsl: '#include <a>' });
  assert.throws(
    () => preprocessShader('#include <a>', { language: 'glsl', library: lib }),
    /Circular shader #include detected: a -> b -> a/,
  );
});

test('PostProcessComposer manages ping-pong RenderTarget2D passes, resize, and disposal', () => {
  const createdTargets = [];
  const renderCalls = [];
  const mockRenderer = {
    backend: 'webgl2',
    capabilities: null,
    createRenderTarget(width, height, options) {
      const target = new RenderTarget2D(width, height, options);
      createdTargets.push(target);
      return target;
    },
    setRenderTarget(target) {
      renderCalls.push({ type: 'setTarget', target });
    },
    render(scene, camera) {
      renderCalls.push({ type: 'render', scene, camera });
    },
    dispose() {},
  };

  const composer = new PostProcessComposer(mockRenderer, { width: 640, height: 480 });
  assert.equal(createdTargets.length, 2);

  const bloom = new BloomPass({ threshold: 0.9, strength: 0.5 });
  const tone = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.2 });
  const fxaa = new FXAAPass();
  const vignette = new VignettePass();
  composer.addPass(bloom).addPass(tone).addPass(fxaa).addPass(vignette);
  assert.equal(composer.passCount, 4);
  assert.ok(tone.getShaderSource('glsl').includes('toneMapACESFilmic'));
  assert.ok(tone.getShaderSource('wgsl').includes('toneMapACESFilmic'));

  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1.33, 0.1, 100);
  composer.render(scene, camera, 0.016);
  assert.ok(renderCalls.some((c) => c.type === 'render'));

  composer.setSize(1280, 720);
  assert.equal(createdTargets[0].disposed, true);
  assert.equal(createdTargets[1].disposed, true);
  assert.equal(createdTargets.length, 4);

  composer.dispose();
  assert.equal(composer.disposed, true);
  assert.equal(bloom.disposed, true);
  assert.equal(tone.disposed, true);
  assert.equal(createdTargets[2].disposed, true);
  assert.equal(createdTargets[3].disposed, true);
});

test('HDR PostProcessComposer executes SSAO, multi-pass Bloom, ToneMapping, Vignette, FXAA, and Sharpen cleanly', () => {
  const createdTargets = [];
  const screenPasses = [];
  const hdrRenderer = {
    backend: 'webgl2',
    capabilities: {
      backend: 'webgl2',
      maxTextureSize: 8192,
      maxVertexAttributes: 16,
      maxSamples: 4,
      instancing: true,
      hdrRenderTargets: true,
    },
    createRenderTarget(width, height, options) {
      const target = new RenderTarget2D(width, height, options);
      createdTargets.push(target);
      return target;
    },
    setRenderTarget() {},
    render() {},
    renderScreenPass(options) {
      assert.ok(options.fragmentShader.includes('void main()'));
      if (options.inputTarget && options.outputTarget) {
        assert.notEqual(options.inputTarget, options.outputTarget);
      }
      screenPasses.push(options);
    },
    dispose() {},
  };

  assert.throws(() => new RenderTarget2D(16, 16, { format: 'bad' }), TypeError);

  const composer = new PostProcessComposer(hdrRenderer, { width: 800, height: 600 });
  assert.equal(createdTargets[0].format, 'rgba16f');
  assert.equal(createdTargets[1].format, 'rgba16f');

  composer
    .addPass(new SSAOPass({ radius: 12, intensity: 0.6 }))
    .addPass(new BloomPass({ threshold: 0.9, strength: 0.4, mipLevels: 4 }))
    .addPass(new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.15 }))
    .addPass(new VignettePass({ darkness: 0.3 }))
    .addPass(new FXAAPass())
    .addPass(new SharpenPass({ amount: 0.2 }));

  const scene = new Scene();
  const camera = new PerspectiveCamera(55, 4 / 3, 0.25, 250);
  composer.render(scene, camera, 0.016);

  // SSAO(1) + Bloom extract/blurH/blurV/blurH/blurV/composite(6) + ToneMap(1) + Vignette(1) + FXAA(1) + Sharpen(1) = 11 passes
  assert.equal(screenPasses.length, 11);
  assert.deepEqual(screenPasses[0].uniforms.uNearFar, [0.25, 250]);
  assert.ok(screenPasses[0].uniforms.uTanHalfFov > 0.5);
  assert.ok(screenPasses[6].secondaryTarget); // Bloom composite combines blurred bloom secondary target
  assert.equal(screenPasses[7].uniforms.uIsLinear, 1);
  assert.equal(screenPasses[10].outputTarget, null); // Last pass renders straight to screen backbuffer

  composer.dispose();
  assert.ok(createdTargets.every((t) => t.disposed));
});


test('Special effect shaders, RNM/parallax chunks, ColorGradingPass, and depth-preserving VolumetricLightShaftPass work cleanly', () => {
  for (const chunk of ['detail_normal_rnm', 'parallax_uv', 'height_lerp', 'realistic_water_lighting']) {
    const glsl = preprocessShader(`#include <${chunk}>\nvoid main() {}`, { language: 'glsl' });
    const wgsl = preprocessShader(`#include <${chunk}>\n@fragment fn main() {}`, { language: 'wgsl' });
    assert.ok(glsl.includedChunks.includes(chunk));
    assert.ok(wgsl.includedChunks.includes(chunk));
  }

  for (const id of Object.keys(SPECIAL_EFFECT_SHADERS)) {
    const glslFx = createSpecialEffectShader(id, 'glsl');
    const wgslFx = createSpecialEffectShader(id, 'wgsl');
    assert.ok(glslFx.fragmentShader.includes('outColor'));
    assert.ok(wgslFx.fragmentShader.includes('fragmentMain'));
  }

  const createdTargets = [];
  const screenPasses = [];
  const renderer = {
    backend: 'webgl2',
    capabilities: { backend: 'webgl2', maxTextureSize: 8192, maxVertexAttributes: 16, maxSamples: 4, instancing: true, hdrRenderTargets: true },
    createRenderTarget(width, height, options) {
      const target = new RenderTarget2D(width, height, options);
      createdTargets.push(target);
      return target;
    },
    setRenderTarget() {},
    render() {},
    renderScreenPass(options) {
      if (options.inputTarget && options.outputTarget) {
        assert.notEqual(options.inputTarget, options.outputTarget);
      }
      if (options.depthTarget && options.outputTarget) {
        assert.notEqual(options.depthTarget, options.outputTarget);
      }
      screenPasses.push(options);
    },
    dispose() {},
  };

  const composer = new PostProcessComposer(renderer, { width: 640, height: 360 });
  composer
    .addPass(new SSAOPass())
    .addPass(new BloomPass())
    .addPass(new VolumetricLightShaftPass({ exposure: 0.45 }))
    .addPass(new ColorGradingPass({ temperature: 0.05, filmGrain: 0.01 }))
    .addPass(new ToneMappingPass({ mode: 'aces-filmic' }));

  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 200);
  composer.render(scene, camera, 0.016);

  // Composer creates 2 base targets + 1 depth-preserving spare (depthBuffer:false), plus 2 internal Bloom mip targets = 5
  assert.equal(createdTargets.length, 5);
  assert.equal(createdTargets[2].depthBuffer, false);
  const shaftPassCall = screenPasses.find((p) => p.fragmentShader.includes('uSunScreenUv'));
  assert.ok(shaftPassCall);
  assert.equal(shaftPassCall.depthTarget, createdTargets[0]);

  composer.dispose();
  assert.ok(createdTargets.every((t) => t.disposed));
});

test('DepthOfFieldPass, VolumetricFogPass, and MotionBlurPass compile dual shaders and preserve scene depth', () => {
  const dof = new DepthOfFieldPass({ focusDistance: 12, aperture: 0.6 });
  const volFog = new VolumetricFogPass({ density: 0.012, baseHeight: 3 });
  const motion = new MotionBlurPass({ strength: 0.7 });

  for (const p of [dof, volFog, motion]) {
    assert.equal(p.readsDepth, true);
    assert.ok(p.getShaderSource('glsl').includes('uDepth'));
    assert.ok(p.getShaderSource('wgsl').includes('fragmentMain'));
  }

  const createdTargets = [];
  const screenPasses = [];
  const renderer = {
    backend: 'webgl2',
    capabilities: { backend: 'webgl2', maxTextureSize: 8192, maxVertexAttributes: 16, maxSamples: 4, instancing: true, hdrRenderTargets: true },
    createRenderTarget(width, height, options) {
      const t = new RenderTarget2D(width, height, options);
      createdTargets.push(t);
      return t;
    },
    setRenderTarget() {},
    render() {},
    renderScreenPass(options) {
      if (options.depthTarget && options.outputTarget) {
        assert.notEqual(options.depthTarget, options.outputTarget);
      }
      screenPasses.push(options);
    },
    dispose() {},
  };

  const composer = new PostProcessComposer(renderer, { width: 640, height: 360 });
  composer.addPass(volFog).addPass(dof).addPass(motion);
  const scene = new Scene();
  scene.fogColor = 0x88aacc;
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 200);

  composer.render(scene, camera, 0.016);
  composer.render(scene, camera, 0.016); // Second frame activates Volumetric temporal reprojection + MotionBlur prevVP

  // Frame 1: Volumetric(raymarch+composite=2) + DOF(1) + Motion(1) = 4; Frame 2: Volumetric(raymarch+temporal+composite=3) + DOF(1) + Motion(1) = 5 -> 9
  assert.equal(screenPasses.length, 9);
  const raymarchCalls = screenPasses.filter((p) => p.fragmentShader.includes('uVolOriginShape'));
  assert.equal(raymarchCalls.length, 2);
  const temporalCalls = screenPasses.filter((p) => p.fragmentShader.includes('uTemporalWeight'));
  assert.equal(temporalCalls.length, 1);
  assert.ok(screenPasses.some((p) => p.uniforms?.uEnabledFlag === 1));
  assert.ok(screenPasses.some((p) => p.uniforms?.uFocusDistance === 12));
  composer.dispose();
  assert.ok(createdTargets.every((t) => t.disposed));
});
