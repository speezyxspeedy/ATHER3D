import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { AmbientLight, DirectionalLight, HemisphereLight, PointLight, SpotLight } from '@aether3d/lighting';
import {
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  ShaderMaterial,
} from '@aether3d/materials';
import { Box3, Frustum, Matrix3, Matrix4, Sphere, Vector3 } from '@aether3d/math';
import {
  Texture2D,
  type TextureSource2D,
  type TextureUploadSource2D,
} from '@aether3d/textures';
import {
  Camera,
  InstancedMesh,
  LODGroup,
  MAX_GPU_BONES,
  MAX_GPU_MORPH_TARGETS,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  ReflectionProbe,
  Scene,
  SceneNode,
  SkinnedMesh,
} from '@aether3d/scene';
import {
  RenderTarget2D,
  type RenderTarget2DOptions,
  type Renderer,
  type RendererCapabilities,
  type RendererShadowState,
  type ScreenPassOptions,
} from '@aether3d/rendering';
import { ScreenPassRunner } from './ScreenPassRunner.js';

export type WebGLSurface = HTMLCanvasElement | OffscreenCanvas;

const MAX_POINT_LIGHTS = 12;
const MAX_SPOT_LIGHTS = 8;

interface GeometryResource {
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
  vertexBuffers: {
    position: WebGLBuffer;
    normal: WebGLBuffer;
    uv: WebGLBuffer;
    tangent: WebGLBuffer;
    color: WebGLBuffer | null;
    skinIndex: WebGLBuffer | null;
    skinWeight: WebGLBuffer | null;
    morph0: WebGLBuffer | null;
    morph1: WebGLBuffer | null;
    morph2: WebGLBuffer | null;
    morph3: WebGLBuffer | null;
    index: WebGLBuffer | null;
  };
  strides: {
    position: number;
    normal: number;
    uv: number;
    tangent: number;
    color: number;
    skinIndex: number;
    skinWeight: number;
    morph0: number;
    morph1: number;
    morph2: number;
    morph3: number;
  };
  hasVertexColor: boolean;
  hasSkinning: boolean;
  morphCount: number;
  version: number;
  unsubscribeDispose: () => void;
  drawCount: number;
  indexType: number | null;
  indexed: boolean;
}

interface InstancedResource {
  vao: WebGLVertexArrayObject;
  matrixBuffer: WebGLBuffer;
  colorBuffer: WebGLBuffer;
  geometry: BufferGeometry;
  geometryVersion: number;
  matrixVersion: number;
  colorVersion: number;
  maxCount: number;
  hasColorData: boolean;
  unsubscribeDispose: () => void;
}

interface InstancedBoundsCache {
  matrixVersion: number;
  geometryVersion: number;
  count: number;
  center: Vector3;
  radius: number;
}

interface TextureResource {
  texture: WebGLTexture;
  version: number;
  mipCount: number;
  unsubscribeDispose: () => void;
}

interface MaterialTexture {
  texture: WebGLTexture;
  decodeSrgb: boolean;
}

interface RenderTargetResource {
  framebuffer: WebGLFramebuffer;
  msaaFramebuffer: WebGLFramebuffer | null;
  msaaColorRenderbuffer: WebGLRenderbuffer | null;
  msaaDepthRenderbuffer: WebGLRenderbuffer | null;
  colorTexture: WebGLTexture | null;
  depthTexture: WebGLTexture | null;
  unsubscribeDispose: () => void;
}

interface Lighting {
  ambient: Float32Array;
  ground: Float32Array;
  directions: Float32Array;
  directionalColors: Float32Array;
  directionalCount: number;
  shadowDirectionalIndex: number;
  pointPositions: Float32Array;
  pointColors: Float32Array;
  pointRanges: Float32Array;
  pointCount: number;
  spotPositions: Float32Array;
  spotColors: Float32Array;
  spotRanges: Float32Array;
  spotDirections: Float32Array;
  spotInnerCosines: Float32Array;
  spotOuterCosines: Float32Array;
  spotCount: number;
  shadowLight: DirectionalLight | null;
}

const vertexShaderSource = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUV;
in vec4 aTangent;
in vec4 aInstanceCol0;
in vec4 aInstanceCol1;
in vec4 aInstanceCol2;
in vec4 aInstanceCol3;
in vec3 aInstanceColor;
in vec3 aColor;
in vec4 aSkinIndices;
in vec4 aSkinWeights;
in vec3 aMorphDelta0;
in vec3 aMorphDelta1;
in vec3 aMorphDelta2;
in vec3 aMorphDelta3;
uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat4 uViewMatrix;
uniform mat3 uNormalMatrix;
uniform bool uInstanced;
uniform bool uHasInstanceColor;
uniform bool uHasVertexColor;
uniform bool uSkinned;
uniform mat4 uBoneMatrices[64];
uniform vec4 uMorphWeights;
out vec3 vNormal;
out vec3 vWorldPosition;
out vec2 vUV;
out vec4 vTangent;
out float vViewDepth;
out vec3 vInstanceColor;
out vec3 vVertexColor;
void main() {
  vec3 morphedPos = aPosition
    + aMorphDelta0 * uMorphWeights.x
    + aMorphDelta1 * uMorphWeights.y
    + aMorphDelta2 * uMorphWeights.z
    + aMorphDelta3 * uMorphWeights.w;
  vec4 localPos = vec4(morphedPos, 1.0);
  vec3 localNorm = aNormal;
  vec3 localTan = aTangent.xyz;
  if (uSkinned) {
    ivec4 bi = clamp(ivec4(aSkinIndices + 0.5), ivec4(0), ivec4(63));
    mat4 skinMat =
      uBoneMatrices[bi.x] * aSkinWeights.x +
      uBoneMatrices[bi.y] * aSkinWeights.y +
      uBoneMatrices[bi.z] * aSkinWeights.z +
      uBoneMatrices[bi.w] * aSkinWeights.w;
    localPos = skinMat * localPos;
    mat3 skinRot = mat3(skinMat);
    localNorm = skinRot * localNorm;
    localTan = skinRot * localTan;
  }
  mat4 instMat = mat4(aInstanceCol0, aInstanceCol1, aInstanceCol2, aInstanceCol3);
  mat4 modelMat = uInstanced ? (uModel * instMat) : uModel;
  vec4 worldPosition = modelMat * localPos;
  vWorldPosition = worldPosition.xyz;
  mat3 m3 = mat3(modelMat);
  vec3 nWorld;
  if (uInstanced) {
    vec3 c0 = cross(m3[1], m3[2]);
    vec3 c1 = cross(m3[2], m3[0]);
    vec3 c2 = cross(m3[0], m3[1]);
    float det = dot(m3[0], c0);
    mat3 instNormalMat = abs(det) > 1e-8 ? (mat3(c0, c1, c2) / det) : m3;
    nWorld = instNormalMat * localNorm;
  } else {
    nWorld = uNormalMatrix * localNorm;
  }
  float nLen = length(nWorld);
  vNormal = nLen > 1e-6 ? (nWorld / nLen) : vec3(0.0, 1.0, 0.0);
  vec3 tWorld = m3 * localTan;
  float tLen = length(tWorld);
  vTangent = vec4(tLen > 1e-6 ? (tWorld / tLen) : vec3(1.0, 0.0, 0.0), aTangent.w);
  vUV = aUV;
  vViewDepth = -(uViewMatrix * worldPosition).z;
  vInstanceColor = (uInstanced && uHasInstanceColor) ? aInstanceColor : vec3(1.0);
  vVertexColor = uHasVertexColor ? aColor : vec3(1.0);
  gl_Position = uViewProjection * worldPosition;
}`;

const fragmentShaderSource = `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
in vec4 vTangent;
in float vViewDepth;
in vec3 vInstanceColor;
in vec3 vVertexColor;
uniform vec3 uColor;
uniform vec3 uAmbient;
uniform vec3 uGroundColor;
uniform vec3 uDirectionalDirection[4];
uniform vec3 uDirectionalColor[4];
uniform int uDirectionalCount;
uniform int uShadowDirectionalIndex;
uniform vec3 uCameraPosition;
uniform vec3 uPointPosition[12];
uniform vec3 uPointColor[12];
uniform float uPointRange[12];
uniform int uPointCount;
uniform vec3 uSpotPosition[8];
uniform vec3 uSpotColor[8];
uniform float uSpotRange[8];
uniform vec3 uSpotDirection[8];
uniform float uSpotInnerCosine[8];
uniform float uSpotOuterCosine[8];
uniform int uSpotCount;
uniform int uMaterialModel;
uniform float uRoughness;
uniform float uMetalness;
uniform float uClearcoat;
uniform float uClearcoatRoughness;
uniform vec3 uEmissive;
uniform float uSubsurface;
uniform vec3 uSubsurfaceColor;
uniform float uSheen;
uniform float uSheenRoughness;
uniform vec3 uSheenColor;
uniform float uAnisotropy;
uniform float uIridescence;
uniform bool uLinearHdrOutput;
uniform float uToonBands;
uniform vec3 uToonRimColor;
uniform float uToonRimPower;
uniform float uToonRimStrength;
uniform vec3 uToonShadowTint;
uniform int uToonStyle;
uniform float uToonRampSoftness;
uniform float uToonShadowThreshold;
uniform vec3 uToonSpecularColor;
uniform float uToonSpecularSize;
uniform float uToonSpecularSoftness;
uniform float uToonHairShift;
uniform float uToonRimThreshold;
uniform float uToonSubsurface;
uniform vec3 uToonSubsurfaceColor;
uniform vec3 uToonDistanceTintColor;
uniform float uToonDistanceTintStrength;
uniform vec2 uToonDistanceTintRange;
uniform float uToonPainterlyStrength;
uniform float uToonWarmKeyBias;
uniform bool uHasBaseMap;
uniform sampler2D uBaseMap;
uniform bool uDecodeBaseMap;
uniform bool uHasNormalMap;
uniform sampler2D uNormalMap;
uniform vec2 uNormalScale;
uniform bool uHasMetallicRoughnessMap;
uniform sampler2D uMetallicRoughnessMap;
uniform bool uHasAoMap;
uniform sampler2D uAoMap;
uniform float uAoMapIntensity;
uniform bool uHasDetailNormalMap;
uniform sampler2D uDetailNormalMap;
uniform float uDetailNormalScale;
uniform float uDetailNormalStrength;
uniform float uSpecularIntensity;
uniform bool uHasHeightMap;
uniform sampler2D uHeightMap;
uniform float uParallaxScale;
uniform int uParallaxSteps;
uniform bool uTriplanar;
uniform float uTriplanarScale;
uniform float uMaterialWetness;
uniform float uWeatherWetness;
uniform float uWeatherSnow;
uniform float uWeatherTime;
uniform bool uHasEnvMap;
uniform sampler2D uEnvironmentMap;
uniform float uEnvironmentIntensity;
uniform float uEnvMaxLod;
uniform float uTransmission;
uniform float uIor;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform bool uSkyAtmosphere;
uniform int uAlphaMode;
uniform float uOpacity;
uniform float uAlphaTest;
uniform bool uHasShadowMap;
uniform bool uReceiveShadow;
uniform sampler2D uShadowMap;
uniform float uShadowBias;
uniform mat4 uLightViewProjection[4];
uniform vec4 uCascadeRects[4];
uniform float uCascadeSplits[4];
uniform int uCascadeCount;
out vec4 outColor;
const float PI = 3.14159265359;
float distributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float nDotH = max(dot(N, H), 0.0);
  float nDotH2 = nDotH * nDotH;
  float denominator = nDotH2 * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denominator * denominator, 0.0001);
}
float geometrySchlickGGX(float nDotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 0.0001);
}
vec3 fresnelSchlick(float cosine, vec3 f0) {
  return f0 + (1.0 - f0) * pow(1.0 - cosine, 5.0);
}
float pointAttenuation(float distanceToLight, float range) {
  float attenuation = 1.0 / max(distanceToLight * distanceToLight, 1.0);
  if (range > 0.0) {
    float falloff = clamp(1.0 - pow(distanceToLight / range, 4.0), 0.0, 1.0);
    attenuation *= falloff * falloff;
  }
  return attenuation;
}
float getSpotFactor(vec3 spotPosition, vec3 spotDirection, vec3 fragmentPosition, float innerCosine, float outerCosine) {
  vec3 fromLight = normalize(fragmentPosition - spotPosition);
  float cosine = dot(fromLight, normalize(spotDirection));
  return smoothstep(outerCosine, max(innerCosine, outerCosine + 0.0001), cosine);
}
float distribuionCharlie(float roughness, float nDotH) {
  float invR = 1.0 / max(roughness, 0.05);
  float cos2h = nDotH * nDotH;
  float sin2h = max(1.0 - cos2h, 0.0078125);
  return (2.0 + invR) * pow(sin2h, invR * 0.5) / (2.0 * PI);
}
float distributionAnisotropicGGX(vec3 N, vec3 T, vec3 B, vec3 H, float ax, float ay) {
  float tDotH = dot(T, H);
  float bDotH = dot(B, H);
  float nDotH = max(dot(N, H), 0.0);
  float a2 = ax * ay;
  vec3 v = vec3(ay * tDotH, ax * bDotH, a2 * nDotH);
  float v2 = dot(v, v);
  float w2 = a2 / max(v2, 0.0001);
  return a2 * w2 * w2 / PI;
}
vec3 iridescenceTint(float cosTheta, float strength) {
  vec3 spectral = cos(6.28318 * (cosTheta * vec3(1.0, 1.33, 1.67) + vec3(0.0, 0.18, 0.35))) * 0.5 + 0.5;
  return mix(vec3(1.0), spectral * 1.45, clamp(strength, 0.0, 1.0));
}
float hash3Fast(vec3 p) {
  return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123);
}
float microNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = hash3Fast(i);
  float n100 = hash3Fast(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3Fast(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3Fast(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3Fast(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3Fast(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3Fast(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3Fast(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
    mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
    u.z
  );
}
vec3 applyAerialFog(vec3 baseCol, float camDist, vec3 envHorizon) {
  if (uFogDensity > 0.0) {
    float expFog = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    vec3 fogCol = pow(max(uFogColor, vec3(0.0)), vec3(2.2));
    if (uSkyAtmosphere) {
      vec3 viewRay = (vWorldPosition - uCameraPosition) / max(camDist, 1e-4);
      vec3 skyHor = mix(fogCol * 1.08, max(uGroundColor, vec3(0.08)) + vec3(0.16, 0.2, 0.24), 0.24);
      vec3 skyZen = mix(fogCol * 0.78, max(uAmbient, vec3(0.06)), 0.34);
      fogCol = mix(skyHor, skyZen, pow(clamp(max(viewRay.y, 0.0), 0.0, 1.0), 0.55));
      if (uDirectionalCount > 0) {
        float sunMie = pow(max(dot(viewRay, normalize(uDirectionalDirection[0])), 0.0), 10.0);
        fogCol += uDirectionalColor[0] * sunMie * 0.085;
      }
    }
    return mix(baseCol, fogCol, clamp(expFog, 0.0, 0.92));
  }
  float haze = clamp((camDist - 75.0) / 220.0, 0.0, 0.55);
  return mix(baseCol, envHorizon, haze);
}
float getShadowVisibility(vec3 N) {
  if (!uHasShadowMap || !uReceiveShadow) return 1.0;
  int cascadeIndex = 0;
  for (int i = 0; i < 4; i++) {
    if (i >= uCascadeCount) break;
    cascadeIndex = i;
    if (vViewDepth <= uCascadeSplits[i]) break;
  }
  vec4 shadowPosition = uLightViewProjection[cascadeIndex] * vec4(vWorldPosition + vNormal * (0.014 + float(cascadeIndex) * 0.025), 1.0);
  vec3 projected = shadowPosition.xyz / shadowPosition.w;
  vec3 localCoordinates = projected * 0.5 + 0.5;
  vec4 rect = uCascadeRects[cascadeIndex];
  if (localCoordinates.z > 1.0 || localCoordinates.z < 0.0 ||
      localCoordinates.x < 0.0 || localCoordinates.x > 1.0 ||
      localCoordinates.y < 0.0 || localCoordinates.y > 1.0) return 1.0;
  vec2 atlasCoordinates = localCoordinates.xy * rect.xy + rect.zw;
  vec2 texelSize = 1.0 / vec2(textureSize(uShadowMap, 0));
  vec2 atlasMin = rect.zw + texelSize * 2.0;
  vec2 atlasMax = rect.zw + rect.xy - texelSize * 2.0;
  atlasCoordinates = clamp(atlasCoordinates, atlasMin, atlasMax);
  float nDotLShadow = uDirectionalCount > 0 ? max(dot(N, normalize(uDirectionalDirection[uShadowDirectionalIndex])), 0.0) : 1.0;
  float bias = max(
    uShadowBias * (0.45 + 0.65 * (1.0 - nDotLShadow)),
    uShadowBias * 0.14
  );
  float rotAngle = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.283185;
  float sRot = sin(rotAngle);
  float cRot = cos(rotAngle);
  mat2 rot = mat2(cRot, -sRot, sRot, cRot);
  vec2 vogel[9] = vec2[9](
    vec2(0.0, 0.0),
    vec2(0.42, 0.14), vec2(-0.34, 0.36), vec2(-0.18, -0.49), vec2(0.49, -0.35),
    vec2(0.86, 0.28), vec2(-0.62, 0.72), vec2(-0.78, -0.58), vec2(0.48, -0.84)
  );
  float visibility = 0.0;
  for (int k = 0; k < 9; k++) {
    vec2 sampleUv = clamp(atlasCoordinates + (rot * vogel[k]) * (texelSize * 1.05), atlasMin, atlasMax);
    float storedDepth = texture(uShadowMap, sampleUv).r;
    visibility += localCoordinates.z - bias <= storedDepth ? 1.0 : 0.0;
  }
  return visibility / 9.0;
}
vec3 evaluatePhysical(
  vec3 N,
  vec3 T,
  vec3 B,
  vec3 V,
  vec3 L,
  vec3 radiance,
  vec3 baseColor,
  float roughness,
  float metalness
) {
  vec3 H = normalize(V + L);
  float nDotL = max(dot(N, L), 0.0);
  float nDotV = max(dot(N, V), 0.0);
  float nDotH = max(dot(N, H), 0.0);
  float lDotH = max(dot(L, H), 0.0);
  float dielF0 = pow((uIor - 1.0) / max(uIor + 1.0, 1.0), 2.0);
  vec3 f0 = mix(vec3(dielF0 * uSpecularIntensity), baseColor, metalness);
  if (uIridescence > 0.001) {
    f0 *= iridescenceTint(nDotV, uIridescence);
  }
  vec3 F = fresnelSchlick(lDotH, f0);
  float D;
  if (abs(uAnisotropy) > 0.001) {
    float aspect = clamp(uAnisotropy, -0.92, 0.92);
    float ax = max(roughness * roughness * (1.0 + aspect), 0.002);
    float ay = max(roughness * roughness * (1.0 - aspect), 0.002);
    D = distributionAnisotropicGGX(N, T, B, H, ax, ay);
  } else {
    D = distributionGGX(N, H, roughness);
  }
  float G = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
  vec3 energyComp = 1.0 + f0 * (roughness * 0.45);
  vec3 specular = ((D * G * F) / max(4.0 * nDotV * nDotL, 0.001)) * energyComp;
  float fd90 = 0.5 + 2.0 * roughness * lDotH * lDotH;
  float lightScatter = 1.0 + (fd90 - 1.0) * pow(1.0 - nDotL, 5.0);
  float viewScatter = 1.0 + (fd90 - 1.0) * pow(1.0 - nDotV, 5.0);
  vec3 diffuse = (1.0 - F) * (1.0 - metalness) * baseColor * (lightScatter * viewScatter / PI);
  vec3 sheenLobe = vec3(0.0);
  if (uSheen > 0.001) {
    float Dsheen = distribuionCharlie(uSheenRoughness, nDotH);
    vec3 sheenLinear = pow(max(uSheenColor, vec3(0.0)), vec3(2.2));
    sheenLobe = sheenLinear * Dsheen * uSheen * 0.25;
  }
  return (diffuse + specular + sheenLobe) * radiance * nDotL;
}
void main() {
  vec3 rawN = normalize(vNormal);
  vec3 viewDirFrag = normalize(uCameraPosition - vWorldPosition);
  vec2 surfUV = vUV;
  vec3 tangent = normalize(vTangent.xyz - rawN * dot(rawN, vTangent.xyz) + vec3(1e-5, 0.0, 0.0));
  if (length(tangent) < 1e-4) {
    vec3 upAxis = abs(rawN.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    tangent = normalize(cross(upAxis, rawN));
  }
  vec3 bitangent = normalize(cross(rawN, tangent)) * (abs(vTangent.w) > 0.5 ? vTangent.w : 1.0);
  vec3 orthoTanPre = vTangent.xyz - rawN * dot(rawN, vTangent.xyz);
  float orthoPreLen = length(orthoTanPre);
  if (uHasHeightMap && !uTriplanar && orthoPreLen > 1e-4 && uParallaxScale > 0.0005) {
    vec3 pT = orthoTanPre / orthoPreLen;
    vec3 pB = normalize(cross(rawN, pT)) * (abs(vTangent.w) > 0.5 ? vTangent.w : 1.0);
    vec3 viewTS = vec3(dot(viewDirFrag, pT), dot(viewDirFrag, pB), dot(viewDirFrag, rawN));
    if (viewTS.z > 0.12) {
      float layerDepth = 1.0 / float(clamp(uParallaxSteps, 2, 24));
      float currLayer = 0.0;
      vec2 pDelta = (viewTS.xy / max(viewTS.z, 0.25)) * uParallaxScale * layerDepth;
      vec2 currUV = surfUV;
      float hVal = texture(uHeightMap, currUV).r;
      for (int i = 0; i < 24; i++) {
        if (i >= uParallaxSteps || currLayer >= 1.0 - hVal) break;
        currUV -= pDelta;
        hVal = texture(uHeightMap, currUV).r;
        currLayer += layerDepth;
      }
      vec2 prevUV = currUV + pDelta;
      float afterD = (1.0 - hVal) - currLayer;
      float beforeD = (1.0 - texture(uHeightMap, prevUV).r) - (currLayer - layerDepth);
      float wPom = clamp(afterD / max(abs(afterD - beforeD), 1e-4), 0.0, 1.0);
      surfUV = mix(currUV, prevUV, wPom);
    }
  }

  vec3 triW = pow(max(abs(rawN), vec3(0.001)), vec3(4.0));
  triW /= max(triW.x + triW.y + triW.z, 1e-4);
  vec3 triP = vWorldPosition * uTriplanarScale;
  vec4 texel = vec4(1.0);
  if (uHasBaseMap) {
    texel = uTriplanar
      ? texture(uBaseMap, triP.zy) * triW.x + texture(uBaseMap, triP.xz) * triW.y + texture(uBaseMap, triP.xy) * triW.z
      : texture(uBaseMap, surfUV);
  }
  float alpha = texel.a * uOpacity;
  if (uAlphaMode == 1 && alpha < uAlphaTest) discard;
  vec3 mapColor = uDecodeBaseMap ? pow(max(texel.rgb, vec3(0.0)), vec3(2.2)) : texel.rgb;
  vec3 instTint = pow(max(vInstanceColor, vec3(0.0)), vec3(2.2));
  vec3 vtxTint = pow(max(vVertexColor, vec3(0.0)), vec3(2.2));
  vec3 baseColor = pow(max(uColor, vec3(0.0)), vec3(2.2)) * mapColor * instTint * vtxTint;
  vec4 metallicRoughnessTexel = vec4(1.0);
  if (uHasMetallicRoughnessMap) {
    metallicRoughnessTexel = uTriplanar
      ? texture(uMetallicRoughnessMap, triP.zy) * triW.x + texture(uMetallicRoughnessMap, triP.xz) * triW.y + texture(uMetallicRoughnessMap, triP.xy) * triW.z
      : texture(uMetallicRoughnessMap, surfUV);
  }
  float ao = 1.0;
  if (uHasAoMap) {
    float aoSample = uTriplanar
      ? texture(uAoMap, triP.zy).r * triW.x + texture(uAoMap, triP.xz).r * triW.y + texture(uAoMap, triP.xy).r * triW.z
      : texture(uAoMap, surfUV).r;
    ao = mix(1.0, aoSample, uAoMapIntensity);
  }
  float roughness = clamp(uRoughness * metallicRoughnessTexel.g, 0.04, 1.0);
  float metalness = clamp(uMetalness * metallicRoughnessTexel.b, 0.0, 1.0);
  vec3 N = rawN;
  if (uHasNormalMap || uHasDetailNormalMap) {
    if (uTriplanar && uHasNormalMap) {
      vec3 tnX = texture(uNormalMap, triP.zy).xyz * 2.0 - 1.0;
      vec3 tnY = texture(uNormalMap, triP.xz).xyz * 2.0 - 1.0;
      vec3 tnZ = texture(uNormalMap, triP.xy).xyz * 2.0 - 1.0;
      tnX.xy *= uNormalScale;
      tnY.xy *= uNormalScale;
      tnZ.xy *= uNormalScale;
      vec3 nX = vec3(0.0, tnX.y, tnX.x);
      vec3 nY = vec3(tnY.x, 0.0, tnY.y);
      vec3 nZ = vec3(tnZ.x, tnZ.y, 0.0);
      N = normalize(rawN + (nX * triW.x + nY * triW.y + nZ * triW.z) * 0.75);
    } else if (orthoPreLen > 1e-5) {
      tangent = orthoTanPre / orthoPreLen;
      bitangent = normalize(cross(rawN, tangent)) * (abs(vTangent.w) > 0.5 ? vTangent.w : 1.0);
      mat3 tangentToWorld = mat3(tangent, bitangent, rawN);
      vec3 baseTN = vec3(0.0, 0.0, 1.0);
      if (uHasNormalMap) {
        vec3 tn = texture(uNormalMap, surfUV).xyz * 2.0 - 1.0;
        tn.xy *= uNormalScale;
        float tnLen = length(tn);
        if (tnLen > 1e-5) baseTN = tn / tnLen;
      }
      if (uHasDetailNormalMap) {
        vec3 dt = texture(uDetailNormalMap, surfUV * uDetailNormalScale).xyz * 2.0 - 1.0;
        dt.xy *= uDetailNormalStrength;
        float dtLen = length(dt);
        if (dtLen > 1e-5) {
          dt /= dtLen;
          vec3 tRnm = vec3(baseTN.xy, baseTN.z + 1.0);
          vec3 uRnm = vec3(-dt.xy, dt.z);
          baseTN = normalize(tRnm * dot(tRnm, uRnm) / max(tRnm.z, 0.001) - uRnm);
        }
      }
      N = normalize(tangentToWorld * baseTN);
    }
  }
  vec3 V = viewDirFrag;
  // Kaplanyan geometric specular anti-aliasing suppresses firefly sparkle on dense edges/bevels
  vec3 dNdx = dFdx(N);
  vec3 dNdy = dFdy(N);
  float normalVar = max(dot(dNdx, dNdx), dot(dNdy, dNdy));
  float kernelRough2 = min(2.0 * normalVar, 0.16);
  roughness = clamp(sqrt(roughness * roughness + kernelRough2), 0.04, 1.0);
  // Smooth 3D world-space micro-normal & aggregate porosity grain on close-up surfaces
  float surfCamDist = length(uCameraPosition - vWorldPosition);
  if (surfCamDist < 22.0 && uSubsurface < 0.05) {
    if (uRoughness > 0.4 && metalness < 0.28) {
      vec3 pScale = vWorldPosition * 28.0;
      float nC = microNoise3(pScale);
      float fade = 1.0 - smoothstep(2.5, 22.0, surfCamDist);
      float epsN = 0.22;
      vec3 grad3 = vec3(
        microNoise3(pScale + vec3(epsN, 0.0, 0.0)) - nC,
        microNoise3(pScale + vec3(0.0, epsN, 0.0)) - nC,
        microNoise3(pScale + vec3(0.0, 0.0, epsN)) - nC
      );
      vec3 surfGrad = grad3 - N * dot(grad3, N);
      N = normalize(N - surfGrad * (0.28 * fade));
      float deltaM = nC - 0.5;
      baseColor *= 1.0 + deltaM * 0.065 * fade;
      roughness = clamp(roughness + deltaM * 0.045 * fade, 0.04, 1.0);
    } else if (metalness >= 0.45 && surfCamDist < 3.2) {
      float mGrain = microNoise3(vWorldPosition * 72.0) - 0.5;
      float closeFade = 1.0 - smoothstep(0.6, 3.2, surfCamDist);
      roughness = clamp(roughness + mGrain * 0.03 * closeFade, 0.04, 1.0);
    }
  }
  // Global Weather & Dynamic Surface Response: Rain Puddles, Animated Drop Ripples & Snow Accumulation
  float effWet = clamp(max(uMaterialWetness, uWeatherWetness), 0.0, 1.0);
  float upMask = smoothstep(0.58, 0.94, N.y);
  if (effWet > 0.001 && uSubsurface < 0.08 && uAlphaMode == 0) {
    float puddleField = microNoise3(vec3(vWorldPosition.xz * 0.24, 1.7));
    float puddle = smoothstep(0.88 - effWet * 0.52, 1.02 - effWet * 0.52, puddleField) * upMask * (1.0 - metalness * 0.7);
    float dampFactor = effWet * (1.0 - metalness * 0.5);
    baseColor *= mix(1.0, 0.55, dampFactor * (0.45 + 0.55 * puddle));
    roughness = clamp(mix(roughness * mix(1.0, 0.62, dampFactor), 0.055, puddle), 0.04, 1.0);
    if (puddle > 0.02) {
      vec3 waterN = vec3(0.0, 1.0, 0.0);
      if (uWeatherWetness > 0.2) {
        vec2 rp = vWorldPosition.xz * 1.45;
        vec2 cell = floor(rp);
        vec2 fCell = fract(rp) - 0.5;
        float phase = fract(uWeatherTime * 0.85 + microNoise3(vec3(cell, 4.2)));
        float rDist = length(fCell);
        float ring = sin((rDist - phase * 0.65) * 38.0) * exp(-rDist * 5.0) * sin(phase * 3.14159);
        vec2 ringGrad = normalize(fCell + vec2(1e-4)) * ring * 0.12 * uWeatherWetness;
        waterN = normalize(vec3(-ringGrad.x, 1.0, -ringGrad.y));
      }
      N = normalize(mix(N, waterN, puddle * 0.88));
    }
  }
  if (uWeatherSnow > 0.001 && uSubsurface < 0.15 && uAlphaMode == 0) {
    float snowNoise = microNoise3(vec3(vWorldPosition.xz * 0.55, 9.3));
    float snowCover = smoothstep(0.75 - uWeatherSnow * 0.68, 0.92 - uWeatherSnow * 0.68, upMask * (0.65 + 0.35 * snowNoise)) * uWeatherSnow;
    baseColor = mix(baseColor, vec3(0.84, 0.88, 0.96), snowCover);
    roughness = mix(roughness, 0.68, snowCover);
    metalness = mix(metalness, 0.0, snowCover);
    N = normalize(mix(N, vec3(0.0, 1.0, 0.0), snowCover * 0.45));
  }
  float shadowVisibility = getShadowVisibility(N);
  vec3 hemisphere = mix(uGroundColor, uAmbient, N.y * 0.5 + 0.5);
  vec3 color;
  if (uMaterialModel == 0) {
    color = baseColor;
  } else if (uMaterialModel == 1) {
    color = baseColor * hemisphere;
    for (int i = 0; i < 4; i++) {
      if (i >= uDirectionalCount) break;
      float visibility = i == uShadowDirectionalIndex ? shadowVisibility : 1.0;
      float diffuse = max(dot(N, normalize(uDirectionalDirection[i])), 0.0);
      color += baseColor * uDirectionalColor[i] * diffuse * visibility;
    }
    for (int i = 0; i < 12; i++) {
      if (i >= uPointCount) break;
      vec3 delta = uPointPosition[i] - vWorldPosition;
      float distanceToLight = length(delta);
      vec3 L = delta / max(distanceToLight, 0.0001);
      color += baseColor * uPointColor[i] * pointAttenuation(distanceToLight, uPointRange[i]) *
        max(dot(N, L), 0.0);
    }
    for (int i = 0; i < 8; i++) {
      if (i >= uSpotCount) break;
      vec3 delta = uSpotPosition[i] - vWorldPosition;
      float distanceToLight = length(delta);
      vec3 L = delta / max(distanceToLight, 0.0001);
      float cone = getSpotFactor(
        uSpotPosition[i], uSpotDirection[i], vWorldPosition, uSpotInnerCosine[i], uSpotOuterCosine[i]
      );
      color += baseColor * uSpotColor[i] * pointAttenuation(distanceToLight, uSpotRange[i]) *
        cone * max(dot(N, L), 0.0);
    }
  } else if (uMaterialModel == 3) {
    float bands = max(uToonBands, 2.0);
    float lightAccum = 0.0;
    vec3 lightColorAccum = vec3(0.0);
    vec3 specAccum = vec3(0.0);
    vec3 specCol = pow(max(uToonSpecularColor, vec3(0.0)), vec3(2.2));
    float specS = clamp(uToonSpecularSize, 0.0, 1.0);
    float specSoft = max(uToonSpecularSoftness, 0.01);

    for (int i = 0; i < 4; i++) {
      if (i >= uDirectionalCount) break;
      vec3 L = normalize(uDirectionalDirection[i]);
      float visibility = i == uShadowDirectionalIndex ? shadowVisibility : 1.0;
      float rawNDL = dot(N, L);
      if (uToonStyle == 2) {
        // Skin mode gently lifts harsh self-shadow wrap while keeping clear sunlit silhouette
        rawNDL = mix(rawNDL, rawNDL * 0.68 + 0.32, 0.38);
      }
      float nDotL = clamp((rawNDL * 0.5 + 0.5 - (uToonShadowThreshold - 0.5)) * 1.15, 0.0, 1.0) * mix(0.25, 1.0, visibility);
      lightAccum = max(lightAccum, nDotL);
      lightColorAccum += uDirectionalColor[i] * nDotL;

      if (specS > 0.005) {
        vec3 H = normalize(L + V);
        if (uToonStyle == 1) {
          // Anime Kajiya-Kay dual angel-ring hair specular
          vec3 b1 = normalize(bitangent + N * uToonHairShift);
          float dotB1 = dot(b1, H);
          float sinB1 = sqrt(max(0.0, 1.0 - dotB1 * dotB1));
          float ring1 = smoothstep(clamp(0.95 - specS * 0.36, 0.35, 0.97), 0.99, sinB1);
          vec3 b2 = normalize(bitangent + N * (uToonHairShift - 0.18));
          float dotB2 = dot(b2, H);
          float sinB2 = sqrt(max(0.0, 1.0 - dotB2 * dotB2));
          float ring2 = smoothstep(0.84, 0.985, sinB2) * 0.45;
          specAccum += uDirectionalColor[i] * specCol * (ring1 + ring2) * visibility * smoothstep(-0.1, 0.3, rawNDL);
        } else if (uToonStyle == 3) {
          // Dual anime eye catchlights + lower iris glow
          float specA = smoothstep(1.0 - clamp(specS * 0.22, 0.01, 0.25), 0.998, max(dot(N, H), 0.0));
          vec3 offH = normalize(H + vec3(-0.18, 0.24, 0.0));
          float specB = smoothstep(0.986, 0.999, max(dot(N, offH), 0.0)) * 0.85;
          specAccum += uDirectionalColor[i] * specCol * (specA * 1.45 + specB) * visibility;
        } else if (uToonStyle != 2) {
          float thresh = 1.0 - specS * 0.28;
          float celSpec = smoothstep(thresh, thresh + specSoft, max(dot(N, H), 0.0));
          float metalMult = uToonStyle == 5 ? 1.55 : uToonStyle == 6 ? 0.45 : 0.95;
          specAccum += uDirectionalColor[i] * specCol * (celSpec * metalMult) * visibility * smoothstep(0.0, 0.2, nDotL);
        }
      }
    }
    for (int i = 0; i < 12; i++) {
      if (i >= uPointCount) break;
      vec3 delta = uPointPosition[i] - vWorldPosition;
      float d = length(delta);
      vec3 L = delta / max(d, 0.0001);
      float atten = pointAttenuation(d, uPointRange[i]);
      float nDotL = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0) * atten;
      lightAccum = max(lightAccum, nDotL);
      lightColorAccum += uPointColor[i] * nDotL;
    }
    for (int i = 0; i < 8; i++) {
      if (i >= uSpotCount) break;
      vec3 delta = uSpotPosition[i] - vWorldPosition;
      float d = length(delta);
      vec3 L = delta / max(d, 0.0001);
      float cone = getSpotFactor(
        uSpotPosition[i], uSpotDirection[i], vWorldPosition, uSpotInnerCosine[i], uSpotOuterCosine[i]
      );
      float nDotL = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0) * pointAttenuation(d, uSpotRange[i]) * cone;
      lightAccum = max(lightAccum, nDotL);
      lightColorAccum += uSpotColor[i] * nDotL;
    }

    float painterMod = 0.0;
    if (uToonPainterlyStrength > 0.001) {
      float dab = sin(vWorldPosition.x * 6.8 + vWorldPosition.z * 5.2) * cos(vWorldPosition.y * 6.1 - vWorldPosition.x * 3.7);
      float stroke = microNoise3(vWorldPosition * 2.8) * 2.0 - 1.0;
      painterMod = (dab * 0.45 + stroke * 0.55) * uToonPainterlyStrength;
      lightAccum = clamp(lightAccum + painterMod * 0.14, 0.0, 1.0);
    }

    float stepIndex = lightAccum * (bands - 0.001);
    float bandFloor = floor(stepIndex);
    float soft = max(uToonRampSoftness, 0.01);
    float bandBlend = smoothstep(1.0 - clamp(soft * 2.5, 0.02, 0.95), 1.0, fract(stepIndex));
    float quantized = clamp((bandFloor + bandBlend) / (bands - 1.0), 0.0, 1.0);
    vec3 shadowCol = pow(max(uToonShadowTint, vec3(0.0)), vec3(2.2));
    vec3 keyHighlightTint = mix(vec3(1.0), vec3(1.06, 1.01, 0.94), clamp(uToonWarmKeyBias, 0.0, 1.0));
    vec3 litTint = mix(shadowCol, keyHighlightTint, quantized);
    if (uToonStyle == 2) {
      // Subtle warm peach cheek scatter near terminator
      float terminator = exp(-pow((lightAccum - 0.48) * 5.0, 2.0));
      litTint += vec3(0.24, 0.06, 0.04) * terminator;
    }
    vec3 sssGlow = vec3(0.0);
    if (uToonSubsurface > 0.001 && uDirectionalCount > 0) {
      vec3 keyL = normalize(uDirectionalDirection[0]);
      float backScatter = pow(clamp(dot(V, -keyL + N * 0.35), 0.0, 1.0), 2.2);
      float wrapFill = clamp(dot(N, keyL) * 0.35 + 0.65, 0.0, 1.0);
      vec3 sssLinear = pow(max(uToonSubsurfaceColor, vec3(0.0)), vec3(2.2));
      sssGlow = baseColor * sssLinear * uDirectionalColor[0] * (backScatter * 0.72 + wrapFill * 0.22) * uToonSubsurface;
    }
    float rawRim = pow(1.0 - max(dot(N, V), 0.0), max(uToonRimPower, 0.1));
    float rim = smoothstep(uToonRimThreshold, min(0.99, uToonRimThreshold + 0.16), rawRim) * uToonRimStrength;
    vec3 rimCol = pow(max(uToonRimColor, vec3(0.0)), vec3(2.2)) * rim * (0.35 + 0.65 * quantized);
    vec3 texturedBase = baseColor * (1.0 + painterMod * 0.08);
    color = texturedBase * (hemisphere * 0.72 + litTint + lightColorAccum * 0.34) * mix(1.0, ao, 0.4) + sssGlow + specAccum + rimCol + pow(max(uEmissive, vec3(0.0)), vec3(2.2));
    float camDist = length(uCameraPosition - vWorldPosition);
    if (uToonDistanceTintStrength > 0.001) {
      float distT = clamp((camDist - uToonDistanceTintRange.x) / max(uToonDistanceTintRange.y - uToonDistanceTintRange.x, 1.0), 0.0, 1.0);
      float smoothDist = distT * distT * (3.0 - 2.0 * distT) * uToonDistanceTintStrength;
      vec3 distTintLin = pow(max(uToonDistanceTintColor, vec3(0.0)), vec3(2.2));
      color = mix(color, distTintLin, smoothDist);
    }
    color = applyAerialFog(color, camDist, mix(max(uGroundColor, vec3(0.03)), max(uAmbient, vec3(0.08)), 0.6));
  } else {
    color = baseColor * hemisphere * (1.0 - metalness) * ao + pow(max(uEmissive, vec3(0.0)), vec3(2.2));
    float cavityDirect = mix(1.0, ao, 0.35);
    vec3 subCol = pow(max(uSubsurfaceColor, vec3(0.0)), vec3(2.2));
    for (int i = 0; i < 4; i++) {
      if (i >= uDirectionalCount) break;
      float visibility = i == uShadowDirectionalIndex ? shadowVisibility : 1.0;
      vec3 L = normalize(uDirectionalDirection[i]);
      vec3 rad = uDirectionalColor[i] * visibility;
      color += evaluatePhysical(N, tangent, bitangent, V, L, rad, baseColor, roughness, metalness) * cavityDirect;
      if (uSubsurface > 0.0) {
        float backLit = pow(max(dot(V, -L), 0.0), 2.5) * 0.45 + max(dot(-N, L) * 0.5 + 0.5, 0.0) * 0.25;
        color += backLit * uSubsurface * subCol * rad * (1.0 - metalness) * baseColor;
      }
      if (uClearcoat > 0.0) {
        vec3 H = normalize(V + L);
        float nDotL = max(dot(N, L), 0.0);
        float nDotV = max(dot(N, V), 0.0);
        float coatR = clamp(uClearcoatRoughness, 0.04, 1.0);
        float D = distributionGGX(N, H, coatR);
        float G = geometrySchlickGGX(nDotV, coatR) * geometrySchlickGGX(nDotL, coatR);
        vec3 F = fresnelSchlick(max(dot(H, V), 0.0), vec3(0.04));
        color += ((D * G * F) / max(4.0 * nDotV * nDotL, 0.001)) * uClearcoat * rad * nDotL;
      }
    }
    for (int i = 0; i < 12; i++) {
      if (i >= uPointCount) break;
      vec3 delta = uPointPosition[i] - vWorldPosition;
      float distanceToLight = length(delta);
      vec3 L = delta / max(distanceToLight, 0.0001);
      color += evaluatePhysical(
        N,
        tangent,
        bitangent,
        V,
        L,
        uPointColor[i] * pointAttenuation(distanceToLight, uPointRange[i]),
        baseColor,
        roughness,
        metalness
      ) * cavityDirect;
    }
    for (int i = 0; i < 8; i++) {
      if (i >= uSpotCount) break;
      vec3 delta = uSpotPosition[i] - vWorldPosition;
      float distanceToLight = length(delta);
      vec3 L = delta / max(distanceToLight, 0.0001);
      float cone = getSpotFactor(
        uSpotPosition[i], uSpotDirection[i], vWorldPosition, uSpotInnerCosine[i], uSpotOuterCosine[i]
      );
      color += evaluatePhysical(
        N,
        tangent,
        bitangent,
        V,
        L,
        uSpotColor[i] * pointAttenuation(distanceToLight, uSpotRange[i]) * cone,
        baseColor,
        roughness,
        metalness
      ) * cavityDirect;
    }
    // Analytic Sky-Ground IBL Environment Reflection, Sheen Grazing & Clearcoat Reflection
    vec3 R = reflect(-V, N);
    float nDotV = max(dot(N, V), 0.0);
    vec3 envSky = max(uAmbient, vec3(0.08));
    vec3 envGround = max(uGroundColor, vec3(0.03));
    vec3 envHorizon = mix(envGround, envSky, 0.72) * 1.15;
    float reflFactor = smoothstep(-0.3, 0.55, R.y);
    vec3 envSample = mix(envGround, mix(envHorizon, envSky, smoothstep(0.0, 0.65, max(R.y, 0.0))), reflFactor);
    if (uHasEnvMap) {
      float phi = atan(R.z, R.x);
      float theta = asin(clamp(R.y, -1.0, 1.0));
      vec2 envUv = vec2(phi * 0.15915494 + 0.5, theta * 0.31830988 + 0.5);
      float envLod = clamp(roughness * roughness * max(uEnvMaxLod, 0.0), 0.0, max(uEnvMaxLod, 0.0));
      vec3 hdrSample = uEnvMaxLod > 0.01
        ? textureLod(uEnvironmentMap, envUv, envLod).rgb * uEnvironmentIntensity
        : texture(uEnvironmentMap, envUv).rgb * uEnvironmentIntensity;
      envSample = uEnvMaxLod > 0.01
        ? hdrSample
        : mix(hdrSample, envHorizon, clamp(roughness * 0.72, 0.0, 0.85));
      if (uEnvMaxLod > 0.5) {
        float nPhi = atan(N.z, N.x);
        float nTheta = asin(clamp(N.y, -1.0, 1.0));
        vec2 nUv = vec2(nPhi * 0.15915494 + 0.5, nTheta * 0.31830988 + 0.5);
        vec3 diffuseIrr = textureLod(uEnvironmentMap, nUv, max(uEnvMaxLod - 0.5, 0.0)).rgb * uEnvironmentIntensity;
        color += baseColor * diffuseIrr * (1.0 - metalness) * ao * 0.32;
      }
    }
    if (uDirectionalCount > 0) {
      vec3 sunDirEnv = normalize(uDirectionalDirection[0]);
      float sunSpot = pow(max(dot(R, sunDirEnv), 0.0), mix(96.0, 6.0, roughness));
      envSample += uDirectionalColor[0] * sunSpot * 0.16 * (1.0 - roughness * 0.75);
    }
    float dielF0 = pow((uIor - 1.0) / max(uIor + 1.0, 1.0), 2.0);
    vec3 F0 = mix(vec3(dielF0 * uSpecularIntensity), baseColor, metalness);
    if (uIridescence > 0.001) {
      F0 *= iridescenceTint(nDotV, uIridescence);
    }
    vec3 envFresnel = F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(1.0 - nDotV, 5.0);
    float envGloss = pow(clamp(1.0 - roughness * 0.85, 0.08, 1.0), 1.35);
    color += envSample * envFresnel * envGloss * ao;
    if (uTransmission > 0.001 && metalness < 0.5) {
      color = mix(color, envSample * baseColor + envSample * envFresnel, uTransmission * (1.0 - metalness) * 0.58);
    }
    if (uSheen > 0.001) {
      float sheenGrazing = pow(1.0 - nDotV, mix(3.5, 1.4, uSheenRoughness));
      vec3 sheenLinear = pow(max(uSheenColor, vec3(0.0)), vec3(2.2));
      color += envSample * sheenLinear * sheenGrazing * uSheen * 0.45 * ao;
    }
    if (uClearcoat > 0.0) {
      float coatFresnel = 0.04 + 0.96 * pow(1.0 - nDotV, 5.0);
      float coatGloss = (1.0 - uClearcoatRoughness * 0.75);
      color += envSample * coatFresnel * uClearcoat * coatGloss * 1.25 * ao;
    }

    // Exponential scene distance fog + directional sky aerial perspective
    color = applyAerialFog(color, length(uCameraPosition - vWorldPosition), envHorizon);

    // Backbuffer ACES Filmic Tone Mapping (skipped when writing linear HDR to RGBA16F target)
    if (!uLinearHdrOutput) {
      color = clamp((color * (2.51 * color + 0.03)) / (color * (2.43 * color + 0.59) + 0.14), 0.0, 1.0);
    }
  }
  float outputAlpha = uAlphaMode == 2 ? alpha : 1.0;
  vec3 encoded = uLinearHdrOutput ? max(color, vec3(0.0)) : pow(max(color, vec3(0.0)), vec3(1.0 / 2.2));
  outColor = vec4(encoded, outputAlpha);
}`;

const depthVertexShaderSource = `#version 300 es
in vec3 aPosition;
in vec2 aUV;
in vec4 aInstanceCol0;
in vec4 aInstanceCol1;
in vec4 aInstanceCol2;
in vec4 aInstanceCol3;
in vec4 aSkinIndices;
in vec4 aSkinWeights;
in vec3 aMorphDelta0;
in vec3 aMorphDelta1;
in vec3 aMorphDelta2;
in vec3 aMorphDelta3;
uniform mat4 uModel;
uniform mat4 uLightViewProjection;
uniform bool uInstanced;
uniform bool uSkinned;
uniform mat4 uBoneMatrices[64];
uniform vec4 uMorphWeights;
out vec2 vUV;
void main() {
  vec3 morphedPos = aPosition
    + aMorphDelta0 * uMorphWeights.x
    + aMorphDelta1 * uMorphWeights.y
    + aMorphDelta2 * uMorphWeights.z
    + aMorphDelta3 * uMorphWeights.w;
  vec4 localPos = vec4(morphedPos, 1.0);
  if (uSkinned) {
    ivec4 bi = clamp(ivec4(aSkinIndices + 0.5), ivec4(0), ivec4(63));
    mat4 skinMat =
      uBoneMatrices[bi.x] * aSkinWeights.x +
      uBoneMatrices[bi.y] * aSkinWeights.y +
      uBoneMatrices[bi.z] * aSkinWeights.z +
      uBoneMatrices[bi.w] * aSkinWeights.w;
    localPos = skinMat * localPos;
  }
  mat4 instMat = mat4(aInstanceCol0, aInstanceCol1, aInstanceCol2, aInstanceCol3);
  mat4 modelMat = uInstanced ? (uModel * instMat) : uModel;
  vUV = aUV;
  gl_Position = uLightViewProjection * modelMat * localPos;
}`;

const depthFragmentShaderSource = `#version 300 es
precision highp float;
in vec2 vUV;
uniform bool uHasBaseMap;
uniform sampler2D uBaseMap;
uniform int uAlphaMode;
uniform float uOpacity;
uniform float uAlphaTest;
void main() {
  if (uAlphaMode != 0) {
    float alpha = (uHasBaseMap ? texture(uBaseMap, vUV).a : 1.0) * uOpacity;
    if (alpha < uAlphaTest) discard;
  }
}`;

const outlineVertexShaderSource = `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec4 aInstanceCol0;
in vec4 aInstanceCol1;
in vec4 aInstanceCol2;
in vec4 aInstanceCol3;
uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform vec3 uCameraPosition;
uniform float uOutlineWidth;
uniform bool uInstanced;
void main() {
  mat4 instMat = mat4(aInstanceCol0, aInstanceCol1, aInstanceCol2, aInstanceCol3);
  mat4 modelMat = uInstanced ? (uModel * instMat) : uModel;
  vec4 wp = modelMat * vec4(aPosition, 1.0);
  vec3 wn = normalize(mat3(modelMat) * aNormal);
  float dist = length(uCameraPosition - wp.xyz);
  float distScale = clamp(dist * 0.14, 0.28, 3.0);
  wp.xyz += wn * (uOutlineWidth * 0.0045 * distScale);
  gl_Position = uViewProjection * wp;
}`;

const outlineFragmentShaderSource = `#version 300 es
precision highp float;
uniform vec3 uOutlineColor;
uniform bool uLinearHdrOutput;
out vec4 outColor;
void main() {
  vec3 col = pow(max(uOutlineColor, vec3(0.0)), vec3(2.2));
  if (!uLinearHdrOutput) {
    col = clamp((col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14), 0.0, 1.0);
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
  }
  outColor = vec4(max(col, vec3(0.0)), 1.0);
}`;

const SKY_ATMOSPHERE_GLSL = `#version 300 es
precision highp float;
in vec2 vUV;
uniform mat4 uInvViewProjection;
uniform vec3 uCameraPosition;
uniform vec3 uBgColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform vec3 uSunDirection;
uniform vec3 uSunColor;
uniform float uHasSun;
uniform float uLinearHdrOutput;
uniform float uRayleighScale;
uniform float uMieScale;
uniform float uMieG;
uniform float uTurbidity;
uniform float uCloudCoverage;
uniform float uCloudDensity;
uniform vec2 uCloudWind;
uniform float uSunDiskIntensity;
out vec4 outColor;
float skyHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}
float skyNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), f.x),
    mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
void main() {
  vec4 ndcFar = vec4(vUV * 2.0 - 1.0, 1.0, 1.0);
  vec4 worldFar = uInvViewProjection * ndcFar;
  vec3 dir = normalize(worldFar.xyz / max(abs(worldFar.w), 1e-5) - uCameraPosition);
  vec3 bgLin = pow(max(uBgColor, vec3(0.01)), vec3(2.2));
  vec3 sunDir = normalize(uSunDirection);
  float sunCos = max(dot(dir, sunDir), 0.0);
  float rayleighPhase = 0.0596831 * (1.0 + sunCos * sunCos);
  vec3 zenith = mix(bgLin * 0.72, max(uSkyColor, vec3(0.05)) * vec3(0.75, 0.92, 1.18), 0.42 * max(uRayleighScale, 0.1));
  vec3 horizon = mix(bgLin * 1.18, max(uGroundColor, vec3(0.08)) + vec3(0.18, 0.22, 0.27), 0.30);
  float zenithCurve = pow(clamp(dir.y, 0.0, 1.0), 0.48);
  float horizonGlow = exp(-abs(dir.y) * max(3.5, 9.2 - uTurbidity));
  vec3 rayleighScatter = mix(horizon, zenith, zenithCurve) * (0.78 + 0.22 * rayleighPhase * 4.2);
  vec3 sky = dir.y >= 0.0
    ? rayleighScatter
    : mix(horizon, mix(bgLin * 0.42, max(uGroundColor, vec3(0.03)), 0.52), smoothstep(0.0, -0.35, dir.y));

  if (uHasSun > 0.5) {
    float g = clamp(uMieG, 0.15, 0.92);
    float g2 = g * g;
    float miePhase = (1.0 - g2) / (12.56637 * pow(max(1.0 + g2 - 2.0 * g * sunCos, 0.015), 1.5));
    float horizonExtinct = exp(-max(dir.y, 0.0) * 2.6);
    sky += uSunColor * (miePhase * 0.14 * uMieScale * (0.4 + uTurbidity * 0.14) + horizonExtinct * 0.06 * uMieScale);
  }

  if (dir.y > 0.02 && uCloudDensity > 0.005) {
    vec2 cloudUv = (dir.xz / max(dir.y + 0.16, 0.16)) * 0.42 + uCloudWind;
    float c1 = skyNoise(cloudUv * 2.1);
    float c2 = skyNoise(cloudUv * 4.5 + vec2(3.7, 1.9)) * 0.55;
    float c3 = skyNoise(cloudUv * 9.8 + vec2(7.1, 5.2)) * 0.25;
    float cloudRaw = c1 * 0.58 + c2 * 0.30 + c3 * 0.12;
    float threshold = clamp(1.0 - uCloudCoverage, 0.08, 0.96);
    float cloudMask = smoothstep(threshold, threshold + 0.28, cloudRaw) * smoothstep(0.02, 0.26, dir.y);
    float silverLining = uHasSun > 0.5 ? (pow(sunCos, 6.0) * 0.55 + 0.15) : 0.1;
    vec3 cloudLit = zenith * 0.55 + max(uSunColor, vec3(0.32)) * (0.28 + silverLining) + vec3(0.14);
    sky = mix(sky, cloudLit, clamp(cloudMask * uCloudDensity * 0.72, 0.0, 0.85));
  }

  sky += bgLin * 0.16 * horizonGlow;
  if (uHasSun > 0.5) {
    sky += uSunColor * (pow(sunCos, 16.0) * 0.14 + pow(sunCos, 240.0) * 0.65 + smoothstep(0.9993, 0.99988, sunCos) * uSunDiskIntensity);
  }
  if (uLinearHdrOutput < 0.5) {
    sky = clamp((sky * (2.51 * sky + 0.03)) / (sky * (2.43 * sky + 0.59) + 0.14), 0.0, 1.0);
    sky = pow(max(sky, vec3(0.0)), vec3(1.0 / 2.2));
  }
  outColor = vec4(max(sky, vec3(0.0)), 1.0);
}`;

export class WebGL2Renderer implements Renderer<WebGLSurface> {
  readonly backend = 'webgl2' as const;
  capabilities: RendererCapabilities | null = null;
  readonly info = {
    drawCalls: 0,
    triangles: 0,
    culledMeshes: 0,
    instancedDrawCalls: 0,
    customProgramDraws: 0,
    textures: 0,
    geometries: 0,
    customPrograms: 0,
    activePointLights: 0,
    activeSpotLights: 0,
    culledLights: 0,
  };
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private depthProgram: WebGLProgram | null = null;
  private outlineProgram: WebGLProgram | null = null;
  private readonly resources = new Map<BufferGeometry, GeometryResource>();
  private readonly instancedResources = new Map<InstancedMesh, InstancedResource>();
  private readonly instancedBounds = new WeakMap<InstancedMesh, InstancedBoundsCache>();
  private readonly textureResources = new Map<TextureUploadSource2D, TextureResource>();
  private readonly renderTargetResources = new Map<RenderTarget2D, RenderTargetResource>();
  private currentRenderTarget: RenderTarget2D | null = null;
  private shadowTarget: RenderTarget2D | null = null;
  private readonly viewProjection = new Matrix4();
  private readonly viewMatrix = new Matrix4();
  private readonly lightViewProjection = new Matrix4();
  private readonly lightProjection = new Matrix4();
  private readonly lightView = new Matrix4();
  private readonly cameraInverseViewProjection = new Matrix4();
  private readonly shadowMatrices = Array.from({ length: 4 }, () => new Matrix4());
  private readonly shadowMatrixData = new Float32Array(64);
  private readonly cascadeSplits = new Float32Array(4);
  private readonly customShaderCache = new Map<
    string,
    {
      program: WebGLProgram;
      uniforms: Map<string, WebGLUniformLocation | null>;
      vaos: WeakMap<BufferGeometry, { vao: WebGLVertexArrayObject; version: number }>;
      allVaos: WebGLVertexArrayObject[];
    }
  >();
  private readonly activeCameraPos = new Float32Array(3);
  private activeLinearHdr = 0;
  private readonly cascadeRects = new Float32Array(16);
  private readonly cameraNearCorners = Array.from({ length: 4 }, () => new Vector3());
  private readonly cameraFarCorners = Array.from({ length: 4 }, () => new Vector3());
  private readonly cascadeCorners = Array.from({ length: 8 }, () => new Vector3());
  private readonly lightSpacePoint = new Vector3();
  private readonly cascadeCenter = new Vector3();
  private readonly cascadeRay = new Vector3();
  private shadowCascadeCount = 1;
  private readonly normalMatrix = new Matrix3();
  private readonly shadowCamera = new SceneNode();
  private readonly shadowBounds = new Box3();
  private readonly shadowCenter = new Vector3();
  private readonly shadowExtent = new Vector3();
  private readonly shadowPoint = new Vector3();
  private readonly matrix4Scratch = new Float32Array(16);
  private readonly matrix3Scratch = new Float32Array(9);
  private readonly colorScratch = new Float32Array(3);
  private readonly lightDirectionScratch = new Vector3();
  private readonly lighting: Lighting = {
    ambient: new Float32Array(3),
    ground: new Float32Array(3),
    directions: new Float32Array(12),
    directionalColors: new Float32Array(12),
    directionalCount: 0,
    shadowDirectionalIndex: 0,
    pointPositions: new Float32Array(MAX_POINT_LIGHTS * 3),
    pointColors: new Float32Array(MAX_POINT_LIGHTS * 3),
    pointRanges: new Float32Array(MAX_POINT_LIGHTS),
    pointCount: 0,
    spotPositions: new Float32Array(MAX_SPOT_LIGHTS * 3),
    spotColors: new Float32Array(MAX_SPOT_LIGHTS * 3),
    spotRanges: new Float32Array(MAX_SPOT_LIGHTS),
    spotDirections: new Float32Array(MAX_SPOT_LIGHTS * 3),
    spotInnerCosines: new Float32Array(MAX_SPOT_LIGHTS),
    spotOuterCosines: new Float32Array(MAX_SPOT_LIGHTS),
    spotCount: 0,
    shadowLight: null,
  };
  private readonly activeProbes: ReflectionProbe[] = [];
  private activeSceneEnvTexture: WebGLTexture | null = null;
  private activeSceneEnvMaxLod = 0;
  private activeSceneEnvIntensity = 1;
  private readonly uniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly depthUniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly outlineUniforms = new Map<string, WebGLUniformLocation | null>();
  private readonly frustum = new Frustum();
  private readonly worldSphere = new Sphere();
  private surface: WebGLSurface | null = null;
  private lost = false;
  private supportsHalfFloatColorBuffer = false;
  private anisotropicExt: EXT_texture_filter_anisotropic | null = null;
  private maxAnisotropy = 1;
  private lastShadowFrameActive = false;
  private readonly screenPasses = new ScreenPassRunner();
  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    this.lost = true;
  };
  private readonly onContextRestored = (): void => {
    this.lost = true;
  };

  constructor(private readonly options: { antialias?: boolean } = {}) {}

  initialize(surface: WebGLSurface): void {
    if (this.gl) throw new Error('WebGL2Renderer is already initialized.');
    const gl = surface.getContext('webgl2', {
      antialias: this.options.antialias ?? true,
      alpha: false,
      depth: true,
    });
    if (!gl) {
      throw new Error('WebGL2 is unavailable on this surface. This renderer does not automatically switch backends.');
    }
    this.surface = surface;
    this.gl = gl;
    this.lost = false;
    surface.addEventListener('webglcontextlost', this.onContextLost);
    surface.addEventListener('webglcontextrestored', this.onContextRestored);
    let program: WebGLProgram | null = null;
    let depthProgram: WebGLProgram | null = null;
    let outlineProgram: WebGLProgram | null = null;
    try {
      program = this.createProgram(gl);
      this.program = program;
      depthProgram = this.createProgram(gl, depthVertexShaderSource, depthFragmentShaderSource);
      this.depthProgram = depthProgram;
      outlineProgram = this.createProgram(gl, outlineVertexShaderSource, outlineFragmentShaderSource);
      this.outlineProgram = outlineProgram;
      this.supportsHalfFloatColorBuffer = Boolean(
        gl.getExtension('EXT_color_buffer_half_float') ?? gl.getExtension('EXT_color_buffer_float'),
      );
      this.anisotropicExt =
        gl.getExtension('EXT_texture_filter_anisotropic') ??
        gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ??
        gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      this.maxAnisotropy = this.anisotropicExt
        ? Math.max(1, Math.min(16, Number(gl.getParameter(this.anisotropicExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || 1))
        : 1;
      this.capabilities = {
        backend: 'webgl2',
        maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
        maxVertexAttributes: gl.getParameter(gl.MAX_VERTEX_ATTRIBS) as number,
        maxSamples: gl.getParameter(gl.MAX_SAMPLES) as number,
        instancing: true,
        hdrRenderTargets: this.supportsHalfFloatColorBuffer,
        maxAnisotropy: this.maxAnisotropy,
      };
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
    } catch (error) {
      if (program) gl.deleteProgram(program);
      if (depthProgram) gl.deleteProgram(depthProgram);
      if (outlineProgram) gl.deleteProgram(outlineProgram);
      surface.removeEventListener('webglcontextlost', this.onContextLost);
      surface.removeEventListener('webglcontextrestored', this.onContextRestored);
      this.gl = null;
      this.surface = null;
      this.program = null;
      this.depthProgram = null;
      this.outlineProgram = null;
      this.capabilities = null;
      throw error;
    }
  }

  createRenderTarget(width: number, height: number, options: RenderTarget2DOptions = {}): RenderTarget2D {
    const gl = this.requireContext();
    const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    if (width > maxSize || height > maxSize) {
      throw new RangeError(`Render target dimensions cannot exceed the WebGL2 limit of ${maxSize}.`);
    }
    const target = new RenderTarget2D(width, height, options);
    this.getRenderTargetResource(gl, target);
    return target;
  }

  setRenderTarget(target: RenderTarget2D | null): void {
    if (target === null) {
      this.currentRenderTarget = null;
      return;
    }
    if (target.disposed || !this.renderTargetResources.has(target)) {
      throw new Error('Render targets must be active and created by this renderer.');
    }
    this.currentRenderTarget = target;
  }

  renderScreenPass(options: ScreenPassOptions): void {
    const gl = this.requireContext();
    const surface = this.surface!;
    const resolveTarget = (t: RenderTarget2D | null | undefined, label: string): RenderTargetResource | null => {
      if (!t) return null;
      const res = this.renderTargetResources.get(t);
      if (!res || t.disposed) {
        throw new Error(`renderScreenPass ${label} must be active and created by this renderer.`);
      }
      return res;
    };
    const inputRes = resolveTarget(options.inputTarget, 'inputTarget');
    const outputRes = resolveTarget(options.outputTarget, 'outputTarget');
    const depthRes = resolveTarget(options.depthTarget, 'depthTarget');
    const secondaryRes = resolveTarget(options.secondaryTarget, 'secondaryTarget');
    const shadowRes = resolveTarget(options.shadowTarget, 'shadowTarget');
    this.screenPasses.run(
      gl,
      (vs, fs) => this.createProgram(gl, vs, fs),
      options,
      inputRes,
      outputRes,
      depthRes,
      secondaryRes,
      surface.width,
      surface.height,
      shadowRes,
    );
  }

  getActiveShadowState(): RendererShadowState | null {
    if (
      !this.lastShadowFrameActive ||
      !this.shadowTarget ||
      this.shadowTarget.disposed ||
      !this.lighting.shadowLight
    ) {
      return null;
    }
    const dirIdx = this.lighting.shadowDirectionalIndex * 3;
    return {
      shadowTarget: this.shadowTarget,
      cascadeMatrices: this.shadowMatrixData,
      cascadeSplits: this.cascadeSplits,
      cascadeRects: this.cascadeRects,
      cascadeCount: this.shadowCascadeCount,
      lightDirection: [
        this.lighting.directions[dirIdx] ?? 0.4,
        this.lighting.directions[dirIdx + 1] ?? 0.8,
        this.lighting.directions[dirIdx + 2] ?? 0.4,
      ],
      lightColor: [
        this.lighting.directionalColors[dirIdx] ?? 1,
        this.lighting.directionalColors[dirIdx + 1] ?? 0.95,
        this.lighting.directionalColors[dirIdx + 2] ?? 0.85,
      ],
      bias: this.lighting.shadowLight.shadow.bias,
      shadowDirectionalIndex: this.lighting.shadowDirectionalIndex,
    };
  }

  getRenderTargetTexture(target: RenderTarget2D): WebGLTexture {
    this.requireContext();
    const resource = this.renderTargetResources.get(target);
    if (!resource || target.disposed) throw new Error('Render target is not active in this renderer.');
    if (!resource.colorTexture) throw new Error('This render target has no color attachment.');
    return resource.colorTexture;
  }

  readRenderTargetPixels(target: RenderTarget2D, output = new Uint8Array(target.width * target.height * 4)): Uint8Array {
    const gl = this.requireContext();
    const resource = this.renderTargetResources.get(target);
    if (!resource || target.disposed) throw new Error('Render target is not active in this renderer.');
    if (!resource.colorTexture) throw new Error('This render target has no color attachment.');
    if (!(output instanceof Uint8Array) || output.length !== target.width * target.height * 4) {
      throw new RangeError(`Render target readback requires exactly ${target.width * target.height * 4} bytes.`);
    }
    this.resolveRenderTarget(gl, target, resource);
    gl.bindFramebuffer(gl.FRAMEBUFFER, resource.framebuffer);
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.readPixels(0, 0, target.width, target.height, gl.RGBA, gl.UNSIGNED_BYTE, output);
    const activeResource = this.currentRenderTarget
      ? this.renderTargetResources.get(this.currentRenderTarget)
      : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, activeResource?.framebuffer ?? null);
    return output;
  }

  render(scene: Scene, camera: Camera): void {
    const gl = this.requireContext();
    const surface = this.surface!;
    if (surface.width < 1 || surface.height < 1) return;
    if (this.currentRenderTarget &&
        (!this.renderTargetResources.has(this.currentRenderTarget) || this.currentRenderTarget.disposed)) {
      throw new Error('The active render target is no longer available.');
    }
    scene.updateWorldMatrix(true);
    camera.updateWorldMatrix(true);
    camera.updateProjectionMatrix();
    this.activeProbes.length = 0;
    scene.traverse((node) => {
      if (node instanceof LODGroup && node.autoUpdate && node.visible) {
        node.updateLod(camera);
      } else if (
        node instanceof ReflectionProbe &&
        node.enabled &&
        this.isVisibleInHierarchy(node) &&
        node.environmentMap &&
        !node.environmentMap.disposed
      ) {
        this.activeProbes.push(node);
      }
    });

    this.viewProjection.copy(camera.projectionMatrix).multiply(camera.getViewMatrix(this.viewMatrix));
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    const camElems = camera.worldMatrix.elements;
    this.activeCameraPos[0] = camElems[12]!;
    this.activeCameraPos[1] = camElems[13]!;
    this.activeCameraPos[2] = camElems[14]!;
    this.info.drawCalls = 0;
    this.info.triangles = 0;
    this.info.culledMeshes = 0;
    this.info.instancedDrawCalls = 0;
    this.info.customProgramDraws = 0;
    this.info.activePointLights = 0;
    this.info.activeSpotLights = 0;
    this.info.culledLights = 0;

    const lighting = this.collectLighting(scene);
    let shadowResource: RenderTargetResource | null = null;
    if (lighting.shadowLight?.castShadow) {
      const light = lighting.shadowLight;
      const target = this.getShadowTarget(light.shadow.resolution, light.shadow.cascades);
      this.updateShadowCamera(
        scene,
        light,
        lighting.directions.subarray(lighting.shadowDirectionalIndex * 3, lighting.shadowDirectionalIndex * 3 + 3),
        camera,
      );
      this.renderShadowMap(gl, scene, target, light.shadow.resolution, light.shadow.cascades);
      shadowResource = this.renderTargetResources.get(target) ?? null;
      if (!shadowResource?.depthTexture) throw new Error('Directional shadow map has no depth texture.');
    }
    this.lastShadowFrameActive = Boolean(lighting.shadowLight?.castShadow && shadowResource?.depthTexture);

    const target = this.currentRenderTarget;
    const targetResource = target ? this.renderTargetResources.get(target)! : null;
    const drawFramebuffer = targetResource
      ? (targetResource.msaaFramebuffer ?? targetResource.framebuffer)
      : null;
    const skyOutputResource = targetResource
      ? {
          framebuffer: drawFramebuffer!,
          colorTexture: targetResource.colorTexture,
          depthTexture: targetResource.depthTexture,
        }
      : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawFramebuffer);
    gl.viewport(0, 0, target?.width ?? surface.width, target?.height ?? surface.height);
    const sceneColor = scene.backgroundColor ?? 0x10141d;
    gl.clearColor(((sceneColor >> 16) & 255) / 255, ((sceneColor >> 8) & 255) / 255, (sceneColor & 255) / 255, 1);
    const clearMask = gl.DEPTH_BUFFER_BIT | (!target || target.colorBuffer ? gl.COLOR_BUFFER_BIT : 0);
    gl.clear(clearMask);
    const linearHdr = target?.format === 'rgba16f' && this.supportsHalfFloatColorBuffer ? 1 : 0;
    this.activeLinearHdr = linearHdr;
    if (scene.skyAtmosphere && (!target || target.colorBuffer)) {
      const atm = scene.atmosphere;
      const sunIdx = lighting.shadowDirectionalIndex * 3;
      this.cameraInverseViewProjection.copy(this.viewProjection).invert();
      this.screenPasses.run(
        gl,
        (vs, fs) => this.createProgram(gl, vs, fs),
        {
          fragmentShader: SKY_ATMOSPHERE_GLSL,
          inputTarget: null,
          outputTarget: target,
          uniforms: {
            uInvViewProjection: this.cameraInverseViewProjection.elements,
            uCameraPosition: camera.worldMatrix.elements.subarray(12, 15),
            uBgColor: [((sceneColor >> 16) & 255) / 255, ((sceneColor >> 8) & 255) / 255, (sceneColor & 255) / 255],
            uSkyColor: lighting.ambient,
            uGroundColor: lighting.ground,
            uSunDirection: lighting.directionalCount > 0 ? lighting.directions.subarray(sunIdx, sunIdx + 3) : [0.4, 0.8, 0.4],
            uSunColor: lighting.directionalCount > 0 ? lighting.directionalColors.subarray(sunIdx, sunIdx + 3) : [1, 0.95, 0.85],
            uHasSun: lighting.directionalCount > 0 ? 1 : 0,
            uLinearHdrOutput: linearHdr,
            uRayleighScale: atm.enabled ? atm.rayleighScale : 1.0,
            uMieScale: atm.enabled ? atm.mieScale : 1.0,
            uMieG: atm.enabled ? atm.mieAnisotropy : 0.76,
            uTurbidity: atm.enabled ? atm.turbidity : 2.1,
            uCloudCoverage: atm.enabled ? atm.cloudCoverage : 0.35,
            uCloudDensity: atm.enabled ? atm.cloudDensity : 0.4,
            uCloudWind: [scene.weatherTime * atm.cloudSpeed[0], scene.weatherTime * atm.cloudSpeed[1]],
            uSunDiskIntensity: atm.enabled ? atm.sunDiskIntensity : 1.8,
          },
        },
        null,
        skyOutputResource,
        null,
        null,
        surface.width,
        surface.height,
      );
    }
    gl.useProgram(this.program);
    gl.uniform1i(this.getUniform('uLinearHdrOutput'), linearHdr);
    this.setVector3('uAmbient', lighting.ambient);
    this.setVector3('uGroundColor', lighting.ground);
    gl.uniform3fv(this.getUniform('uDirectionalDirection[0]'), lighting.directions);
    gl.uniform3fv(this.getUniform('uDirectionalColor[0]'), lighting.directionalColors);
    gl.uniform1i(this.getUniform('uDirectionalCount'), lighting.directionalCount);
    gl.uniform1i(this.getUniform('uShadowDirectionalIndex'), lighting.shadowDirectionalIndex);
    gl.uniform3fv(this.getUniform('uPointPosition[0]'), lighting.pointPositions);
    gl.uniform3fv(this.getUniform('uPointColor[0]'), lighting.pointColors);
    gl.uniform1fv(this.getUniform('uPointRange[0]'), lighting.pointRanges);
    gl.uniform1i(this.getUniform('uPointCount'), lighting.pointCount);
    gl.uniform3fv(this.getUniform('uSpotPosition[0]'), lighting.spotPositions);
    gl.uniform3fv(this.getUniform('uSpotColor[0]'), lighting.spotColors);
    gl.uniform1fv(this.getUniform('uSpotRange[0]'), lighting.spotRanges);
    gl.uniform3fv(this.getUniform('uSpotDirection[0]'), lighting.spotDirections);
    gl.uniform1fv(this.getUniform('uSpotInnerCosine[0]'), lighting.spotInnerCosines);
    gl.uniform1fv(this.getUniform('uSpotOuterCosine[0]'), lighting.spotOuterCosines);
    gl.uniform1i(this.getUniform('uSpotCount'), lighting.spotCount);
    this.setVector3('uCameraPosition', camera.worldMatrix.elements.subarray(12, 15));
    this.setMatrix4('uViewProjection', this.viewProjection.elements);
    this.setMatrix4('uViewMatrix', this.viewMatrix.elements);
    for (let cascade = 0; cascade < 4; cascade++) {
      this.shadowMatrixData.set(this.shadowMatrices[cascade]!.elements, cascade * 16);
    }
    gl.uniformMatrix4fv(this.getUniform('uLightViewProjection[0]'), false, this.shadowMatrixData);
    gl.uniform4fv(this.getUniform('uCascadeRects[0]'), this.cascadeRects);
    gl.uniform1fv(this.getUniform('uCascadeSplits[0]'), this.cascadeSplits);
    gl.uniform1i(this.getUniform('uCascadeCount'), this.shadowCascadeCount);
    gl.uniform1i(this.getUniform('uHasShadowMap'), shadowResource ? 1 : 0);
    gl.uniform1i(this.getUniform('uShadowMap'), 1);
    gl.uniform1f(this.getUniform('uShadowBias'), lighting.shadowLight?.shadow.bias ?? 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, shadowResource?.depthTexture ?? null);
    const fogColorHex = scene.fogColor ?? scene.backgroundColor ?? 0x10141d;
    gl.uniform3f(
      this.getUniform('uFogColor'),
      ((fogColorHex >> 16) & 255) / 255,
      ((fogColorHex >> 8) & 255) / 255,
      (fogColorHex & 255) / 255,
    );
    const effectiveForwardFog = scene.volumetricLighting.enabled && scene.volumetricLighting.disableForwardFog
      ? 0
      : Math.max(0, scene.fogDensity);
    gl.uniform1f(this.getUniform('uFogDensity'), effectiveForwardFog);
    gl.uniform1i(this.getUniform('uSkyAtmosphere'), scene.skyAtmosphere ? 1 : 0);
    gl.uniform1f(this.getUniform('uWeatherWetness'), Math.max(0, Math.min(1, scene.weatherWetness)));
    gl.uniform1f(this.getUniform('uWeatherSnow'), Math.max(0, Math.min(1, scene.weatherSnow)));
    gl.uniform1f(this.getUniform('uWeatherTime'), scene.weatherTime);
    const envTexRes = scene.environmentMap && !scene.environmentMap.disposed
      ? this.getTextureResource(gl, scene.environmentMap)
      : null;
    this.activeSceneEnvTexture = envTexRes?.texture ?? null;
    this.activeSceneEnvMaxLod = envTexRes ? Math.max(0, envTexRes.mipCount - 1) : 0;
    this.activeSceneEnvIntensity = Math.max(0, scene.environmentIntensity);
    gl.uniform1i(this.getUniform('uHasEnvMap'), this.activeSceneEnvTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uEnvironmentMap'), 7);
    gl.uniform1f(this.getUniform('uEnvironmentIntensity'), this.activeSceneEnvIntensity);
    gl.uniform1f(this.getUniform('uEnvMaxLod'), this.activeSceneEnvMaxLod);
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, this.activeSceneEnvTexture);

    const opaqueMeshes: Mesh[] = [];
    const transparentMeshes: Mesh[] = [];
    scene.traverse((node) => {
      if (!(node instanceof Mesh) || !this.isVisibleInHierarchy(node) || (node.layers & camera.layers) === 0) return;
      if (node.geometry.disposed || node.material.disposed) return;
      if (node.geometry.boundsDirty) node.geometry.computeBoundingSphere();
      if (!this.isInFrustum(node)) {
        this.info.culledMeshes++;
        return;
      }
      if (node.material.alphaMode === 'blend') transparentMeshes.push(node);
      else opaqueMeshes.push(node);
    });
    for (const mesh of opaqueMeshes) this.drawMesh(gl, mesh);
    const cameraPosition = new Vector3(
      camera.worldMatrix.elements[12]!,
      camera.worldMatrix.elements[13]!,
      camera.worldMatrix.elements[14]!,
    );
    transparentMeshes.sort((left, right) => {
      const leftPosition = left.worldMatrix.elements;
      const rightPosition = right.worldMatrix.elements;
      const leftX = leftPosition[12]! - cameraPosition.x;
      const leftY = leftPosition[13]! - cameraPosition.y;
      const leftZ = leftPosition[14]! - cameraPosition.z;
      const rightX = rightPosition[12]! - cameraPosition.x;
      const rightY = rightPosition[13]! - cameraPosition.y;
      const rightZ = rightPosition[14]! - cameraPosition.z;
      return rightX * rightX + rightY * rightY + rightZ * rightZ -
        (leftX * leftX + leftY * leftY + leftZ * leftZ);
    });
    for (const mesh of transparentMeshes) this.drawMesh(gl, mesh);
    if (target && targetResource?.msaaFramebuffer) {
      this.resolveRenderTarget(gl, target, targetResource);
    }
    this.info.textures = this.textureResources.size;
    this.info.geometries = this.resources.size;
    this.info.customPrograms = this.customShaderCache.size;
    gl.disable(gl.BLEND);
    gl.depthMask(true);
  }

  dispose(): void {
    const gl = this.gl;
    if (this.surface) {
      this.surface.removeEventListener('webglcontextlost', this.onContextLost);
      this.surface.removeEventListener('webglcontextrestored', this.onContextRestored);
    }
    if (gl && !this.lost) {
      for (const [instMesh, instResource] of [...this.instancedResources]) {
        this.releaseInstancedResource(instMesh, instResource);
      }
      for (const [geometry, resource] of [...this.resources]) this.releaseGeometryResource(geometry, resource);
      for (const [texture, resource] of [...this.textureResources]) this.releaseTextureResource(texture, resource);
      for (const target of [...this.renderTargetResources.keys()]) target.dispose();
      if (this.program) gl.deleteProgram(this.program);
      if (this.depthProgram) gl.deleteProgram(this.depthProgram);
      if (this.outlineProgram) gl.deleteProgram(this.outlineProgram);
      for (const entry of this.customShaderCache.values()) {
        for (const vao of entry.allVaos) gl.deleteVertexArray(vao);
        gl.deleteProgram(entry.program);
      }
      this.customShaderCache.clear();
      this.screenPasses.dispose(gl, false);
    } else {
      this.customShaderCache.clear();
      this.screenPasses.dispose(gl, true);
      for (const instResource of this.instancedResources.values()) instResource.unsubscribeDispose();
      for (const resource of this.resources.values()) resource.unsubscribeDispose();
      for (const resource of this.textureResources.values()) resource.unsubscribeDispose();
      for (const [target, resource] of this.renderTargetResources) {
        resource.unsubscribeDispose();
        target.dispose();
      }
      this.instancedResources.clear();
      this.resources.clear();
      this.textureResources.clear();
      this.renderTargetResources.clear();
    }
    this.instancedResources.clear();
    this.resources.clear();
    this.textureResources.clear();
    this.renderTargetResources.clear();
    this.currentRenderTarget = null;
    this.shadowTarget = null;
    this.uniforms.clear();
    this.depthUniforms.clear();
    this.outlineUniforms.clear();
    this.program = null;
    this.depthProgram = null;
    this.outlineProgram = null;
    this.gl = null;
    this.surface = null;
    this.capabilities = null;
  }

  private drawMesh(gl: WebGL2RenderingContext, mesh: Mesh): void {
    const material = mesh.material;
    if (material instanceof ShaderMaterial) {
      this.drawCustomShaderMesh(gl, mesh, material);
      return;
    }
    const isTriplanar = material instanceof MeshStandardMaterial && material.triplanar;
    if (material.map?.disposed) throw new Error('Cannot render a material with a disposed texture source.');
    if (material.map && !isTriplanar && !mesh.geometry.getAttribute('uv')) {
      throw new Error('Textured materials require a geometry uv attribute.');
    }
    if ((material instanceof MeshStandardMaterial || material instanceof MeshToonMaterial) && material.normalMap) {
      if (material.normalMap.disposed) throw new Error('Cannot render a material with a disposed normal map.');
      if (material.normalMap.colorSpace !== 'linear') {
        throw new Error('Normal maps must use linear color space.');
      }
      if (!isTriplanar && !mesh.geometry.getAttribute('uv')) throw new Error('Normal-mapped materials require a geometry uv attribute.');
      if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals();
      if (!isTriplanar && !mesh.geometry.getAttribute('tangent')) mesh.geometry.computeTangents();
    }
    const isInstanced = mesh instanceof InstancedMesh;
    if (isInstanced && mesh.count <= 0) return;
    if (material instanceof MeshStandardMaterial && material.metallicRoughnessMap) {
      if (material.metallicRoughnessMap.disposed) {
        throw new Error('Cannot render a material with a disposed metallic-roughness map.');
      }
      if (material.metallicRoughnessMap.colorSpace !== 'linear') {
        throw new Error('Metallic-roughness maps must use linear color space.');
      }
      if (!isTriplanar && !mesh.geometry.getAttribute('uv')) {
        throw new Error('Metallic-roughness-mapped materials require a geometry uv attribute.');
      }
    }
    if (material instanceof MeshStandardMaterial && material.aoMap) {
      if (material.aoMap.disposed) {
        throw new Error('Cannot render a material with a disposed ambient-occlusion map.');
      }
      if (material.aoMap.colorSpace !== 'linear') {
        throw new Error('Ambient-occlusion maps must use linear color space.');
      }
      if (!isTriplanar && !mesh.geometry.getAttribute('uv')) {
        throw new Error('Ambient-occlusion-mapped materials require a geometry uv attribute.');
      }
    }
    if (material instanceof MeshStandardMaterial && material.detailNormalMap) {
      if (material.detailNormalMap.disposed) {
        throw new Error('Cannot render a material with a disposed detail normal map.');
      }
      if (material.detailNormalMap.colorSpace !== 'linear') {
        throw new Error('Detail normal maps must use linear color space.');
      }
      if (!isTriplanar && !mesh.geometry.getAttribute('uv')) {
        throw new Error('Detail-normal-mapped materials require a geometry uv attribute.');
      }
      if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals();
      if (!isTriplanar && !mesh.geometry.getAttribute('tangent')) mesh.geometry.computeTangents();
    }
    if (material instanceof MeshStandardMaterial && material.heightMap) {
      if (material.heightMap.disposed) {
        throw new Error('Cannot render a material with a disposed height map.');
      }
      if (material.heightMap.colorSpace !== 'linear') {
        throw new Error('Height maps must use linear color space.');
      }
      if (!mesh.geometry.getAttribute('uv')) {
        throw new Error('Height-mapped materials require a geometry uv attribute.');
      }
      if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals();
      if (!mesh.geometry.getAttribute('tangent')) mesh.geometry.computeTangents();
    }
    const resource = this.getGeometryResource(gl, mesh.geometry);
    const instResource = isInstanced ? this.getInstancedResource(gl, mesh, resource) : null;
    const baseTexture = material.map ? this.getMaterialTexture(gl, material.map) : null;
    const normalTexture = (material instanceof MeshStandardMaterial || material instanceof MeshToonMaterial) && material.normalMap
      ? this.getTextureResource(gl, material.normalMap).texture
      : null;
    const metallicRoughnessTexture = material instanceof MeshStandardMaterial && material.metallicRoughnessMap
      ? this.getTextureResource(gl, material.metallicRoughnessMap).texture
      : null;
    const aoTexture = material instanceof MeshStandardMaterial && material.aoMap
      ? this.getTextureResource(gl, material.aoMap).texture
      : null;
    const detailNormalTexture = material instanceof MeshStandardMaterial && material.detailNormalMap
      ? this.getTextureResource(gl, material.detailNormalMap).texture
      : null;
    const heightTexture = material instanceof MeshStandardMaterial && material.heightMap
      ? this.getTextureResource(gl, material.heightMap).texture
      : null;
    this.normalMatrix.getNormalMatrix(mesh.worldMatrix);
    this.setMatrix4('uModel', mesh.worldMatrix.elements);
    this.setMatrix3('uNormalMatrix', this.normalMatrix.elements);
    gl.uniform1i(this.getUniform('uInstanced'), instResource ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasInstanceColor'), instResource?.hasColorData ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasVertexColor'), resource.hasVertexColor ? 1 : 0);
    if (mesh instanceof SkinnedMesh) {
      const activeBones = Math.min(MAX_GPU_BONES, mesh.boneCount);
      const hasBones = resource.hasSkinning && activeBones > 0;
      gl.uniform1i(this.getUniform('uSkinned'), hasBones ? 1 : 0);
      if (hasBones) {
        gl.uniformMatrix4fv(this.getUniform('uBoneMatrices[0]'), false, mesh.boneMatrices);
      }
      gl.uniform4fv(this.getUniform('uMorphWeights'), mesh.morphTargetWeights);
    } else {
      gl.uniform1i(this.getUniform('uSkinned'), 0);
      gl.uniform4f(this.getUniform('uMorphWeights'), 0, 0, 0, 0);
    }
    if (this.activeProbes.length > 0) {
      const we = mesh.worldMatrix.elements;
      const wx = we[12]!;
      const wy = we[13]!;
      const wz = we[14]!;
      let bestProbe: ReflectionProbe | null = null;
      let bestScore = -1;
      for (const probe of this.activeProbes) {
        const w = probe.containsWorldPoint(wx, wy, wz);
        if (w <= 0) continue;
        const score = probe.priority * 100 + w;
        if (score > bestScore) {
          bestScore = score;
          bestProbe = probe;
        }
      }
      if (bestProbe?.environmentMap && !bestProbe.environmentMap.disposed) {
        const probeRes = this.getTextureResource(gl, bestProbe.environmentMap);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, probeRes.texture);
        gl.uniform1i(this.getUniform('uHasEnvMap'), 1);
        gl.uniform1f(this.getUniform('uEnvMaxLod'), Math.max(0, probeRes.mipCount - 1));
        gl.uniform1f(this.getUniform('uEnvironmentIntensity'), Math.max(0, bestProbe.intensity));
      } else {
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, this.activeSceneEnvTexture);
        gl.uniform1i(this.getUniform('uHasEnvMap'), this.activeSceneEnvTexture ? 1 : 0);
        gl.uniform1f(this.getUniform('uEnvMaxLod'), this.activeSceneEnvMaxLod);
        gl.uniform1f(this.getUniform('uEnvironmentIntensity'), this.activeSceneEnvIntensity);
      }
    }
    const model =
      material instanceof MeshBasicMaterial
        ? 0
        : material instanceof MeshToonMaterial
          ? 3
          : material instanceof MeshStandardMaterial
            ? 2
            : 1;
    gl.uniform1i(this.getUniform('uMaterialModel'), model);
    gl.uniform1f(this.getUniform('uRoughness'), material instanceof MeshStandardMaterial ? material.roughness : 1);
    gl.uniform1f(this.getUniform('uMetalness'), material instanceof MeshStandardMaterial ? material.metalness : 0);
    if (material instanceof MeshPhysicalMaterial) {
      gl.uniform1f(this.getUniform('uClearcoat'), material.clearcoat);
      gl.uniform1f(this.getUniform('uClearcoatRoughness'), material.clearcoatRoughness);
      this.colorScratch[0] = material.emissive.r * material.emissiveIntensity;
      this.colorScratch[1] = material.emissive.g * material.emissiveIntensity;
      this.colorScratch[2] = material.emissive.b * material.emissiveIntensity;
      this.setVector3('uEmissive', this.colorScratch);
      gl.uniform1f(this.getUniform('uSubsurface'), material.subsurface);
      this.colorScratch[0] = material.subsurfaceColor.r;
      this.colorScratch[1] = material.subsurfaceColor.g;
      this.colorScratch[2] = material.subsurfaceColor.b;
      this.setVector3('uSubsurfaceColor', this.colorScratch);
      gl.uniform1f(this.getUniform('uSheen'), material.sheen);
      gl.uniform1f(this.getUniform('uSheenRoughness'), material.sheenRoughness);
      this.colorScratch[0] = material.sheenColor.r;
      this.colorScratch[1] = material.sheenColor.g;
      this.colorScratch[2] = material.sheenColor.b;
      this.setVector3('uSheenColor', this.colorScratch);
      gl.uniform1f(this.getUniform('uAnisotropy'), material.anisotropy);
      gl.uniform1f(this.getUniform('uIridescence'), material.iridescence);
      gl.uniform1f(this.getUniform('uTransmission'), material.transmission);
      gl.uniform1f(this.getUniform('uIor'), material.ior);
    } else {
      gl.uniform1f(this.getUniform('uClearcoat'), 0);
      gl.uniform1f(this.getUniform('uClearcoatRoughness'), 0);
      this.setVector3('uEmissive', [0, 0, 0]);
      gl.uniform1f(this.getUniform('uSubsurface'), 0);
      this.setVector3('uSubsurfaceColor', [1, 1, 1]);
      gl.uniform1f(this.getUniform('uSheen'), 0);
      gl.uniform1f(this.getUniform('uSheenRoughness'), 0.45);
      this.setVector3('uSheenColor', [1, 1, 1]);
      gl.uniform1f(this.getUniform('uAnisotropy'), 0);
      gl.uniform1f(this.getUniform('uIridescence'), 0);
      gl.uniform1f(this.getUniform('uTransmission'), 0);
      gl.uniform1f(this.getUniform('uIor'), 1.5);
    }
    if (material instanceof MeshToonMaterial) {
      this.colorScratch[0] = material.emissive.r * material.emissiveIntensity;
      this.colorScratch[1] = material.emissive.g * material.emissiveIntensity;
      this.colorScratch[2] = material.emissive.b * material.emissiveIntensity;
      this.setVector3('uEmissive', this.colorScratch);
      const styleIdx =
        material.toonStyle === 'hair'
          ? 1
          : material.toonStyle === 'skin'
            ? 2
            : material.toonStyle === 'eye'
              ? 3
              : material.toonStyle === 'cloth'
                ? 4
                : material.toonStyle === 'metal'
                  ? 5
                  : material.toonStyle === 'painterly'
                    ? 6
                    : 0;
      gl.uniform1f(this.getUniform('uToonBands'), material.bands);
      gl.uniform1f(this.getUniform('uToonRimPower'), material.rimPower);
      gl.uniform1f(this.getUniform('uToonRimStrength'), material.rimStrength);
      this.setVector3('uToonRimColor', [material.rimColor.r, material.rimColor.g, material.rimColor.b]);
      this.setVector3('uToonShadowTint', [material.shadowTint.r, material.shadowTint.g, material.shadowTint.b]);
      gl.uniform1i(this.getUniform('uToonStyle'), styleIdx);
      gl.uniform1f(this.getUniform('uToonRampSoftness'), material.rampSoftness);
      gl.uniform1f(this.getUniform('uToonShadowThreshold'), material.shadowThreshold);
      this.setVector3('uToonSpecularColor', [material.specularColor.r, material.specularColor.g, material.specularColor.b]);
      gl.uniform1f(this.getUniform('uToonSpecularSize'), material.specularSize);
      gl.uniform1f(this.getUniform('uToonSpecularSoftness'), material.specularSoftness);
      gl.uniform1f(this.getUniform('uToonHairShift'), material.hairHighlightShift);
      gl.uniform1f(this.getUniform('uToonRimThreshold'), material.rimThreshold);
      gl.uniform1f(this.getUniform('uToonSubsurface'), material.subsurface);
      this.setVector3('uToonSubsurfaceColor', [material.subsurfaceColor.r, material.subsurfaceColor.g, material.subsurfaceColor.b]);
      this.setVector3('uToonDistanceTintColor', [material.distanceTintColor.r, material.distanceTintColor.g, material.distanceTintColor.b]);
      gl.uniform1f(this.getUniform('uToonDistanceTintStrength'), material.distanceTintStrength);
      gl.uniform2f(this.getUniform('uToonDistanceTintRange'), material.distanceTintRange[0], material.distanceTintRange[1]);
      gl.uniform1f(this.getUniform('uToonPainterlyStrength'), material.painterlyBrushStrength);
      gl.uniform1f(this.getUniform('uToonWarmKeyBias'), material.warmKeyBias);
    } else {
      gl.uniform1f(this.getUniform('uToonBands'), 3);
      gl.uniform1f(this.getUniform('uToonRimPower'), 3);
      gl.uniform1f(this.getUniform('uToonRimStrength'), 0);
      this.setVector3('uToonRimColor', [1, 1, 1]);
      this.setVector3('uToonShadowTint', [0.3, 0.35, 0.45]);
      gl.uniform1i(this.getUniform('uToonStyle'), 0);
      gl.uniform1f(this.getUniform('uToonRampSoftness'), 0.06);
      gl.uniform1f(this.getUniform('uToonShadowThreshold'), 0.5);
      this.setVector3('uToonSpecularColor', [1, 1, 1]);
      gl.uniform1f(this.getUniform('uToonSpecularSize'), 0.2);
      gl.uniform1f(this.getUniform('uToonSpecularSoftness'), 0.05);
      gl.uniform1f(this.getUniform('uToonHairShift'), 0.14);
      gl.uniform1f(this.getUniform('uToonRimThreshold'), 0.42);
      gl.uniform1f(this.getUniform('uToonSubsurface'), 0);
      this.setVector3('uToonSubsurfaceColor', [1, 0.7, 0.65]);
      this.setVector3('uToonDistanceTintColor', [0.6, 0.75, 0.9]);
      gl.uniform1f(this.getUniform('uToonDistanceTintStrength'), 0);
      gl.uniform2f(this.getUniform('uToonDistanceTintRange'), 35, 190);
      gl.uniform1f(this.getUniform('uToonPainterlyStrength'), 0);
      gl.uniform1f(this.getUniform('uToonWarmKeyBias'), 0);
    }
    gl.uniform1i(this.getUniform('uHasBaseMap'), baseTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uDecodeBaseMap'), baseTexture?.decodeSrgb ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasNormalMap'), normalTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasMetallicRoughnessMap'), metallicRoughnessTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasAoMap'), aoTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasDetailNormalMap'), detailNormalTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uHasHeightMap'), heightTexture ? 1 : 0);
    gl.uniform1i(this.getUniform('uReceiveShadow'), mesh.receiveShadow ? 1 : 0);
    gl.uniform1i(this.getUniform('uBaseMap'), 0);
    gl.uniform1i(this.getUniform('uNormalMap'), 2);
    gl.uniform1i(this.getUniform('uMetallicRoughnessMap'), 3);
    gl.uniform1i(this.getUniform('uAoMap'), 4);
    gl.uniform1i(this.getUniform('uDetailNormalMap'), 5);
    gl.uniform1i(this.getUniform('uHeightMap'), 6);
    gl.uniform1f(
      this.getUniform('uDetailNormalScale'),
      material instanceof MeshStandardMaterial ? material.detailNormalScale : 6,
    );
    gl.uniform1f(
      this.getUniform('uDetailNormalStrength'),
      material instanceof MeshStandardMaterial ? material.detailNormalStrength : 0.6,
    );
    gl.uniform1f(
      this.getUniform('uSpecularIntensity'),
      material instanceof MeshStandardMaterial ? material.specularIntensity : 1,
    );
    gl.uniform1f(
      this.getUniform('uParallaxScale'),
      material instanceof MeshStandardMaterial ? material.parallaxScale : 0.035,
    );
    gl.uniform1i(
      this.getUniform('uParallaxSteps'),
      material instanceof MeshStandardMaterial ? material.parallaxSteps : 10,
    );
    gl.uniform1i(
      this.getUniform('uTriplanar'),
      material instanceof MeshStandardMaterial && material.triplanar ? 1 : 0,
    );
    gl.uniform1f(
      this.getUniform('uTriplanarScale'),
      material instanceof MeshStandardMaterial ? material.triplanarScale : 0.25,
    );
    gl.uniform1f(
      this.getUniform('uMaterialWetness'),
      material instanceof MeshStandardMaterial ? material.wetness : 0,
    );
    gl.uniform1f(
      this.getUniform('uAoMapIntensity'),
      material instanceof MeshStandardMaterial ? material.aoMapIntensity : 1,
    );
    gl.uniform1i(this.getUniform('uAlphaMode'), material.alphaMode === 'mask' ? 1 : material.alphaMode === 'blend' ? 2 : 0);
    gl.uniform1f(this.getUniform('uOpacity'), material.opacity);
    gl.uniform1f(this.getUniform('uAlphaTest'), material.alphaTest);
    if (material instanceof MeshStandardMaterial || material instanceof MeshToonMaterial) {
      this.setVector2('uNormalScale', material.normalScale);
    } else {
      this.setVector2('uNormalScale', [1, 1]);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, baseTexture?.texture ?? null);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, normalTexture);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, metallicRoughnessTexture);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, aoTexture);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, detailNormalTexture);
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, heightTexture);
    this.colorScratch[0] = material.color.r;
    this.colorScratch[1] = material.color.g;
    this.colorScratch[2] = material.color.b;
    this.setVector3('uColor', this.colorScratch);
    if (material.side === 'double') gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    if (material.alphaMode === 'blend') {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    } else {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.bindVertexArray(instResource ? instResource.vao : resource.vao);
    if (instResource) {
      const instanceCount = (mesh as InstancedMesh).count;
      if (resource.indexed) {
        gl.drawElementsInstanced(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0, instanceCount);
      } else {
        gl.drawArraysInstanced(gl.TRIANGLES, 0, resource.drawCount, instanceCount);
      }
      this.info.drawCalls++;
      this.info.instancedDrawCalls++;
      this.info.triangles += (resource.drawCount / 3) * instanceCount;
    } else {
      if (resource.indexed) gl.drawElements(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, resource.drawCount);
      this.info.drawCalls++;
      this.info.triangles += resource.drawCount / 3;
    }
    gl.bindVertexArray(null);
    if (
      material instanceof MeshToonMaterial &&
      material.outlineWidth > 0 &&
      material.alphaMode !== 'blend' &&
      this.outlineProgram
    ) {
      gl.useProgram(this.outlineProgram);
      this.matrix4Scratch.set(mesh.worldMatrix.elements);
      gl.uniformMatrix4fv(this.getOutlineUniform('uModel'), false, this.matrix4Scratch);
      this.matrix4Scratch.set(this.viewProjection.elements);
      gl.uniformMatrix4fv(this.getOutlineUniform('uViewProjection'), false, this.matrix4Scratch);
      gl.uniform3f(
        this.getOutlineUniform('uCameraPosition'),
        this.activeCameraPos[0]!,
        this.activeCameraPos[1]!,
        this.activeCameraPos[2]!,
      );
      gl.uniform1f(this.getOutlineUniform('uOutlineWidth'), material.outlineWidth);
      gl.uniform1i(this.getOutlineUniform('uInstanced'), instResource ? 1 : 0);
      gl.uniform3f(
        this.getOutlineUniform('uOutlineColor'),
        material.outlineColor.r,
        material.outlineColor.g,
        material.outlineColor.b,
      );
      gl.uniform1i(this.getOutlineUniform('uLinearHdrOutput'), this.activeLinearHdr);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.FRONT);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      gl.bindVertexArray(instResource ? instResource.vao : resource.vao);
      if (instResource) {
        const instanceCount = (mesh as InstancedMesh).count;
        if (resource.indexed) {
          gl.drawElementsInstanced(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0, instanceCount);
        } else {
          gl.drawArraysInstanced(gl.TRIANGLES, 0, resource.drawCount, instanceCount);
        }
        this.info.drawCalls++;
        this.info.instancedDrawCalls++;
        this.info.triangles += (resource.drawCount / 3) * instanceCount;
      } else {
        if (resource.indexed) gl.drawElements(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0);
        else gl.drawArrays(gl.TRIANGLES, 0, resource.drawCount);
        this.info.drawCalls++;
        this.info.triangles += resource.drawCount / 3;
      }
      gl.bindVertexArray(null);
      gl.cullFace(gl.BACK);
      gl.useProgram(this.program);
    }
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
  }

  private drawCustomShaderMesh(
    gl: WebGL2RenderingContext,
    mesh: Mesh,
    material: ShaderMaterial,
  ): void {
    const vs = material.vertexShader.trim() || `#version 300 es
in vec3 aPosition;
in vec3 aNormal;
in vec2 aUV;
uniform mat4 uModel;
uniform mat4 uViewProjection;
uniform mat3 uNormalMatrix;
out vec3 vNormal;
out vec3 vWorldPosition;
out vec2 vUV;
void main() {
  vec4 wp = uModel * vec4(aPosition, 1.0);
  vWorldPosition = wp.xyz;
  vNormal = normalize(uNormalMatrix * aNormal);
  vUV = aUV;
  gl_Position = uViewProjection * wp;
}`;
    const fs = material.fragmentShader.trim();
    if (!fs) return;
    const key = `${vs}\0${fs}`;
    let entry = this.customShaderCache.get(key);
    if (!entry) {
      const program = this.createProgram(gl, vs, fs);
      entry = { program, uniforms: new Map(), vaos: new WeakMap(), allVaos: [] };
      this.customShaderCache.set(key, entry);
    }

    const getLoc = (name: string): WebGLUniformLocation | null => {
      if (!entry!.uniforms.has(name)) {
        entry!.uniforms.set(name, gl.getUniformLocation(entry!.program, name));
      }
      return entry!.uniforms.get(name)!;
    };

    const resource = this.getGeometryResource(gl, mesh.geometry);
    let customVaoEntry = entry.vaos.get(mesh.geometry);
    if (!customVaoEntry || customVaoEntry.version !== resource.version) {
      if (customVaoEntry) {
        gl.deleteVertexArray(customVaoEntry.vao);
        const idx = entry.allVaos.indexOf(customVaoEntry.vao);
        if (idx >= 0) entry.allVaos.splice(idx, 1);
      }
      const cVao = gl.createVertexArray();
      if (!cVao) throw new Error('WebGL2 failed to create custom shader VAO.');
      gl.bindVertexArray(cVao);
      for (const attr of [
        { name: 'aPosition', buffer: resource.vertexBuffers.position, stride: resource.strides.position, size: 3 },
        { name: 'aNormal', buffer: resource.vertexBuffers.normal, stride: resource.strides.normal, size: 3 },
        { name: 'aUV', buffer: resource.vertexBuffers.uv, stride: resource.strides.uv, size: 2 },
        { name: 'aTangent', buffer: resource.vertexBuffers.tangent, stride: resource.strides.tangent, size: 4 },
      ]) {
        const aLoc = gl.getAttribLocation(entry.program, attr.name);
        if (aLoc >= 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, attr.buffer);
          gl.enableVertexAttribArray(aLoc);
          gl.vertexAttribPointer(aLoc, attr.size, gl.FLOAT, false, attr.stride, 0);
        }
      }
      if (resource.vertexBuffers.index) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, resource.vertexBuffers.index);
      }
      gl.bindVertexArray(null);
      customVaoEntry = { vao: cVao, version: resource.version };
      entry.vaos.set(mesh.geometry, customVaoEntry);
      entry.allVaos.push(cVao);
    }
    gl.useProgram(entry.program);

    this.normalMatrix.getNormalMatrix(mesh.worldMatrix);
    for (let i = 0; i < 16; i++) this.matrix4Scratch[i] = mesh.worldMatrix.elements[i]!;
    const uModelLoc = getLoc('uModel');
    if (uModelLoc) gl.uniformMatrix4fv(uModelLoc, false, this.matrix4Scratch);

    for (let i = 0; i < 16; i++) this.matrix4Scratch[i] = this.viewProjection.elements[i]!;
    const uVpLoc = getLoc('uViewProjection');
    if (uVpLoc) gl.uniformMatrix4fv(uVpLoc, false, this.matrix4Scratch);

    for (let i = 0; i < 9; i++) this.matrix3Scratch[i] = this.normalMatrix.elements[i]!;
    const uNrmLoc = getLoc('uNormalMatrix');
    if (uNrmLoc) gl.uniformMatrix3fv(uNrmLoc, false, this.matrix3Scratch);

    const uCamLoc = getLoc('uCameraPosition');
    if (uCamLoc) gl.uniform3fv(uCamLoc, this.activeCameraPos);

    const uHdrLoc = getLoc('uLinearHdrOutput');
    if (uHdrLoc) gl.uniform1i(uHdrLoc, this.activeLinearHdr);

    let texSlot = 8;
    for (const [name, uEntry] of Object.entries(material.uniforms)) {
      const loc = getLoc(name);
      if (!loc) continue;
      const val = uEntry.value;
      if (typeof val === 'number') {
        gl.uniform1f(loc, val);
      } else if (val instanceof Texture2D) {
        const gpuTex = this.getTextureResource(gl, val).texture;
        gl.activeTexture(gl.TEXTURE0 + texSlot);
        gl.bindTexture(gl.TEXTURE_2D, gpuTex);
        gl.uniform1i(loc, texSlot);
        texSlot++;
      } else if (Array.isArray(val)) {
        if (val.length === 2) gl.uniform2f(loc, val[0]!, val[1]!);
        else if (val.length === 3) gl.uniform3f(loc, val[0]!, val[1]!, val[2]!);
        else if (val.length === 4) gl.uniform4f(loc, val[0]!, val[1]!, val[2]!, val[3]!);
        else if (val.length === 9) gl.uniformMatrix3fv(loc, false, Float32Array.from(val));
        else if (val.length === 16) gl.uniformMatrix4fv(loc, false, Float32Array.from(val));
      }
    }

    if (material.side === 'double') gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
    if (material.alphaMode === 'blend') {
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    } else {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }

    gl.bindVertexArray(customVaoEntry.vao);
    if (resource.indexed) gl.drawElements(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, resource.drawCount);
    this.info.drawCalls++;
    this.info.customProgramDraws++;
    this.info.triangles += resource.drawCount / 3;

    gl.bindVertexArray(null);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);
  }

  private getGeometryResource(gl: WebGL2RenderingContext, geometry: BufferGeometry): GeometryResource {
    const cached = this.resources.get(geometry);
    if (cached?.version === geometry.version) return cached;
    if (cached) this.releaseGeometryResource(geometry, cached);
    if (geometry.disposed) throw new Error('Cannot upload a disposed geometry.');
    const position = geometry.getAttribute('position');
    if (!position || position.itemSize < 3 || !(position.array instanceof Float32Array)) {
      throw new Error('WebGL2 renderer requires a Float32 xyz position attribute.');
    }
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    if (!normal || normal.itemSize < 3 || !(normal.array instanceof Float32Array)) {
      throw new Error('WebGL2 renderer requires a Float32 xyz normal attribute.');
    }
    if (normal.count !== position.count) throw new Error('Normal and position attributes must have matching vertex counts.');
    const uv = geometry.getAttribute('uv');
    if (uv && (uv.itemSize < 2 || !(uv.array instanceof Float32Array) || uv.count !== position.count)) {
      throw new Error('UV attributes must be Float32 arrays with two components per position.');
    }
    const tangent = geometry.getAttribute('tangent');
    if (tangent && (tangent.itemSize < 4 || !(tangent.array instanceof Float32Array) || tangent.count !== position.count)) {
      throw new Error('Tangent attributes must be Float32 arrays with four components per position.');
    }
    if ((geometry.index?.length ?? position.count) % 3 !== 0) {
      throw new Error('Triangle geometry index count must be divisible by three.');
    }
    if (!geometry.index && position.count % 3 !== 0) {
      throw new Error('Non-indexed triangle geometry vertex count must be divisible by three.');
    }
    if (geometry.index) {
      for (const index of geometry.index) {
        if (index >= position.count) throw new RangeError(`Geometry index ${index} exceeds the position attribute.`);
      }
    }

    const vao = gl.createVertexArray();
    if (!vao) throw new Error('WebGL2 failed to allocate a vertex array object.');
    gl.bindVertexArray(vao);
    const buffers: WebGLBuffer[] = [];
    try {
      const uvAttribute = uv ?? new BufferAttribute(new Float32Array(position.count * 2), 2);
      const tangentArray = new Float32Array(position.count * 4);
      if (tangent) tangentArray.set(tangent.array);
      else {
        for (let i = 0; i < tangentArray.length; i += 4) {
          tangentArray[i] = 1;
          tangentArray[i + 3] = 1;
        }
      }
      const tangentAttribute = tangent ?? new BufferAttribute(tangentArray, 4);
      const attribBuffers = new Map<'aPosition' | 'aNormal' | 'aUV' | 'aTangent', WebGLBuffer>();
      const attribStrides = new Map<'aPosition' | 'aNormal' | 'aUV' | 'aTangent', number>();
      for (const { name, attribute, size } of [
        { name: 'aPosition' as const, attribute: position, size: 3 },
        { name: 'aNormal' as const, attribute: normal, size: 3 },
        { name: 'aUV' as const, attribute: uvAttribute, size: 2 },
        { name: 'aTangent' as const, attribute: tangentAttribute, size: 4 },
      ]) {
        const location = gl.getAttribLocation(this.program!, name);
        if (location < 0) throw new Error(`Shader attribute "${name}" was not found.`);
        const buffer = gl.createBuffer();
        if (!buffer) throw new Error(`WebGL2 failed to allocate the "${name}" vertex buffer.`);
        buffers.push(buffer);
        attribBuffers.set(name, buffer);
        const stride = attribute.itemSize * Float32Array.BYTES_PER_ELEMENT;
        attribStrides.set(name, stride);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, attribute.array, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, 0);
      }
      const colorAttr = geometry.getAttribute('color');
      const hasVertexColor =
        !!colorAttr && colorAttr.itemSize >= 3 && colorAttr.array instanceof Float32Array && colorAttr.count === position.count;
      let colorBuffer: WebGLBuffer | null = null;
      let colorStride = 12;
      const colorLoc = gl.getAttribLocation(this.program!, 'aColor');
      if (hasVertexColor && colorLoc >= 0) {
        colorBuffer = gl.createBuffer();
        if (!colorBuffer) throw new Error('WebGL2 failed to allocate the "aColor" vertex buffer.');
        buffers.push(colorBuffer);
        colorStride = colorAttr.itemSize * Float32Array.BYTES_PER_ELEMENT;
        gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, colorAttr.array, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(colorLoc);
        gl.vertexAttribPointer(colorLoc, 3, gl.FLOAT, false, colorStride, 0);
      } else if (colorLoc >= 0) {
        gl.disableVertexAttribArray(colorLoc);
        gl.vertexAttrib3f(colorLoc, 1, 1, 1);
      }

      const bindOptionalVecAttr = (
        attrNames: readonly string[],
        shaderName: string,
        fallbackLoc: number,
        size: 3 | 4,
        defaultX: number,
      ): { buffer: WebGLBuffer | null; stride: number; present: boolean } => {
        let attr: ReturnType<BufferGeometry['getAttribute']> | undefined;
        for (const n of attrNames) {
          const candidate = geometry.getAttribute(n);
          if (candidate) {
            attr = candidate;
            break;
          }
        }
        const present =
          !!attr && attr.itemSize >= size && attr.array instanceof Float32Array && attr.count === position.count;
        const locRaw = gl.getAttribLocation(this.program!, shaderName);
        const loc = locRaw >= 0 ? locRaw : fallbackLoc;
        if (present && attr) {
          const buf = gl.createBuffer();
          if (!buf) throw new Error(`WebGL2 failed to allocate the "${shaderName}" vertex buffer.`);
          buffers.push(buf);
          const stride = attr.itemSize * Float32Array.BYTES_PER_ELEMENT;
          gl.bindBuffer(gl.ARRAY_BUFFER, buf);
          gl.bufferData(gl.ARRAY_BUFFER, attr.array, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, 0);
          return { buffer: buf, stride, present: true };
        }
        gl.disableVertexAttribArray(loc);
        if (size === 4) gl.vertexAttrib4f(loc, defaultX, 0, 0, 0);
        else gl.vertexAttrib3f(loc, 0, 0, 0);
        return { buffer: null, stride: size * 4, present: false };
      };

      const skinIdxRes = bindOptionalVecAttr(['skinIndex', 'JOINTS_0'], 'aSkinIndices', 10, 4, 0);
      const skinWgtRes = bindOptionalVecAttr(['skinWeight', 'WEIGHTS_0'], 'aSkinWeights', 11, 4, 1);
      const hasSkinning = skinIdxRes.present && skinWgtRes.present;
      const morphBuffers: Array<WebGLBuffer | null> = [];
      const morphStrides: number[] = [];
      let morphCount = 0;
      for (let m = 0; m < MAX_GPU_MORPH_TARGETS; m++) {
        const mr = bindOptionalVecAttr([`morphPosition${m}`], `aMorphDelta${m}`, 12 + m, 3, 0);
        morphBuffers.push(mr.buffer);
        morphStrides.push(mr.stride);
        if (mr.present) morphCount = m + 1;
      }

      let indexType: number | null = null;
      let indexBuffer: WebGLBuffer | null = null;
      if (geometry.index) {
        indexBuffer = gl.createBuffer();
        if (!indexBuffer) throw new Error('WebGL2 failed to allocate the index buffer.');
        buffers.push(indexBuffer);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geometry.index, gl.STATIC_DRAW);
        indexType = geometry.index instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
      }
      const resource: GeometryResource = {
        vao,
        buffers,
        vertexBuffers: {
          position: attribBuffers.get('aPosition')!,
          normal: attribBuffers.get('aNormal')!,
          uv: attribBuffers.get('aUV')!,
          tangent: attribBuffers.get('aTangent')!,
          color: colorBuffer,
          skinIndex: skinIdxRes.buffer,
          skinWeight: skinWgtRes.buffer,
          morph0: morphBuffers[0] ?? null,
          morph1: morphBuffers[1] ?? null,
          morph2: morphBuffers[2] ?? null,
          morph3: morphBuffers[3] ?? null,
          index: indexBuffer,
        },
        strides: {
          position: attribStrides.get('aPosition')!,
          normal: attribStrides.get('aNormal')!,
          uv: attribStrides.get('aUV')!,
          tangent: attribStrides.get('aTangent')!,
          color: colorStride,
          skinIndex: skinIdxRes.stride,
          skinWeight: skinWgtRes.stride,
          morph0: morphStrides[0] ?? 12,
          morph1: morphStrides[1] ?? 12,
          morph2: morphStrides[2] ?? 12,
          morph3: morphStrides[3] ?? 12,
        },
        hasVertexColor,
        hasSkinning,
        morphCount,
        version: geometry.version,
        unsubscribeDispose: () => {},
        indexed: geometry.index !== null,
        indexType,
        drawCount: geometry.index?.length ?? position.count,
      };
      this.resources.set(geometry, resource);
      resource.unsubscribeDispose = geometry.onDispose(() => this.releaseGeometryResource(geometry, resource));
      gl.bindVertexArray(null);
      return resource;
    } catch (error) {
      gl.bindVertexArray(null);
      gl.deleteVertexArray(vao);
      for (const buffer of buffers) gl.deleteBuffer(buffer);
      throw error;
    }
  }

  private getInstancedResource(
    gl: WebGL2RenderingContext,
    mesh: InstancedMesh,
    baseResource: GeometryResource,
  ): InstancedResource {
    const cached = this.instancedResources.get(mesh);
    if (
      cached &&
      cached.geometry === mesh.geometry &&
      cached.geometryVersion === baseResource.version &&
      cached.maxCount === mesh.maxCount
    ) {
      if (cached.matrixVersion !== mesh.instanceMatrixVersion) {
        gl.bindBuffer(gl.ARRAY_BUFFER, cached.matrixBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.instanceMatrix);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        cached.matrixVersion = mesh.instanceMatrixVersion;
      }
      if (mesh.instanceColor && (cached.colorVersion !== mesh.instanceColorVersion || !cached.hasColorData)) {
        gl.bindBuffer(gl.ARRAY_BUFFER, cached.colorBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, mesh.instanceColor);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        cached.colorVersion = mesh.instanceColorVersion;
        cached.hasColorData = true;
      }
      return cached;
    }
    if (cached) this.releaseInstancedResource(mesh, cached);

    const vao = gl.createVertexArray();
    const matrixBuffer = gl.createBuffer();
    const colorBuffer = gl.createBuffer();
    if (!vao || !matrixBuffer || !colorBuffer) {
      if (vao) gl.deleteVertexArray(vao);
      if (matrixBuffer) gl.deleteBuffer(matrixBuffer);
      if (colorBuffer) gl.deleteBuffer(colorBuffer);
      throw new Error('WebGL2 failed to allocate instanced mesh buffers.');
    }

    try {
      gl.bindVertexArray(vao);
      const vertexAttribBindings = [
        { loc: 0, buffer: baseResource.vertexBuffers.position, size: 3, stride: baseResource.strides.position },
        { loc: 1, buffer: baseResource.vertexBuffers.normal, size: 3, stride: baseResource.strides.normal },
        { loc: 2, buffer: baseResource.vertexBuffers.uv, size: 2, stride: baseResource.strides.uv },
        { loc: 3, buffer: baseResource.vertexBuffers.tangent, size: 4, stride: baseResource.strides.tangent },
      ];
      for (const b of vertexAttribBindings) {
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buffer);
        gl.enableVertexAttribArray(b.loc);
        gl.vertexAttribPointer(b.loc, b.size, gl.FLOAT, false, b.stride, 0);
      }
      if (baseResource.hasVertexColor && baseResource.vertexBuffers.color) {
        gl.bindBuffer(gl.ARRAY_BUFFER, baseResource.vertexBuffers.color);
        gl.enableVertexAttribArray(9);
        gl.vertexAttribPointer(9, 3, gl.FLOAT, false, baseResource.strides.color, 0);
      } else {
        gl.disableVertexAttribArray(9);
        gl.vertexAttrib3f(9, 1, 1, 1);
      }
      gl.disableVertexAttribArray(10);
      gl.vertexAttrib4f(10, 0, 0, 0, 0);
      gl.disableVertexAttribArray(11);
      gl.vertexAttrib4f(11, 1, 0, 0, 0);
      for (let m = 0; m < MAX_GPU_MORPH_TARGETS; m++) {
        gl.disableVertexAttribArray(12 + m);
        gl.vertexAttrib3f(12 + m, 0, 0, 0);
      }
      if (baseResource.vertexBuffers.index) {
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, baseResource.vertexBuffers.index);
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, matrixBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.instanceMatrix, gl.DYNAMIC_DRAW);
      for (let col = 0; col < 4; col++) {
        const loc = 4 + col;
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 64, col * 16);
        gl.vertexAttribDivisor(loc, 1);
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
      const colorData = mesh.instanceColor ?? new Float32Array(mesh.maxCount * 3).fill(1);
      gl.bufferData(gl.ARRAY_BUFFER, colorData, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(8);
      gl.vertexAttribPointer(8, 3, gl.FLOAT, false, 12, 0);
      gl.vertexAttribDivisor(8, 1);

      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);

      const resource: InstancedResource = {
        vao,
        matrixBuffer,
        colorBuffer,
        geometry: mesh.geometry,
        geometryVersion: baseResource.version,
        matrixVersion: mesh.instanceMatrixVersion,
        colorVersion: mesh.instanceColorVersion,
        maxCount: mesh.maxCount,
        hasColorData: mesh.instanceColor !== null,
        unsubscribeDispose: () => {},
      };
      this.instancedResources.set(mesh, resource);
      resource.unsubscribeDispose = mesh.events.on('disposed', () => {
        this.releaseInstancedResource(mesh, resource);
      });
      return resource;
    } catch (error) {
      gl.bindVertexArray(null);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(matrixBuffer);
      gl.deleteBuffer(colorBuffer);
      throw error;
    }
  }

  private getInstancedLocalBounds(mesh: InstancedMesh, geometry: BufferGeometry): InstancedBoundsCache {
    const cached = this.instancedBounds.get(mesh);
    if (
      cached &&
      cached.matrixVersion === mesh.instanceMatrixVersion &&
      cached.geometryVersion === geometry.version &&
      cached.count === mesh.count
    ) {
      return cached;
    }
    const m = mesh.instanceMatrix;
    const count = mesh.count;
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let maxInstScale = 0;
    for (let i = 0; i < count; i++) {
      const o = i * 16;
      const tx = m[o + 12]!;
      const ty = m[o + 13]!;
      const tz = m[o + 14]!;
      if (tx < minX) minX = tx;
      if (tx > maxX) maxX = tx;
      if (ty < minY) minY = ty;
      if (ty > maxY) maxY = ty;
      if (tz < minZ) minZ = tz;
      if (tz > maxZ) maxZ = tz;
      const s = Math.max(
        Math.hypot(m[o]!, m[o + 1]!, m[o + 2]!),
        Math.hypot(m[o + 4]!, m[o + 5]!, m[o + 6]!),
        Math.hypot(m[o + 8]!, m[o + 9]!, m[o + 10]!),
      );
      if (s > maxInstScale) maxInstScale = s;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const spanRadius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) * 0.5;
    const geoExtent = geometry.boundingSphere.center.length() + geometry.boundingSphere.radius;
    const result: InstancedBoundsCache = {
      matrixVersion: mesh.instanceMatrixVersion,
      geometryVersion: geometry.version,
      count,
      center: new Vector3(cx, cy, cz),
      radius: spanRadius + geoExtent * Math.max(maxInstScale, 0.001),
    };
    this.instancedBounds.set(mesh, result);
    return result;
  }

  private isInFrustum(mesh: Mesh): boolean {
    const geometry = mesh.geometry;
    if (geometry.boundingSphere.radius === 0 && !geometry.getAttribute('position')) return false;
    if (mesh instanceof InstancedMesh) {
      if (mesh.count <= 0) return false;
      const bounds = this.getInstancedLocalBounds(mesh, geometry);
      this.worldSphere.center.copy(bounds.center).applyMatrix4(mesh.worldMatrix);
      const e = mesh.worldMatrix.elements;
      const scale = Math.max(
        Math.hypot(e[0]!, e[1]!, e[2]!),
        Math.hypot(e[4]!, e[5]!, e[6]!),
        Math.hypot(e[8]!, e[9]!, e[10]!),
      );
      this.worldSphere.radius = bounds.radius * scale;
      return this.frustum.intersectsSphere(this.worldSphere);
    }
    const source = geometry.boundingSphere;
    this.worldSphere.center.copy(source.center).applyMatrix4(mesh.worldMatrix);
    const e = mesh.worldMatrix.elements;
    const scale = Math.max(
      Math.hypot(e[0]!, e[1]!, e[2]!),
      Math.hypot(e[4]!, e[5]!, e[6]!),
      Math.hypot(e[8]!, e[9]!, e[10]!),
    );
    this.worldSphere.radius = source.radius * scale;
    return this.frustum.intersectsSphere(this.worldSphere);
  }

  private isVisibleInHierarchy(node: SceneNode): boolean {
    for (let current: SceneNode | null = node; current; current = current.parent) {
      if (!current.visible) return false;
    }
    return true;
  }

  private releaseGeometryResource(geometry: BufferGeometry, resource: GeometryResource): void {
    resource.unsubscribeDispose();
    this.resources.delete(geometry);
    for (const [instMesh, instResource] of [...this.instancedResources]) {
      if (instResource.geometry === geometry) {
        this.releaseInstancedResource(instMesh, instResource);
      }
    }
    if (this.gl && !this.lost) {
      this.gl.deleteVertexArray(resource.vao);
      for (const buffer of resource.buffers) this.gl.deleteBuffer(buffer);
    }
  }

  private releaseInstancedResource(mesh: InstancedMesh, resource: InstancedResource): void {
    resource.unsubscribeDispose();
    this.instancedResources.delete(mesh);
    if (this.gl && !this.lost) {
      this.gl.deleteVertexArray(resource.vao);
      this.gl.deleteBuffer(resource.matrixBuffer);
      this.gl.deleteBuffer(resource.colorBuffer);
    }
  }

  private getRenderTargetResource(gl: WebGL2RenderingContext, target: RenderTarget2D): RenderTargetResource {
    const cached = this.renderTargetResources.get(target);
    if (cached) return cached;
    if (target.disposed) throw new Error('Cannot allocate a disposed render target.');
    const framebuffer = gl.createFramebuffer();
    if (!framebuffer) throw new Error('WebGL2 failed to allocate a framebuffer.');
    let msaaFramebuffer: WebGLFramebuffer | null = null;
    let msaaColorRenderbuffer: WebGLRenderbuffer | null = null;
    let msaaDepthRenderbuffer: WebGLRenderbuffer | null = null;
    let colorTexture: WebGLTexture | null = null;
    let depthTexture: WebGLTexture | null = null;
    try {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      if (target.colorBuffer) {
        colorTexture = gl.createTexture();
        if (!colorTexture) throw new Error('WebGL2 failed to allocate a render-target color texture.');
        gl.bindTexture(gl.TEXTURE_2D, colorTexture);
        if (target.format === 'rgba16f' && this.supportsHalfFloatColorBuffer) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, target.width, target.height, 0, gl.RGBA, gl.HALF_FLOAT, null);
        } else {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, target.width, target.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTexture, 0);
      }
      if (target.depthBuffer) {
        depthTexture = gl.createTexture();
        if (!depthTexture) throw new Error('WebGL2 failed to allocate a render-target depth texture.');
        gl.bindTexture(gl.TEXTURE_2D, depthTexture);
        gl.texImage2D(
          gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, target.width, target.height, 0,
          gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null,
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTexture, 0);
      }
      if (!target.colorBuffer) {
        gl.drawBuffers([gl.NONE]);
        gl.readBuffer(gl.NONE);
      }
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      if (status !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error(`WebGL2 framebuffer is incomplete (status 0x${status.toString(16)}).`);
      }

      const maxSamples = Math.max(1, (this.capabilities?.maxSamples ?? 1) | 0);
      const formatSupportsMsaa = target.format !== 'rgba16f' || this.supportsHalfFloatColorBuffer;
      const requestedSamples = target.samples > 1 && formatSupportsMsaa ? Math.min(target.samples, maxSamples) : 1;
      if (
        requestedSamples > 1 &&
        typeof gl.renderbufferStorageMultisample === 'function' &&
        typeof gl.blitFramebuffer === 'function'
      ) {
        msaaFramebuffer = gl.createFramebuffer();
        if (msaaFramebuffer) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, msaaFramebuffer);
          if (target.colorBuffer) {
            msaaColorRenderbuffer = gl.createRenderbuffer();
            if (!msaaColorRenderbuffer) throw new Error('WebGL2 failed to allocate MSAA color renderbuffer.');
            gl.bindRenderbuffer(gl.RENDERBUFFER, msaaColorRenderbuffer);
            const internalFmt = target.format === 'rgba16f' && this.supportsHalfFloatColorBuffer ? gl.RGBA16F : gl.RGBA8;
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, requestedSamples, internalFmt, target.width, target.height);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, msaaColorRenderbuffer);
          }
          if (target.depthBuffer) {
            msaaDepthRenderbuffer = gl.createRenderbuffer();
            if (!msaaDepthRenderbuffer) throw new Error('WebGL2 failed to allocate MSAA depth renderbuffer.');
            gl.bindRenderbuffer(gl.RENDERBUFFER, msaaDepthRenderbuffer);
            gl.renderbufferStorageMultisample(gl.RENDERBUFFER, requestedSamples, gl.DEPTH_COMPONENT24, target.width, target.height);
            gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, msaaDepthRenderbuffer);
          }
          if (!target.colorBuffer) {
            gl.drawBuffers([gl.NONE]);
            gl.readBuffer(gl.NONE);
          }
          gl.bindRenderbuffer(gl.RENDERBUFFER, null);
          const msaaStatus = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
          if (msaaStatus !== gl.FRAMEBUFFER_COMPLETE) {
            gl.deleteFramebuffer(msaaFramebuffer);
            if (msaaColorRenderbuffer) gl.deleteRenderbuffer(msaaColorRenderbuffer);
            if (msaaDepthRenderbuffer) gl.deleteRenderbuffer(msaaDepthRenderbuffer);
            msaaFramebuffer = null;
            msaaColorRenderbuffer = null;
            msaaDepthRenderbuffer = null;
          }
        }
      }

      const resource: RenderTargetResource = {
        framebuffer,
        msaaFramebuffer,
        msaaColorRenderbuffer,
        msaaDepthRenderbuffer,
        colorTexture,
        depthTexture,
        unsubscribeDispose: () => {},
      };
      this.renderTargetResources.set(target, resource);
      resource.unsubscribeDispose = target.onDispose(() => this.releaseRenderTarget(target, resource));
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return resource;
    } catch (error) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(framebuffer);
      if (msaaFramebuffer) gl.deleteFramebuffer(msaaFramebuffer);
      if (msaaColorRenderbuffer) gl.deleteRenderbuffer(msaaColorRenderbuffer);
      if (msaaDepthRenderbuffer) gl.deleteRenderbuffer(msaaDepthRenderbuffer);
      if (colorTexture) gl.deleteTexture(colorTexture);
      if (depthTexture) gl.deleteTexture(depthTexture);
      throw error;
    }
  }

  private resolveRenderTarget(
    gl: WebGL2RenderingContext,
    target: RenderTarget2D,
    resource: RenderTargetResource,
  ): void {
    if (!resource.msaaFramebuffer || typeof gl.blitFramebuffer !== 'function') return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, resource.msaaFramebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resource.framebuffer);
    if (target.colorBuffer) {
      gl.blitFramebuffer(0, 0, target.width, target.height, 0, 0, target.width, target.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    if (target.depthBuffer) {
      gl.blitFramebuffer(0, 0, target.width, target.height, 0, 0, target.width, target.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  }

  private releaseRenderTarget(target: RenderTarget2D, resource: RenderTargetResource): void {
    resource.unsubscribeDispose();
    this.renderTargetResources.delete(target);
    if (this.currentRenderTarget === target) this.currentRenderTarget = null;
    if (this.shadowTarget === target) this.shadowTarget = null;
    if (this.gl && !this.lost) {
      this.gl.deleteFramebuffer(resource.framebuffer);
      if (resource.msaaFramebuffer) this.gl.deleteFramebuffer(resource.msaaFramebuffer);
      if (resource.msaaColorRenderbuffer) this.gl.deleteRenderbuffer(resource.msaaColorRenderbuffer);
      if (resource.msaaDepthRenderbuffer) this.gl.deleteRenderbuffer(resource.msaaDepthRenderbuffer);
      if (resource.colorTexture) this.gl.deleteTexture(resource.colorTexture);
      if (resource.depthTexture) this.gl.deleteTexture(resource.depthTexture);
    }
  }

  private getTextureResource(gl: WebGL2RenderingContext, texture: TextureUploadSource2D): TextureResource {
    const cached = this.textureResources.get(texture);
    if (cached?.version === texture.version) return cached;
    if (cached) this.releaseTextureResource(texture, cached);
    if (texture.disposed) throw new Error('Cannot upload a disposed texture.');
    const maxSize = this.capabilities!.maxTextureSize;
    if (texture.width > maxSize || texture.height > maxSize) {
      throw new RangeError(`Texture dimensions cannot exceed the WebGL2 limit of ${maxSize}.`);
    }
    const gpuTexture = gl.createTexture();
    if (!gpuTexture) throw new Error('WebGL2 failed to allocate a texture.');
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpuTexture);
      const isFloat = texture.pixels instanceof Float32Array;
      const internalFmt = isFloat
        ? gl.RGBA16F
        : texture.colorSpace === 'srgb' ? gl.SRGB8_ALPHA8 : gl.RGBA8;
      const srcType = isFloat ? gl.FLOAT : gl.UNSIGNED_BYTE;
      let mipCount = 1;

      if (texture.mipLevels && texture.mipLevels.length > 0) {
        let lw = texture.width;
        let lh = texture.height;
        let uploadedMips = 0;
        for (let level = 0; level < texture.mipLevels.length; level++) {
          const mipData = texture.mipLevels[level]!;
          if (mipData.length !== lw * lh * 4) break;
          gl.texImage2D(gl.TEXTURE_2D, level, internalFmt, lw, lh, 0, gl.RGBA, srcType, mipData);
          uploadedMips++;
          if (lw <= 1 && lh <= 1) break;
          lw = Math.max(1, lw >> 1);
          lh = Math.max(1, lh >> 1);
        }
        mipCount = Math.max(1, uploadedMips);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 0);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, mipCount - 1);
      } else {
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, texture.width, texture.height, 0, gl.RGBA, srcType, texture.pixels);
      }

      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, textureWrap(gl, texture.wrapS));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, textureWrap(gl, texture.wrapT));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, textureFilter(gl, texture.magFilter));
      const canAutoMip = !isFloat || this.supportsHalfFloatColorBuffer;
      const hasMips = mipCount > 1 || (texture.generateMipmaps && canAutoMip);
      const minFilter = hasMips
        ? texture.minFilter === 'nearest' ? gl.NEAREST_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR
        : textureFilter(gl, texture.minFilter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
      if (mipCount === 1 && texture.generateMipmaps && canAutoMip) {
        gl.generateMipmap(gl.TEXTURE_2D);
        mipCount = Math.floor(Math.log2(Math.max(texture.width, texture.height))) + 1;
      }
      if (this.anisotropicExt && hasMips && texture.minFilter === 'linear' && texture.anisotropy > 1) {
        gl.texParameterf(
          gl.TEXTURE_2D,
          this.anisotropicExt.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(this.maxAnisotropy, texture.anisotropy),
        );
      }
      const resource: TextureResource = {
        texture: gpuTexture,
        version: texture.version,
        mipCount,
        unsubscribeDispose: () => {},
      };
      this.textureResources.set(texture, resource);
      resource.unsubscribeDispose = texture.onDispose(() => this.releaseTextureResource(texture, resource));
      gl.bindTexture(gl.TEXTURE_2D, null);
      return resource;
    } catch (error) {
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.deleteTexture(gpuTexture);
      throw error;
    }
  }

  private releaseTextureResource(texture: TextureUploadSource2D, resource: TextureResource): void {
    resource.unsubscribeDispose();
    this.textureResources.delete(texture);
    if (this.gl && !this.lost) this.gl.deleteTexture(resource.texture);
  }

  private getShadowTarget(resolution: number, cascades: number): RenderTarget2D {
    const gridSize = Math.ceil(Math.sqrt(cascades));
    const atlasSize = resolution * gridSize;
    if (this.shadowTarget &&
        (this.shadowTarget.width !== atlasSize || this.shadowTarget.height !== atlasSize)) {
      this.shadowTarget.dispose();
    }
    if (!this.shadowTarget) {
      this.shadowTarget = this.createRenderTarget(atlasSize, atlasSize, {
        colorBuffer: false,
        depthBuffer: true,
      });
    }
    return this.shadowTarget;
  }

  private updateShadowCamera(
    scene: Scene,
    light: DirectionalLight,
    direction: Float32Array,
    camera: Camera,
  ): void {
    this.shadowBounds.makeEmpty();
    scene.traverse((node) => {
      if (!(node instanceof Mesh) || !node.castShadow || !this.isVisibleInHierarchy(node) ||
          node.geometry.disposed || node.material.disposed) return;
      if (node.geometry.boundsDirty) node.geometry.computeBoundingSphere();
      const localSphere = node.geometry.boundingSphere;
      this.worldSphere.center.copy(localSphere.center).applyMatrix4(node.worldMatrix);
      const e = node.worldMatrix.elements;
      const scale = Math.max(
        Math.hypot(e[0]!, e[1]!, e[2]!),
        Math.hypot(e[4]!, e[5]!, e[6]!),
        Math.hypot(e[8]!, e[9]!, e[10]!),
      );
      this.shadowExtent.set(localSphere.radius * scale, localSphere.radius * scale, localSphere.radius * scale);
      this.shadowBounds.expandByPoint(this.shadowPoint.copy(this.worldSphere.center).sub(this.shadowExtent));
      this.shadowBounds.expandByPoint(this.shadowPoint.copy(this.worldSphere.center).add(this.shadowExtent));
    });

    this.lightDirectionScratch.set(direction[0]!, direction[1]!, direction[2]!).normalize();
    if (this.lightDirectionScratch.lengthSquared() === 0) this.lightDirectionScratch.set(0, 1, 0);
    this.cameraInverseViewProjection.copy(this.viewProjection).invert();
    const cameraNear = camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera
      ? camera.near
      : 0.1;
    const cameraFar = camera instanceof PerspectiveCamera || camera instanceof OrthographicCamera
      ? camera.far
      : light.shadow.far;
    const effectiveFar = Math.min(cameraFar, light.shadow.far);
    if (!Number.isFinite(cameraNear) || !Number.isFinite(cameraFar) ||
        cameraNear <= 0 || cameraFar <= cameraNear || effectiveFar <= cameraNear) {
      throw new RangeError('Cascaded shadows require a finite camera range that extends beyond the near plane.');
    }
    const cascadeCount = light.shadow.cascades;
    const gridSize = Math.ceil(Math.sqrt(cascadeCount));
    let sliceNear = cameraNear;
    this.shadowCascadeCount = cascadeCount;

    for (let corner = 0; corner < 4; corner++) {
      const x = (corner & 1) === 0 ? -1 : 1;
      const y = (corner & 2) === 0 ? -1 : 1;
      this.cameraNearCorners[corner]!.set(x, y, -1).applyMatrix4(this.cameraInverseViewProjection);
      this.cameraFarCorners[corner]!.set(x, y, 1).applyMatrix4(this.cameraInverseViewProjection);
    }

    const logNear = Math.max(cameraNear, 0.25);
    for (let cascade = 0; cascade < cascadeCount; cascade++) {
      const fraction = (cascade + 1) / cascadeCount;
      const logarithmic = logNear * (effectiveFar / logNear) ** fraction;
      const uniform = logNear + (effectiveFar - logNear) * fraction;
      const sliceFar = cascade === cascadeCount - 1 ? effectiveFar : logarithmic * 0.85 + uniform * 0.15;
      this.cascadeSplits[cascade] = sliceFar;
      this.cascadeRects[cascade * 4] = 1 / gridSize;
      this.cascadeRects[cascade * 4 + 1] = 1 / gridSize;
      this.cascadeRects[cascade * 4 + 2] = (cascade % gridSize) / gridSize;
      this.cascadeRects[cascade * 4 + 3] = Math.floor(cascade / gridSize) / gridSize;

      const nearFraction = (sliceNear - cameraNear) / (cameraFar - cameraNear);
      const farFraction = (sliceFar - cameraNear) / (cameraFar - cameraNear);
      this.cascadeCenter.set(0, 0, 0);
      for (let corner = 0; corner < 4; corner++) {
        const nearCorner = this.cameraNearCorners[corner]!;
        const farCorner = this.cameraFarCorners[corner]!;
        this.cascadeRay.copy(farCorner).sub(nearCorner);
        const sliceNearCorner = this.cascadeCorners[corner]!
          .copy(this.cascadeRay).multiplyScalar(nearFraction).add(nearCorner);
        const sliceFarCorner = this.cascadeCorners[corner + 4]!
          .copy(this.cascadeRay).multiplyScalar(farFraction).add(nearCorner);
        this.cascadeCenter.add(sliceNearCorner).add(sliceFarCorner);
      }
      this.cascadeCenter.multiplyScalar(1 / 8);

      let radius = 0;
      for (const point of this.cascadeCorners) radius = Math.max(radius, point.distanceTo(this.cascadeCenter));
      this.shadowCamera.position.copy(this.lightDirectionScratch)
        .multiplyScalar(light.shadow.far * 0.5)
        .add(this.cascadeCenter);
      this.shadowCamera.lookAt(this.cascadeCenter);
      this.shadowCamera.updateWorldMatrix(true);
      this.lightView.copy(this.shadowCamera.worldMatrix).invert();

      let minX = Infinity; let maxX = -Infinity;
      let minY = Infinity; let maxY = -Infinity;
      for (const point of this.cascadeCorners) {
        this.lightSpacePoint.copy(point).applyMatrix4(this.lightView);
        minX = Math.min(minX, this.lightSpacePoint.x);
        maxX = Math.max(maxX, this.lightSpacePoint.x);
        minY = Math.min(minY, this.lightSpacePoint.y);
        maxY = Math.max(maxY, this.lightSpacePoint.y);
      }
      let minZ = Infinity; let maxZ = -Infinity;
      if (!this.shadowBounds.isEmpty()) {
        for (let corner = 0; corner < 8; corner++) {
          this.lightSpacePoint.set(
            (corner & 1) === 0 ? this.shadowBounds.min.x : this.shadowBounds.max.x,
            (corner & 2) === 0 ? this.shadowBounds.min.y : this.shadowBounds.max.y,
            (corner & 4) === 0 ? this.shadowBounds.min.z : this.shadowBounds.max.z,
          ).applyMatrix4(this.lightView);
          minZ = Math.min(minZ, this.lightSpacePoint.z);
          maxZ = Math.max(maxZ, this.lightSpacePoint.z);
        }
      }
      if (!Number.isFinite(minZ) || !Number.isFinite(maxZ)) {
        minZ = -radius;
        maxZ = radius;
      }
      const size = Math.max(maxX - minX, maxY - minY, light.shadow.size / cascadeCount, 0.01) * 1.05;
      const texelSize = size / light.shadow.resolution;
      const centerX = Math.round(((minX + maxX) * 0.5) / texelSize) * texelSize;
      const centerY = Math.round(((minY + maxY) * 0.5) / texelSize) * texelSize;
      const depthPadding = Math.max(radius * 0.1, 1);
      const near = Math.max(light.shadow.near, -maxZ - depthPadding);
      const far = Math.min(light.shadow.far, Math.max(near + 0.01, -minZ + depthPadding));
      this.lightProjection.makeOrthographic(
        centerX - size / 2,
        centerX + size / 2,
        centerY + size / 2,
        centerY - size / 2,
        near,
        Math.max(near + 0.01, far),
      );
      this.shadowMatrices[cascade]!.copy(this.lightProjection).multiply(this.lightView);
      sliceNear = sliceFar;
    }
    for (let cascade = cascadeCount; cascade < 4; cascade++) {
      this.shadowMatrices[cascade]!.copy(this.shadowMatrices[cascadeCount - 1]!);
      this.cascadeSplits[cascade] = effectiveFar;
      this.cascadeRects.set(this.cascadeRects.subarray((cascadeCount - 1) * 4, cascadeCount * 4), cascade * 4);
    }
  }

  private renderShadowMap(
    gl: WebGL2RenderingContext,
    scene: Scene,
    target: RenderTarget2D,
    resolution: number,
    cascades: number,
  ): void {
    const targetResource = this.renderTargetResources.get(target);
    if (!targetResource?.depthTexture) throw new Error('Shadow render target is missing its depth attachment.');
    const gridSize = Math.ceil(Math.sqrt(cascades));
    gl.bindFramebuffer(gl.FRAMEBUFFER, targetResource.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    try {
      for (let cascade = 0; cascade < cascades; cascade++) {
        const tileX = cascade % gridSize;
        const tileY = Math.floor(cascade / gridSize);
        const x = tileX * resolution;
        const y = tileY * resolution;
        gl.viewport(x, y, resolution, resolution);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x, y, resolution, resolution);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.useProgram(this.depthProgram);
        gl.uniformMatrix4fv(
          this.getDepthUniform('uLightViewProjection'),
          false,
          Float32Array.from(this.shadowMatrices[cascade]!.elements),
        );
        scene.traverse((node) => {
          if (!(node instanceof Mesh) || !node.castShadow || !this.isVisibleInHierarchy(node) ||
              node.geometry.disposed || node.material.disposed) return;
          const isInstanced = node instanceof InstancedMesh;
          if (isInstanced && node.count <= 0) return;
          const resource = this.getGeometryResource(gl, node.geometry);
          const instResource = isInstanced ? this.getInstancedResource(gl, node, resource) : null;
          const baseTexture = node.material.map ? this.getMaterialTexture(gl, node.material.map) : null;
          gl.uniformMatrix4fv(
            this.getDepthUniform('uModel'),
            false,
            Float32Array.from(node.worldMatrix.elements),
          );
          gl.uniform1i(this.getDepthUniform('uInstanced'), instResource ? 1 : 0);
          if (node instanceof SkinnedMesh) {
            const hasBones = resource.hasSkinning && Math.min(MAX_GPU_BONES, node.boneCount) > 0;
            gl.uniform1i(this.getDepthUniform('uSkinned'), hasBones ? 1 : 0);
            if (hasBones) {
              gl.uniformMatrix4fv(this.getDepthUniform('uBoneMatrices[0]'), false, node.boneMatrices);
            }
            gl.uniform4fv(this.getDepthUniform('uMorphWeights'), node.morphTargetWeights);
          } else {
            gl.uniform1i(this.getDepthUniform('uSkinned'), 0);
            gl.uniform4f(this.getDepthUniform('uMorphWeights'), 0, 0, 0, 0);
          }
          gl.uniform1i(this.getDepthUniform('uHasBaseMap'), baseTexture ? 1 : 0);
          gl.uniform1i(this.getDepthUniform('uBaseMap'), 0);
          gl.uniform1i(
            this.getDepthUniform('uAlphaMode'),
            node.material.alphaMode === 'opaque' ? 0 : node.material.alphaMode === 'mask' ? 1 : 2,
          );
          gl.uniform1f(this.getDepthUniform('uOpacity'), node.material.opacity);
          gl.uniform1f(this.getDepthUniform('uAlphaTest'), node.material.alphaTest);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, baseTexture?.texture ?? null);
          if (node.material.side === 'double') gl.disable(gl.CULL_FACE);
          else gl.enable(gl.CULL_FACE);
          gl.bindVertexArray(instResource ? instResource.vao : resource.vao);
          if (instResource) {
            const instanceCount = (node as InstancedMesh).count;
            if (resource.indexed) {
              gl.drawElementsInstanced(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0, instanceCount);
            } else {
              gl.drawArraysInstanced(gl.TRIANGLES, 0, resource.drawCount, instanceCount);
            }
            this.info.drawCalls++;
            this.info.triangles += (resource.drawCount / 3) * instanceCount;
          } else {
            if (resource.indexed) gl.drawElements(gl.TRIANGLES, resource.drawCount, resource.indexType!, 0);
            else gl.drawArrays(gl.TRIANGLES, 0, resource.drawCount);
            this.info.drawCalls++;
            this.info.triangles += resource.drawCount / 3;
          }
        });
      }
    } finally {
      gl.disable(gl.SCISSOR_TEST);
      gl.bindVertexArray(null);
      gl.enable(gl.CULL_FACE);
    }
  }

  private collectLighting(scene: Scene): Lighting {
    const {
      ambient,
      ground,
      directions,
      directionalColors,
      pointPositions,
      pointColors,
      pointRanges,
      spotPositions,
      spotColors,
      spotRanges,
      spotDirections,
      spotInnerCosines,
      spotOuterCosines,
    } = this.lighting;
    ambient[0] = 0.025; ambient[1] = 0.025; ambient[2] = 0.03;
    ground[0] = 0.02; ground[1] = 0.02; ground[2] = 0.025;
    directions.fill(0);
    directionalColors.fill(0);
    pointPositions.fill(0);
    pointColors.fill(0);
    pointRanges.fill(0);
    spotPositions.fill(0);
    spotColors.fill(0);
    spotRanges.fill(0);
    spotDirections.fill(0);
    spotInnerCosines.fill(0);
    spotOuterCosines.fill(0);
    this.lighting.pointCount = 0;
    this.lighting.spotCount = 0;
    this.lighting.directionalCount = 0;
    this.lighting.shadowDirectionalIndex = 0;
    this.lighting.shadowLight = null;
    const camX = this.activeCameraPos[0] ?? 0;
    const camY = this.activeCameraPos[1] ?? 0;
    const camZ = this.activeCameraPos[2] ?? 0;
    const pointCandidates: Array<{ node: PointLight; score: number }> = [];
    const spotCandidates: Array<{ node: SpotLight; score: number }> = [];
    const computePriorityScore = (wx: number, wy: number, wz: number, range: number, luma: number): number => {
      const dx = wx - camX;
      const dy = wy - camY;
      const dz = wz - camZ;
      const distSq = dx * dx + dy * dy + dz * dz;
      const effRange = range > 0 ? range : 1000;
      this.worldSphere.center.set(wx, wy, wz);
      this.worldSphere.radius = effRange;
      const inView = this.frustum.intersectsSphere(this.worldSphere);
      const viewBoost = inView ? 4.0 : 0.25;
      const rangeFactor = range > 0 ? Math.min(1, (range * range) / Math.max(distSq, 1)) : 1;
      return viewBoost * Math.max(luma, 0.001) * (1 / (1 + distSq * 0.004)) * (0.25 + rangeFactor);
    };
    scene.traverse((node) => {
      if (!this.isVisibleInHierarchy(node)) return;
      if (node instanceof AmbientLight) {
        ambient[0] = ambient[0]! + srgbToLinear(node.color.r) * node.intensity;
        ambient[1] = ambient[1]! + srgbToLinear(node.color.g) * node.intensity;
        ambient[2] = ambient[2]! + srgbToLinear(node.color.b) * node.intensity;
      } else if (node instanceof HemisphereLight) {
        ambient[0] = ambient[0]! + srgbToLinear(node.color.r) * node.intensity;
        ambient[1] = ambient[1]! + srgbToLinear(node.color.g) * node.intensity;
        ambient[2] = ambient[2]! + srgbToLinear(node.color.b) * node.intensity;
        ground[0] = ground[0]! + srgbToLinear(node.groundColor.r) * node.intensity;
        ground[1] = ground[1]! + srgbToLinear(node.groundColor.g) * node.intensity;
        ground[2] = ground[2]! + srgbToLinear(node.groundColor.b) * node.intensity;
      } else if (node instanceof DirectionalLight) {
        if (this.lighting.directionalCount >= 4) {
          throw new RangeError('The WebGL2 renderer supports at most four visible DirectionalLight instances.');
        }
        const index = this.lighting.directionalCount++;
        const offset = index * 3;
        const worldDirection = this.lightDirectionScratch.copy(node.localDirection)
          .transformDirection(node.worldMatrix).multiplyScalar(-1);
        directions[offset] = worldDirection.x;
        directions[offset + 1] = worldDirection.y;
        directions[offset + 2] = worldDirection.z;
        directionalColors[offset] = srgbToLinear(node.color.r) * node.intensity;
        directionalColors[offset + 1] = srgbToLinear(node.color.g) * node.intensity;
        directionalColors[offset + 2] = srgbToLinear(node.color.b) * node.intensity;
        if (node.castShadow) {
          if (this.lighting.shadowLight) {
            throw new RangeError('The WebGL2 renderer supports shadow casting from only one DirectionalLight at a time.');
          }
          this.lighting.shadowLight = node;
          this.lighting.shadowDirectionalIndex = index;
        }
      } else if (node instanceof SpotLight) {
        const w = node.worldMatrix.elements;
        const luma = (srgbToLinear(node.color.r) * 0.2126 + srgbToLinear(node.color.g) * 0.7152 + srgbToLinear(node.color.b) * 0.0722) * node.intensity;
        spotCandidates.push({ node, score: computePriorityScore(w[12]!, w[13]!, w[14]!, node.range, luma) });
      } else if (node instanceof PointLight) {
        const w = node.worldMatrix.elements;
        const luma = (srgbToLinear(node.color.r) * 0.2126 + srgbToLinear(node.color.g) * 0.7152 + srgbToLinear(node.color.b) * 0.0722) * node.intensity;
        pointCandidates.push({ node, score: computePriorityScore(w[12]!, w[13]!, w[14]!, node.range, luma) });
      }
    });
    if (pointCandidates.length > MAX_POINT_LIGHTS) {
      pointCandidates.sort((a, b) => b.score - a.score);
    }
    const activePts = Math.min(MAX_POINT_LIGHTS, pointCandidates.length);
    for (let index = 0; index < activePts; index++) {
      const node = pointCandidates[index]!.node;
      const offset = index * 3;
      const world = node.worldMatrix.elements;
      pointPositions[offset] = world[12]!;
      pointPositions[offset + 1] = world[13]!;
      pointPositions[offset + 2] = world[14]!;
      pointColors[offset] = srgbToLinear(node.color.r) * node.intensity;
      pointColors[offset + 1] = srgbToLinear(node.color.g) * node.intensity;
      pointColors[offset + 2] = srgbToLinear(node.color.b) * node.intensity;
      pointRanges[index] = node.range;
    }
    this.lighting.pointCount = activePts;
    if (spotCandidates.length > MAX_SPOT_LIGHTS) {
      spotCandidates.sort((a, b) => b.score - a.score);
    }
    const activeSpots = Math.min(MAX_SPOT_LIGHTS, spotCandidates.length);
    for (let index = 0; index < activeSpots; index++) {
      const node = spotCandidates[index]!.node;
      const offset = index * 3;
      const world = node.worldMatrix.elements;
      spotPositions[offset] = world[12]!;
      spotPositions[offset + 1] = world[13]!;
      spotPositions[offset + 2] = world[14]!;
      spotColors[offset] = srgbToLinear(node.color.r) * node.intensity;
      spotColors[offset + 1] = srgbToLinear(node.color.g) * node.intensity;
      spotColors[offset + 2] = srgbToLinear(node.color.b) * node.intensity;
      spotRanges[index] = node.range;
      const spotDirection = this.lightDirectionScratch.copy(node.localDirection).transformDirection(node.worldMatrix);
      spotDirections[offset] = spotDirection.x;
      spotDirections[offset + 1] = spotDirection.y;
      spotDirections[offset + 2] = spotDirection.z;
      spotInnerCosines[index] = Math.cos(node.angle * (1 - node.penumbra));
      spotOuterCosines[index] = Math.cos(node.angle);
    }
    this.lighting.spotCount = activeSpots;
    this.info.activePointLights = activePts;
    this.info.activeSpotLights = activeSpots;
    this.info.culledLights = (pointCandidates.length - activePts) + (spotCandidates.length - activeSpots);
    if (this.lighting.directionalCount === 0) {
      directions[0] = 0.35; directions[1] = 0.8; directions[2] = 0.45;
      directionalColors[0] = srgbToLinear(0.9);
      directionalColors[1] = srgbToLinear(0.86);
      directionalColors[2] = srgbToLinear(0.78);
      this.lighting.directionalCount = 1;
    }
    return this.lighting;
  }

  private setMatrix4(name: string, value: ArrayLike<number>): void {
    const gl = this.requireContext();
    for (let i = 0; i < 16; i++) this.matrix4Scratch[i] = value[i]!;
    gl.uniformMatrix4fv(this.getUniform(name), false, this.matrix4Scratch);
  }

  private setMatrix3(name: string, value: ArrayLike<number>): void {
    const gl = this.requireContext();
    for (let i = 0; i < 9; i++) this.matrix3Scratch[i] = value[i]!;
    gl.uniformMatrix3fv(this.getUniform(name), false, this.matrix3Scratch);
  }

  private setVector3(name: string, value: ArrayLike<number>): void {
    const gl = this.requireContext();
    gl.uniform3f(this.getUniform(name), value[0]!, value[1]!, value[2]!);
  }

  private setVector2(name: string, value: ArrayLike<number>): void {
    const gl = this.requireContext();
    gl.uniform2f(this.getUniform(name), value[0]!, value[1]!);
  }

  private getMaterialTexture(gl: WebGL2RenderingContext, source: TextureSource2D): MaterialTexture {
    if (source.disposed) throw new Error('Cannot render with a disposed texture source.');
    if (source instanceof Texture2D) {
      return { texture: this.getTextureResource(gl, source).texture, decodeSrgb: false };
    }
    if (source instanceof RenderTarget2D) {
      if (source === this.currentRenderTarget) {
        throw new Error('A render target cannot be sampled while it is the active render destination.');
      }
      const resource = this.renderTargetResources.get(source);
      if (!resource) throw new Error('Render-target textures must be created by this renderer.');
      if (!resource.colorTexture) throw new Error('A depth-only render target cannot be used as a material map.');
      return { texture: resource.colorTexture, decodeSrgb: true };
    }
    throw new TypeError('Unsupported material texture source.');
  }

  private getUniform(name: string): WebGLUniformLocation | null {
    if (!this.uniforms.has(name)) {
      this.uniforms.set(name, this.requireContext().getUniformLocation(this.program!, name));
    }
    return this.uniforms.get(name)!;
  }

  private getDepthUniform(name: string): WebGLUniformLocation | null {
    if (!this.depthProgram) throw new Error('Depth shader program is not initialized.');
    if (!this.depthUniforms.has(name)) {
      this.depthUniforms.set(name, this.requireContext().getUniformLocation(this.depthProgram, name));
    }
    return this.depthUniforms.get(name)!;
  }

  private getOutlineUniform(name: string): WebGLUniformLocation | null {
    if (!this.outlineProgram) throw new Error('Outline shader program is not initialized.');
    if (!this.outlineUniforms.has(name)) {
      this.outlineUniforms.set(name, this.requireContext().getUniformLocation(this.outlineProgram, name));
    }
    return this.outlineUniforms.get(name)!;
  }

  private createProgram(
    gl: WebGL2RenderingContext,
    vertexSource = vertexShaderSource,
    fragmentSource = fragmentShaderSource,
  ): WebGLProgram {
    const vertexShader = this.compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    let fragmentShader: WebGLShader;
    try {
      fragmentShader = this.compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    } catch (error) {
      gl.deleteShader(vertexShader);
      throw error;
    }
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      throw new Error('WebGL2 failed to allocate a shader program.');
    }
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.bindAttribLocation(program, 0, 'aPosition');
    gl.bindAttribLocation(program, 1, 'aNormal');
    gl.bindAttribLocation(program, 2, 'aUV');
    gl.bindAttribLocation(program, 3, 'aTangent');
    gl.bindAttribLocation(program, 4, 'aInstanceCol0');
    gl.bindAttribLocation(program, 5, 'aInstanceCol1');
    gl.bindAttribLocation(program, 6, 'aInstanceCol2');
    gl.bindAttribLocation(program, 7, 'aInstanceCol3');
    gl.bindAttribLocation(program, 8, 'aInstanceColor');
    gl.bindAttribLocation(program, 9, 'aColor');
    gl.bindAttribLocation(program, 10, 'aSkinIndices');
    gl.bindAttribLocation(program, 11, 'aSkinWeights');
    gl.bindAttribLocation(program, 12, 'aMorphDelta0');
    gl.bindAttribLocation(program, 13, 'aMorphDelta1');
    gl.bindAttribLocation(program, 14, 'aMorphDelta2');
    gl.bindAttribLocation(program, 15, 'aMorphDelta3');
    gl.linkProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const message = gl.getProgramInfoLog(program) ?? 'Unknown shader program link error.';
      gl.deleteProgram(program);
      throw new Error(`WebGL2 program link failed: ${message}`);
    }
    return program;
  }

  private compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('WebGL2 failed to allocate a shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(shader) ?? 'Unknown shader compilation error.';
      gl.deleteShader(shader);
      throw new Error(`WebGL2 shader compilation failed: ${message}`);
    }
    return shader;
  }

  private requireContext(): WebGL2RenderingContext {
    if (this.lost) throw new Error('WebGL2 context was lost. Recreate the renderer after context restoration.');
    if (!this.gl || !this.program) throw new Error('Initialize WebGL2Renderer before rendering.');
    return this.gl;
  }
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function textureFilter(gl: WebGL2RenderingContext, filter: Texture2D['magFilter']): number {
  return filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
}

function textureWrap(gl: WebGL2RenderingContext, wrap: Texture2D['wrapS']): number {
  if (wrap === 'repeat') return gl.REPEAT;
  if (wrap === 'mirror') return gl.MIRRORED_REPEAT;
  return gl.CLAMP_TO_EDGE;
}
