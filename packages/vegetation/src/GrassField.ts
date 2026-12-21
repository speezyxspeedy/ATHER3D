import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshToonMaterial, type Material } from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { InstancedMesh } from '@aether3d/scene';
import { scatterPointsOnGeometry, type ScatterOptions } from './SurfaceScatterer.js';

/**
 * Grass blade geometry, instanced field builder, wind solver, and rock trampling.
 * Adapted from cortiz2894/stylized-components `grassField`
 * (MIT License, Copyright (c) 2026 Christian Ortiz).
 */

export const MAX_TRAMPLING_OBSTACLES = 24;

export interface GrassWindConfig {
  directionX: number;
  directionZ: number;
  strength: number;
  speed: number;
  frequency: number;
  turbulence: number;
  lean: number;
}

export interface TramplingObstacle {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface BiomeGrassPreset {
  name: string;
  baseColor: [number, number, number];
  tipColor: [number, number, number];
  dryPatchColor: [number, number, number];
  bladeWidth: number;
  bladeHeight: number;
  wind: GrassWindConfig;
}

export type BiomeGrassPresetName = 'meadow' | 'alpine' | 'autumn' | 'enchanted';

export const BIOME_GRASS_PRESETS: Record<BiomeGrassPresetName, BiomeGrassPreset> = {
  meadow: {
    name: 'Sunlit Meadow',
    baseColor: [0.14, 0.38, 0.14],
    tipColor: [0.46, 0.78, 0.24],
    dryPatchColor: [0.68, 0.62, 0.28],
    bladeWidth: 0.085,
    bladeHeight: 0.65,
    wind: {
      directionX: 0.85,
      directionZ: 0.52,
      strength: 0.28,
      speed: 2.2,
      frequency: 0.65,
      turbulence: 0.32,
      lean: 0.18,
    },
  },
  alpine: {
    name: 'Alpine Wind',
    baseColor: [0.12, 0.34, 0.22],
    tipColor: [0.36, 0.68, 0.44],
    dryPatchColor: [0.54, 0.58, 0.38],
    bladeWidth: 0.075,
    bladeHeight: 0.52,
    wind: {
      directionX: 1.0,
      directionZ: 0.2,
      strength: 0.42,
      speed: 3.1,
      frequency: 0.9,
      turbulence: 0.45,
      lean: 0.3,
    },
  },
  autumn: {
    name: 'Autumn Steppe',
    baseColor: [0.36, 0.24, 0.1],
    tipColor: [0.85, 0.54, 0.18],
    dryPatchColor: [0.76, 0.36, 0.14],
    bladeWidth: 0.09,
    bladeHeight: 0.7,
    wind: {
      directionX: 0.6,
      directionZ: -0.8,
      strength: 0.24,
      speed: 1.8,
      frequency: 0.55,
      turbulence: 0.25,
      lean: 0.15,
    },
  },
  enchanted: {
    name: 'Enchanted Glade',
    baseColor: [0.08, 0.32, 0.38],
    tipColor: [0.24, 0.86, 0.74],
    dryPatchColor: [0.44, 0.52, 0.92],
    bladeWidth: 0.08,
    bladeHeight: 0.74,
    wind: {
      directionX: 0.4,
      directionZ: 0.9,
      strength: 0.2,
      speed: 1.4,
      frequency: 0.5,
      turbulence: 0.28,
      lean: 0.1,
    },
  },
};

/**
 * Create a tapered 3-segment (7-vertex) stylized grass blade strip from y = 0 to y = height.
 */
export function createGrassBladeGeometry(
  segments = 3,
  width = 0.085,
  height = 0.65,
): BufferGeometry {
  const segs = Math.max(1, Math.floor(segments));
  const vertexCount = segs * 2 + 1;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let i = 0; i < segs; i++) {
    const t = i / segs;
    const halfW = width * 0.5 * (1 - t * 0.85);
    const y = t * height;
    const vIdx0 = i * 2;
    const vIdx1 = vIdx0 + 1;

    positions[vIdx0 * 3] = -halfW;
    positions[vIdx0 * 3 + 1] = y;
    positions[vIdx0 * 3 + 2] = 0;

    positions[vIdx1 * 3] = halfW;
    positions[vIdx1 * 3 + 1] = y;
    positions[vIdx1 * 3 + 2] = 0;

    normals[vIdx0 * 3 + 1] = 0.35;
    normals[vIdx0 * 3 + 2] = 0.936;
    normals[vIdx1 * 3 + 1] = 0.35;
    normals[vIdx1 * 3 + 2] = 0.936;

    uvs[vIdx0 * 2] = 0;
    uvs[vIdx0 * 2 + 1] = t;
    uvs[vIdx1 * 2] = 1;
    uvs[vIdx1 * 2 + 1] = t;
  }

  // Tip vertex
  const tipIdx = segs * 2;
  positions[tipIdx * 3] = 0;
  positions[tipIdx * 3 + 1] = height;
  positions[tipIdx * 3 + 2] = 0;
  normals[tipIdx * 3 + 1] = 0.35;
  normals[tipIdx * 3 + 2] = 0.936;
  uvs[tipIdx * 2] = 0.5;
  uvs[tipIdx * 2 + 1] = 1;

  for (let i = 0; i < segs - 1; i++) {
    const bl = i * 2;
    const br = bl + 1;
    const tl = bl + 2;
    const tr = bl + 3;
    indices.push(bl, br, tr, bl, tr, tl);
  }
  const lastBase = (segs - 1) * 2;
  indices.push(lastBase, lastBase + 1, tipIdx);

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function evaluateTramplingInfluence(
  worldX: number,
  worldZ: number,
  obstacles: readonly TramplingObstacle[],
  radiusMultiplier = 1.0,
  falloff = 0.35,
): { influence: number; pushX: number; pushZ: number } {
  let maxInfl = 0;
  let pushX = 1;
  let pushZ = 0;
  const count = Math.min(obstacles.length, MAX_TRAMPLING_OBSTACLES);
  const safeFalloff = Math.max(0.001, falloff);

  for (let i = 0; i < count; i++) {
    const obs = obstacles[i]!;
    const dx = worldX - obs.x;
    const dz = worldZ - obs.z;
    const dist = Math.hypot(dx, dz);
    const rad = obs.radius * radiusMultiplier;
    const t = Math.max(0, Math.min(1, (dist - rad) / safeFalloff));
    const smooth = t * t * (3 - 2 * t);
    const infl = 1 - smooth;
    if (infl > maxInfl) {
      maxInfl = infl;
      const len = Math.max(dist, 1e-4);
      pushX = dx / len;
      pushZ = dz / len;
    }
  }
  return { influence: maxInfl, pushX, pushZ };
}

export function evaluateGrassWindOffset(
  worldX: number,
  worldZ: number,
  height01: number,
  time: number,
  wind: GrassWindConfig,
): { dx: number; dz: number } {
  const dirLen = Math.max(Math.hypot(wind.directionX, wind.directionZ), 1e-4);
  const nx = wind.directionX / dirLen;
  const nz = wind.directionZ / dirLen;
  const h2 = height01 * height01;
  const phase = (worldX * nx + worldZ * nz) * wind.frequency - time * wind.speed;
  const gust = Math.sin(phase) + 0.35 * Math.sin(phase * 2.13 + worldX * 0.7);
  const turb = Math.sin(time * wind.speed * 1.7 + worldX * 3.1 + worldZ * 2.7) * wind.turbulence;
  const mag = (gust + turb + wind.lean) * wind.strength * h2;
  return { dx: nx * mag, dz: nz * mag };
}

export interface CreateGrassFieldOptions extends ScatterOptions {
  preset?: BiomeGrassPresetName;
  material?: Material;
  segments?: number;
  obstacles?: readonly TramplingObstacle[];
}

export interface GrassFieldInstanceData {
  mesh: InstancedMesh;
  preset: BiomeGrassPreset;
  instanceCount: number;
  basePositions: Float32Array;
  baseRotations: Float32Array;
  baseScales: Float32Array;
}

/**
 * Scatter and construct an InstancedMesh grass field on a target surface geometry.
 */
export function createGrassField(
  surfaceGeometry: BufferGeometry,
  options: CreateGrassFieldOptions = {},
  surfaceWorldMatrix?: Matrix4,
): GrassFieldInstanceData {
  const preset = BIOME_GRASS_PRESETS[options.preset ?? 'meadow'];
  const samples = scatterPointsOnGeometry(surfaceGeometry, options, surfaceWorldMatrix);
  const count = Math.max(1, samples.length);

  const bladeGeometry = createGrassBladeGeometry(
    options.segments ?? 3,
    preset.bladeWidth,
    preset.bladeHeight,
  );
  const material =
    options.material ??
    new MeshToonMaterial({
      color: new Color(preset.tipColor[0], preset.tipColor[1], preset.tipColor[2]),
      bands: 3,
      rimColor: new Color(0.95, 1.0, 0.75),
      rimPower: 2.4,
      rimStrength: 0.25,
    });

  const mesh = new InstancedMesh(bladeGeometry, material, count);
  mesh.name = `grass-field-${options.preset ?? 'meadow'}`;
  mesh.count = samples.length;

  const basePositions = new Float32Array(samples.length * 3);
  const baseRotations = new Float32Array(samples.length);
  const baseScales = new Float32Array(samples.length);

  const matrix = new Matrix4();
  const quat = new Quaternion();
  const scaleVec = new Vector3();
  const yAxis = new Vector3(0, 1, 0);
  const obstacles = options.obstacles ?? [];

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i]!;
    basePositions[i * 3] = sample.position.x;
    basePositions[i * 3 + 1] = sample.position.y;
    basePositions[i * 3 + 2] = sample.position.z;
    baseRotations[i] = sample.rotationY;
    baseScales[i] = sample.scale;

    const trample = evaluateTramplingInfluence(sample.position.x, sample.position.z, obstacles);
    const heightScale = sample.scale * (1 - trample.influence * 0.75);
    quat.setFromAxisAngle(yAxis, sample.rotationY);
    scaleVec.set(sample.scale, Math.max(0.12, heightScale), sample.scale);
    matrix.compose(sample.position, quat, scaleVec);
    mesh.setMatrixAt(i, matrix);

    const mixT = (i % 7) / 6;
    const r = preset.baseColor[0] + (preset.tipColor[0] - preset.baseColor[0]) * mixT;
    const g = preset.baseColor[1] + (preset.tipColor[1] - preset.baseColor[1]) * mixT;
    const b = preset.baseColor[2] + (preset.tipColor[2] - preset.baseColor[2]) * mixT;
    mesh.setColorAt(i, new Color(r, g, b));
  }

  return {
    mesh,
    preset,
    instanceCount: samples.length,
    basePositions,
    baseRotations,
    baseScales,
  };
}

/**
 * Animate an existing GrassFieldInstanceData with wind lean & rock trampling.
 */
export function updateGrassFieldWind(
  field: GrassFieldInstanceData,
  time: number,
  wind: GrassWindConfig = field.preset.wind,
  obstacles: readonly TramplingObstacle[] = [],
): void {
  const matrix = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const yQuat = new Quaternion();
  const leanQuat = new Quaternion();
  const scaleVec = new Vector3();
  const yAxis = new Vector3(0, 1, 0);
  const xAxis = new Vector3(1, 0, 0);

  for (let i = 0; i < field.instanceCount; i++) {
    const px = field.basePositions[i * 3] ?? 0;
    const py = field.basePositions[i * 3 + 1] ?? 0;
    const pz = field.basePositions[i * 3 + 2] ?? 0;
    const rotY = field.baseRotations[i] ?? 0;
    const scale = field.baseScales[i] ?? 1;

    const w = evaluateGrassWindOffset(px, pz, 1.0, time, wind);
    const trample = evaluateTramplingInfluence(px, pz, obstacles);
    const leanAngle = Math.max(-0.9, Math.min(0.9, (w.dx + w.dz) * 0.85 + trample.influence * 0.75));

    yQuat.setFromAxisAngle(yAxis, rotY);
    leanQuat.setFromAxisAngle(xAxis, leanAngle);
    quat.copy(yQuat).multiply(leanQuat);

    pos.set(px, py, pz);
    scaleVec.set(scale, Math.max(0.15, scale * (1 - trample.influence * 0.7)), scale);
    matrix.compose(pos, quat, scaleVec);
    field.mesh.setMatrixAt(i, matrix);
  }
}
