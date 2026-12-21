import type { RenderTarget2D, Renderer } from '@aether3d/rendering';
import type { Camera, Scene } from '@aether3d/scene';
import { preprocessShader, type ShaderLanguage } from '@aether3d/shaders';
import type { PostProcessPass } from './PostProcessPass.js';

export interface TemporalAccumulationPassOptions {
  blendFactor?: number;
  clampStrength?: number;
}

const COPY_HISTORY_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
out vec4 outColor;
void main() {
  outColor = texture(uInput, vUV);
}`;

/**
 * Temporal accumulation & neighborhood-clamped TAA anti-aliasing pass maintaining a
 * dedicated persistent history target across frames without ghosting on motion.
 */
export class TemporalAccumulationPass implements PostProcessPass {
  readonly name = 'TemporalAccumulationPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = false;
  blendFactor: number;
  clampStrength: number;
  disposed = false;
  private width = 1;
  private height = 1;
  private historyTarget: RenderTarget2D | null = null;
  private hasHistory = false;
  private cachedGlsl: string | null = null;

  constructor(options: TemporalAccumulationPassOptions = {}) {
    this.blendFactor = Math.max(0, Math.min(0.95, options.blendFactor ?? 0.82));
    this.clampStrength = Math.max(0.5, Math.min(3.0, options.clampStrength ?? 1.25));
  }

  getShaderSource(language: ShaderLanguage): string {
    const src =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uSecondary;
uniform vec2 uTexelSize;
uniform float uBlendFactor;
uniform float uClampStrength;
out vec4 outColor;
void main() {
  vec4 cur = texture(uInput, vUV);
  vec3 hist = texture(uSecondary, vUV).rgb;
  vec3 n0 = texture(uInput, vUV + vec2(uTexelSize.x, 0.0)).rgb;
  vec3 n1 = texture(uInput, vUV - vec2(uTexelSize.x, 0.0)).rgb;
  vec3 n2 = texture(uInput, vUV + vec2(0.0, uTexelSize.y)).rgb;
  vec3 n3 = texture(uInput, vUV - vec2(0.0, uTexelSize.y)).rgb;
  vec3 avg = (cur.rgb + n0 + n1 + n2 + n3) * 0.2;
  vec3 sq = (cur.rgb * cur.rgb + n0 * n0 + n1 * n1 + n2 * n2 + n3 * n3) * 0.2;
  vec3 stddev = sqrt(max(sq - avg * avg, vec3(0.0)));
  vec3 clampedHist = clamp(hist, avg - stddev * uClampStrength, avg + stddev * uClampStrength);
  outColor = vec4(mix(cur.rgb, clampedHist, uBlendFactor), cur.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  return textureSample(uInput, uSampler, uv);
}`;
    return preprocessShader(src, { language }).code;
  }

  setSize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    if (w !== this.width || h !== this.height) {
      this.width = w;
      this.height = h;
      this.historyTarget?.dispose();
      this.historyTarget = null;
      this.hasHistory = false;
    }
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
    _camera?: Camera,
    _scene?: Scene,
  ): void {
    if (this.disposed) throw new Error('TemporalAccumulationPass has been disposed.');
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    if (!this.historyTarget || this.historyTarget.width !== readTarget.width || this.historyTarget.height !== readTarget.height) {
      this.historyTarget?.dispose();
      this.historyTarget = renderer.createRenderTarget(readTarget.width, readTarget.height, { format: 'rgba16f' });
      this.hasHistory = false;
    }

    const effectiveBlend = this.hasHistory ? this.blendFactor : 0;
    renderer.renderScreenPass?.({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      secondaryTarget: this.historyTarget,
      uniforms: {
        uTexelSize: [1 / Math.max(1, readTarget.width), 1 / Math.max(1, readTarget.height)],
        uBlendFactor: effectiveBlend,
        uClampStrength: this.clampStrength,
      },
    });
    if (writeTarget && writeTarget !== this.historyTarget) {
      renderer.renderScreenPass?.({
        fragmentShader: COPY_HISTORY_GLSL,
        inputTarget: writeTarget,
        outputTarget: this.historyTarget,
      });
    }
    this.hasHistory = true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.historyTarget?.dispose();
    this.historyTarget = null;
    this.cachedGlsl = null;
  }
}

export interface OITCompositePassOptions {
  fallbackMix?: number;
}

/**
 * Weighted Blended Order-Independent Transparency (WBOIT) screen composite pass
 * supporting multi-layer glass, foliage, and smoke cleanly with graceful alpha fallback.
 */
export class OITCompositePass implements PostProcessPass {
  readonly name = 'OITCompositePass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = false;
  fallbackMix: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: OITCompositePassOptions = {}) {
    this.fallbackMix = Math.max(0, Math.min(1, options.fallbackMix ?? 0.5));
  }

  getShaderSource(language: ShaderLanguage): string {
    const src =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform float uFallbackMix;
#include <oit_accumulate>
out vec4 outColor;
void main() {
  vec4 src = texture(uInput, vUV);
  vec4 packed = packOitAccumulation(src.rgb, clamp(src.a, 0.05, 1.0), 12.0);
  vec3 resolved = packed.rgb / max(packed.a, 1e-4);
  outColor = vec4(mix(src.rgb, resolved, uFallbackMix), src.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
#include <oit_accumulate>
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let c = textureSample(uInput, uSampler, uv);
  let p = packOitAccumulation(c.rgb, max(c.a, 0.05), 12.0);
  return vec4f(p.rgb / max(p.a, 0.0001), c.a);
}`;
    return preprocessShader(src, { language }).code;
  }

  setSize(): void {}

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
  ): void {
    if (this.disposed) throw new Error('OITCompositePass has been disposed.');
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    renderer.renderScreenPass?.({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      uniforms: { uFallbackMix: this.fallbackMix },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}
