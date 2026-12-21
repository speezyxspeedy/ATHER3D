import { DataTexture } from './Texture2D.js';

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  const x1 = a + (b - a) * xf;
  const x2 = c + (d - c) * xf;
  return x1 + (x2 - x1) * yf;
}

function fbmNoise(x: number, y: number, seed: number, octaves: number): number {
  let total = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    total += valueNoise(x * freq, y * freq, seed + i * 17) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return norm === 0 ? 0 : total / norm;
}

export function generateCheckerTexture(
  width = 64,
  height = 64,
  colorA: readonly [number, number, number] = [240, 240, 240],
  colorB: readonly [number, number, number] = [40, 40, 40],
  cells = 8,
): DataTexture {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const cy = Math.floor((y / height) * cells);
    for (let x = 0; x < width; x++) {
      const cx = Math.floor((x / width) * cells);
      const col = (cx + cy) % 2 === 0 ? colorA : colorB;
      const idx = (y * width + x) * 4;
      pixels[idx] = col[0];
      pixels[idx + 1] = col[1];
      pixels[idx + 2] = col[2];
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
}

export function generateNoiseTexture(
  width = 64,
  height = 64,
  options: {
    seed?: number;
    scale?: number;
    octaves?: number;
    colorA?: readonly [number, number, number];
    colorB?: readonly [number, number, number];
  } = {},
): DataTexture {
  const seed = options.seed ?? 1337;
  const scale = options.scale ?? 8;
  const octaves = options.octaves ?? 4;
  const colorA = options.colorA ?? [20, 24, 30];
  const colorB = options.colorB ?? [230, 235, 245];
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = fbmNoise((x / width) * scale, (y / height) * scale, seed, octaves);
      const idx = (y * width + x) * 4;
      pixels[idx] = Math.round(colorA[0] + (colorB[0] - colorA[0]) * t);
      pixels[idx + 1] = Math.round(colorA[1] + (colorB[1] - colorA[1]) * t);
      pixels[idx + 2] = Math.round(colorA[2] + (colorB[2] - colorA[2]) * t);
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
}

export function generateWoodGrainTexture(
  width = 64,
  height = 64,
  options: {
    seed?: number;
    rings?: number;
    colorDark?: readonly [number, number, number];
    colorLight?: readonly [number, number, number];
  } = {},
): DataTexture {
  const seed = options.seed ?? 42;
  const rings = options.rings ?? 10;
  const dark = options.colorDark ?? [78, 48, 28];
  const light = options.colorLight ?? [164, 112, 68];
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;
      const warp = fbmNoise(u * 4, v * 2, seed, 3) * 0.35;
      const ringVal = 0.5 + 0.5 * Math.sin((u * rings + warp * rings) * Math.PI * 2);
      const idx = (y * width + x) * 4;
      pixels[idx] = Math.round(dark[0] + (light[0] - dark[0]) * ringVal);
      pixels[idx + 1] = Math.round(dark[1] + (light[1] - dark[1]) * ringVal);
      pixels[idx + 2] = Math.round(dark[2] + (light[2] - dark[2]) * ringVal);
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
}

export function generateStoneTexture(
  width = 64,
  height = 64,
  options: {
    seed?: number;
    colorBase?: readonly [number, number, number];
    colorVein?: readonly [number, number, number];
  } = {},
): DataTexture {
  const seed = options.seed ?? 99;
  const base = options.colorBase ?? [115, 118, 124];
  const vein = options.colorVein ?? [62, 65, 70];
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x / width) * 6;
      const v = (y / height) * 6;
      const n = fbmNoise(u, v, seed, 4);
      const ridge = 1 - Math.abs(n * 2 - 1);
      const t = ridge * ridge;
      const idx = (y * width + x) * 4;
      pixels[idx] = Math.round(base[0] + (vein[0] - base[0]) * t);
      pixels[idx + 1] = Math.round(base[1] + (vein[1] - base[1]) * t);
      pixels[idx + 2] = Math.round(base[2] + (vein[2] - base[2]) * t);
      pixels[idx + 3] = 255;
    }
  }
  return new DataTexture(width, height, pixels, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
}

export function generateNormalMapFromHeight(
  heightTexture: DataTexture,
  strength = 2.0,
): DataTexture {
  const { width, height, pixels: src } = heightTexture;
  const out = new Uint8Array(width * height * 4);
  const sampleH = (x: number, y: number): number => {
    const cx = ((x % width) + width) % width;
    const cy = ((y % height) + height) % height;
    return (src[(cy * width + cx) * 4] ?? 0) / 255;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dX = (sampleH(x + 1, y) - sampleH(x - 1, y)) * strength;
      const dY = (sampleH(x, y + 1) - sampleH(x, y - 1)) * strength;
      const nx = -dX;
      const ny = -dY;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      const idx = (y * width + x) * 4;
      out[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  return new DataTexture(width, height, out, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
}
