import { Vector3, lerp } from '@aether3d/math';
import { EditableMesh, type EditableFace } from './EditableMesh.js';
import { HalfEdgeMesh } from './HalfEdgeMesh.js';
import { fillBoundaryLoop, pruneUnusedVertices } from './MeshEditOps.js';

export type BooleanOpKind = 'union' | 'difference' | 'intersection';

interface CsgPlane {
  readonly normal: Vector3;
  readonly w: number;
}

interface CsgPolygon {
  readonly vertices: Vector3[];
  readonly plane: CsgPlane;
}

const CSG_EPS = 1e-5;
const COPLANAR = 0;
const FRONT = 1;
const BACK = 2;
const SPANNING = 3;

function makeCsgPolygon(vertices: Vector3[]): CsgPolygon | null {
  if (vertices.length < 3) return null;
  const a = vertices[0]!, b = vertices[1]!, c = vertices[2]!;
  const n = b.clone().sub(a).cross(c.clone().sub(a));
  const len = n.length();
  if (len < 1e-8) return null;
  n.divideScalar(len);
  return { vertices, plane: { normal: n, w: n.dot(a) } };
}

function flipCsgPolygon(p: CsgPolygon): CsgPolygon {
  return {
    vertices: [...p.vertices].reverse().map((v) => v.clone()),
    plane: { normal: p.plane.normal.clone().negate(), w: -p.plane.w },
  };
}

function splitCsgPolygon(
  plane: CsgPlane,
  polygon: CsgPolygon,
  coplanarFront: CsgPolygon[],
  coplanarBack: CsgPolygon[],
  front: CsgPolygon[],
  back: CsgPolygon[],
): void {
  let polygonType = 0;
  const types: number[] = [];
  for (const v of polygon.vertices) {
    const t = plane.normal.dot(v) - plane.w;
    const type = t < -CSG_EPS ? BACK : t > CSG_EPS ? FRONT : COPLANAR;
    polygonType |= type;
    types.push(type);
  }

  switch (polygonType) {
    case COPLANAR:
      (plane.normal.dot(polygon.plane.normal) > 0 ? coplanarFront : coplanarBack).push(polygon);
      break;
    case FRONT:
      front.push(polygon);
      break;
    case BACK:
      back.push(polygon);
      break;
    case SPANNING: {
      const fVerts: Vector3[] = [];
      const bVerts: Vector3[] = [];
      const n = polygon.vertices.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i]!, tj = types[j]!;
        const vi = polygon.vertices[i]!, vj = polygon.vertices[j]!;
        if (ti !== BACK) fVerts.push(vi.clone());
        if (ti !== FRONT) bVerts.push(vi.clone());
        if ((ti | tj) === SPANNING) {
          const denom = plane.normal.dot(vj.clone().sub(vi));
          const t = Math.abs(denom) > 1e-8 ? (plane.w - plane.normal.dot(vi)) / denom : 0.5;
          const mid = new Vector3(lerp(vi.x, vj.x, t), lerp(vi.y, vj.y, t), lerp(vi.z, vj.z, t));
          fVerts.push(mid);
          bVerts.push(mid.clone());
        }
      }
      if (fVerts.length >= 3) {
        const pf = makeCsgPolygon(fVerts);
        if (pf) front.push(pf);
      }
      if (bVerts.length >= 3) {
        const pb = makeCsgPolygon(bVerts);
        if (pb) back.push(pb);
      }
      break;
    }
  }
}

class BspNode {
  plane: CsgPlane | null = null;
  front: BspNode | null = null;
  back: BspNode | null = null;
  polygons: CsgPolygon[] = [];

  constructor(polygons?: CsgPolygon[]) {
    if (polygons && polygons.length > 0) this.build(polygons);
  }

  invert(): void {
    for (let i = 0; i < this.polygons.length; i++) {
      this.polygons[i] = flipCsgPolygon(this.polygons[i]!);
    }
    if (this.plane) {
      this.plane = { normal: this.plane.normal.clone().negate(), w: -this.plane.w };
    }
    this.front?.invert();
    this.back?.invert();
    const tmp = this.front;
    this.front = this.back;
    this.back = tmp;
  }

  clipPolygons(polygons: readonly CsgPolygon[]): CsgPolygon[] {
    if (!this.plane) return [...polygons];
    let front: CsgPolygon[] = [];
    let back: CsgPolygon[] = [];
    for (const p of polygons) {
      splitCsgPolygon(this.plane, p, front, back, front, back);
    }
    if (this.front) front = this.front.clipPolygons(front);
    back = this.back ? this.back.clipPolygons(back) : [];
    return front.concat(back);
  }

  clipTo(bsp: BspNode): void {
    this.polygons = bsp.clipPolygons(this.polygons);
    this.front?.clipTo(bsp);
    this.back?.clipTo(bsp);
  }

  allPolygons(): CsgPolygon[] {
    let list = [...this.polygons];
    if (this.front) list = list.concat(this.front.allPolygons());
    if (this.back) list = list.concat(this.back.allPolygons());
    return list;
  }

  build(polygons: readonly CsgPolygon[], depth = 0): void {
    if (polygons.length === 0) return;
    if (!this.plane) {
      // Split median polygon for flatter BSP balance cleanly
      this.plane = polygons[Math.floor(polygons.length * 0.5)]!.plane;
    }
    const front: CsgPolygon[] = [];
    const back: CsgPolygon[] = [];
    for (const p of polygons) {
      splitCsgPolygon(this.plane, p, this.polygons, this.polygons, front, back);
    }
    if (depth < 40) {
      if (front.length > 0) {
        if (!this.front) this.front = new BspNode();
        this.front.build(front, depth + 1);
      }
      if (back.length > 0) {
        if (!this.back) this.back = new BspNode();
        this.back.build(back, depth + 1);
      }
    } else {
      this.polygons.push(...front, ...back);
    }
  }
}

function editableToCsgPolygons(mesh: EditableMesh): CsgPolygon[] {
  const polys: CsgPolygon[] = [];
  for (const f of mesh.faces) {
    if (f.vertices.length < 3) continue;
    // Fan-triangulate faces to guarantee planar convex CSG inputs even on non-planar quads/N-gons
    for (let i = 1; i < f.vertices.length - 1; i++) {
      const a = mesh.vertices[f.vertices[0]!]!.clone();
      const b = mesh.vertices[f.vertices[i]!]!.clone();
      const c = mesh.vertices[f.vertices[i + 1]!]!.clone();
      const p = makeCsgPolygon([a, b, c]);
      if (p) polys.push(p);
    }
  }
  return polys;
}

function csgPolygonsToEditable(polys: readonly CsgPolygon[], weldEps = 1e-4): EditableMesh {
  const out = new EditableMesh();
  for (const p of polys) {
    if (p.vertices.length < 3) continue;
    const base = out.vertices.length;
    for (const v of p.vertices) out.vertices.push(v.clone());
    out.faces.push({ vertices: p.vertices.map((_, idx) => base + idx) });
  }
  out.weldVertices(weldEps);
  pruneUnusedVertices(out);
  return out;
}

/**
 * Computes closed solid CSG Boolean Union (`A ∪ B`), Difference (`A \ B`), or Intersection (`A ∩ B`)
 * handling coplanar guards, straddling splits, and post-boolean seam welding.
 */
export function booleanSolidOp(
  meshA: EditableMesh,
  meshB: EditableMesh,
  op: BooleanOpKind,
  weldEps = 1e-4,
): EditableMesh {
  const a = new BspNode(editableToCsgPolygons(meshA));
  const b = new BspNode(editableToCsgPolygons(meshB));

  if (op === 'union') {
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    return csgPolygonsToEditable(a.allPolygons(), weldEps);
  }

  if (op === 'difference') {
    a.invert();
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    a.invert();
    return csgPolygonsToEditable(a.allPolygons(), weldEps);
  }

  // intersection
  a.invert();
  b.clipTo(a);
  b.invert();
  a.clipTo(b);
  b.clipTo(a);
  a.build(b.allPolygons());
  a.invert();
  return csgPolygonsToEditable(a.allPolygons(), weldEps);
}

export function booleanUnion(a: EditableMesh, b: EditableMesh): EditableMesh {
  return booleanSolidOp(a, b, 'union');
}

export function booleanDifference(a: EditableMesh, b: EditableMesh): EditableMesh {
  return booleanSolidOp(a, b, 'difference');
}

export function booleanIntersection(a: EditableMesh, b: EditableMesh): EditableMesh {
  return booleanSolidOp(a, b, 'intersection');
}

export interface SolidRepairReport {
  readonly manifold: boolean;
  readonly closed: boolean;
  readonly holesFound: number;
  readonly holesFilled: number;
  readonly degenerateRemoved: number;
  readonly flippedWindingFixed: boolean;
  readonly selfIntersectingPairs: number;
}

/**
 * Validates and safely repairs EditableMesh solidity: removes degenerate faces,
 * welds nearby vertices, seals boundary holes, detects non-adjacent triangle intersections,
 * and ensures positive signed volume outward orientation.
 */
export function validateSolidAndRepair(
  mesh: EditableMesh,
  options: { fillHoles?: boolean; fixWinding?: boolean; checkSelfIntersection?: boolean } = {},
): SolidRepairReport {
  const fillHoles = options.fillHoles ?? true;
  const fixWinding = options.fixWinding ?? true;

  mesh.weldVertices(1e-5);
  const beforeF = mesh.faces.length;
  const validFaces: EditableFace[] = [];
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const f = mesh.faces[fi]!;
    if (f.vertices.length < 3) continue;
    const p0 = mesh.vertices[f.vertices[0]!]!;
    const p1 = mesh.vertices[f.vertices[1]!]!;
    const p2 = mesh.vertices[f.vertices[2]!]!;
    if (p1.clone().sub(p0).cross(p2.clone().sub(p0)).length() > 1e-8) {
      validFaces.push({ vertices: [...f.vertices] });
    }
  }
  const degenerateRemoved = beforeF - validFaces.length;
  mesh.faces.length = 0;
  mesh.faces.push(...validFaces);

  let he = HalfEdgeMesh.fromEditableMesh(mesh);
  const boundaryLoops = he.findBoundaryLoops();
  let holesFilled = 0;
  if (fillHoles && boundaryLoops.length > 0) {
    for (const loop of boundaryLoops) {
      if (loop.length >= 3) {
        fillBoundaryLoop(mesh, [...loop].reverse(), false);
        holesFilled++;
      }
    }
    he = HalfEdgeMesh.fromEditableMesh(mesh);
  }

  let flippedWindingFixed = false;
  if (fixWinding && he.faces.length > 0) {
    let signedVol6 = 0;
    for (const f of mesh.faces) {
      if (f.vertices.length < 3) continue;
      const p0 = mesh.vertices[f.vertices[0]!]!;
      for (let i = 1; i < f.vertices.length - 1; i++) {
        const p1 = mesh.vertices[f.vertices[i]!]!;
        const p2 = mesh.vertices[f.vertices[i + 1]!]!;
        signedVol6 += p0.dot(p1.clone().cross(p2));
      }
    }
    if (signedVol6 < 0) {
      for (const f of mesh.faces) f.vertices.reverse();
      flippedWindingFixed = true;
    }
    he = HalfEdgeMesh.fromEditableMesh(mesh);
  }

  let selfIntersectingPairs = 0;
  if (options.checkSelfIntersection) {
    const triLimit = Math.min(mesh.faces.length, 160);
    for (let i = 0; i < triLimit; i++) {
      const fi = mesh.faces[i]!.vertices;
      if (fi.length < 3) continue;
      const setA = new Set(fi);
      for (let j = i + 1; j < triLimit; j++) {
        const fj = mesh.faces[j]!.vertices;
        if (fj.length < 3 || fj.some((v) => setA.has(v))) continue;
        if (triPairIntersects(mesh, fi, fj)) selfIntersectingPairs++;
      }
    }
  }

  const topo = he.analyzeTopology();
  return {
    manifold: topo.isManifold,
    closed: topo.isClosed,
    holesFound: boundaryLoops.length,
    holesFilled,
    degenerateRemoved,
    flippedWindingFixed,
    selfIntersectingPairs,
  };
}

function triPairIntersects(mesh: EditableMesh, fi: readonly number[], fj: readonly number[]): boolean {
  const a0 = mesh.vertices[fi[0]!]!, a1 = mesh.vertices[fi[1]!]!, a2 = mesh.vertices[fi[2]!]!;
  const b0 = mesh.vertices[fj[0]!]!, b1 = mesh.vertices[fj[1]!]!, b2 = mesh.vertices[fj[2]!]!;
  // Fast separating-axis AABB overlap precheck
  const minAx = Math.min(a0.x, a1.x, a2.x), maxAx = Math.max(a0.x, a1.x, a2.x);
  const minBx = Math.min(b0.x, b1.x, b2.x), maxBx = Math.max(b0.x, b1.x, b2.x);
  if (maxAx < minBx || maxBx < minAx) return false;
  const minAy = Math.min(a0.y, a1.y, a2.y), maxAy = Math.max(a0.y, a1.y, a2.y);
  const minBy = Math.min(b0.y, b1.y, b2.y), maxBy = Math.max(b0.y, b1.y, b2.y);
  if (maxAy < minBy || maxBy < minAy) return false;
  const minAz = Math.min(a0.z, a1.z, a2.z), maxAz = Math.max(a0.z, a1.z, a2.z);
  const minBz = Math.min(b0.z, b1.z, b2.z), maxBz = Math.max(b0.z, b1.z, b2.z);
  if (maxAz < minBz || maxBz < minAz) return false;

  // Test edge intersections of tri B against tri A plane + barycentric check
  const nA = a1.clone().sub(a0).cross(a2.clone().sub(a0));
  const area2 = nA.length();
  if (area2 < 1e-8) return false;
  nA.divideScalar(area2);
  const wA = nA.dot(a0);
  const edges: ReadonlyArray<readonly [Vector3, Vector3]> = [[b0, b1], [b1, b2], [b2, b0]];
  for (const [p, q] of edges) {
    const dp = nA.dot(p) - wA, dq = nA.dot(q) - wA;
    if ((dp > 1e-5 && dq < -1e-5) || (dp < -1e-5 && dq > 1e-5)) {
      const t = dp / (dp - dq);
      const hit = new Vector3(lerp(p.x, q.x, t), lerp(p.y, q.y, t), lerp(p.z, q.z, t));
      if (pointInTriangle3D(hit, a0, a1, a2)) return true;
    }
  }
  return false;
}

function pointInTriangle3D(p: Vector3, a: Vector3, b: Vector3, c: Vector3): boolean {
  const v0 = c.clone().sub(a), v1 = b.clone().sub(a), v2 = p.clone().sub(a);
  const d00 = v0.dot(v0), d01 = v0.dot(v1), d02 = v0.dot(v2);
  const d11 = v1.dot(v1), d12 = v1.dot(v2);
  const denom = d00 * d11 - d01 * d01;
  if (Math.abs(denom) < 1e-10) return false;
  const u = (d11 * d02 - d01 * d12) / denom;
  const v = (d00 * d12 - d01 * d02) / denom;
  return u >= 1e-4 && v >= 1e-4 && u + v <= 1 - 1e-4;
}
