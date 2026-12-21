export interface UvAttributeLike {
  readonly array: ArrayLike<number> & { [index: number]: number };
  readonly itemSize: number;
  readonly count: number;
}

export interface UvGeometryLike {
  getAttribute(name: string): UvAttributeLike | undefined;
  readonly index: ArrayLike<number> | null;
}

export interface UvAnalysisReport {
  hasUVs: boolean;
  triangleCount: number;
  islandCount: number;
  coverageAreaRatio: number;
  overlapRatio: number;
  averageTexelDensity: number;
  stretchRatioMean: number;
  stretchRatioMax: number;
  outOfBoundsUvCount: number;
  valid: boolean;
  issues: string[];
}

/**
 * Generates clean box-projected UVs (`[u, v]` per vertex).
 * When `packAtlas` is true, each dominant normal orientation maps to a disjoint 3x2 atlas tile
 * inside `[0, 1]^2` for overlap-free texture baking and lightmapping.
 */
export function generateBoxProjectionUvs(
  geometry: UvGeometryLike,
  options: { scale?: number; packAtlas?: boolean } = {},
): Float32Array {
  const pos = geometry.getAttribute('position');
  const norm = geometry.getAttribute('normal');
  if (!pos || pos.itemSize < 3) {
    throw new Error('generateBoxProjectionUvs requires a position attribute.');
  }

  const scale = options.scale ?? 1.0;
  const packAtlas = options.packAtlas ?? false;
  const uvs = new Float32Array(pos.count * 2);

  // Determine normalized extent when packing into [0..1] atlas sub-cells
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.array[i * pos.itemSize] ?? 0;
    const y = pos.array[i * pos.itemSize + 1] ?? 0;
    const z = pos.array[i * pos.itemSize + 2] ?? 0;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const spanZ = Math.max(1e-4, maxZ - minZ);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.array[i * pos.itemSize] ?? 0;
    const y = pos.array[i * pos.itemSize + 1] ?? 0;
    const z = pos.array[i * pos.itemSize + 2] ?? 0;
    const nx = norm ? (norm.array[i * norm.itemSize] ?? 0) : 0;
    const ny = norm ? (norm.array[i * norm.itemSize + 1] ?? 1) : 1;
    const nz = norm ? (norm.array[i * norm.itemSize + 2] ?? 0) : 0;

    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);

    let lu = 0;
    let lv = 0;
    let tile = 0;

    if (ay >= ax && ay >= az) {
      lu = packAtlas ? (x - minX) / spanX : x * scale + 0.5;
      lv = packAtlas ? (z - minZ) / spanZ : z * scale + 0.5;
      tile = ny >= 0 ? 0 : 1;
    } else if (ax >= ay && ax >= az) {
      lu = packAtlas ? (z - minZ) / spanZ : z * scale + 0.5;
      lv = packAtlas ? (y - minY) / spanY : y * scale + 0.5;
      tile = nx >= 0 ? 2 : 3;
    } else {
      lu = packAtlas ? (x - minX) / spanX : x * scale + 0.5;
      lv = packAtlas ? (y - minY) / spanY : y * scale + 0.5;
      tile = nz >= 0 ? 4 : 5;
    }

    if (packAtlas) {
      const col = tile % 3;
      const row = Math.floor(tile / 3);
      const pad = 0.04;
      uvs[i * 2] = (col + pad + Math.max(0, Math.min(1, lu)) * (1 - 2 * pad)) / 3;
      uvs[i * 2 + 1] = (row + pad + Math.max(0, Math.min(1, lv)) * (1 - 2 * pad)) / 2;
    } else {
      uvs[i * 2] = lu;
      uvs[i * 2 + 1] = lv;
    }
  }

  return uvs;
}

/**
 * Analyzes UV islands, texel density, coverage area, overlap ratio, bounds violations,
 * and triangle stretch distortion on indexed or non-indexed meshes.
 */
export function computeUvMetrics(geometry: UvGeometryLike, textureSize = 512): UvAnalysisReport {
  const issues: string[] = [];
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  if (!pos || pos.itemSize < 3 || !uv || uv.itemSize < 2 || uv.count < 3) {
    return {
      hasUVs: false,
      triangleCount: 0,
      islandCount: 0,
      coverageAreaRatio: 0,
      overlapRatio: 0,
      averageTexelDensity: 0,
      stretchRatioMean: 0,
      stretchRatioMax: 0,
      outOfBoundsUvCount: 0,
      valid: false,
      issues: ['Mesh is missing valid position or 2D UV attributes.'],
    };
  }

  let outOfBoundsUvCount = 0;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.array[i * uv.itemSize] ?? 0;
    const v = uv.array[i * uv.itemSize + 1] ?? 0;
    if (!Number.isFinite(u) || !Number.isFinite(v)) {
      issues.push('Non-finite UV coordinates detected.');
      outOfBoundsUvCount++;
    } else if (u < -0.001 || u > 1.001 || v < -0.001 || v > 1.001) {
      outOfBoundsUvCount++;
    }
  }

  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);

  const uvVertexClusterMap = new Map<string, number>();
  const vertToCluster = new Int32Array(uv.count);
  let clusterCount = 0;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.array[i * uv.itemSize] ?? 0;
    const v = uv.array[i * uv.itemSize + 1] ?? 0;
    const key = `${Math.round(u * 2048)},${Math.round(v * 2048)}`;
    let cid = uvVertexClusterMap.get(key);
    if (cid === undefined) {
      cid = clusterCount++;
      uvVertexClusterMap.set(key, cid);
    }
    vertToCluster[i] = cid;
  }

  // Union-Find for UV island connected components
  const parent = new Int32Array(clusterCount);
  for (let i = 0; i < clusterCount; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };
  const unite = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  // Raster grid 64x64 for coverage & overlap estimation inside [0, 1]^2
  const rasterDim = 64;
  const cellHits = new Uint16Array(rasterDim * rasterDim);

  let totalUvArea = 0;
  let total3dArea = 0;
  const densities: number[] = [];

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? (index[t * 3] ?? 0) : t * 3;
    const i1 = index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1;
    const i2 = index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2;

    unite(vertToCluster[i0]!, vertToCluster[i1]!);
    unite(vertToCluster[i1]!, vertToCluster[i2]!);

    const ax = pos.array[i0 * pos.itemSize] ?? 0;
    const ay = pos.array[i0 * pos.itemSize + 1] ?? 0;
    const az = pos.array[i0 * pos.itemSize + 2] ?? 0;
    const bx = pos.array[i1 * pos.itemSize] ?? 0;
    const by = pos.array[i1 * pos.itemSize + 1] ?? 0;
    const bz = pos.array[i1 * pos.itemSize + 2] ?? 0;
    const cx = pos.array[i2 * pos.itemSize] ?? 0;
    const cy = pos.array[i2 * pos.itemSize + 1] ?? 0;
    const cz = pos.array[i2 * pos.itemSize + 2] ?? 0;

    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const crx = aby * acz - abz * acy;
    const cry = abz * acx - abx * acz;
    const crz = abx * acy - aby * acx;
    const area3d = 0.5 * Math.hypot(crx, cry, crz);

    const u0 = uv.array[i0 * uv.itemSize] ?? 0;
    const v0 = uv.array[i0 * uv.itemSize + 1] ?? 0;
    const u1 = uv.array[i1 * uv.itemSize] ?? 0;
    const v1 = uv.array[i1 * uv.itemSize + 1] ?? 0;
    const u2 = uv.array[i2 * uv.itemSize] ?? 0;
    const v2 = uv.array[i2 * uv.itemSize + 1] ?? 0;

    const areaUv = 0.5 * Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0));
    total3dArea += area3d;
    totalUvArea += areaUv;

    if (area3d > 1e-8) {
      const texelsPerMeter = Math.sqrt((areaUv * textureSize * textureSize) / area3d);
      densities.push(texelsPerMeter);
    }

    // Rasterize triangle into [0,1]^2 coverage bins via barycentric checks
    const minU = Math.max(0, Math.floor(Math.min(u0, u1, u2) * rasterDim));
    const maxU = Math.min(rasterDim - 1, Math.floor(Math.max(u0, u1, u2) * rasterDim));
    const minV = Math.max(0, Math.floor(Math.min(v0, v1, v2) * rasterDim));
    const maxV = Math.min(rasterDim - 1, Math.floor(Math.max(v0, v1, v2) * rasterDim));

    for (let gy = minV; gy <= maxV; gy++) {
      const py = (gy + 0.5) / rasterDim;
      for (let gx = minU; gx <= maxU; gx++) {
        const px = (gx + 0.5) / rasterDim;
        const d0 = (u1 - u0) * (py - v0) - (v1 - v0) * (px - u0);
        const d1 = (u2 - u1) * (py - v1) - (v2 - v1) * (px - u1);
        const d2 = (u0 - u2) * (py - v2) - (v0 - v2) * (px - u2);
        const hasNeg = d0 < 0 || d1 < 0 || d2 < 0;
        const hasPos = d0 > 0 || d1 > 0 || d2 > 0;
        if (!(hasNeg && hasPos)) {
          const idx = gy * rasterDim + gx;
          cellHits[idx] = (cellHits[idx] ?? 0) + 1;
        }
      }
    }
  }

  const roots = new Set<number>();
  for (let i = 0; i < clusterCount; i++) roots.add(find(i));

  let coveredCells = 0;
  let overlappedCells = 0;
  for (let i = 0; i < cellHits.length; i++) {
    if (cellHits[i]! > 0) coveredCells++;
    if (cellHits[i]! > 1) overlappedCells++;
  }

  const coverageAreaRatio = coveredCells / cellHits.length;
  const overlapRatio = coveredCells > 0 ? overlappedCells / coveredCells : 0;

  const avgDensity =
    densities.length > 0 ? densities.reduce((s, d) => s + d, 0) / densities.length : 0;
  let stretchSum = 0;
  let stretchMax = 1;
  if (avgDensity > 1e-6) {
    for (const d of densities) {
      const ratio = d > avgDensity ? d / avgDensity : avgDensity / Math.max(1e-6, d);
      stretchSum += ratio;
      if (ratio > stretchMax) stretchMax = ratio;
    }
  }
  const stretchRatioMean = densities.length > 0 ? stretchSum / densities.length : 1;

  if (totalUvArea < 1e-6) issues.push('Zero UV chart surface area.');
  if (total3dArea <= 1e-8) issues.push('Mesh has zero 3D surface area.');

  return {
    hasUVs: true,
    triangleCount: triCount,
    islandCount: roots.size,
    coverageAreaRatio: Number(coverageAreaRatio.toFixed(4)),
    overlapRatio: Number(overlapRatio.toFixed(4)),
    averageTexelDensity: Number(avgDensity.toFixed(2)),
    stretchRatioMean: Number(stretchRatioMean.toFixed(3)),
    stretchRatioMax: Number(stretchMax.toFixed(3)),
    outOfBoundsUvCount,
    valid: totalUvArea > 1e-6 && issues.length === 0,
    issues,
  };
}
