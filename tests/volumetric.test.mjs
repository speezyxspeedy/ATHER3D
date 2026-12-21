import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../packages/math/dist/index.js';
import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  FogVolume,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  PostProcessComposer,
  RenderTarget2D,
  Scene,
  SpotLight,
  VOLUMETRIC_PRESETS,
  VOLUMETRIC_QUALITY_PRESETS,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  analyzeSceneQuality,
  createStreetLampRig,
  createVehicleLightRig,
  createWarningBeaconRig,
} from '../packages/engine/dist/index.js';
import { preprocessShader } from '../packages/shaders/dist/index.js';

test('Volumetric shader chunks compile cleanly for both GLSL and WGSL', () => {
  const glsl = preprocessShader(
    `#version 300 es
precision highp float;
#include <volumetric_phase>
#include <volumetric_noise>
#include <volumetric_atmosphere>
void main() {}`,
    { language: 'glsl' },
  );
  assert.ok(glsl.code.includes('phaseHG'));
  assert.ok(glsl.code.includes('vFbm3D'));
  assert.ok(glsl.code.includes('evalRayleighMieSky'));

  const wgsl = preprocessShader(
    `#include <volumetric_phase>
#include <volumetric_noise>
#include <volumetric_atmosphere>`,
    { language: 'wgsl' },
  );
  assert.ok(wgsl.code.includes('fn phaseHG'));
  assert.ok(wgsl.code.includes('fn vFbm3D'));
  assert.ok(wgsl.code.includes('fn evalRayleighMieSky'));
});

test('FogVolume supports shapes, kinds, cloning, and scene graph discovery', () => {
  const scene = new Scene();
  const vBox = new FogVolume({ shape: 'box', kind: 'dust', size: [6, 2, 6], density: 0.05 });
  const vSphere = vBox.cloneVolume();
  vSphere.shape = 'sphere';
  vSphere.kind = 'smoke';
  vSphere.setDensity(0.08).setColor(0x556677).setNoise(0.2, 0.75, [0.4, 0.8, 0.1]);

  const vDisabled = new FogVolume({ shape: 'cylinder', kind: 'steam', enabled: false });
  scene.add(vBox, vSphere, vDisabled);

  assert.equal(scene.getFogVolumes(true).length, 2);
  assert.equal(scene.getFogVolumes(false).length, 3);
  assert.throws(() => new FogVolume({ density: -0.1 }), RangeError);
});

test('VolumetricAtmosphereController manages all 10 presets, 5 qualities, custom sun angles, and explosion plumes', () => {
  const scene = new Scene();
  scene.skyAtmosphere = true;
  const sun = new DirectionalLight(0xffffff, 3);
  const amb = new AmbientLight(0xffffff, 0.2);
  const hemi = new HemisphereLight(0x99ccff, 0x333333, 0.5);
  scene.add(sun, amb, hemi);

  const pass = new VolumetricFogPass({ quality: 'medium' });
  const ctrl = new VolumetricAtmosphereController({
    scene,
    pass,
    sunLight: sun,
    ambientLight: amb,
    hemisphereLight: hemi,
    initialPreset: 'clear_atmosphere',
    quality: 'medium',
  });

  const presetKeys = Object.keys(VOLUMETRIC_PRESETS);
  assert.equal(presetKeys.length, 12);
  for (const key of presetKeys) {
    ctrl.applyPreset(key, true);
    assert.equal(ctrl.presetId, key);
    assert.ok(scene.volumetricLighting.density > 0);
  }

  for (const q of Object.keys(VOLUMETRIC_QUALITY_PRESETS)) {
    ctrl.setQuality(q);
    assert.equal(pass.quality, q);
    assert.equal(ctrl.qualityPreset, q);
  }

  // Custom time-of-day override stays stable when update() runs
  ctrl.setTimeOfDay(14, -120);
  const customX = sun.position.x;
  const customY = sun.position.y;
  ctrl.update(0.016);
  assert.ok(Math.abs(sun.position.x - customX) < 1e-4);
  assert.ok(Math.abs(sun.position.y - customY) < 1e-4);

  // Weather mapping
  ctrl.syncWithWeather('rain', 'day', true);
  assert.equal(ctrl.presetId, 'rainy_atmosphere');

  // Plumes & Particle-to-Volume bridge
  const plume = ctrl.bindParticlePlume({ position: new Vector3(1, 2, 3), radius: 2.5, emissionStrength: 1.2 });
  assert.equal(plume.volume.emissionStrength, 1.2);
  plume.setDensity(0.11);
  assert.equal(plume.volume.density, 0.11);
  plume.dispose();

  const blast = ctrl.triggerExplosionVolume(new Vector3(0, 1, 0), { durationSeconds: 1.0, baseRadius: 1.5, maxRadius: 5.5 });
  assert.equal(scene.getFogVolumes(true).includes(blast), true);
  for (let i = 0; i < 12; i++) ctrl.update(0.1);
  assert.equal(scene.getFogVolumes(true).includes(blast), false);

  ctrl.dispose();
  pass.dispose();
});

test('VolumetricFogPass integrates CSM shadow state, PointLights, SpotLights, FogVolumes, and telemetry', () => {
  const createdTargets = [];
  const screenPasses = [];
  const shadowRt = new RenderTarget2D(1024, 1024, { colorBuffer: false, depthBuffer: true, format: 'rgba8' });
  const shadowMatData = new Float32Array(64);
  for (let i = 0; i < 4; i++) {
    shadowMatData[i * 16] = 1;
    shadowMatData[i * 16 + 5] = 1;
    shadowMatData[i * 16 + 10] = 1;
    shadowMatData[i * 16 + 15] = 1;
  }

  const renderer = {
    backend: 'webgl2',
    capabilities: {
      backend: 'webgl2',
      maxTextureSize: 8192,
      maxVertexAttributes: 16,
      maxSamples: 4,
      instancing: true,
      hdrRenderTargets: true,
    },
    createRenderTarget(w, h, opts) {
      const rt = new RenderTarget2D(w, h, opts);
      createdTargets.push(rt);
      return rt;
    },
    setRenderTarget() {},
    render() {},
    getActiveShadowState() {
      return {
        shadowTarget: shadowRt,
        cascadeMatrices: shadowMatData,
        cascadeSplits: new Float32Array([24, 60, 120, 220]),
        cascadeRects: new Float32Array([0.5, 0.5, 0, 0, 0.5, 0.5, 0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0.5, 0.5, 0.5]),
        cascadeCount: 4,
        lightDirection: [0.4, 0.8, 0.4],
        lightColor: [1, 0.9, 0.8],
        bias: 0.001,
        shadowDirectionalIndex: 0,
      };
    },
    renderScreenPass(options) {
      screenPasses.push(options);
    },
    dispose() {},
  };

  const scene = new Scene();
  scene.skyAtmosphere = true;
  scene.volumetricLighting.density = 0.015;
  const sun = new DirectionalLight(0xffdfaa, 3);
  sun.castShadow = true;
  const pt = new PointLight(0xff8833, 12, 20);
  pt.position.set(4, 3, -2);
  const sp = new SpotLight(0x66bbff, 18, 30, Math.PI * 0.25, 0.4);
  sp.position.set(-5, 7, 2);
  const fogVol = new FogVolume({ shape: 'sphere', kind: 'smoke', size: [4, 4, 4], density: 0.08 });
  scene.add(sun, pt, sp, fogVol);

  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 220);
  const volPass = new VolumetricFogPass({ quality: 'high' });
  const composer = new PostProcessComposer(renderer, { width: 800, height: 450, hdr: true });
  composer.addPass(volPass);

  composer.render(scene, camera, 0.016);
  composer.render(scene, camera, 0.016); // Enables temporal pass

  const rayCall = screenPasses.find((p) => p.shadowTarget === shadowRt);
  assert.ok(rayCall);
  assert.equal(rayCall.uniforms.uPointCount.value, 1);
  assert.equal(rayCall.uniforms.uSpotCount.value, 1);
  assert.equal(rayCall.uniforms.uVolumeCount.value, 1);
  assert.equal(rayCall.uniforms.uHasShadows.value, 1);

  const tel = volPass.getTelemetry();
  assert.equal(tel.quality, 'high');
  assert.equal(tel.activeVolumes, 1);
  assert.equal(tel.activePointLights, 1);
  assert.equal(tel.activeSpotLights, 1);
  assert.equal(tel.shadowsEnabled, true);
  assert.equal(tel.temporalEnabled, true);
  assert.equal(tel.raymarchWidth, 440);
  assert.equal(tel.raymarchHeight, 248);

  // Reusable artificial light rigs construct valid hierarchy + lights
  const lamp = createStreetLampRig({ position: [5, 0, -5], intensity: 18 });
  const car = createVehicleLightRig({ headlightIntensity: 26 });
  const beacon = createWarningBeaconRig([0, 3, 0], 0xff5500, 12, 16);
  beacon.update(0.4);
  assert.ok(lamp.spotLight.intensity === 18);
  assert.ok(car.leftHeadlight.intensity === 26);
  assert.ok(car.taillightGlow !== null);
  assert.ok(beacon.light.intensity > 0);

  // Advisor recognizes active volumetric lighting as outdoor atmospheric depth
  const bigGround = new Mesh(new BoxGeometry(90, 1, 90), new MeshStandardMaterial({ color: 0x444444 }));
  scene.add(bigGround);
  const report = analyzeSceneQuality(scene);
  assert.equal(report.issues.some((i) => i.id === 'missing-outdoor-atmosphere'), false);

  composer.dispose();
  shadowRt.dispose();
  assert.ok(createdTargets.every((t) => t.disposed));
});
