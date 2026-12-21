import { fbmSimplex2D, tileableFbm2D, tileableNoise2D } from './ProceduralNoise.js';
import { generateNormalMapFromHeight } from './ProceduralTextures.js';
import { DataTexture } from './Texture2D.js';

export type HandPaintedMaterialKind =
  | 'japanese_plaster'
  | 'vermilion_lacquer'
  | 'mossy_shrine_stone'
  | 'cypress_timber'
  | 'shingle_roof'
  | 'sakura_bark'
  | 'stylized_soil_path'
  | 'painted_cliff_slate'
  | 'stylized_foliage_leaf'
  | 'cherry_blossom_cluster'
  | 'shoji_screen'
  | 'terracotta_tile';

export interface HandPaintedMaterialOptions {
  readonly size?: number;
  readonly seed?: number;
  readonly brushScale?: number;
  readonly wearAmount?: number; // [0..1]
  readonly mossAmount?: number; // [0..1]
  readonly edgeHighlight?: number; // [0..1]
  readonly saturation?: number; // [0.4..1.6]
  readonly hueShiftDeg?: number;
}

export interface HandPaintedMaterialMaps {
  readonly kind: HandPaintedMaterialKind;
  readonly map: DataTexture;
  readonly normal: DataTexture;
  readonly roughnessMap: DataTexture;
  readonly aoMap: DataTexture;
  dispose(): void;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function rotateHueRgb(
  r: number,
  g: number,
  b: number,
  hueDeg: number,
  saturationMult: number,
): [number, number, number] {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const sr = lum + (r - lum) * saturationMult;
  const sg = lum + (g - lum) * saturationMult;
  const sb = lum + (b - lum) * saturationMult;
  if (Math.abs(hueDeg) < 0.01) {
    return [sr, sg, sb];
  }
  const rad = (hueDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const k = 1 / 3;
  const sq = Math.sqrt(k);
  const m00 = c + (1 - c) * k;
  const m01 = k * (1 - c) - sq * s;
  const m02 = k * (1 - c) + sq * s;
  const m10 = k * (1 - c) + sq * s;
  const m11 = c + k * (1 - c);
  const m12 = k * (1 - c) - sq * s;
  const m20 = k * (1 - c) - sq * s;
  const m21 = k * (1 - c) + sq * s;
  const m22 = c + k * (1 - c);
  return [
    sr * m00 + sg * m01 + sb * m02,
    sr * m10 + sg * m11 + sb * m12,
    sr * m20 + sg * m21 + sb * m22,
  ];
}

/**
 * Generates layered hand-painted textures (albedo brushwork, soft sculpted painterly normal,
 * painterly roughness, and painted cavity AO) suitable for stylized & hybrid worlds.
 */
export function generateHandPaintedMaterialMaps(
  kind: HandPaintedMaterialKind,
  options: HandPaintedMaterialOptions = {},
): HandPaintedMaterialMaps {
  const s = Math.max(32, Math.min(512, Math.floor(options.size ?? 256)));
  const seed = Math.floor(options.seed ?? 712);
  const brushScale = Math.max(0.4, Math.min(3.0, options.brushScale ?? 1.0));
  const wearAmount = clamp01(options.wearAmount ?? 0.28);
  const mossAmount = clamp01(options.mossAmount ?? 0.22);
  const edgeHighlight = clamp01(options.edgeHighlight ?? 0.4);
  const satMult = Math.max(0.4, Math.min(1.6, options.saturation ?? 1.08));
  const hueDeg = options.hueShiftDeg ?? 0;

  const rgba = new Uint8Array(s * s * 4);
  const heightPixels = new Uint8Array(s * s * 4);
  const roughPixels = new Uint8Array(s * s * 4);
  const aoPixels = new Uint8Array(s * s * 4);

  const heightScalar = new Float32Array(s * s);
  const roughScalar = new Float32Array(s * s);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const pIdx = y * s + x;
      const idx = pIdx * 4;

      const macro = tileableFbm2D(u, v, 4 * brushScale, 4 * brushScale, { octaves: 3, seed });
      const dab = tileableNoise2D(
        u * brushScale + macro * 0.14,
        v * brushScale - macro * 0.09,
        12,
        6,
        seed + 37,
      );
      const fineBristle = tileableNoise2D(u * 2.5 * brushScale, v * 0.8 * brushScale, 20, 8, seed + 83);
      const painterly = clamp01(macro * 0.45 + dab * 0.35 + fineBristle * 0.2);

      let r = 180;
      let g = 180;
      let b = 180;
      let h = 0.5;
      let rough = 0.68;
      let ao = 0.88;

      if (kind === 'japanese_plaster') {
        const speckle = tileableNoise2D(u, v, 18, 18, seed + 11);
        const warmTint = clamp01(0.55 + painterly * 0.4 + speckle * 0.08);
        r = lerpNum(214, 246, warmTint);
        g = lerpNum(205, 236, warmTint);
        b = lerpNum(190, 218, warmTint);
        h = 0.46 + macro * 0.2 + dab * 0.08;
        rough = 0.78 + (1 - painterly) * 0.12;
        ao = 0.84 + macro * 0.14;
      } else if (kind === 'vermilion_lacquer') {
        const grain = tileableFbm2D(u * 1.1, v * 4.5, 4, 4, { octaves: 3, seed: seed + 19 });
        const seam = Math.min((v * 3) % 1, 1 - ((v * 3) % 1));
        const bevel = seam < 0.06 ? seam / 0.06 : 1;
        const tone = 0.72 + grain * 0.22 + (dab - 0.5) * 0.14;
        r = (212 * tone) * (0.72 + 0.28 * bevel);
        g = (52 * tone + painterly * 14) * (0.7 + 0.3 * bevel);
        b = (38 * tone + (1 - painterly) * 18) * (0.7 + 0.3 * bevel);
        h = 0.4 + grain * 0.28 + bevel * 0.24;
        rough = 0.34 + (1 - grain) * 0.22;
        ao = 0.65 + 0.35 * bevel;
      } else if (kind === 'mossy_shrine_stone') {
        const slabX = Math.abs(Math.sin((u + Math.floor(v * 3) * 0.5) * Math.PI * 3));
        const slabY = Math.abs(Math.sin(v * Math.PI * 3));
        const gap = Math.min(slabX, slabY);
        const seam = gap < 0.14 ? gap / 0.14 : 1;
        const stone = clamp01(painterly * 0.7 + macro * 0.3);
        const mossPatch = clamp01((tileableFbm2D(u, v, 5, 5, { octaves: 3, seed: seed + 131 }) - (1 - mossAmount) * 0.65) * 2.6);
        r = lerpNum(lerpNum(112, 168, stone), 78, mossPatch) * (0.64 + 0.36 * seam);
        g = lerpNum(lerpNum(116, 172, stone), 138, mossPatch) * (0.66 + 0.34 * seam);
        b = lerpNum(lerpNum(126, 178, stone), 72, mossPatch) * (0.68 + 0.32 * seam);
        h = 0.22 + seam * 0.52 + stone * 0.24 + mossPatch * 0.06;
        rough = lerpNum(0.76, 0.9, mossPatch);
        ao = (0.48 + 0.52 * seam) * (0.9 + painterly * 0.1);
      } else if (kind === 'cypress_timber') {
        const plankIdx = Math.floor(v * 4);
        const seam = Math.min((v * 4) % 1, 1 - ((v * 4) % 1));
        const groove = seam < 0.05 ? 0.55 : 1.0;
        const grain = tileableFbm2D(u * 0.9, v * 5.2 + plankIdx * 0.61, 5, 4, { octaves: 3, seed: seed + 23 });
        const tone = clamp01(0.42 + grain * 0.44 + fineBristle * 0.14);
        r = lerpNum(124, 198, tone) * groove;
        g = lerpNum(78, 138, tone) * groove;
        b = lerpNum(48, 86, tone) * groove;
        h = seam < 0.05 ? 0.18 : 0.42 + grain * 0.42;
        rough = 0.58 + (1 - grain) * 0.24;
        ao = seam < 0.05 ? 0.46 : 0.78 + grain * 0.22;
      } else if (kind === 'shingle_roof') {
        const col = Math.floor(u * 6);
        const rowU = (u * 6) % 1;
        const rowV = ((v + (col % 2) * 0.5) * 6) % 1;
        const ridge = Math.min(rowU, 1 - rowU);
        const lip = rowV;
        const shade = clamp01(0.38 + lip * 0.46 + (ridge < 0.09 ? -0.15 : painterly * 0.18));
        r = lerpNum(44, 88, shade);
        g = lerpNum(52, 102, shade);
        b = lerpNum(68, 126, shade);
        h = 0.25 + lip * 0.62 * (ridge < 0.09 ? 0.65 : 1);
        rough = 0.52 + (1 - lip) * 0.25;
        ao = 0.54 + lip * 0.44;
      } else if (kind === 'sakura_bark') {
        const band = Math.pow(clamp01(Math.sin(v * Math.PI * 16 + macro * 2.4) * 0.5 + 0.5), 4);
        const streak = tileableFbm2D(u * 2.2, v * 1.1, 8, 4, { octaves: 3, seed: seed + 61 });
        r = lerpNum(76, 128, streak * 0.6 + painterly * 0.2 + band * 0.28);
        g = lerpNum(56, 92, streak * 0.6 + painterly * 0.2 + band * 0.22);
        b = lerpNum(54, 86, streak * 0.55 + painterly * 0.25 + band * 0.18);
        h = 0.28 + streak * 0.48 + band * 0.2;
        rough = 0.74 + (1 - band) * 0.18;
        ao = 0.66 + band * 0.26;
      } else if (kind === 'stylized_soil_path') {
        const pebble = tileableNoise2D(u, v, 10, 10, seed + 49);
        const cobbleMask = clamp01((pebble - 0.58) * 3.8);
        const warmEarth = clamp01(macro * 0.65 + dab * 0.35);
        r = lerpNum(lerpNum(136, 176, warmEarth), 162, cobbleMask);
        g = lerpNum(lerpNum(108, 142, warmEarth), 156, cobbleMask);
        b = lerpNum(lerpNum(82, 106, warmEarth), 146, cobbleMask);
        h = 0.34 + warmEarth * 0.28 + cobbleMask * 0.32;
        rough = lerpNum(0.84, 0.68, cobbleMask);
        ao = 0.74 + cobbleMask * 0.2 + macro * 0.1;
      } else if (kind === 'painted_cliff_slate') {
        const strata = tileableFbm2D(u * 0.7, v * 2.6, 5, 5, { octaves: 3, seed: seed + 91 });
        const stepBand = Math.floor(strata * 5) / 4;
        const mixFacet = lerpNum(strata, stepBand, 0.55);
        r = lerpNum(88, 152, mixFacet);
        g = lerpNum(94, 156, mixFacet);
        b = lerpNum(112, 172, mixFacet);
        h = 0.25 + mixFacet * 0.68;
        rough = 0.72 + (1 - mixFacet) * 0.18;
        ao = 0.62 + mixFacet * 0.34;
      } else if (kind === 'stylized_foliage_leaf') {
        const cluster = tileableFbm2D(u, v, 6, 6, { octaves: 3, seed: seed + 109 });
        const leafDab = tileableNoise2D(u, v, 14, 14, seed + 115);
        const sunLeaf = clamp01(cluster * 0.55 + leafDab * 0.45);
        r = lerpNum(48, 148, sunLeaf);
        g = lerpNum(122, 218, sunLeaf);
        b = lerpNum(48, 102, sunLeaf);
        h = 0.3 + sunLeaf * 0.58;
        rough = 0.6 + (1 - sunLeaf) * 0.2;
        ao = 0.56 + sunLeaf * 0.44;
      } else if (kind === 'cherry_blossom_cluster') {
        const petal = tileableNoise2D(u, v, 15, 15, seed + 141);
        const puff = tileableFbm2D(u, v, 5, 5, { octaves: 3, seed: seed + 149 });
        const bloomT = clamp01(puff * 0.5 + petal * 0.5);
        r = lerpNum(232, 255, bloomT);
        g = lerpNum(142, 224, bloomT);
        b = lerpNum(176, 236, bloomT);
        h = 0.35 + bloomT * 0.55;
        rough = 0.55 + (1 - bloomT) * 0.2;
        ao = 0.65 + bloomT * 0.35;
      } else if (kind === 'shoji_screen') {
        const cellU = Math.min((u * 4) % 1, 1 - ((u * 4) % 1));
        const cellV = Math.min((v * 5) % 1, 1 - ((v * 5) % 1));
        const lattice = cellU < 0.08 || cellV < 0.07;
        const paper = clamp01(0.75 + painterly * 0.22);
        r = lattice ? 74 : lerpNum(238, 252, paper);
        g = lattice ? 52 : lerpNum(230, 246, paper);
        b = lattice ? 38 : lerpNum(208, 226, paper);
        h = lattice ? 0.86 : 0.42 + painterly * 0.08;
        rough = lattice ? 0.66 : 0.86;
        ao = lattice ? 0.88 : 0.94;
      } else {
        // terracotta_tile
        const wave = Math.sin(u * Math.PI * 10) * 0.5 + 0.5;
        const joint = (v * 5) % 1;
        const stepJ = joint < 0.08 ? 0.6 : 1;
        const tone = clamp01(0.4 + wave * 0.4 + painterly * 0.25);
        r = lerpNum(138, 214, tone) * stepJ;
        g = lerpNum(66, 118, tone) * stepJ;
        b = lerpNum(46, 82, tone) * stepJ;
        h = (0.3 + wave * 0.52) * stepJ;
        rough = 0.56 + (1 - wave) * 0.26;
        ao = (0.58 + wave * 0.38) * stepJ;
      }

      if (wearAmount > 0.01) {
        const grime = tileableFbm2D(u * 1.4, v * 1.4, 7, 7, { octaves: 2, seed: seed + 311 });
        const wearMask = clamp01((grime - 0.52) * 2.2) * wearAmount;
        r = lerpNum(r, r * 0.74 + 28, wearMask);
        g = lerpNum(g, g * 0.74 + 26, wearMask);
        b = lerpNum(b, b * 0.78 + 24, wearMask);
        rough = clamp01(rough + wearMask * 0.18);
      }

      const [hr, hg, hb] = rotateHueRgb(r, g, b, hueDeg, satMult);
      rgba[idx] = clampByte(hr);
      rgba[idx + 1] = clampByte(hg);
      rgba[idx + 2] = clampByte(hb);
      rgba[idx + 3] = 255;

      heightScalar[pIdx] = clamp01(h);
      roughScalar[pIdx] = clamp01(rough);
      aoPixels[idx] = clampByte(ao * 255);
      aoPixels[idx + 1] = clampByte(ao * 255);
      aoPixels[idx + 2] = clampByte(ao * 255);
      aoPixels[idx + 3] = 255;
    }
  }

  // Second pass: painterly edge-highlighting from height curvature + cavity darkening
  for (let y = 0; y < s; y++) {
    const ym = (y - 1 + s) % s;
    const yp = (y + 1) % s;
    for (let x = 0; x < s; x++) {
      const xm = (x - 1 + s) % s;
      const xp = (x + 1) % s;
      const pIdx = y * s + x;
      const idx = pIdx * 4;
      const hc = heightScalar[pIdx]!;
      const avgNeighbor =
        (heightScalar[y * s + xm]! +
          heightScalar[y * s + xp]! +
          heightScalar[ym * s + x]! +
          heightScalar[yp * s + x]!) *
        0.25;
      const ridge = clamp01((hc - avgNeighbor) * 14) * edgeHighlight;
      const cavity = clamp01((avgNeighbor - hc) * 14) * edgeHighlight;

      rgba[idx] = clampByte((rgba[idx]! + ridge * 46) * (1 - cavity * 0.35));
      rgba[idx + 1] = clampByte((rgba[idx + 1]! + ridge * 42) * (1 - cavity * 0.32));
      rgba[idx + 2] = clampByte((rgba[idx + 2]! + ridge * 34) * (1 - cavity * 0.25));

      const hByte = clampByte(hc * 255);
      heightPixels[idx] = hByte;
      heightPixels[idx + 1] = hByte;
      heightPixels[idx + 2] = hByte;
      heightPixels[idx + 3] = 255;

      const rByte = clampByte(roughScalar[pIdx]! * 255);
      roughPixels[idx] = rByte;
      roughPixels[idx + 1] = rByte;
      roughPixels[idx + 2] = rByte;
      roughPixels[idx + 3] = 255;
    }
  }

  const map = new DataTexture(s, s, rgba, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const heightTex = new DataTexture(s, s, heightPixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
  });
  const normal = generateNormalMapFromHeight(heightTex, 2.2);
  heightTex.dispose();
  const roughnessMap = new DataTexture(s, s, roughPixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const aoMap = new DataTexture(s, s, aoPixels, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });

  return {
    kind,
    map,
    normal,
    roughnessMap,
    aoMap,
    dispose() {
      map.dispose();
      normal.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
    },
  };
}

export interface GradientRampStop {
  readonly position: number; // [0..1]
  readonly hex: number;
}

/**
 * Generates an sRGB DataTexture gradient ramp LUT (width x 4px) for toon ramps,
 * atmospheric sky domes, or foliage tint sampling.
 */
export function generateStylizedGradientRampTexture(
  stops: readonly GradientRampStop[],
  width = 128,
): DataTexture {
  const w = Math.max(8, Math.min(512, Math.floor(width)));
  const h = 4;
  const sorted = [...stops].sort((a, b) => a.position - b.position);
  if (sorted.length === 0) {
    sorted.push({ position: 0, hex: 0x3b4d73 }, { position: 1, hex: 0xffebc2 });
  }
  const rgba = new Uint8Array(w * h * 4);
  for (let x = 0; x < w; x++) {
    const t = w === 1 ? 0 : x / (w - 1);
    let left = sorted[0]!;
    let right = sorted[sorted.length - 1]!;
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!;
      const b = sorted[i + 1]!;
      if (t >= a.position && t <= b.position) {
        left = a;
        right = b;
        break;
      }
    }
    const span = Math.max(1e-5, right.position - left.position);
    const k = clamp01((t - left.position) / span);
    const r = Math.round(lerpNum((left.hex >> 16) & 255, (right.hex >> 16) & 255, k));
    const g = Math.round(lerpNum((left.hex >> 8) & 255, (right.hex >> 8) & 255, k));
    const b = Math.round(lerpNum(left.hex & 255, right.hex & 255, k));
    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return new DataTexture(w, h, rgba, {
    colorSpace: 'srgb',
    wrapS: 'clamp',
    wrapT: 'clamp',
    generateMipmaps: false,
  });
}

/**
 * Generates an organic stylized sky-dome panoramic gradient texture (equirectangular-friendly).
 */
export function generateStylizedSkyGradientTexture(
  zenithHex: number,
  midHex: number,
  horizonHex: number,
  options: { readonly width?: number; readonly height?: number; readonly cloudSoftness?: number; readonly seed?: number } = {},
): DataTexture {
  const w = Math.max(64, Math.floor(options.width ?? 256));
  const h = Math.max(32, Math.floor(options.height ?? 128));
  const cloudSoft = clamp01(options.cloudSoftness ?? 0.35);
  const seed = Math.floor(options.seed ?? 918);
  const rgba = new Uint8Array(w * h * 4);

  const zr = (zenithHex >> 16) & 255;
  const zg = (zenithHex >> 8) & 255;
  const zb = zenithHex & 255;
  const mr = (midHex >> 16) & 255;
  const mg = (midHex >> 8) & 255;
  const mb = midHex & 255;
  const hr = (horizonHex >> 16) & 255;
  const hg = (horizonHex >> 8) & 255;
  const hb = horizonHex & 255;

  for (let y = 0; y < h; y++) {
    const v = 1 - y / (h - 1);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const band = clamp01(v);
      let r = band < 0.5 ? lerpNum(hr, mr, band * 2) : lerpNum(mr, zr, (band - 0.5) * 2);
      let g = band < 0.5 ? lerpNum(hg, mg, band * 2) : lerpNum(mg, zg, (band - 0.5) * 2);
      let b = band < 0.5 ? lerpNum(hb, mb, band * 2) : lerpNum(mb, zb, (band - 0.5) * 2);

      if (cloudSoft > 0.01 && band > 0.15) {
        const cloud = fbmSimplex2D(u * 4.5, v * 3.0, { octaves: 3, seed });
        const puff = clamp01((cloud - 0.16) * 2.1) * cloudSoft * Math.sin(clamp01((band - 0.12) / 0.8) * Math.PI);
        r = lerpNum(r, 255, puff * 0.72);
        g = lerpNum(g, 250, puff * 0.72);
        b = lerpNum(b, 245, puff * 0.68);
      }

      rgba[idx] = clampByte(r);
      rgba[idx + 1] = clampByte(g);
      rgba[idx + 2] = clampByte(b);
      rgba[idx + 3] = 255;
    }
  }

  return new DataTexture(w, h, rgba, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'clamp',
    generateMipmaps: true,
  });
}
