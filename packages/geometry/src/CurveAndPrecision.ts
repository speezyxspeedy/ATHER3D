import { Vector3, clamp } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';

export type CadUnit = 'm' | 'cm' | 'mm' | 'in' | 'ft';

const UNIT_TO_METERS: Record<CadUnit, number> = {
  m: 1,
  cm: 0.01,
  mm: 0.001,
  in: 0.0254,
  ft: 0.3048,
};

export function convertCadUnits(value: number, from: CadUnit, to: CadUnit): number {
  return (value * UNIT_TO_METERS[from]) / UNIT_TO_METERS[to];
}

export interface NurbsControlPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly weight?: number;
}

function buildClampedKnots(nPoints: number, degree: number): number[] {
  const m = nPoints + degree + 1;
  const knots: number[] = [];
  for (let i = 0; i < m; i++) {
    if (i <= degree) knots.push(0);
    else if (i >= m - degree - 1) knots.push(1);
    else knots.push((i - degree) / Math.max(1, nPoints - degree));
  }
  return knots;
}

function basisWeights(t: number, degree: number, knots: readonly number[], nPoints: number): Float64Array {
  const N = new Float64Array(nPoints);
  if (t >= knots[knots.length - 1]!) {
    N[nPoints - 1] = 1;
    return N;
  }
  if (t <= knots[0]!) {
    N[0] = 1;
    return N;
  }
  for (let i = 0; i < nPoints; i++) {
    N[i] = t >= knots[i]! && t < knots[i + 1]! ? 1 : 0;
  }
  for (let p = 1; p <= degree; p++) {
    for (let i = 0; i < nPoints; i++) {
      const denom1 = knots[i + p]! - knots[i]!;
      const denom2 = knots[i + p + 1]! - knots[i + 1]!;
      const c1 = denom1 > 1e-10 ? ((t - knots[i]!) / denom1) * N[i]! : 0;
      const c2 = denom2 > 1e-10 && i + 1 < nPoints ? ((knots[i + p + 1]! - t) / denom2) * N[i + 1]! : 0;
      N[i] = c1 + c2;
    }
  }
  return N;
}

/**
 * Rational Non-Uniform B-Spline (NURBS) curve evaluator supporting control weights and clamped knots.
 */
export class NurbsCurve {
  readonly knots: readonly number[];
  readonly degree: number;

  constructor(
    readonly controlPoints: readonly NurbsControlPoint[],
    degree = 3,
    knots?: readonly number[],
  ) {
    if (controlPoints.length < 2) throw new RangeError('NurbsCurve requires at least 2 control points.');
    this.degree = Math.max(1, Math.min(degree, controlPoints.length - 1));
    this.knots = knots ? [...knots] : buildClampedKnots(controlPoints.length, this.degree);
  }

  evaluate(t: number, out = new Vector3()): Vector3 {
    const safeT = clamp(t, 0, 1);
    const basis = basisWeights(safeT, this.degree, this.knots, this.controlPoints.length);
    let sx = 0, sy = 0, sz = 0, sw = 0;
    for (let i = 0; i < this.controlPoints.length; i++) {
      const cp = this.controlPoints[i]!;
      const w = cp.weight ?? 1;
      const bw = basis[i]! * w;
      sx += cp.x * bw;
      sy += cp.y * bw;
      sz += cp.z * bw;
      sw += bw;
    }
    const inv = sw > 1e-8 ? 1 / sw : 1;
    return out.set(sx * inv, sy * inv, sz * inv);
  }

  samplePoints(segments = 24): Vector3[] {
    const count = Math.max(2, Math.floor(segments));
    const pts: Vector3[] = [];
    for (let i = 0; i <= count; i++) {
      pts.push(this.evaluate(i / count));
    }
    return pts;
  }
}

/**
 * Tensor-product NURBS surface tessellating smooth doubly-curved hull & body panels.
 */
export class NurbsSurface {
  readonly knotsU: readonly number[];
  readonly knotsV: readonly number[];
  readonly rows: number;
  readonly cols: number;
  readonly degreeU: number;
  readonly degreeV: number;

  constructor(
    readonly grid: readonly (readonly NurbsControlPoint[])[],
    degreeU = 3,
    degreeV = 3,
  ) {
    this.rows = grid.length;
    this.cols = grid[0]?.length ?? 0;
    if (this.rows < 2 || this.cols < 2) throw new RangeError('NurbsSurface grid must be at least 2x2.');
    this.degreeU = Math.max(1, Math.min(degreeU, this.cols - 1));
    this.degreeV = Math.max(1, Math.min(degreeV, this.rows - 1));
    this.knotsU = buildClampedKnots(this.cols, this.degreeU);
    this.knotsV = buildClampedKnots(this.rows, this.degreeV);
  }

  evaluate(u: number, v: number, out = new Vector3()): Vector3 {
    const bu = basisWeights(clamp(u, 0, 1), this.degreeU, this.knotsU, this.cols);
    const bv = basisWeights(clamp(v, 0, 1), this.degreeV, this.knotsV, this.rows);
    let sx = 0, sy = 0, sz = 0, sw = 0;
    for (let r = 0; r < this.rows; r++) {
      const wv = bv[r]!;
      if (wv === 0) continue;
      for (let c = 0; c < this.cols; c++) {
        const cp = this.grid[r]![c]!;
        const bw = wv * bu[c]! * (cp.weight ?? 1);
        sx += cp.x * bw;
        sy += cp.y * bw;
        sz += cp.z * bw;
        sw += bw;
      }
    }
    const inv = sw > 1e-8 ? 1 / sw : 1;
    return out.set(sx * inv, sy * inv, sz * inv);
  }

  toBufferGeometry(segmentsU = 20, segmentsV = 20): BufferGeometry {
    const su = Math.max(2, Math.floor(segmentsU));
    const sv = Math.max(2, Math.floor(segmentsV));
    const positions = new Float32Array((su + 1) * (sv + 1) * 3);
    const uvs = new Float32Array((su + 1) * (sv + 1) * 2);
    const indices: number[] = [];
    const tmp = new Vector3();

    for (let r = 0; r <= sv; r++) {
      const v = r / sv;
      for (let c = 0; c <= su; c++) {
        const u = c / su;
        this.evaluate(u, v, tmp);
        const idx = r * (su + 1) + c;
        positions[idx * 3] = tmp.x;
        positions[idx * 3 + 1] = tmp.y;
        positions[idx * 3 + 2] = tmp.z;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }
    for (let r = 0; r < sv; r++) {
      for (let c = 0; c < su; c++) {
        const a = r * (su + 1) + c;
        const b = a + 1;
        const d = a + (su + 1);
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(positions, 3));
    geo.setAttribute('uv', new BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeTangents();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

export interface SweepGeometryOptions {
  readonly closedProfile?: boolean;
  readonly capEnds?: boolean;
  readonly scaleFn?: (t: number) => number;
  readonly twistRadians?: number;
}

/**
 * Sweeps a 2D XY cross-section profile along a 3D spine curve using Bishop parallel-transport
 * frames to construct zero-twist pipes, cables, handrails, moldings, and frames.
 */
export function createSweepGeometry(
  pathPoints: readonly Vector3[],
  profile2d: readonly (readonly [number, number])[],
  options: SweepGeometryOptions = {},
): BufferGeometry {
  if (pathPoints.length < 2 || profile2d.length < 2) {
    throw new RangeError('createSweepGeometry requires at least 2 path points and 2 profile points.');
  }
  const closed = options.closedProfile ?? true;
  const twist = options.twistRadians ?? 0;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  let prevTan = pathPoints[1]!.clone().sub(pathPoints[0]!).normalize();
  if (prevTan.lengthSquared() < 1e-6) prevTan.set(0, 1, 0);
  const upRef = Math.abs(prevTan.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  let normal = upRef.clone().cross(prevTan).normalize();
  let binormal = prevTan.clone().cross(normal).normalize();

  const rings = pathPoints.length;
  const pCount = profile2d.length;
  const stride = closed ? pCount + 1 : pCount;

  for (let r = 0; r < rings; r++) {
    const t = r / Math.max(1, rings - 1);
    const cur = pathPoints[r]!;
    const next = pathPoints[Math.min(rings - 1, r + 1)]!;
    const prev = pathPoints[Math.max(0, r - 1)]!;
    const tan = next.clone().sub(prev);
    if (tan.lengthSquared() > 1e-8) {
      tan.normalize();
      // Parallel transport step
      const dot = clamp(prevTan.dot(tan), -1, 1);
      const axis = prevTan.clone().cross(tan);
      const axisLen = axis.length();
      if (axisLen > 1e-6 && dot < 0.99999) {
        axis.divideScalar(axisLen);
        const angle = Math.acos(dot);
        normal = rotateVecAroundAxis(normal, axis, angle).normalize();
        binormal = tan.clone().cross(normal).normalize();
      }
      prevTan = tan;
    }

    const scale = options.scaleFn ? options.scaleFn(t) : 1;
    const roll = twist * t;
    const cosR = Math.cos(roll), sinR = Math.sin(roll);

    for (let j = 0; j < stride; j++) {
      const [px, py] = profile2d[j % pCount]!;
      const rx = (px * cosR - py * sinR) * scale;
      const ry = (px * sinR + py * cosR) * scale;
      const world = cur.clone().addScaledVector(normal, rx).addScaledVector(binormal, ry);
      positions.push(world.x, world.y, world.z);
      uvs.push(j / (stride - 1), t * rings * 0.25);
    }
  }

  for (let r = 0; r < rings - 1; r++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = r * stride + j;
      const b = (r + 1) * stride + j;
      const c = (r + 1) * stride + j + 1;
      const d = r * stride + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }

  if (closed && (options.capEnds ?? true) && pCount >= 3) {
    const addCap = (ringOffset: number, flip: boolean) => {
      const center = new Vector3();
      for (let j = 0; j < pCount; j++) {
        const off = (ringOffset + j) * 3;
        center.x += positions[off]!; center.y += positions[off + 1]!; center.z += positions[off + 2]!;
      }
      center.divideScalar(pCount);
      const cIdx = positions.length / 3;
      positions.push(center.x, center.y, center.z);
      uvs.push(0.5, 0.5);
      for (let j = 0; j < pCount; j++) {
        const v0 = ringOffset + j;
        const v1 = ringOffset + ((j + 1) % pCount);
        if (flip) indices.push(cIdx, v1, v0);
        else indices.push(cIdx, v0, v1);
      }
    };
    addCap(0, true);
    addCap((rings - 1) * stride, false);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function rotateVecAroundAxis(v: Vector3, axis: Vector3, angle: number): Vector3 {
  const c = Math.cos(angle), s = Math.sin(angle);
  const dot = v.dot(axis);
  const cross = axis.clone().cross(v);
  return new Vector3(
    v.x * c + cross.x * s + axis.x * dot * (1 - c),
    v.y * c + cross.y * s + axis.y * dot * (1 - c),
    v.z * c + cross.z * s + axis.z * dot * (1 - c),
  );
}

/**
 * Lofts a continuous smooth surface skin across ordered cross-sectional 3D rings.
 */
export function createLoftGeometry(rings: readonly (readonly Vector3[])[], closedRing = true): BufferGeometry {
  if (rings.length < 2) throw new RangeError('createLoftGeometry requires at least 2 cross-section rings.');
  const ringCount = rings.length;
  const ptsPerRing = rings[0]!.length;
  const stride = closedRing ? ptsPerRing + 1 : ptsPerRing;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < ringCount; r++) {
    const ring = rings[r]!;
    for (let j = 0; j < stride; j++) {
      const p = ring[j % ring.length]!;
      positions.push(p.x, p.y, p.z);
      uvs.push(j / Math.max(1, stride - 1), r / (ringCount - 1));
    }
  }
  for (let r = 0; r < ringCount - 1; r++) {
    for (let j = 0; j < stride - 1; j++) {
      const a = r * stride + j, b = (r + 1) * stride + j;
      const c = (r + 1) * stride + j + 1, d = r * stride + j + 1;
      indices.push(a, b, d, b, c, d);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface CadSketchProfileOptions {
  readonly points2d: readonly (readonly [number, number])[];
  readonly unit?: CadUnit;
  readonly thickness?: number;
  readonly filletRadius?: number;
  readonly bevelSize?: number;
}

/**
 * CAD-inspired parametric 2D sketch solid extruder with corner filleting, unit scaling,
 * beveled top/bottom edges, and exact measurement metadata.
 */
export function createCadSketchSolidGeometry(options: CadSketchProfileOptions): BufferGeometry {
  const scale = UNIT_TO_METERS[options.unit ?? 'm'];
  const rawPts = options.points2d.map(([x, y]) => [x * scale, y * scale] as const);
  const pts = options.filletRadius && options.filletRadius > 0
    ? apply2DCornerFillet(rawPts, options.filletRadius * scale, 4)
    : rawPts;
  const thickness = Math.max(0.002, (options.thickness ?? 0.2) * scale);
  const bevel = Math.min(thickness * 0.25, (options.bevelSize ?? 0.01) * scale);

  const n = pts.length;
  let cx = 0, cy = 0;
  for (const [x, y] of pts) { cx += x; cy += y; }
  cx /= Math.max(1, n); cy /= Math.max(1, n);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const layers = bevel > 1e-5
    ? [
        { y: -thickness * 0.5, inset: bevel },
        { y: -thickness * 0.5 + bevel, inset: 0 },
        { y: thickness * 0.5 - bevel, inset: 0 },
        { y: thickness * 0.5, inset: bevel },
      ]
    : [
        { y: -thickness * 0.5, inset: 0 },
        { y: thickness * 0.5, inset: 0 },
      ];

  for (let l = 0; l < layers.length; l++) {
    const lay = layers[l]!;
    for (let i = 0; i <= n; i++) {
      const [px, py] = pts[i % n]!;
      const dx = px - cx, dy = py - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const s = Math.max(0.05, (dist - lay.inset) / dist);
      const rx = cx + dx * s, rz = cy + dy * s;
      positions.push(rx, lay.y, rz);
      uvs.push(i / n, l / (layers.length - 1));
    }
  }
  const stride = n + 1;
  for (let l = 0; l < layers.length - 1; l++) {
    for (let i = 0; i < n; i++) {
      const a = l * stride + i, b = (l + 1) * stride + i;
      const c = (l + 1) * stride + i + 1, d = l * stride + i + 1;
      indices.push(a, d, b, b, d, c);
    }
  }

  // Fan caps bottom & top
  const addFan = (layerIdx: number, flip: boolean) => {
    const cIdx = positions.length / 3;
    positions.push(cx, layers[layerIdx]!.y, cy);
    uvs.push(0.5, 0.5);
    const base = layerIdx * stride;
    for (let i = 0; i < n; i++) {
      if (flip) indices.push(cIdx, base + i, base + i + 1);
      else indices.push(cIdx, base + i + 1, base + i);
    }
  };
  addFan(0, true);
  addFan(layers.length - 1, false);

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.metadata.cadUnit = options.unit ?? 'm';
  return geo;
}

function apply2DCornerFillet(
  pts: readonly (readonly [number, number])[],
  radius: number,
  segments = 4,
): Array<readonly [number, number]> {
  const n = pts.length;
  if (n < 3) return [...pts];
  const out: Array<readonly [number, number]> = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i + n - 1) % n]!;
    const curr = pts[i]!;
    const next = pts[(i + 1) % n]!;
    const v1x = prev[0] - curr[0], v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0], v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    const r = Math.min(radius, l1 * 0.35, l2 * 0.35);
    if (l1 < 1e-5 || l2 < 1e-5 || r < 1e-5) {
      out.push(curr);
      continue;
    }
    const pA: [number, number] = [curr[0] + (v1x / l1) * r, curr[1] + (v1y / l1) * r];
    const pB: [number, number] = [curr[0] + (v2x / l2) * r, curr[1] + (v2y / l2) * r];
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const omt = 1 - t;
      out.push([
        omt * omt * pA[0] + 2 * omt * t * curr[0] + t * t * pB[0],
        omt * omt * pA[1] + 2 * omt * t * curr[1] + t * t * pB[1],
      ]);
    }
  }
  return out;
}

export function measureGeometryDimensions(geometry: BufferGeometry, unit: CadUnit = 'm'): {
  unit: CadUnit;
  width: number;
  height: number;
  depth: number;
  diagonal: number;
} {
  geometry.computeBoundingBox();
  const min = geometry.boundingBox.min;
  const max = geometry.boundingBox.max;
  const w = convertCadUnits(max.x - min.x, 'm', unit);
  const h = convertCadUnits(max.y - min.y, 'm', unit);
  const d = convertCadUnits(max.z - min.z, 'm', unit);
  return {
    unit,
    width: Number(w.toFixed(4)),
    height: Number(h.toFixed(4)),
    depth: Number(d.toFixed(4)),
    diagonal: Number(Math.hypot(w, h, d).toFixed(4)),
  };
}
