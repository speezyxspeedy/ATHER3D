import type { ShaderChunkPair } from './ShaderChunks.js';

/**
 * Procedural noise shader chunks in GLSL ES 3.00 and WGSL.
 * Voronoi F1 / SmoothF1 cell-edge algorithms include adaptations from
 * cortiz2894/stylized-components (MIT License, Copyright (c) 2026 Christian Ortiz).
 */
export const NOISE_SHADER_CHUNKS: Record<string, ShaderChunkPair> = {
  noise_hash: {
    glsl: `float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
  return fract(sin(p) * 43758.5453123);
}
vec3 hash33(vec3 p) {
  p = vec3(
    dot(p, vec3(127.1, 311.7, 74.7)),
    dot(p, vec3(269.5, 183.3, 246.1)),
    dot(p, vec3(113.5, 271.9, 124.6))
  );
  return fract(sin(p) * 43758.5453123);
}`,
    wgsl: `fn hash12(p: vec2f) -> f32 {
  var p3 = fract(vec3f(p.x, p.y, p.x) * 0.1031);
  p3 += dot(p3, p3.yzx + vec3f(33.33));
  return fract((p3.x + p3.y) * p3.z);
}
fn hash22(p: vec2f) -> vec2f {
  let q = vec2f(dot(p, vec2f(127.1, 311.7)), dot(p, vec2f(269.5, 183.3)));
  return fract(sin(q) * 43758.5453123);
}
fn hash33(p: vec3f) -> vec3f {
  let q = vec3f(
    dot(p, vec3f(127.1, 311.7, 74.7)),
    dot(p, vec3f(269.5, 183.3, 246.1)),
    dot(p, vec3f(113.5, 271.9, 124.6))
  );
  return fract(sin(q) * 43758.5453123);
}`,
  },

  noise_value_fbm: {
    glsl: `float valueNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm2D(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    value += amplitude * valueNoise2D(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}
float ridgedFbm2D(vec2 p, int octaves) {
  float value = 0.0;
  float amplitude = 0.5;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    float n = 1.0 - abs(valueNoise2D(p) * 2.0 - 1.0);
    value += amplitude * n * n;
    p *= 2.05;
    amplitude *= 0.5;
  }
  return value;
}`,
    wgsl: `fn valueNoise2D(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (vec2f(3.0) - 2.0 * f);
  let a = hash12(i);
  let b = hash12(i + vec2f(1.0, 0.0));
  let c = hash12(i + vec2f(0.0, 1.0));
  let d = hash12(i + vec2f(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
fn fbm2D(pIn: vec2f, octaves: i32) -> f32 {
  var p = pIn;
  var value: f32 = 0.0;
  var amplitude: f32 = 0.5;
  for (var i: i32 = 0; i < 8; i = i + 1) {
    if (i >= octaves) { break; }
    value += amplitude * valueNoise2D(p);
    p *= 2.02;
    amplitude *= 0.5;
  }
  return value;
}
fn ridgedFbm2D(pIn: vec2f, octaves: i32) -> f32 {
  var p = pIn;
  var value: f32 = 0.0;
  var amplitude: f32 = 0.5;
  for (var i: i32 = 0; i < 8; i = i + 1) {
    if (i >= octaves) { break; }
    let n = 1.0 - abs(valueNoise2D(p) * 2.0 - 1.0);
    value += amplitude * n * n;
    p *= 2.05;
    amplitude *= 0.5;
  }
  return value;
}`,
  },

  noise_perlin_2d: {
    glsl: `vec2 perlinGrad2D(vec2 cell) {
  float angle = hash12(cell) * 6.28318530718;
  return vec2(cos(angle), sin(angle));
}
float perlinNoise2D(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n00 = dot(perlinGrad2D(i + vec2(0.0, 0.0)), f - vec2(0.0, 0.0));
  float n10 = dot(perlinGrad2D(i + vec2(1.0, 0.0)), f - vec2(1.0, 0.0));
  float n01 = dot(perlinGrad2D(i + vec2(0.0, 1.0)), f - vec2(0.0, 1.0));
  float n11 = dot(perlinGrad2D(i + vec2(1.0, 1.0)), f - vec2(1.0, 1.0));
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 0.5 + 0.5;
}`,
    wgsl: `fn perlinGrad2D(cell: vec2f) -> vec2f {
  let angle = hash12(cell) * 6.28318530718;
  return vec2f(cos(angle), sin(angle));
}
fn perlinNoise2D(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - vec2f(15.0)) + vec2f(10.0));
  let n00 = dot(perlinGrad2D(i + vec2f(0.0, 0.0)), f - vec2f(0.0, 0.0));
  let n10 = dot(perlinGrad2D(i + vec2f(1.0, 0.0)), f - vec2f(1.0, 0.0));
  let n01 = dot(perlinGrad2D(i + vec2f(0.0, 1.0)), f - vec2f(0.0, 1.0));
  let n11 = dot(perlinGrad2D(i + vec2f(1.0, 1.0)), f - vec2f(1.0, 1.0));
  return mix(mix(n00, n10, u.x), mix(n01, n11, u.x), u.y) * 0.5 + 0.5;
}`,
  },

  noise_simplex_2d: {
    glsl: `float simplexNoise2D(vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  vec2 g0 = perlinGrad2D(i);
  vec2 g1 = perlinGrad2D(i + i1);
  vec2 g2 = perlinGrad2D(i + vec2(1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = vec3(dot(g0, x0), dot(g1, x12.xy), dot(g2, x12.zw));
  return 0.5 + 35.0 * dot(m, x);
}`,
    wgsl: `fn simplexNoise2D(v: vec2f) -> f32 {
  let C = vec4f(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  let i = floor(v + dot(v, C.yy));
  let x0 = v - i + dot(i, C.xx);
  let i1 = select(vec2f(0.0, 1.0), vec2f(1.0, 0.0), x0.x > x0.y);
  var x12 = x0.xyxy + C.xxzz;
  x12 = vec4f(x12.xy - i1, x12.zw);
  let g0 = perlinGrad2D(i);
  let g1 = perlinGrad2D(i + i1);
  let g2 = perlinGrad2D(i + vec2f(1.0));
  var m = max(vec3f(0.5) - vec3f(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), vec3f(0.0));
  m = m * m;
  m = m * m;
  let x = vec3f(dot(g0, x0), dot(g1, x12.xy), dot(g2, x12.zw));
  return 0.5 + 35.0 * dot(m, x);
}`,
  },

  noise_voronoi: {
    glsl: `float sminPoly(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(k, 0.0001);
  return min(a, b) - h * h * h * k / 6.0;
}
vec2 voronoiCellPt(vec2 seed, float phase) {
  return 0.5 + 0.5 * sin(phase + 6.28318530718 * seed);
}
float voronoiF1(vec2 p, float phase) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float md = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 n = vec2(float(x), float(y));
      vec2 pt = voronoiCellPt(hash22(i + n), phase);
      md = min(md, length(n + pt - f));
    }
  }
  return md;
}
float voronoiSmoothF1(vec2 p, float phase, float smoothness) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float res = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 n = vec2(float(x), float(y));
      vec2 pt = voronoiCellPt(hash22(i + n), phase);
      res = sminPoly(res, length(n + pt - f), smoothness);
    }
  }
  return res;
}
float voronoiEdge(vec2 p, float phase, float smoothness) {
  return clamp(voronoiF1(p, phase) - voronoiSmoothF1(p, phase, smoothness), 0.0, 1.0);
}`,
    wgsl: `fn sminPoly(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / max(k, 0.0001);
  return min(a, b) - h * h * h * k / 6.0;
}
fn voronoiCellPt(seed: vec2f, phase: f32) -> vec2f {
  return vec2f(0.5) + 0.5 * sin(vec2f(phase) + 6.28318530718 * seed);
}
fn voronoiF1(p: vec2f, phase: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  var md: f32 = 8.0;
  for (var y: i32 = -1; y <= 1; y = y + 1) {
    for (var x: i32 = -1; x <= 1; x = x + 1) {
      let n = vec2f(f32(x), f32(y));
      let pt = voronoiCellPt(hash22(i + n), phase);
      md = min(md, length(n + pt - f));
    }
  }
  return md;
}
fn voronoiSmoothF1(p: vec2f, phase: f32, smoothness: f32) -> f32 {
  let i = floor(p);
  let f = fract(p);
  var res: f32 = 8.0;
  for (var y: i32 = -1; y <= 1; y = y + 1) {
    for (var x: i32 = -1; x <= 1; x = x + 1) {
      let n = vec2f(f32(x), f32(y));
      let pt = voronoiCellPt(hash22(i + n), phase);
      res = sminPoly(res, length(n + pt - f), smoothness);
    }
  }
  return res;
}
fn voronoiEdge(p: vec2f, phase: f32, smoothness: f32) -> f32 {
  return clamp(voronoiF1(p, phase) - voronoiSmoothF1(p, phase, smoothness), 0.0, 1.0);
}`,
  },

  noise_curl_2d: {
    glsl: `vec2 curlNoise2D(vec2 p) {
  const float eps = 0.01;
  float n1 = valueNoise2D(p + vec2(0.0, eps));
  float n2 = valueNoise2D(p - vec2(0.0, eps));
  float a = (n1 - n2) / (2.0 * eps);
  float n3 = valueNoise2D(p + vec2(eps, 0.0));
  float n4 = valueNoise2D(p - vec2(eps, 0.0));
  float b = (n3 - n4) / (2.0 * eps);
  return vec2(a, -b);
}`,
    wgsl: `fn curlNoise2D(p: vec2f) -> vec2f {
  let eps: f32 = 0.01;
  let n1 = valueNoise2D(p + vec2f(0.0, eps));
  let n2 = valueNoise2D(p - vec2f(0.0, eps));
  let a = (n1 - n2) / (2.0 * eps);
  let n3 = valueNoise2D(p + vec2f(eps, 0.0));
  let n4 = valueNoise2D(p - vec2f(eps, 0.0));
  let b = (n3 - n4) / (2.0 * eps);
  return vec2f(a, -b);
}`,
  },

  noise_domain_warp: {
    glsl: `float domainWarpedFbm(vec2 p, float warpStrength, int octaves) {
  vec2 q = vec2(fbm2D(p, octaves), fbm2D(p + vec2(5.2, 1.3), octaves));
  return fbm2D(p + warpStrength * q, octaves);
}`,
    wgsl: `fn domainWarpedFbm(p: vec2f, warpStrength: f32, octaves: i32) -> f32 {
  let q = vec2f(fbm2D(p, octaves), fbm2D(p + vec2f(5.2, 1.3), octaves));
  return fbm2D(p + warpStrength * q, octaves);
}`,
  },
};
