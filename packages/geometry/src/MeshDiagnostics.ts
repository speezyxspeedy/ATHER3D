import { Vector3 } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';

export interface MeshValidationReport {
  valid: boolean;
  vertexCount: number;
  triangleCount: number;
  hasNormals: boolean;
  hasUVs: boolean;
  nonFiniteVertices: number;
  outOfRangeIndices: number;
  degenerateTriangles: number;
  issues: string[];
}

export function validateMeshGeometry(geometry: BufferGeometry): MeshValidationReport {
  const issues: string[] = [];
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) {
    return {
      valid: false,
      vertexCount: 0,
      triangleCount: 0,
      hasNormals: false,
      hasUVs: false,
      nonFiniteVertices: 0,
      outOfRangeIndices: 0,
      degenerateTriangles: 0,
      issues: ['Missing position attribute with itemSize >= 3.'],
    };
  }

  const vertexCount = pos.count;
  const data = pos.array;
  let nonFiniteVertices = 0;
  for (let i = 0; i < vertexCount; i++) {
    const x = data[i * pos.itemSize] ?? 0;
    const y = data[i * pos.itemSize + 1] ?? 0;
    const z = data[i * pos.itemSize + 2] ?? 0;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      nonFiniteVertices++;
    }
  }
  if (nonFiniteVertices > 0) issues.push(`${nonFiniteVertices} non-finite vertex positions.`);

  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(vertexCount / 3);
  let outOfRangeIndices = 0;
  let degenerateTriangles = 0;

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const cross = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? (index[t * 3] ?? 0) : t * 3;
    const i1 = index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1;
    const i2 = index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2;

    if (i0 < 0 || i0 >= vertexCount || i1 < 0 || i1 >= vertexCount || i2 < 0 || i2 >= vertexCount) {
      outOfRangeIndices++;
      continue;
    }

    a.set(data[i0 * pos.itemSize]!, data[i0 * pos.itemSize + 1]!, data[i0 * pos.itemSize + 2]!);
    b.set(data[i1 * pos.itemSize]!, data[i1 * pos.itemSize + 1]!, data[i1 * pos.itemSize + 2]!);
    c.set(data[i2 * pos.itemSize]!, data[i2 * pos.itemSize + 1]!, data[i2 * pos.itemSize + 2]!);
    ab.copy(b).sub(a);
    ac.copy(c).sub(a);
    cross.crossVectors(ab, ac);
    if (cross.length() < 1e-6) {
      degenerateTriangles++;
    }
  }

  if (outOfRangeIndices > 0) issues.push(`${outOfRangeIndices} out-of-range triangle indices.`);
  if (degenerateTriangles > 0) issues.push(`${degenerateTriangles} degenerate zero-area triangles.`);

  const hasNormals = Boolean(geometry.getAttribute('normal'));
  const hasUVs = Boolean(geometry.getAttribute('uv'));
  if (!hasNormals) issues.push('Missing vertex normal attribute.');
  if (!hasUVs) issues.push('Missing UV attribute.');

  return {
    valid: nonFiniteVertices === 0 && outOfRangeIndices === 0 && degenerateTriangles === 0 && hasNormals,
    vertexCount,
    triangleCount: triCount,
    hasNormals,
    hasUVs,
    nonFiniteVertices,
    outOfRangeIndices,
    degenerateTriangles,
    issues,
  };
}

/**
 * Strips degenerate triangles, generates planar UVs if absent, recomputes vertex normals,
 * and updates bounding volumes.
 */
export function repairMeshGeometry(geometry: BufferGeometry): BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) return geometry;

  const data = pos.array;
  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
  const keptIndices: number[] = [];

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const cross = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? (index[t * 3] ?? 0) : t * 3;
    const i1 = index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1;
    const i2 = index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2;
    if (i0 >= pos.count || i1 >= pos.count || i2 >= pos.count) continue;

    a.set(data[i0 * pos.itemSize]!, data[i0 * pos.itemSize + 1]!, data[i0 * pos.itemSize + 2]!);
    b.set(data[i1 * pos.itemSize]!, data[i1 * pos.itemSize + 1]!, data[i1 * pos.itemSize + 2]!);
    c.set(data[i2 * pos.itemSize]!, data[i2 * pos.itemSize + 1]!, data[i2 * pos.itemSize + 2]!);
    ab.copy(b).sub(a);
    ac.copy(c).sub(a);
    cross.crossVectors(ab, ac);
    if (cross.length() >= 1e-6) {
      keptIndices.push(i0, i1, i2);
    }
  }

  geometry.setIndex(keptIndices);

  if (!geometry.getAttribute('uv')) {
    geometry.computeBoundingBox();
    const min = geometry.boundingBox.min;
    const max = geometry.boundingBox.max;
    const spanX = Math.max(1e-4, max.x - min.x);
    const spanZ = Math.max(1e-4, max.z - min.z);
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = ((data[i * pos.itemSize] ?? 0) - min.x) / spanX;
      uvs[i * 2 + 1] = ((data[i * pos.itemSize + 2] ?? 0) - min.z) / spanZ;
    }
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  }

  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Spatial vertex-clustering LOD decimation returning a reduced BufferGeometry.
 */
export function decimateMeshLOD(
  geometry: BufferGeometry,
  targetRatio = 0.5,
): BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) return geometry.clone();

  geometry.computeBoundingBox();
  const min = geometry.boundingBox.min;
  const max = geometry.boundingBox.max;
  const diag = Math.max(1e-4, max.distanceTo(min));
  const ratio = Math.max(0.08, Math.min(0.95, targetRatio));
  const cellSize = diag * (1 - ratio) * 0.14;

  const data = pos.array;
  const uvAttr = geometry.getAttribute('uv');
  const cellMap = new Map<string, number>();
  const vertexRemap = new Int32Array(pos.count);
  const newPositions: number[] = [];
  const newUvs: number[] = [];

  for (let i = 0; i < pos.count; i++) {
    const x = data[i * pos.itemSize] ?? 0;
    const y = data[i * pos.itemSize + 1] ?? 0;
    const z = data[i * pos.itemSize + 2] ?? 0;
    const gx = Math.floor((x - min.x) / cellSize);
    const gy = Math.floor((y - min.y) / cellSize);
    const gz = Math.floor((z - min.z) / cellSize);
    const key = `${gx},${gy},${gz}`;
    let mapped = cellMap.get(key);
    if (mapped === undefined) {
      mapped = newPositions.length / 3;
      cellMap.set(key, mapped);
      newPositions.push(x, y, z);
      if (uvAttr) {
        newUvs.push(uvAttr.array[i * uvAttr.itemSize] ?? 0, uvAttr.array[i * uvAttr.itemSize + 1] ?? 0);
      }
    }
    vertexRemap[i] = mapped;
  }

  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
  const newIndices: number[] = [];
  for (let t = 0; t < triCount; t++) {
    const i0 = vertexRemap[index ? (index[t * 3] ?? 0) : t * 3]!;
    const i1 = vertexRemap[index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1]!;
    const i2 = vertexRemap[index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2]!;
    if (i0 !== i1 && i1 !== i2 && i0 !== i2) {
      newIndices.push(i0, i1, i2);
    }
  }

  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(new Float32Array(newPositions), 3));
  if (uvAttr && newUvs.length > 0) {
    out.setAttribute('uv', new BufferAttribute(new Float32Array(newUvs), 2));
  }
  out.setIndex(newIndices);
  return repairMeshGeometry(out);
}

export interface GeometryQualityReport extends MeshValidationReport {
  hasTangents: boolean;
  nonManifoldEdgeCount: number;
  boundaryEdgeCount: number;
  windingConsistent: boolean;
  manifold: boolean;
  surfaceArea: number;
  triangleDensityPerArea: number;
  boundingExtent: readonly [number, number, number];
  recommendations: string[];
}

/**
 * Performs deep mesh quality & topology auditing across attributes, winding consistency,
 * manifold edge sharing, physical extent, and triangle density.
 */
export function analyzeGeometryQuality(geometry: BufferGeometry): GeometryQualityReport {
  const base = validateMeshGeometry(geometry);
  const recommendations: string[] = [];
  const hasTangents = Boolean(geometry.getAttribute('tangent'));
  if (!hasTangents) {
    recommendations.push('Run geometry.computeTangents() before assigning normal maps.');
  }

  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count === 0) {
    return {
      ...base,
      hasTangents,
      nonManifoldEdgeCount: 0,
      boundaryEdgeCount: 0,
      windingConsistent: false,
      manifold: false,
      surfaceArea: 0,
      triangleDensityPerArea: 0,
      boundingExtent: [0, 0, 0],
      recommendations: ['Attach valid xyz position attribute before geometry export.'],
    };
  }

  geometry.computeBoundingBox();
  const min = geometry.boundingBox.min;
  const max = geometry.boundingBox.max;
  const extent: readonly [number, number, number] = [
    Number((max.x - min.x).toFixed(4)),
    Number((max.y - min.y).toFixed(4)),
    Number((max.z - min.z).toFixed(4)),
  ];

  // Weld coincident spatial vertices to detect manifold connectivity even on flat-shaded triangle soups
  const inv = 1e4;
  const data = pos.array;
  const spatialLookup = new Map<string, number>();
  const spatialRemap = new Int32Array(pos.count);
  let uniqueVerts = 0;
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round((data[i * pos.itemSize] ?? 0) * inv)},${Math.round((data[i * pos.itemSize + 1] ?? 0) * inv)},${Math.round((data[i * pos.itemSize + 2] ?? 0) * inv)}`;
    let mapped = spatialLookup.get(key);
    if (mapped === undefined) {
      mapped = uniqueVerts++;
      spatialLookup.set(key, mapped);
    }
    spatialRemap[i] = mapped;
  }

  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
  const undirectedCounts = new Map<string, number>();
  const directedSet = new Set<string>();
  let duplicateDirected = 0;
  let surfaceArea = 0;

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? (index[t * 3] ?? 0) : t * 3;
    const i1 = index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1;
    const i2 = index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2;
    if (i0 >= pos.count || i1 >= pos.count || i2 >= pos.count) continue;

    a.set(data[i0 * pos.itemSize]!, data[i0 * pos.itemSize + 1]!, data[i0 * pos.itemSize + 2]!);
    b.set(data[i1 * pos.itemSize]!, data[i1 * pos.itemSize + 1]!, data[i1 * pos.itemSize + 2]!);
    c.set(data[i2 * pos.itemSize]!, data[i2 * pos.itemSize + 1]!, data[i2 * pos.itemSize + 2]!);
    surfaceArea += 0.5 * b.clone().sub(a).cross(c.clone().sub(a)).length();

    const s0 = spatialRemap[i0]!;
    const s1 = spatialRemap[i1]!;
    const s2 = spatialRemap[i2]!;
    for (const [u, v] of [
      [s0, s1],
      [s1, s2],
      [s2, s0],
    ] as const) {
      if (u === v) continue;
      const uKey = u < v ? `${u}:${v}` : `${v}:${u}`;
      undirectedCounts.set(uKey, (undirectedCounts.get(uKey) ?? 0) + 1);
      const dKey = `${u}->${v}`;
      if (directedSet.has(dKey)) duplicateDirected++;
      directedSet.add(dKey);
    }
  }

  let boundaryEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const cnt of undirectedCounts.values()) {
    if (cnt === 1) boundaryEdgeCount++;
    else if (cnt > 2) nonManifoldEdgeCount++;
  }

  const manifold = base.valid && nonManifoldEdgeCount === 0;
  const windingConsistent = duplicateDirected === 0;
  if (nonManifoldEdgeCount > 0) {
    recommendations.push(`Resolve ${nonManifoldEdgeCount} non-manifold edges via EditableMesh / weldVertices.`);
  }
  if (!windingConsistent) {
    recommendations.push('Flip inconsistent half-edge face winding using HalfEdgeMesh.repairNormalsOutward().');
  }

  const triangleDensityPerArea = surfaceArea > 1e-6 ? Number((triCount / surfaceArea).toFixed(2)) : 0;

  return {
    ...base,
    hasTangents,
    nonManifoldEdgeCount,
    boundaryEdgeCount,
    windingConsistent,
    manifold,
    surfaceArea: Number(surfaceArea.toFixed(4)),
    triangleDensityPerArea,
    boundingExtent: extent,
    recommendations,
  };
}
