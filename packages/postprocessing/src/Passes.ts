import { preprocessShader, type ShaderLanguage } from '@aether3d/shaders';
import type { RenderTarget2D, Renderer, ScreenPassUniformValue } from '@aether3d/rendering';
import type { Camera, Scene } from '@aether3d/scene';
import type { PostProcessPass } from './PostProcessPass.js';

function assertPassReady(disposed: boolean, name: string, readTarget: RenderTarget2D): void {
  if (disposed) throw new Error(`Cannot render a disposed ${name}.`);
  if (readTarget.disposed) throw new Error(`${name} input target is disposed.`);
}

function dispatchScreenPass(
  renderer: Renderer,
  fragmentShader: string,
  writeTarget: RenderTarget2D | null,
  readTarget: RenderTarget2D,
  uniforms: Readonly<Record<string, ScreenPassUniformValue>>,
  depthTarget?: RenderTarget2D | null,
  secondaryTarget?: RenderTarget2D | null,
): void {
  renderer.renderScreenPass?.({
    fragmentShader,
    inputTarget: readTarget,
    outputTarget: writeTarget,
    ...(depthTarget !== undefined ? { depthTarget } : {}),
    ...(secondaryTarget !== undefined ? { secondaryTarget } : {}),
    uniforms,
  });
}

function extractSunViewDirection(
  scene?: Scene,
  camera?: Camera,
): { sunViewDir: [number, number, number]; hasSun: number } {
  let sunVx = 0.4;
  let sunVy = 0.8;
  let sunVz = -0.3;
  let hasSun = 0;
  if (scene && camera) {
    interface SunCandidate {
      worldMatrix: { elements: ArrayLike<number> };
      localDirection: { x: number; y: number; z: number };
      castShadow?: boolean | undefined;
    }
    let sunNode: SunCandidate | null = null;
    scene.traverse((node) => {
      if (!node.visible) return;
      const candidate = node as unknown as {
        localDirection?: { x: number; y: number; z: number };
        castShadow?: boolean | undefined;
        worldMatrix: { elements: ArrayLike<number> };
      };
      if (candidate.localDirection && (!sunNode || candidate.castShadow)) {
        sunNode = {
          worldMatrix: candidate.worldMatrix,
          localDirection: candidate.localDirection,
          castShadow: candidate.castShadow,
        };
      }
    });
    if (sunNode !== null) {
      const s = sunNode as SunCandidate;
      const e = s.worldMatrix.elements;
      const lx = s.localDirection.x;
      const ly = s.localDirection.y;
      const lz = s.localDirection.z;
      const wx = -((e[0] ?? 1) * lx + (e[4] ?? 0) * ly + (e[8] ?? 0) * lz);
      const wy = -((e[1] ?? 0) * lx + (e[5] ?? 1) * ly + (e[9] ?? 0) * lz);
      const wz = -((e[2] ?? 0) * lx + (e[6] ?? 0) * ly + (e[10] ?? 1) * lz);
      const wLen = Math.hypot(wx, wy, wz) || 1;
      const ce = camera.worldMatrix.elements;
      sunVx = ((ce[0] ?? 1) * wx + (ce[1] ?? 0) * wy + (ce[2] ?? 0) * wz) / wLen;
      sunVy = ((ce[4] ?? 0) * wx + (ce[5] ?? 1) * wy + (ce[6] ?? 0) * wz) / wLen;
      sunVz = ((ce[8] ?? 0) * wx + (ce[9] ?? 0) * wy + (ce[10] ?? 1) * wz) / wLen;
      hasSun = 1;
    }
  }
  return { sunViewDir: [sunVx, sunVy, sunVz], hasSun };
}

export type ToneMappingMode = 'reinhard' | 'aces-filmic';

export interface ToneMappingPassOptions {
  mode?: ToneMappingMode;
  exposure?: number;
  contrast?: number;
  saturation?: number;
}

export class ToneMappingPass implements PostProcessPass {
  readonly name = 'ToneMappingPass';
  enabled = true;
  readonly needsSwap = true;
  mode: ToneMappingMode;
  exposure: number;
  contrast: number;
  saturation: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private cachedMode: ToneMappingMode | null = null;

  constructor(options: ToneMappingPassOptions = {}) {
    this.mode = options.mode ?? 'aces-filmic';
    this.exposure = options.exposure ?? 1;
    this.contrast = options.contrast ?? 1;
    this.saturation = options.saturation ?? 1;
    if (this.mode !== 'reinhard' && this.mode !== 'aces-filmic') {
      throw new TypeError('ToneMappingPass mode must be "reinhard" or "aces-filmic".');
    }
    if (!Number.isFinite(this.exposure) || this.exposure < 0) {
      throw new RangeError('ToneMappingPass exposure must be non-negative.');
    }
    if (!Number.isFinite(this.contrast) || this.contrast <= 0) {
      throw new RangeError('ToneMappingPass contrast must be positive.');
    }
    if (!Number.isFinite(this.saturation) || this.saturation < 0) {
      throw new RangeError('ToneMappingPass saturation must be non-negative.');
    }
  }

  getShaderSource(language: ShaderLanguage): string {
    const fnName = this.mode === 'reinhard' ? 'toneMapReinhard' : 'toneMapACESFilmic';
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uExposure;
uniform float uIsLinear;
uniform float uContrast;
uniform float uSaturation;
out vec4 outColor;
#include <tone_mapping>
#include <color_space>
vec3 applyFilmicGrade(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 sat = mix(vec3(luma), c, uSaturation);
  return max((sat - 0.18) * uContrast + 0.18, vec3(0.0));
}
void main() {
  vec4 sampleColor = texture(uInput, vUV);
  if (uIsLinear > 0.5) {
    vec3 mapped = ${fnName}(applyFilmicGrade(sampleColor.rgb), uExposure);
    outColor = vec4(linearToSrgb(mapped), sampleColor.a);
  } else {
    vec3 linear = srgbToLinear(sampleColor.rgb);
    vec3 mapped = ${fnName}(applyFilmicGrade(linear), uExposure);
    outColor = vec4(linearToSrgb(mapped), sampleColor.a);
  }
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
struct ToneUniforms { exposure: f32 }
@group(0) @binding(2) var<uniform> params: ToneUniforms;
#include <tone_mapping>
#include <color_space>
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let sampleColor = textureSample(uInput, uSampler, uv);
  let mapped = ${fnName}(sampleColor.rgb, params.exposure);
  return vec4f(linearToSrgb(mapped), sampleColor.a);
}`;
    return preprocessShader(template, { language }).code;
  }

  setSize(_width: number, _height: number): void {}

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl || this.cachedMode !== this.mode) {
      this.cachedGlsl = this.getShaderSource('glsl');
      this.cachedMode = this.mode;
    }
    const isLinear = readTarget.format === 'rgba16f' && (renderer.capabilities?.hdrRenderTargets ?? false) ? 1 : 0;
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uExposure: this.exposure,
      uIsLinear: isLinear,
      uContrast: this.contrast,
      uSaturation: this.saturation,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface BloomPassOptions {
  threshold?: number;
  strength?: number;
  radius?: number;
  mipLevels?: number;
}

const BLOOM_EXTRACT_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
out vec4 outColor;
vec3 extractBright(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float soft = br - uThreshold + uKnee;
  soft = clamp(soft, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  return c * clamp(contrib, 0.0, 4.0);
}
void main() {
  vec2 h = uTexelSize * 0.5;
  vec3 c0 = texture(uInput, vUV + vec2(-h.x, -h.y)).rgb;
  vec3 c1 = texture(uInput, vUV + vec2( h.x, -h.y)).rgb;
  vec3 c2 = texture(uInput, vUV + vec2(-h.x,  h.y)).rgb;
  vec3 c3 = texture(uInput, vUV + vec2( h.x,  h.y)).rgb;
  outColor = vec4(extractBright((c0 + c1 + c2 + c3) * 0.25), 1.0);
}`;

const BLOOM_BLUR_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexelSize;
uniform vec2 uDirection;
uniform float uRadius;
out vec4 outColor;
void main() {
  float weights[5] = float[5](0.227027, 0.194595, 0.121622, 0.054054, 0.016216);
  vec2 stepUv = uTexelSize * uDirection * max(0.5, uRadius * 3.0);
  vec3 result = texture(uInput, vUV).rgb * weights[0];
  for (int i = 1; i < 5; i++) {
    vec2 off = stepUv * float(i);
    result += texture(uInput, vUV + off).rgb * weights[i];
    result += texture(uInput, vUV - off).rgb * weights[i];
  }
  outColor = vec4(result, 1.0);
}`;

const BLOOM_COMPOSITE_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uSecondary;
uniform float uStrength;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  vec3 bloom = texture(uSecondary, vUV).rgb;
  outColor = vec4(base.rgb + bloom * uStrength, base.a);
}`;

export class BloomPass implements PostProcessPass {
  readonly name = 'BloomPass';
  enabled = true;
  readonly needsSwap = true;
  threshold: number;
  strength: number;
  radius: number;
  readonly mipLevels: number;
  disposed = false;
  private brightTarget: RenderTarget2D | null = null;
  private blurTempTarget: RenderTarget2D | null = null;
  private width = 0;
  private height = 0;

  constructor(options: BloomPassOptions = {}) {
    this.threshold = options.threshold ?? 0.85;
    this.strength = options.strength ?? 0.6;
    this.radius = options.radius ?? 0.4;
    this.mipLevels = options.mipLevels ?? 5;
    if (!Number.isFinite(this.threshold) || this.threshold < 0) {
      throw new RangeError('BloomPass threshold must be non-negative.');
    }
    if (!Number.isFinite(this.strength) || this.strength < 0) {
      throw new RangeError('BloomPass strength must be non-negative.');
    }
    if (!Number.isFinite(this.radius) || this.radius < 0) {
      throw new RangeError('BloomPass radius must be non-negative.');
    }
    if (!Number.isInteger(this.mipLevels) || this.mipLevels < 1 || this.mipLevels > 8) {
      throw new RangeError('BloomPass mipLevels must be an integer between 1 and 8.');
    }
  }

  setSize(width: number, height: number): void {
    const bw = Math.max(1, Math.floor(width / 2));
    const bh = Math.max(1, Math.floor(height / 2));
    if (bw !== this.width || bh !== this.height) {
      this.releaseBlurTargets();
      this.width = bw;
      this.height = bh;
    }
  }

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uThreshold;
uniform float uStrength;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  float luma = dot(base.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 bloom = max(base.rgb - vec3(uThreshold), vec3(0.0)) * uStrength;
  outColor = vec4(base.rgb + bloom * smoothstep(uThreshold * 0.8, uThreshold + 0.3, luma), base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
struct BloomUniforms { threshold: f32, strength: f32 }
@group(0) @binding(2) var<uniform> params: BloomUniforms;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSample(uInput, uSampler, uv);
  let luma = dot(base.rgb, vec3f(0.2126, 0.7152, 0.0722));
  let bloom = max(base.rgb - vec3f(params.threshold), vec3f(0.0)) * params.strength;
  return vec4f(base.rgb + bloom * smoothstep(params.threshold * 0.8, params.threshold + 0.3, luma), base.a);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (typeof renderer.renderScreenPass !== 'function') return;

    const bw = Math.max(1, Math.floor(readTarget.width / 2));
    const bh = Math.max(1, Math.floor(readTarget.height / 2));
    if (!this.brightTarget || !this.blurTempTarget || this.width !== bw || this.height !== bh) {
      this.releaseBlurTargets();
      this.width = bw;
      this.height = bh;
      const fmt = readTarget.format;
      this.brightTarget = renderer.createRenderTarget(bw, bh, { colorBuffer: true, depthBuffer: false, format: fmt });
      this.blurTempTarget = renderer.createRenderTarget(bw, bh, { colorBuffer: true, depthBuffer: false, format: fmt });
    }

    dispatchScreenPass(renderer, BLOOM_EXTRACT_GLSL, this.brightTarget, readTarget, {
      uThreshold: this.threshold,
      uKnee: Math.max(0.08, this.threshold * 0.45),
    });

    const passes = Math.max(1, Math.min(3, Math.floor(this.mipLevels / 2)));
    for (let i = 0; i < passes; i++) {
      const rScale = this.radius * (1 + i * 0.65);
      dispatchScreenPass(renderer, BLOOM_BLUR_GLSL, this.blurTempTarget, this.brightTarget, {
        uDirection: [1, 0],
        uRadius: rScale,
      });
      dispatchScreenPass(renderer, BLOOM_BLUR_GLSL, this.brightTarget, this.blurTempTarget, {
        uDirection: [0, 1],
        uRadius: rScale,
      });
    }

    dispatchScreenPass(
      renderer,
      BLOOM_COMPOSITE_GLSL,
      writeTarget,
      readTarget,
      { uStrength: this.strength },
      undefined,
      this.brightTarget,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.releaseBlurTargets();
  }

  private releaseBlurTargets(): void {
    this.brightTarget?.dispose();
    this.blurTempTarget?.dispose();
    this.brightTarget = null;
    this.blurTempTarget = null;
  }
}

export interface FXAAPassOptions {
  edgeThreshold?: number;
  edgeThresholdMin?: number;
}

export class FXAAPass implements PostProcessPass {
  readonly name = 'FXAAPass';
  enabled = true;
  readonly needsSwap = true;
  edgeThreshold: number;
  edgeThresholdMin: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: FXAAPassOptions = {}) {
    this.edgeThreshold = options.edgeThreshold ?? 0.166;
    this.edgeThresholdMin = options.edgeThresholdMin ?? 0.0625;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexelSize;
uniform float uEdgeThreshold;
uniform float uEdgeThresholdMin;
out vec4 outColor;
float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}
void main() {
  vec4 centerSample = texture(uInput, vUV);
  vec3 c = centerSample.rgb;
  vec3 nw = texture(uInput, vUV + vec2(-uTexelSize.x, -uTexelSize.y)).rgb;
  vec3 ne = texture(uInput, vUV + vec2( uTexelSize.x, -uTexelSize.y)).rgb;
  vec3 sw = texture(uInput, vUV + vec2(-uTexelSize.x,  uTexelSize.y)).rgb;
  vec3 se = texture(uInput, vUV + vec2( uTexelSize.x,  uTexelSize.y)).rgb;
  float lC = luma(c);
  float lNW = luma(nw);
  float lNE = luma(ne);
  float lSW = luma(sw);
  float lSE = luma(se);
  float lMin = min(lC, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lC, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(uEdgeThresholdMin, lMax * uEdgeThreshold)) {
    outColor = centerSample;
    return;
  }
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * 0.125, 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexelSize;
  vec3 rgbA = 0.5 * (
    texture(uInput, vUV + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(uInput, vUV + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(uInput, vUV + dir * -0.5).rgb +
    texture(uInput, vUV + dir *  0.5).rgb
  );
  float lB = luma(rgbB);
  outColor = vec4((lB < lMin || lB > lMax) ? rgbA : rgbB, centerSample.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uEdgeThreshold: this.edgeThreshold,
      uEdgeThresholdMin: this.edgeThresholdMin,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface VignettePassOptions {
  offset?: number;
  darkness?: number;
}

export class VignettePass implements PostProcessPass {
  readonly name = 'VignettePass';
  enabled = true;
  readonly needsSwap = true;
  offset: number;
  darkness: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: VignettePassOptions = {}) {
    this.offset = options.offset ?? 1;
    this.darkness = options.darkness ?? 0.5;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uOffset;
uniform float uDarkness;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  vec2 uv = (vUV - vec2(0.5)) * uOffset;
  float falloff = clamp(1.0 - dot(uv, uv) * uDarkness, 0.0, 1.0);
  outColor = vec4(base.rgb * falloff, base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
struct VigUniforms { offset: f32, darkness: f32 }
@group(0) @binding(2) var<uniform> params: VigUniforms;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSample(uInput, uSampler, uv);
  let p = (uv - vec2f(0.5)) * params.offset;
  let falloff = clamp(1.0 - dot(p, p) * params.darkness, 0.0, 1.0);
  return vec4f(base.rgb * falloff, base.a);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uOffset: this.offset,
      uDarkness: this.darkness,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface ChromaticAberrationPassOptions {
  intensity?: number;
}

export class ChromaticAberrationPass implements PostProcessPass {
  readonly name = 'ChromaticAberrationPass';
  enabled = true;
  readonly needsSwap = true;
  intensity: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: ChromaticAberrationPassOptions = {}) {
    this.intensity = options.intensity ?? 0.0025;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uIntensity;
out vec4 outColor;
void main() {
  vec2 offset = (vUV - vec2(0.5)) * uIntensity;
  float r = texture(uInput, vUV + offset).r;
  float g = texture(uInput, vUV).g;
  float b = texture(uInput, vUV - offset).b;
  outColor = vec4(r, g, b, texture(uInput, vUV).a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
struct ChromUniforms { intensity: f32 }
@group(0) @binding(2) var<uniform> params: ChromUniforms;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let offset = (uv - vec2f(0.5)) * params.intensity;
  let r = textureSample(uInput, uSampler, uv + offset).r;
  let g = textureSample(uInput, uSampler, uv).g;
  let b = textureSample(uInput, uSampler, uv - offset).b;
  return vec4f(r, g, b, 1.0);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uIntensity: this.intensity,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface SSAOPassOptions {
  radius?: number;
  intensity?: number;
  bias?: number;
}

/**
 * Normal-oriented Dual-Scale Screen-Space Ambient Occlusion (SSAO) + Screen-Space Contact Shadows pass.
 * Reconstructs view-space normals via derivatives to eliminate flat-plane haloing while darkening
 * true geometric corners, seams, and short-range light-direction contact crevices.
 */
export class SSAOPass implements PostProcessPass {
  readonly name = 'SSAOPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  radius: number;
  intensity: number;
  bias: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: SSAOPassOptions = {}) {
    this.radius = options.radius ?? 14.0;
    this.intensity = options.intensity ?? 0.58;
    this.bias = options.bias ?? 0.03;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform vec2 uTexelSize;
uniform vec2 uNearFar;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uSunViewDir;
uniform float uHasSun;
uniform float uRadius;
uniform float uIntensity;
uniform float uBias;
out vec4 outColor;
float linearDepth(float z) {
  float n = uNearFar.x;
  float f = uNearFar.y;
  return (2.0 * n * f) / max(f + n - (z * 2.0 - 1.0) * (f - n), 1e-4);
}
vec3 getViewPos(vec2 uv, float rawD) {
  float z = linearDepth(rawD);
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(ndc.x * uTanHalfFov * uAspect * z, ndc.y * uTanHalfFov * z, -z);
}
void main() {
  vec4 base = texture(uInput, vUV);
  float rawDepth = texture(uDepth, vUV).r;
  if (rawDepth >= 0.9999) {
    outColor = base;
    return;
  }
  vec3 cPos = getViewPos(vUV, rawDepth);
  float centerZ = -cPos.z;
  vec3 dPdx = dFdx(cPos);
  vec3 dPdy = dFdy(cPos);
  vec3 Nview = normalize(cross(dPdx, dPdy));
  if (Nview.z < 0.0) Nview = -Nview;

  float angle = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283185;
  float s = sin(angle);
  float c = cos(angle);
  mat2 rot = mat2(c, -s, s, c);
  vec2 offsets[10] = vec2[10](
    vec2(0.24, 0.08), vec2(-0.22, -0.14),
    vec2(-0.14, 0.34), vec2(0.18, -0.36),
    vec2(0.55, 0.16), vec2(-0.52, -0.22),
    vec2(-0.24, 0.68), vec2(0.26, -0.66),
    vec2(0.88, -0.32), vec2(-0.42, 0.86)
  );
  float distScale = clamp(12.0 / max(centerZ, 1.0), 0.35, 1.35);
  float occlusion = 0.0;
  for (int i = 0; i < 10; i++) {
    vec2 uvS = clamp(vUV + (rot * offsets[i]) * uTexelSize * uRadius * distScale, vec2(0.001), vec2(0.999));
    float sampleRaw = texture(uDepth, uvS).r;
    if (sampleRaw >= 0.9999) continue;
    vec3 sPos = getViewPos(uvS, sampleRaw);
    vec3 delta = sPos - cPos;
    float dLen = length(delta);
    if (dLen < 1e-4) continue;
    float cosAngle = dot(delta / dLen, Nview);
    float horizon = max(cosAngle - 0.12, 0.0);
    float rangeCheck = smoothstep(2.4, 0.0, dLen / max(centerZ * 0.28, 0.5));
    occlusion += horizon * rangeCheck * (1.0 / (1.0 + dLen * dLen * 0.35));
  }
  float ao = 1.0 - min(1.0, (occlusion / 10.0) * 2.1 * uIntensity);

  // Tight 4-step screen-space directional contact shadow
  float contactVis = 1.0;
  if (uHasSun > 0.5 && centerZ < 45.0) {
    float marchStep = clamp(centerZ * 0.014, 0.03, 0.18);
    float projScale = 0.5 / max(uTanHalfFov, 0.05);
    for (int st = 1; st <= 4; st++) {
      vec3 rayPos = cPos + uSunViewDir * (marchStep * float(st));
      float rZ = -rayPos.z;
      if (rZ <= uNearFar.x) break;
      vec2 rUv = vec2(
        rayPos.x / (rZ * uTanHalfFov * uAspect),
        rayPos.y / (rZ * uTanHalfFov)
      ) * 0.5 + 0.5;
      if (rUv.x < 0.001 || rUv.x > 0.999 || rUv.y < 0.001 || rUv.y > 0.999) break;
      float hitZ = linearDepth(texture(uDepth, rUv).r);
      float thickness = rZ - hitZ;
      if (thickness > 0.012 && thickness < 0.22) {
        contactVis = min(contactVis, 0.62);
      }
    }
    contactVis = mix(1.0, contactVis, 1.0 - smoothstep(25.0, 45.0, centerZ));
  }
  outColor = vec4(base.rgb * clamp(ao, 0.25, 1.0) * contactVis, base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
    camera?: Camera,
    scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    const persp = camera as { near?: number; far?: number; fov?: number; aspect?: number } | undefined;
    const near = persp?.near ?? 0.1;
    const far = persp?.far ?? 350;
    const tanHalfFov = Math.tan((((persp?.fov ?? 60) * Math.PI) / 180) * 0.5);
    const aspect = persp?.aspect ?? (readTarget.width / Math.max(1, readTarget.height));

    const { sunViewDir, hasSun } = extractSunViewDirection(scene, camera);

    dispatchScreenPass(
      renderer,
      this.cachedGlsl,
      writeTarget,
      readTarget,
      {
        uRadius: this.radius,
        uIntensity: this.intensity,
        uBias: this.bias,
        uNearFar: [Math.max(0.01, near), Math.max(near + 1, far)],
        uTanHalfFov: Math.max(0.05, tanHalfFov),
        uAspect: Math.max(0.1, aspect),
        uSunViewDir: sunViewDir,
        uHasSun: hasSun,
      },
      depthTarget ?? readTarget,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface SharpenPassOptions {
  amount?: number;
}

/**
 * FidelityFX Contrast-Adaptive Sharpening (CAS-style) micro-detail post-pass.
 */
export class SharpenPass implements PostProcessPass {
  readonly name = 'SharpenPass';
  enabled = true;
  readonly needsSwap = true;
  amount: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: SharpenPassOptions = {}) {
    this.amount = options.amount ?? 0.34;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform vec2 uTexelSize;
uniform float uAmount;
out vec4 outColor;
void main() {
  vec4 center = texture(uInput, vUV);
  vec3 c = center.rgb;
  vec3 n = texture(uInput, vUV + vec2(0.0, uTexelSize.y)).rgb;
  vec3 s = texture(uInput, vUV - vec2(0.0, uTexelSize.y)).rgb;
  vec3 e = texture(uInput, vUV + vec2(uTexelSize.x, 0.0)).rgb;
  vec3 w = texture(uInput, vUV - vec2(uTexelSize.x, 0.0)).rgb;
  vec3 mn = min(c, min(min(n, s), min(e, w)));
  vec3 mx = max(c, max(max(n, s), max(e, w)));
  vec3 amp = clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0);
  vec3 weight = sqrt(amp) * (-mix(0.05, 0.2, clamp(uAmount, 0.0, 1.5)));
  vec3 rcpW = 1.0 / (1.0 + 4.0 * weight);
  vec3 sharp = clamp((c + (n + s + e + w) * weight) * rcpW, mn, mx);
  outColor = vec4(sharp, center.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uAmount: this.amount,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface ColorGradingPassOptions {
  temperature?: number; // [-1..1] cool..warm
  tint?: number; // [-1..1] green..magenta
  lift?: number; // [-0.2..0.2] shadow floor
  gamma?: number; // [0.5..1.8] midtone balance
  gain?: number; // [0.5..1.8] highlight multiplier
  filmGrain?: number; // [0..0.15] subtle photographic grain
}

/**
 * Film-calibrated color grading pass with temperature/tint white balance,
 * lift/gamma/gain tonal response, and optional temporally jittered photographic grain.
 */
export class ColorGradingPass implements PostProcessPass {
  readonly name = 'ColorGradingPass';
  enabled = true;
  readonly needsSwap = true;
  temperature: number;
  tint: number;
  lift: number;
  gamma: number;
  gain: number;
  filmGrain: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private elapsed = 0;

  constructor(options: ColorGradingPassOptions = {}) {
    this.temperature = options.temperature ?? 0.04;
    this.tint = options.tint ?? 0;
    this.lift = options.lift ?? 0;
    this.gamma = options.gamma ?? 1.0;
    this.gain = options.gain ?? 1.02;
    this.filmGrain = options.filmGrain ?? 0.012;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uTemp;
uniform float uTint;
uniform float uLift;
uniform float uGamma;
uniform float uGain;
uniform float uGrain;
uniform float uTime;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  vec3 c = base.rgb;
  // White balance shift (temperature warm/cool + green/magenta tint)
  c *= vec3(1.0 + uTemp * 0.14 + uTint * 0.06, 1.0 - uTint * 0.08, 1.0 - uTemp * 0.14 + uTint * 0.06);
  c = max(c + vec3(uLift), vec3(0.0));
  c = pow(c, vec3(1.0 / max(uGamma, 0.25))) * uGain;
  if (uGrain > 0.0005) {
    float n = fract(sin(dot(gl_FragCoord.xy + vec2(uTime * 113.7, uTime * 71.3), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += vec3(n * uGrain);
  }
  outColor = vec4(clamp(c, 0.0, 1.0), base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    deltaTime: number,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    this.elapsed = (this.elapsed + deltaTime) % 1000;
    dispatchScreenPass(renderer, this.cachedGlsl, writeTarget, readTarget, {
      uTemp: this.temperature,
      uTint: this.tint,
      uLift: this.lift,
      uGamma: this.gamma,
      uGain: this.gain,
      uGrain: this.filmGrain,
      uTime: this.elapsed,
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}


export interface VolumetricLightShaftPassOptions {
  density?: number;
  weight?: number;
  decay?: number;
  exposure?: number;
  threshold?: number;
  colorTint?: readonly [number, number, number];
}

/**
 * Screen-space crepuscular volumetric light shafts occluded by the scene depth buffer
 * toward the active directional sun light.
 */
export class VolumetricLightShaftPass implements PostProcessPass {
  readonly name = 'VolumetricLightShaftPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  density: number;
  weight: number;
  decay: number;
  exposure: number;
  threshold: number;
  colorTint: [number, number, number];
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: VolumetricLightShaftPassOptions = {}) {
    this.density = options.density ?? 0.65;
    this.weight = options.weight ?? 0.045;
    this.decay = options.decay ?? 0.94;
    this.exposure = options.exposure ?? 0.42;
    this.threshold = options.threshold ?? 0.72;
    const t = options.colorTint ?? [1.0, 0.9, 0.72];
    this.colorTint = [t[0], t[1], t[2]];
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform vec2 uSunScreenUv;
uniform float uSunVisibility;
uniform float uDensity;
uniform float uWeight;
uniform float uDecay;
uniform float uExposure;
uniform float uThreshold;
uniform vec3 uColorTint;
out vec4 outColor;
#include <volumetric_light_mask>
void main() {
  vec4 base = texture(uInput, vUV);
  if (uSunVisibility <= 0.001) {
    outColor = base;
    return;
  }
  vec2 deltaUv = (vUV - uSunScreenUv) * (uDensity / 16.0);
  vec2 tc = vUV;
  float illumDecay = 1.0;
  vec3 shafts = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    tc -= deltaUv;
    vec2 safeUv = clamp(tc, vec2(0.001), vec2(0.999));
    float d = texture(uDepth, safeUv).r;
    vec3 col = texture(uInput, safeUv).rgb;
    vec3 mask = volumetricLightMask(col, d, uThreshold, 0.25, 1.0);
    shafts += mask * illumDecay * uWeight;
    illumDecay *= uDecay;
  }
  outColor = vec4(base.rgb + shafts * uExposure * uSunVisibility * uColorTint, base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
    camera?: Camera,
    scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    let sunU = 0.5;
    let sunV = 0.8;
    let sunVis = 0;
    if (scene && camera) {
      const { sunViewDir, hasSun } = extractSunViewDirection(scene, camera);
      if (hasSun > 0.5 && sunViewDir[2] < -0.05) {
        const persp = camera as unknown as { fov?: number; aspect?: number };
        const tanHalfFov = Math.tan((((persp?.fov ?? 60) * Math.PI) / 180) * 0.5);
        const aspect = persp?.aspect ?? (readTarget.width / Math.max(1, readTarget.height));
        const invZ = 1 / Math.max(0.05, -sunViewDir[2]);
        const ndcX = (sunViewDir[0] * invZ) / (tanHalfFov * aspect);
        const ndcY = (sunViewDir[1] * invZ) / tanHalfFov;
        sunU = ndcX * 0.5 + 0.5;
        sunV = ndcY * 0.5 + 0.5;
        const offScreenDist = Math.max(Math.abs(sunU - 0.5), Math.abs(sunV - 0.5));
        sunVis = Math.max(0, 1 - Math.max(0, offScreenDist - 0.6) * 1.4) * Math.min(1, -sunViewDir[2] * 3);
      }
    }

    dispatchScreenPass(
      renderer,
      this.cachedGlsl,
      writeTarget,
      readTarget,
      {
        uSunScreenUv: [sunU, sunV],
        uSunVisibility: sunVis,
        uDensity: this.density,
        uWeight: this.weight,
        uDecay: this.decay,
        uExposure: this.exposure,
        uThreshold: this.threshold,
        uColorTint: this.colorTint,
      },
      depthTarget ?? readTarget,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}

export interface DepthOfFieldPassOptions {
  focusDistance?: number;
  aperture?: number;
  maxBlur?: number;
}

/**
 * Depth-aware cinematic Depth of Field pass computing circle-of-confusion from linearized
 * scene depth against a configurable focus plane and bokeh aperture.
 */
export class DepthOfFieldPass implements PostProcessPass {
  readonly name = 'DepthOfFieldPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  focusDistance: number;
  aperture: number;
  maxBlur: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private width = 1280;
  private height = 720;

  constructor(options: DepthOfFieldPassOptions = {}) {
    this.focusDistance = options.focusDistance ?? 10;
    this.aperture = options.aperture ?? 0.55;
    this.maxBlur = options.maxBlur ?? 3.5;
  }

  setSize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform vec2 uNearFar;
uniform vec2 uTexelSize;
uniform float uFocusDistance;
uniform float uAperture;
uniform float uMaxBlur;
out vec4 outColor;
float linearizeD(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}
void main() {
  vec4 center = texture(uInput, vUV);
  float rawD = texture(uDepth, vUV).r;
  float dist = linearizeD(rawD);
  float coc = rawD >= 0.9999 ? 0.35 : clamp(abs(dist - uFocusDistance) / max(uFocusDistance, 0.5) * uAperture, 0.0, 1.0);
  if (coc < 0.04) {
    outColor = center;
    return;
  }
  vec2 rad = uTexelSize * (coc * uMaxBlur);
  const vec2 taps[8] = vec2[8](
    vec2(0.707, 0.707), vec2(-0.707, 0.707), vec2(0.707, -0.707), vec2(-0.707, -0.707),
    vec2(1.0, 0.0), vec2(-1.0, 0.0), vec2(0.0, 1.0), vec2(0.0, -1.0)
  );
  vec3 acc = center.rgb;
  for (int i = 0; i < 8; i++) {
    acc += texture(uInput, clamp(vUV + taps[i] * rad, vec2(0.001), vec2(0.999))).rgb;
  }
  outColor = vec4(mix(center.rgb, acc / 9.0, coc), center.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
    camera?: Camera,
    _scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    const persp = camera as { near?: number; far?: number } | undefined;
    const near = persp?.near ?? 0.1;
    const far = persp?.far ?? 350;
    const w = Math.max(1, readTarget.width || this.width);
    const h = Math.max(1, readTarget.height || this.height);

    dispatchScreenPass(
      renderer,
      this.cachedGlsl,
      writeTarget,
      readTarget,
      {
        uNearFar: [Math.max(0.01, near), Math.max(near + 1, far)],
        uTexelSize: [1 / w, 1 / h],
        uFocusDistance: this.focusDistance,
        uAperture: this.aperture,
        uMaxBlur: this.maxBlur,
      },
      depthTarget ?? readTarget,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}

export {
  VolumetricFogPass,
  VOLUMETRIC_QUALITY_PRESETS,
  type VolumetricFogPassOptions,
  type VolumetricQualityPreset,
  type VolumetricQualityConfig,
  type VolumetricPassTelemetry,
} from './VolumetricPass.js';

export interface MotionBlurPassOptions {
  strength?: number;
  maxVelocity?: number;
}

/**
 * Per-pixel camera reprojection Motion Blur pass computing screen velocity from depth +
 * previous frame's view-projection matrix.
 */
export class MotionBlurPass implements PostProcessPass {
  readonly name = 'MotionBlurPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  strength: number;
  maxVelocity: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private viewScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private vpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private invVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private prevVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private hasPrev = false;

  constructor(options: MotionBlurPassOptions = {}) {
    this.strength = options.strength ?? 0.65;
    this.maxVelocity = options.maxVelocity ?? 0.035;
  }

  setSize(_width: number, _height: number): void {}

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform mat4 uInvViewProjection;
uniform mat4 uPrevViewProjection;
uniform float uStrength;
uniform float uMaxVelocity;
uniform float uEnabledFlag;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  float d = texture(uDepth, vUV).r;
  if (uEnabledFlag < 0.5 || d >= 0.9999) {
    outColor = base;
    return;
  }
  vec4 clip = vec4(vUV * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 worldH = uInvViewProjection * clip;
  vec4 prevClip = uPrevViewProjection * (worldH / max(abs(worldH.w), 1e-5));
  vec2 prevUV = (prevClip.xy / max(abs(prevClip.w), 1e-5)) * 0.5 + 0.5;
  vec2 vel = (vUV - prevUV) * uStrength;
  float vLen = length(vel);
  if (vLen < 0.0005) {
    outColor = base;
    return;
  }
  vel = vel * min(1.0, uMaxVelocity / vLen);
  vec3 sum = base.rgb;
  for (int i = 1; i <= 5; i++) {
    float t = (float(i) / 5.0 - 0.5);
    sum += texture(uInput, clamp(vUV + vel * t, vec2(0.001), vec2(0.999))).rgb;
  }
  outColor = vec4(sum / 6.0, base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
    camera?: Camera,
    _scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void {
    assertPassReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    if (camera) {
      if (!this.viewScratch) {
        this.viewScratch = camera.getViewMatrix();
        this.vpScratch = camera.projectionMatrix.clone();
        this.invVpScratch = camera.projectionMatrix.clone();
        this.prevVpScratch = camera.projectionMatrix.clone();
      } else {
        camera.getViewMatrix(this.viewScratch);
      }
      camera.updateProjectionMatrix();
      this.vpScratch!.copy(camera.projectionMatrix).multiply(this.viewScratch);
      this.invVpScratch!.copy(this.vpScratch!).invert();
      if (!this.hasPrev) {
        this.prevVpScratch!.copy(this.vpScratch!);
      }
    }

    dispatchScreenPass(
      renderer,
      this.cachedGlsl,
      writeTarget,
      readTarget,
      {
        uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
        uPrevViewProjection: this.prevVpScratch ? this.prevVpScratch.elements : new Float32Array(16),
        uStrength: this.strength,
        uMaxVelocity: this.maxVelocity,
        uEnabledFlag: camera && this.hasPrev ? 1 : 0,
      },
      depthTarget ?? readTarget,
    );

    if (camera && this.vpScratch && this.prevVpScratch) {
      this.prevVpScratch.copy(this.vpScratch);
      this.hasPrev = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}

export {
  ScreenSpaceReflectionPass,
  OutlineEdgePass,
  KuwaharaPainterlyPass,
  type ScreenSpaceReflectionPassOptions,
  type OutlineEdgePassOptions,
  type KuwaharaPainterlyPassOptions,
} from './StylizedAndReflectionPasses.js';

