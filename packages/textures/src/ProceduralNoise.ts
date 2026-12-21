import { DataTexture } from './Texture2D.js';

function hashInt2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const GRAD2: ReadonlyArray<readonly [number, number]> = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

/**
 * Classic 2D Simplex gradient noise returning values cleanly in approximately `[-1, 1]`.
 */
export function simplex2D(x: number, y: number, seed = 1337): number {
  const F2 = 0.5 * (Math.sqrt(3) - 1);
  const G2 = (3 - Math.sqrt(3)) / 6;

  const s = (x + y) * F2;
  const i = Math.floor(x + s);
  const j = Math.floor(y + s);
  const t = (i + j) * G2;
  const X0 = i - t;
  const Y0 = j - t;
  const x0 = x - X0;
  const y0 = y - Y0;

  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1 + 2 * G2;
  const y2 = y0 - 1 + 2 * G2;

  const contrib = (gx: number, gy: number, cx: number, cy: number): number => {
    const t0 = 0.5 - cx * cx - cy * cy;
    if (t0 <= 0) return 0;
    const gi = Math.floor(hashInt2(gx, gy, seed) * 8) & 7;
    const g = GRAD2[gi]!;
    const t2 = t0 * t0;
    return t2 * t2 * (g[0] * cx + g[1] * cy);
  };

  const n0 = contrib(i, j, x0, y0);
  const n1 = contrib(i + i1, j + j1, x1, y1);
  const n2 = contrib(i + 1, j + 1, x2, y2);
  return Math.max(-1, Math.min(1, 70 * (n0 + n1 + n2)));
}

/**
 * Classical 2D gradient Perlin noise with quintic C2 fade curve returning values in `[-1, 1]`.
 */
export function perlin2D(x: number, y: number, seed = 2029): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const grad = (gx: number, gy: number, dx: number, dy: number): number => {
    const g = GRAD2[Math.floor(hashInt2(gx, gy, seed) * 8) & 7]!;
    return g[0] * dx + g[1] * dy;
  };

  const n00 = grad(xi, yi, xf, yf);
  const n10 = grad(xi + 1, yi, xf - 1, yf);
  const n01 = grad(xi, yi + 1, xf, yf - 1);
  const n11 = grad(xi + 1, yi + 1, xf - 1, yf - 1);

  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return Math.max(-1, Math.min(1, (nx0 + (nx1 - nx0) * v) * 1.414));
}

/**
 * Multi-octave absolute-value turbulence normalized to `[0, 1]`.
 */
export function turbulence2D(x: number, y: number, options: NoiseFractalOptions = {}): number {
  const octaves = Math.max(1, Math.min(8, Math.floor(options.octaves ?? 4)));
  const lacunarity = options.lacunarity ?? 2.05;
  const persistence = options.persistence ?? 0.5;
  const seed = options.seed ?? 3119;

  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += Math.abs(simplex2D(x * freq, y * freq, seed + i * 71)) * amp;
    norm += amp;
    amp *= persistence;
    freq *= lacunarity;
  }
  return norm === 0 ? 0 : Math.max(0, Math.min(1, sum / norm));
}

/**
 * Multi-directional interferometric wave field normalized to `[0, 1]` for water & sand ripples.
 */
export function waveNoise2D(
  x: number,
  y: number,
  options: { seed?: number; waves?: number; warp?: number } = {},
): number {
  const seed = options.seed ?? 6007;
  const waveCount = Math.max(2, Math.min(8, Math.floor(options.waves ?? 4)));
  const warp = options.warp ?? 0.45;
  const wx = x + simplex2D(x * 0.45, y * 0.45, seed) * warp;
  const wy = y + simplex2D(x * 0.45 + 5.2, y * 0.45 + 1.3, seed + 19) * warp;

  let sum = 0;
  for (let i = 0; i < waveCount; i++) {
    const ang = hashInt2(i, 1, seed) * Math.PI * 2;
    const freq = 0.8 + hashInt2(i, 2, seed) * 1.6;
    const phase = hashInt2(i, 3, seed) * Math.PI * 2;
    sum += 0.5 + 0.5 * Math.sin((Math.cos(ang) * wx + Math.sin(ang) * wy) * freq * Math.PI * 2 + phase);
  }
  return Math.max(0, Math.min(1, sum / waveCount));
}

/**
 * Spatial blue-noise approximation using interleaved gradient noise + periodic high-pass spectral shaping
 * (eliminates low-frequency clumping for crisp stochastic dithering, foliage scatter, and AO jitter).
 */
export function blueNoise2D(ix: number, iy: number, seed = 17): number {
  const s = (seed & 1023) * 0.61803398875;
  const ign = (x: number, y: number): number => {
    const v = 52.9829189 * (((x + s) * 0.06711056 + (y + s) * 0.00583715) % 1);
    return v - Math.floor(v);
  };
  const c = ign(ix, iy);
  const avg = (ign(ix + 1, iy) + ign(ix - 1, iy) + ign(ix, iy + 1) + ign(ix, iy - 1)) * 0.25;
  const hp = c - avg + 0.5;
  return Math.max(0, Math.min(1, hp * 0.85 + hashInt2(ix & 127, iy & 127, seed) * 0.15));
}

export interface WorleySample {
  f1: number;
  f2: number;
  edge: number;
  cellId: number;
}

/**
 * 2D Worley / Voronoi cellular noise computing nearest distance (`f1`),
 * second-nearest distance (`f2`), Voronoi ridge distance (`f2 - f1`), and cell hash ID.
 */
export function worley2D(x: number, y: number, seed = 4099, jitter = 0.9): WorleySample {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const clampJ = Math.max(0, Math.min(1, jitter));

  let f1 = Infinity;
  let f2 = Infinity;
  let bestId = 0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx;
      const cy = yi + dy;
      const rx = hashInt2(cx, cy, seed);
      const ry = hashInt2(cx, cy, seed + 7919);
      const px = cx + 0.5 + (rx - 0.5) * clampJ;
      const py = cy + 0.5 + (ry - 0.5) * clampJ;
      const dist = Math.hypot(px - x, py - y);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        bestId = rx;
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }

  return { f1, f2, edge: Math.max(0, f2 - f1), cellId: bestId };
}

export interface NoiseFractalOptions {
  octaves?: number;
  lacunarity?: number;
  persistence?: number;
  seed?: number;
}

/**
 * Simplex Fractal Brownian Motion normalized to `[-1, 1]`.
 */
export function fbmSimplex2D(x: number, y: number, options: NoiseFractalOptions = {}): number {
  const octaves = Math.max(1, Math.min(10, Math.floor(options.octaves ?? 4)));
  const lacunarity = options.lacunarity ?? 2.02;
  const persistence = options.persistence ?? 0.5;
  const seed = options.seed ?? 1337;

  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += simplex2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= persistence;
    freq *= lacunarity;
  }
  return norm === 0 ? 0 : sum / norm;
}

/**
 * Ridged multifractal noise returning values in `[0, 1]` ideal for mountain crests and stone fractures.
 */
export function ridgedMultifractal2D(
  x: number,
  y: number,
  options: NoiseFractalOptions = {},
): number {
  const octaves = Math.max(1, Math.min(10, Math.floor(options.octaves ?? 4)));
  const lacunarity = options.lacunarity ?? 2.1;
  const persistence = options.persistence ?? 0.5;
  const seed = options.seed ?? 2111;

  let amp = 0.5;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(simplex2D(x * freq, y * freq, seed + i * 131));
    sum += n * n * amp;
    norm += amp;
    amp *= persistence;
    freq *= lacunarity;
  }
  return norm === 0 ? 0 : Math.max(0, Math.min(1, sum / norm));
}

/**
 * Domain-warped FBM warping coordinates organically for lava, marble veins, clouds, and stylized stone.
 */
export function domainWarpedFbm2D(
  x: number,
  y: number,
  options: NoiseFractalOptions & { warpStrength?: number } = {},
): number {
  const seed = options.seed ?? 7331;
  const warp = options.warpStrength ?? 0.85;
  const qx = fbmSimplex2D(x + 1.7, y + 9.2, { ...options, seed });
  const qy = fbmSimplex2D(x + 8.3, y + 2.8, { ...options, seed: seed + 41 });
  return fbmSimplex2D(x + warp * qx, y + warp * qy, { ...options, seed: seed + 83 });
}

/**
 * Seamlessly tiling 2D lattice noise in `[0, 1]` using quintic Hermite interpolation
 * across integer periodic cells `(periodU, periodV)` so UV edges never show seams or diagonal folding.
 */
export function tileableNoise2D(
  u: number,
  v: number,
  periodU: number,
  periodV = periodU,
  seed = 1337,
): number {
  const pu = Math.max(1, Math.round(periodU));
  const pv = Math.max(1, Math.round(periodV));
  const x = u * pu;
  const y = v * pv;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);

  const wu0 = ((xi % pu) + pu) % pu;
  const wu1 = (wu0 + 1) % pu;
  const wv0 = ((yi % pv) + pv) % pv;
  const wv1 = (wv0 + 1) % pv;

  const a = hashInt2(wu0, wv0, seed);
  const b = hashInt2(wu1, wv0, seed);
  const c = hashInt2(wu0, wv1, seed);
  const d = hashInt2(wu1, wv1, seed);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

/**
 * Seamlessly tiling isotropic multi-octave FBM noise in `[0, 1]`.
 * Each octave scales periodic frequency by an integer factor to keep `[0, 1)` boundaries continuous.
 */
export function tileableFbm2D(
  u: number,
  v: number,
  periodU: number,
  periodV = periodU,
  options: NoiseFractalOptions = {},
): number {
  const octaves = Math.max(1, Math.min(8, Math.floor(options.octaves ?? 4)));
  const lacunarity = Math.max(2, Math.round(options.lacunarity ?? 2));
  const persistence = options.persistence ?? 0.5;
  const seed = options.seed ?? 1337;

  let amp = 1;
  let freqScale = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise2D(u, v, periodU * freqScale, periodV * freqScale, seed + i * 97) * amp;
    norm += amp;
    amp *= persistence;
    freqScale *= lacunarity;
  }
  return norm === 0 ? 0.5 : sum / norm;
}

/**
 * Divergence-free 2D curl vector field computed via finite differences of scalar Simplex noise.
 */
export function curlNoise2D(
  x: number,
  y: number,
  seed = 9001,
  eps = 0.01,
): { x: number; y: number } {
  const dFdy = (simplex2D(x, y + eps, seed) - simplex2D(x, y - eps, seed)) / (2 * eps);
  const dFdx = (simplex2D(x + eps, y, seed) - simplex2D(x - eps, y, seed)) / (2 * eps);
  return { x: dFdy, y: -dFdx };
}

/**
 * Generates a tileable Voronoi cellular crack / stone tile map into an sRGB DataTexture.
 */
export function generateVoronoiTexture(
  width = 128,
  height = 128,
  options: { scale?: number; seed?: number; crackWidth?: number } = {},
): DataTexture {
  const scale = options.scale ?? 6;
  const seed = options.seed ?? 4099;
  const crackWidth = options.crackWidth ?? 0.12;
  const pixels = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sample = worley2D((x / width) * scale, (y / height) * scale, seed);
      const edgeMask = Math.min(1, sample.edge / Math.max(1e-4, crackWidth));
      const tone = Math.round((0.25 + 0.65 * sample.cellId) * edgeMask * 255);
      const idx = (y * width + x) * 4;
      pixels[idx] = tone;
      pixels[idx + 1] = tone;
      pixels[idx + 2] = tone;
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
}

/**
 * Generates a linear tangent flow map encoded in RG channels from divergence-free curl noise.
 */
export function generateFlowMapTexture(
  width = 128,
  height = 128,
  options: { scale?: number; seed?: number } = {},
): DataTexture {
  const scale = options.scale ?? 4;
  const seed = options.seed ?? 9001;
  const pixels = new Uint8Array(width * height * 4);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = curlNoise2D((x / width) * scale, (y / height) * scale, seed);
      const len = Math.max(1e-5, Math.hypot(c.x, c.y));
      const nx = Math.max(0, Math.min(255, Math.round(((c.x / Math.max(1, len)) * 0.5 + 0.5) * 255)));
      const ny = Math.max(0, Math.min(255, Math.round(((c.y / Math.max(1, len)) * 0.5 + 0.5) * 255)));
      const idx = (y * width + x) * 4;
      pixels[idx] = nx;
      pixels[idx + 1] = ny;
      pixels[idx + 2] = 128;
      pixels[idx + 3] = 255;
    }
  }

  return new DataTexture(width, height, pixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
}

/**
 * Generates a tileable linear grayscale blue-noise texture ideal for stochastic alpha dithering and SSAO rotation.
 */
export function generateBlueNoiseTexture(
  width = 64,
  height = 64,
  seed = 17,
): DataTexture {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const b = Math.round(blueNoise2D(x, y, seed) * 255);
      const idx = (y * width + x) * 4;
      pixels[idx] = b;
      pixels[idx + 1] = b;
      pixels[idx + 2] = b;
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    minFilter: 'nearest',
    magFilter: 'nearest',
    generateMipmaps: false,
    anisotropy: 1,
  });
}
