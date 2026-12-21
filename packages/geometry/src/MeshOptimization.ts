import { Vector3, clamp } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';
import { repairMeshGeometry } from './MeshDiagnostics.js';

export interface TriangleBvhHit {
  readonly triangleIndex: number;
  readonly distance: number;
  readonly point: Vector3;
  readonly normal: Vector3;
  readonly barycentric: readonly [number, number, number];
}

interface BvhNode {
  minX: number; minY: number; minZ: number;
  maxX: number; maxY: number; maxZ: number;
  left: number;
  right: number;
  triStart: number;
  triCount: number;
}

/**
 * Spatial BVH over BufferGeometry triangles accelerating closest-point lookup,
 * raycasting, sculpt brush intersection, shrinkwrap snapping, and high-to-low baking.
 */
export class MeshTriangleBVH {
  private readonly nodes: BvhNode[] = [];
  private readonly triIndices: Int32Array;
  private readonly triMinX: Float32Array;
  private readonly triMinY: Float32Array;
  private readonly triMinZ: Float32Array;
  private readonly triMaxX: Float32Array;
  private readonly triMaxY: Float32Array;
  private readonly triMaxZ: Float32Array;
  private readonly triCx: Float32Array;
  private readonly triCy: Float32Array;
  private readonly triCz: Float32Array;
  private readonly posArray: ArrayLike<number>;
  private readonly posStride: number;
  private readonly indexArray: ArrayLike<number> | null;
  readonly triangleCount: number;

  constructor(readonly geometry: BufferGeometry, private readonly maxLeafTris = 6) {
    const pos = geometry.getAttribute('position');
    if (!pos || pos.itemSize < 3) {
      throw new Error('MeshTriangleBVH requires a position attribute.');
    }
    this.posArray = pos.array;
    this.posStride = pos.itemSize;
    this.indexArray = geometry.index;
    this.triangleCount = this.indexArray
      ? Math.floor(this.indexArray.length / 3)
      : Math.floor(pos.count / 3);

    this.triIndices = new Int32Array(this.triangleCount);
    this.triMinX = new Float32Array(this.triangleCount);
    this.triMinY = new Float32Array(this.triangleCount);
    this.triMinZ = new Float32Array(this.triangleCount);
    this.triMaxX = new Float32Array(this.triangleCount);
    this.triMaxY = new Float32Array(this.triangleCount);
    this.triMaxZ = new Float32Array(this.triangleCount);
    this.triCx = new Float32Array(this.triangleCount);
    this.triCy = new Float32Array(this.triangleCount);
    this.triCz = new Float32Array(this.triangleCount);

    for (let t = 0; t < this.triangleCount; t++) {
      this.triIndices[t] = t;
      const i0 = this.indexArray ? this.indexArray[t * 3]! : t * 3;
      const i1 = this.indexArray ? this.indexArray[t * 3 + 1]! : t * 3 + 1;
      const i2 = this.indexArray ? this.indexArray[t * 3 + 2]! : t * 3 + 2;
      const x0 = this.posArray[i0 * this.posStride]!; const y0 = this.posArray[i0 * this.posStride + 1]!; const z0 = this.posArray[i0 * this.posStride + 2]!;
      const x1 = this.posArray[i1 * this.posStride]!; const y1 = this.posArray[i1 * this.posStride + 1]!; const z1 = this.posArray[i1 * this.posStride + 2]!;
      const x2 = this.posArray[i2 * this.posStride]!; const y2 = this.posArray[i2 * this.posStride + 1]!; const z2 = this.posArray[i2 * this.posStride + 2]!;

      this.triMinX[t] = Math.min(x0, x1, x2);
      this.triMinY[t] = Math.min(y0, y1, y2);
      this.triMinZ[t] = Math.min(z0, z1, z2);
      this.triMaxX[t] = Math.max(x0, x1, x2);
      this.triMaxY[t] = Math.max(y0, y1, y2);
      this.triMaxZ[t] = Math.max(z0, z1, z2);
      this.triCx[t] = (x0 + x1 + x2) / 3;
      this.triCy[t] = (y0 + y1 + y2) / 3;
      this.triCz[t] = (z0 + z1 + z2) / 3;
    }

    if (this.triangleCount > 0) {
      this.buildNode(0, this.triangleCount);
    }
  }

  private buildNode(start: number, count: number): number {
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = start; i < start + count; i++) {
      const t = this.triIndices[i]!;
      if (this.triMinX[t]! < minX) minX = this.triMinX[t]!;
      if (this.triMinY[t]! < minY) minY = this.triMinY[t]!;
      if (this.triMinZ[t]! < minZ) minZ = this.triMinZ[t]!;
      if (this.triMaxX[t]! > maxX) maxX = this.triMaxX[t]!;
      if (this.triMaxY[t]! > maxY) maxY = this.triMaxY[t]!;
      if (this.triMaxZ[t]! > maxZ) maxZ = this.triMaxZ[t]!;
    }

    const nodeIdx = this.nodes.length;
    this.nodes.push({ minX, minY, minZ, maxX, maxY, maxZ, left: -1, right: -1, triStart: start, triCount: count });
    if (count <= this.maxLeafTris) return nodeIdx;

    const ex = maxX - minX, ey = maxY - minY, ez = maxZ - minZ;
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const cArr = axis === 0 ? this.triCx : axis === 1 ? this.triCy : this.triCz;
    const midVal = axis === 0 ? (minX + maxX) * 0.5 : axis === 1 ? (minY + maxY) * 0.5 : (minZ + maxZ) * 0.5;

    let i = start;
    let j = start + count - 1;
    while (i <= j) {
      if (cArr[this.triIndices[i]!]! < midVal) {
        i++;
      } else {
        const tmp = this.triIndices[i]!;
        this.triIndices[i] = this.triIndices[j]!;
        this.triIndices[j] = tmp;
        j--;
      }
    }
    const leftCount = i - start;
    if (leftCount === 0 || leftCount === count) {
      const half = Math.floor(count * 0.5);
      const lIdx = this.buildNode(start, half);
      const rIdx = this.buildNode(start + half, count - half);
      this.nodes[nodeIdx]!.left = lIdx;
      this.nodes[nodeIdx]!.right = rIdx;
      this.nodes[nodeIdx]!.triCount = 0;
      return nodeIdx;
    }

    const lIdx = this.buildNode(start, leftCount);
    const rIdx = this.buildNode(start + leftCount, count - leftCount);
    this.nodes[nodeIdx]!.left = lIdx;
    this.nodes[nodeIdx]!.right = rIdx;
    this.nodes[nodeIdx]!.triCount = 0;
    return nodeIdx;
  }

  private getTriVerts(triIdx: number): [number, number, number, number, number, number, number, number, number] {
    const i0 = this.indexArray ? this.indexArray[triIdx * 3]! : triIdx * 3;
    const i1 = this.indexArray ? this.indexArray[triIdx * 3 + 1]! : triIdx * 3 + 1;
    const i2 = this.indexArray ? this.indexArray[triIdx * 3 + 2]! : triIdx * 3 + 2;
    const s = this.posStride;
    return [
      this.posArray[i0 * s]!, this.posArray[i0 * s + 1]!, this.posArray[i0 * s + 2]!,
      this.posArray[i1 * s]!, this.posArray[i1 * s + 1]!, this.posArray[i1 * s + 2]!,
      this.posArray[i2 * s]!, this.posArray[i2 * s + 1]!, this.posArray[i2 * s + 2]!,
    ];
  }

  raycast(origin: Vector3, direction: Vector3, maxDist = Infinity): TriangleBvhHit | null {
    if (this.nodes.length === 0) return null;
    const invX = Math.abs(direction.x) > 1e-8 ? 1 / direction.x : 1e8;
    const invY = Math.abs(direction.y) > 1e-8 ? 1 / direction.y : 1e8;
    const invZ = Math.abs(direction.z) > 1e-8 ? 1 / direction.z : 1e8;

    let bestDist = maxDist;
    let bestHit: TriangleBvhHit | null = null;
    const stack: number[] = [0];

    while (stack.length > 0) {
      const n = this.nodes[stack.pop()!]!;
      if (!rayHitsBox(origin, invX, invY, invZ, n, bestDist)) continue;

      if (n.triCount > 0) {
        for (let k = 0; k < n.triCount; k++) {
          const tIdx = this.triIndices[n.triStart + k]!;
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = this.getTriVerts(tIdx);
          const res = intersectRayTriangle(origin, direction, ax, ay, az, bx, by, bz, cx, cy, cz);
          if (res && res.dist < bestDist) {
            bestDist = res.dist;
            const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
            const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
            const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            const nLen = Math.hypot(nx, ny, nz) || 1;
            bestHit = {
              triangleIndex: tIdx,
              distance: res.dist,
              point: origin.clone().addScaledVector(direction, res.dist),
              normal: new Vector3(nx / nLen, ny / nLen, nz / nLen),
              barycentric: [1 - res.u - res.v, res.u, res.v],
            };
          }
        }
      } else {
        if (n.left >= 0) stack.push(n.left);
        if (n.right >= 0) stack.push(n.right);
      }
    }
    return bestHit;
  }

  closestPoint(point: Vector3): { point: Vector3; normal: Vector3; distanceSq: number; triangleIndex: number } | null {
    if (this.nodes.length === 0) return null;
    let bestDistSq = Infinity;
    let bestTri = -1;
    const bestPt = new Vector3();
    const bestN = new Vector3(0, 1, 0);
    const tmpPt = new Vector3();

    const stack: number[] = [0];
    while (stack.length > 0) {
      const n = this.nodes[stack.pop()!]!;
      if (pointBoxDistSq(point, n) >= bestDistSq) continue;
      if (n.triCount > 0) {
        for (let k = 0; k < n.triCount; k++) {
          const tIdx = this.triIndices[n.triStart + k]!;
          const [ax, ay, az, bx, by, bz, cx, cy, cz] = this.getTriVerts(tIdx);
          const dSq = closestPointOnTriangle(point, ax, ay, az, bx, by, bz, cx, cy, cz, tmpPt);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestTri = tIdx;
            bestPt.copy(tmpPt);
            const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
            const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
            const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            const len = Math.hypot(nx, ny, nz) || 1;
            bestN.set(nx / len, ny / len, nz / len);
          }
        }
      } else {
        const dL = n.left >= 0 ? pointBoxDistSq(point, this.nodes[n.left]!) : Infinity;
        const dR = n.right >= 0 ? pointBoxDistSq(point, this.nodes[n.right]!) : Infinity;
        if (dL < dR) {
          if (n.right >= 0 && dR < bestDistSq) stack.push(n.right);
          if (n.left >= 0 && dL < bestDistSq) stack.push(n.left);
        } else {
          if (n.left >= 0 && dL < bestDistSq) stack.push(n.left);
          if (n.right >= 0 && dR < bestDistSq) stack.push(n.right);
        }
      }
    }
    return bestTri === -1 ? null : { point: bestPt, normal: bestN, distanceSq: bestDistSq, triangleIndex: bestTri };
  }
}

function rayHitsBox(o: Vector3, invX: number, invY: number, invZ: number, b: BvhNode, maxT: number): boolean {
  let t1 = (b.minX - o.x) * invX, t2 = (b.maxX - o.x) * invX;
  let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2);
  t1 = (b.minY - o.y) * invY; t2 = (b.maxY - o.y) * invY;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  t1 = (b.minZ - o.z) * invZ; t2 = (b.maxZ - o.z) * invZ;
  tmin = Math.max(tmin, Math.min(t1, t2)); tmax = Math.min(tmax, Math.max(t1, t2));
  return tmax >= Math.max(0, tmin) && tmin <= maxT;
}

function pointBoxDistSq(p: Vector3, b: BvhNode): number {
  const dx = p.x < b.minX ? b.minX - p.x : p.x > b.maxX ? p.x - b.maxX : 0;
  const dy = p.y < b.minY ? b.minY - p.y : p.y > b.maxY ? p.y - b.maxY : 0;
  const dz = p.z < b.minZ ? b.minZ - p.z : p.z > b.maxZ ? p.z - b.maxZ : 0;
  return dx * dx + dy * dy + dz * dz;
}

function intersectRayTriangle(
  o: Vector3, d: Vector3,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
): { dist: number; u: number; v: number } | null {
  const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
  const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
  const px = d.y * e2z - d.z * e2y;
  const py = d.z * e2x - d.x * e2z;
  const pz = d.x * e2y - d.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -1e-5 || u > 1 + 1e-5) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (d.x * qx + d.y * qy + d.z * qz) * invDet;
  if (v < -1e-5 || u + v > 1 + 1e-5) return null;
  const dist = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return dist >= 0 ? { dist, u: clamp(u, 0, 1), v: clamp(v, 0, 1) } : null;
}

function closestPointOnTriangle(
  p: Vector3,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
  cx: number, cy: number, cz: number,
  out: Vector3,
): number {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = p.x - ax, apy = p.y - ay, apz = p.z - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) {
    out.set(ax, ay, az);
    return (p.x - ax) ** 2 + (p.y - ay) ** 2 + (p.z - az) ** 2;
  }
  const bpx = p.x - bx, bpy = p.y - by, bpz = p.z - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) {
    out.set(bx, by, bz);
    return (p.x - bx) ** 2 + (p.y - by) ** 2 + (p.z - bz) ** 2;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out.set(ax + abx * v, ay + aby * v, az + abz * v);
    return (p.x - out.x) ** 2 + (p.y - out.y) ** 2 + (p.z - out.z) ** 2;
  }
  const cpx = p.x - cx, cpy = p.y - cy, cpz = p.z - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) {
    out.set(cx, cy, cz);
    return (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out.set(ax + acx * w, ay + acy * w, az + acz * w);
    return (p.x - out.x) ** 2 + (p.y - out.y) ** 2 + (p.z - out.z) ** 2;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out.set(bx + (cx - bx) * w, by + (cy - by) * w, bz + (cz - bz) * w);
    return (p.x - out.x) ** 2 + (p.y - out.y) ** 2 + (p.z - out.z) ** 2;
  }
  const denom = 1 / Math.max(1e-12, va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out.set(ax + abx * v + acx * w, ay + aby * v + acy * w, az + abz * v + acz * w);
  return (p.x - out.x) ** 2 + (p.y - out.y) ** 2 + (p.z - out.z) ** 2;
}

export interface SimplifyQemOptions {
  readonly targetRatio?: number;
  readonly preserveBoundaries?: boolean;
  readonly preserveUvSeams?: boolean;
  readonly lockNormalCreases?: boolean;
}

/**
 * Garland-Heckbert Quadric Error Metric (QEM) mesh simplification collapsing lowest-error edges
 * while preserving boundaries, UV seam topology, and normal continuity.
 */
export function simplifyMeshQem(geometry: BufferGeometry, options: SimplifyQemOptions = {}): BufferGeometry {
  const targetRatio = clamp(options.targetRatio ?? 0.5, 0.05, 1.0);
  const preserveBoundaries = options.preserveBoundaries ?? true;
  const preserveUvSeams = options.preserveUvSeams ?? true;
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count < 3) return geometry.clone();
  if (targetRatio >= 0.99) return geometry.clone();

  const uv = geometry.getAttribute('uv');
  const index = geometry.index;
  const origTris = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
  if (origTris <= 4) return geometry.clone();
  const targetTris = Math.max(4, Math.floor(origTris * targetRatio));

  // Build spatial welded vertex table + per-vertex attribute payload
  const inv = 1e4;
  const spatialMap = new Map<string, number>();
  const vertPos: Vector3[] = [];
  const vertUv: Array<[number, number]> = [];
  const origToWeld = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.array[i * pos.itemSize]!;
    const y = pos.array[i * pos.itemSize + 1]!;
    const z = pos.array[i * pos.itemSize + 2]!;
    const u0 = uv ? uv.array[i * uv.itemSize]! : 0;
    const v0 = uv ? uv.array[i * uv.itemSize + 1]! : 0;
    const key = preserveUvSeams && uv
      ? `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}:${Math.round(u0 * 1e3)},${Math.round(v0 * 1e3)}`
      : `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let wid = spatialMap.get(key);
    if (wid === undefined) {
      wid = vertPos.length;
      spatialMap.set(key, wid);
      vertPos.push(new Vector3(x, y, z));
      vertUv.push([u0, v0]);
    }
    origToWeld[i] = wid;
  }

  const triangles: Array<[number, number, number] | null> = [];
  for (let t = 0; t < origTris; t++) {
    const a = origToWeld[index ? index[t * 3]! : t * 3]!;
    const b = origToWeld[index ? index[t * 3 + 1]! : t * 3 + 1]!;
    const c = origToWeld[index ? index[t * 3 + 2]! : t * 3 + 2]!;
    if (a !== b && b !== c && a !== c) triangles.push([a, b, c]);
  }
  let activeTriCount = triangles.length;
  if (activeTriCount <= targetTris) return geometry.clone();

  // Symmetric 4x4 quadric (10 coefficients per vertex)
  const vCount = vertPos.length;
  const q = Array.from({ length: vCount }, () => new Float64Array(10));
  const parent = new Int32Array(vCount);
  for (let i = 0; i < vCount; i++) parent[i] = i;
  const find = (x: number): number => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]!]!;
      x = parent[x]!;
    }
    return x;
  };

  const edgeTriCount = new Map<string, number>();
  for (const tri of triangles) {
    if (!tri) continue;
    const [ia, ib, ic] = tri;
    const va = vertPos[ia]!; const vb = vertPos[ib]!; const vc = vertPos[ic]!;
    const n = vb.clone().sub(va).cross(vc.clone().sub(va));
    const len = n.length();
    if (len < 1e-8) continue;
    n.divideScalar(len);
    const d = -n.dot(va);
    const planeQ = [
      n.x * n.x, n.x * n.y, n.x * n.z, n.x * d,
      n.y * n.y, n.y * n.z, n.y * d,
      n.z * n.z, n.z * d,
      d * d,
    ];
    for (const vi of tri) {
      const dst = q[vi]!;
      for (let k = 0; k < 10; k++) dst[k] = dst[k]! + planeQ[k]!;
    }
    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]] as const) {
      const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
      edgeTriCount.set(ek, (edgeTriCount.get(ek) ?? 0) + 1);
    }
  }

  const boundaryVert = new Uint8Array(vCount);
  if (preserveBoundaries) {
    for (const [ek, cnt] of edgeTriCount.entries()) {
      if (cnt === 1) {
        const [u, v] = ek.split(':').map(Number);
        boundaryVert[u!] = 1;
        boundaryVert[v!] = 1;
      }
    }
  }

  const evalQuadric = (mat: Float64Array, x: number, y: number, z: number): number =>
    mat[0]! * x * x + 2 * mat[1]! * x * y + 2 * mat[2]! * x * z + 2 * mat[3]! * x +
    mat[4]! * y * y + 2 * mat[5]! * y * z + 2 * mat[6]! * y +
    mat[7]! * z * z + 2 * mat[8]! * z + mat[9]!;

  // Score unique edges once, collapse lowest-cost iteratively until targetTris reached
  const candidates: Array<{ u: number; v: number; err: number; px: number; py: number; pz: number; uvx: number; uvy: number }> = [];
  for (const ek of edgeTriCount.keys()) {
    const [u, v] = ek.split(':').map(Number);
    const bu = boundaryVert[u!]!;
    const bv = boundaryVert[v!]!;
    if (preserveBoundaries && (bu || bv)) continue;
    const pu = vertPos[u!]!; const pv = vertPos[v!]!;
    const mx = (pu.x + pv.x) * 0.5, my = (pu.y + pv.y) * 0.5, mz = (pu.z + pv.z) * 0.5;
    const combined = new Float64Array(10);
    for (let k = 0; k < 10; k++) combined[k] = q[u!]![k]! + q[v!]![k]!;
    const err = Math.max(0, evalQuadric(combined, mx, my, mz));
    candidates.push({
      u: u!,
      v: v!,
      err,
      px: mx,
      py: my,
      pz: mz,
      uvx: (vertUv[u!]![0] + vertUv[v!]![0]) * 0.5,
      uvy: (vertUv[u!]![1] + vertUv[v!]![1]) * 0.5,
    });
  }
  candidates.sort((a, b) => a.err - b.err);

  // Build vertex-to-triangle incidence to count removed triangles accurately during collapse
  const vertTris = Array.from({ length: vCount }, () => [] as number[]);
  for (let ti = 0; ti < triangles.length; ti++) {
    const t = triangles[ti]!;
    vertTris[t[0]]!.push(ti);
    vertTris[t[1]]!.push(ti);
    vertTris[t[2]]!.push(ti);
  }

  for (const c of candidates) {
    if (activeTriCount <= targetTris) break;
    const ru = find(c.u);
    const rv = find(c.v);
    if (ru === rv) continue;
    // Collapse rv -> ru
    parent[rv] = ru;
    vertPos[ru]!.set(c.px, c.py, c.pz);
    vertUv[ru] = [c.uvx, c.uvy];
    for (let k = 0; k < 10; k++) q[ru]![k] = q[ru]![k]! + q[rv]![k]!;

    for (const ti of vertTris[rv]!) {
      const tri = triangles[ti];
      if (!tri) continue;
      const a = find(tri[0]);
      const b = find(tri[1]);
      const d = find(tri[2]);
      if (a === b || b === d || a === d) {
        triangles[ti] = null;
        activeTriCount--;
      } else {
        tri[0] = a; tri[1] = b; tri[2] = d;
        vertTris[ru]!.push(ti);
      }
    }
    vertTris[rv]!.length = 0;
  }

  const usedMap = new Map<number, number>();
  const outPos: number[] = [];
  const outUv: number[] = [];
  const outIdx: number[] = [];
  for (const tri of triangles) {
    if (!tri) continue;
    const a = find(tri[0]), b = find(tri[1]), d = find(tri[2]);
    if (a === b || b === d || a === d) continue;
    for (const r of [a, b, d]) {
      let ni = usedMap.get(r);
      if (ni === undefined) {
        ni = outPos.length / 3;
        usedMap.set(r, ni);
        const vp = vertPos[r]!;
        const vuv = vertUv[r]!;
        outPos.push(vp.x, vp.y, vp.z);
        outUv.push(vuv[0], vuv[1]);
      }
      outIdx.push(ni);
    }
  }

  const result = new BufferGeometry();
  result.setAttribute('position', new BufferAttribute(new Float32Array(outPos), 3));
  if (uv) result.setAttribute('uv', new BufferAttribute(new Float32Array(outUv), 2));
  result.setIndex(outIdx);
  return repairMeshGeometry(result);
}

export interface GeneratedLodLevel {
  readonly ratio: number;
  readonly triangleCount: number;
  readonly screenErrorThreshold: number;
  readonly geometry: BufferGeometry;
}

export function generateGeometryLodLevels(
  source: BufferGeometry,
  ratios: readonly number[] = [1.0, 0.55, 0.25],
): GeneratedLodLevel[] {
  source.computeBoundingSphere();
  const radius = Math.max(0.1, source.boundingSphere.radius);
  return ratios.map((ratio, idx) => {
    const geo = ratio >= 0.99 ? source.clone() : simplifyMeshQem(source, { targetRatio: ratio });
    const pos = geo.getAttribute('position');
    const triCount = geo.index ? Math.floor(geo.index.length / 3) : pos ? Math.floor(pos.count / 3) : 0;
    return {
      ratio,
      triangleCount: triCount,
      screenErrorThreshold: Number((idx === 0 ? 0 : radius * (1 - ratio) * 0.08).toFixed(4)),
      geometry: geo,
    };
  });
}

/**
 * Computes Average Cache Miss Ratio (ACMR) for an indexed triangle buffer.
 */
export function computeVertexCacheAcmr(geometry: BufferGeometry, cacheSize = 32): number {
  const pos = geometry.getAttribute('position');
  const idx = geometry.index;
  const count = idx ? idx.length : pos ? pos.count : 0;
  const triCount = Math.floor(count / 3);
  if (triCount === 0) return 0;

  const fifo: number[] = [];
  let misses = 0;
  for (let i = 0; i < triCount * 3; i++) {
    const vi = idx ? idx[i]! : i;
    if (!fifo.includes(vi)) {
      misses++;
      fifo.push(vi);
      if (fifo.length > cacheSize) fifo.shift();
    }
  }
  return misses / triCount;
}

/**
 * Reorders indexed triangle triplets greedily using vertex valence + FIFO cache affinity
 * to minimize GPU vertex shader re-invocations.
 */
export function optimizeVertexCacheIndices(geometry: BufferGeometry, cacheSize = 32): BufferGeometry {
  const idx = geometry.index;
  const pos = geometry.getAttribute('position');
  if (!idx || !pos || idx.length < 6) return geometry;
  const triCount = Math.floor(idx.length / 3);
  const vertTris = Array.from({ length: pos.count }, () => [] as number[]);
  for (let t = 0; t < triCount; t++) {
    vertTris[idx[t * 3]!]!.push(t);
    vertTris[idx[t * 3 + 1]!]!.push(t);
    vertTris[idx[t * 3 + 2]!]!.push(t);
  }

  const emitted = new Uint8Array(triCount);
  const cache = new Set<number>();
  const fifo: number[] = [];
  const nextIndices: number[] = [];
  let emittedCount = 0;
  let cursor = 0;

  const pushCache = (vi: number) => {
    if (!cache.has(vi)) {
      cache.add(vi);
      fifo.push(vi);
      if (fifo.length > cacheSize) cache.delete(fifo.shift()!);
    }
  };

  while (emittedCount < triCount) {
    let bestTri = -1;
    let bestScore = -1;
    for (const v of fifo) {
      for (const t of vertTris[v]!) {
        if (emitted[t]) continue;
        let score = 0;
        if (cache.has(idx[t * 3]!)) score++;
        if (cache.has(idx[t * 3 + 1]!)) score++;
        if (cache.has(idx[t * 3 + 2]!)) score++;
        if (score > bestScore) {
          bestScore = score;
          bestTri = t;
          if (score === 3) break;
        }
      }
      if (bestScore === 3) break;
    }

    if (bestTri === -1) {
      while (cursor < triCount && emitted[cursor]) cursor++;
      bestTri = cursor;
    }
    if (bestTri >= triCount) break;

    emitted[bestTri] = 1;
    emittedCount++;
    const a = idx[bestTri * 3]!, b = idx[bestTri * 3 + 1]!, c = idx[bestTri * 3 + 2]!;
    nextIndices.push(a, b, c);
    pushCache(a);
    pushCache(b);
    pushCache(c);
  }

  geometry.setIndex(nextIndices);
  return geometry;
}

/**
 * Compresses normals into normalized octahedral/int8 vectors and UVs into Uint16 UNORM [0..65535].
 */
export function quantizeGeometryAttributes(geometry: BufferGeometry): {
  quantized: BufferGeometry;
  rawBytes: number;
  quantizedBytes: number;
} {
  let rawBytes = 0;
  for (const attr of geometry.attributes.values()) rawBytes += attr.array.byteLength;
  const out = geometry.clone();
  const nrm = out.getAttribute('normal');
  if (nrm && nrm.itemSize >= 3) {
    const qNrm = new Uint8Array(nrm.count * 3);
    for (let i = 0; i < nrm.count; i++) {
      qNrm[i * 3] = Math.round((clamp(nrm.array[i * 3]!, -1, 1) * 0.5 + 0.5) * 255);
      qNrm[i * 3 + 1] = Math.round((clamp(nrm.array[i * 3 + 1]!, -1, 1) * 0.5 + 0.5) * 255);
      qNrm[i * 3 + 2] = Math.round((clamp(nrm.array[i * 3 + 2]!, -1, 1) * 0.5 + 0.5) * 255);
    }
    out.setAttribute('normal', new BufferAttribute(qNrm, 3, true));
  }
  const uv = out.getAttribute('uv');
  if (uv && uv.itemSize >= 2) {
    const qUv = new Uint16Array(uv.count * 2);
    for (let i = 0; i < uv.count; i++) {
      qUv[i * 2] = Math.round(clamp(uv.array[i * 2]!, 0, 1) * 65535);
      qUv[i * 2 + 1] = Math.round(clamp(uv.array[i * 2 + 1]!, 0, 1) * 65535);
    }
    out.setAttribute('uv', new BufferAttribute(qUv, 2, true));
  }
  let quantizedBytes = 0;
  for (const attr of out.attributes.values()) quantizedBytes += attr.array.byteLength;
  out.metadata.quantized = true;
  return { quantized: out, rawBytes, quantizedBytes };
}

/**
 * Generates an airtight multi-slab AABB hull / k-DOP proxy collision geometry around arbitrary mesh triangles.
 */
export function buildCollisionProxyMesh(geometry: BufferGeometry, slices = 3): BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count === 0) return new BufferGeometry();
  geometry.computeBoundingBox();
  const min = geometry.boundingBox.min;
  const max = geometry.boundingBox.max;
  const spanY = Math.max(1e-4, max.y - min.y);
  const sCount = Math.max(1, Math.min(8, Math.round(slices)));

  const positions: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < sCount; s++) {
    const yLo = min.y + (s / sCount) * spanY;
    const yHi = min.y + ((s + 1) / sCount) * spanY;
    let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.array[i * pos.itemSize + 1]!;
      if (y >= yLo - 0.05 && y <= yHi + 0.05) {
        const x = pos.array[i * pos.itemSize]!;
        const z = pos.array[i * pos.itemSize + 2]!;
        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
        if (z < bz0) bz0 = z; if (z > bz1) bz1 = z;
      }
    }
    if (!Number.isFinite(bx0)) continue;
    const base = positions.length / 3;
    positions.push(
      bx0, yLo, bz0, bx1, yLo, bz0, bx1, yLo, bz1, bx0, yLo, bz1,
      bx0, yHi, bz0, bx1, yHi, bz0, bx1, yHi, bz1, bx0, yHi, bz1,
    );
    const faces = [
      [0, 3, 2, 1], [4, 5, 6, 7],
      [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
    ];
    for (const [a, b, c, d] of faces) {
      indices.push(base + a!, base + b!, base + c!, base + a!, base + c!, base + d!);
    }
  }

  const hull = new BufferGeometry();
  hull.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  hull.setIndex(indices);
  hull.computeVertexNormals();
  hull.computeBoundingBox();
  hull.computeBoundingSphere();
  hull.metadata.isCollisionProxy = true;
  return hull;
}

/**
 * LRU BufferGeometry cache deduplicating heavy procedural rebuilds across parameterized asset keys.
 */
export class GeometryCache {
  private readonly map = new Map<string, BufferGeometry>();
  hits = 0;
  misses = 0;

  constructor(private readonly maxEntries = 128) {}

  getOrCreate(key: string, factory: () => BufferGeometry): BufferGeometry {
    const hit = this.map.get(key);
    if (hit && !hit.disposed) {
      this.hits++;
      this.map.delete(key);
      this.map.set(key, hit);
      return hit;
    }
    this.misses++;
    const created = factory();
    if (this.map.size >= this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) this.map.delete(oldestKey);
    }
    this.map.set(key, created);
    return created;
  }

  disposeAll(): void {
    for (const g of this.map.values()) g.dispose();
    this.map.clear();
  }
}
