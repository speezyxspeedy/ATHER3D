import { DataTexture } from './Texture2D.js';
import type { GeneratedPbrMaterialMaps } from './PbrMaterialLibrary.js';
import { tileableFbm2D } from './ProceduralNoise.js';

export interface BakeHeightSurfaceOptions {
  aoRadius?: number;
  aoStrength?: number;
  metalness?: number;
  roughnessBase?: number;
}

export interface BakedSurfaceTextureSet {
  ao: DataTexture;
  curvature: DataTexture;
  cavity: DataTexture;
  orm: DataTexture;
  dispose(): void;
}

/**
 * Bakes tileable horizon-based Ambient Occlusion (`ao`), discrete Laplacian Curvature
 * (`curvature`, >128 convex ridge, <128 concave groove), concave Cavity mask (`cavity`),
 * and glTF-standard packed ORM (`R=AO, G=Roughness, B=Metallic`) from a scalar height field.
 */
export function bakeSurfaceMapsFromHeight(
  heightSource: Float32Array | DataTexture,
  size: number,
  options: BakeHeightSurfaceOptions = {},
): BakedSurfaceTextureSet {
  const aoRadius = Math.max(1, Math.min(12, Math.floor(options.aoRadius ?? 4)));
  const aoStrength = Math.max(0, Math.min(4, options.aoStrength ?? 1.8));
  const metalByte = Math.round(Math.max(0, Math.min(1, options.metalness ?? 0.05)) * 255);
  const roughBase = Math.max(0.05, Math.min(0.98, options.roughnessBase ?? 0.55));

  const height = new Float32Array(size * size);
  if (heightSource instanceof Float32Array) {
    height.set(heightSource.subarray(0, size * size));
  } else {
    for (let i = 0; i < size * size; i++) {
      height[i] = (heightSource.pixels[i * 4] ?? 128) / 255;
    }
  }

  const sampleWrap = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx] ?? 0;
  };

  const aoPx = new Uint8Array(size * size * 4);
  const curvPx = new Uint8Array(size * size * 4);
  const cavPx = new Uint8Array(size * size * 4);
  const ormPx = new Uint8Array(size * size * 4);

  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0], [0.707, 0.707], [0, 1], [-0.707, 0.707],
    [-1, 0], [-0.707, -0.707], [0, -1], [0.707, -0.707],
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h0 = sampleWrap(x, y);

      // 8-direction horizon AO sweep
      let occSum = 0;
      for (const [dx, dy] of dirs) {
        let maxSlope = 0;
        for (let r = 1; r <= aoRadius; r++) {
          const hr = sampleWrap(Math.round(x + dx * r), Math.round(y + dy * r));
          const slope = (hr - h0) / (r / aoRadius);
          if (slope > maxSlope) maxSlope = slope;
        }
        occSum += Math.max(0, Math.min(1, maxSlope * aoStrength));
      }
      const aoVal = Math.max(0, Math.min(1, 1 - occSum / dirs.length));

      // Discrete 5-point Laplacian curvature: convex ridges > 0, concave crevices < 0
      const lap =
        sampleWrap(x - 1, y) +
        sampleWrap(x + 1, y) +
        sampleWrap(x, y - 1) +
        sampleWrap(x, y + 1) -
        4 * h0;
      const convexBias = -lap; // h0 higher than neighbors => negative Laplacian => convex peak
      const curvNorm = Math.max(0, Math.min(1, 0.5 + convexBias * 3.5));
      const cavityVal = Math.max(0, Math.min(1, 1 - Math.max(0, -convexBias) * 5.0));

      const aoByte = Math.round(aoVal * 255);
      const curvByte = Math.round(curvNorm * 255);
      const cavByte = Math.round(cavityVal * 255);
      const roughVal = Math.max(0.06, Math.min(0.98, roughBase + (1 - aoVal) * 0.25 - (curvNorm - 0.5) * 0.16));

      const idx = (y * size + x) * 4;
      aoPx[idx] = aoByte; aoPx[idx + 1] = aoByte; aoPx[idx + 2] = aoByte; aoPx[idx + 3] = 255;
      curvPx[idx] = curvByte; curvPx[idx + 1] = curvByte; curvPx[idx + 2] = curvByte; curvPx[idx + 3] = 255;
      cavPx[idx] = cavByte; cavPx[idx + 1] = cavByte; cavPx[idx + 2] = cavByte; cavPx[idx + 3] = 255;
      ormPx[idx] = aoByte;
      ormPx[idx + 1] = Math.round(roughVal * 255);
      ormPx[idx + 2] = metalByte;
      ormPx[idx + 3] = 255;
    }
  }

  const ao = new DataTexture(size, size, aoPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const curvature = new DataTexture(size, size, curvPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });
  const cavity = new DataTexture(size, size, cavPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });
  const orm = new DataTexture(size, size, ormPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });

  return {
    ao,
    curvature,
    cavity,
    orm,
    dispose() {
      ao.dispose();
      curvature.dispose();
      cavity.dispose();
      orm.dispose();
    },
  };
}

/**
 * Packs standalone Ambient Occlusion (`R`), Roughness (`G`), and Metallic (`B`) textures
 * into a single glTF-compatible ORM DataTexture.
 */
export function packOrmTexture(
  ao: DataTexture,
  roughness: DataTexture,
  metallic: DataTexture,
): DataTexture {
  const width = ao.width;
  const height = ao.height;
  if (
    roughness.width !== width ||
    roughness.height !== height ||
    metallic.width !== width ||
    metallic.height !== height
  ) {
    throw new RangeError('packOrmTexture requires matching dimensions across AO, roughness, and metallic maps.');
  }

  const px = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    px[idx] = ao.pixels[idx] ?? 255;
    px[idx + 1] = roughness.pixels[idx + 1] ?? roughness.pixels[idx] ?? 128;
    px[idx + 2] = metallic.pixels[idx + 2] ?? metallic.pixels[idx] ?? 0;
    px[idx + 3] = 255;
  }

  return new DataTexture(width, height, px, {
    colorSpace: 'linear',
    wrapS: ao.wrapS,
    wrapT: ao.wrapT,
    generateMipmaps: true,
  });
}

export interface ImperfectionLayerOptions {
  edgeWear?: number;
  rust?: number;
  waterStains?: number;
  fingerprints?: number;
  curvatureMap?: DataTexture;
  seed?: number;
}

/**
 * Applies multi-layered procedural surface imperfections (curvature-guided edge wear,
 * oxidized rust streaks, vertical water staining, and smudge/fingerprint roughness variation).
 */
function periodicNoise01(u: number, v: number, radiusU: number, radiusV: number, seed: number): number {
  const pu = Math.max(2, Math.round(radiusU * 2));
  const pv = Math.max(2, Math.round(radiusV * 2));
  return tileableFbm2D(u, v, pu, pv, { octaves: 4, persistence: 0.52, seed });
}

export function applyImperfectionLayers(
  maps: GeneratedPbrMaterialMaps,
  options: ImperfectionLayerOptions = {},
): GeneratedPbrMaterialMaps {
  const edgeWear = Math.max(0, Math.min(1, options.edgeWear ?? 0.35));
  const rust = Math.max(0, Math.min(1, options.rust ?? 0.2));
  const waterStains = Math.max(0, Math.min(1, options.waterStains ?? 0.25));
  const fingerprints = Math.max(0, Math.min(1, options.fingerprints ?? 0.15));
  const seed = options.seed ?? 5051;

  const w = maps.albedo.width;
  const h = maps.albedo.height;
  const alb = maps.albedo.pixels;
  const mr = maps.metallicRoughness.pixels;
  const ao = maps.ao.pixels;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;

      // Curvature mask (>0.5 means convex edge) using isotropic tiling periodic noise
      const curvSample = options.curvatureMap
        ? (options.curvatureMap.pixels[idx] ?? 128) / 255
        : Math.max(0, Math.min(1, 0.08 + periodicNoise01(u, v, 2.8, 2.8, seed) * 0.85));
      const aoNorm = (ao[idx] ?? 255) / 255;

      // 1. Edge wear: expose bare metal on metallic substrates or baked geometric edges;
      //    for dielectric surfaces without a baked curvature map, expose matte worn aggregate.
      const edgeMask = Math.max(0, (curvSample - 0.56) * 2.4) * edgeWear;
      if (edgeMask > 0.02) {
        const lift = Math.min(1, edgeMask);
        const baseMetal = (mr[idx + 2] ?? 0) / 255;
        const exposeMetal = options.curvatureMap !== undefined || baseMetal > 0.35;
        if (exposeMetal) {
          alb[idx] = Math.round(alb[idx]! * (1 - lift) + 205 * lift);
          alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - lift) + 210 * lift);
          alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - lift) + 216 * lift);
          mr[idx + 1] = Math.max(35, Math.round(mr[idx + 1]! * (1 - lift * 0.55)));
          mr[idx + 2] = Math.min(255, Math.round(mr[idx + 2]! + (235 - mr[idx + 2]!) * lift));
        } else {
          const wearLum = Math.min(185, alb[idx]! + 34);
          alb[idx] = Math.round(alb[idx]! * (1 - lift * 0.65) + wearLum * lift * 0.65);
          alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - lift * 0.65) + Math.min(185, alb[idx + 1]! + 32) * lift * 0.65);
          alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - lift * 0.65) + Math.min(185, alb[idx + 2]! + 30) * lift * 0.65);
          mr[idx + 1] = Math.min(248, Math.round(mr[idx + 1]! + (232 - mr[idx + 1]!) * lift * 0.35));
        }
      }

      // 2. Oxidized rust pockets pooling in concave crevices & blotches (seamless)
      const rustNoise = periodicNoise01(u, v, 1.9, 1.9, seed + 33);
      const rustMask = Math.max(0, rustNoise - 0.52) * (1.2 - aoNorm * 0.5) * rust * 2.0;
      if (rustMask > 0.02) {
        const rm = Math.min(1, rustMask);
        alb[idx] = Math.round(alb[idx]! * (1 - rm) + 132 * rm);
        alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - rm) + 56 * rm);
        alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - rm) + 28 * rm);
        mr[idx + 1] = Math.min(248, Math.round(mr[idx + 1]! + (225 - mr[idx + 1]!) * rm));
        mr[idx + 2] = Math.max(12, Math.round(mr[idx + 2]! * (1 - rm * 0.8)));
      }

      // 3. Seamless rainwater stains (periodic in both U and V -> zero repeating stripe artifacts)
      const streak = periodicNoise01(u, v, 3.6, 1.2, seed + 77);
      const stainMask = Math.max(0, streak - 0.62) * waterStains * 2.0;
      if (stainMask > 0.01) {
        const sm = Math.min(0.55, stainMask);
        alb[idx] = Math.round(alb[idx]! * (1 - sm * 0.3));
        alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - sm * 0.3));
        alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - sm * 0.28));
        mr[idx + 1] = Math.max(25, Math.round(mr[idx + 1]! * (1 - sm * 0.28)));
      }

      // 4. Micro-roughness smudge / fingerprint swirls (seamless)
      if (fingerprints > 0) {
        const swirl = periodicNoise01(u, v, 4.2, 4.2, seed + 141);
        const deltaR = (swirl - 0.5) * 65 * fingerprints;
        mr[idx + 1] = Math.max(20, Math.min(245, Math.round(mr[idx + 1]! + deltaR)));
      }
    }
  }
  return maps;
}

export type SurfaceBlendMode = 'height' | 'rust' | 'moss' | 'snow' | 'wetness' | 'dirt' | 'peeling_paint';

export interface SurfaceLayerBlendOptions {
  mode?: SurfaceBlendMode;
  amount?: number; // [0..1]
  heightContrast?: number;
  maskTexture?: DataTexture;
  seed?: number;
}

/**
 * Combines a base PBR texture set with an overlay material set using height-competition
 * blending and whiteout tangent-space normal combination (supports rust, moss, snow, wetness, dirt, or peeled paint).
 */
export function blendSurfaceTextureLayers(
  base: GeneratedPbrMaterialMaps,
  overlay: GeneratedPbrMaterialMaps,
  options: SurfaceLayerBlendOptions = {},
): GeneratedPbrMaterialMaps {
  const mode = options.mode ?? 'height';
  const amount = Math.max(0, Math.min(1, options.amount ?? 0.5));
  const contrast = Math.max(0.04, Math.min(1, options.heightContrast ?? 0.25));
  const seed = options.seed ?? 6203;
  const w = base.albedo.width;
  const h = base.albedo.height;

  const albedoPx = new Uint8Array(w * h * 4);
  const normalPx = new Uint8Array(w * h * 4);
  const mrPx = new Uint8Array(w * h * 4);
  const aoPx = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;
      const ox = Math.floor((x / w) * overlay.albedo.width);
      const oy = Math.floor((y / h) * overlay.albedo.height);
      const oIdx = (oy * overlay.albedo.width + ox) * 4;

      const maskSample = options.maskTexture
        ? (options.maskTexture.pixels[idx] ?? 128) / 255
        : tileableFbm2D(u, v, 4, 4, { octaves: 4, seed });

      const baseH = (base.ao.pixels[idx] ?? 128) / 255;
      const overH = (overlay.ao.pixels[oIdx] ?? 128) / 255;
      const heightComp = overH + maskSample * amount * 1.4 - (baseH + (1 - amount) * 0.7);
      const t = Math.max(0, Math.min(1, 0.5 + heightComp / contrast));

      if (mode === 'wetness') {
        const wet = Math.max(0, Math.min(1, (maskSample - (1 - amount)) * 2.2));
        const darken = 1 - wet * 0.42;
        albedoPx[idx] = Math.round(base.albedo.pixels[idx]! * darken);
        albedoPx[idx + 1] = Math.round(base.albedo.pixels[idx + 1]! * darken);
        albedoPx[idx + 2] = Math.round(base.albedo.pixels[idx + 2]! * darken);
        albedoPx[idx + 3] = 255;

        // Flatten base micro-normals under pooled water film
        const bnx = base.normal.pixels[idx]! * (1 - wet * 0.7) + 128 * wet * 0.7;
        const bny = base.normal.pixels[idx + 1]! * (1 - wet * 0.7) + 128 * wet * 0.7;
        const bnz = base.normal.pixels[idx + 2]! * (1 - wet * 0.7) + 255 * wet * 0.7;
        normalPx[idx] = Math.round(bnx);
        normalPx[idx + 1] = Math.round(bny);
        normalPx[idx + 2] = Math.round(bnz);
        normalPx[idx + 3] = 255;

        mrPx[idx] = 0;
        mrPx[idx + 1] = Math.round(base.metallicRoughness.pixels[idx + 1]! * (1 - wet * 0.86) + 14 * wet);
        mrPx[idx + 2] = base.metallicRoughness.pixels[idx + 2]!;
        mrPx[idx + 3] = 255;
        aoPx[idx] = aoPx[idx + 1] = aoPx[idx + 2] = base.ao.pixels[idx]!;
        aoPx[idx + 3] = 255;
        continue;
      }

      for (let c = 0; c < 3; c++) {
        albedoPx[idx + c] = Math.round(base.albedo.pixels[idx + c]! * (1 - t) + overlay.albedo.pixels[oIdx + c]! * t);
      }
      albedoPx[idx + 3] = 255;

      // Whiteout tangent-space normal blend
      const nx0 = (base.normal.pixels[idx]! / 255) * 2 - 1;
      const ny0 = (base.normal.pixels[idx + 1]! / 255) * 2 - 1;
      const nz0 = (base.normal.pixels[idx + 2]! / 255) * 2 - 1;
      const nx1 = (overlay.normal.pixels[oIdx]! / 255) * 2 - 1;
      const ny1 = (overlay.normal.pixels[oIdx + 1]! / 255) * 2 - 1;
      const nz1 = (overlay.normal.pixels[oIdx + 2]! / 255) * 2 - 1;
      const bx = nx0 * (1 - t) + nx1 * t;
      const by = ny0 * (1 - t) + ny1 * t;
      const bz = Math.max(0.1, nz0 * (1 - t * 0.5) + nz1 * t);
      const bLen = Math.hypot(bx, by, bz) || 1;
      normalPx[idx] = Math.round(((bx / bLen) * 0.5 + 0.5) * 255);
      normalPx[idx + 1] = Math.round(((by / bLen) * 0.5 + 0.5) * 255);
      normalPx[idx + 2] = Math.round(((bz / bLen) * 0.5 + 0.5) * 255);
      normalPx[idx + 3] = 255;

      mrPx[idx] = 0;
      mrPx[idx + 1] = Math.round(base.metallicRoughness.pixels[idx + 1]! * (1 - t) + overlay.metallicRoughness.pixels[oIdx + 1]! * t);
      mrPx[idx + 2] = Math.round(base.metallicRoughness.pixels[idx + 2]! * (1 - t) + overlay.metallicRoughness.pixels[oIdx + 2]! * t);
      mrPx[idx + 3] = 255;

      const aoVal = Math.round(base.ao.pixels[idx]! * (1 - t) + overlay.ao.pixels[oIdx]! * t);
      aoPx[idx] = aoVal;
      aoPx[idx + 1] = aoVal;
      aoPx[idx + 2] = aoVal;
      aoPx[idx + 3] = 255;
    }
  }

  const albedo = new DataTexture(w, h, albedoPx, { colorSpace: 'srgb', wrapS: base.albedo.wrapS, wrapT: base.albedo.wrapT, generateMipmaps: true });
  const normal = new DataTexture(w, h, normalPx, { colorSpace: 'linear', wrapS: base.normal.wrapS, wrapT: base.normal.wrapT, generateMipmaps: true });
  const metallicRoughness = new DataTexture(w, h, mrPx, { colorSpace: 'linear', wrapS: base.metallicRoughness.wrapS, wrapT: base.metallicRoughness.wrapT, generateMipmaps: true });
  const ao = new DataTexture(w, h, aoPx, { colorSpace: 'linear', wrapS: base.ao.wrapS, wrapT: base.ao.wrapT, generateMipmaps: true });

  return {
    preset: base.preset,
    albedo,
    normal,
    metallicRoughness,
    ao,
    dispose() {
      albedo.dispose();
      normal.dispose();
      metallicRoughness.dispose();
      ao.dispose();
    },
  };
}

/**
 * Applies soot/burn scorching and branching fracture cracks into a PBR material map set in-place.
 */
export function applyBurnAndCrackWeathering(
  maps: GeneratedPbrMaterialMaps,
  options: { scorch?: number; cracks?: number; seed?: number } = {},
): GeneratedPbrMaterialMaps {
  const scorch = Math.max(0, Math.min(1, options.scorch ?? 0.35));
  const cracks = Math.max(0, Math.min(1, options.cracks ?? 0.3));
  const seed = options.seed ?? 7411;
  const w = maps.albedo.width;
  const h = maps.albedo.height;
  const alb = maps.albedo.pixels;
  const mr = maps.metallicRoughness.pixels;
  const ao = maps.ao.pixels;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;

      if (scorch > 0) {
        const burn = Math.max(0, tileableFbm2D(u, v, 3, 3, { octaves: 4, seed }) - 0.54) * 2.2 * scorch;
        const bm = Math.min(0.85, burn);
        alb[idx] = Math.round(alb[idx]! * (1 - bm) + 22 * bm);
        alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - bm) + 19 * bm);
        alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - bm) + 18 * bm);
        mr[idx + 1] = Math.min(250, Math.round(mr[idx + 1]! + (242 - mr[idx + 1]!) * bm));
      }

      if (cracks > 0) {
        const ridge = Math.abs(tileableFbm2D(u, v, 6, 6, { octaves: 4, seed: seed + 19 }) * 2 - 1);
        const cm = ridge < 0.045 ? (1 - ridge / 0.045) * cracks : 0;
        if (cm > 0.01) {
          alb[idx] = Math.round(alb[idx]! * (1 - cm * 0.65));
          alb[idx + 1] = Math.round(alb[idx + 1]! * (1 - cm * 0.65));
          alb[idx + 2] = Math.round(alb[idx + 2]! * (1 - cm * 0.65));
          ao[idx] = ao[idx + 1] = ao[idx + 2] = Math.max(15, Math.round(ao[idx]! * (1 - cm * 0.75)));
        }
      }
    }
  }
  return maps;
}
