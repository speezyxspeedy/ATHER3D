import type { ShaderChunkPair } from './ShaderChunks.js';

/**
 * Advanced Phase 2 shader library modules covering Weighted Blended OIT,
 * clustered light grid lookup, cloth/wind vertex displacement, and temporal motion vectors.
 */
export const RESEARCH_SHADER_CHUNKS: Record<string, ShaderChunkPair> = {
  oit_accumulate: {
    glsl: `float evalWboitWeight(float linearDepth, float alpha) {
  float a = clamp(alpha, 0.001, 1.0);
  float z = clamp(linearDepth, 0.01, 500.0);
  float w = a * max(1e-2, 3000.0 * pow(1.0 - min(z / 500.0, 0.99), 3.0));
  return clamp(w, 1e-3, 3000.0);
}
vec4 packOitAccumulation(vec3 color, float alpha, float linearDepth) {
  float w = evalWboitWeight(linearDepth, alpha);
  return vec4(color * alpha * w, alpha * w);
}`,
    wgsl: `fn evalWboitWeight(linearDepth: f32, alpha: f32) -> f32 {
  let a = clamp(alpha, 0.001, 1.0);
  let z = clamp(linearDepth, 0.01, 500.0);
  let w = a * max(0.01, 3000.0 * pow(1.0 - min(z / 500.0, 0.99), 3.0));
  return clamp(w, 0.001, 3000.0);
}
fn packOitAccumulation(color: vec3f, alpha: f32, linearDepth: f32) -> vec4f {
  let w = evalWboitWeight(linearDepth, alpha);
  return vec4f(color * alpha * w, alpha * w);
}`,
  },
  clustered_light: {
    glsl: `ivec3 computeClusterCoord(vec2 screenUV, float viewZ, float nearZ, float farZ, ivec3 clusterDims) {
  int cx = clamp(int(screenUV.x * float(clusterDims.x)), 0, clusterDims.x - 1);
  int cy = clamp(int(screenUV.y * float(clusterDims.y)), 0, clusterDims.y - 1);
  float logRatio = log(max(viewZ, nearZ) / max(nearZ, 0.01)) / max(log(farZ / max(nearZ, 0.01)), 0.001);
  int cz = clamp(int(logRatio * float(clusterDims.z)), 0, clusterDims.z - 1);
  return ivec3(cx, cy, cz);
}`,
    wgsl: `fn computeClusterCoord(screenUV: vec2f, viewZ: f32, nearZ: f32, farZ: f32, clusterDims: vec3<i32>) -> vec3<i32> {
  let cx = clamp(i32(screenUV.x * f32(clusterDims.x)), 0, clusterDims.x - 1);
  let cy = clamp(i32(screenUV.y * f32(clusterDims.y)), 0, clusterDims.y - 1);
  let logRatio = log(max(viewZ, nearZ) / max(nearZ, 0.01)) / max(log(farZ / max(nearZ, 0.01)), 0.001);
  let cz = clamp(i32(logRatio * f32(clusterDims.z)), 0, clusterDims.z - 1);
  return vec3<i32>(cx, cy, cz);
}`,
  },
  cloth_wind_displacement: {
    glsl: `vec3 evalWindFlutter(vec3 worldPos, vec3 windDir, float windStrength, float timeSec, float pinMask) {
  float gust = sin(worldPos.x * 1.7 + worldPos.z * 1.1 + timeSec * 3.4) * 0.6 +
               cos(worldPos.y * 2.9 - timeSec * 5.2) * 0.4;
  return normalize(windDir + vec3(1e-4, 0.0, 0.0)) * (gust * windStrength * (1.0 - clamp(pinMask, 0.0, 1.0)));
}`,
    wgsl: `fn evalWindFlutter(worldPos: vec3f, windDir: vec3f, windStrength: f32, timeSec: f32, pinMask: f32) -> vec3f {
  let gust = sin(worldPos.x * 1.7 + worldPos.z * 1.1 + timeSec * 3.4) * 0.6 +
             cos(worldPos.y * 2.9 - timeSec * 5.2) * 0.4;
  return normalize(windDir + vec3f(0.0001, 0.0, 0.0)) * (gust * windStrength * (1.0 - clamp(pinMask, 0.0, 1.0)));
}`,
  },
  motion_vectors: {
    glsl: `vec2 computeScreenMotion(vec4 curClipPos, vec4 prevClipPos) {
  vec2 curNdc = curClipPos.xy / max(curClipPos.w, 1e-5);
  vec2 prevNdc = prevClipPos.xy / max(prevClipPos.w, 1e-5);
  return (curNdc - prevNdc) * 0.5;
}`,
    wgsl: `fn computeScreenMotion(curClipPos: vec4f, prevClipPos: vec4f) -> vec2f {
  let curNdc = curClipPos.xy / max(curClipPos.w, 0.00001);
  let prevNdc = prevClipPos.xy / max(prevClipPos.w, 0.00001);
  return (curNdc - prevNdc) * 0.5;
}`,
  },
};
