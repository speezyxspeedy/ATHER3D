import type { ShaderChunkPair } from './ShaderChunks.js';

/**
 * Procedural surface, Voronoi cel-shaded water, foliage wind, and sky dome chunks.
 * Water Voronoi + ripple SDF & grass blade wind/trampling algorithms include adaptations
 * from cortiz2894/stylized-components (MIT License, Copyright (c) 2026 Christian Ortiz).
 */
export const PROCEDURAL_SURFACE_CHUNKS: Record<string, ShaderChunkPair> = {
  procedural_stone: {
    glsl: `vec3 proceduralStoneAlbedo(vec2 uv, vec3 baseColor, vec3 creviceColor, float scale) {
  float macro = fbm2D(uv * scale, 4);
  float cracks = voronoiEdge(uv * (scale * 1.6), 0.0, 0.18);
  vec3 c = mix(creviceColor, baseColor, smoothstep(0.25, 0.75, macro));
  return mix(creviceColor * 0.75, c, smoothstep(0.02, 0.16, cracks));
}`,
    wgsl: `fn proceduralStoneAlbedo(uv: vec2f, baseColor: vec3f, creviceColor: vec3f, scale: f32) -> vec3f {
  let macro = fbm2D(uv * scale, 4);
  let cracks = voronoiEdge(uv * (scale * 1.6), 0.0, 0.18);
  let c = mix(creviceColor, baseColor, smoothstep(0.25, 0.75, macro));
  return mix(creviceColor * 0.75, c, smoothstep(0.02, 0.16, cracks));
}`,
  },

  procedural_wood: {
    glsl: `vec3 proceduralWoodAlbedo(vec2 uv, vec3 lightWood, vec3 darkWood, float ringFreq) {
  float n = fbm2D(uv * 3.5, 4) * 1.4;
  float rings = 0.5 + 0.5 * sin((uv.x * ringFreq + n * 4.0) * 6.2831853);
  return mix(darkWood, lightWood, smoothstep(0.2, 0.85, rings));
}`,
    wgsl: `fn proceduralWoodAlbedo(uv: vec2f, lightWood: vec3f, darkWood: vec3f, ringFreq: f32) -> vec3f {
  let n = fbm2D(uv * 3.5, 4) * 1.4;
  let rings = 0.5 + 0.5 * sin((uv.x * ringFreq + n * 4.0) * 6.2831853);
  return mix(darkWood, lightWood, smoothstep(0.2, 0.85, rings));
}`,
  },

  procedural_metal: {
    glsl: `vec3 proceduralBrushedMetal(vec2 uv, vec3 tint, float brushScale, out float outRoughness) {
  float streak = valueNoise2D(vec2(uv.x * brushScale, uv.y * brushScale * 0.08));
  float micro = valueNoise2D(uv * brushScale * 0.5);
  outRoughness = clamp(0.18 + streak * 0.22 + micro * 0.08, 0.08, 0.65);
  return tint * (0.9 + 0.12 * streak);
}`,
    wgsl: `fn proceduralBrushedMetal(uv: vec2f, tint: vec3f, brushScale: f32) -> vec4f {
  let streak = valueNoise2D(vec2f(uv.x * brushScale, uv.y * brushScale * 0.08));
  let micro = valueNoise2D(uv * brushScale * 0.5);
  let roughness = clamp(0.18 + streak * 0.22 + micro * 0.08, 0.08, 0.65);
  return vec4f(tint * (0.9 + 0.12 * streak), roughness);
}`,
  },

  procedural_ice_crystal: {
    glsl: `vec3 proceduralIceCrystal(vec2 uv, vec3 deepIce, vec3 frostColor, float scale) {
  float cell = voronoiF1(uv * scale, 0.0);
  float edge = voronoiEdge(uv * scale, 0.0, 0.22);
  vec3 c = mix(deepIce, frostColor, smoothstep(0.15, 0.85, cell));
  return mix(c, vec3(0.95, 0.99, 1.0), smoothstep(0.08, 0.01, edge));
}`,
    wgsl: `fn proceduralIceCrystal(uv: vec2f, deepIce: vec3f, frostColor: vec3f, scale: f32) -> vec3f {
  let cell = voronoiF1(uv * scale, 0.0);
  let edge = voronoiEdge(uv * scale, 0.0, 0.22);
  let c = mix(deepIce, frostColor, smoothstep(0.15, 0.85, cell));
  return mix(c, vec3f(0.95, 0.99, 1.0), smoothstep(0.08, 0.01, edge));
}`,
  },

  water_voronoi_cel: {
    glsl: `vec4 evalStylizedWaterSurface(
  vec2 worldXZ,
  float time,
  float scale,
  float smoothness,
  float edgeThreshold,
  float edgeSoftness,
  vec2 flowVel,
  float cellSpeed,
  float distortAmount,
  vec3 deepColor,
  vec3 midColor,
  vec3 highlightColor,
  float baseOpacity
) {
  vec2 distort = vec2(
    fbm2D(worldXZ * 0.35 + time * 0.15, 2) - 0.5,
    fbm2D(worldXZ * 0.35 - time * 0.15 + 7.1, 2) - 0.5
  ) * distortAmount;
  vec2 p = worldXZ * scale + flowVel * time + distort;
  float edge = voronoiEdge(p, time * cellSpeed, smoothness);
  float foamMask = smoothstep(edgeThreshold, edgeThreshold + max(edgeSoftness, 0.001), edge);
  float midMix = smoothstep(0.15, 0.75, voronoiF1(p * 0.65, time * cellSpeed * 0.5));
  vec3 col = mix(deepColor, midColor, midMix);
  col = mix(col, highlightColor, foamMask);
  float alpha = clamp(mix(baseOpacity, 0.98, foamMask), 0.0, 1.0);
  return vec4(col, alpha);
}`,
    wgsl: `fn evalStylizedWaterSurface(
  worldXZ: vec2f,
  time: f32,
  scale: f32,
  smoothness: f32,
  edgeThreshold: f32,
  edgeSoftness: f32,
  flowVel: vec2f,
  cellSpeed: f32,
  distortAmount: f32,
  deepColor: vec3f,
  midColor: vec3f,
  highlightColor: vec3f,
  baseOpacity: f32
) -> vec4f {
  let distort = vec2f(
    fbm2D(worldXZ * 0.35 + vec2f(time * 0.15), 2) - 0.5,
    fbm2D(worldXZ * 0.35 - vec2f(time * 0.15) + vec2f(7.1), 2) - 0.5
  ) * distortAmount;
  let p = worldXZ * scale + flowVel * time + distort;
  let edge = voronoiEdge(p, time * cellSpeed, smoothness);
  let foamMask = smoothstep(edgeThreshold, edgeThreshold + max(edgeSoftness, 0.001), edge);
  let midMix = smoothstep(0.15, 0.75, voronoiF1(p * 0.65, time * cellSpeed * 0.5));
  var col = mix(deepColor, midColor, midMix);
  col = mix(col, highlightColor, foamMask);
  let alpha = clamp(mix(baseOpacity, 0.98, foamMask), 0.0, 1.0);
  return vec4f(col, alpha);
}`,
  },

  foliage_wind: {
    glsl: `vec3 displaceGrassBlade(
  vec3 localPos,
  vec2 baseXZ,
  float bladeHeight01,
  float time,
  vec2 windDir,
  float windStrength,
  float windSpeed,
  float windFreq,
  float windTurbulence,
  float windLean
) {
  float h2 = bladeHeight01 * bladeHeight01;
  float phase = dot(baseXZ, normalize(windDir)) * windFreq - time * windSpeed;
  float gust = sin(phase) + 0.35 * sin(phase * 2.13 + baseXZ.x * 0.7);
  float turb = sin(time * windSpeed * 1.7 + baseXZ.x * 3.1 + baseXZ.y * 2.7) * windTurbulence;
  vec2 disp = normalize(windDir) * ((gust + turb + windLean) * windStrength * h2);
  return vec3(localPos.x + disp.x, localPos.y * (1.0 - 0.15 * length(disp) * h2), localPos.z + disp.y);
}`,
    wgsl: `fn displaceGrassBlade(
  localPos: vec3f,
  baseXZ: vec2f,
  bladeHeight01: f32,
  time: f32,
  windDir: vec2f,
  windStrength: f32,
  windSpeed: f32,
  windFreq: f32,
  windTurbulence: f32,
  windLean: f32
) -> vec3f {
  let h2 = bladeHeight01 * bladeHeight01;
  let dir = normalize(windDir);
  let phase = dot(baseXZ, dir) * windFreq - time * windSpeed;
  let gust = sin(phase) + 0.35 * sin(phase * 2.13 + baseXZ.x * 0.7);
  let turb = sin(time * windSpeed * 1.7 + baseXZ.x * 3.1 + baseXZ.y * 2.7) * windTurbulence;
  let disp = dir * ((gust + turb + windLean) * windStrength * h2);
  return vec3f(localPos.x + disp.x, localPos.y * (1.0 - 0.15 * length(disp) * h2), localPos.z + disp.y);
}`,
  },

  sky_dome_gradient: {
    glsl: `vec3 evalSkyDome(vec3 viewDir, vec3 sunDir, vec3 lowColor, vec3 highColor, vec3 sunColor, float horizonSpread) {
  float h = clamp(viewDir.y, 0.0, 1.0);
  vec3 sky = mix(lowColor, highColor, pow(h, max(horizonSpread, 0.25)));
  float sunAmt = max(dot(normalize(viewDir), normalize(sunDir)), 0.0);
  sky += sunColor * (pow(sunAmt, 64.0) * 0.8 + pow(sunAmt, 8.0) * 0.18);
  return sky;
}`,
    wgsl: `fn evalSkyDome(viewDir: vec3f, sunDir: vec3f, lowColor: vec3f, highColor: vec3f, sunColor: vec3f, horizonSpread: f32) -> vec3f {
  let h = clamp(viewDir.y, 0.0, 1.0);
  var sky = mix(lowColor, highColor, pow(h, max(horizonSpread, 0.25)));
  let sunAmt = max(dot(normalize(viewDir), normalize(sunDir)), 0.0);
  sky += sunColor * (pow(sunAmt, 64.0) * 0.8 + pow(sunAmt, 8.0) * 0.18);
  return sky;
}`,
  },

  detail_normal_rnm: {
    glsl: `vec3 blendDetailNormalRNM(vec3 baseN, vec3 detailN, float strength) {
  vec3 t = vec3(baseN.xy, baseN.z + 1.0);
  vec3 u = vec3(-detailN.xy * strength, detailN.z);
  return normalize(t * dot(t, u) / max(t.z, 0.001) - u);
}`,
    wgsl: `fn blendDetailNormalRNM(baseN: vec3f, detailN: vec3f, strength: f32) -> vec3f {
  let t = vec3f(baseN.xy, baseN.z + 1.0);
  let u = vec3f(-detailN.xy * strength, detailN.z);
  return normalize(t * dot(t, u) / max(t.z, 0.001) - u);
}`,
  },

  parallax_uv: {
    glsl: `vec2 computeParallaxUv(vec2 uv, vec3 viewDirTS, float heightSample, float scale) {
  vec2 offset = viewDirTS.xy / max(abs(viewDirTS.z), 0.25);
  return uv - offset * ((1.0 - heightSample) * scale);
}`,
    wgsl: `fn computeParallaxUv(uv: vec2f, viewDirTS: vec3f, heightSample: f32, scale: f32) -> vec2f {
  let offset = viewDirTS.xy / max(abs(viewDirTS.z), 0.25);
  return uv - offset * ((1.0 - heightSample) * scale);
}`,
  },

  height_lerp: {
    glsl: `float heightBlendFactor(float h0, float h1, float mask, float contrast) {
  float c = max(contrast, 0.04);
  float a0 = h0 + (1.0 - mask);
  float a1 = h1 + mask;
  return clamp((a1 - a0) / c + 0.5, 0.0, 1.0);
}`,
    wgsl: `fn heightBlendFactor(h0: f32, h1: f32, mask: f32, contrast: f32) -> f32 {
  let c = max(contrast, 0.04);
  let a0 = h0 + (1.0 - mask);
  let a1 = h1 + mask;
  return clamp((a1 - a0) / c + 0.5, 0.0, 1.0);
}`,
  },

  realistic_water_lighting: {
    glsl: `vec3 evalWaterScattering(vec3 N, vec3 V, vec3 L, vec3 shallowCol, vec3 deepCol, float depthMeters, vec3 sunColor) {
  float nDotV = max(dot(N, V), 0.0);
  float fresnel = 0.02 + 0.98 * pow(1.0 - nDotV, 5.0);
  float absorb = exp(-max(depthMeters, 0.0) * 0.45);
  vec3 waterBody = mix(deepCol, shallowCol, absorb);
  vec3 H = normalize(V + L);
  float sunSpec = pow(max(dot(N, H), 0.0), 196.0);
  return mix(waterBody, vec3(0.75, 0.88, 0.98), fresnel) + sunColor * sunSpec * 1.35;
}`,
    wgsl: `fn evalWaterScattering(N: vec3f, V: vec3f, L: vec3f, shallowCol: vec3f, deepCol: vec3f, depthMeters: f32, sunColor: vec3f) -> vec3f {
  let nDotV = max(dot(N, V), 0.0);
  let fresnel = 0.02 + 0.98 * pow(1.0 - nDotV, 5.0);
  let absorb = exp(-max(depthMeters, 0.0) * 0.45);
  let waterBody = mix(deepCol, shallowCol, absorb);
  let H = normalize(V + L);
  let sunSpec = pow(max(dot(N, H), 0.0), 196.0);
  return mix(waterBody, vec3f(0.75, 0.88, 0.98), fresnel) + sunColor * sunSpec * 1.35;
}`,
  },
};
