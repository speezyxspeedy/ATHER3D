import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Vector3, clamp, lerp, smoothstep } from '@aether3d/math';
import { Heightmap, Noise2D, TerrainChunk } from './Terrain.js';

export type BiomeId =
  | 'ocean'
  | 'coast'
  | 'plains'
  | 'forest'
  | 'desert'
  | 'canyon'
  | 'mountain'
  | 'alpine_snow'
  | 'urban';

export type WorldOverrideKind = 'flatten' | 'biome_pin' | 'height_delta' | 'clear_foliage';

export interface WorldOverrideRegion {
  readonly id: string;
  readonly kind: WorldOverrideKind;
  readonly centerX: number;
  readonly centerZ: number;
  readonly radius: number;
  readonly falloff?: number;
  readonly targetHeight?: number;
  readonly heightDelta?: number;
  readonly biome?: BiomeId;
}

export interface WorldGeneratorConfig {
  readonly seed?: number;
  readonly seaLevel?: number;
  readonly islandMode?: boolean;
  readonly islandRadius?: number;
  readonly continentScale?: number;
  readonly mountainScale?: number;
  readonly maxElevation?: number;
  readonly riverStrength?: number;
  readonly canyonStrength?: number;
  readonly caveThreshold?: number;
  readonly overrides?: readonly WorldOverrideRegion[];
}

export interface WorldSample {
  readonly height: number;
  readonly dominantBiome: BiomeId;
  readonly biomeWeights: Record<BiomeId, number>;
  readonly temperature: number;
  readonly moisture: number;
  readonly slopeEstimate: number;
  readonly riverFactor: number;
  readonly isUnderwater: boolean;
  readonly foliageAllowed: boolean;
  readonly rgbTint: readonly [number, number, number];
}

export interface WorldScatterInstance {
  readonly kind: 'tree' | 'pine' | 'cactus' | 'rock' | 'ruin_pillar' | 'campfire' | 'building_lot';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly scale: number;
  readonly yaw: number;
  readonly biome: BiomeId;
}

export interface WorldPoiSite {
  readonly id: string;
  readonly kind: 'settlement' | 'watchtower' | 'ancient_ruin' | 'cave_mouth' | 'harbor';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly biome: BiomeId;
}

export interface RoadSegment {
  readonly fromPoiId: string;
  readonly toPoiId: string;
  readonly points: readonly Vector3[];
  readonly width: number;
  readonly length: number;
}

export interface GeneratedWorldRegion {
  readonly regionX: number;
  readonly regionZ: number;
  readonly regionSize: number;
  readonly resolution: number;
  readonly heightmap: Heightmap;
  readonly terrain: TerrainChunk;
  readonly samples: readonly WorldSample[];
  readonly scatter: readonly WorldScatterInstance[];
  readonly pois: readonly WorldPoiSite[];
  readonly waterAreaFraction: number;
  readonly caveMesh: BufferGeometry | null;
  dispose(): void;
}

const BIOME_COLORS: Record<BiomeId, readonly [number, number, number]> = {
  ocean: [0.09, 0.25, 0.42],
  coast: [0.84, 0.78, 0.58],
  plains: [0.34, 0.58, 0.26],
  forest: [0.18, 0.43, 0.21],
  desert: [0.82, 0.67, 0.42],
  canyon: [0.64, 0.36, 0.24],
  mountain: [0.46, 0.47, 0.5],
  alpine_snow: [0.92, 0.95, 0.98],
  urban: [0.44, 0.46, 0.49],
};

function deterministicHash2(x: number, z: number, seed: number): number {
  let h = (Math.imul(Math.floor(x), 374761393) + Math.imul(Math.floor(z), 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function zeroWeights(): Record<BiomeId, number> {
  return {
    ocean: 0,
    coast: 0,
    plains: 0,
    forest: 0,
    desert: 0,
    canyon: 0,
    mountain: 0,
    alpine_snow: 0,
    urban: 0,
  };
}

/**
 * Deterministic multi-biome open-world synthesizer generating continents, islands,
 * mountain ridges, carved canyons, meandering rivers, cave geometry, POIs, and road networks.
 */
export class WorldGenerator {
  readonly seed: number;
  readonly seaLevel: number;
  readonly islandMode: boolean;
  readonly islandRadius: number;
  readonly continentScale: number;
  readonly mountainScale: number;
  readonly maxElevation: number;
  readonly riverStrength: number;
  readonly canyonStrength: number;
  readonly caveThreshold: number;
  private readonly overrides: WorldOverrideRegion[];
  private readonly continentNoise: Noise2D;
  private readonly detailNoise: Noise2D;
  private readonly climateTempNoise: Noise2D;
  private readonly climateMoistNoise: Noise2D;
  private readonly ridgeNoise: Noise2D;
  private readonly riverNoise: Noise2D;
  private readonly caveNoiseA: Noise2D;
  private readonly caveNoiseB: Noise2D;

  constructor(config: WorldGeneratorConfig = {}) {
    this.seed = config.seed ?? 202604;
    this.seaLevel = config.seaLevel ?? 0;
    this.islandMode = config.islandMode ?? false;
    this.islandRadius = Math.max(40, config.islandRadius ?? 260);
    this.continentScale = config.continentScale ?? 0.0045;
    this.mountainScale = config.mountainScale ?? 0.011;
    this.maxElevation = Math.max(4, config.maxElevation ?? 46);
    this.riverStrength = clamp(config.riverStrength ?? 0.72, 0, 2);
    this.canyonStrength = clamp(config.canyonStrength ?? 0.65, 0, 2);
    this.caveThreshold = clamp(config.caveThreshold ?? 0.62, 0.1, 0.95);
    this.overrides = [...(config.overrides ?? [])];

    this.continentNoise = new Noise2D(this.seed);
    this.detailNoise = new Noise2D(this.seed + 101);
    this.climateTempNoise = new Noise2D(this.seed + 211);
    this.climateMoistNoise = new Noise2D(this.seed + 307);
    this.ridgeNoise = new Noise2D(this.seed + 409);
    this.riverNoise = new Noise2D(this.seed + 503);
    this.caveNoiseA = new Noise2D(this.seed + 607);
    this.caveNoiseB = new Noise2D(this.seed + 709);
  }

  addOverride(override: WorldOverrideRegion): this {
    this.overrides.push(override);
    return this;
  }

  clearOverrides(): void {
    this.overrides.length = 0;
  }

  sampleAt(x: number, z: number): WorldSample {
    const cRaw = this.continentNoise.fbm(x * this.continentScale, z * this.continentScale, {
      octaves: 4,
      persistence: 0.5,
    });
    const detail = this.detailNoise.fbm(x * 0.032, z * 0.032, { octaves: 3, persistence: 0.45 });
    const temp = clamp(0.5 + 0.5 * this.climateTempNoise.fbm(x * 0.0028, z * 0.0028, { octaves: 3 }), 0, 1);
    const moist = clamp(0.5 + 0.5 * this.climateMoistNoise.fbm(x * 0.0031, z * 0.0031, { octaves: 3 }), 0, 1);

    let islandFalloff = 0;
    if (this.islandMode) {
      const dist = Math.hypot(x, z) / this.islandRadius;
      islandFalloff = smoothstep(0.58, 1.08, dist) * 1.15;
    }

    const cont = cRaw + 0.18 - islandFalloff;
    const ridgeBase = 1 - Math.abs(this.ridgeNoise.fbm(x * this.mountainScale, z * this.mountainScale, { octaves: 4 }));
    const mountainFactor = smoothstep(0.18, 0.62, cont) * Math.pow(clamp(ridgeBase, 0, 1), 1.85);

    // Canyon terracing when hot & dry & elevated
    const dryHot = smoothstep(0.52, 0.78, temp) * (1 - smoothstep(0.22, 0.52, moist));
    const plateau = Math.floor((cont + 0.5) * 6) / 6 - 0.5;
    const canyonMask = dryHot * smoothstep(0.08, 0.42, cont) * this.canyonStrength;

    let elevation =
      cont * (this.maxElevation * 0.45) +
      mountainFactor * (this.maxElevation * 0.85) +
      detail * 3.4;
    if (canyonMask > 0.05) {
      const terraced = plateau * (this.maxElevation * 0.48) + detail * 1.2;
      elevation = lerp(elevation, terraced, clamp(canyonMask, 0, 0.85));
    }

    // River meander channel carving
    const riverWave = Math.abs(
      this.riverNoise.fbm(x * 0.0055, z * 0.0055, { octaves: 3, lacunarity: 2.0 }),
    );
    const riverWidth = 0.045;
    const riverFactor =
      cont > -0.05 && cont < 0.46
        ? (1 - smoothstep(0, riverWidth, riverWave)) * clamp(this.riverStrength, 0, 1)
        : 0;
    if (riverFactor > 0.01) {
      const bedDepth = 4.2 + smoothstep(0.15, 0.45, cont) * 3.5;
      elevation -= riverFactor * bedDepth;
    }

    // Apply artist overrides smoothly
    let pinnedBiome: BiomeId | null = null;
    let foliageAllowed = true;
    for (const ov of this.overrides) {
      const dist = Math.hypot(x - ov.centerX, z - ov.centerZ);
      if (dist > ov.radius) continue;
      const falloff = Math.max(0.05, ov.falloff ?? ov.radius * 0.35);
      const innerR = Math.max(0, ov.radius - falloff);
      const w = 1 - smoothstep(innerR, ov.radius, dist);
      if (ov.kind === 'flatten' && ov.targetHeight !== undefined) {
        elevation = lerp(elevation, ov.targetHeight, w);
      } else if (ov.kind === 'height_delta' && ov.heightDelta !== undefined) {
        elevation += ov.heightDelta * w;
      } else if (ov.kind === 'biome_pin' && ov.biome !== undefined && w > 0.45) {
        pinnedBiome = ov.biome;
      } else if (ov.kind === 'clear_foliage' && w > 0.25) {
        foliageAllowed = false;
      }
    }

    const slopeEstimate = clamp(Math.abs(mountainFactor) * 0.85 + Math.abs(detail) * 0.12, 0, 1);
    const weights = this.computeBiomeWeights(elevation, temp, moist, riverFactor, canyonMask, pinnedBiome);

    let dominantBiome: BiomeId = 'plains';
    let bestWeight = -1;
    let r = 0;
    let g = 0;
    let b = 0;
    for (const key of Object.keys(weights) as BiomeId[]) {
      const w = weights[key];
      if (w > bestWeight) {
        bestWeight = w;
        dominantBiome = key;
      }
      const c = BIOME_COLORS[key];
      r += c[0] * w;
      g += c[1] * w;
      b += c[2] * w;
    }

    const isUnderwater = elevation < this.seaLevel || (riverFactor > 0.55 && elevation < this.seaLevel + 0.5);
    return {
      height: elevation,
      dominantBiome,
      biomeWeights: weights,
      temperature: temp,
      moisture: moist,
      slopeEstimate,
      riverFactor,
      isUnderwater,
      foliageAllowed: foliageAllowed && !isUnderwater && dominantBiome !== 'ocean',
      rgbTint: [r, g, b],
    };
  }

  /**
   * 3D cave & underground cavern density field. Values > caveThreshold represent carved hollow space.
   */
  sampleCaveDensity(x: number, y: number, z: number): number {
    if (y > 18 || y < -36) return 0;
    const n1 = Math.abs(this.caveNoiseA.fbm(x * 0.045 + y * 0.015, z * 0.045 - y * 0.015, { octaves: 3 }));
    const n2 = Math.abs(this.caveNoiseB.fbm(x * 0.06 - z * 0.02, z * 0.06 + y * 0.03, { octaves: 2 }));
    const cheese = 1 - Math.sqrt(n1 * n1 + n2 * n2);
    const depthFade = smoothstep(-36, -12, y) * (1 - smoothstep(4, 18, y));
    return clamp(cheese * depthFade * 1.35, 0, 1);
  }

  /**
   * Extracts lightweight cave/tunnel wall shell geometry for an underground chamber bounds.
   */
  generateCaveTunnelMesh(
    originX: number,
    originZ: number,
    radius = 28,
    segments = 24,
  ): BufferGeometry {
    const cols = Math.max(8, segments);
    const rings = Math.max(6, Math.floor(segments * 0.6));
    const positions = new Float32Array((cols + 1) * (rings + 1) * 3);
    const uvs = new Float32Array((cols + 1) * (rings + 1) * 2);
    const indices: number[] = [];

    for (let r = 0; r <= rings; r++) {
      const v = r / rings;
      const theta = (v - 0.5) * Math.PI * 0.85;
      for (let c = 0; c <= cols; c++) {
        const u = c / cols;
        const phi = u * Math.PI * 2;
        const baseX = originX + Math.cos(phi) * Math.cos(theta) * radius;
        const baseY = -8 + Math.sin(theta) * (radius * 0.35);
        const baseZ = originZ + Math.sin(phi) * Math.cos(theta) * radius;
        const bump = (this.sampleCaveDensity(baseX, baseY, baseZ) - 0.35) * 4.5;
        const rx = originX + Math.cos(phi) * Math.cos(theta) * (radius * 0.45 + bump);
        const rz = originZ + Math.sin(phi) * Math.cos(theta) * (radius * 0.45 + bump);
        const idx = r * (cols + 1) + c;
        positions[idx * 3] = rx;
        positions[idx * 3 + 1] = baseY;
        positions[idx * 3 + 2] = rz;
        uvs[idx * 2] = u * 4;
        uvs[idx * 2 + 1] = v * 2;
      }
    }

    for (let r = 0; r < rings; r++) {
      for (let c = 0; c < cols; c++) {
        const a = r * (cols + 1) + c;
        const b = a + 1;
        const d = a + (cols + 1);
        const e = d + 1;
        // Inward-facing ceiling & cavern walls
        indices.push(a, b, d, b, e, d);
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('uv', new BufferAttribute(uvs, 2));
    geo.setIndex(new Uint16Array(indices));
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }

  generateWorldRegion(
    regionX: number,
    regionZ: number,
    regionSize = 64,
    resolution = 32,
    options: { generateCaves?: boolean; scatterDensity?: number } = {},
  ): GeneratedWorldRegion {
    const cols = Math.max(8, Math.floor(resolution) + 1);
    const rows = cols;
    const heights = new Float32Array(cols * rows);
    const samples: WorldSample[] = new Array(cols * rows);
    const scatter: WorldScatterInstance[] = [];
    const pois: WorldPoiSite[] = [];
    const worldCenterX = regionX * regionSize;
    const worldCenterZ = regionZ * regionSize;
    let waterCells = 0;

    for (let rz = 0; rz < rows; rz++) {
      const vz = rz / (rows - 1) - 0.5;
      const wz = worldCenterZ + vz * regionSize;
      for (let rx = 0; rx < cols; rx++) {
        const ux = rx / (cols - 1) - 0.5;
        const wx = worldCenterX + ux * regionSize;
        const sample = this.sampleAt(wx, wz);
        const idx = rz * cols + rx;
        heights[idx] = sample.height;
        samples[idx] = sample;
        if (sample.isUnderwater) waterCells++;
      }
    }

    const heightmap = new Heightmap(cols, rows, heights);
    const material = new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.04,
    });
    const terrain = new TerrainChunk(heightmap, {
      width: regionSize,
      depth: regionSize,
      segmentsX: cols - 1,
      segmentsZ: rows - 1,
      material,
    });
    terrain.position.set(worldCenterX, 0, worldCenterZ);

    // Attach biome vertex colors cleanly onto terrain geometry
    const colorAttr = new Float32Array(cols * rows * 3);
    for (let i = 0; i < samples.length; i++) {
      const c = samples[i]!.rgbTint;
      colorAttr[i * 3] = c[0];
      colorAttr[i * 3 + 1] = c[1];
      colorAttr[i * 3 + 2] = c[2];
    }
    terrain.geometry.setAttribute('color', new BufferAttribute(colorAttr, 3));

    // Deterministic scatter & environmental storytelling POIs
    const scatterCount = Math.floor(clamp(options.scatterDensity ?? 1.0, 0.1, 3.0) * 42);
    for (let i = 0; i < scatterCount; i++) {
      const hx = deterministicHash2(regionX * 97 + i, regionZ * 131 + 11, this.seed);
      const hz = deterministicHash2(regionX * 97 + i, regionZ * 131 + 29, this.seed);
      const wx = worldCenterX + (hx - 0.5) * regionSize * 0.92;
      const wz = worldCenterZ + (hz - 0.5) * regionSize * 0.92;
      const s = this.sampleAt(wx, wz);
      if (!s.foliageAllowed || s.slopeEstimate > 0.72) continue;

      const yaw = deterministicHash2(wx, wz, this.seed + 9) * Math.PI * 2;
      const scale = 0.75 + deterministicHash2(wx, wz, this.seed + 17) * 0.65;
      let kind: WorldScatterInstance['kind'] = 'rock';
      if (s.dominantBiome === 'forest' || s.dominantBiome === 'plains') {
        kind = s.dominantBiome === 'forest' ? 'tree' : i % 3 === 0 ? 'tree' : 'rock';
      } else if (s.dominantBiome === 'alpine_snow' || s.dominantBiome === 'mountain') {
        kind = s.height < 22 ? 'pine' : 'rock';
      } else if (s.dominantBiome === 'desert') {
        kind = i % 2 === 0 ? 'cactus' : 'rock';
      } else if (s.dominantBiome === 'urban') {
        kind = 'building_lot';
      } else if (s.dominantBiome === 'canyon') {
        kind = i % 5 === 0 ? 'ruin_pillar' : 'rock';
      }
      scatter.push({ kind, x: wx, y: s.height, z: wz, scale, yaw, biome: s.dominantBiome });
    }

    // Deterministic region POI anchor if elevated above water
    const poiHash = deterministicHash2(regionX, regionZ, this.seed + 999);
    const centerSample = samples[Math.floor(samples.length / 2)]!;
    if (!centerSample.isUnderwater && poiHash > 0.42) {
      const kind: WorldPoiSite['kind'] =
        centerSample.dominantBiome === 'coast'
          ? 'harbor'
          : centerSample.dominantBiome === 'mountain'
            ? 'watchtower'
            : centerSample.dominantBiome === 'canyon' || centerSample.dominantBiome === 'desert'
              ? 'ancient_ruin'
              : poiHash > 0.76
                ? 'settlement'
                : 'cave_mouth';
      pois.push({
        id: `poi_${regionX}_${regionZ}`,
        kind,
        x: worldCenterX,
        y: centerSample.height,
        z: worldCenterZ,
        radius: 10,
        biome: centerSample.dominantBiome,
      });
    }

    const caveMesh = options.generateCaves ? this.generateCaveTunnelMesh(worldCenterX, worldCenterZ, regionSize * 0.4) : null;

    return {
      regionX,
      regionZ,
      regionSize,
      resolution: cols - 1,
      heightmap,
      terrain,
      samples,
      scatter,
      pois,
      waterAreaFraction: waterCells / Math.max(1, samples.length),
      caveMesh,
      dispose() {
        terrain.dispose();
        caveMesh?.dispose();
      },
    };
  }

  /**
   * Builds terrain-conforming smooth spline roads linking nearby POI hubs.
   */
  generateRoadNetwork(pois: readonly WorldPoiSite[], maxLinkDistance = 180, samplesPerRoad = 16): RoadSegment[] {
    const segments: RoadSegment[] = [];
    const connected = new Set<string>();
    for (let i = 0; i < pois.length; i++) {
      const a = pois[i]!;
      let bestIdx = -1;
      let bestDist = Infinity;
      for (let j = 0; j < pois.length; j++) {
        if (i === j) continue;
        const b = pois[j]!;
        const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        if (connected.has(key)) continue;
        const dist = Math.hypot(b.x - a.x, b.z - a.z);
        if (dist <= maxLinkDistance && dist < bestDist) {
          bestDist = dist;
          bestIdx = j;
        }
      }
      if (bestIdx !== -1) {
        const b = pois[bestIdx]!;
        const key = a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`;
        connected.add(key);
        const points: Vector3[] = [];
        let length = 0;
        const stepCount = Math.max(4, samplesPerRoad);
        for (let s = 0; s <= stepCount; s++) {
          const t = s / stepCount;
          const meander = Math.sin(t * Math.PI) * 8 * (deterministicHash2(a.x, b.z, this.seed) - 0.5);
          const dx = b.z - a.z;
          const dz = -(b.x - a.x);
          const dLen = Math.max(1e-4, Math.hypot(dx, dz));
          const px = lerp(a.x, b.x, t) + (dx / dLen) * meander;
          const pz = lerp(a.z, b.z, t) + (dz / dLen) * meander;
          const py = this.sampleAt(px, pz).height + 0.08;
          const pt = new Vector3(px, py, pz);
          if (points.length > 0) {
            length += pt.distanceTo(points[points.length - 1]!);
          }
          points.push(pt);
        }
        segments.push({ fromPoiId: a.id, toPoiId: b.id, points, width: 4.5, length });
      }
    }
    return segments;
  }

  private computeBiomeWeights(
    elevation: number,
    temp: number,
    moist: number,
    riverFactor: number,
    canyonMask: number,
    pinnedBiome: BiomeId | null,
  ): Record<BiomeId, number> {
    const w = zeroWeights();
    if (pinnedBiome) {
      w[pinnedBiome] = 1;
      return w;
    }

    const oceanW = 1 - smoothstep(this.seaLevel - 2.0, this.seaLevel + 0.4, elevation);
    const coastW = smoothstep(this.seaLevel - 0.6, this.seaLevel + 0.5, elevation) *
      (1 - smoothstep(this.seaLevel + 1.8, this.seaLevel + 4.2, elevation));
    const snowW = smoothstep(20, 31, elevation) + smoothstep(0.26, 0.1, temp) * smoothstep(6, 16, elevation);
    const mountainW = smoothstep(12, 22, elevation) * (1 - clamp(snowW, 0, 1));
    const landW = clamp(1 - oceanW - coastW - mountainW - snowW, 0, 1);

    const desertW = landW * smoothstep(0.55, 0.78, temp) * (1 - smoothstep(0.28, 0.52, moist)) * (1 - clamp(canyonMask, 0, 1));
    const canyonW = landW * clamp(canyonMask, 0, 1);
    const forestW = landW * smoothstep(0.45, 0.72, moist) * (1 - clamp(riverFactor, 0, 0.5));
    const plainsW = Math.max(0, landW - desertW - canyonW - forestW);

    w.ocean = oceanW;
    w.coast = coastW;
    w.alpine_snow = clamp(snowW, 0, 1);
    w.mountain = mountainW;
    w.desert = desertW;
    w.canyon = canyonW;
    w.forest = forestW;
    w.plains = plainsW;

    let sum = 0;
    for (const k of Object.keys(w) as BiomeId[]) sum += w[k];
    if (sum > 0) {
      for (const k of Object.keys(w) as BiomeId[]) w[k] /= sum;
    } else {
      w.plains = 1;
    }
    return w;
  }
}
