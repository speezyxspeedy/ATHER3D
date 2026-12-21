import { preprocessShader, type ShaderLanguage } from '@aether3d/shaders';
import type {
  RenderTarget2D,
  Renderer,
  RendererShadowState,
  ScreenPassUniformValue,
} from '@aether3d/rendering';
import type { Camera, FogVolume, Scene } from '@aether3d/scene';
import type { PostProcessPass } from './PostProcessPass.js';

export type VolumetricQualityPreset = 'low' | 'medium' | 'high' | 'ultra' | 'cinematic';

export interface VolumetricQualityConfig {
  readonly steps: number;
  readonly resolutionScale: number;
  readonly noiseOctaves: number;
  readonly shadowSampling: 'none' | 'coarse' | 'full';
  readonly maxPointLights: number;
  readonly maxSpotLights: number;
  readonly maxVolumes: number;
  readonly temporalBlend: number;
  readonly bilateralFilter: boolean;
  readonly maxRayDistance: number;
}

export const VOLUMETRIC_QUALITY_PRESETS: Record<VolumetricQualityPreset, VolumetricQualityConfig> = {
  low: {
    steps: 10,
    resolutionScale: 0.4,
    noiseOctaves: 1,
    shadowSampling: 'none',
    maxPointLights: 2,
    maxSpotLights: 2,
    maxVolumes: 4,
    temporalBlend: 0,
    bilateralFilter: false,
    maxRayDistance: 95,
  },
  medium: {
    steps: 18,
    resolutionScale: 0.5,
    noiseOctaves: 2,
    shadowSampling: 'coarse',
    maxPointLights: 4,
    maxSpotLights: 4,
    maxVolumes: 6,
    temporalBlend: 0.78,
    bilateralFilter: true,
    maxRayDistance: 135,
  },
  high: {
    steps: 24,
    resolutionScale: 0.55,
    noiseOctaves: 2,
    shadowSampling: 'full',
    maxPointLights: 6,
    maxSpotLights: 6,
    maxVolumes: 8,
    temporalBlend: 0.84,
    bilateralFilter: true,
    maxRayDistance: 175,
  },
  ultra: {
    steps: 36,
    resolutionScale: 0.75,
    noiseOctaves: 3,
    shadowSampling: 'full',
    maxPointLights: 8,
    maxSpotLights: 6,
    maxVolumes: 8,
    temporalBlend: 0.86,
    bilateralFilter: true,
    maxRayDistance: 215,
  },
  cinematic: {
    steps: 52,
    resolutionScale: 1.0,
    noiseOctaves: 3,
    shadowSampling: 'full',
    maxPointLights: 8,
    maxSpotLights: 6,
    maxVolumes: 8,
    temporalBlend: 0.9,
    bilateralFilter: true,
    maxRayDistance: 260,
  },
};

export interface VolumetricPassTelemetry {
  readonly quality: VolumetricQualityPreset;
  readonly raymarchWidth: number;
  readonly raymarchHeight: number;
  readonly steps: number;
  readonly activeVolumes: number;
  readonly activePointLights: number;
  readonly activeSpotLights: number;
  readonly temporalEnabled: boolean;
  readonly shadowsEnabled: boolean;
  readonly lastCpuMs: number;
  readonly estimatedTargetBytes: number;
}

export interface VolumetricFogPassOptions {
  fogColor?: readonly [number, number, number];
  density?: number;
  baseHeight?: number;
  heightFalloff?: number;
  layerDensity?: number;
  layerHeight?: number;
  sunScatterStrength?: number;
  pointLightScatterStrength?: number;
  spotLightScatterStrength?: number;
  anisotropy?: number;
  noiseScale?: number;
  noiseIntensity?: number;
  windVelocity?: readonly [number, number, number];
  absorptionCoefficient?: number;
  nearClearDistance?: number;
  maxDistance?: number;
  volumetricShadows?: boolean;
  cloudShadows?: boolean;
  temporalReprojection?: boolean;
  bilateralFilter?: boolean;
  dynamicResolution?: boolean;
  quality?: VolumetricQualityPreset;
  steps?: number;
  resolutionScale?: number;
}

const MAX_VOLUMES = 8;
const MAX_POINTS = 8;
const MAX_SPOTS = 6;

const VOLUMETRIC_RAYMARCH_TEMPLATE = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uDepth;
uniform sampler2D uShadowMap;
uniform mat4 uInvViewProjection;
uniform mat4 uViewMatrix;
uniform vec3 uCameraPosition;
uniform vec3 uFogColor;
uniform vec3 uSunWorldDir;
uniform vec3 uSunColor;
uniform vec3 uSkyAmbient;
uniform vec3 uCoolShadowTint;
uniform float uMultiScatter;
uniform float uGlobalDensity;
uniform float uBaseHeight;
uniform float uHeightFalloff;
uniform float uLayerDensity;
uniform float uLayerHeight;
uniform float uSunScatter;
uniform float uPointScatter;
uniform float uSpotScatter;
uniform float uAnisotropy;
uniform float uNoiseScale;
uniform float uNoiseIntensity;
uniform vec3 uWindOffset;
uniform float uTime;
uniform float uFrameIndex;
uniform float uMaxDistance;
uniform float uNearClear;
uniform int uSteps;
uniform int uNoiseOctaves;
uniform int uShadowMode;
uniform int uHasShadows;
uniform int uCascadeCount;
uniform mat4 uShadowMat0;
uniform mat4 uShadowMat1;
uniform mat4 uShadowMat2;
uniform mat4 uShadowMat3;
uniform vec4 uCascadeRect0;
uniform vec4 uCascadeRect1;
uniform vec4 uCascadeRect2;
uniform vec4 uCascadeRect3;
uniform vec4 uCascadeSplits;
uniform float uShadowBias;
uniform float uCloudShadowStrength;
uniform float uCloudCoverage;
uniform vec2 uCloudWind;
uniform float uRayleighStrength;
uniform float uAbsorption;
uniform float uLinearHdr;

uniform int uVolumeCount;
uniform vec4 uVolOriginShape[${MAX_VOLUMES}];
uniform vec4 uVolExtentsFalloff[${MAX_VOLUMES}];
uniform vec4 uVolColorDensity[${MAX_VOLUMES}];
uniform vec4 uVolNoiseParams[${MAX_VOLUMES}];
uniform vec4 uVolWindHeight[${MAX_VOLUMES}];
uniform vec4 uVolEmissiveFade[${MAX_VOLUMES}];

uniform int uPointCount;
uniform vec4 uPointPosRange[${MAX_POINTS}];
uniform vec4 uPointColor[${MAX_POINTS}];

uniform int uSpotCount;
uniform vec4 uSpotPosRange[${MAX_SPOTS}];
uniform vec4 uSpotDirInner[${MAX_SPOTS}];
uniform vec4 uSpotColorOuter[${MAX_SPOTS}];

out vec4 outColor;
#include <volumetric_phase>
#include <volumetric_noise>
#include <volumetric_atmosphere>

float sampleCascadeShadow(vec3 worldPos, float viewDepth) {
  int cascadeIndex = 0;
  for (int c = 0; c < 4; c++) {
    if (c >= uCascadeCount) break;
    cascadeIndex = c;
    float split = (c == 0) ? uCascadeSplits.x : (c == 1) ? uCascadeSplits.y : (c == 2) ? uCascadeSplits.z : uCascadeSplits.w;
    if (viewDepth <= split) break;
  }
  mat4 sm = uShadowMat0;
  vec4 rect = uCascadeRect0;
  if (cascadeIndex == 1) { sm = uShadowMat1; rect = uCascadeRect1; }
  else if (cascadeIndex == 2) { sm = uShadowMat2; rect = uCascadeRect2; }
  else if (cascadeIndex == 3) { sm = uShadowMat3; rect = uCascadeRect3; }

  vec4 clip = sm * vec4(worldPos, 1.0);
  vec3 ndc = clip.xyz / max(abs(clip.w), 1e-5);
  vec3 proj = ndc * 0.5 + 0.5;
  if (proj.x < 0.01 || proj.x > 0.99 || proj.y < 0.01 || proj.y > 0.99 || proj.z < 0.0 || proj.z > 1.0) {
    return 1.0;
  }
  vec2 atlasUv = proj.xy * rect.xy + rect.zw;
  float stored = texture(uShadowMap, atlasUv).r;
  float bias = max(uShadowBias * (1.2 + float(cascadeIndex) * 0.4), 0.0022);
  return (proj.z - bias) <= stored ? 1.0 : 0.05;
}

float evalVolumeWeight(int idx, vec3 P) {
  vec4 orig = uVolOriginShape[idx];
  vec4 ext = uVolExtentsFalloff[idx];
  float shapeCode = floor(orig.w + 0.5);
  vec3 d = P - orig.xyz;
  float edge = clamp(ext.w, 0.04, 1.0);
  if (shapeCode < 0.5) {
    return 1.0;
  } else if (shapeCode < 1.5) {
    vec3 q = abs(d) / max(ext.xyz, vec3(0.05));
    float m = max(q.x, max(q.y, q.z));
    return 1.0 - smoothstep(1.0 - edge, 1.0, m);
  } else if (shapeCode < 2.5) {
    float r = length(d / max(ext.xyz, vec3(0.05)));
    return 1.0 - smoothstep(1.0 - edge, 1.0, r);
  } else {
    float r2 = length(d.xz / max(ext.xz, vec2(0.05)));
    float hy = abs(d.y) / max(ext.y, 0.05);
    float m = max(r2, hy);
    return 1.0 - smoothstep(1.0 - edge, 1.0, m);
  }
}

void main() {
  float d = texture(uDepth, vUV).r;
  bool isSky = d >= 0.99985;
  vec4 clip = vec4(vUV * 2.0 - 1.0, isSky ? 1.0 : d * 2.0 - 1.0, 1.0);
  vec4 worldH = uInvViewProjection * clip;
  vec3 worldPos = worldH.xyz / max(abs(worldH.w), 1e-5);
  vec3 ray = worldPos - uCameraPosition;
  float surfaceDist = length(ray);
  vec3 rayDir = ray / max(surfaceDist, 1e-4);
  float maxDist = isSky ? uMaxDistance : min(surfaceDist, uMaxDistance);

  if (maxDist <= uNearClear + 0.01) {
    outColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 fogLinColor = pow(max(uFogColor, vec3(0.0)), vec3(2.2));
  vec3 sunDir = normalize(uSunWorldDir);
  float jitter = vInterleavedGradientNoise(gl_FragCoord.xy, uFrameIndex);

  vec3 accumScatter = vec3(0.0);
  float transmittance = 1.0;
  float cachedShadow = 1.0;
  float prevT = uNearClear;
  float span = maxDist - uNearClear;
  float sunCosGlobal = dot(rayDir, sunDir);

  for (int i = 0; i < 64; i++) {
    if (i >= uSteps) break;
    float fracNext = float(i + 1) / float(uSteps);
    float tNext = uNearClear + span * pow(fracNext, 1.32);
    float dt = max(tNext - prevT, 0.001);
    float tSample = mix(prevT, tNext, jitter);
    prevT = tNext;

    vec3 P = uCameraPosition + rayDir * tSample;

    float hGlobal = exp(-max(0.0, P.y - uBaseHeight) * uHeightFalloff);
    float hLayer = uLayerDensity * exp(-max(0.0, P.y - uLayerHeight) * 1.35);
    float skyFade = isSky ? (1.0 - smoothstep(0.06, 0.42, max(rayDir.y, 0.0)) * 0.65) : 1.0;
    float gExtinction = (uGlobalDensity * hGlobal + hLayer) * skyFade;
    if (tSample < 72.0 && gExtinction > 0.0001 && uNoiseIntensity > 0.005) {
      float n = vFbm3D(P * uNoiseScale + uWindOffset, uNoiseOctaves);
      gExtinction *= mix(1.0, clamp(n * 1.48, 0.14, 1.9), uNoiseIntensity);
    }

    vec3 heightFogCol = mix(fogLinColor, max(uCoolShadowTint * 1.35, fogLinColor * 0.72), smoothstep(4.0, 28.0, P.y) * 0.36);
    float localExt = max(0.0, gExtinction);
    vec3 albedoSum = heightFogCol * localExt;
    vec3 emissionSum = vec3(0.0);
    float anisoWeightSum = uAnisotropy * localExt;

    for (int v = 0; v < ${MAX_VOLUMES}; v++) {
      if (v >= uVolumeCount) break;
      float w = evalVolumeWeight(v, P);
      if (w <= 0.002) continue;
      vec4 colDen = uVolColorDensity[v];
      vec4 nParam = uVolNoiseParams[v];
      vec4 wHeight = uVolWindHeight[v];
      vec4 emFade = uVolEmissiveFade[v];
      if (emFade.w > 0.5 && tSample > emFade.w) {
        w *= clamp(1.0 - (tSample - emFade.w) / max(emFade.w * 0.35, 1.0), 0.0, 1.0);
      }
      if (w <= 0.002) continue;
      float vh = exp(-max(0.0, P.y - nParam.w) * wHeight.w);
      w *= vh;
      if (tSample < 75.0 && nParam.y > 0.005) {
        float seedVal = fract(uVolOriginShape[v].w) * 19.3;
        float vn = vFbm3D(P * nParam.x + wHeight.xyz * uTime + vec3(seedVal), uNoiseOctaves);
        w *= mix(1.0, clamp(vn * 1.65, 0.05, 2.0), nParam.y);
      }
      float vDen = colDen.a * w;
      localExt += vDen;
      albedoSum += colDen.rgb * vDen;
      emissionSum += emFade.rgb * w;
      anisoWeightSum += nParam.z * vDen;
    }

    if (localExt < 0.00012 && dot(emissionSum, emissionSum) < 1e-6) {
      continue;
    }

    float localAniso = localExt > 1e-5 ? clamp(anisoWeightSum / localExt, -0.88, 0.92) : uAnisotropy;
    float sunVis = 1.0;
    if (uHasShadows == 1 && uShadowMode > 0) {
      if (uShadowMode == 2 || (i & 1) == 0) {
        float viewDepth = max(-(uViewMatrix * vec4(P, 1.0)).z, 0.0);
        cachedShadow = sampleCascadeShadow(P, viewDepth);
      }
      sunVis = cachedShadow;
    }
    if (uCloudShadowStrength > 0.01) {
      vec2 cProj = P.xz + sunDir.xz * ((120.0 - P.y) / max(sunDir.y, 0.16));
      float cMask = evalSkyCloudDensity(cProj, uCloudWind, uCloudCoverage);
      sunVis *= mix(1.0, 1.0 - cMask * 0.78, uCloudShadowStrength);
    }

    float phasePrimary = dualLobeHG(sunCosGlobal, localAniso, -0.25, 0.84);
    float phaseMulti = dualLobeHG(sunCosGlobal, localAniso * 0.36, -0.08, 0.9);
    float phaseSun = mix(phasePrimary, phaseMulti, clamp(uMultiScatter * 0.45, 0.0, 0.6));
    float shadowLit = mix(mix(0.05, 0.22, clamp(uMultiScatter, 0.0, 1.0)), 1.0, sunVis);
    float rPhase = phaseRayleigh(sunCosGlobal);
    vec3 rayleighFill = heightFogCol * (0.20 + 0.42 * rPhase * 3.6) * uRayleighStrength;
    vec3 coolAmbient = mix(uSkyAmbient * 0.42, uCoolShadowTint * 0.56, 1.0 - sunVis);
    vec3 lightIn = uSunColor * (uSunScatter * shadowLit * phaseSun * 2.45) + (coolAmbient + rayleighFill);

    for (int p = 0; p < ${MAX_POINTS}; p++) {
      if (p >= uPointCount) break;
      vec4 pPosR = uPointPosRange[p];
      vec3 toL = pPosR.xyz - P;
      float d2 = dot(toL, toL);
      float range = pPosR.w;
      float distL = sqrt(d2);
      if (range <= 0.0 || distL < range) {
        float rangeFade = range > 0.0 ? pow(clamp(1.0 - distL / range, 0.0, 1.0), 1.55) : 1.0;
        float atten = rangeFade / (1.0 + d2 * 0.18);
        float pCos = dot(rayDir, toL / max(distL, 1e-4));
        float pPhase = phaseHG(pCos, localAniso * 0.52);
        lightIn += uPointColor[p].rgb * (atten * pPhase * uPointScatter * 2.8);
      }
    }

    for (int s = 0; s < ${MAX_SPOTS}; s++) {
      if (s >= uSpotCount) break;
      vec4 sPosR = uSpotPosRange[s];
      vec3 toL = sPosR.xyz - P;
      float d2 = dot(toL, toL);
      float sRange = sPosR.w;
      float distS = sqrt(d2);
      if (sRange <= 0.0 || distS < sRange) {
        vec4 dirIn = uSpotDirInner[s];
        vec4 colOut = uSpotColorOuter[s];
        vec3 lDir = toL / max(distS, 1e-4);
        float coneCos = dot(-lDir, normalize(dirIn.xyz));
        float cone = smoothstep(colOut.w, max(dirIn.w, colOut.w + 0.01), coneCos);
        if (cone > 0.001) {
          float rangeFade = sRange > 0.0 ? pow(clamp(1.0 - distS / sRange, 0.0, 1.0), 1.45) : 1.0;
          float atten = (cone * rangeFade) / (1.0 + d2 * 0.13);
          float sPhase = phaseHG(dot(rayDir, lDir), clamp(localAniso + 0.12, -0.82, 0.9));
          lightIn += colOut.rgb * (atten * sPhase * uSpotScatter * 3.8);
        }
      }
    }

    vec3 avgAlbedo = localExt > 1e-5 ? (albedoSum / localExt) : fogLinColor;
    float scatterEfficiency = clamp(1.0 - uAbsorption * 0.55, 0.25, 1.0);
    vec3 stepSource = lightIn * (avgAlbedo * localExt * scatterEfficiency) + emissionSum;
    float stepT = exp(-localExt * dt);
    vec3 stepIntegral = (stepSource - stepSource * stepT) / max(localExt, 1e-5);
    accumScatter += transmittance * stepIntegral;
    transmittance *= stepT;
    if (transmittance < 0.015) {
      transmittance = 0.015;
      break;
    }
  }

  outColor = vec4(max(accumScatter, vec3(0.0)), clamp(transmittance, 0.0, 1.0));
}`;

const VOLUMETRIC_TEMPORAL_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform sampler2D uSecondary;
uniform mat4 uInvViewProjection;
uniform mat4 uPrevViewProjection;
uniform vec2 uTexelSize;
uniform float uTemporalWeight;
out vec4 outColor;
void main() {
  vec4 cur = texture(uInput, vUV);
  if (uTemporalWeight <= 0.001) {
    outColor = cur;
    return;
  }
  float d = texture(uDepth, vUV).r;
  vec4 clip = vec4(vUV * 2.0 - 1.0, d >= 0.9999 ? 0.995 : d * 2.0 - 1.0, 1.0);
  vec4 worldH = uInvViewProjection * clip;
  vec3 worldPos = worldH.xyz / max(abs(worldH.w), 1e-5);
  vec4 prevClip = uPrevViewProjection * vec4(worldPos, 1.0);
  if (prevClip.w <= 0.001) {
    outColor = cur;
    return;
  }
  vec2 prevUv = (prevClip.xy / prevClip.w) * 0.5 + 0.5;
  if (prevUv.x < 0.002 || prevUv.x > 0.998 || prevUv.y < 0.002 || prevUv.y > 0.998) {
    outColor = cur;
    return;
  }
  vec4 nMin = cur;
  vec4 nMax = cur;
  vec2 offsets[4] = vec2[4](
    vec2(uTexelSize.x, 0.0), vec2(-uTexelSize.x, 0.0),
    vec2(0.0, uTexelSize.y), vec2(0.0, -uTexelSize.y)
  );
  for (int i = 0; i < 4; i++) {
    vec4 s = texture(uInput, clamp(vUV + offsets[i], vec2(0.001), vec2(0.999)));
    nMin = min(nMin, s);
    nMax = max(nMax, s);
  }
  vec4 hist = clamp(texture(uSecondary, prevUv), nMin, nMax);
  vec2 vel = abs(prevUv - vUV);
  float motionReject = clamp(1.0 - length(vel) * 14.0, 0.25, 1.0);
  outColor = mix(cur, hist, clamp(uTemporalWeight * motionReject, 0.0, 0.92));
}`;

const VOLUMETRIC_COMPOSITE_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform sampler2D uSecondary;
uniform mat4 uInvViewProjection;
uniform vec3 uCameraPosition;
uniform vec2 uVolTexelSize;
uniform float uMaxDistance;
uniform float uAerialDesaturation;
uniform float uBilateral;
uniform float uLinearHdr;
out vec4 outColor;
void main() {
  vec4 base = texture(uInput, vUV);
  float centerD = texture(uDepth, vUV).r;
  vec4 vol;
  if (uBilateral > 0.5) {
    vec2 offs[5] = vec2[5](
      vec2(0.0, 0.0),
      vec2(uVolTexelSize.x, 0.0), vec2(-uVolTexelSize.x, 0.0),
      vec2(0.0, uVolTexelSize.y), vec2(0.0, -uVolTexelSize.y)
    );
    vec4 sum = vec4(0.0);
    float wSum = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 suv = clamp(vUV + offs[i], vec2(0.001), vec2(0.999));
      float sd = texture(uDepth, suv).r;
      float depthW = exp(-abs(sd - centerD) * 160.0);
      float kernelW = i == 0 ? 1.5 : 0.75;
      float w = kernelW * depthW;
      sum += texture(uSecondary, suv) * w;
      wSum += w;
    }
    vol = sum / max(wSum, 1e-4);
  } else {
    vol = texture(uSecondary, vUV);
  }
  vec3 gradedBase = base.rgb;
  if (centerD < 0.99985 && uAerialDesaturation > 0.005) {
    vec4 clip = vec4(vUV * 2.0 - 1.0, centerD * 2.0 - 1.0, 1.0);
    vec4 worldH = uInvViewProjection * clip;
    vec3 wPos = worldH.xyz / max(abs(worldH.w), 1e-5);
    float surfDist = length(wPos - uCameraPosition);
    float distFactor = smoothstep(18.0, max(uMaxDistance, 45.0), surfDist);
    float luma = dot(gradedBase, vec3(0.2126, 0.7152, 0.0722));
    gradedBase = mix(gradedBase, vec3(luma), distFactor * clamp(uAerialDesaturation, 0.0, 0.75));
  }
  vec3 scatter = uLinearHdr > 0.5 ? vol.rgb : pow(max(vol.rgb, vec3(0.0)), vec3(1.0 / 2.2));
  vec3 outRgb = gradedBase * vol.a + scatter;
  outColor = vec4(max(outRgb, vec3(0.0)), base.a);
}`;

function assertVolumetricReady(disposed: boolean, name: string, readTarget: RenderTarget2D): void {
  if (disposed) throw new Error(`Cannot render a disposed ${name}.`);
  if (readTarget.disposed) throw new Error(`${name} input target is disposed.`);
}

export class VolumetricFogPass implements PostProcessPass {
  readonly name = 'VolumetricFogPass';
  enabled = true;
  readonly needsSwap = true;
  readonly readsDepth = true;
  fogColor: [number, number, number];
  density: number;
  baseHeight: number;
  heightFalloff: number;
  layerDensity: number;
  layerHeight: number;
  sunScatterStrength: number;
  pointLightScatterStrength: number;
  spotLightScatterStrength: number;
  anisotropy: number;
  noiseScale: number;
  noiseIntensity: number;
  windVelocity: [number, number, number];
  absorptionCoefficient: number;
  nearClearDistance: number;
  maxDistance: number;
  volumetricShadows: boolean;
  cloudShadows: boolean;
  temporalReprojection: boolean;
  bilateralFilter: boolean;
  dynamicResolution: boolean;
  quality: VolumetricQualityPreset;
  steps: number;
  resolutionScale: number;
  noiseOctaves: number;
  shadowSampling: 'none' | 'coarse' | 'full';
  maxPointLights: number;
  maxSpotLights: number;
  maxVolumes: number;
  temporalBlend: number;
  disposed = false;

  private cachedGlsl: string | null = null;
  private raymarchTarget: RenderTarget2D | null = null;
  private historyTargets: [RenderTarget2D | null, RenderTarget2D | null] = [null, null];
  private historyIdx = 0;
  private historyValid = false;
  private volWidth = 0;
  private volHeight = 0;
  private elapsedSeconds = 0;
  private frameCounter = 0;
  private viewScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private vpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private prevVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private invVpScratch: ReturnType<Camera['getViewMatrix']> | null = null;
  private hasPrevVp = false;
  private adaptiveScale = 1.0;
  private lastTelemetry: VolumetricPassTelemetry = {
    quality: 'high',
    raymarchWidth: 0,
    raymarchHeight: 0,
    steps: 36,
    activeVolumes: 0,
    activePointLights: 0,
    activeSpotLights: 0,
    temporalEnabled: true,
    shadowsEnabled: true,
    lastCpuMs: 0,
    estimatedTargetBytes: 0,
  };

  // Pre-allocated uniform upload buffers (zero GC churn per frame)
  private readonly volOriginShape = new Float32Array(MAX_VOLUMES * 4);
  private readonly volExtentsFalloff = new Float32Array(MAX_VOLUMES * 4);
  private readonly volColorDensity = new Float32Array(MAX_VOLUMES * 4);
  private readonly volNoiseParams = new Float32Array(MAX_VOLUMES * 4);
  private readonly volWindHeight = new Float32Array(MAX_VOLUMES * 4);
  private readonly volEmissiveFade = new Float32Array(MAX_VOLUMES * 4);

  private readonly pointPosRange = new Float32Array(MAX_POINTS * 4);
  private readonly pointColors = new Float32Array(MAX_POINTS * 4);
  private readonly spotPosRange = new Float32Array(MAX_SPOTS * 4);
  private readonly spotDirInner = new Float32Array(MAX_SPOTS * 4);
  private readonly spotColorOuter = new Float32Array(MAX_SPOTS * 4);

  constructor(options: VolumetricFogPassOptions = {}) {
    const c = options.fogColor ?? [0.64, 0.74, 0.85];
    this.fogColor = [c[0], c[1], c[2]];
    this.density = options.density ?? 0.008;
    this.baseHeight = options.baseHeight ?? 2.5;
    this.heightFalloff = options.heightFalloff ?? 0.18;
    this.layerDensity = options.layerDensity ?? 0;
    this.layerHeight = options.layerHeight ?? 1.4;
    this.sunScatterStrength = options.sunScatterStrength ?? 0.95;
    this.pointLightScatterStrength = options.pointLightScatterStrength ?? 1.0;
    this.spotLightScatterStrength = options.spotLightScatterStrength ?? 1.25;
    this.anisotropy = Math.max(-0.88, Math.min(0.92, options.anisotropy ?? 0.64));
    this.noiseScale = Math.max(0.005, options.noiseScale ?? 0.08);
    this.noiseIntensity = Math.max(0, Math.min(1, options.noiseIntensity ?? 0.36));
    const w = options.windVelocity ?? [0.85, 0.12, 0.35];
    this.windVelocity = [w[0], w[1], w[2]];
    this.absorptionCoefficient = Math.max(0, Math.min(1, options.absorptionCoefficient ?? 0.14));
    this.nearClearDistance = Math.max(0, options.nearClearDistance ?? 0.45);
    this.volumetricShadows = options.volumetricShadows ?? true;
    this.cloudShadows = options.cloudShadows ?? true;
    this.temporalReprojection = options.temporalReprojection ?? true;
    this.dynamicResolution = options.dynamicResolution ?? false;

    this.quality = options.quality ?? 'high';
    const profile = VOLUMETRIC_QUALITY_PRESETS[this.quality];
    this.steps = options.steps ?? profile.steps;
    this.resolutionScale = options.resolutionScale ?? profile.resolutionScale;
    this.noiseOctaves = profile.noiseOctaves;
    this.shadowSampling = profile.shadowSampling;
    this.maxPointLights = profile.maxPointLights;
    this.maxSpotLights = profile.maxSpotLights;
    this.maxVolumes = profile.maxVolumes;
    this.temporalBlend = profile.temporalBlend;
    this.bilateralFilter = options.bilateralFilter ?? profile.bilateralFilter;
    this.maxDistance = options.maxDistance ?? profile.maxRayDistance;
  }

  setQuality(preset: VolumetricQualityPreset): this {
    this.quality = preset;
    const p = VOLUMETRIC_QUALITY_PRESETS[preset];
    this.steps = p.steps;
    this.resolutionScale = p.resolutionScale;
    this.noiseOctaves = p.noiseOctaves;
    this.shadowSampling = p.shadowSampling;
    this.maxPointLights = p.maxPointLights;
    this.maxSpotLights = p.maxSpotLights;
    this.maxVolumes = p.maxVolumes;
    this.temporalBlend = p.temporalBlend;
    this.bilateralFilter = p.bilateralFilter;
    this.maxDistance = p.maxRayDistance;
    this.adaptiveScale = 1.0;
    this.releaseTargets();
    return this;
  }

  getTelemetry(): VolumetricPassTelemetry {
    return this.lastTelemetry;
  }

  setSize(_width: number, _height: number): void {
    this.historyValid = false;
  }

  getShaderSource(language: ShaderLanguage): string {
    const template =
      language === 'glsl'
        ? VOLUMETRIC_RAYMARCH_TEMPLATE
        : `@group(0) @binding(0) var uSampler: sampler;
@group(0) @binding(1) var uInput: texture_2d<f32>;
#include <volumetric_phase>
#include <volumetric_noise>
#include <volumetric_atmosphere>
@fragment
fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let rayPhase = phaseRayleigh(0.5);
  let hg = phaseHG(0.5, 0.65);
  let base = textureSample(uInput, uSampler, uv);
  return vec4f(base.rgb * (0.999 + 0.0001 * (rayPhase + hg)), base.a);
}`;
    return preprocessShader(template, { language }).code;
  }

  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    deltaTime: number,
    camera?: Camera,
    scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void {
    assertVolumetricReady(this.disposed, this.name, readTarget);
    if (typeof renderer.renderScreenPass !== 'function') return;

    const startMs = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!this.cachedGlsl) this.cachedGlsl = this.getShaderSource('glsl');

    const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? Math.min(0.25, deltaTime) : 0.016;
    this.elapsedSeconds += dt;
    this.frameCounter = (this.frameCounter + 1) % 64;

    if (camera) {
      if (!this.viewScratch) {
        this.viewScratch = camera.getViewMatrix();
        this.vpScratch = camera.projectionMatrix.clone();
        this.prevVpScratch = camera.projectionMatrix.clone();
        this.invVpScratch = camera.projectionMatrix.clone();
      } else {
        this.prevVpScratch!.copy(this.vpScratch!);
        this.hasPrevVp = true;
        camera.getViewMatrix(this.viewScratch);
      }
      camera.updateProjectionMatrix();
      this.vpScratch!.copy(camera.projectionMatrix).multiply(this.viewScratch);
      this.invVpScratch!.copy(this.vpScratch!).invert();
    }

    const effScale = Math.max(0.35, Math.min(1.0, this.resolutionScale * this.adaptiveScale));
    const rw = Math.max(1, Math.round(readTarget.width * effScale));
    const rh = Math.max(1, Math.round(readTarget.height * effScale));
    const useTemporal = this.temporalReprojection && this.temporalBlend > 0.001 && this.hasPrevVp;

    if (!this.raymarchTarget || this.volWidth !== rw || this.volHeight !== rh) {
      this.releaseTargets();
      this.volWidth = rw;
      this.volHeight = rh;
      const fmt = readTarget.format;
      this.raymarchTarget = renderer.createRenderTarget(rw, rh, {
        colorBuffer: true,
        depthBuffer: false,
        format: fmt,
      });
      this.historyTargets[0] = renderer.createRenderTarget(rw, rh, {
        colorBuffer: true,
        depthBuffer: false,
        format: fmt,
      });
      this.historyTargets[1] = renderer.createRenderTarget(rw, rh, {
        colorBuffer: true,
        depthBuffer: false,
        format: fmt,
      });
      this.historyValid = false;
    }

    const ce = camera?.worldMatrix.elements;
    const camPos: [number, number, number] = ce ? [ce[12] ?? 0, ce[13] ?? 2, ce[14] ?? 0] : [0, 2, 0];
    const fxRaw = ce ? -(ce[8] ?? 0) : 0;
    const fyRaw = ce ? -(ce[9] ?? 0) : 0;
    const fzRaw = ce ? -(ce[10] ?? -1) : -1;
    const fLen = Math.hypot(fxRaw, fyRaw, fzRaw) || 1;
    const camFwdX = fxRaw / fLen;
    const camFwdY = fyRaw / fLen;
    const camFwdZ = fzRaw / fLen;
    const maxCullDist = this.maxDistance + 12;

    const fogHex = scene?.fogColor ?? null;
    const fogCol: [number, number, number] =
      fogHex !== null
        ? [((fogHex >> 16) & 255) / 255, ((fogHex >> 8) & 255) / 255, (fogHex & 255) / 255]
        : this.fogColor;

    // Traverse scene lights and FogVolumes with frustum-ahead distance culling
    let sunDir: [number, number, number] = [0.4, 0.8, 0.4];
    let sunCol: [number, number, number] = [1.0, 0.94, 0.84];
    let sunFound = false;
    let skyAmbient: [number, number, number] = [0.22, 0.3, 0.42];
    const pointCandidates: Array<{ distSq: number; pos: [number, number, number]; col: [number, number, number]; range: number }> = [];
    const spotCandidates: Array<{
      distSq: number;
      pos: [number, number, number];
      dir: [number, number, number];
      col: [number, number, number];
      range: number;
      innerCos: number;
      outerCos: number;
    }> = [];
    const volumeList: FogVolume[] = [];

    scene?.traverse((node) => {
      if (!node.visible) return;
      const cand = node as unknown as {
        localDirection?: { x: number; y: number; z: number };
        color?: { r: number; g: number; b: number };
        groundColor?: { r: number; g: number; b: number };
        intensity?: number;
        range?: number;
        angle?: number;
        penumbra?: number;
        castShadow?: boolean;
        worldMatrix: { elements: ArrayLike<number> };
        shape?: string;
        enabled?: boolean;
        density?: number;
        size?: { x: number; y: number; z: number };
      };
      if (cand.shape && cand.enabled !== false && typeof cand.density === 'number') {
        if (cand.shape !== 'global' && cand.size) {
          const ve = cand.worldMatrix.elements;
          const vdx = (ve[12] ?? 0) - camPos[0];
          const vdy = (ve[13] ?? 0) - camPos[1];
          const vdz = (ve[14] ?? 0) - camPos[2];
          const boundR = Math.hypot(cand.size.x, cand.size.y, cand.size.z) + 2;
          const fwdProj = vdx * camFwdX + vdy * camFwdY + vdz * camFwdZ;
          if (fwdProj < -boundR || vdx * vdx + vdy * vdy + vdz * vdz > (maxCullDist + boundR) ** 2) {
            return;
          }
        }
        volumeList.push(node as unknown as FogVolume);
        return;
      }
      if (!cand.color || typeof cand.intensity !== 'number') return;
      const intensity = cand.intensity;
      if (intensity <= 0) return;

      const e = cand.worldMatrix.elements;
      if (cand.localDirection && typeof cand.range !== 'number') {
        // DirectionalLight
        if (!sunFound || cand.castShadow) {
          const lx = cand.localDirection.x;
          const ly = cand.localDirection.y;
          const lz = cand.localDirection.z;
          const dx = -((e[0] ?? 1) * lx + (e[4] ?? 0) * ly + (e[8] ?? 0) * lz);
          const dy = -((e[1] ?? 0) * lx + (e[5] ?? 1) * ly + (e[9] ?? 0) * lz);
          const dz = -((e[2] ?? 0) * lx + (e[6] ?? 0) * ly + (e[10] ?? 1) * lz);
          const len = Math.hypot(dx, dy, dz) || 1;
          sunDir = [dx / len, dy / len, dz / len];
          sunCol = [cand.color.r * intensity, cand.color.g * intensity, cand.color.b * intensity];
          sunFound = true;
        }
      } else if (cand.groundColor) {
        // HemisphereLight
        skyAmbient = [
          cand.color.r * intensity * 0.65 + cand.groundColor.r * intensity * 0.35,
          cand.color.g * intensity * 0.65 + cand.groundColor.g * intensity * 0.35,
          cand.color.b * intensity * 0.65 + cand.groundColor.b * intensity * 0.35,
        ];
      } else if (typeof cand.range === 'number' && typeof cand.angle === 'number' && cand.localDirection) {
        // SpotLight
        const px = e[12] ?? 0;
        const py = e[13] ?? 0;
        const pz = e[14] ?? 0;
        const ddx = px - camPos[0];
        const ddy = py - camPos[1];
        const ddz = pz - camPos[2];
        const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
        const fwdProj = ddx * camFwdX + ddy * camFwdY + ddz * camFwdZ;
        if (cand.range > 0 && (fwdProj < -cand.range - 2 || distSq > (maxCullDist + cand.range) ** 2)) {
          return;
        }
        const lx = cand.localDirection.x;
        const ly = cand.localDirection.y;
        const lz = cand.localDirection.z;
        const fx = (e[0] ?? 1) * lx + (e[4] ?? 0) * ly + (e[8] ?? 0) * lz;
        const fy = (e[1] ?? 0) * lx + (e[5] ?? 1) * ly + (e[9] ?? 0) * lz;
        const fz = (e[2] ?? 0) * lx + (e[6] ?? 0) * ly + (e[10] ?? 1) * lz;
        const fl = Math.hypot(fx, fy, fz) || 1;
        const outerCos = Math.cos(cand.angle);
        const innerCos = Math.cos(cand.angle * (1 - (cand.penumbra ?? 0.15)));
        spotCandidates.push({
          distSq,
          pos: [px, py, pz],
          dir: [fx / fl, fy / fl, fz / fl],
          col: [cand.color.r * intensity, cand.color.g * intensity, cand.color.b * intensity],
          range: cand.range,
          innerCos,
          outerCos,
        });
      } else if (typeof cand.range === 'number') {
        // PointLight
        const px = e[12] ?? 0;
        const py = e[13] ?? 0;
        const pz = e[14] ?? 0;
        const ddx = px - camPos[0];
        const ddy = py - camPos[1];
        const ddz = pz - camPos[2];
        const distSq = ddx * ddx + ddy * ddy + ddz * ddz;
        const fwdProj = ddx * camFwdX + ddy * camFwdY + ddz * camFwdZ;
        if (cand.range > 0 && (fwdProj < -cand.range - 2 || distSq > (maxCullDist + cand.range) ** 2)) {
          return;
        }
        pointCandidates.push({
          distSq,
          pos: [px, py, pz],
          col: [cand.color.r * intensity, cand.color.g * intensity, cand.color.b * intensity],
          range: cand.range,
        });
      }
    });

    pointCandidates.sort((a, b) => a.distSq - b.distSq);
    spotCandidates.sort((a, b) => a.distSq - b.distSq);
    const pointCount = Math.min(this.maxPointLights, pointCandidates.length);
    for (let i = 0; i < pointCount; i++) {
      const p = pointCandidates[i]!;
      this.pointPosRange[i * 4] = p.pos[0];
      this.pointPosRange[i * 4 + 1] = p.pos[1];
      this.pointPosRange[i * 4 + 2] = p.pos[2];
      this.pointPosRange[i * 4 + 3] = p.range;
      this.pointColors[i * 4] = p.col[0];
      this.pointColors[i * 4 + 1] = p.col[1];
      this.pointColors[i * 4 + 2] = p.col[2];
      this.pointColors[i * 4 + 3] = 1;
    }

    const spotCount = Math.min(this.maxSpotLights, spotCandidates.length);
    for (let i = 0; i < spotCount; i++) {
      const s = spotCandidates[i]!;
      this.spotPosRange[i * 4] = s.pos[0];
      this.spotPosRange[i * 4 + 1] = s.pos[1];
      this.spotPosRange[i * 4 + 2] = s.pos[2];
      this.spotPosRange[i * 4 + 3] = s.range;
      this.spotDirInner[i * 4] = s.dir[0];
      this.spotDirInner[i * 4 + 1] = s.dir[1];
      this.spotDirInner[i * 4 + 2] = s.dir[2];
      this.spotDirInner[i * 4 + 3] = s.innerCos;
      this.spotColorOuter[i * 4] = s.col[0];
      this.spotColorOuter[i * 4 + 1] = s.col[1];
      this.spotColorOuter[i * 4 + 2] = s.col[2];
      this.spotColorOuter[i * 4 + 3] = s.outerCos;
    }

    // Pack local FogVolumes
    const volumeCount = Math.min(this.maxVolumes, volumeList.length);
    for (let i = 0; i < volumeCount; i++) {
      const vol = volumeList[i]!;
      const we = vol.worldMatrix.elements;
      const sx = Math.hypot(we[0] ?? 1, we[1] ?? 0, we[2] ?? 0) * vol.size.x;
      const sy = Math.hypot(we[4] ?? 0, we[5] ?? 1, we[6] ?? 0) * vol.size.y;
      const sz = Math.hypot(we[8] ?? 0, we[9] ?? 0, we[10] ?? 1) * vol.size.z;
      const shapeId =
        vol.shape === 'global' ? 0 : vol.shape === 'box' ? 1 : vol.shape === 'sphere' ? 2 : 3;
      const fracSeed = ((Math.abs(vol.seed) % 97) + 1) / 100;
      this.volOriginShape[i * 4] = we[12] ?? vol.position.x;
      this.volOriginShape[i * 4 + 1] = we[13] ?? vol.position.y;
      this.volOriginShape[i * 4 + 2] = we[14] ?? vol.position.z;
      this.volOriginShape[i * 4 + 3] = shapeId + fracSeed;

      this.volExtentsFalloff[i * 4] = sx;
      this.volExtentsFalloff[i * 4 + 1] = sy;
      this.volExtentsFalloff[i * 4 + 2] = sz;
      this.volExtentsFalloff[i * 4 + 3] = vol.edgeFalloff;

      // Convert sRGB volume color -> linear RGB once on CPU
      this.volColorDensity[i * 4] = Math.pow(Math.max(0, vol.color.r), 2.2);
      this.volColorDensity[i * 4 + 1] = Math.pow(Math.max(0, vol.color.g), 2.2);
      this.volColorDensity[i * 4 + 2] = Math.pow(Math.max(0, vol.color.b), 2.2);
      this.volColorDensity[i * 4 + 3] = vol.density;

      this.volNoiseParams[i * 4] = vol.noiseScale;
      this.volNoiseParams[i * 4 + 1] = vol.noiseIntensity;
      this.volNoiseParams[i * 4 + 2] = vol.anisotropy;
      this.volNoiseParams[i * 4 + 3] = vol.baseHeight;

      this.volWindHeight[i * 4] = vol.noiseSpeed.x;
      this.volWindHeight[i * 4 + 1] = vol.noiseSpeed.y;
      this.volWindHeight[i * 4 + 2] = vol.noiseSpeed.z;
      this.volWindHeight[i * 4 + 3] = vol.heightFalloff;

      this.volEmissiveFade[i * 4] = Math.pow(Math.max(0, vol.emissionColor.r), 2.2) * vol.emissionStrength;
      this.volEmissiveFade[i * 4 + 1] = Math.pow(Math.max(0, vol.emissionColor.g), 2.2) * vol.emissionStrength;
      this.volEmissiveFade[i * 4 + 2] = Math.pow(Math.max(0, vol.emissionColor.b), 2.2) * vol.emissionStrength;
      this.volEmissiveFade[i * 4 + 3] = vol.fadeDistance;
    }

    const shadowState: RendererShadowState | null = renderer.getActiveShadowState?.() ?? null;
    const shadowModeInt =
      !this.volumetricShadows || !shadowState?.shadowTarget || this.shadowSampling === 'none'
        ? 0
        : this.shadowSampling === 'coarse'
          ? 1
          : 2;

    const sceneVol = scene?.volumetricLighting;
    const useSceneVol = Boolean(sceneVol?.enabled);
    const atm = scene?.atmosphere;
    const linearHdr = readTarget.format === 'rgba16f' && (renderer.capabilities?.hdrRenderTargets ?? false) ? 1 : 0;

    const effDensity = useSceneVol && sceneVol!.density > 0 ? sceneVol!.density : this.density;
    const effBaseH = useSceneVol ? sceneVol!.baseHeight : this.baseHeight;
    const effFalloff = useSceneVol ? sceneVol!.heightFalloff : this.heightFalloff;
    const effLayerDen = Math.max(this.layerDensity, useSceneVol ? sceneVol!.layerDensity : 0);
    const effLayerH = useSceneVol ? sceneVol!.layerHeight : this.layerHeight;
    const effAniso = useSceneVol ? sceneVol!.anisotropy : this.anisotropy;
    const effNearClear = useSceneVol ? Math.max(this.nearClearDistance, sceneVol!.nearClearDistance) : this.nearClearDistance;
    const effSunScatter = useSceneVol ? Math.max(this.sunScatterStrength, sceneVol!.sunScatterStrength) : this.sunScatterStrength;
    const effWind = useSceneVol ? sceneVol!.windVelocity : this.windVelocity;
    const weatherTime = scene?.weatherTime ?? this.elapsedSeconds;

    const uniforms: Record<string, ScreenPassUniformValue> = {
      uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
      uViewMatrix: this.viewScratch ? this.viewScratch.elements : new Float32Array(16),
      uCameraPosition: camPos,
      uFogColor: fogCol,
      uSunWorldDir: sunDir,
      uSunColor: sunCol,
      uSkyAmbient: skyAmbient,
      uCoolShadowTint: atm?.coolShadowTint ?? [0.18, 0.28, 0.46],
      uMultiScatter: atm?.multiScatterStrength ?? 0.42,
      uGlobalDensity: effDensity,
      uBaseHeight: effBaseH,
      uHeightFalloff: effFalloff,
      uLayerDensity: effLayerDen,
      uLayerHeight: effLayerH,
      uSunScatter: effSunScatter,
      uPointScatter: useSceneVol ? sceneVol!.pointLightScatterStrength : this.pointLightScatterStrength,
      uSpotScatter: useSceneVol ? sceneVol!.spotLightScatterStrength : this.spotLightScatterStrength,
      uAnisotropy: effAniso,
      uNoiseScale: useSceneVol ? sceneVol!.noiseScale : this.noiseScale,
      uNoiseIntensity: useSceneVol ? sceneVol!.noiseIntensity : this.noiseIntensity,
      uWindOffset: [effWind[0] * weatherTime, effWind[1] * weatherTime, effWind[2] * weatherTime],
      uTime: weatherTime,
      uFrameIndex: this.frameCounter,
      uMaxDistance: this.maxDistance,
      uNearClear: effNearClear,
      uSteps: { kind: 'int', value: this.steps },
      uNoiseOctaves: { kind: 'int', value: this.noiseOctaves },
      uShadowMode: { kind: 'int', value: shadowModeInt },
      uHasShadows: { kind: 'int', value: shadowState?.shadowTarget ? 1 : 0 },
      uCascadeCount: { kind: 'int', value: shadowState?.cascadeCount ?? 1 },
      uShadowMat0: shadowState ? shadowState.cascadeMatrices.subarray(0, 16) : new Float32Array(16),
      uShadowMat1: shadowState ? shadowState.cascadeMatrices.subarray(16, 32) : new Float32Array(16),
      uShadowMat2: shadowState ? shadowState.cascadeMatrices.subarray(32, 48) : new Float32Array(16),
      uShadowMat3: shadowState ? shadowState.cascadeMatrices.subarray(48, 64) : new Float32Array(16),
      uCascadeRect0: shadowState ? shadowState.cascadeRects.subarray(0, 4) : [1, 1, 0, 0],
      uCascadeRect1: shadowState ? shadowState.cascadeRects.subarray(4, 8) : [1, 1, 0, 0],
      uCascadeRect2: shadowState ? shadowState.cascadeRects.subarray(8, 12) : [1, 1, 0, 0],
      uCascadeRect3: shadowState ? shadowState.cascadeRects.subarray(12, 16) : [1, 1, 0, 0],
      uCascadeSplits: shadowState ? shadowState.cascadeSplits : [50, 100, 150, 200],
      uShadowBias: shadowState?.bias ?? 0.002,
      uCloudShadowStrength: this.cloudShadows && atm?.enabled ? atm.cloudShadowStrength : 0,
      uCloudCoverage: atm?.cloudCoverage ?? 0.38,
      uCloudWind: [weatherTime * (atm?.cloudSpeed[0] ?? 0.65), weatherTime * (atm?.cloudSpeed[1] ?? 0.22)],
      uRayleighStrength: atm?.enabled ? atm.rayleighScale : 1.0,
      uAbsorption: useSceneVol ? sceneVol!.absorptionCoefficient : this.absorptionCoefficient,
      uLinearHdr: linearHdr,

      uVolumeCount: { kind: 'int', value: volumeCount },
      'uVolOriginShape[0]': { kind: 'vec4v', value: this.volOriginShape },
      'uVolExtentsFalloff[0]': { kind: 'vec4v', value: this.volExtentsFalloff },
      'uVolColorDensity[0]': { kind: 'vec4v', value: this.volColorDensity },
      'uVolNoiseParams[0]': { kind: 'vec4v', value: this.volNoiseParams },
      'uVolWindHeight[0]': { kind: 'vec4v', value: this.volWindHeight },
      'uVolEmissiveFade[0]': { kind: 'vec4v', value: this.volEmissiveFade },

      uPointCount: { kind: 'int', value: pointCount },
      'uPointPosRange[0]': { kind: 'vec4v', value: this.pointPosRange },
      'uPointColor[0]': { kind: 'vec4v', value: this.pointColors },

      uSpotCount: { kind: 'int', value: spotCount },
      'uSpotPosRange[0]': { kind: 'vec4v', value: this.spotPosRange },
      'uSpotDirInner[0]': { kind: 'vec4v', value: this.spotDirInner },
      'uSpotColorOuter[0]': { kind: 'vec4v', value: this.spotColorOuter },
    };

    const resolvedDepth = depthTarget ?? readTarget;
    renderer.renderScreenPass({
      fragmentShader: this.cachedGlsl,
      inputTarget: readTarget,
      outputTarget: this.raymarchTarget,
      depthTarget: resolvedDepth,
      shadowTarget: shadowState?.shadowTarget ?? null,
      uniforms,
    });

    let resolvedVolTarget: RenderTarget2D = this.raymarchTarget;
    if (useTemporal && this.historyTargets[0] && this.historyTargets[1]) {
      const nextIdx = 1 - this.historyIdx;
      const writeHist = this.historyTargets[nextIdx]!;
      const prevHist = this.historyTargets[this.historyIdx]!;
      renderer.renderScreenPass({
        fragmentShader: VOLUMETRIC_TEMPORAL_GLSL,
        inputTarget: this.raymarchTarget,
        outputTarget: writeHist,
        depthTarget: resolvedDepth,
        secondaryTarget: prevHist,
        uniforms: {
          uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
          uPrevViewProjection: this.prevVpScratch ? this.prevVpScratch.elements : new Float32Array(16),
          uTemporalWeight: this.historyValid ? this.temporalBlend : 0,
        },
      });
      this.historyIdx = nextIdx;
      this.historyValid = true;
      resolvedVolTarget = writeHist;
    } else {
      this.historyValid = false;
    }

    renderer.renderScreenPass({
      fragmentShader: VOLUMETRIC_COMPOSITE_GLSL,
      inputTarget: readTarget,
      outputTarget: writeTarget,
      depthTarget: resolvedDepth,
      secondaryTarget: resolvedVolTarget,
      uniforms: {
        uInvViewProjection: this.invVpScratch ? this.invVpScratch.elements : new Float32Array(16),
        uCameraPosition: camPos,
        uVolTexelSize: [1 / Math.max(1, rw), 1 / Math.max(1, rh)],
        uMaxDistance: this.maxDistance,
        uAerialDesaturation: atm?.enabled ? atm.aerialDesaturation : 0.36,
        uBilateral: this.bilateralFilter ? 1 : 0,
        uLinearHdr: linearHdr,
      },
    });

    const elapsedCpuMs = typeof performance !== 'undefined' ? performance.now() - startMs : 0;
    if (this.dynamicResolution) {
      if (elapsedCpuMs > 8) this.adaptiveScale = Math.max(0.5, this.adaptiveScale - 0.05);
      else if (elapsedCpuMs < 3) this.adaptiveScale = Math.min(1.0, this.adaptiveScale + 0.02);
    }

    const bytesPerPixel = readTarget.format === 'rgba16f' ? 8 : 4;
    this.lastTelemetry = {
      quality: this.quality,
      raymarchWidth: rw,
      raymarchHeight: rh,
      steps: this.steps,
      activeVolumes: volumeCount,
      activePointLights: pointCount,
      activeSpotLights: spotCount,
      temporalEnabled: useTemporal,
      shadowsEnabled: shadowModeInt > 0,
      lastCpuMs: Number(elapsedCpuMs.toFixed(3)),
      estimatedTargetBytes: rw * rh * bytesPerPixel * 3,
    };
  }

  dispose(): void {
    this.disposed = true;
    this.cachedGlsl = null;
    this.releaseTargets();
  }

  private releaseTargets(): void {
    this.raymarchTarget?.dispose();
    this.historyTargets[0]?.dispose();
    this.historyTargets[1]?.dispose();
    this.raymarchTarget = null;
    this.historyTargets = [null, null];
    this.historyValid = false;
  }
}
