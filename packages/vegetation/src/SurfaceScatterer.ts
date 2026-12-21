import { BufferGeometry } from '@aether3d/geometry';
import { Matrix4, Vector3 } from '@aether3d/math';

/**
 * Deterministic seeded LCG random generator.
 * Adapted from cortiz2894/stylized-components `scatter.ts`
 * (MIT License, Copyright (c) 2026 Christian Ortiz).
 */
export function seededLcg(seed: number): () => number {
  let s = (Math.floor(seed) * 1664525 + 1013904223) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

export interface SurfaceTriangle {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  nx: number;
  ny: number;
  nz: number;
}

export interface SurfaceSampler {
  readonly triangles: readonly SurfaceTriangle[];
  readonly cumArea: readonly number[];
  readonly totalArea: number;
}

export interface ScatteredSample {
  position: Vector3;
  normal: Vector3;
  rotationY: number;
  scale: number;
}

/**
 * Build an area-weighted cumulative distribution table from a BufferGeometry.
 */
export function buildSurfaceSampler(
  geometry: BufferGeometry,
  worldMatrix?: Matrix4,
): SurfaceSampler {
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.itemSize < 3) {
    throw new Error('buildSurfaceSampler requires a position BufferAttribute with itemSize >= 3.');
  }

  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(posAttr.count / 3);
  const triangles: SurfaceTriangle[] = [];
  const cumArea: number[] = [];
  let totalArea = 0;

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const n = new Vector3();
  const data = posAttr.array;

  const readVertex = (vertexIndex: number, target: Vector3): void => {
    const base = vertexIndex * posAttr.itemSize;
    target.set(data[base] ?? 0, data[base + 1] ?? 0, data[base + 2] ?? 0);
    if (worldMatrix) {
      target.applyMatrix4(worldMatrix);
    }
  };

  for (let f = 0; f < triCount; f++) {
    const i0 = index ? (index[f * 3] ?? 0) : f * 3;
    const i1 = index ? (index[f * 3 + 1] ?? 0) : f * 3 + 1;
    const i2 = index ? (index[f * 3 + 2] ?? 0) : f * 3 + 2;
    readVertex(i0, a);
    readVertex(i1, b);
    readVertex(i2, c);

    ab.copy(b).sub(a);
    ac.copy(c).sub(a);
    n.crossVectors(ab, ac);
    const doubleArea = n.length();
    if (doubleArea < 1e-8) continue;

    n.multiplyScalar(1 / doubleArea);
    totalArea += doubleArea * 0.5;
    cumArea.push(totalArea);
    triangles.push({
      ax: a.x,
      ay: a.y,
      az: a.z,
      bx: b.x,
      by: b.y,
      bz: b.z,
      cx: c.x,
      cy: c.y,
      cz: c.z,
      nx: n.x,
      ny: n.y,
      nz: n.z,
    });
  }

  return { triangles, cumArea, totalArea };
}

/**
 * Sample a uniform area-weighted point on the surface using binary search.
 */
export function sampleSurfacePoint(
  sampler: SurfaceSampler,
  rng: () => number,
  outPosition = new Vector3(),
  outNormal?: Vector3,
): Vector3 {
  if (sampler.triangles.length === 0 || sampler.totalArea <= 0) {
    outPosition.set(0, 0, 0);
    if (outNormal) outNormal.set(0, 1, 0);
    return outPosition;
  }

  const target = rng() * sampler.totalArea;
  let lo = 0;
  let hi = sampler.cumArea.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((sampler.cumArea[mid] ?? 0) < target) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }

  const tri = sampler.triangles[lo]!;
  // Uniform barycentric sampling via square-root folding
  const r1 = Math.sqrt(rng());
  const r2 = rng();
  const w0 = 1 - r1;
  const w1 = r1 * (1 - r2);
  const w2 = r1 * r2;

  outPosition.set(
    tri.ax * w0 + tri.bx * w1 + tri.cx * w2,
    tri.ay * w0 + tri.by * w1 + tri.cy * w2,
    tri.az * w0 + tri.bz * w1 + tri.cz * w2,
  );
  if (outNormal) {
    outNormal.set(tri.nx, tri.ny, tri.nz);
  }
  return outPosition;
}

export interface ScatterOptions {
  density?: number;
  maxInstances?: number;
  seed?: number;
  minSlopeY?: number;
  minScale?: number;
  maxScale?: number;
}

/**
 * Scatter deterministic vegetation transforms across a geometry surface.
 */
export function scatterPointsOnGeometry(
  geometry: BufferGeometry,
  options: ScatterOptions = {},
  worldMatrix?: Matrix4,
): ScatteredSample[] {
  const sampler = buildSurfaceSampler(geometry, worldMatrix);
  if (sampler.totalArea <= 0) return [];

  const density = Math.max(0.1, options.density ?? 12);
  const maxInstances = Math.max(1, Math.floor(options.maxInstances ?? 16000));
  const targetCount = Math.min(maxInstances, Math.max(1, Math.round(sampler.totalArea * density)));
  const minSlopeY = options.minSlopeY ?? -1;
  const minScale = options.minScale ?? 0.72;
  const maxScale = options.maxScale ?? 1.32;
  const rng = seededLcg(options.seed ?? 1337);

  const samples: ScatteredSample[] = [];
  const maxAttempts = targetCount * 3;
  for (let attempt = 0; attempt < maxAttempts && samples.length < targetCount; attempt++) {
    const position = new Vector3();
    const normal = new Vector3();
    sampleSurfacePoint(sampler, rng, position, normal);
    if (normal.y < minSlopeY) continue;
    const rotationY = rng() * Math.PI * 2;
    const scale = minScale + rng() * (maxScale - minScale);
    samples.push({ position, normal, rotationY, scale });
  }
  return samples;
}
