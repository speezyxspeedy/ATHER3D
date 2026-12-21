import type { ShaderChunkPair } from './ShaderChunks.js';

/**
 * Stylized, Anime, Painterly, Outline, and Volumetric Light shader chunks.
 * Anisotropic Kuwahara & Volumetric Light shafts adapted from
 * cortiz2894/stylized-components (MIT License, Copyright (c) 2026 Christian Ortiz).
 */
export const STYLIZED_SHADER_CHUNKS: Record<string, ShaderChunkPair> = {
  stylized_toon_cel: {
    glsl: `vec3 evalStylizedToon(
  vec3 albedo,
  vec3 N,
  vec3 V,
  vec3 L,
  vec3 lightColor,
  vec3 shadowTint,
  float bands,
  vec3 rimColor,
  float rimPower,
  float rimStrength
) {
  float nDotL = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
  float stepCount = max(bands, 2.0);
  float cel = floor(nDotL * stepCount) / (stepCount - 1.0);
  vec3 lit = mix(albedo * shadowTint, albedo * lightColor, cel);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), max(rimPower, 0.5));
  float rimMask = smoothstep(0.35, 0.95, fresnel) * smoothstep(0.1, 0.8, nDotL);
  return lit + rimColor * (rimMask * rimStrength);
}`,
    wgsl: `fn evalStylizedToon(
  albedo: vec3f,
  N: vec3f,
  V: vec3f,
  L: vec3f,
  lightColor: vec3f,
  shadowTint: vec3f,
  bands: f32,
  rimColor: vec3f,
  rimPower: f32,
  rimStrength: f32
) -> vec3f {
  let nDotL = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
  let stepCount = max(bands, 2.0);
  let cel = floor(nDotL * stepCount) / (stepCount - 1.0);
  let lit = mix(albedo * shadowTint, albedo * lightColor, cel);
  let fresnel = pow(1.0 - max(dot(N, V), 0.0), max(rimPower, 0.5));
  let rimMask = smoothstep(0.35, 0.95, fresnel) * smoothstep(0.1, 0.8, nDotL);
  return lit + rimColor * (rimMask * rimStrength);
}`,
  },

  stylized_fresnel_rim: {
    glsl: `vec3 stylizedRimLight(vec3 N, vec3 V, vec3 rimColor, float power, float threshold, float softness) {
  float f = pow(1.0 - max(dot(N, V), 0.0), max(power, 0.25));
  return rimColor * smoothstep(threshold, threshold + max(softness, 0.001), f);
}`,
    wgsl: `fn stylizedRimLight(N: vec3f, V: vec3f, rimColor: vec3f, power: f32, threshold: f32, softness: f32) -> vec3f {
  let f = pow(1.0 - max(dot(N, V), 0.0), max(power, 0.25));
  return rimColor * smoothstep(threshold, threshold + max(softness, 0.001), f);
}`,
  },

  stylized_outline: {
    glsl: `vec3 invertedHullExtrude(vec3 position, vec3 normal, float thickness, float distanceScale) {
  return position + normalize(normal) * thickness * max(distanceScale, 0.1);
}`,
    wgsl: `fn invertedHullExtrude(position: vec3f, normal: vec3f, thickness: f32, distanceScale: f32) -> vec3f {
  return position + normalize(normal) * thickness * max(distanceScale, 0.1);
}`,
  },

  stylized_hair_highlight: {
    glsl: `vec3 evalAnimeHairCel(vec3 N, vec3 B, vec3 V, vec3 L, float shift, float size, vec3 tint) {
  vec3 H = normalize(L + V);
  vec3 b1 = normalize(B + N * shift);
  float dotB1 = dot(b1, H);
  float sinB1 = sqrt(max(0.0, 1.0 - dotB1 * dotB1));
  float angelRing = smoothstep(clamp(0.95 - size * 0.35, 0.35, 0.97), 0.99, sinB1);
  vec3 b2 = normalize(B + N * (shift - 0.18));
  float sinB2 = sqrt(max(0.0, 1.0 - pow(dot(b2, H), 2.0)));
  float secondary = smoothstep(0.84, 0.98, sinB2) * 0.45;
  return tint * (angelRing + secondary) * smoothstep(-0.1, 0.35, dot(N, L));
}`,
    wgsl: `fn evalAnimeHairCel(N: vec3f, B: vec3f, V: vec3f, L: vec3f, shift: f32, size: f32, tint: vec3f) -> vec3f {
  let H = normalize(L + V);
  let b1 = normalize(B + N * shift);
  let dotB1 = dot(b1, H);
  let sinB1 = sqrt(max(0.0, 1.0 - dotB1 * dotB1));
  let angelRing = smoothstep(clamp(0.95 - size * 0.35, 0.35, 0.97), 0.99, sinB1);
  let b2 = normalize(B + N * (shift - 0.18));
  let dotB2 = dot(b2, H);
  let sinB2 = sqrt(max(0.0, 1.0 - dotB2 * dotB2));
  let secondary = smoothstep(0.84, 0.98, sinB2) * 0.45;
  return tint * (angelRing + secondary) * smoothstep(-0.1, 0.35, dot(N, L));
}`,
  },

  stylized_anime_eye: {
    glsl: `vec3 evalAnimeEyeGloss(vec3 N, vec3 V, vec3 L, vec3 irisCol, vec3 specCol, float specSize) {
  vec3 H = normalize(L + V);
  float specA = smoothstep(1.0 - clamp(specSize * 0.18, 0.01, 0.2), 0.998, max(dot(N, H), 0.0));
  vec3 offH = normalize(H + vec3(-0.18, 0.22, 0.0));
  float specB = smoothstep(0.988, 0.999, max(dot(N, offH), 0.0)) * 0.85;
  float lowerScatter = pow(clamp(dot(N, -L) * 0.5 + 0.5, 0.0, 1.0), 1.8) * 0.45;
  return irisCol * (0.65 + lowerScatter) + specCol * (specA * 1.4 + specB);
}`,
    wgsl: `fn evalAnimeEyeGloss(N: vec3f, V: vec3f, L: vec3f, irisCol: vec3f, specCol: vec3f, specSize: f32) -> vec3f {
  let H = normalize(L + V);
  let specA = smoothstep(1.0 - clamp(specSize * 0.18, 0.01, 0.2), 0.998, max(dot(N, H), 0.0));
  let offH = normalize(H + vec3f(-0.18, 0.22, 0.0));
  let specB = smoothstep(0.988, 0.999, max(dot(N, offH), 0.0)) * 0.85;
  let lowerScatter = pow(clamp(dot(N, -L) * 0.5 + 0.5, 0.0, 1.0), 1.8) * 0.45;
  return irisCol * (0.65 + lowerScatter) + specCol * (specA * 1.4 + specB);
}`,
  },

  kuwahara_anisotropic: {
    glsl: `vec4 computeStructureTensor(vec3 gx, vec3 gy) {
  float Jxx = dot(gx, gx);
  float Jyy = dot(gy, gy);
  float Jxy = dot(gx, gy);
  float trace = Jxx + Jyy;
  float diff = Jxx - Jyy;
  float disc = sqrt(max(diff * diff + 4.0 * Jxy * Jxy, 0.0));
  float lambda1 = 0.5 * (trace + disc);
  float lambda2 = 0.5 * (trace - disc);
  float angle = 0.5 * atan(2.0 * Jxy, diff);
  float anisotropy = (lambda1 + lambda2 > 1e-6) ? (lambda1 - lambda2) / (lambda1 + lambda2) : 0.0;
  return vec4(Jxx, Jyy, angle, anisotropy);
}`,
    wgsl: `fn computeStructureTensor(gx: vec3f, gy: vec3f) -> vec4f {
  let Jxx = dot(gx, gx);
  let Jyy = dot(gy, gy);
  let Jxy = dot(gx, gy);
  let trace = Jxx + Jyy;
  let diff = Jxx - Jyy;
  let disc = sqrt(max(diff * diff + 4.0 * Jxy * Jxy, 0.0));
  let lambda1 = 0.5 * (trace + disc);
  let lambda2 = 0.5 * (trace - disc);
  let angle = 0.5 * atan2(2.0 * Jxy, diff);
  let anisotropy = select(0.0, (lambda1 - lambda2) / (lambda1 + lambda2), (lambda1 + lambda2) > 1e-6);
  return vec4f(Jxx, Jyy, angle, anisotropy);
}`,
  },

  watercolor_paper: {
    glsl: `vec3 applyWatercolorWash(vec3 color, vec2 uv, float grain, float edgeDarken) {
  float paper = 0.92 + 0.08 * sin(uv.x * 95.0) * cos(uv.y * 87.0);
  float pigment = mix(1.0, paper, clamp(grain, 0.0, 1.0));
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 pooled = mix(color, color * color, clamp(edgeDarken * (1.0 - luma), 0.0, 0.65));
  return pooled * pigment;
}`,
    wgsl: `fn applyWatercolorWash(color: vec3f, uv: vec2f, grain: f32, edgeDarken: f32) -> vec3f {
  let paper = 0.92 + 0.08 * sin(uv.x * 95.0) * cos(uv.y * 87.0);
  let pigment = mix(1.0, paper, clamp(grain, 0.0, 1.0));
  let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let pooled = mix(color, color * color, clamp(edgeDarken * (1.0 - luma), 0.0, 0.65));
  return pooled * pigment;
}`,
  },

  volumetric_light_mask: {
    glsl: `vec3 volumetricLightMask(vec3 color, float depthSample, float threshold, float softness, float skyOnly) {
  float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
  float openSky = mix(1.0, step(0.99999, depthSample), skyOnly);
  float lit = smoothstep(threshold, threshold + max(softness, 0.001), lum);
  return color * lit * openSky;
}`,
    wgsl: `fn volumetricLightMask(color: vec3f, depthSample: f32, threshold: f32, softness: f32, skyOnly: f32) -> vec3f {
  let lum = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let openSky = mix(1.0, step(0.99999, depthSample), skyOnly);
  let lit = smoothstep(threshold, threshold + max(softness, 0.001), lum);
  return color * lit * openSky;
}`,
  },

  stylized_distance_tint: {
    glsl: `vec3 evalDistanceColorBlend(
  vec3 color,
  float camDist,
  vec3 tintColor,
  float strength,
  float nearDist,
  float farDist
) {
  float t = clamp((camDist - nearDist) / max(farDist - nearDist, 0.001), 0.0, 1.0);
  float smoothT = t * t * (3.0 - 2.0 * t) * clamp(strength, 0.0, 1.0);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 softCol = mix(color, vec3(luma), smoothT * 0.25);
  return mix(softCol, tintColor, smoothT);
}`,
    wgsl: `fn evalDistanceColorBlend(
  color: vec3f,
  camDist: f32,
  tintColor: vec3f,
  strength: f32,
  nearDist: f32,
  farDist: f32
) -> vec3f {
  let t = clamp((camDist - nearDist) / max(farDist - nearDist, 0.001), 0.0, 1.0);
  let smoothT = t * t * (3.0 - 2.0 * t) * clamp(strength, 0.0, 1.0);
  let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let softCol = mix(color, vec3f(luma), smoothT * 0.25);
  return mix(softCol, tintColor, smoothT);
}`,
  },

  stylized_sss_wrap: {
    glsl: `vec3 evalStylizedSubsurface(vec3 N, vec3 V, vec3 L, vec3 lightColor, vec3 sssTint, float sssAmount) {
  float backLight = pow(clamp(dot(V, -L + N * 0.35), 0.0, 1.0), 2.4);
  float wrap = clamp(dot(N, L) * 0.35 + 0.65, 0.0, 1.0);
  return lightColor * sssTint * (backLight * 0.85 + wrap * 0.25) * clamp(sssAmount, 0.0, 1.0);
}`,
    wgsl: `fn evalStylizedSubsurface(N: vec3f, V: vec3f, L: vec3f, lightColor: vec3f, sssTint: vec3f, sssAmount: f32) -> vec3f {
  let backLight = pow(clamp(dot(V, -L + N * 0.35), 0.0, 1.0), 2.4);
  let wrap = clamp(dot(N, L) * 0.35 + 0.65, 0.0, 1.0);
  return lightColor * sssTint * (backLight * 0.85 + wrap * 0.25) * clamp(sssAmount, 0.0, 1.0);
}`,
  },

  stylized_gradient_ramp: {
    glsl: `vec3 evalStylizedGradientRamp(vec3 shadowCol, vec3 midCol, vec3 highCol, float t) {
  float x = clamp(t, 0.0, 1.0);
  return x < 0.5 ? mix(shadowCol, midCol, x * 2.0) : mix(midCol, highCol, (x - 0.5) * 2.0);
}`,
    wgsl: `fn evalStylizedGradientRamp(shadowCol: vec3f, midCol: vec3f, highCol: vec3f, t: f32) -> vec3f {
  let x = clamp(t, 0.0, 1.0);
  return select(mix(midCol, highCol, (x - 0.5) * 2.0), mix(shadowCol, midCol, x * 2.0), x < 0.5);
}`,
  },

  stylized_painterly_brush: {
    glsl: `float evalPainterlyBrushMod(vec3 worldPos, vec3 normal, float strength) {
  float dab = sin(worldPos.x * 7.3 + worldPos.z * 5.1) * cos(worldPos.y * 6.7 - worldPos.x * 3.9);
  float stroke = sin(dot(worldPos, normal.yzx) * 11.4 + dab * 1.6);
  return (dab * 0.5 + stroke * 0.5) * clamp(strength, 0.0, 1.0);
}`,
    wgsl: `fn evalPainterlyBrushMod(worldPos: vec3f, normal: vec3f, strength: f32) -> f32 {
  let dab = sin(worldPos.x * 7.3 + worldPos.z * 5.1) * cos(worldPos.y * 6.7 - worldPos.x * 3.9);
  let stroke = sin(dot(worldPos, normal.yzx) * 11.4 + dab * 1.6);
  return (dab * 0.5 + stroke * 0.5) * clamp(strength, 0.0, 1.0);
}`,
  },
};
