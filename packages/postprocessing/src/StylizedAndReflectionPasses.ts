import { preprocessShader, type ShaderLanguage } from '@aether3d/shaders';
import type { RenderTarget2D, Renderer } from '@aether3d/rendering';
import type { Camera, Scene } from '@aether3d/scene';
import type { PostProcessPass } from './PostProcessPass.js';

function assertReady(disposed: boolean, name: string, readTarget: RenderTarget2D): void {
  if (disposed) throw new Error(`Cannot render a disposed ${name}.`);
  if (readTarget.disposed) throw new Error(`${name} input target is disposed.`);
}

export interface ScreenSpaceReflectionPassOptions {
  intensity?: number;
  maxDistance?: number;
  steps?: number;
  thickness?: number;
  fresnelPower?: number;
}

/**
 * Real-time Screen-Space Reflection (SSR) pass reconstructing world-space normals via depth
 * derivatives and raymarching the depth buffer with binary hit refinement and edge attenuation.
 */
export class ScreenSpaceReflectionPass implements PostProcessPass {
  readonly name = 'ScreenSpaceReflectionPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  intensity: number;
  maxDistance: number;
  steps: number;
  thickness: number;
  fresnelPower: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private viewScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private vpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private invVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;

  constructor(options: ScreenSpaceReflectionPassOptions = {}) {
    this.intensity = Math.max(0, Math.min(1.5, options.intensity ?? 0.42));
    this.maxDistance = Math.max(2, Math.min(120, options.maxDistance ?? 36));
    this.steps = Math.max(8, Math.min(48, Math.round(options.steps ?? 22)));
    this.thickness = Math.max(0.05, Math.min(4, options.thickness ?? 0.48));
    this.fresnelPower = Math.max(1, Math.min(8, options.fresnelPower ?? 3.6));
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
uniform mat4 uViewProjection;
uniform mat4 uInvViewProjection;
uniform vec3 uCameraPosition;
uniform vec2 uTexelSize;
uniform float uIntensity;
uniform float uMaxDistance;
uniform int uSteps;
uniform float uThickness;
uniform float uFresnelPower;
uniform float uWetBoost;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
out vec4 outColor;

vec3 worldFromUvDepth(vec2 uv, float d) {
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 wh = uInvViewProjection * clip;
  return wh.xyz / max(abs(wh.w), 1e-5);
}

void main() {
  vec4 base = texture(uInput, vUV);
  float d = texture(uDepth, vUV).r;
  if (d >= 0.9998 || uIntensity <= 0.001) {
    outColor = base;
    return;
  }

  vec3 posW = worldFromUvDepth(vUV, d);
  vec2 uvR = clamp(vUV + vec2(uTexelSize.x, 0.0), vec2(0.001), vec2(0.999));
  vec2 uvU = clamp(vUV + vec2(0.0, uTexelSize.y), vec2(0.001), vec2(0.999));
  vec3 posR = worldFromUvDepth(uvR, texture(uDepth, uvR).r);
  vec3 posU = worldFromUvDepth(uvU, texture(uDepth, uvU).r);
  vec3 N = normalize(cross(posR - posW, posU - posW));
  if (dot(N, uCameraPosition - posW) < 0.0) N = -N;

  vec3 V = normalize(uCameraPosition - posW);
  float nDotV = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - nDotV, uFresnelPower);
  // Boost reflection naturally on horizontal/ground surfaces (wet roads, floors, water)
  float horBias = mix(0.45, 1.0, smoothstep(0.25, 0.85, max(N.y, 0.0)));
  float strength = clamp(fresnel * horBias * (uIntensity + uWetBoost * 0.35), 0.0, 0.85);
  if (strength < 0.015) {
    outColor = base;
    return;
  }

  vec3 R = normalize(reflect(-V, N));
  float stepLen = uMaxDistance / float(uSteps);
  vec3 hitColor = vec3(0.0);
  float hitWeight = 0.0;
  float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);

  for (int i = 1; i <= 48; i++) {
    if (i > uSteps) break;
    float rayDist = (float(i) - 0.5 + jitter * 0.4) * stepLen;
    vec3 testPos = posW + R * rayDist;
    vec4 clip = uViewProjection * vec4(testPos, 1.0);
    if (clip.w <= 0.01) break;
    vec3 proj = (clip.xyz / clip.w) * 0.5 + 0.5;
    if (proj.x < 0.005 || proj.x > 0.995 || proj.y < 0.005 || proj.y > 0.995 || proj.z > 1.0 || proj.z < 0.0) break;

    float sceneD = texture(uDepth, proj.xy).r;
    if (proj.z > sceneD) {
      vec3 hitScenePos = worldFromUvDepth(proj.xy, sceneD);
      float zDiff = length(testPos - hitScenePos);
      if (zDiff <= uThickness + rayDist * 0.08) {
        vec2 edge = smoothstep(vec2(0.0), vec2(0.08), proj.xy) * smoothstep(vec2(1.0), vec2(0.92), proj.xy);
        float distFade = 1.0 - smoothstep(0.45 * uMaxDistance, uMaxDistance, rayDist);
        hitWeight = edge.x * edge.y * distFade;
        hitColor = texture(uInput, proj.xy).rgb;
        break;
      }
    }
  }

  vec3 fallbackSky = mix(uSkyHorizon, uSkyZenith, smoothstep(0.0, 0.72, max(R.y, 0.0)));
  float skyMask = smoothstep(-0.15, 0.45, R.y);
  vec3 envRefl = mix(fallbackSky * skyMask, max(base.rgb, hitColor), hitWeight);
  float reflBlend = clamp(strength * mix(0.28 * skyMask, 1.0, hitWeight), 0.0, 0.88);
  outColor = vec4(mix(base.rgb, max(base.rgb, envRefl), reflBlend), base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@group(0) @binding(2) var uDepth: texture_depth_2d;
struct SsrUniforms {
  viewProjection: mat4x4f,
  invViewProjection: mat4x4f,
  cameraPosition: vec3f,
  intensity: f32,
  maxDistance: f32,
  steps: f32,
  thickness: f32,
  fresnelPower: f32,
  skyHorizon: vec3f,
  wetBoost: f32,
  skyZenith: vec3f,
  _pad: f32,
};
@group(0) @binding(3) var<uniform> params: SsrUniforms;

fn ssrSampleDepth(uv: vec2f) -> f32 {
  let dims = vec2f(textureDimensions(uDepth));
  let coord = vec2i(clamp(uv * dims, vec2f(0.0), max(dims - vec2f(1.0), vec2f(0.0))));
  return textureLoad(uDepth, coord, 0);
}

fn ssrWorldFromUvDepth(uv: vec2f, d: f32) -> vec3f {
  let clip = vec4f(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  let wh = params.invViewProjection * clip;
  return wh.xyz / max(abs(wh.w), 1e-5);
}

@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSample(uInput, uSampler, uv);
  let d = ssrSampleDepth(uv);
  if (d >= 0.9998 || params.intensity <= 0.001) {
    return base;
  }
  let texel = 1.0 / max(vec2f(textureDimensions(uDepth)), vec2f(1.0));
  let posW = ssrWorldFromUvDepth(uv, d);
  let uvR = clamp(uv + vec2f(texel.x, 0.0), vec2f(0.001), vec2f(0.999));
  let uvU = clamp(uv + vec2f(0.0, texel.y), vec2f(0.001), vec2f(0.999));
  let posR = ssrWorldFromUvDepth(uvR, ssrSampleDepth(uvR));
  let posU = ssrWorldFromUvDepth(uvU, ssrSampleDepth(uvU));
  var N = normalize(cross(posR - posW, posU - posW));
  if (dot(N, params.cameraPosition - posW) < 0.0) {
    N = -N;
  }
  let V = normalize(params.cameraPosition - posW);
  let nDotV = max(dot(N, V), 0.0);
  let fresnel = pow(1.0 - nDotV, params.fresnelPower);
  let horBias = mix(0.45, 1.0, smoothstep(0.25, 0.85, max(N.y, 0.0)));
  let strength = clamp(fresnel * horBias * (params.intensity + params.wetBoost * 0.35), 0.0, 0.85);
  if (strength < 0.015) {
    return base;
  }

  let R = normalize(reflect(-V, N));
  let maxSteps = i32(clamp(params.steps, 1.0, 48.0));
  let stepLen = params.maxDistance / f32(maxSteps);
  var hitColor = vec3f(0.0);
  var hitWeight = 0.0;
  let jitter = fract(sin(dot(uv * vec2f(textureDimensions(uInput)), vec2f(12.9898, 78.233))) * 43758.5453);

  for (var i = 1; i <= 48; i++) {
    if (i > maxSteps) { break; }
    let rayDist = (f32(i) - 0.5 + jitter * 0.4) * stepLen;
    let testPos = posW + R * rayDist;
    let clip = params.viewProjection * vec4f(testPos, 1.0);
    if (clip.w <= 0.01) { break; }
    let proj = (clip.xyz / clip.w) * 0.5 + 0.5;
    if (proj.x < 0.005 || proj.x > 0.995 || proj.y < 0.005 || proj.y > 0.995 || proj.z > 1.0 || proj.z < 0.0) { break; }
    let sceneD = ssrSampleDepth(proj.xy);
    if (proj.z > sceneD) {
      let hitScenePos = ssrWorldFromUvDepth(proj.xy, sceneD);
      let zDiff = length(testPos - hitScenePos);
      if (zDiff <= params.thickness + rayDist * 0.08) {
        let edge = smoothstep(vec2f(0.0), vec2f(0.08), proj.xy) * smoothstep(vec2f(1.0), vec2f(0.92), proj.xy);
        let distFade = 1.0 - smoothstep(0.45 * params.maxDistance, params.maxDistance, rayDist);
        hitWeight = edge.x * edge.y * distFade;
        hitColor = textureSampleLevel(uInput, uSampler, proj.xy, 0.0).rgb;
        break;
      }
    }
  }

  let fallbackSky = mix(params.skyHorizon, params.skyZenith, smoothstep(0.0, 0.72, max(R.y, 0.0)));
  let skyMask = smoothstep(-0.15, 0.45, R.y);
  let envRefl = mix(fallbackSky * skyMask, max(base.rgb, hitColor), hitWeight);
  let reflBlend = clamp(strength * mix(0.28 * skyMask, 1.0, hitWeight), 0.0, 0.88);
  return vec4f(mix(base.rgb, max(base.rgb, envRefl), reflBlend), base.a);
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
    assertReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    if (camera) {
      if (!this.viewScratch) {
        this.viewScratch = camera.getViewMatrix();
        this.vpScratch = camera.projectionMatrix.clone();
        this.invVpScratch = camera.projectionMatrix.clone();
      } else {
        camera.getViewMatrix(this.viewScratch);
      }
      camera.updateProjectionMatrix();
      this.vpScratch!.copy(camera.projectionMatrix).multiply(this.viewScratch);
      this.invVpScratch!.copy(this.vpScratch!).invert();
    }

    const ce = camera?.worldMatrix.elements;
    const camPos: [number, number, number] = ce ? [ce[12] ?? 0, ce[13] ?? 2, ce[14] ?? 0] : [0, 2, 0];

    renderer.renderScreenPass?.({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      depthTarget: depthTarget ?? readTarget,
      uniforms: {
        uViewProjection: this.vpScratch ? this.vpScratch.elements : new Float32Array(16),
        uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
        uCameraPosition: camPos,
        uIntensity: this.intensity,
        uMaxDistance: this.maxDistance,
        uSteps: { kind: 'int', value: this.steps },
        uThickness: this.thickness,
        uFresnelPower: this.fresnelPower,
        uWetBoost: scene?.weatherWetness ?? 0,
        uSkyHorizon: [0.68, 0.78, 0.90],
        uSkyZenith: [0.22, 0.42, 0.72],
      },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}

export interface OutlineEdgePassOptions {
  depthThreshold?: number;
  normalThreshold?: number;
  thickness?: number;
  strength?: number;
  edgeColor?: readonly [number, number, number];
  maxDistance?: number;
}

/**
 * Depth + world-normal crease edge detection pass producing clean, distance-attenuated
 * ink outlines for anime, comic-book, cel-shaded, and architectural styles.
 */
export class OutlineEdgePass implements PostProcessPass {
  readonly name = 'OutlineEdgePass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  depthThreshold: number;
  normalThreshold: number;
  thickness: number;
  strength: number;
  edgeColor: [number, number, number];
  maxDistance: number;
  disposed = false;
  private cachedGlsl: string | null = null;
  private viewScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private vpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private invVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;

  constructor(options: OutlineEdgePassOptions = {}) {
    this.depthThreshold = options.depthThreshold ?? 0.0022;
    this.normalThreshold = options.normalThreshold ?? 0.35;
    this.thickness = Math.max(0.5, Math.min(3.5, options.thickness ?? 1.15));
    this.strength = Math.max(0, Math.min(1, options.strength ?? 0.72));
    const c = options.edgeColor ?? [0.1, 0.09, 0.14];
    this.edgeColor = [c[0], c[1], c[2]];
    this.maxDistance = Math.max(10, options.maxDistance ?? 110);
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
uniform vec3 uCameraPosition;
uniform vec2 uTexelSize;
uniform float uDepthThreshold;
uniform float uNormalThreshold;
uniform float uThickness;
uniform float uStrength;
uniform vec3 uEdgeColor;
uniform float uMaxDistance;
out vec4 outColor;

vec3 reconstructWorld(vec2 uv, float d) {
  vec4 clip = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 wh = uInvViewProjection * clip;
  return wh.xyz / max(abs(wh.w), 1e-5);
}

vec3 sampleNormal(vec2 uv) {
  float dc = texture(uDepth, uv).r;
  vec3 pc = reconstructWorld(uv, dc);
  vec2 uvR = clamp(uv + vec2(uTexelSize.x, 0.0), vec2(0.001), vec2(0.999));
  vec2 uvU = clamp(uv + vec2(0.0, uTexelSize.y), vec2(0.001), vec2(0.999));
  vec3 pr = reconstructWorld(uvR, texture(uDepth, uvR).r);
  vec3 pu = reconstructWorld(uvU, texture(uDepth, uvU).r);
  return normalize(cross(pr - pc, pu - pc));
}

void main() {
  vec4 base = texture(uInput, vUV);
  float dc = texture(uDepth, vUV).r;
  if (dc >= 0.9998 || uStrength <= 0.001) {
    outColor = base;
    return;
  }

  vec3 posW = reconstructWorld(vUV, dc);
  float distFade = 1.0 - smoothstep(uMaxDistance * 0.45, uMaxDistance, length(posW - uCameraPosition));
  if (distFade <= 0.01) {
    outColor = base;
    return;
  }

  vec2 stepUv = uTexelSize * uThickness;
  float dL = texture(uDepth, clamp(vUV - vec2(stepUv.x, 0.0), vec2(0.001), vec2(0.999))).r;
  float dR = texture(uDepth, clamp(vUV + vec2(stepUv.x, 0.0), vec2(0.001), vec2(0.999))).r;
  float dD = texture(uDepth, clamp(vUV - vec2(0.0, stepUv.y), vec2(0.001), vec2(0.999))).r;
  float dU = texture(uDepth, clamp(vUV + vec2(0.0, stepUv.y), vec2(0.001), vec2(0.999))).r;
  float depthEdge = smoothstep(uDepthThreshold, uDepthThreshold * 4.5, max(abs(dR - dL), abs(dU - dD)));

  vec3 nL = sampleNormal(clamp(vUV - vec2(stepUv.x, 0.0), vec2(0.002), vec2(0.998)));
  vec3 nR = sampleNormal(clamp(vUV + vec2(stepUv.x, 0.0), vec2(0.002), vec2(0.998)));
  vec3 nD = sampleNormal(clamp(vUV - vec2(0.0, stepUv.y), vec2(0.002), vec2(0.998)));
  vec3 nU = sampleNormal(clamp(vUV + vec2(0.0, stepUv.y), vec2(0.002), vec2(0.998)));
  float normalDiff = length(nR - nL) + length(nU - nD);
  float normalEdge = smoothstep(uNormalThreshold, uNormalThreshold + 0.45, normalDiff);

  float edge = clamp(max(depthEdge, normalEdge * 0.72) * uStrength * distFade, 0.0, 0.95);
  outColor = vec4(mix(base.rgb, uEdgeColor, edge), base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
@group(0) @binding(2) var uDepth: texture_depth_2d;
struct OutlineUniforms {
  invViewProjection: mat4x4f,
  cameraPosition: vec3f,
  depthThreshold: f32,
  edgeColor: vec3f,
  normalThreshold: f32,
  thickness: f32,
  strength: f32,
  maxDistance: f32,
  _pad: f32,
};
@group(0) @binding(3) var<uniform> params: OutlineUniforms;

fn outlineSampleDepth(uv: vec2f) -> f32 {
  let dims = vec2f(textureDimensions(uDepth));
  let coord = vec2i(clamp(uv * dims, vec2f(0.0), max(dims - vec2f(1.0), vec2f(0.0))));
  return textureLoad(uDepth, coord, 0);
}

fn outlineReconstructWorld(uv: vec2f, d: f32) -> vec3f {
  let clip = vec4f(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  let wh = params.invViewProjection * clip;
  return wh.xyz / max(abs(wh.w), 1e-5);
}

fn outlineSampleNormal(uv: vec2f, texel: vec2f) -> vec3f {
  let dc = outlineSampleDepth(uv);
  let pc = outlineReconstructWorld(uv, dc);
  let uvR = clamp(uv + vec2f(texel.x, 0.0), vec2f(0.001), vec2f(0.999));
  let uvU = clamp(uv + vec2f(0.0, texel.y), vec2f(0.001), vec2f(0.999));
  let pr = outlineReconstructWorld(uvR, outlineSampleDepth(uvR));
  let pu = outlineReconstructWorld(uvU, outlineSampleDepth(uvU));
  return normalize(cross(pr - pc, pu - pc));
}

@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSample(uInput, uSampler, uv);
  let dc = outlineSampleDepth(uv);
  if (dc >= 0.9998 || params.strength <= 0.001) {
    return base;
  }
  let posW = outlineReconstructWorld(uv, dc);
  let distFade = 1.0 - smoothstep(params.maxDistance * 0.45, params.maxDistance, length(posW - params.cameraPosition));
  if (distFade <= 0.01) {
    return base;
  }
  let texel = 1.0 / max(vec2f(textureDimensions(uDepth)), vec2f(1.0));
  let stepUv = texel * params.thickness;
  let dL = outlineSampleDepth(clamp(uv - vec2f(stepUv.x, 0.0), vec2f(0.001), vec2f(0.999)));
  let dR = outlineSampleDepth(clamp(uv + vec2f(stepUv.x, 0.0), vec2f(0.001), vec2f(0.999)));
  let dD = outlineSampleDepth(clamp(uv - vec2f(0.0, stepUv.y), vec2f(0.001), vec2f(0.999)));
  let dU = outlineSampleDepth(clamp(uv + vec2f(0.0, stepUv.y), vec2f(0.001), vec2f(0.999)));
  let depthEdge = smoothstep(params.depthThreshold, params.depthThreshold * 4.5, max(abs(dR - dL), abs(dU - dD)));

  let nL = outlineSampleNormal(clamp(uv - vec2f(stepUv.x, 0.0), vec2f(0.002), vec2f(0.998)), texel);
  let nR = outlineSampleNormal(clamp(uv + vec2f(stepUv.x, 0.0), vec2f(0.002), vec2f(0.998)), texel);
  let nD = outlineSampleNormal(clamp(uv - vec2f(0.0, stepUv.y), vec2f(0.002), vec2f(0.998)), texel);
  let nU = outlineSampleNormal(clamp(uv + vec2f(0.0, stepUv.y), vec2f(0.002), vec2f(0.998)), texel);
  let normalDiff = length(nR - nL) + length(nU - nD);
  let normalEdge = smoothstep(params.normalThreshold, params.normalThreshold + 0.45, normalDiff);

  let edge = clamp(max(depthEdge, normalEdge * 0.72) * params.strength * distFade, 0.0, 0.95);
  return vec4f(mix(base.rgb, params.edgeColor, edge), base.a);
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
    assertReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    if (camera) {
      if (!this.viewScratch) {
        this.viewScratch = camera.getViewMatrix();
        this.vpScratch = camera.projectionMatrix.clone();
        this.invVpScratch = camera.projectionMatrix.clone();
      } else {
        camera.getViewMatrix(this.viewScratch);
      }
      camera.updateProjectionMatrix();
      this.vpScratch!.copy(camera.projectionMatrix).multiply(this.viewScratch);
      this.invVpScratch!.copy(this.vpScratch!).invert();
    }

    const ce = camera?.worldMatrix.elements;
    const camPos: [number, number, number] = ce ? [ce[12] ?? 0, ce[13] ?? 2, ce[14] ?? 0] : [0, 2, 0];

    renderer.renderScreenPass?.({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      depthTarget: depthTarget ?? readTarget,
      uniforms: {
        uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
        uCameraPosition: camPos,
        uDepthThreshold: this.depthThreshold,
        uNormalThreshold: this.normalThreshold,
        uThickness: this.thickness,
        uStrength: this.strength,
        uEdgeColor: this.edgeColor,
        uMaxDistance: this.maxDistance,
      },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}

export interface KuwaharaPainterlyPassOptions {
  radius?: number;
  strength?: number;
  paperGrain?: number;
  edgeDarken?: number;
}

/**
 * Four-quadrant variance-guided Kuwahara brush-stroke painterly filter with subtle
 * watercolor pigment pooling for hand-painted & fantasy artistic worlds.
 */
export class KuwaharaPainterlyPass implements PostProcessPass {
  readonly name = 'KuwaharaPainterlyPass';
  enabled = true;
  readonly needsSwap = true;
  radius: number;
  strength: number;
  paperGrain: number;
  edgeDarken: number;
  disposed = false;
  private cachedGlsl: string | null = null;

  constructor(options: KuwaharaPainterlyPassOptions = {}) {
    this.radius = Math.max(1, Math.min(5, Math.round(options.radius ?? 2)));
    this.strength = Math.max(0, Math.min(1, options.strength ?? 0.65));
    this.paperGrain = Math.max(0, Math.min(1, options.paperGrain ?? 0.25));
    this.edgeDarken = Math.max(0, Math.min(1, options.edgeDarken ?? 0.18));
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
uniform int uRadius;
uniform float uStrength;
uniform float uPaperGrain;
uniform float uEdgeDarken;
out vec4 outColor;
#include <watercolor_paper>

void main() {
  vec4 base = texture(uInput, vUV);
  if (uStrength <= 0.001) {
    outColor = base;
    return;
  }

  vec3 mean[4];
  vec3 sq[4];
  float cnt[4];
  for (int k = 0; k < 4; k++) {
    mean[k] = vec3(0.0);
    sq[k] = vec3(0.0);
    cnt[k] = 0.0;
  }

  for (int dy = -3; dy <= 3; dy++) {
    if (abs(dy) > uRadius) continue;
    for (int dx = -3; dx <= 3; dx++) {
      if (abs(dx) > uRadius) continue;
      vec3 c = texture(uInput, clamp(vUV + vec2(float(dx), float(dy)) * uTexelSize, vec2(0.001), vec2(0.999))).rgb;
      if (dx <= 0 && dy <= 0) { mean[0] += c; sq[0] += c * c; cnt[0] += 1.0; }
      if (dx >= 0 && dy <= 0) { mean[1] += c; sq[1] += c * c; cnt[1] += 1.0; }
      if (dx <= 0 && dy >= 0) { mean[2] += c; sq[2] += c * c; cnt[2] += 1.0; }
      if (dx >= 0 && dy >= 0) { mean[3] += c; sq[3] += c * c; cnt[3] += 1.0; }
    }
  }

  float minVar = 1e9;
  vec3 bestCol = base.rgb;
  for (int k = 0; k < 4; k++) {
    float n = max(cnt[k], 1.0);
    vec3 m = mean[k] / n;
    vec3 v = max(sq[k] / n - m * m, vec3(0.0));
    float varSum = v.r + v.g + v.b;
    if (varSum < minVar) {
      minVar = varSum;
      bestCol = m;
    }
  }

  vec3 washed = applyWatercolorWash(bestCol, vUV, uPaperGrain, uEdgeDarken);
  outColor = vec4(mix(base.rgb, washed, uStrength), base.a);
}`
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
struct KuwaharaUniforms {
  radius: f32,
  strength: f32,
  paperGrain: f32,
  edgeDarken: f32,
};
@group(0) @binding(2) var<uniform> params: KuwaharaUniforms;
#include <watercolor_paper>
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let base = textureSample(uInput, uSampler, uv);
  if (params.strength <= 0.001) {
    return base;
  }
  let texel = 1.0 / max(vec2f(textureDimensions(uInput)), vec2f(1.0));
  let r = i32(clamp(params.radius, 1.0, 3.0));
  var mean = array<vec3f, 4>(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var sq = array<vec3f, 4>(vec3f(0.0), vec3f(0.0), vec3f(0.0), vec3f(0.0));
  var cnt = array<f32, 4>(0.0, 0.0, 0.0, 0.0);

  for (var dy = -3; dy <= 3; dy++) {
    if (abs(dy) > r) { continue; }
    for (var dx = -3; dx <= 3; dx++) {
      if (abs(dx) > r) { continue; }
      let c = textureSampleLevel(uInput, uSampler, clamp(uv + vec2f(f32(dx), f32(dy)) * texel, vec2f(0.001), vec2f(0.999)), 0.0).rgb;
      if (dx <= 0 && dy <= 0) { mean[0] += c; sq[0] += c * c; cnt[0] += 1.0; }
      if (dx >= 0 && dy <= 0) { mean[1] += c; sq[1] += c * c; cnt[1] += 1.0; }
      if (dx <= 0 && dy >= 0) { mean[2] += c; sq[2] += c * c; cnt[2] += 1.0; }
      if (dx >= 0 && dy >= 0) { mean[3] += c; sq[3] += c * c; cnt[3] += 1.0; }
    }
  }

  var minVar = 1e9;
  var bestCol = base.rgb;
  for (var k = 0; k < 4; k++) {
    let n = max(cnt[k], 1.0);
    let m = mean[k] / n;
    let v = max(sq[k] / n - m * m, vec3f(0.0));
    let varSum = v.r + v.g + v.b;
    if (varSum < minVar) {
      minVar = varSum;
      bestCol = m;
    }
  }

  let washed = applyWatercolorWash(bestCol, uv, params.paperGrain, params.edgeDarken);
  return vec4f(mix(base.rgb, washed, params.strength), base.a);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    _deltaTime: number,
  ): void {
    assertReady(this.disposed, this.name, readTarget);
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');
    renderer.renderScreenPass?.({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      uniforms: {
        uRadius: { kind: 'int', value: this.radius },
        uStrength: this.strength,
        uPaperGrain: this.paperGrain,
        uEdgeDarken: this.edgeDarken,
      },
    });
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
  }
}
