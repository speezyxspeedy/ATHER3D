import { FloatDataTexture, Texture2D, type TexturePixelArray } from './Texture2D.js';

export interface ProceduralHdriOptions {
  readonly width?: number;
  readonly height?: number;
  readonly prefilterMipLevels?: number;
  readonly zenithColor?: readonly [number, number, number];
  readonly horizonColor?: readonly [number, number, number];
  readonly groundColor?: readonly [number, number, number];
  readonly sunDirection?: readonly [number, number, number];
  readonly sunColor?: readonly [number, number, number];
  readonly sunIntensity?: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function downsampleSeparableGaussian(
  src: Float32Array,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  blurPasses = 1,
): Float32Array {
  const dst = new Float32Array(dstW * dstH * 4);
  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y + 0.5) * (srcH / dstH)));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x + 0.5) * (srcW / dstW)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let wSum = 0;
      for (let ky = -blurPasses; ky <= blurPasses; ky++) {
        const yy = Math.max(0, Math.min(srcH - 1, sy + ky));
        const wy = blurPasses + 1 - Math.abs(ky);
        for (let kx = -blurPasses; kx <= blurPasses; kx++) {
          // Wrap horizontally seamlessly around equirectangular longitude
          const xx = ((sx + kx) % srcW + srcW) % srcW;
          const wx = blurPasses + 1 - Math.abs(kx);
          const w = wx * wy;
          const idx = (yy * srcW + xx) * 4;
          r += src[idx]! * w;
          g += src[idx + 1]! * w;
          b += src[idx + 2]! * w;
          a += src[idx + 3]! * w;
          wSum += w;
        }
      }
      const dIdx = (y * dstW + x) * 4;
      dst[dIdx] = r / wSum;
      dst[dIdx + 1] = g / wSum;
      dst[dIdx + 2] = b / wSum;
      dst[dIdx + 3] = a / wSum;
    }
  }
  return dst;
}

/**
 * Generates roughness-convolved mip levels directly inside `mipLevels` for seamless
 * equirectangular specular IBL lookup (`textureLod(uEnvironmentMap, uv, roughness * maxLod)`)
 * without requiring WebGL2 `EXT_color_buffer_float` mipmap generation.
 */
export function bakePrefilteredEnvironmentMap(
  source: Texture2D<TexturePixelArray>,
  maxMipCount = 6,
): FloatDataTexture {
  const levels: TexturePixelArray[] = [];
  const w0 = source.width;
  const h0 = source.height;
  const raw = source.pixels;

  let curFloat: Float32Array;
  if (raw instanceof Float32Array) {
    curFloat = new Float32Array(raw);
  } else {
    curFloat = new Float32Array(raw.length);
    const decodeSrgb = source.colorSpace === 'srgb';
    for (let i = 0; i < raw.length; i += 4) {
      const toLin = (c: number) => (decodeSrgb ? Math.pow(c / 255, 2.2) : c / 255);
      curFloat[i] = toLin(raw[i]!);
      curFloat[i + 1] = toLin(raw[i + 1]!);
      curFloat[i + 2] = toLin(raw[i + 2]!);
      curFloat[i + 3] = raw[i + 3]! / 255;
    }
  }

  levels.push(curFloat);
  let w = w0;
  let h = h0;
  const totalLevels = Math.max(1, Math.min(8, Math.floor(maxMipCount)));
  for (let mip = 1; mip < totalLevels; mip++) {
    const nextW = Math.max(1, w >> 1);
    const nextH = Math.max(1, h >> 1);
    curFloat = downsampleSeparableGaussian(curFloat, w, h, nextW, nextH, Math.min(3, mip));
    levels.push(curFloat);
    w = nextW;
    h = nextH;
    if (w <= 1 && h <= 1) break;
  }

  return new FloatDataTexture(w0, h0, levels[0]! as Float32Array, {
    colorSpace: 'linear',
    minFilter: 'linear',
    magFilter: 'linear',
    wrapS: 'repeat',
    wrapT: 'clamp',
    generateMipmaps: true,
    mipLevels: levels,
  });
}

/**
 * Generates an HDR equirectangular studio softbox + rim light probe with prefiltered roughness mip levels.
 */
export function generateStudioHdriEnvironment(options: ProceduralHdriOptions = {}): FloatDataTexture {
  const w = Math.max(32, Math.floor(options.width ?? 128));
  const h = Math.max(16, Math.floor(options.height ?? 64));
  const pixels = new Float32Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    const phiV = (v - 0.5) * Math.PI;
    const cosPhi = Math.cos(phiV);
    const dirY = Math.sin(phiV);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const theta = (u - 0.5) * Math.PI * 2;
      const dirX = cosPhi * Math.cos(theta);
      const dirZ = cosPhi * Math.sin(theta);

      // Clean dark-neutral architectural studio dome with 2 bright softboxes + cool rim panel
      let r = lerp(0.08, 0.22, clamp01(dirY * 0.5 + 0.5));
      let g = lerp(0.09, 0.25, clamp01(dirY * 0.5 + 0.5));
      let b = lerp(0.11, 0.32, clamp01(dirY * 0.5 + 0.5));

      // Warm key overhead softbox
      const kDot = dirX * 0.52 + dirY * 0.72 + dirZ * 0.46;
      const softboxA = Math.pow(clamp01(kDot), 10) * 5.4;
      // Cool fill strip
      const fDot = -dirX * 0.78 + dirY * 0.4 + -dirZ * 0.48;
      const softboxB = Math.pow(clamp01(fDot), 12) * 3.1;
      // Horizon accent ring
      const band = Math.exp(-dirY * dirY * 26) * 0.48;

      r += softboxA * 1.05 + softboxB * 0.62 + band * 0.85;
      g += softboxA * 0.96 + softboxB * 0.85 + band * 0.92;
      b += softboxA * 0.84 + softboxB * 1.15 + band * 1.05;

      const idx = (y * w + x) * 4;
      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = 1;
    }
  }

  const base = new FloatDataTexture(w, h, pixels, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'clamp' });
  const prefiltered = bakePrefilteredEnvironmentMap(base, options.prefilterMipLevels ?? 6);
  base.dispose();
  return prefiltered;
}

/**
 * Generates an HDR equirectangular outdoor sky, horizon haze, sunlit disk, and ground bounce
 * environment map with prefiltered roughness mip levels.
 */
export function generateOutdoorValleyHdriEnvironment(options: ProceduralHdriOptions = {}): FloatDataTexture {
  const w = Math.max(32, Math.floor(options.width ?? 128));
  const h = Math.max(16, Math.floor(options.height ?? 64));
  const zenith = options.zenithColor ?? [0.22, 0.48, 0.95];
  const horizon = options.horizonColor ?? [0.98, 0.86, 0.72];
  const ground = options.groundColor ?? [0.18, 0.24, 0.16];
  const sunRaw = options.sunDirection ?? [0.55, 0.48, -0.68];
  const sunLen = Math.max(1e-4, Math.hypot(sunRaw[0], sunRaw[1], sunRaw[2]));
  const sx = sunRaw[0] / sunLen;
  const sy = sunRaw[1] / sunLen;
  const sz = sunRaw[2] / sunLen;
  const sunCol = options.sunColor ?? [1.0, 0.9, 0.72];
  const sunInt = options.sunIntensity ?? 7.5;

  const pixels = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    const phiV = (v - 0.5) * Math.PI;
    const cosPhi = Math.cos(phiV);
    const dirY = Math.sin(phiV);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const theta = (u - 0.5) * Math.PI * 2;
      const dirX = cosPhi * Math.cos(theta);
      const dirZ = cosPhi * Math.sin(theta);

      let r = ground[0];
      let g = ground[1];
      let b = ground[2];

      if (dirY >= 0) {
        const t = Math.pow(clamp01(dirY), 0.55);
        r = lerp(horizon[0], zenith[0], t);
        g = lerp(horizon[1], zenith[1], t);
        b = lerp(horizon[2], zenith[2], t);
      } else {
        const tg = Math.pow(clamp01(-dirY * 1.8), 0.7);
        r = lerp(horizon[0] * 0.65, ground[0], tg);
        g = lerp(horizon[1] * 0.65, ground[1], tg);
        b = lerp(horizon[2] * 0.65, ground[2], tg);
      }

      const sunDot = clamp01(dirX * sx + dirY * sy + dirZ * sz);
      const sunDisk = Math.pow(sunDot, 48) * sunInt + Math.pow(sunDot, 6) * 0.55;
      r += sunCol[0] * sunDisk;
      g += sunCol[1] * sunDisk;
      b += sunCol[2] * sunDisk;

      const idx = (y * w + x) * 4;
      pixels[idx] = r;
      pixels[idx + 1] = g;
      pixels[idx + 2] = b;
      pixels[idx + 3] = 1;
    }
  }

  const base = new FloatDataTexture(w, h, pixels, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'clamp' });
  const prefiltered = bakePrefilteredEnvironmentMap(base, options.prefilterMipLevels ?? 6);
  base.dispose();
  return prefiltered;
}
