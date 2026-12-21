import { preprocessShader } from './ShaderLibrary.js';
import type { ShaderLanguage } from './ShaderChunks.js';

export type SpecialEffectShaderId =
  | 'dissolve'
  | 'hologram'
  | 'energy_shield'
  | 'force_field'
  | 'heat_haze'
  | 'rim_xray';

export interface SpecialEffectShaderSpec {
  readonly id: SpecialEffectShaderId;
  readonly label: string;
  readonly description: string;
  readonly uniforms: Readonly<Record<string, number | readonly number[]>>;
  readonly transparent: boolean;
  readonly doubleSided: boolean;
}

export const SPECIAL_EFFECT_SHADERS: Record<SpecialEffectShaderId, SpecialEffectShaderSpec> = {
  dissolve: {
    id: 'dissolve',
    label: 'Emissive Threshold Dissolve',
    description: 'FBM noise dissolve mask with incandescent burning edge glow.',
    uniforms: { uTime: 0, uThreshold: 0.38, uEdgeWidth: 0.09, uBaseColor: [0.35, 0.42, 0.5], uGlowColor: [1.8, 0.55, 0.12] },
    transparent: false,
    doubleSided: true,
  },
  hologram: {
    id: 'hologram',
    label: 'Tactical Sci-Fi Hologram',
    description: 'Fresnel rim projection with scrolling horizontal scanlines and flicker.',
    uniforms: { uTime: 0, uColor: [0.16, 0.85, 1.4], uOpacity: 0.65 },
    transparent: true,
    doubleSided: true,
  },
  energy_shield: {
    id: 'energy_shield',
    label: 'Voronoi Cellular Energy Shield',
    description: 'Animated hexagonal Voronoi impact lattice with grazing Fresnel glow.',
    uniforms: { uTime: 0, uColor: [0.22, 0.68, 1.5], uOpacity: 0.58 },
    transparent: true,
    doubleSided: true,
  },
  force_field: {
    id: 'force_field',
    label: 'Pulsing Containment Force Field',
    description: 'Smooth undulating interference field with high-energy rim contours.',
    uniforms: { uTime: 0, uColor: [0.38, 0.92, 0.72], uOpacity: 0.52 },
    transparent: true,
    doubleSided: true,
  },
  heat_haze: {
    id: 'heat_haze',
    label: 'Thermal Exhaust Heat Shimmer',
    description: 'Rising FBM thermal turbulence distortion ribbon for jet exhaust and fire.',
    uniforms: { uTime: 0, uColor: [1.4, 0.72, 0.35], uOpacity: 0.34 },
    transparent: true,
    doubleSided: true,
  },
  rim_xray: {
    id: 'rim_xray',
    label: 'Tactical Rim X-Ray Silhouette',
    description: 'View-dependent Fresnel wireframe/diagnostic X-ray scanner shader.',
    uniforms: { uTime: 0, uColor: [0.25, 0.95, 0.55], uOpacity: 0.72 },
    transparent: true,
    doubleSided: true,
  },
};

const STANDARD_VERTEX_GLSL = `#version 300 es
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

function fragmentBodyForEffect(id: SpecialEffectShaderId, language: ShaderLanguage): string {
  if (language === 'wgsl') {
    const wgslBodies: Record<SpecialEffectShaderId, string> = {
      dissolve: `@group(0) @binding(0) var<uniform> uTime: f32;
#include <noise_hash>
#include <noise_value_fbm>
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let n = fbm2D(uv * 5.0, 4);
  let cut = fract(uTime * 0.18);
  if (n < cut) { discard; }
  let edge = 1.0 - smoothstep(cut, cut + 0.08, n);
  return vec4f(mix(vec3f(0.35, 0.42, 0.5), vec3f(1.8, 0.55, 0.12), edge), 1.0);
}`,
      hologram: `@group(0) @binding(0) var<uniform> uTime: f32;
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let scan = 0.55 + 0.45 * sin(uv.y * 120.0 - uTime * 8.0);
  return vec4f(vec3f(0.16, 0.85, 1.4) * scan, 0.65);
}`,
      energy_shield: `@group(0) @binding(0) var<uniform> uTime: f32;
#include <noise_hash>
#include <noise_voronoi>
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let cell = voronoiEdge(uv * 8.0, uTime * 0.6, 0.12);
  let grid = 1.0 - smoothstep(0.02, 0.12, cell);
  return vec4f(vec3f(0.22, 0.68, 1.5) * (0.25 + grid * 1.4), 0.58);
}`,
      force_field: `@group(0) @binding(0) var<uniform> uTime: f32;
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let pulse = 0.5 + 0.5 * sin(uv.y * 18.0 + uTime * 4.0);
  return vec4f(vec3f(0.38, 0.92, 0.72) * (0.35 + pulse * 0.7), 0.52);
}`,
      heat_haze: `@group(0) @binding(0) var<uniform> uTime: f32;
#include <noise_hash>
#include <noise_value_fbm>
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let w = fbm2D(uv * 6.0 + vec2f(0.0, -uTime * 1.4), 3);
  return vec4f(vec3f(1.2, 0.65, 0.25) * w, 0.34);
}`,
      rim_xray: `@group(0) @binding(0) var<uniform> uTime: f32;
@fragment fn fragmentMain(@location(0) uv: vec2f) -> @location(0) vec4f {
  let s = 0.6 + 0.4 * sin(uv.y * 30.0 + uTime * 3.0);
  return vec4f(vec3f(0.25, 0.95, 0.55) * s, 0.72);
}`,
    };
    return wgslBodies[id];
  }

  const glslBodies: Record<SpecialEffectShaderId, string> = {
    dissolve: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform float uThreshold;
uniform float uEdgeWidth;
uniform vec3 uBaseColor;
uniform vec3 uGlowColor;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
#include <noise_hash>
#include <noise_value_fbm>
void main() {
  float n = fbm2D(vUV * 5.5, 4);
  float cut = clamp(uThreshold > 0.001 ? uThreshold : (0.15 + 0.65 * (0.5 + 0.5 * sin(uTime * 0.8))), 0.02, 0.95);
  if (n < cut) discard;
  float edge = 1.0 - smoothstep(cut, cut + uEdgeWidth, n);
  vec3 N = normalize(vNormal);
  float shade = 0.35 + 0.65 * max(dot(N, normalize(vec3(0.5, 0.8, 0.4))), 0.0);
  vec3 col = mix(uBaseColor * shade, uGlowColor * 1.8, edge);
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, 1.0);
}`,
    hologram: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(abs(N), V), 0.0), 2.2);
  float scan = 0.55 + 0.45 * sin(vWorldPosition.y * 42.0 - uTime * 9.0);
  float flicker = 0.9 + 0.1 * sin(uTime * 23.0);
  vec3 col = uColor * (0.3 + fresnel * 1.6) * scan * flicker;
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, clamp(uOpacity * (0.35 + fresnel * 0.85), 0.05, 1.0));
}`,
    energy_shield: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
#include <noise_hash>
#include <noise_voronoi>
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(abs(N), V), 0.0), 2.8);
  float hex = voronoiEdge(vUV * 9.0, uTime * 0.75, 0.14);
  float lattice = 1.0 - smoothstep(0.02, 0.14, hex);
  vec3 col = uColor * (0.25 + lattice * 1.35 + fresnel * 1.6);
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, clamp(uOpacity * (0.22 + lattice * 0.5 + fresnel * 0.7), 0.05, 1.0));
}`,
    force_field: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float fresnel = pow(1.0 - max(dot(abs(N), V), 0.0), 2.4);
  float wave = 0.5 + 0.5 * sin(vWorldPosition.y * 14.0 - uTime * 4.5 + sin(vWorldPosition.x * 6.0));
  vec3 col = uColor * (0.28 + wave * 0.6 + fresnel * 1.45);
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, clamp(uOpacity * (0.25 + fresnel * 0.75), 0.05, 1.0));
}`,
    heat_haze: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
#include <noise_hash>
#include <noise_value_fbm>
void main() {
  float rise = fbm2D(vUV * vec2(6.0, 3.0) + vec2(0.0, -uTime * 1.8), 4);
  float mask = smoothstep(0.25, 0.85, rise) * (1.0 - vUV.y * 0.65);
  vec3 col = uColor * (0.4 + mask * 1.3);
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, clamp(uOpacity * mask, 0.0, 1.0));
}`,
    rim_xray: `#version 300 es
precision highp float;
in vec3 vNormal;
in vec3 vWorldPosition;
in vec2 vUV;
uniform float uTime;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCameraPosition;
uniform bool uLinearHdrOutput;
out vec4 outColor;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPosition - vWorldPosition);
  float rim = pow(1.0 - max(dot(abs(N), V), 0.0), 1.8);
  vec3 col = uColor * (0.15 + rim * 1.5);
  if (!uLinearHdrOutput) col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  outColor = vec4(col, clamp(uOpacity * (0.18 + rim * 0.85), 0.05, 1.0));
}`,
  };
  return glslBodies[id];
}

export interface CompiledSpecialEffectShader {
  readonly spec: SpecialEffectShaderSpec;
  readonly vertexShader: string;
  readonly fragmentShader: string;
}

/**
 * Generates a dual GLSL/WGSL shader ready for `ShaderMaterial` using `@aether3d/shaders`.
 */
export function createSpecialEffectShader(
  id: SpecialEffectShaderId,
  language: ShaderLanguage = 'glsl',
): CompiledSpecialEffectShader {
  const spec = SPECIAL_EFFECT_SHADERS[id];
  const rawFrag = fragmentBodyForEffect(id, language);
  const compiledFrag = preprocessShader(rawFrag, { language }).code;
  return {
    spec,
    vertexShader: STANDARD_VERTEX_GLSL,
    fragmentShader: compiledFrag,
  };
}
