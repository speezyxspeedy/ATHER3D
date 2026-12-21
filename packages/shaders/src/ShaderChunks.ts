import { NOISE_SHADER_CHUNKS } from './NoiseChunks.js';
import { STYLIZED_SHADER_CHUNKS } from './StylizedChunks.js';
import { PROCEDURAL_SURFACE_CHUNKS } from './ProceduralSurfaceChunks.js';
import { VOLUMETRIC_SHADER_CHUNKS } from './VolumetricChunks.js';
import { RESEARCH_SHADER_CHUNKS } from './ResearchChunks.js';

export type ShaderLanguage = 'glsl' | 'wgsl';

export interface ShaderChunkPair {
  glsl: string;
  wgsl: string;
}

export const BUILTIN_SHADER_CHUNKS: Record<string, ShaderChunkPair> = {
  color_space: {
    glsl: `vec3 srgbToLinear(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(2.2));
}
vec3 linearToSrgb(vec3 c) {
  return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
}`,
    wgsl: `fn srgbToLinear(color: vec3f) -> vec3f {
  let low = color / 12.92;
  let high = pow((max(color, vec3f(0.0)) + vec3f(0.055)) / 1.055, vec3f(2.4));
  return select(high, low, color <= vec3f(0.04045));
}
fn linearToSrgb(color: vec3f) -> vec3f {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, color <= vec3f(0.0031308));
}`,
  },
  tone_mapping: {
    glsl: `vec3 toneMapReinhard(vec3 color, float exposure) {
  vec3 c = color * exposure;
  return c / (vec3(1.0) + c);
}
vec3 toneMapACESFilmic(vec3 color, float exposure) {
  vec3 x = color * exposure;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}`,
    wgsl: `fn toneMapReinhard(color: vec3f, exposure: f32) -> vec3f {
  let c = color * exposure;
  return c / (vec3f(1.0) + c);
}
fn toneMapACESFilmic(color: vec3f, exposure: f32) -> vec3f {
  let x = color * exposure;
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), vec3f(0.0), vec3f(1.0));
}`,
  },
  pbr_ggx: {
    glsl: `const float AETHER_PI = 3.14159265359;
float distributionGGX(vec3 N, vec3 H, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float nDotH = max(dot(N, H), 0.0);
  float denom = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(AETHER_PI * denom * denom, 0.0001);
}
float geometrySchlickGGX(float nDotV, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 0.0001);
}
vec3 fresnelSchlick(float cosTheta, vec3 f0) {
  return f0 + (1.0 - f0) * pow(1.0 - cosTheta, 5.0);
}`,
    wgsl: `const AETHER_PI: f32 = 3.14159265359;
fn distributionGGX(N: vec3f, H: vec3f, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let nDotH = max(dot(N, H), 0.0);
  let denom = nDotH * nDotH * (a2 - 1.0) + 1.0;
  return a2 / max(AETHER_PI * denom * denom, 0.0001);
}
fn geometrySchlickGGX(nDotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 0.0001);
}
fn fresnelSchlick(cosTheta: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(1.0 - cosTheta, 5.0);
}`,
  },
  normal_mapping: {
    glsl: `vec3 perturbNormal(vec3 N, vec4 tangentAttr, vec3 mapSample, vec2 scale) {
  vec3 T = normalize(tangentAttr.xyz - N * dot(N, tangentAttr.xyz));
  vec3 B = normalize(cross(N, T)) * tangentAttr.w;
  vec3 n = mapSample * 2.0 - 1.0;
  n.xy *= scale;
  return normalize(mat3(T, B, N) * normalize(n));
}`,
    wgsl: `fn perturbNormal(N: vec3f, tangentAttr: vec4f, mapSample: vec3f, scale: vec2f) -> vec3f {
  let T = normalize(tangentAttr.xyz - N * dot(N, tangentAttr.xyz));
  let B = normalize(cross(N, T)) * tangentAttr.w;
  var n = mapSample * 2.0 - vec3f(1.0);
  n.x *= scale.x;
  n.y *= scale.y;
  return normalize(mat3x3f(T, B, N) * normalize(n));
}`,
  },
  fog: {
    glsl: `vec3 applyLinearFog(vec3 color, vec3 fogColor, float depth, float nearDist, float farDist) {
  float factor = clamp((depth - nearDist) / max(farDist - nearDist, 0.0001), 0.0, 1.0);
  return mix(color, fogColor, factor);
}`,
    wgsl: `fn applyLinearFog(color: vec3f, fogColor: vec3f, depth: f32, nearDist: f32, farDist: f32) -> vec3f {
  let factor = clamp((depth - nearDist) / max(farDist - nearDist, 0.0001), 0.0, 1.0);
  return mix(color, fogColor, factor);
}`,
  },
  depth: {
    glsl: `float linearizeDepth(float depth, float nearPlane, float farPlane) {
  float z = depth * 2.0 - 1.0;
  return (2.0 * nearPlane * farPlane) / max(farPlane + nearPlane - z * (farPlane - nearPlane), 0.0001);
}`,
    wgsl: `fn linearizeDepth(depth: f32, nearPlane: f32, farPlane: f32) -> f32 {
  return (nearPlane * farPlane) / max(farPlane - depth * (farPlane - nearPlane), 0.0001);
}`,
  },
  fullscreen_vertex: {
    glsl: `out vec2 vUV;
void main() {
  vec2 pos = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = pos;
  gl_Position = vec4(pos * 2.0 - 1.0, 0.0, 1.0);
}`,
    wgsl: `struct FullscreenVertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}
@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> FullscreenVertexOutput {
  var out: FullscreenVertexOutput;
  let x = f32((vertexIndex << 1u) & 2u);
  let y = f32(vertexIndex & 2u);
  out.uv = vec2f(x, 1.0 - y);
  out.position = vec4f(x * 2.0 - 1.0, y * 2.0 - 1.0, 0.0, 1.0);
  return out;
}`,
  },
  pbr_anisotropy: {
    glsl: `float distributionGGXAnisotropic(vec3 N, vec3 T, vec3 B, vec3 H, float roughnessT, float roughnessB) {
  float at = max(roughnessT, 0.04);
  float ab = max(roughnessB, 0.04);
  float tDotH = dot(T, H);
  float bDotH = dot(B, H);
  float nDotH = max(dot(N, H), 0.0);
  float a2 = at * ab;
  vec3 v = vec3(ab * tDotH, at * bDotH, a2 * nDotH);
  float v2 = dot(v, v);
  float w2 = a2 / max(v2, 0.0001);
  return (a2 * w2 * w2) / 3.14159265359;
}`,
    wgsl: `fn distributionGGXAnisotropic(N: vec3f, T: vec3f, B: vec3f, H: vec3f, roughnessT: f32, roughnessB: f32) -> f32 {
  let at = max(roughnessT, 0.04);
  let ab = max(roughnessB, 0.04);
  let tDotH = dot(T, H);
  let bDotH = dot(B, H);
  let nDotH = max(dot(N, H), 0.0);
  let a2 = at * ab;
  let v = vec3f(ab * tDotH, at * bDotH, a2 * nDotH);
  let v2 = dot(v, v);
  let w2 = a2 / max(v2, 0.0001);
  return (a2 * w2 * w2) / 3.14159265359;
}`,
  },
  pbr_subsurface: {
    glsl: `vec3 evalSubsurfaceScattering(vec3 N, vec3 V, vec3 L, vec3 albedo, vec3 sssColor, float strength, float wrap) {
  float wrapNoL = clamp((dot(N, L) + wrap) / max(1.0 + wrap, 0.001), 0.0, 1.0);
  float backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
  return albedo * wrapNoL + sssColor * (backLight * strength);
}`,
    wgsl: `fn evalSubsurfaceScattering(N: vec3f, V: vec3f, L: vec3f, albedo: vec3f, sssColor: vec3f, strength: f32, wrap: f32) -> vec3f {
  let wrapNoL = clamp((dot(N, L) + wrap) / max(1.0 + wrap, 0.001), 0.0, 1.0);
  let backLight = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
  return albedo * wrapNoL + sssColor * (backLight * strength);
}`,
  },
  triplanar_weights: {
    glsl: `vec3 computeTriplanarWeights(vec3 normalWorld, float sharpness) {
  vec3 w = pow(abs(normalize(normalWorld)), vec3(max(sharpness, 1.0)));
  return w / max(w.x + w.y + w.z, 0.0001);
}`,
    wgsl: `fn computeTriplanarWeights(normalWorld: vec3f, sharpness: f32) -> vec3f {
  let w = pow(abs(normalize(normalWorld)), vec3f(max(sharpness, 1.0)));
  return w / max(w.x + w.y + w.z, 0.0001);
}`,
  },
  anime_hair_specular: {
    glsl: `vec3 evalAnimeHairSpec(vec3 N, vec3 T, vec3 V, vec3 L, float shift, float power, vec3 primaryCol, vec3 secondaryCol) {
  vec3 H = normalize(L + V);
  vec3 t1 = normalize(T + N * shift);
  float dotTH1 = dot(t1, H);
  float sinTH1 = sqrt(max(0.0, 1.0 - dotTH1 * dotTH1));
  float spec1 = pow(sinTH1, max(power, 8.0));
  vec3 t2 = normalize(T + N * (shift - 0.22));
  float dotTH2 = dot(t2, H);
  float sinTH2 = sqrt(max(0.0, 1.0 - dotTH2 * dotTH2));
  float spec2 = pow(sinTH2, max(power * 0.45, 4.0));
  return primaryCol * spec1 + secondaryCol * spec2;
}`,
    wgsl: `fn evalAnimeHairSpec(N: vec3f, T: vec3f, V: vec3f, L: vec3f, shift: f32, power: f32, primaryCol: vec3f, secondaryCol: vec3f) -> vec3f {
  let H = normalize(L + V);
  let t1 = normalize(T + N * shift);
  let dotTH1 = dot(t1, H);
  let sinTH1 = sqrt(max(0.0, 1.0 - dotTH1 * dotTH1));
  let spec1 = pow(sinTH1, max(power, 8.0));
  let t2 = normalize(T + N * (shift - 0.22));
  let dotTH2 = dot(t2, H);
  let sinTH2 = sqrt(max(0.0, 1.0 - dotTH2 * dotTH2));
  let spec2 = pow(sinTH2, max(power * 0.45, 4.0));
  return primaryCol * spec1 + secondaryCol * spec2;
}`,
  },
  gtao_horizon: {
    glsl: `float evalGtaoApprox(float cavity, float roughness, float nDotV) {
  float dirOcc = mix(0.65, 1.0, smoothstep(0.0, 0.75, nDotV));
  return clamp(cavity * mix(1.0, dirOcc, roughness), 0.15, 1.0);
}`,
    wgsl: `fn evalGtaoApprox(cavity: f32, roughness: f32, nDotV: f32) -> f32 {
  let dirOcc = mix(0.65, 1.0, smoothstep(0.0, 0.75, nDotV));
  return clamp(cavity * mix(1.0, dirOcc, roughness), 0.15, 1.0);
}`,
  },
  ...NOISE_SHADER_CHUNKS,
  ...STYLIZED_SHADER_CHUNKS,
  ...PROCEDURAL_SURFACE_CHUNKS,
  ...VOLUMETRIC_SHADER_CHUNKS,
  ...RESEARCH_SHADER_CHUNKS,
};
