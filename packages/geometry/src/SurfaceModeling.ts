import { Vector3 } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';

export interface LatheProfilePoint {
  radius: number;
  y: number;
}

/**
 * Evaluate a 3D cubic Bezier curve at parameter `t` in `[0, 1]`.
 */
export function evaluateCubicBezier3D(
  p0: Vector3,
  p1: Vector3,
  p2: Vector3,
  p3: Vector3,
  t: number,
  out = new Vector3(),
): Vector3 {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;

  out.set(
    uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    uuu * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + ttt * p3.z,
  );
  return out;
}

/**
 * Evaluate a 3D Catmull-Rom spline segment between `p1` and `p2` at `t` in `[0, 1]`.
 */
export function evaluateCatmullRom3D(
  p0: Vector3,
  p1: Vector3,
  p2: Vector3,
  p3: Vector3,
  t: number,
  out = new Vector3(),
): Vector3 {
  const t2 = t * t;
  const t3 = t2 * t;
  const evalAxis = (a: number, b: number, c: number, d: number): number =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t2 +
      (-a + 3 * b - 3 * c + d) * t3);

  out.set(
    evalAxis(p0.x, p1.x, p2.x, p3.x),
    evalAxis(p0.y, p1.y, p2.y, p3.y),
    evalAxis(p0.z, p1.z, p2.z, p3.z),
  );
  return out;
}

/**
 * Revolve a 2D `(radius, y)` profile around the Y axis to create a smooth
 * hollow or closed 3D BufferGeometry (e.g. hollow tire sidewalls, rim barrels, exhaust tips).
 */
export function createLatheProfileGeometry(
  profile: readonly LatheProfilePoint[],
  radialSegments = 24,
  phiLength = Math.PI * 2,
): BufferGeometry {
  if (profile.length < 2) {
    throw new RangeError('createLatheProfileGeometry requires at least 2 profile points.');
  }
  const segs = Math.max(3, Math.floor(radialSegments));
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= segs; s++) {
    const u = s / segs;
    const phi = u * phiLength;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let p = 0; p < profile.length; p++) {
      const pt = profile[p]!;
      positions.push(pt.radius * sinPhi, pt.y, pt.radius * cosPhi);
      uvs.push(u, p / (profile.length - 1));
    }
  }

  const stride = profile.length;
  for (let s = 0; s < segs; s++) {
    for (let p = 0; p < stride - 1; p++) {
      const a = s * stride + p;
      const b = (s + 1) * stride + p;
      const c = (s + 1) * stride + (p + 1);
      const d = s * stride + (p + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface BezierSurfaceSample {
  position: Vector3;
  normal: Vector3;
}

function bernstein4(t: number): readonly [number, number, number, number] {
  const u = 1 - t;
  return [u * u * u, 3 * t * u * u, 3 * t * t * u, t * t * t];
}

function bernsteinDeriv4(t: number): readonly [number, number, number, number] {
  const u = 1 - t;
  return [-3 * u * u, 3 * u * u - 6 * t * u, 6 * t * u - 3 * t * t, 3 * t * t];
}

/**
 * Evaluate a 4x4 control-point bicubic Bezier surface patch and its analytic surface normal at `(u, v)`.
 */
export function evaluateBicubicBezierPatch(
  controlGrid4x4: readonly (readonly Vector3[])[],
  u: number,
  v: number,
): BezierSurfaceSample {
  if (controlGrid4x4.length !== 4 || controlGrid4x4.some((row) => row.length !== 4)) {
    throw new RangeError('evaluateBicubicBezierPatch requires a 4x4 grid of Vector3 control points.');
  }
  const bu = bernstein4(u);
  const bv = bernstein4(v);
  const dbu = bernsteinDeriv4(u);
  const dbv = bernsteinDeriv4(v);

  const pos = new Vector3();
  const dU = new Vector3();
  const dV = new Vector3();

  for (let i = 0; i < 4; i++) {
    const row = controlGrid4x4[i]!;
    const bui = bu[i]!;
    const dbui = dbu[i]!;
    for (let j = 0; j < 4; j++) {
      const pt = row[j]!;
      const bvj = bv[j]!;
      const dbvj = dbv[j]!;

      const w = bui * bvj;
      pos.x += pt.x * w;
      pos.y += pt.y * w;
      pos.z += pt.z * w;

      const wu = dbui * bvj;
      dU.x += pt.x * wu;
      dU.y += pt.y * wu;
      dU.z += pt.z * wu;

      const wv = bui * dbvj;
      dV.x += pt.x * wv;
      dV.y += pt.y * wv;
      dV.z += pt.z * wv;
    }
  }

  const normal = dV.cross(dU);
  if (normal.lengthSquared() < 1e-10) normal.set(0, 1, 0);
  else normal.normalize();

  return { position: pos, normal };
}

/**
 * Tessellate a smooth 4x4 bicubic Bezier automotive body panel (hood, roof, fender, spoiler)
 * with analytic smooth normals and normalized `[0, 1]` UV coordinates.
 */
export function createBezierSurfaceGeometry(
  controlGrid4x4: readonly (readonly Vector3[])[],
  uSegments = 16,
  vSegments = 16,
): BufferGeometry {
  const segU = Math.max(2, Math.floor(uSegments));
  const segV = Math.max(2, Math.floor(vSegments));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV;
    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const sample = evaluateBicubicBezierPatch(controlGrid4x4, u, v);
      positions.push(sample.position.x, sample.position.y, sample.position.z);
      normals.push(sample.normal.x, sample.normal.y, sample.normal.z);
      uvs.push(u, v);
    }
  }

  const stride = segU + 1;
  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * stride + iu;
      const b = (iv + 1) * stride + iu;
      const c = (iv + 1) * stride + (iu + 1);
      const d = iv * stride + (iu + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 1-to-4 midpoint triangle subdivision with optional Loop-style neighbor relaxation
 * for refining coarse hull meshes into smooth Class-A automotive surfaces.
 */
export function subdivideSurfaceGeometry(
  geometry: BufferGeometry,
  iterations = 1,
  smoothFactor = 0.25,
): BufferGeometry {
  let current = geometry.clone();
  const steps = Math.max(1, Math.min(4, Math.floor(iterations)));

  for (let step = 0; step < steps; step++) {
    const posAttr = current.getAttribute('position');
    if (!posAttr || posAttr.itemSize < 3) break;
    const uvAttr = current.getAttribute('uv');
    const srcPos = posAttr.array;
    const index = current.index;
    const triCount = index ? Math.floor(index.length / 3) : Math.floor(posAttr.count / 3);

    const newPositions: number[] = Array.from(srcPos);
    const newUvs: number[] = uvAttr ? Array.from(uvAttr.array) : [];
    const midpointCache = new Map<string, number>();
    const newIndices: number[] = [];

    // Accumulate neighbor averages for smoothing original vertices
    const neighborSum = new Float32Array(posAttr.count * 3);
    const neighborCount = new Uint32Array(posAttr.count);

    const getMidpoint = (i0: number, i1: number): number => {
      const lo = Math.min(i0, i1);
      const hi = Math.max(i0, i1);
      const key = `${lo}:${hi}`;
      const existing = midpointCache.get(key);
      if (existing !== undefined) return existing;

      const idx = newPositions.length / 3;
      const x0 = srcPos[i0 * 3] ?? 0;
      const y0 = srcPos[i0 * 3 + 1] ?? 0;
      const z0 = srcPos[i0 * 3 + 2] ?? 0;
      const x1 = srcPos[i1 * 3] ?? 0;
      const y1 = srcPos[i1 * 3 + 1] ?? 0;
      const z1 = srcPos[i1 * 3 + 2] ?? 0;
      newPositions.push((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);

      if (uvAttr) {
        const u0 = uvAttr.array[i0 * 2] ?? 0;
        const v0 = uvAttr.array[i0 * 2 + 1] ?? 0;
        const u1 = uvAttr.array[i1 * 2] ?? 0;
        const v1 = uvAttr.array[i1 * 2 + 1] ?? 0;
        newUvs.push((u0 + u1) * 0.5, (v0 + v1) * 0.5);
      }

      midpointCache.set(key, idx);
      return idx;
    };

    const accumulateNeighbor = (v: number, n: number): void => {
      neighborSum[v * 3] = (neighborSum[v * 3] ?? 0) + (srcPos[n * 3] ?? 0);
      neighborSum[v * 3 + 1] = (neighborSum[v * 3 + 1] ?? 0) + (srcPos[n * 3 + 1] ?? 0);
      neighborSum[v * 3 + 2] = (neighborSum[v * 3 + 2] ?? 0) + (srcPos[n * 3 + 2] ?? 0);
      neighborCount[v] = (neighborCount[v] ?? 0) + 1;
    };

    for (let t = 0; t < triCount; t++) {
      const a = index ? (index[t * 3] ?? 0) : t * 3;
      const b = index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1;
      const c = index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2;

      accumulateNeighbor(a, b);
      accumulateNeighbor(a, c);
      accumulateNeighbor(b, a);
      accumulateNeighbor(b, c);
      accumulateNeighbor(c, a);
      accumulateNeighbor(c, b);

      const ab = getMidpoint(a, b);
      const bc = getMidpoint(b, c);
      const ca = getMidpoint(c, a);

      newIndices.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }

    if (smoothFactor > 0) {
      const s = Math.max(0, Math.min(0.6, smoothFactor));
      for (let v = 0; v < posAttr.count; v++) {
        const cnt = neighborCount[v] ?? 0;
        if (cnt === 0) continue;
        const ox = newPositions[v * 3] ?? 0;
        const oy = newPositions[v * 3 + 1] ?? 0;
        const oz = newPositions[v * 3 + 2] ?? 0;
        const ax = (neighborSum[v * 3] ?? 0) / cnt;
        const ay = (neighborSum[v * 3 + 1] ?? 0) / cnt;
        const az = (neighborSum[v * 3 + 2] ?? 0) / cnt;
        newPositions[v * 3] = ox + (ax - ox) * s;
        newPositions[v * 3 + 1] = oy + (ay - oy) * s;
        newPositions[v * 3 + 2] = oz + (az - oz) * s;
      }
    }

    const nextGeo = new BufferGeometry();
    nextGeo.setAttribute('position', new BufferAttribute(new Float32Array(newPositions), 3));
    if (newUvs.length > 0) {
      nextGeo.setAttribute('uv', new BufferAttribute(new Float32Array(newUvs), 2));
    }
    nextGeo.setIndex(newIndices);
    nextGeo.computeVertexNormals();
    nextGeo.computeBoundingBox();
    nextGeo.computeBoundingSphere();
    current.dispose();
    current = nextGeo;
  }

  return current;
}

export interface ExtrudeBevelPoint2D {
  x: number;
  y: number;
}

/**
 * Extrude a closed 2D polygon contour along Z with chamfered front and rear bevels
 * for automotive brake calipers, grille frames, spoiler endplates, and louvers.
 */
export function createExtrudedBevelGeometry(
  contour: readonly ExtrudeBevelPoint2D[],
  depth = 0.1,
  bevelSize = 0.015,
): BufferGeometry {
  if (contour.length < 3) {
    throw new RangeError('createExtrudedBevelGeometry requires at least 3 contour points.');
  }
  const n = contour.length;
  let cx = 0;
  let cy = 0;
  for (const pt of contour) {
    cx += pt.x;
    cy += pt.y;
  }
  cx /= n;
  cy /= n;

  const halfD = Math.max(0.005, depth * 0.5);
  const b = Math.max(0, Math.min(halfD * 0.45, bevelSize));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushRing = (z: number, insetScale: number, vCoord: number): number => {
    const startIdx = positions.length / 3;
    for (let i = 0; i < n; i++) {
      const pt = contour[i]!;
      const px = cx + (pt.x - cx) * insetScale;
      const py = cy + (pt.y - cy) * insetScale;
      positions.push(px, py, z);
      uvs.push(i / n, vCoord);
    }
    return startIdx;
  };

  const bevelInset = 0.88;
  const rBackCap = pushRing(-halfD, bevelInset, 0);
  const rBackBody = pushRing(-halfD + b, 1.0, 0.2);
  const rFrontBody = pushRing(halfD - b, 1.0, 0.8);
  const rFrontCap = pushRing(halfD, bevelInset, 1);

  const connectRings = (r0: number, r1: number): void => {
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      indices.push(r0 + i, r0 + next, r1 + next, r0 + i, r1 + next, r1 + i);
    }
  };
  connectRings(rBackCap, rBackBody);
  connectRings(rBackBody, rFrontBody);
  connectRings(rFrontBody, rFrontCap);

  // Back center fan & front center fan
  const backCenter = positions.length / 3;
  positions.push(cx, cy, -halfD);
  uvs.push(0.5, 0);
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(backCenter, rBackCap + next, rBackCap + i);
  }

  const frontCenter = positions.length / 3;
  positions.push(cx, cy, halfD);
  uvs.push(0.5, 1);
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(frontCenter, rFrontCap + i, rFrontCap + next);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
