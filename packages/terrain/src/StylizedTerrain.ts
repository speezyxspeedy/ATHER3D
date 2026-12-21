import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Vector3, clamp, lerp, smoothstep } from '@aether3d/math';
import { Heightmap, Noise2D } from './Terrain.js';

export type StylizedTerrainPreset =
  | 'japanese_valley'
  | 'anime_highlands'
  | 'painterly_forest'
  | 'coastal_cliffs'
  | 'hybrid_mountain_basin';

export interface StylizedTerrainPalette {
  readonly grassHex: number;
  readonly meadowHighlightHex: number;
  readonly mossHex: number;
  readonly rockHex: number;
  readonly pathHex: number;
  readonly shorelineHex: number;
  readonly snowPeakHex: number;
}

export interface SplinePoint2D {
  readonly x: number;
  readonly z: number;
}

export interface StylizedTerrainOptions {
  readonly preset?: StylizedTerrainPreset;
  readonly columns?: number;
  readonly rows?: number;
  readonly width?: number;
  readonly depth?: number;
  readonly maxElevation?: number;
  readonly waterLevel?: number;
  readonly terraceSteps?: number;
  readonly seed?: number;
  readonly pathPoints?: readonly SplinePoint2D[];
  readonly pathHalfWidth?: number;
  readonly riverPoints?: readonly SplinePoint2D[];
  readonly pondCenter?: readonly [number, number];
  readonly pondRadius?: number;
  readonly palette?: Partial<StylizedTerrainPalette>;
}

export interface StylizedTerrainData {
  readonly preset: StylizedTerrainPreset;
  readonly heightmap: Heightmap;
  readonly width: number;
  readonly depth: number;
  readonly waterLevel: number;
  readonly pondCenter: readonly [number, number];
  readonly pondRadius: number;
  readonly waterfallLip: readonly [number, number, number];
  readonly splatWeights: Float32Array; // 4 channels per sample: [grass, rock, path, shore]
  readonly pathMask: Float32Array;
  readonly waterMask: Float32Array;
  sampleHeightAtWorld(worldX: number, worldZ: number): number;
  sampleNormalAtWorld(worldX: number, worldZ: number, target?: Vector3): Vector3;
  sampleSlopeAtWorld(worldX: number, worldZ: number): number;
  sampleSplatAtWorld(worldX: number, worldZ: number): {
    grass: number;
    rock: number;
    path: number;
    shore: number;
  };
  sculptBrush(
    worldX: number,
    worldZ: number,
    radius: number,
    deltaHeight: number,
    mode?: 'raise' | 'lower' | 'flatten' | 'smooth',
  ): void;
  buildGeometry(options?: {
    readonly stride?: number;
    readonly palette?: Partial<StylizedTerrainPalette>;
    readonly flatFaceted?: boolean;
  }): BufferGeometry;
  buildLodGeometries(options?: {
    readonly palette?: Partial<StylizedTerrainPalette>;
  }): {
    readonly lod0: BufferGeometry;
    readonly lod1: BufferGeometry;
    readonly lod2: BufferGeometry;
  };
}

const DEFAULT_PALETTES: Record<StylizedTerrainPreset, StylizedTerrainPalette> = {
  japanese_valley: {
    grassHex: 0x4ca65c,
    meadowHighlightHex: 0x80c966,
    mossHex: 0x3b7d54,
    rockHex: 0x767d8a,
    pathHex: 0xc9af89,
    shorelineHex: 0xbda77e,
    snowPeakHex: 0xe6ecf5,
  },
  anime_highlands: {
    grassHex: 0x5cc969,
    meadowHighlightHex: 0x9ce372,
    mossHex: 0x3d9973,
    rockHex: 0x79849e,
    pathHex: 0xd9bf94,
    shorelineHex: 0xd6c79c,
    snowPeakHex: 0xf0f7ff,
  },
  painterly_forest: {
    grassHex: 0x568c48,
    meadowHighlightHex: 0x87b357,
    mossHex: 0x3f7042,
    rockHex: 0x73706a,
    pathHex: 0xa6835c,
    shorelineHex: 0x968566,
    snowPeakHex: 0xd9dcd6,
  },
  coastal_cliffs: {
    grassHex: 0x62ba64,
    meadowHighlightHex: 0x9cd975,
    mossHex: 0x468a5c,
    rockHex: 0x8c877e,
    pathHex: 0xd4be92,
    shorelineHex: 0xe8d9ae,
    snowPeakHex: 0xf2f0eb,
  },
  hybrid_mountain_basin: {
    grassHex: 0x468247,
    meadowHighlightHex: 0x6ba656,
    mossHex: 0x346141,
    rockHex: 0x6e7178,
    pathHex: 0x9e886e,
    shorelineHex: 0xa6987e,
    snowPeakHex: 0xdfe6ee,
  },
};

function distPointToSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const len2 = vx * vx + vz * vz;
  if (len2 < 1e-6) return { dist: Math.hypot(px - ax, pz - az), t: 0 };
  const t = clamp(((px - ax) * vx + (pz - az) * vz) / len2, 0, 1);
  return {
    dist: Math.hypot(px - (ax + vx * t), pz - (az + vz * t)),
    t,
  };
}

function minDistanceToPolyline2D(
  px: number,
  pz: number,
  pts: readonly SplinePoint2D[],
): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(px - pts[0]!.x, pz - pts[0]!.z);
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const d = distPointToSegment2D(px, pz, a.x, a.z, b.x, b.z).dist;
    if (d < best) best = d;
  }
  return best;
}

/**
 * Applies stylized thermal slope relaxation and optional stepped terraces while keeping
 * clean crisp ridge silhouettes for painted and anime landscapes.
 */
export function applyStylizedErosion(
  heightmap: Heightmap,
  options: { readonly iterations?: number; readonly talusSlope?: number; readonly terraceStep?: number } = {},
): void {
  const iterations = Math.max(1, Math.min(20, Math.floor(options.iterations ?? 5)));
  const talus = options.talusSlope ?? 0.38;
  const terraceStep = options.terraceStep ?? 0;
  const cols = heightmap.columns;
  const rows = heightmap.rows;
  const data = heightmap.data;
  const delta = new Float32Array(data.length);

  for (let it = 0; it < iterations; it++) {
    delta.fill(0);
    for (let z = 1; z < rows - 1; z++) {
      for (let x = 1; x < cols - 1; x++) {
        const idx = z * cols + x;
        const h = data[idx]!;
        let maxDiff = 0;
        let maxIdx = -1;
        const nIdx = [idx - 1, idx + 1, idx - cols, idx + cols];
        for (const ni of nIdx) {
          const diff = h - data[ni]!;
          if (diff > maxDiff) {
            maxDiff = diff;
            maxIdx = ni;
          }
        }
        if (maxIdx >= 0 && maxDiff > talus) {
          const transfer = (maxDiff - talus) * 0.24;
          delta[idx] = (delta[idx] ?? 0) - transfer;
          delta[maxIdx] = (delta[maxIdx] ?? 0) + transfer;
        }
      }
    }
    for (let i = 0; i < data.length; i++) {
      data[i] = (data[i] ?? 0) + (delta[i] ?? 0);
    }
  }

  if (terraceStep > 0.1) {
    for (let i = 0; i < data.length; i++) {
      const h = data[i]!;
      const q = Math.floor(h / terraceStep) * terraceStep;
      const f = clamp((h - q) / terraceStep, 0, 1);
      const shaped = smoothstep(0.15, 0.85, f) * terraceStep;
      data[i] = lerp(h, q + shaped, 0.28);
    }
  }
}

/**
 * Generates a stylized sculpted terrain dataset with valleys, terraces, shrine paths,
 * creek/lake basins, waterfall cliff drops, splat blend masks, and LOD/vertex-color geometry builders.
 */
export function generateStylizedTerrain(options: StylizedTerrainOptions = {}): StylizedTerrainData {
  const preset = options.preset ?? 'japanese_valley';
  const columns = Math.max(24, Math.min(192, Math.floor(options.columns ?? 84)));
  const rows = Math.max(24, Math.min(192, Math.floor(options.rows ?? 84)));
  const width = options.width ?? 140;
  const depth = options.depth ?? 140;
  const maxElevation = options.maxElevation ?? 18;
  const waterLevel = options.waterLevel ?? -1.35;
  const seed = Math.floor(options.seed ?? 1703);

  const pondCenter: readonly [number, number] = options.pondCenter ?? [8, 10];
  const pondRadius = options.pondRadius ?? 17;

  const pathPoints: readonly SplinePoint2D[] =
    options.pathPoints ??
    [
      { x: -34, z: 36 },
      { x: -18, z: 22 },
      { x: -6, z: 12 },
      { x: 5, z: 5 },
      { x: 16, z: -6 },
      { x: 24, z: -20 },
      { x: 26, z: -34 },
    ];
  const pathHalfWidth = options.pathHalfWidth ?? 3.2;

  const riverPoints: readonly SplinePoint2D[] =
    options.riverPoints ??
    [
      { x: -18, z: -56 },
      { x: -12, z: -32 },
      { x: -4, z: -12 },
      { x: pondCenter[0], z: pondCenter[1] },
      { x: 18, z: 30 },
      { x: 30, z: 62 },
    ];

  const noise = new Noise2D(seed);
  const heightmap = new Heightmap(columns, rows);
  const pathMask = new Float32Array(columns * rows);
  const waterMask = new Float32Array(columns * rows);

  let waterfallLip: [number, number, number] = [-10, 6.2, -32];

  for (let z = 0; z < rows; z++) {
    const v = z / (rows - 1);
    const wz = (v - 0.5) * depth;
    for (let x = 0; x < columns; x++) {
      const u = x / (columns - 1);
      const wx = (u - 0.5) * width;
      const idx = z * columns + x;

      const baseNoise = noise.fbm(wx * 0.022, wz * 0.022, { octaves: 4, persistence: 0.5 });
      const ridgeNoise = 1 - Math.abs(noise.fbm(wx * 0.015 + 11.4, wz * 0.015 - 7.1, { octaves: 3 }));

      let h = 0;
      if (preset === 'japanese_valley') {
        // Dramatic backdrop mountain arc in -Z and flanks +/-X opening onto serene central pond & shrine plateau
        const radial = Math.hypot(wx * 0.85, wz * 0.92) / (width * 0.52);
        const rimBowl = Math.pow(clamp(radial - 0.3, 0, 1.3), 1.65) * (maxElevation * 0.82);
        const northCliff = wz < -24 ? smoothstep(-22, -52, wz) * (maxElevation * 0.65 + ridgeNoise * 5.2) : 0;
        const shrinePlateau =
          Math.exp(-((wx - 24) * (wx - 24) + (wz + 22) * (wz + 22)) / 240) * 3.8;
        h = 0.75 + baseNoise * 2.4 + rimBowl + northCliff + shrinePlateau;
      } else if (preset === 'coastal_cliffs') {
        const seaSide = smoothstep(4, 34, wz);
        const cliff = (1 - seaSide) * (3.2 + ridgeNoise * maxElevation * 0.62 + baseNoise * 2.6);
        h = lerp(cliff, waterLevel - 1.8, seaSide);
      } else if (preset === 'anime_highlands') {
        const tiers = Math.floor((ridgeNoise * 0.7 + 0.3) * 5) / 4;
        h = 0.8 + lerp(baseNoise * 3.8 + ridgeNoise * maxElevation * 0.55, tiers * maxElevation * 0.62, 0.38);
      } else {
        const valley = smoothstep(0.18, 0.92, Math.hypot(wx, wz) / (width * 0.55));
        h = 0.6 + baseNoise * 3.2 + ridgeNoise * 4.5 + valley * maxElevation * 0.52;
      }

      // Carve river channel & serene lake basin
      const riverDist = minDistanceToPolyline2D(wx, wz, riverPoints);
      const riverBank = smoothstep(2.4, 9.2, riverDist);
      const pondDist = Math.hypot(wx - pondCenter[0], wz - pondCenter[1]);
      const pondBank = smoothstep(pondRadius * 0.62, pondRadius * 1.18, pondDist);
      const waterCut = Math.min(riverBank, pondBank);

      if (preset !== 'coastal_cliffs') {
        const targetWaterBed = waterLevel - 1.15 - (1 - waterCut) * 0.9;
        // Keep upstream (-Z < -28) elevated above a crisp waterfall drop ledge!
        const upstreamStep = wz < -28 ? smoothstep(-25, -38, wz) * 7.6 : 0;
        h = lerp(targetWaterBed + upstreamStep, h + upstreamStep * 0.2, waterCut);
      }
      waterMask[idx] = clamp(1 - waterCut, 0, 1);

      // Carve winding stone/soil shrine path above water level
      const pDist = minDistanceToPolyline2D(wx, wz, pathPoints);
      const pWeight = 1 - smoothstep(pathHalfWidth * 0.55, pathHalfWidth * 1.45, pDist);
      pathMask[idx] = pWeight;
      if (pWeight > 0.01) {
        const flatTarget = wz < -14 ? lerp(0.9, 3.8, smoothstep(-14, -30, wz)) : Math.max(waterLevel + 0.75, h * 0.68);
        h = lerp(h, flatTarget, pWeight * 0.72);
      }

      heightmap.data[idx] = h;
    }
  }

  applyStylizedErosion(heightmap, {
    iterations: 4,
    talusSlope: 0.48,
    terraceStep: options.terraceSteps ?? (preset === 'anime_highlands' ? 2.4 : 0),
  });

  // Record exact waterfall lip height slightly behind river point at z=-30
  const lipH = heightmap.sampleHeight(
    (-11 / width) + 0.5,
    (-30 / depth) + 0.5,
  );
  waterfallLip = [-11, lipH, -30];

  // Recompute splat map & vertex helper
  const splatWeights = new Float32Array(columns * rows * 4);
  const sampleNormalScratch = new Vector3();

  for (let z = 0; z < rows; z++) {
    const v = z / (rows - 1);
    for (let x = 0; x < columns; x++) {
      const u = x / (columns - 1);
      const idx = z * columns + x;
      const h = heightmap.getAt(x, z);
      heightmap.sampleNormal(u, v, width, depth, sampleNormalScratch);
      const slope = 1 - clamp(sampleNormalScratch.y, 0, 1);

      const pW = pathMask[idx]!;
      const shoreW = clamp(1 - Math.abs(h - waterLevel) / 1.4, 0, 1) * (1 - pW * 0.6);
      const rockW = smoothstep(0.24, 0.56, slope);
      const grassW = Math.max(0.05, 1 - Math.max(pW, rockW, shoreW));
      const sum = grassW + rockW + pW + shoreW;

      splatWeights[idx * 4] = grassW / sum;
      splatWeights[idx * 4 + 1] = rockW / sum;
      splatWeights[idx * 4 + 2] = pW / sum;
      splatWeights[idx * 4 + 3] = shoreW / sum;
    }
  }

  const worldToUv = (worldX: number, worldZ: number): [number, number] => [
    clamp(worldX / width + 0.5, 0, 1),
    clamp(worldZ / depth + 0.5, 0, 1),
  ];

  const sampleHeightAtWorld = (worldX: number, worldZ: number): number => {
    const [u, v] = worldToUv(worldX, worldZ);
    return heightmap.sampleHeight(u, v);
  };

  const sampleNormalAtWorld = (worldX: number, worldZ: number, target = new Vector3()): Vector3 => {
    const [u, v] = worldToUv(worldX, worldZ);
    return heightmap.sampleNormal(u, v, width, depth, target);
  };

  const sampleSlopeAtWorld = (worldX: number, worldZ: number): number => {
    const n = sampleNormalAtWorld(worldX, worldZ, sampleNormalScratch);
    return 1 - clamp(n.y, 0, 1);
  };

  const sampleSplatAtWorld = (worldX: number, worldZ: number) => {
    const [u, v] = worldToUv(worldX, worldZ);
    const col = Math.min(columns - 1, Math.round(u * (columns - 1)));
    const row = Math.min(rows - 1, Math.round(v * (rows - 1)));
    const i = (row * columns + col) * 4;
    return {
      grass: splatWeights[i]!,
      rock: splatWeights[i + 1]!,
      path: splatWeights[i + 2]!,
      shore: splatWeights[i + 3]!,
    };
  };

  const sculptBrush = (
    worldX: number,
    worldZ: number,
    radius: number,
    deltaHeight: number,
    mode: 'raise' | 'lower' | 'flatten' | 'smooth' = 'raise',
  ): void => {
    const safeRad = Math.max(0.5, radius);
    const targetH = sampleHeightAtWorld(worldX, worldZ);
    for (let z = 0; z < rows; z++) {
      const wz = (z / (rows - 1) - 0.5) * depth;
      for (let x = 0; x < columns; x++) {
        const wx = (x / (columns - 1) - 0.5) * width;
        const dist = Math.hypot(wx - worldX, wz - worldZ);
        if (dist > safeRad) continue;
        const w = 1 - smoothstep(0, safeRad, dist);
        const idx = z * columns + x;
        if (mode === 'raise') {
          heightmap.data[idx] = (heightmap.data[idx] ?? 0) + deltaHeight * w;
        } else if (mode === 'lower') {
          heightmap.data[idx] = (heightmap.data[idx] ?? 0) - Math.abs(deltaHeight) * w;
        } else if (mode === 'flatten') {
          heightmap.data[idx] = lerp(heightmap.data[idx]!, targetH, clamp(w * Math.abs(deltaHeight), 0, 1));
        } else {
          const avg =
            (heightmap.getAt(x - 1, z) +
              heightmap.getAt(x + 1, z) +
              heightmap.getAt(x, z - 1) +
              heightmap.getAt(x, z + 1)) *
            0.25;
          heightmap.data[idx] = lerp(heightmap.data[idx]!, avg, w * 0.5);
        }
      }
    }
  };

  const buildGeometry = (buildOpts?: {
    readonly stride?: number;
    readonly palette?: Partial<StylizedTerrainPalette>;
    readonly flatFaceted?: boolean;
  }): BufferGeometry => {
    const stride = Math.max(1, Math.min(4, Math.floor(buildOpts?.stride ?? 1)));
    const pal: StylizedTerrainPalette = {
      ...DEFAULT_PALETTES[preset],
      ...options.palette,
      ...buildOpts?.palette,
    };

    const segX = Math.max(8, Math.floor((columns - 1) / stride));
    const segZ = Math.max(8, Math.floor((rows - 1) / stride));
    const gCols = segX + 1;
    const gRows = segZ + 1;
    const vCount = gCols * gRows;
    const positions = new Float32Array(vCount * 3);
    const normals = new Float32Array(vCount * 3);
    const uvs = new Float32Array(vCount * 2);
    const colors = new Float32Array(vCount * 3);
    const indices = new Uint32Array(segX * segZ * 6);

    const hexToLin = (hex: number): [number, number, number] => [
      ((hex >> 16) & 255) / 255,
      ((hex >> 8) & 255) / 255,
      (hex & 255) / 255,
    ];
    const cGrass = hexToLin(pal.grassHex);
    const cMeadow = hexToLin(pal.meadowHighlightHex);
    const cMoss = hexToLin(pal.mossHex);
    const cRock = hexToLin(pal.rockHex);
    const cPath = hexToLin(pal.pathHex);
    const cShore = hexToLin(pal.shorelineHex);
    const cSnow = hexToLin(pal.snowPeakHex);

    const nScratch = new Vector3();

    for (let z = 0; z < gRows; z++) {
      const v = z / segZ;
      for (let x = 0; x < gCols; x++) {
        const u = x / segX;
        const idx = z * gCols + x;
        const px = (u - 0.5) * width;
        const pz = (v - 0.5) * depth;
        const py = heightmap.sampleHeight(u, v);
        heightmap.sampleNormal(u, v, width, depth, nScratch);

        positions[idx * 3] = px;
        positions[idx * 3 + 1] = py;
        positions[idx * 3 + 2] = pz;

        normals[idx * 3] = nScratch.x;
        normals[idx * 3 + 1] = nScratch.y;
        normals[idx * 3 + 2] = nScratch.z;

        uvs[idx * 2] = u * 8;
        uvs[idx * 2 + 1] = v * 8;

        // Multi-biome stylized painted palette blending
        const hmCol = Math.min(columns - 1, Math.round(u * (columns - 1)));
        const hmRow = Math.min(rows - 1, Math.round(v * (rows - 1)));
        const splatIdx = (hmRow * columns + hmCol) * 4;
        const wGrass = splatWeights[splatIdx]!;
        const wRock = splatWeights[splatIdx + 1]!;
        const wPath = splatWeights[splatIdx + 2]!;
        const wShore = splatWeights[splatIdx + 3]!;

        const sunBand = clamp(noise.fbm(px * 0.04, pz * 0.04, { octaves: 2 }) * 0.5 + 0.5, 0, 1);
        const lushR = lerp(lerp(cMoss[0], cGrass[0], sunBand), cMeadow[0], sunBand * 0.65);
        const lushG = lerp(lerp(cMoss[1], cGrass[1], sunBand), cMeadow[1], sunBand * 0.65);
        const lushB = lerp(lerp(cMoss[2], cGrass[2], sunBand), cMeadow[2], sunBand * 0.65);

        let cr = lushR * wGrass + cRock[0] * wRock + cPath[0] * wPath + cShore[0] * wShore;
        let cg = lushG * wGrass + cRock[1] * wRock + cPath[1] * wPath + cShore[1] * wShore;
        let cb = lushB * wGrass + cRock[2] * wRock + cPath[2] * wPath + cShore[2] * wShore;

        const snowMix = smoothstep(maxElevation * 0.72, maxElevation * 0.96, py) * clamp(nScratch.y * 1.3, 0, 1);
        cr = lerp(cr, cSnow[0], snowMix);
        cg = lerp(cg, cSnow[1], snowMix);
        cb = lerp(cb, cSnow[2], snowMix);

        colors[idx * 3] = clamp(cr, 0, 1);
        colors[idx * 3 + 1] = clamp(cg, 0, 1);
        colors[idx * 3 + 2] = clamp(cb, 0, 1);
      }
    }

    let ptr = 0;
    for (let z = 0; z < segZ; z++) {
      for (let x = 0; x < segX; x++) {
        const a = z * gCols + x;
        const b = a + 1;
        const c = a + gCols;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    if (buildOpts?.flatFaceted) {
      geometry.computeVertexNormals();
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  };

  const buildLodGeometries = (lodOpts?: { readonly palette?: Partial<StylizedTerrainPalette> }) => ({
    lod0: buildGeometry({ stride: 1, ...(lodOpts?.palette ? { palette: lodOpts.palette } : {}) }),
    lod1: buildGeometry({ stride: 2, ...(lodOpts?.palette ? { palette: lodOpts.palette } : {}) }),
    lod2: buildGeometry({ stride: 4, ...(lodOpts?.palette ? { palette: lodOpts.palette } : {}) }),
  });

  return {
    preset,
    heightmap,
    width,
    depth,
    waterLevel,
    pondCenter,
    pondRadius,
    waterfallLip,
    splatWeights,
    pathMask,
    waterMask,
    sampleHeightAtWorld,
    sampleNormalAtWorld,
    sampleSlopeAtWorld,
    sampleSplatAtWorld,
    sculptBrush,
    buildGeometry,
    buildLodGeometries,
  };
}
