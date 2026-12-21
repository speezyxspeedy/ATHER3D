import { DataTexture } from './Texture2D.js';

export type TextureQualityId = 'low' | 'medium' | 'high' | 'ultra';

export interface TextureQualityProfile {
  readonly id: TextureQualityId;
  readonly maxResolution: number;
  readonly anisotropy: number;
  readonly generateMipmaps: boolean;
  readonly normalResolutionScale: number;
}

export const TEXTURE_QUALITY_PROFILES: Record<TextureQualityId, TextureQualityProfile> = {
  low: { id: 'low', maxResolution: 128, anisotropy: 2, generateMipmaps: true, normalResolutionScale: 0.5 },
  medium: { id: 'medium', maxResolution: 256, anisotropy: 4, generateMipmaps: true, normalResolutionScale: 0.75 },
  high: { id: 'high', maxResolution: 512, anisotropy: 8, generateMipmaps: true, normalResolutionScale: 1.0 },
  ultra: { id: 'ultra', maxResolution: 1024, anisotropy: 16, generateMipmaps: true, normalResolutionScale: 1.0 },
};

export interface AtlasInputEntry {
  readonly id: string;
  readonly texture: DataTexture;
}

export interface AtlasRegion {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

export interface PackedTextureAtlas {
  readonly atlas: DataTexture;
  readonly regions: Map<string, AtlasRegion>;
  readonly utilization: number;
}

/**
 * Deterministic bilinear/box-filtered RGBA8 DataTexture resizer preserving color space,
 * wrap modes, mipmap preference, and hardware anisotropy settings.
 */
export function resizeDataTexture(
  source: DataTexture,
  targetWidth: number,
  targetHeight: number,
): DataTexture {
  if (source.disposed) throw new Error('Cannot resize a disposed DataTexture.');
  if (!Number.isInteger(targetWidth) || targetWidth <= 0 || !Number.isInteger(targetHeight) || targetHeight <= 0) {
    throw new RangeError('Target resize dimensions must be positive integers.');
  }

  const out = new Uint8Array(targetWidth * targetHeight * 4);
  const sw = source.width;
  const sh = source.height;
  const src = source.pixels;

  for (let dy = 0; dy < targetHeight; dy++) {
    const sy = ((dy + 0.5) / targetHeight) * sh - 0.5;
    const y0 = Math.max(0, Math.min(sh - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(sh - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let dx = 0; dx < targetWidth; dx++) {
      const sx = ((dx + 0.5) / targetWidth) * sw - 0.5;
      const x0 = Math.max(0, Math.min(sw - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(sw - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const i00 = (y0 * sw + x0) * 4;
      const i10 = (y0 * sw + x1) * 4;
      const i01 = (y1 * sw + x0) * 4;
      const i11 = (y1 * sw + x1) * 4;
      const dIdx = (dy * targetWidth + dx) * 4;

      for (let c = 0; c < 4; c++) {
        const top = src[i00 + c]! * (1 - fx) + src[i10 + c]! * fx;
        const bot = src[i01 + c]! * (1 - fx) + src[i11 + c]! * fx;
        out[dIdx + c] = Math.round(top * (1 - fy) + bot * fy);
      }
    }
  }

  return new DataTexture(targetWidth, targetHeight, out, {
    colorSpace: source.colorSpace,
    wrapS: source.wrapS,
    wrapT: source.wrapT,
    minFilter: source.minFilter,
    magFilter: source.magFilter,
    generateMipmaps: source.generateMipmaps,
    anisotropy: source.anisotropy,
  });
}

/**
 * Shelf-packs multiple DataTextures into a single padded texture atlas (`u0..v1` UV rects)
 * to eliminate draw-call switches on environment props, foliage sheets, and decal sheets.
 */
export function packTextureAtlas(
  entries: readonly AtlasInputEntry[],
  options: { maxAtlasWidth?: number; padding?: number } = {},
): PackedTextureAtlas {
  if (entries.length === 0) {
    throw new Error('packTextureAtlas requires at least one texture entry.');
  }
  const pad = Math.max(0, Math.min(16, Math.floor(options.padding ?? 2)));
  const maxW = Math.max(64, Math.floor(options.maxAtlasWidth ?? 1024));

  const sorted = [...entries].sort((a, b) => b.texture.height - a.texture.height || b.texture.width - a.texture.width);

  let penX = pad;
  let penY = pad;
  let rowHeight = 0;
  let usedW = 0;
  const placements: Array<{ entry: AtlasInputEntry; x: number; y: number }> = [];

  for (const entry of sorted) {
    const t = entry.texture;
    if (t.disposed) throw new Error(`Atlas entry "${entry.id}" texture is disposed.`);
    if (penX + t.width + pad > maxW) {
      penX = pad;
      penY += rowHeight + pad;
      rowHeight = 0;
    }
    placements.push({ entry, x: penX, y: penY });
    penX += t.width + pad;
    rowHeight = Math.max(rowHeight, t.height);
    usedW = Math.max(usedW, penX);
  }

  const nextPow2 = (v: number): number => {
    let p = 1;
    while (p < v) p *= 2;
    return p;
  };
  const atlasW = nextPow2(Math.max(16, usedW));
  const atlasH = nextPow2(Math.max(16, penY + rowHeight + pad));
  const pixels = new Uint8Array(atlasW * atlasH * 4);
  const regions = new Map<string, AtlasRegion>();
  let filledArea = 0;

  for (const { entry, x, y } of placements) {
    const tex = entry.texture;
    for (let sy = 0; sy < tex.height; sy++) {
      for (let sx = 0; sx < tex.width; sx++) {
        const sIdx = (sy * tex.width + sx) * 4;
        const dIdx = ((y + sy) * atlasW + (x + sx)) * 4;
        pixels[dIdx] = tex.pixels[sIdx]!;
        pixels[dIdx + 1] = tex.pixels[sIdx + 1]!;
        pixels[dIdx + 2] = tex.pixels[sIdx + 2]!;
        pixels[dIdx + 3] = tex.pixels[sIdx + 3]!;
      }
    }
    filledArea += tex.width * tex.height;
    regions.set(entry.id, {
      id: entry.id,
      x,
      y,
      width: tex.width,
      height: tex.height,
      u0: x / atlasW,
      v0: y / atlasH,
      u1: (x + tex.width) / atlasW,
      v1: (y + tex.height) / atlasH,
    });
  }

  const atlas = new DataTexture(atlasW, atlasH, pixels, {
    colorSpace: sorted[0]!.texture.colorSpace,
    wrapS: 'clamp',
    wrapT: 'clamp',
    generateMipmaps: true,
    anisotropy: 8,
  });

  return {
    atlas,
    regions,
    utilization: Number((filledArea / (atlasW * atlasH)).toFixed(4)),
  };
}

/**
 * Reconstructs a normalized linear heightmap DataTexture from a tangent-space normal map
 * via iterative multi-scale Poisson relaxation (`div N`), useful for displacement and height blending.
 */
export function extractHeightFromNormal(normalTex: DataTexture, iterations = 16): DataTexture {
  if (normalTex.disposed) throw new Error('Cannot extract height from a disposed normal map.');
  const w = normalTex.width;
  const h = normalTex.height;
  const height = new Float32Array(w * h);
  const next = new Float32Array(w * h);
  const gx = new Float32Array(w * h);
  const gy = new Float32Array(w * h);

  for (let i = 0; i < w * h; i++) {
    const idx4 = i * 4;
    const nx = ((normalTex.pixels[idx4] ?? 128) / 255) * 2 - 1;
    const ny = ((normalTex.pixels[idx4 + 1] ?? 128) / 255) * 2 - 1;
    const nz = Math.max(0.15, ((normalTex.pixels[idx4 + 2] ?? 255) / 255) * 2 - 1);
    gx[i] = -nx / nz;
    gy[i] = -ny / nz;
  }

  const iters = Math.max(4, Math.min(64, Math.floor(iterations)));
  const wrap = (x: number, y: number): number => ((y + h) % h) * w + ((x + w) % w);

  for (let it = 0; it < iters; it++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sumN =
          height[wrap(x - 1, y)]! +
          height[wrap(x + 1, y)]! +
          height[wrap(x, y - 1)]! +
          height[wrap(x, y + 1)]!;
        const div =
          (gx[wrap(x + 1, y)]! - gx[wrap(x - 1, y)]! + gy[wrap(x, y + 1)]! - gy[wrap(x, y - 1)]!) * 0.5;
        next[y * w + x] = (sumN - div) * 0.25;
      }
    }
    height.set(next);
  }

  let minH = Infinity;
  let maxH = -Infinity;
  for (let i = 0; i < height.length; i++) {
    if (height[i]! < minH) minH = height[i]!;
    if (height[i]! > maxH) maxH = height[i]!;
  }
  const span = Math.max(1e-5, maxH - minH);
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < height.length; i++) {
    const b = Math.round(((height[i]! - minH) / span) * 255);
    px[i * 4] = b;
    px[i * 4 + 1] = b;
    px[i * 4 + 2] = b;
    px[i * 4 + 3] = 255;
  }

  return new DataTexture(w, h, px, {
    colorSpace: 'linear',
    wrapS: normalTex.wrapS,
    wrapT: normalTex.wrapT,
    generateMipmaps: true,
  });
}
