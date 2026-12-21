import { DataTexture } from './Texture2D.js';
import type { UvGeometryLike } from './UvEngineering.js';

export type BakeMapKind =
  | 'tangentNormal'
  | 'objectNormal'
  | 'position'
  | 'height'
  | 'ao'
  | 'bentNormal'
  | 'curvature'
  | 'thickness'
  | 'idMap'
  | 'roughness'
  | 'metallic'
  | 'diffuse';

export interface HighToLowBakeOptions {
  readonly size?: number;
  readonly cageOffset?: number;
  readonly maxRayDistance?: number;
  readonly supersample?: 1 | 2;
  readonly paddingPixels?: number;
  readonly aoRays?: number;
  readonly defaultRoughness?: number;
  readonly defaultMetalness?: number;
  readonly defaultColorHex?: number;
  readonly includeMaps?: readonly BakeMapKind[];
}

export interface BakeDiagnosticReport {
  readonly width: number;
  readonly height: number;
  readonly coveredTexels: number;
  readonly coverageRatio: number;
  readonly rayHitCount: number;
  readonly rayMissCount: number;
  readonly skewedTexelCount: number;
  readonly paddingPasses: number;
  readonly warnings: readonly string[];
}

export interface BakedHighToLowResult {
  readonly maps: Partial<Record<BakeMapKind, DataTexture>>;
  readonly diagnostics: BakeDiagnosticReport;
  dispose(): void;
}

interface HighTriData {
  ax: number; ay: number; az: number;
  bx: number; by: number; bz: number;
  cx: number; cy: number; cz: number;
  nx: number; ny: number; nz: number;
  idHash: number;
}

function intersectRayTri(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  tri: HighTriData,
): { t: number; u: number; v: number } | null {
  const e1x = tri.bx - tri.ax, e1y = tri.by - tri.ay, e1z = tri.bz - tri.az;
  const e2x = tri.cx - tri.ax, e2y = tri.cy - tri.ay, e2z = tri.cz - tri.az;
  const px = dy * e2z - dz * e2y;
  const py = dz * e2x - dx * e2z;
  const pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-8) return null;
  const invDet = 1 / det;
  const tx = ox - tri.ax, ty = oy - tri.ay, tz = oz - tri.az;
  const u = (tx * px + ty * py + tz * pz) * invDet;
  if (u < -1e-4 || u > 1 + 1e-4) return null;
  const qx = ty * e1z - tz * e1y;
  const qy = tz * e1x - tx * e1z;
  const qz = tx * e1y - ty * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * invDet;
  if (v < -1e-4 || u + v > 1 + 1e-4) return null;
  const dist = (e2x * qx + e2y * qy + e2z * qz) * invDet;
  return dist >= 0 ? { t: dist, u, v } : null;
}

function dilateRgbaPadding(pixels: Uint8Array, mask: Uint8Array, w: number, h: number, passes: number): void {
  const curMask = new Uint8Array(mask);
  const nextMask = new Uint8Array(mask);
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (let p = 0; p < passes; p++) {
    let any = false;
    nextMask.set(curMask);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (curMask[i]) continue;
        let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
        for (const [dx, dy] of dirs) {
          const nx = x + dx!, ny = y + dy!;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = ny * w + nx;
          if (!curMask[ni]) continue;
          rSum += pixels[ni * 4]!;
          gSum += pixels[ni * 4 + 1]!;
          bSum += pixels[ni * 4 + 2]!;
          cnt++;
        }
        if (cnt > 0) {
          pixels[i * 4] = Math.round(rSum / cnt);
          pixels[i * 4 + 1] = Math.round(gSum / cnt);
          pixels[i * 4 + 2] = Math.round(bSum / cnt);
          pixels[i * 4 + 3] = 255;
          nextMask[i] = 1;
          any = true;
        }
      }
    }
    curMask.set(nextMask);
    if (!any) break;
  }
}

function hashColorBytes(idHash: number): readonly [number, number, number] {
  const h = (Math.imul(idHash + 1, 2654435761) >>> 0);
  return [64 + (h & 0xbf), 64 + ((h >> 8) & 0xbf), 64 + ((h >> 16) & 0xbf)];
}

/**
 * Genuine 3D high-poly to low-poly cage-based raycast texture baker generating tangent/object
 * normals, height, world position, hemisphere AO, bent normal, curvature, thickness, ID,
 * and PBR scalar channels with SSAA supersampling, dilation padding, and defect diagnostics.
 */
export function bakeHighToLowMaps(
  highPoly: UvGeometryLike,
  lowPoly: UvGeometryLike,
  options: HighToLowBakeOptions = {},
): BakedHighToLowResult {
  const outSize = Math.max(16, Math.min(1024, Math.round(options.size ?? 128)));
  const ss = options.supersample === 2 ? 2 : 1;
  const workSize = outSize * ss;
  const cageOffset = options.cageOffset ?? 0.35;
  const maxRayDist = options.maxRayDistance ?? 0.9;
  const paddingPasses = Math.max(0, Math.min(16, Math.round(options.paddingPixels ?? 6)));
  const aoRays = Math.max(0, Math.min(16, Math.round(options.aoRays ?? 8)));
  const include = new Set<BakeMapKind>(
    options.includeMaps ?? [
      'tangentNormal',
      'objectNormal',
      'position',
      'height',
      'ao',
      'bentNormal',
      'curvature',
      'thickness',
      'idMap',
      'roughness',
      'metallic',
      'diffuse',
    ],
  );

  const hpPos = highPoly.getAttribute('position');
  const lpPos = lowPoly.getAttribute('position');
  const lpUv = lowPoly.getAttribute('uv');
  const lpNorm = lowPoly.getAttribute('normal');
  const lpTan = lowPoly.getAttribute('tangent');
  if (!hpPos || !lpPos || !lpUv) {
    throw new Error('bakeHighToLowMaps requires position on highPoly and position+uv on lowPoly.');
  }

  // Extract high-poly triangles & compute bounding box
  const hpIdx = highPoly.index;
  const hpTriCount = hpIdx ? Math.floor(hpIdx.length / 3) : Math.floor(hpPos.count / 3);
  const highTris: HighTriData[] = [];
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

  for (let t = 0; t < hpTriCount; t++) {
    const i0 = hpIdx ? hpIdx[t * 3]! : t * 3;
    const i1 = hpIdx ? hpIdx[t * 3 + 1]! : t * 3 + 1;
    const i2 = hpIdx ? hpIdx[t * 3 + 2]! : t * 3 + 2;
    const ax = hpPos.array[i0 * hpPos.itemSize]!, ay = hpPos.array[i0 * hpPos.itemSize + 1]!, az = hpPos.array[i0 * hpPos.itemSize + 2]!;
    const bx = hpPos.array[i1 * hpPos.itemSize]!, by = hpPos.array[i1 * hpPos.itemSize + 1]!, bz = hpPos.array[i1 * hpPos.itemSize + 2]!;
    const cx = hpPos.array[i2 * hpPos.itemSize]!, cy = hpPos.array[i2 * hpPos.itemSize + 1]!, cz = hpPos.array[i2 * hpPos.itemSize + 2]!;
    minX = Math.min(minX, ax, bx, cx); minY = Math.min(minY, ay, by, cy); minZ = Math.min(minZ, az, bz, cz);
    maxX = Math.max(maxX, ax, bx, cx); maxY = Math.max(maxY, ay, by, cy); maxZ = Math.max(maxZ, az, bz, cz);
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const len = Math.hypot(nx, ny, nz) || 1;
    // Cluster ID bucket by quantized face normal orientation for clean hard-surface part ID masks
    const idHash = (Math.round((nx / len) * 2 + 2) * 25 + Math.round((ny / len) * 2 + 2) * 5 + Math.round((nz / len) * 2 + 2));
    highTris.push({ ax, ay, az, bx, by, bz, cx, cy, cz, nx: nx / len, ny: ny / len, nz: nz / len, idHash });
  }
  const spanX = Math.max(1e-4, maxX - minX);
  const spanY = Math.max(1e-4, maxY - minY);
  const spanZ = Math.max(1e-4, maxZ - minZ);

  // Uniform 8x8x8 spatial hash accelerating ray/triangle checks cleanly
  const gridDim = 8;
  const buckets = Array.from({ length: gridDim * gridDim * gridDim }, () => [] as number[]);
  for (let ti = 0; ti < highTris.length; ti++) {
    const t = highTris[ti]!;
    const tx0 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.min(t.ax, t.bx, t.cx) - minX) / spanX) * gridDim)));
    const tx1 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.max(t.ax, t.bx, t.cx) - minX) / spanX) * gridDim)));
    const ty0 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.min(t.ay, t.by, t.cy) - minY) / spanY) * gridDim)));
    const ty1 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.max(t.ay, t.by, t.cy) - minY) / spanY) * gridDim)));
    const tz0 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.min(t.az, t.bz, t.cz) - minZ) / spanZ) * gridDim)));
    const tz1 = Math.max(0, Math.min(gridDim - 1, Math.floor(((Math.max(t.az, t.bz, t.cz) - minZ) / spanZ) * gridDim)));
    for (let z = tz0; z <= tz1; z++) {
      for (let y = ty0; y <= ty1; y++) {
        for (let x = tx0; x <= tx1; x++) {
          buckets[(z * gridDim + y) * gridDim + x]!.push(ti);
        }
      }
    }
  }

  const traceHighPoly = (
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    maxDist: number,
  ): { dist: number; hx: number; hy: number; hz: number; tri: HighTriData } | null => {
    let bestT = maxDist;
    let bestTri: HighTriData | null = null;
    // Traverse highTris via candidate cells touched by ray segment [0..maxDist]
    const seen = new Uint8Array(highTris.length);
    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const st = (s / steps) * maxDist;
      const sx = ox + dx * st, sy = oy + dy * st, sz = oz + dz * st;
      const gx = Math.max(0, Math.min(gridDim - 1, Math.floor(((sx - minX) / spanX) * gridDim)));
      const gy = Math.max(0, Math.min(gridDim - 1, Math.floor(((sy - minY) / spanY) * gridDim)));
      const gz = Math.max(0, Math.min(gridDim - 1, Math.floor(((sz - minZ) / spanZ) * gridDim)));
      for (const ti of buckets[(gz * gridDim + gy) * gridDim + gx]!) {
        if (seen[ti]) continue;
        seen[ti] = 1;
        const tri = highTris[ti]!;
        const res = intersectRayTri(ox, oy, oz, dx, dy, dz, tri);
        if (res && res.t < bestT) {
          bestT = res.t;
          bestTri = tri;
        }
      }
    }
    if (!bestTri) return null;
    return { dist: bestT, hx: ox + dx * bestT, hy: oy + dy * bestT, hz: oz + dz * bestT, tri: bestTri };
  };

  // Precompute deterministic cosine-weighted hemisphere directions for AO + Bent Normal
  const aoDirs: Array<[number, number, number]> = [];
  for (let i = 0; i < aoRays; i++) {
    const phi = (i * 2.3999632) % (Math.PI * 2);
    const cosTheta = 0.25 + (0.7 * (i + 0.5)) / Math.max(1, aoRays);
    const sinTheta = Math.sqrt(Math.max(0, 1 - cosTheta * cosTheta));
    aoDirs.push([Math.cos(phi) * sinTheta, Math.sin(phi) * sinTheta, cosTheta]);
  }

  const totalWork = workSize * workSize;
  const coveredMask = new Uint8Array(totalWork);
  const buffers = new Map<BakeMapKind, Uint8Array>();
  for (const kind of include) buffers.set(kind, new Uint8Array(totalWork * 4));

  const lpIdx = lowPoly.index;
  const lpTriCount = lpIdx ? Math.floor(lpIdx.length / 3) : Math.floor(lpPos.count / 3);

  let coveredTexels = 0;
  let rayHitCount = 0;
  let rayMissCount = 0;
  let skewedTexelCount = 0;

  const baseHex = options.defaultColorHex ?? 0xb8c0cc;
  const defR = (baseHex >> 16) & 255;
  const defG = (baseHex >> 8) & 255;
  const defB = baseHex & 255;
  const defRoughByte = Math.round(Math.max(0, Math.min(1, options.defaultRoughness ?? 0.45)) * 255);
  const defMetalByte = Math.round(Math.max(0, Math.min(1, options.defaultMetalness ?? 0.15)) * 255);

  for (let t = 0; t < lpTriCount; t++) {
    const i0 = lpIdx ? lpIdx[t * 3]! : t * 3;
    const i1 = lpIdx ? lpIdx[t * 3 + 1]! : t * 3 + 1;
    const i2 = lpIdx ? lpIdx[t * 3 + 2]! : t * 3 + 2;

    const u0 = lpUv.array[i0 * lpUv.itemSize]! * (workSize - 1);
    const v0 = lpUv.array[i0 * lpUv.itemSize + 1]! * (workSize - 1);
    const u1 = lpUv.array[i1 * lpUv.itemSize]! * (workSize - 1);
    const v1 = lpUv.array[i1 * lpUv.itemSize + 1]! * (workSize - 1);
    const u2 = lpUv.array[i2 * lpUv.itemSize]! * (workSize - 1);
    const v2 = lpUv.array[i2 * lpUv.itemSize + 1]! * (workSize - 1);

    const minPx = Math.max(0, Math.floor(Math.min(u0, u1, u2)));
    const maxPx = Math.min(workSize - 1, Math.ceil(Math.max(u0, u1, u2)));
    const minPy = Math.max(0, Math.floor(Math.min(v0, v1, v2)));
    const maxPy = Math.min(workSize - 1, Math.ceil(Math.max(v0, v1, v2)));
    const denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
    if (Math.abs(denom) < 1e-6) continue;

    // Fallback flat face normal if lowPoly omitted vertex normals
    const p0x = lpPos.array[i0 * lpPos.itemSize]!, p0y = lpPos.array[i0 * lpPos.itemSize + 1]!, p0z = lpPos.array[i0 * lpPos.itemSize + 2]!;
    const p1x = lpPos.array[i1 * lpPos.itemSize]!, p1y = lpPos.array[i1 * lpPos.itemSize + 1]!, p1z = lpPos.array[i1 * lpPos.itemSize + 2]!;
    const p2x = lpPos.array[i2 * lpPos.itemSize]!, p2y = lpPos.array[i2 * lpPos.itemSize + 1]!, p2z = lpPos.array[i2 * lpPos.itemSize + 2]!;
    const fnx = (p1y - p0y) * (p2z - p0z) - (p1z - p0z) * (p2y - p0y);
    const fny = (p1z - p0z) * (p2x - p0x) - (p1x - p0x) * (p2z - p0z);
    const fnz = (p1x - p0x) * (p2y - p0y) - (p1y - p0y) * (p2x - p0x);
    const fnLen = Math.hypot(fnx, fny, fnz) || 1;

    for (let py = minPy; py <= maxPy; py++) {
      for (let px = minPx; px <= maxPx; px++) {
        const w0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / denom;
        const w1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / denom;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

        const pixIdx = py * workSize + px;
        if (!coveredMask[pixIdx]) coveredTexels++;
        coveredMask[pixIdx] = 1;

        const lx = p0x * w0 + p1x * w1 + p2x * w2;
        const ly = p0y * w0 + p1y * w1 + p2y * w2;
        const lz = p0z * w0 + p1z * w1 + p2z * w2;

        let nx = lpNorm ? lpNorm.array[i0 * lpNorm.itemSize]! * w0 + lpNorm.array[i1 * lpNorm.itemSize]! * w1 + lpNorm.array[i2 * lpNorm.itemSize]! * w2 : fnx / fnLen;
        let ny = lpNorm ? lpNorm.array[i0 * lpNorm.itemSize + 1]! * w0 + lpNorm.array[i1 * lpNorm.itemSize + 1]! * w1 + lpNorm.array[i2 * lpNorm.itemSize + 1]! * w2 : fny / fnLen;
        let nz = lpNorm ? lpNorm.array[i0 * lpNorm.itemSize + 2]! * w0 + lpNorm.array[i1 * lpNorm.itemSize + 2]! * w1 + lpNorm.array[i2 * lpNorm.itemSize + 2]! * w2 : fnz / fnLen;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen; ny /= nLen; nz /= nLen;

        // Tangent frame (gram-schmidt against N)
        let tx = lpTan ? lpTan.array[i0 * lpTan.itemSize]! * w0 + lpTan.array[i1 * lpTan.itemSize]! * w1 + lpTan.array[i2 * lpTan.itemSize]! * w2 : (Math.abs(ny) < 0.9 ? 1 : 0);
        let ty = lpTan ? lpTan.array[i0 * lpTan.itemSize + 1]! * w0 + lpTan.array[i1 * lpTan.itemSize + 1]! * w1 + lpTan.array[i2 * lpTan.itemSize + 1]! * w2 : 0;
        let tz = lpTan ? lpTan.array[i0 * lpTan.itemSize + 2]! * w0 + lpTan.array[i1 * lpTan.itemSize + 2]! * w1 + lpTan.array[i2 * lpTan.itemSize + 2]! * w2 : (Math.abs(ny) < 0.9 ? 0 : 1);
        const dotTN = tx * nx + ty * ny + tz * nz;
        tx -= nx * dotTN; ty -= ny * dotTN; tz -= nz * dotTN;
        const tLen = Math.hypot(tx, ty, tz) || 1;
        tx /= tLen; ty /= tLen; tz /= tLen;
        const tw = lpTan ? (lpTan.array[i0 * 4 + 3] ?? 1) : 1;
        const bx = (ny * tz - nz * ty) * tw;
        const by = (nz * tx - nx * tz) * tw;
        const bz = (nx * ty - ny * tx) * tw;

        const rayOrigX = lx + nx * cageOffset;
        const rayOrigY = ly + ny * cageOffset;
        const rayOrigZ = lz + nz * cageOffset;
        const hit = traceHighPoly(rayOrigX, rayOrigY, rayOrigZ, -nx, -ny, -nz, maxRayDist + cageOffset);

        let objNx = nx, objNy = ny, objNz = nz;
        let hx = lx, hy = ly, hz = lz;
        let signedHeight = 0.5;
        let idRgb: readonly [number, number, number] = [140, 140, 140];

        if (hit) {
          rayHitCount++;
          objNx = hit.tri.nx; objNy = hit.tri.ny; objNz = hit.tri.nz;
          hx = hit.hx; hy = hit.hy; hz = hit.hz;
          signedHeight = Math.max(0, Math.min(1, 0.5 + (cageOffset - hit.dist) / Math.max(0.05, maxRayDist)));
          idRgb = hashColorBytes(hit.tri.idHash);
          if (objNx * nx + objNy * ny + objNz * nz < 0.2) skewedTexelCount++;
        } else {
          rayMissCount++;
        }

        const p4 = pixIdx * 4;
        const objBuf = buffers.get('objectNormal');
        if (objBuf) {
          objBuf[p4] = Math.round((objNx * 0.5 + 0.5) * 255);
          objBuf[p4 + 1] = Math.round((objNy * 0.5 + 0.5) * 255);
          objBuf[p4 + 2] = Math.round((objNz * 0.5 + 0.5) * 255);
          objBuf[p4 + 3] = 255;
        }
        const tanBuf = buffers.get('tangentNormal');
        if (tanBuf) {
          const tnx = objNx * tx + objNy * ty + objNz * tz;
          const tny = objNx * bx + objNy * by + objNz * bz;
          const tnz = Math.max(0.05, objNx * nx + objNy * ny + objNz * nz);
          const tl = Math.hypot(tnx, tny, tnz) || 1;
          tanBuf[p4] = Math.round(((tnx / tl) * 0.5 + 0.5) * 255);
          tanBuf[p4 + 1] = Math.round(((tny / tl) * 0.5 + 0.5) * 255);
          tanBuf[p4 + 2] = Math.round(((tnz / tl) * 0.5 + 0.5) * 255);
          tanBuf[p4 + 3] = 255;
        }
        const posBuf = buffers.get('position');
        if (posBuf) {
          posBuf[p4] = Math.round(Math.max(0, Math.min(1, (hx - minX) / spanX)) * 255);
          posBuf[p4 + 1] = Math.round(Math.max(0, Math.min(1, (hy - minY) / spanY)) * 255);
          posBuf[p4 + 2] = Math.round(Math.max(0, Math.min(1, (hz - minZ) / spanZ)) * 255);
          posBuf[p4 + 3] = 255;
        }
        const hBuf = buffers.get('height');
        if (hBuf) {
          const hb = Math.round(signedHeight * 255);
          hBuf[p4] = hBuf[p4 + 1] = hBuf[p4 + 2] = hb; hBuf[p4 + 3] = 255;
        }
        const idBuf = buffers.get('idMap');
        if (idBuf) {
          idBuf[p4] = idRgb[0]; idBuf[p4 + 1] = idRgb[1]; idBuf[p4 + 2] = idRgb[2]; idBuf[p4 + 3] = 255;
        }
        if (buffers.has('ao') || buffers.has('bentNormal')) {
          let openCount = 0;
          let bnx = 0, bny = 0, bnz = 0;
          for (const [ax, ay, az] of aoDirs) {
            const wx = tx * ax + bx * ay + objNx * az;
            const wy = ty * ax + by * ay + objNy * az;
            const wz = tz * ax + bz * ay + objNz * az;
            const occ = traceHighPoly(hx + objNx * 0.015, hy + objNy * 0.015, hz + objNz * 0.015, wx, wy, wz, maxRayDist * 0.65);
            if (!occ) {
              openCount++;
              bnx += wx; bny += wy; bnz += wz;
            }
          }
          const aoVal = aoDirs.length > 0 ? openCount / aoDirs.length : 1;
          const aoBuf = buffers.get('ao');
          if (aoBuf) {
            const ab = Math.round(aoVal * 255);
            aoBuf[p4] = aoBuf[p4 + 1] = aoBuf[p4 + 2] = ab; aoBuf[p4 + 3] = 255;
          }
          const bnBuf = buffers.get('bentNormal');
          if (bnBuf) {
            const bl = Math.hypot(bnx, bny, bnz) || 1;
            const fx = openCount > 0 ? bnx / bl : objNx;
            const fy = openCount > 0 ? bny / bl : objNy;
            const fz = openCount > 0 ? bnz / bl : objNz;
            bnBuf[p4] = Math.round((fx * 0.5 + 0.5) * 255);
            bnBuf[p4 + 1] = Math.round((fy * 0.5 + 0.5) * 255);
            bnBuf[p4 + 2] = Math.round((fz * 0.5 + 0.5) * 255);
            bnBuf[p4 + 3] = 255;
          }
        }
        const thickBuf = buffers.get('thickness');
        if (thickBuf) {
          const innerHit = traceHighPoly(hx - objNx * 0.015, hy - objNy * 0.015, hz - objNz * 0.015, -objNx, -objNy, -objNz, maxRayDist * 1.5);
          const tv = innerHit ? Math.max(0, Math.min(1, innerHit.dist / Math.max(0.1, maxRayDist * 1.5))) : 1;
          const tb = Math.round(tv * 255);
          thickBuf[p4] = thickBuf[p4 + 1] = thickBuf[p4 + 2] = tb; thickBuf[p4 + 3] = 255;
        }
        const curvBuf = buffers.get('curvature');
        if (curvBuf) {
          const align = objNx * nx + objNy * ny + objNz * nz;
          const cv = Math.round(Math.max(0, Math.min(1, 0.5 + (1 - align) * 0.9)) * 255);
          curvBuf[p4] = curvBuf[p4 + 1] = curvBuf[p4 + 2] = cv; curvBuf[p4 + 3] = 255;
        }
        const rghBuf = buffers.get('roughness');
        if (rghBuf) {
          rghBuf[p4] = rghBuf[p4 + 1] = rghBuf[p4 + 2] = defRoughByte; rghBuf[p4 + 3] = 255;
        }
        const metBuf = buffers.get('metallic');
        if (metBuf) {
          metBuf[p4] = metBuf[p4 + 1] = metBuf[p4 + 2] = defMetalByte; metBuf[p4 + 3] = 255;
        }
        const diffBuf = buffers.get('diffuse');
        if (diffBuf) {
          diffBuf[p4] = defR; diffBuf[p4 + 1] = defG; diffBuf[p4 + 2] = defB; diffBuf[p4 + 3] = 255;
        }
      }
    }
  }

  // Dilate & optional 2x -> 1x supersample box filter -> DataTexture creation
  const maps: Partial<Record<BakeMapKind, DataTexture>> = {};
  for (const [kind, px] of buffers.entries()) {
    if (paddingPasses > 0) dilateRgbaPadding(px, coveredMask, workSize, workSize, paddingPasses);
    let finalPx = px;
    if (ss === 2) {
      finalPx = new Uint8Array(outSize * outSize * 4);
      for (let y = 0; y < outSize; y++) {
        for (let x = 0; x < outSize; x++) {
          const sx = x * 2, sy = y * 2;
          const i0 = (sy * workSize + sx) * 4;
          const i1 = (sy * workSize + sx + 1) * 4;
          const i2 = ((sy + 1) * workSize + sx) * 4;
          const i3 = ((sy + 1) * workSize + sx + 1) * 4;
          const dst = (y * outSize + x) * 4;
          for (let c = 0; c < 4; c++) {
            finalPx[dst + c] = Math.round((px[i0 + c]! + px[i1 + c]! + px[i2 + c]! + px[i3 + c]!) * 0.25);
          }
        }
      }
    }
    const colorSpace = kind === 'diffuse' ? 'srgb' : 'linear';
    maps[kind] = new DataTexture(outSize, outSize, finalPx, {
      colorSpace,
      wrapS: 'repeat',
      wrapT: 'repeat',
      generateMipmaps: true,
    });
  }

  const coverageRatio = coveredTexels / Math.max(1, totalWork);
  const warnings: string[] = [];
  if (rayMissCount > rayHitCount * 0.35 && coveredTexels > 0) {
    warnings.push(`High cage ray miss count (${rayMissCount}/${rayHitCount + rayMissCount}); increase cageOffset or maxRayDistance.`);
  }
  if (skewedTexelCount > rayHitCount * 0.25 && rayHitCount > 0) {
    warnings.push(`Significant normal skewing detected on ${skewedTexelCount} texels.`);
  }
  if (coverageRatio < 0.15) {
    warnings.push('Low UV coverage across atlas; repack UV islands before baking.');
  }

  return {
    maps,
    diagnostics: {
      width: outSize,
      height: outSize,
      coveredTexels,
      coverageRatio: Number(coverageRatio.toFixed(4)),
      rayHitCount,
      rayMissCount,
      skewedTexelCount,
      paddingPasses,
      warnings,
    },
    dispose() {
      for (const tex of Object.values(maps)) tex?.dispose();
    },
  };
}

export interface BatchBakeJob {
  readonly id: string;
  readonly highPoly: UvGeometryLike;
  readonly lowPoly: UvGeometryLike;
  readonly options?: HighToLowBakeOptions;
}

export function bakeBatchHighToLowMaps(jobs: readonly BatchBakeJob[]): Map<string, BakedHighToLowResult> {
  const out = new Map<string, BakedHighToLowResult>();
  for (const job of jobs) {
    out.set(job.id, bakeHighToLowMaps(job.highPoly, job.lowPoly, job.options));
  }
  return out;
}
