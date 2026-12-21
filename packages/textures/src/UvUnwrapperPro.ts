import type { UvAnalysisReport, UvGeometryLike } from './UvEngineering.js';
import { computeUvMetrics } from './UvEngineering.js';

export interface SeamEdge {
  readonly a: number;
  readonly b: number;
  readonly dihedralDeg: number;
}

export interface UvIslandBox {
  readonly islandIndex: number;
  readonly triangleIndices: readonly number[];
  readonly minU: number;
  readonly minV: number;
  readonly maxU: number;
  readonly maxV: number;
  readonly width: number;
  readonly height: number;
  readonly area3d: number;
  readonly udimTile: number;
}

export interface UnwrapResult {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint32Array;
  readonly seams: readonly SeamEdge[];
  readonly islands: readonly UvIslandBox[];
  readonly metrics: UvAnalysisReport;
  readonly udimTiles: readonly number[];
}

export interface UnwrapOptions {
  readonly angleThresholdDeg?: number;
  readonly seamEdges?: ReadonlyArray<readonly [number, number]>;
  readonly islandPadding?: number;
  readonly textureSize?: number;
  readonly texelsPerMeter?: number;
  readonly allowRotation?: boolean;
  readonly multiTileUdim?: boolean;
  readonly conformalIterations?: number;
}

function spatialKey(x: number, y: number, z: number): string {
  return `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
}

/**
 * Automatically identifies sharp dihedral edges and open boundaries suitable for UV seam cuts.
 */
export function suggestAutomaticSeamEdges(
  geometry: UvGeometryLike,
  angleThresholdDeg = 42,
): SeamEdge[] {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) return [];
  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);

  // Weld coincident spatial vertices so seam checks work cleanly even on split normals
  const vMap = new Map<string, number>();
  const remap = new Int32Array(pos.count);
  let uniqCount = 0;
  for (let i = 0; i < pos.count; i++) {
    const k = spatialKey(
      pos.array[i * pos.itemSize]!,
      pos.array[i * pos.itemSize + 1]!,
      pos.array[i * pos.itemSize + 2]!,
    );
    let id = vMap.get(k);
    if (id === undefined) {
      id = uniqCount++;
      vMap.set(k, id);
    }
    remap[i] = id;
  }

  const triNormals: Array<[number, number, number]> = [];
  const edgeMap = new Map<string, Array<{ tri: number; a: number; b: number }>>();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index[t * 3]! : t * 3;
    const i1 = index ? index[t * 3 + 1]! : t * 3 + 1;
    const i2 = index ? index[t * 3 + 2]! : t * 3 + 2;
    const ax = pos.array[i0 * pos.itemSize]!, ay = pos.array[i0 * pos.itemSize + 1]!, az = pos.array[i0 * pos.itemSize + 2]!;
    const bx = pos.array[i1 * pos.itemSize]!, by = pos.array[i1 * pos.itemSize + 1]!, bz = pos.array[i1 * pos.itemSize + 2]!;
    const cx = pos.array[i2 * pos.itemSize]!, cy = pos.array[i2 * pos.itemSize + 1]!, cz = pos.array[i2 * pos.itemSize + 2]!;
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.hypot(nx, ny, nz) || 1;
    triNormals.push([nx / len, ny / len, nz / len]);

    const r0 = remap[i0]!, r1 = remap[i1]!, r2 = remap[i2]!;
    for (const [u, v] of [[r0, r1], [r1, r2], [r2, r0]] as const) {
      const lo = Math.min(u, v), hi = Math.max(u, v);
      const ek = `${lo}:${hi}`;
      const list = edgeMap.get(ek) ?? [];
      list.push({ tri: t, a: lo, b: hi });
      edgeMap.set(ek, list);
    }
  }

  const seams: SeamEdge[] = [];
  for (const list of edgeMap.values()) {
    if (list.length === 1) {
      seams.push({ a: list[0]!.a, b: list[0]!.b, dihedralDeg: 180 });
    } else if (list.length >= 2) {
      const n0 = triNormals[list[0]!.tri]!;
      const n1 = triNormals[list[1]!.tri]!;
      const dot = Math.max(-1, Math.min(1, n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]));
      const deg = (Math.acos(dot) * 180) / Math.PI;
      if (deg >= angleThresholdDeg) {
        seams.push({ a: list[0]!.a, b: list[0]!.b, dihedralDeg: Number(deg.toFixed(2)) });
      }
    }
  }
  return seams;
}

/**
 * Unwraps a 3D mesh via seam-guided chart segmentation, local orthogonal projection,
 * conformal angle/harmonic relaxation, PCA rotation alignment, skyline packing, and optional UDIM tiling.
 */
export function unwrapMeshConformalAndPack(
  geometry: UvGeometryLike,
  options: UnwrapOptions = {},
): UnwrapResult {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) {
    throw new Error('unwrapMeshConformalAndPack requires a position attribute.');
  }
  const index = geometry.index;
  const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
  const autoSeams = suggestAutomaticSeamEdges(geometry, options.angleThresholdDeg ?? 42);

  // Weld map for island adjacency traversal
  const vMap = new Map<string, number>();
  const origPos: Array<[number, number, number]> = [];
  const weldId = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.array[i * pos.itemSize]!, y = pos.array[i * pos.itemSize + 1]!, z = pos.array[i * pos.itemSize + 2]!;
    origPos.push([x, y, z]);
    const k = spatialKey(x, y, z);
    let w = vMap.get(k);
    if (w === undefined) {
      w = vMap.size;
      vMap.set(k, w);
    }
    weldId[i] = w;
  }

  const seamSet = new Set<string>();
  for (const s of autoSeams) seamSet.add(`${Math.min(s.a, s.b)}:${Math.max(s.a, s.b)}`);
  for (const e of options.seamEdges ?? []) seamSet.add(`${Math.min(e[0], e[1])}:${Math.max(e[0], e[1])}`);

  const triVerts: Array<[number, number, number]> = [];
  const triNorms: Array<[number, number, number]> = [];
  const triAreas: number[] = [];
  const edgeToTris = new Map<string, number[]>();

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index[t * 3]! : t * 3;
    const i1 = index ? index[t * 3 + 1]! : t * 3 + 1;
    const i2 = index ? index[t * 3 + 2]! : t * 3 + 2;
    triVerts.push([i0, i1, i2]);

    const p0 = origPos[i0]!, p1 = origPos[i1]!, p2 = origPos[i2]!;
    const nx = (p1[1] - p0[1]) * (p2[2] - p0[2]) - (p1[2] - p0[2]) * (p2[1] - p0[1]);
    const ny = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    const nz = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]);
    const len = Math.hypot(nx, ny, nz);
    triAreas.push(0.5 * len);
    const invLen = len > 1e-10 ? 1 / len : 1;
    triNorms.push([nx * invLen, ny * invLen, nz * invLen]);

    const w0 = weldId[i0]!, w1 = weldId[i1]!, w2 = weldId[i2]!;
    for (const [u, v] of [[w0, w1], [w1, w2], [w2, w0]] as const) {
      const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
      if (!seamSet.has(ek)) {
        const arr = edgeToTris.get(ek) ?? [];
        arr.push(t);
        edgeToTris.set(ek, arr);
      }
    }
  }

  // BFS island segmentation respecting seam edges
  const visited = new Uint8Array(triCount);
  const rawIslands: number[][] = [];
  for (let t = 0; t < triCount; t++) {
    if (visited[t]) continue;
    const comp: number[] = [];
    const queue: number[] = [t];
    visited[t] = 1;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      const [i0, i1, i2] = triVerts[cur]!;
      const w0 = weldId[i0]!, w1 = weldId[i1]!, w2 = weldId[i2]!;
      for (const [u, v] of [[w0, w1], [w1, w2], [w2, w0]] as const) {
        const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
        if (seamSet.has(ek)) continue;
        for (const nb of edgeToTris.get(ek) ?? []) {
          if (!visited[nb]) {
            visited[nb] = 1;
            queue.push(nb);
          }
        }
      }
    }
    rawIslands.push(comp);
  }

  // Split vertices per island so chart boundaries never drag neighboring islands
  const outPositions: number[] = [];
  const outNormals: number[] = [];
  const outUvs: number[] = [];
  const outIndices: number[] = [];

  interface ChartLayout {
    islandIdx: number;
    tris: number[];
    vertStart: number;
    vertCount: number;
    localUvs: Float32Array;
    w: number;
    h: number;
    area3d: number;
  }

  const charts: ChartLayout[] = [];
  const relaxIters = Math.max(0, Math.min(12, Math.round(options.conformalIterations ?? 4)));

  for (let ii = 0; ii < rawIslands.length; ii++) {
    const tris = rawIslands[ii]!;
    let ax = 0, ay = 0, az = 0, area3d = 0;
    for (const ti of tris) {
      const a = triAreas[ti]!;
      const n = triNorms[ti]!;
      ax += n[0] * a; ay += n[1] * a; az += n[2] * a;
      area3d += a;
    }
    const nLen = Math.hypot(ax, ay, az) || 1;
    const avgN: [number, number, number] = [ax / nLen, ay / nLen, az / nLen];
    const ref: [number, number, number] = Math.abs(avgN[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    // tan = ref x avgN
    let tx = ref[1] * avgN[2] - ref[2] * avgN[1];
    let ty = ref[2] * avgN[0] - ref[0] * avgN[2];
    let tz = ref[0] * avgN[1] - ref[1] * avgN[0];
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen; ty /= tLen; tz /= tLen;
    // bitan = avgN x tan
    const bx = avgN[1] * tz - avgN[2] * ty;
    const by = avgN[2] * tx - avgN[0] * tz;
    const bz = avgN[0] * ty - avgN[1] * tx;

    const vertStart = outPositions.length / 3;
    const localLookup = new Map<number, number>();
    const localTris: Array<[number, number, number]> = [];
    const uvScratch: number[] = [];

    for (const ti of tris) {
      const tv = triVerts[ti]!;
      const mapped: [number, number, number] = [0, 0, 0];
      for (let k = 0; k < 3; k++) {
        const w = weldId[tv[k]!]!;
        let li = localLookup.get(w);
        if (li === undefined) {
          li = uvScratch.length / 2;
          localLookup.set(w, li);
          const p = origPos[tv[k]!]!;
          outPositions.push(p[0], p[1], p[2]);
          const tn = triNorms[ti]!;
          outNormals.push(tn[0], tn[1], tn[2]);
          const u = p[0] * tx + p[1] * ty + p[2] * tz;
          const v = p[0] * bx + p[1] * by + p[2] * bz;
          uvScratch.push(u, v);
        }
        mapped[k] = li;
        outIndices.push(vertStart + li);
      }
      localTris.push(mapped);
    }

    const vCount = uvScratch.length / 2;
    const localUvs = new Float32Array(uvScratch);

    // Conformal discrete interior relaxation preserving island boundaries
    if (relaxIters > 0 && vCount > 3) {
      const neighbors = Array.from({ length: vCount }, () => new Set<number>());
      const localEdges = new Map<string, number>();
      for (const [a, b, c] of localTris) {
        neighbors[a]!.add(b); neighbors[a]!.add(c);
        neighbors[b]!.add(a); neighbors[b]!.add(c);
        neighbors[c]!.add(a); neighbors[c]!.add(b);
        for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
          const k = u < v ? `${u}:${v}` : `${v}:${u}`;
          localEdges.set(k, (localEdges.get(k) ?? 0) + 1);
        }
      }
      const isBound = new Uint8Array(vCount);
      for (const [k, cnt] of localEdges.entries()) {
        if (cnt === 1) {
          const [u, v] = k.split(':').map(Number);
          isBound[u!] = 1; isBound[v!] = 1;
        }
      }
      const nextBuf = new Float32Array(localUvs.length);
      for (let it = 0; it < relaxIters; it++) {
        nextBuf.set(localUvs);
        for (let vi = 0; vi < vCount; vi++) {
          if (isBound[vi]) continue;
          const nbs = neighbors[vi]!;
          if (nbs.size === 0) continue;
          let su = 0, sv = 0;
          for (const nb of nbs) { su += localUvs[nb * 2]!; sv += localUvs[nb * 2 + 1]!; }
          nextBuf[vi * 2] = localUvs[vi * 2]! * 0.55 + (su / nbs.size) * 0.45;
          nextBuf[vi * 2 + 1] = localUvs[vi * 2 + 1]! * 0.55 + (sv / nbs.size) * 0.45;
        }
        localUvs.set(nextBuf);
      }
    }

    // Optional PCA principal-axis rotation to minimize bounding box waste
    if ((options.allowRotation ?? true) && vCount >= 3) {
      let mu = 0, mv = 0;
      for (let i = 0; i < vCount; i++) { mu += localUvs[i * 2]!; mv += localUvs[i * 2 + 1]!; }
      mu /= vCount; mv /= vCount;
      let cxx = 0, cyy = 0, cxy = 0;
      for (let i = 0; i < vCount; i++) {
        const du = localUvs[i * 2]! - mu, dv = localUvs[i * 2 + 1]! - mv;
        cxx += du * du; cyy += dv * dv; cxy += du * dv;
      }
      const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      const ca = Math.cos(-angle), sa = Math.sin(-angle);
      for (let i = 0; i < vCount; i++) {
        const du = localUvs[i * 2]! - mu, dv = localUvs[i * 2 + 1]! - mv;
        localUvs[i * 2] = du * ca - dv * sa;
        localUvs[i * 2 + 1] = du * sa + dv * ca;
      }
    }

    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (let i = 0; i < vCount; i++) {
      const u = localUvs[i * 2]!, v = localUvs[i * 2 + 1]!;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (v < minV) minV = v; if (v > maxV) maxV = v;
    }
    const w = Math.max(1e-4, maxU - minU);
    const h = Math.max(1e-4, maxV - minV);
    for (let i = 0; i < vCount; i++) {
      localUvs[i * 2] = localUvs[i * 2]! - minU;
      localUvs[i * 2 + 1] = localUvs[i * 2 + 1]! - minV;
    }
    // Keep tall charts landscape-oriented if allowRotation
    let finalW = w, finalH = h;
    if ((options.allowRotation ?? true) && h > w * 1.15) {
      for (let i = 0; i < vCount; i++) {
        const u = localUvs[i * 2]!, v = localUvs[i * 2 + 1]!;
        localUvs[i * 2] = v;
        localUvs[i * 2 + 1] = w - u;
      }
      finalW = h;
      finalH = w;
    }

    charts.push({ islandIdx: ii, tris, vertStart, vertCount: vCount, localUvs, w: finalW, h: finalH, area3d });
  }

  // Shelf / Row Packer normalizing scale so all charts fit cleanly inside [0, 1]^2 (or multi-UDIM tiles)
  const pad = Math.max(0.002, Math.min(0.05, options.islandPadding ?? 0.015));
  const sorted = [...charts].sort((a, b) => b.h - a.h);
  let totalArea = 0;
  let maxChartDim = 0.001;
  for (const c of sorted) {
    totalArea += c.w * c.h;
    maxChartDim = Math.max(maxChartDim, c.w, c.h);
  }

  const targetBins = options.multiTileUdim ? Math.max(1, Math.min(4, Math.ceil(sorted.length / 4))) : 1;
  let scale = Math.min(0.82 / Math.sqrt(Math.max(1e-6, totalArea / targetBins)), 0.85 / maxChartDim);
  if (options.texelsPerMeter && options.textureSize) {
    const texScale = options.texelsPerMeter / options.textureSize;
    if (Number.isFinite(texScale) && texScale > 0 && texScale * maxChartDim < 0.92) {
      scale = texScale;
    }
  }

  // Iteratively shrink scale if shelf packing exceeds vertical tile bounds (when single tile)
  const packResult = (s: number): { placements: Map<number, { ox: number; oy: number; udimOffset: number }>; fitsSingle: boolean } => {
    const placements = new Map<number, { ox: number; oy: number; udimOffset: number }>();
    let udim = 0;
    let cursorX = pad, cursorY = pad, rowH = 0;
    for (const c of sorted) {
      const cw = c.w * s, ch = c.h * s;
      if (cursorX + cw + pad > 1.0) {
        cursorX = pad;
        cursorY += rowH + pad;
        rowH = 0;
      }
      if (cursorY + ch + pad > 1.0) {
        if (!options.multiTileUdim) return { placements, fitsSingle: false };
        udim++;
        cursorX = pad;
        cursorY = pad;
        rowH = 0;
      }
      placements.set(c.islandIdx, { ox: cursorX + udim, oy: cursorY, udimOffset: udim });
      cursorX += cw + pad;
      rowH = Math.max(rowH, ch);
    }
    return { placements, fitsSingle: true };
  };

  let packed = packResult(scale);
  let guard = 0;
  while (!packed.fitsSingle && guard < 18) {
    scale *= 0.86;
    packed = packResult(scale);
    guard++;
  }

  const totalVerts = outPositions.length / 3;
  outUvs.length = totalVerts * 2;
  const islands: UvIslandBox[] = [];
  const udimSet = new Set<number>();

  for (const c of charts) {
    const pl = packed.placements.get(c.islandIdx) ?? { ox: pad, oy: pad, udimOffset: 0 };
    const udimTile = 1001 + pl.udimOffset;
    udimSet.add(udimTile);
    const pw = c.w * scale;
    const ph = c.h * scale;
    for (let i = 0; i < c.vertCount; i++) {
      const dstIdx = (c.vertStart + i) * 2;
      outUvs[dstIdx] = pl.ox + c.localUvs[i * 2]! * scale;
      outUvs[dstIdx + 1] = pl.oy + c.localUvs[i * 2 + 1]! * scale;
    }
    islands.push({
      islandIndex: c.islandIdx,
      triangleIndices: c.tris,
      minU: Number(pl.ox.toFixed(4)),
      minV: Number(pl.oy.toFixed(4)),
      maxU: Number((pl.ox + pw).toFixed(4)),
      maxV: Number((pl.oy + ph).toFixed(4)),
      width: Number(pw.toFixed(4)),
      height: Number(ph.toFixed(4)),
      area3d: Number(c.area3d.toFixed(4)),
      udimTile,
    });
  }

  const posOut = new Float32Array(outPositions);
  const nrmOut = new Float32Array(outNormals);
  const uvOut = new Float32Array(outUvs);
  const idxOut = new Uint32Array(outIndices);
  const metrics = computeUvMetrics(
    {
      index: idxOut,
      getAttribute(name: string) {
        if (name === 'position') return { array: posOut, itemSize: 3, count: totalVerts };
        if (name === 'uv') return { array: uvOut, itemSize: 2, count: totalVerts };
        return undefined;
      },
    },
    options.textureSize ?? 512,
  );

  return {
    positions: posOut,
    normals: nrmOut,
    uvs: uvOut,
    indices: idxOut,
    seams: autoSeams,
    islands,
    metrics,
    udimTiles: Array.from(udimSet).sort((a, b) => a - b),
  };
}

/**
 * Transfers UV coordinates from a parameterized source geometry onto a target geometry
 * using nearest-vertex matching.
 */
export function transferUvsByNearestSurface(
  source: UvGeometryLike,
  target: UvGeometryLike,
): Float32Array {
  const sPos = source.getAttribute('position');
  const sUv = source.getAttribute('uv');
  const tPos = target.getAttribute('position');
  if (!sPos || !sUv || !tPos) {
    throw new Error('transferUvsByNearestSurface requires position & uv on source and position on target.');
  }
  const out = new Float32Array(tPos.count * 2);
  for (let i = 0; i < tPos.count; i++) {
    const tx = tPos.array[i * tPos.itemSize]!;
    const ty = tPos.array[i * tPos.itemSize + 1]!;
    const tz = tPos.array[i * tPos.itemSize + 2]!;
    let bestD = Infinity, bestJ = 0;
    for (let j = 0; j < sPos.count; j++) {
      const dx = sPos.array[j * sPos.itemSize]! - tx;
      const dy = sPos.array[j * sPos.itemSize + 1]! - ty;
      const dz = sPos.array[j * sPos.itemSize + 2]! - tz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) { bestD = d; bestJ = j; }
    }
    out[i * 2] = sUv.array[bestJ * sUv.itemSize]!;
    out[i * 2 + 1] = sUv.array[bestJ * sUv.itemSize + 1]!;
  }
  return out;
}

/**
 * Classifies UVs into UDIM tile buckets (1001 + uTile + vTile * 10) for multi-tile audits.
 */
export function classifyUdimTiles(uvs: ArrayLike<number>): Map<number, number> {
  const counts = new Map<number, number>();
  const vertCount = Math.floor(uvs.length / 2);
  for (let i = 0; i < vertCount; i++) {
    const u = Math.max(0, Math.floor(uvs[i * 2]! - 1e-4));
    const v = Math.max(0, Math.floor(uvs[i * 2 + 1]! - 1e-4));
    const tile = 1001 + u + v * 10;
    counts.set(tile, (counts.get(tile) ?? 0) + 1);
  }
  return counts;
}
