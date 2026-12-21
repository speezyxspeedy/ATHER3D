import type { ShaderChunkPair } from './ShaderChunks.js';

/**
 * Reusable GLSL / WGSL shader chunks for volumetric raymarching, Henyey-Greenstein / Rayleigh
 * phase functions, 3D FBM medium turbulence, jittered dithering, and atmospheric sky/cloud scattering.
 */
export const VOLUMETRIC_SHADER_CHUNKS: Record<string, ShaderChunkPair> = {
  volumetric_phase: {
    glsl: `float phaseHG(float cosTheta, float g) {
  float g2 = g * g;
  float denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.0005);
  return (1.0 - g2) / (12.566370614 * denom * sqrt(denom));
}
float phaseRayleigh(float cosTheta) {
  return 0.0596831037 * (1.0 + cosTheta * cosTheta);
}
float dualLobeHG(float cosTheta, float gForward, float gBack, float blend) {
  return mix(phaseHG(cosTheta, gBack), phaseHG(cosTheta, gForward), clamp(blend, 0.0, 1.0));
}`,
    wgsl: `fn phaseHG(cosTheta: f32, g: f32) -> f32 {
  let g2 = g * g;
  let denom = max(1.0 + g2 - 2.0 * g * cosTheta, 0.0005);
  return (1.0 - g2) / (12.566370614 * denom * sqrt(denom));
}
fn phaseRayleigh(cosTheta: f32) -> f32 {
  return 0.0596831037 * (1.0 + cosTheta * cosTheta);
}
fn dualLobeHG(cosTheta: f32, gForward: f32, gBack: f32, blend: f32) -> f32 {
  return mix(phaseHG(cosTheta, gBack), phaseHG(cosTheta, gForward), clamp(blend, 0.0, 1.0));
}`,
  },
  volumetric_noise: {
    glsl: `float vHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vNoise3D(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(vHash31(i + vec3(0.0, 0.0, 0.0)), vHash31(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(vHash31(i + vec3(0.0, 1.0, 0.0)), vHash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(vHash31(i + vec3(0.0, 0.0, 1.0)), vHash31(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(vHash31(i + vec3(0.0, 1.0, 1.0)), vHash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}
float vFbm3D(vec3 p, int octaves) {
  float value = 0.0;
  float amp = 0.55;
  vec3 q = p;
  for (int i = 0; i < 3; i++) {
    if (i >= octaves) break;
    value += amp * vNoise3D(q);
    q = q * 2.07 + vec3(13.1, 7.7, 5.3);
    amp *= 0.48;
  }
  return value;
}
float vInterleavedGradientNoise(vec2 xy, float frameIndex) {
  vec2 shifted = xy + vec2(frameIndex * 5.588238, frameIndex * 5.588238);
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(shifted, magic.xy)));
}`,
    wgsl: `fn vHash31(pin: vec3f) -> f32 {
  var p = fract(pin * 0.1031);
  p = p + vec3f(dot(p, p.zyx + vec3f(31.32)));
  return fract((p.x + p.y) * p.z);
}
fn vNoise3D(x: vec3f) -> f32 {
  let i = floor(x);
  var f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  let n00 = mix(vHash31(i + vec3f(0.0, 0.0, 0.0)), vHash31(i + vec3f(1.0, 0.0, 0.0)), f.x);
  let n10 = mix(vHash31(i + vec3f(0.0, 1.0, 0.0)), vHash31(i + vec3f(1.0, 1.0, 0.0)), f.x);
  let n01 = mix(vHash31(i + vec3f(0.0, 0.0, 1.0)), vHash31(i + vec3f(1.0, 0.0, 1.0)), f.x);
  let n11 = mix(vHash31(i + vec3f(0.0, 1.0, 1.0)), vHash31(i + vec3f(1.0, 1.0, 1.0)), f.x);
  return mix(mix(n00, n10, f.y), mix(n01, n11, f.y), f.z);
}
fn vFbm3D(p: vec3f, octaves: i32) -> f32 {
  var value = 0.0;
  var amp = 0.55;
  var q = p;
  for (var i = 0; i < 3; i = i + 1) {
    if (i >= octaves) { break; }
    value = value + amp * vNoise3D(q);
    q = q * 2.07 + vec3f(13.1, 7.7, 5.3);
    amp = amp * 0.48;
  }
  return value;
}`,
  },
  volumetric_atmosphere: {
    glsl: `vec3 evalRayleighMieSky(
  vec3 dir,
  vec3 sunDir,
  vec3 sunColor,
  vec3 skyTint,
  vec3 horizonTint,
  float rayleighScale,
  float mieScale,
  float mieG,
  float turbidity
) {
  float mu = clamp(dot(dir, sunDir), -1.0, 1.0);
  float zenFactor = pow(max(dir.y, 0.0), 0.42);
  vec3 rayleighCoeff = vec3(0.24, 0.48, 0.96) * rayleighScale;
  float opticalMass = 1.0 / max(max(dir.y, 0.0) + 0.14, 0.08);
  vec3 rayleighScatter = rayleighCoeff * mix(horizonTint, skyTint, zenFactor) * (0.28 + 0.72 * (0.0596831037 * (1.0 + mu * mu)) * 4.5);
  float horizonGlow = exp(-abs(dir.y) * max(3.5, 9.5 - turbidity));
  float g = clamp(mieG, 0.15, 0.92);
  float g2 = g * g;
  float miePhase = (1.0 - g2) / (4.0 * 3.14159265 * pow(max(1.0 + g2 - 2.0 * g * mu, 0.01), 1.5));
  vec3 mieScatter = sunColor * (miePhase * 0.34 + exp(-opticalMass * 0.12) * 0.08) * mieScale * (0.35 + turbidity * 0.14);
  vec3 col = mix(horizonTint, rayleighScatter, smoothstep(-0.08, 0.62, dir.y));
  col += horizonTint * horizonGlow * 0.22 * (0.6 + turbidity * 0.12);
  col += mieScatter;
  return max(col, vec3(0.0));
}
float evalSkyCloudDensity(vec2 worldXZ, vec2 windOffset, float coverage) {
  vec2 p = worldXZ * 0.0085 + windOffset * 0.04;
  float n1 = sin(p.x * 2.1 + cos(p.y * 1.7)) * 0.5 + 0.5;
  float n2 = cos(p.x * 4.7 - sin(p.y * 3.9)) * 0.5 + 0.5;
  float n3 = fract(sin(dot(floor(p * 7.0), vec2(127.1, 311.7))) * 43758.5453);
  float d = n1 * 0.56 + n2 * 0.34 + mix(n2, n3, 0.25) * 0.1;
  float thresh = clamp(1.0 - coverage, 0.05, 0.96);
  return smoothstep(thresh, thresh + 0.28, d);
}`,
    wgsl: `fn evalRayleighMieSky(
  dir: vec3f,
  sunDir: vec3f,
  sunColor: vec3f,
  skyTint: vec3f,
  horizonTint: vec3f,
  rayleighScale: f32,
  mieScale: f32,
  mieG: f32,
  turbidity: f32
) -> vec3f {
  let mu = clamp(dot(dir, sunDir), -1.0, 1.0);
  let zenFactor = pow(max(dir.y, 0.0), 0.42);
  let rayleighCoeff = vec3f(0.24, 0.48, 0.96) * rayleighScale;
  let opticalMass = 1.0 / max(max(dir.y, 0.0) + 0.14, 0.08);
  let rPhase = 0.0596831037 * (1.0 + mu * mu);
  let rayleighScatter = rayleighCoeff * mix(horizonTint, skyTint, zenFactor) * (0.28 + 0.72 * rPhase * 4.5);
  let horizonGlow = exp(-abs(dir.y) * max(3.5, 9.5 - turbidity));
  let g = clamp(mieG, 0.15, 0.92);
  let g2 = g * g;
  let miePhase = (1.0 - g2) / (12.5663706 * pow(max(1.0 + g2 - 2.0 * g * mu, 0.01), 1.5));
  let mieScatter = sunColor * (miePhase * 0.34 + exp(-opticalMass * 0.12) * 0.08) * mieScale * (0.35 + turbidity * 0.14);
  var col = mix(horizonTint, rayleighScatter, smoothstep(-0.08, 0.62, dir.y));
  col = col + horizonTint * horizonGlow * 0.22 * (0.6 + turbidity * 0.12) + mieScatter;
  return max(col, vec3f(0.0));
}`,
  },
};
