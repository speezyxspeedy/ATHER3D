import { Vector3, clamp, lerp } from '@aether3d/math';
import { EditableMesh, type EditableFace } from './EditableMesh.js';
import { HalfEdgeMesh } from './HalfEdgeMesh.js';

export interface WingedEdgeRecord {
  readonly id: number;
  readonly vStart: number;
  readonly vEnd: number;
  readonly leftFace: number;
  readonly rightFace: number;
  leftCwEdge: number;
  leftCcwEdge: number;
  rightCwEdge: number;
  rightCcwEdge: number;
}

/**
 * Winged-Edge mesh representation mapping vertices, faces, and bidirectional
 * left/right clockwise/counter-clockwise edge wing links cleanly from an EditableMesh.
 */
export class WingedEdgeMesh {
  readonly vertices: Vector3[];
  readonly faces: EditableFace[];
  readonly edges: WingedEdgeRecord[] = [];

  private constructor(vertices: Vector3[], faces: EditableFace[]) {
    this.vertices = vertices;
    this.faces = faces;
  }

  static fromEditableMesh(mesh: EditableMesh): WingedEdgeMesh {
    const we = new WingedEdgeMesh(
      mesh.vertices.map((v) => v.clone()),
      mesh.faces.map((f) => ({ vertices: [...f.vertices] })),
    );
    const he = HalfEdgeMesh.fromEditableMesh(mesh);
    const edgeToWingedId = new Map<number, number>();
    const dirKeyToEdgeId = new Map<string, number>();

    for (let ei = 0; ei < he.edges.length; ei++) {
      const edgeRec = he.edges[ei]!;
      const h0 = he.halfEdges[edgeRec.halfEdge]!;
      const hNext = he.halfEdges[h0.next]!;
      const hTwin = h0.twin !== -1 ? he.halfEdges[h0.twin] : undefined;
      const wid = we.edges.length;
      edgeToWingedId.set(ei, wid);
      dirKeyToEdgeId.set(`${h0.origin}->${hNext.origin}`, wid);
      if (hTwin) {
        dirKeyToEdgeId.set(`${hNext.origin}->${h0.origin}`, wid);
      }
      we.edges.push({
        id: wid,
        vStart: h0.origin,
        vEnd: hNext.origin,
        leftFace: h0.face,
        rightFace: hTwin ? hTwin.face : -1,
        leftCwEdge: h0.prev !== -1 ? (he.halfEdges[h0.prev]?.edge ?? -1) : -1,
        leftCcwEdge: hNext.edge,
        rightCwEdge: hTwin && hTwin.prev !== -1 ? (he.halfEdges[hTwin.prev]?.edge ?? -1) : -1,
        rightCcwEdge: hTwin && hTwin.next !== -1 ? (he.halfEdges[hTwin.next]?.edge ?? -1) : -1,
      });
    }

    // Remap raw half-edge indices onto winged-edge IDs cleanly
    for (const edge of we.edges) {
      edge.leftCwEdge = edgeToWingedId.get(edge.leftCwEdge) ?? -1;
      edge.leftCcwEdge = edgeToWingedId.get(edge.leftCcwEdge) ?? -1;
      edge.rightCwEdge = edgeToWingedId.get(edge.rightCwEdge) ?? -1;
      edge.rightCcwEdge = edgeToWingedId.get(edge.rightCcwEdge) ?? -1;
    }
    return we;
  }

  toEditableMesh(): EditableMesh {
    const out = new EditableMesh();
    for (const v of this.vertices) out.vertices.push(v.clone());
    for (const f of this.faces) out.faces.push({ vertices: [...f.vertices] });
    return out;
  }

  getEdgeAdjacentEdges(wingedEdgeId: number): number[] {
    const e = this.edges[wingedEdgeId];
    if (!e) return [];
    const out = new Set<number>();
    for (const id of [e.leftCwEdge, e.leftCcwEdge, e.rightCwEdge, e.rightCcwEdge]) {
      if (id >= 0) out.add(id);
    }
    return Array.from(out);
  }
}

export interface EditableMeshSnapshot {
  readonly label: string;
  readonly version: number;
  readonly vertices: readonly Vector3[];
  readonly faces: readonly EditableFace[];
}

/**
 * Undo/Redo editing history manager for EditableMesh non-destructive step tracking.
 */
export class EditableMeshHistory {
  private readonly stack: EditableMeshSnapshot[] = [];
  private cursor = -1;
  private versionCounter = 0;

  constructor(initialMesh: EditableMesh, label = 'Initial Mesh') {
    this.record(initialMesh, label);
  }

  get version(): number {
    return this.stack[this.cursor]?.version ?? 0;
  }

  get canUndo(): boolean { return this.cursor > 0; }
  get canRedo(): boolean { return this.cursor < this.stack.length - 1; }

  record(mesh: EditableMesh, label: string): void {
    this.stack.splice(this.cursor + 1);
    this.versionCounter++;
    this.stack.push({
      label,
      version: this.versionCounter,
      vertices: mesh.vertices.map((v) => v.clone()),
      faces: mesh.faces.map((f) => ({ vertices: [...f.vertices] })),
    });
    this.cursor = this.stack.length - 1;
  }

  undo(target: EditableMesh): boolean {
    if (!this.canUndo) return false;
    this.cursor--;
    this.restore(target, this.stack[this.cursor]!);
    return true;
  }

  redo(target: EditableMesh): boolean {
    if (!this.canRedo) return false;
    this.cursor++;
    this.restore(target, this.stack[this.cursor]!);
    return true;
  }

  private restore(target: EditableMesh, snap: EditableMeshSnapshot): void {
    target.vertices.length = 0;
    for (const v of snap.vertices) target.vertices.push(v.clone());
    target.faces.length = 0;
    for (const f of snap.faces) target.faces.push({ vertices: [...f.vertices] });
  }
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Extrudes an edge `(a, b)` outward by `offset`, bridging `[a, b, b', a']` and updating adjacent face if open.
 */
export function extrudeEdge(mesh: EditableMesh, a: number, b: number, offset: Vector3): [number, number] {
  const va = mesh.vertices[a], vb = mesh.vertices[b];
  if (!va || !vb) throw new RangeError('extrudeEdge vertex indices out of range.');
  const a2 = mesh.vertices.length;
  mesh.vertices.push(va.clone().add(offset));
  const b2 = mesh.vertices.length;
  mesh.vertices.push(vb.clone().add(offset));
  mesh.faces.push({ vertices: [a, b, b2, a2] });
  return [a2, b2];
}

/**
 * Extrudes a vertex by replacing its incident corners or radiating fin triangles to a displaced tip.
 */
export function extrudeVertex(mesh: EditableMesh, vertexIndex: number, offset: Vector3): number {
  const v = mesh.vertices[vertexIndex];
  if (!v) throw new RangeError(`extrudeVertex invalid index ${vertexIndex}.`);
  const tipIdx = mesh.vertices.length;
  mesh.vertices.push(v.clone().add(offset));

  // Connect tip cleanly to incident outgoing edges
  const edges: Array<[number, number]> = [];
  for (const f of mesh.faces) {
    const n = f.vertices.length;
    const pos = f.vertices.indexOf(vertexIndex);
    if (pos !== -1) {
      const next = f.vertices[(pos + 1) % n]!;
      edges.push([vertexIndex, next]);
    }
  }
  for (const [u, w] of edges) {
    mesh.faces.push({ vertices: [u, w, tipIdx] });
  }
  return tipIdx;
}

/**
 * Splits edge `(a, b)` at parameter `t` in (0,1), inserting the new midpoint vertex into every incident polygon.
 */
export function splitEdge(mesh: EditableMesh, a: number, b: number, t = 0.5): number {
  const va = mesh.vertices[a], vb = mesh.vertices[b];
  if (!va || !vb) throw new RangeError('splitEdge vertex indices out of range.');
  const safeT = clamp(t, 0.02, 0.98);
  const midIdx = mesh.vertices.length;
  mesh.vertices.push(new Vector3(lerp(va.x, vb.x, safeT), lerp(va.y, vb.y, safeT), lerp(va.z, vb.z, safeT)));

  for (const f of mesh.faces) {
    const verts = f.vertices;
    const n = verts.length;
    for (let i = 0; i < n; i++) {
      const u = verts[i]!;
      const v = verts[(i + 1) % n]!;
      if ((u === a && v === b) || (u === b && v === a)) {
        verts.splice(i + 1, 0, midIdx);
        break;
      }
    }
  }
  return midIdx;
}

/**
 * Walks an edge ring through contiguous quad faces starting at `(startA, startB)` and cuts
 * every traversed quad into two seamlessly stitched quads cleanly!
 */
export function loopCutQuadRing(mesh: EditableMesh, startA: number, startB: number, t = 0.5): number {
  const safeT = clamp(t, 0.05, 0.95);
  const he = HalfEdgeMesh.fromEditableMesh(mesh);
  const targetEdge = he.edges.find((_, ei) => {
    const h = he.halfEdges[he.edges[ei]!.halfEdge]!;
    const u = h.origin;
    const v = he.halfEdges[h.next]!.origin;
    return (u === startA && v === startB) || (u === startB && v === startA);
  });
  if (!targetEdge) return 0;

  const ringEdges = new Set(he.findEdgeRing(targetEdge.id));
  const splitVertByEdgeKey = new Map<string, number>();

  const getSplitVert = (u: number, v: number): number => {
    const ek = edgeKey(u, v);
    const existing = splitVertByEdgeKey.get(ek);
    if (existing !== undefined) return existing;
    const pu = mesh.vertices[u]!, pv = mesh.vertices[v]!;
    const idx = mesh.vertices.length;
    mesh.vertices.push(new Vector3(lerp(pu.x, pv.x, safeT), lerp(pu.y, pv.y, safeT), lerp(pu.z, pv.z, safeT)));
    splitVertByEdgeKey.set(ek, idx);
    return idx;
  };

  // Precompute which undirected edge keys are in the ring
  const ringKeys = new Set<string>();
  for (const ei of ringEdges) {
    const h = he.halfEdges[he.edges[ei]!.halfEdge]!;
    const u = h.origin, v = he.halfEdges[h.next]!.origin;
    ringKeys.add(edgeKey(u, v));
  }

  let cutCount = 0;
  const nextFaces: EditableFace[] = [];
  for (const f of mesh.faces) {
    const verts = f.vertices;
    if (verts.length !== 4) {
      nextFaces.push(f);
      continue;
    }
    let cutEdgeLocal = -1;
    for (let i = 0; i < 4; i++) {
      if (ringKeys.has(edgeKey(verts[i]!, verts[(i + 1) % 4]!))) {
        cutEdgeLocal = i;
        break;
      }
    }
    if (cutEdgeLocal === -1) {
      nextFaces.push(f);
      continue;
    }
    // Check opposite edge (local + 2)
    const opp = (cutEdgeLocal + 2) % 4;
    if (!ringKeys.has(edgeKey(verts[opp]!, verts[(opp + 1) % 4]!))) {
      nextFaces.push(f);
      continue;
    }
    const v0 = verts[cutEdgeLocal]!;
    const v1 = verts[(cutEdgeLocal + 1) % 4]!;
    const v2 = verts[(cutEdgeLocal + 2) % 4]!;
    const v3 = verts[(cutEdgeLocal + 3) % 4]!;
    const m01 = getSplitVert(v0, v1);
    const m23 = getSplitVert(v2, v3);
    nextFaces.push({ vertices: [v0, m01, m23, v3] });
    nextFaces.push({ vertices: [m01, v1, v2, m23] });
    cutCount++;
  }

  if (cutCount > 0) {
    mesh.faces.length = 0;
    mesh.faces.push(...nextFaces);
  }
  return cutCount;
}

/**
 * Chamfers/bevels a single selected edge `(a, b)` inserting two offset edge vertices cleanly across incident faces.
 */
export function bevelEdge(mesh: EditableMesh, a: number, b: number, width = 0.08): boolean {
  const va = mesh.vertices[a], vb = mesh.vertices[b];
  if (!va || !vb) return false;
  const incident: number[] = [];
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const u = vs[i]!, v = vs[(i + 1) % vs.length]!;
      if ((u === a && v === b) || (u === b && v === a)) {
        incident.push(fi);
        break;
      }
    }
  }
  if (incident.length !== 2) return false;

  const stripVerts: Array<[number, number]> = [];
  for (const fi of incident) {
    const f = mesh.faces[fi]!;
    const vs = f.vertices;
    const n = vs.length;
    const idxA = vs.indexOf(a), idxB = vs.indexOf(b);
    const centroid = mesh.computeFaceCentroid(fi);
    const offsetA = centroid.clone().sub(va);
    const offsetB = centroid.clone().sub(vb);
    const stepA = offsetA.length() > 1e-5 ? Math.min(width, offsetA.length() * 0.4) / offsetA.length() : 0;
    const stepB = offsetB.length() > 1e-5 ? Math.min(width, offsetB.length() * 0.4) / offsetB.length() : 0;
    const newA = mesh.vertices.length;
    mesh.vertices.push(va.clone().addScaledVector(offsetA, stepA));
    const newB = mesh.vertices.length;
    mesh.vertices.push(vb.clone().addScaledVector(offsetB, stepB));
    vs[idxA] = newA;
    vs[idxB] = newB;
    // Order strip vertices consistently around original edge
    const nextIsB = vs[(idxA + 1) % n] === newB;
    stripVerts.push(nextIsB ? [newA, newB] : [newB, newA]);
  }

  const [f0a, f0b] = stripVerts[0]!;
  const [f1a, f1b] = stripVerts[1]!;
  mesh.faces.push({ vertices: [f0b, f0a, f1a, f1b] });
  return true;
}

/**
 * Chamfers a vertex radially creating a polygon cap over all incident corner loops.
 */
export function bevelVertex(mesh: EditableMesh, vertexIndex: number, radius = 0.08): boolean {
  const center = mesh.vertices[vertexIndex]?.clone();
  if (!center) return false;
  const ringPts: Array<{ fi: number; idx: number; dir: Vector3 }> = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const vs = mesh.faces[fi]!.vertices;
    const n = vs.length;
    const k = vs.indexOf(vertexIndex);
    if (k === -1) continue;
    const prev = mesh.vertices[vs[(k + n - 1) % n]!]!;
    const next = mesh.vertices[vs[(k + 1) % n]!]!;
    const dPrev = prev.clone().sub(center);
    const dNext = next.clone().sub(center);
    const s1 = dPrev.length() > 1e-5 ? Math.min(radius, dPrev.length() * 0.4) / dPrev.length() : 0;
    const s2 = dNext.length() > 1e-5 ? Math.min(radius, dNext.length() * 0.4) / dNext.length() : 0;
    const p1 = center.clone().addScaledVector(dPrev, s1);
    const p2 = center.clone().addScaledVector(dNext, s2);
    const i1 = mesh.vertices.length; mesh.vertices.push(p1);
    const i2 = mesh.vertices.length; mesh.vertices.push(p2);
    vs.splice(k, 1, i1, i2);
    ringPts.push({ fi, idx: i1, dir: p1.clone().sub(center) });
    ringPts.push({ fi, idx: i2, dir: p2.clone().sub(center) });
  }
  if (ringPts.length < 3) return false;

  const avgN = new Vector3();
  for (const r of ringPts) avgN.add(mesh.computeFaceNormal(r.fi));
  if (avgN.lengthSquared() < 1e-8) avgN.set(0, 1, 0);
  else avgN.normalize();
  const ref = Math.abs(avgN.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const t = ref.clone().cross(avgN).normalize();
  const b = avgN.clone().cross(t).normalize();

  // Deduplicate nearby bevel vertices cleanly via spatial snap
  mesh.weldVertices(1e-5);
  const targetPts: number[] = [];
  for (let vi = 0; vi < mesh.vertices.length; vi++) {
    if (mesh.vertices[vi]!.distanceTo(center) < radius * 1.45 && vi !== vertexIndex) {
      // Only include vertices actually used in faces
      if (mesh.faces.some((f) => f.vertices.includes(vi))) {
        targetPts.push(vi);
      }
    }
  }
  if (targetPts.length >= 3) {
    targetPts.sort((ia, ib) => {
      const da = mesh.vertices[ia]!.clone().sub(center);
      const db = mesh.vertices[ib]!.clone().sub(center);
      return Math.atan2(da.dot(b), da.dot(t)) - Math.atan2(db.dot(b), db.dot(t));
    });
    mesh.faces.push({ vertices: targetPts });
  }
  return true;
}

/**
 * Dissolves shared edge `(a, b)` merging both incident faces into one combined manifold polygon.
 */
export function dissolveEdge(mesh: EditableMesh, a: number, b: number): boolean {
  const pair: number[] = [];
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const u = vs[i]!, v = vs[(i + 1) % vs.length]!;
      if ((u === a && v === b) || (u === b && v === a)) {
        pair.push(fi);
        break;
      }
    }
  }
  if (pair.length !== 2) return false;
  const fA = mesh.faces[pair[0]!]!.vertices;
  const fB = mesh.faces[pair[1]!]!.vertices;

  // Walk outer perimeter skipping shared edge (a, b)
  const merged: number[] = [];
  const startA = fA.indexOf(a);
  const nextA = fA[(startA + 1) % fA.length];
  const orderedA = nextA === b ? fA : [...fA].reverse();
  const iA = orderedA.indexOf(b);
  for (let k = 0; k < orderedA.length - 1; k++) {
    merged.push(orderedA[(iA + k) % orderedA.length]!);
  }
  const startB = fB.indexOf(a);
  const nextB = fB[(startB + 1) % fB.length];
  const orderedB = nextB === b ? [...fB].reverse() : fB;
  const iB = orderedB.indexOf(a);
  for (let k = 1; k < orderedB.length - 1; k++) {
    merged.push(orderedB[(iB + k) % orderedB.length]!);
  }

  const high = Math.max(pair[0]!, pair[1]!);
  const low = Math.min(pair[0]!, pair[1]!);
  mesh.faces.splice(high, 1);
  mesh.faces.splice(low, 1);
  if (merged.length >= 3) mesh.faces.push({ vertices: merged });
  return true;
}

export function dissolveFaces(mesh: EditableMesh, faceIndices: readonly number[]): boolean {
  const sorted = Array.from(new Set(faceIndices)).filter((i) => i >= 0 && i < mesh.faces.length).sort((x, y) => y - x);
  if (sorted.length < 2) return false;
  const targetSet = new Set(sorted);
  const directedBoundary = new Map<number, number>();
  const undirectedCounts = new Map<string, number>();

  for (const fi of sorted) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const u = vs[i]!, v = vs[(i + 1) % vs.length]!;
      const ek = edgeKey(u, v);
      undirectedCounts.set(ek, (undirectedCounts.get(ek) ?? 0) + 1);
    }
  }
  for (const fi of sorted) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const u = vs[i]!, v = vs[(i + 1) % vs.length]!;
      if (undirectedCounts.get(edgeKey(u, v)) === 1) directedBoundary.set(u, v);
    }
  }
  const start = directedBoundary.keys().next().value;
  if (start === undefined) return false;
  const loop: number[] = [start];
  let curr = directedBoundary.get(start);
  let guard = 0;
  while (curr !== undefined && curr !== start && guard < 1024) {
    loop.push(curr);
    curr = directedBoundary.get(curr);
    guard++;
  }
  if (loop.length < 3 || curr !== start) return false;
  for (const fi of sorted) {
    if (targetSet.has(fi)) mesh.faces.splice(fi, 1);
  }
  mesh.faces.push({ vertices: loop });
  return true;
}

export function deleteFaces(mesh: EditableMesh, faceIndices: readonly number[], pruneIsolated = true): number {
  const sorted = Array.from(new Set(faceIndices)).filter((i) => i >= 0 && i < mesh.faces.length).sort((a, b) => b - a);
  for (const fi of sorted) mesh.faces.splice(fi, 1);
  if (pruneIsolated) pruneUnusedVertices(mesh);
  return sorted.length;
}

export function duplicateFaces(mesh: EditableMesh, faceIndices: readonly number[], offset = new Vector3()): number[] {
  const newFaceIndices: number[] = [];
  const vertCloneMap = new Map<number, number>();
  for (const fi of faceIndices) {
    const f = mesh.faces[fi];
    if (!f) continue;
    const verts: number[] = [];
    for (const vi of f.vertices) {
      let mapped = vertCloneMap.get(vi);
      if (mapped === undefined) {
        mapped = mesh.vertices.length;
        mesh.vertices.push(mesh.vertices[vi]!.clone().add(offset));
        vertCloneMap.set(vi, mapped);
      }
      verts.push(mapped);
    }
    newFaceIndices.push(mesh.faces.length);
    mesh.faces.push({ vertices: verts });
  }
  return newFaceIndices;
}

export function mergeVerticesByIndices(mesh: EditableMesh, indices: readonly number[], mode: 'center' | 'first' = 'center'): number {
  const valid = Array.from(new Set(indices)).filter((i) => i >= 0 && i < mesh.vertices.length);
  if (valid.length < 2) return valid[0] ?? -1;
  const targetIdx = valid[0]!;
  if (mode === 'center') {
    const avg = new Vector3();
    for (const vi of valid) avg.add(mesh.vertices[vi]!);
    mesh.vertices[targetIdx]!.copy(avg.divideScalar(valid.length));
  }
  const mergeSet = new Set(valid.slice(1));
  const nextFaces: EditableFace[] = [];
  for (const f of mesh.faces) {
    const remapped: number[] = [];
    for (const vi of f.vertices) {
      const m = mergeSet.has(vi) ? targetIdx : vi;
      if (remapped.length === 0 || remapped[remapped.length - 1] !== m) remapped.push(m);
    }
    if (remapped.length > 1 && remapped[0] === remapped[remapped.length - 1]) remapped.pop();
    if (remapped.length >= 3) nextFaces.push({ vertices: remapped });
  }
  mesh.faces.length = 0;
  mesh.faces.push(...nextFaces);
  pruneUnusedVertices(mesh);
  return 0;
}

/**
 * Closes an open boundary loop with either a direct N-gon cap OR an even quad grid-fill (`gridRows >= 2`).
 */
export function fillBoundaryLoop(mesh: EditableMesh, loopVerts: readonly number[], gridFill = false): number {
  if (loopVerts.length < 3) return 0;
  const n = loopVerts.length;
  if (!gridFill || n < 6 || n % 2 !== 0) {
    mesh.faces.push({ vertices: [...loopVerts] });
    return 1;
  }
  // Structured bilinear Grid Fill for balanced perimeter loops cleanly
  const cols = Math.floor(n / 4);
  if (cols >= 1 && cols * 4 === n) {
    const top = loopVerts.slice(0, cols + 1);
    const right = loopVerts.slice(cols, cols * 2 + 1);
    const bottom = loopVerts.slice(cols * 2, cols * 3 + 1).reverse();
    const left = [...loopVerts.slice(cols * 3), loopVerts[0]!].reverse();
    const grid: number[][] = Array.from({ length: cols + 1 }, () => new Array(cols + 1).fill(-1));
    for (let x = 0; x <= cols; x++) {
      grid[0]![x] = top[x]!;
      grid[cols]![x] = bottom[x]!;
    }
    for (let y = 0; y <= cols; y++) {
      grid[y]![0] = left[y]!;
      grid[y]![cols] = right[y]!;
    }
    for (let y = 1; y < cols; y++) {
      const v = y / cols;
      for (let x = 1; x < cols; x++) {
        const u = x / cols;
        const pT = mesh.vertices[top[x]!]!;
        const pB = mesh.vertices[bottom[x]!]!;
        const pL = mesh.vertices[left[y]!]!;
        const pR = mesh.vertices[right[y]!]!;
        const p00 = mesh.vertices[top[0]!]!, p10 = mesh.vertices[top[cols]!]!;
        const p01 = mesh.vertices[bottom[0]!]!, p11 = mesh.vertices[bottom[cols]!]!;
        const interp = new Vector3(
          (1 - v) * pT.x + v * pB.x + (1 - u) * pL.x + u * pR.x - ((1 - u) * (1 - v) * p00.x + u * (1 - v) * p10.x + (1 - u) * v * p01.x + u * v * p11.x),
          (1 - v) * pT.y + v * pB.y + (1 - u) * pL.y + u * pR.y - ((1 - u) * (1 - v) * p00.y + u * (1 - v) * p10.y + (1 - u) * v * p01.y + u * v * p11.y),
          (1 - v) * pT.z + v * pB.z + (1 - u) * pL.z + u * pR.z - ((1 - u) * (1 - v) * p00.z + u * (1 - v) * p10.z + (1 - u) * v * p01.z + u * v * p11.z),
        );
        const vi = mesh.vertices.length;
        mesh.vertices.push(interp);
        grid[y]![x] = vi;
      }
    }
    let added = 0;
    for (let y = 0; y < cols; y++) {
      for (let x = 0; x < cols; x++) {
        mesh.faces.push({ vertices: [grid[y]![x]!, grid[y]![x + 1]!, grid[y + 1]![x + 1]!, grid[y + 1]![x]!] });
        added++;
      }
    }
    return added;
  }
  mesh.faces.push({ vertices: [...loopVerts] });
  return 1;
}

/**
 * Knife / Bisect plane cut slicing every straddling polygon at exact edge intersections,
 * supporting half-space clearing and cap-loop closing cleanly.
 */
export function bisectMeshPlane(
  mesh: EditableMesh,
  planePoint: Vector3,
  planeNormal: Vector3,
  options: { capFill?: boolean; discardSide?: 'positive' | 'negative' | 'none' } = {},
): { cutVerticesCount: number; capAdded: boolean } {
  const n = planeNormal.clone().normalize();
  const dPlane = n.dot(planePoint);
  const eps = 1e-5;
  const distOf = (v: Vector3) => n.dot(v) - dPlane;
  const discard = options.discardSide ?? 'none';

  const edgeMidCache = new Map<string, number>();
  const getCutVertex = (ia: number, ib: number, da: number, db: number): number => {
    const k = edgeKey(ia, ib);
    const hit = edgeMidCache.get(k);
    if (hit !== undefined) return hit;
    const t = da / Math.max(1e-8, da - db);
    const va = mesh.vertices[ia]!, vb = mesh.vertices[ib]!;
    const idx = mesh.vertices.length;
    mesh.vertices.push(new Vector3(lerp(va.x, vb.x, t), lerp(va.y, vb.y, t), lerp(va.z, vb.z, t)));
    edgeMidCache.set(k, idx);
    return idx;
  };

  const nextFaces: EditableFace[] = [];
  const capEdges: Array<[number, number]> = [];

  for (const f of mesh.faces) {
    const vs = f.vertices;
    const len = vs.length;
    if (len < 3) continue;
    const ds = vs.map((vi) => distOf(mesh.vertices[vi]!));
    const hasPos = ds.some((d) => d > eps);
    const hasNeg = ds.some((d) => d < -eps);

    if (!hasPos && !hasNeg) {
      nextFaces.push({ vertices: [...vs] });
      continue;
    }
    if (hasPos && !hasNeg) {
      if (discard !== 'positive') nextFaces.push({ vertices: [...vs] });
      continue;
    }
    if (hasNeg && !hasPos) {
      if (discard !== 'negative') nextFaces.push({ vertices: [...vs] });
      continue;
    }

    // Straddling polygon -> clip simultaneously into positive & negative halves
    const posVerts: number[] = [];
    const negVerts: number[] = [];
    let firstCut = -1;
    let secondCut = -1;

    for (let i = 0; i < len; i++) {
      const ia = vs[i]!, ib = vs[(i + 1) % len]!;
      const da = ds[i]!, db = ds[(i + 1) % len]!;
      if (da >= -eps) posVerts.push(ia);
      if (da <= eps) negVerts.push(ia);

      if ((da > eps && db < -eps) || (da < -eps && db > eps)) {
        const cutIdx = getCutVertex(ia, ib, da, db);
        posVerts.push(cutIdx);
        negVerts.push(cutIdx);
        if (firstCut === -1) firstCut = cutIdx;
        else secondCut = cutIdx;
      }
    }

    if (discard !== 'positive' && posVerts.length >= 3) nextFaces.push({ vertices: posVerts });
    if (discard !== 'negative' && negVerts.length >= 3) nextFaces.push({ vertices: negVerts });
    if (firstCut !== -1 && secondCut !== -1 && firstCut !== secondCut) {
      capEdges.push([firstCut, secondCut]);
    }
  }

  let capAdded = false;
  if (options.capFill && capEdges.length >= 3 && discard !== 'none') {
    // Chain cut segments into ordered closed loop
    const adj = new Map<number, number[]>();
    for (const [u, v] of capEdges) {
      const au = adj.get(u) ?? []; au.push(v); adj.set(u, au);
      const av = adj.get(v) ?? []; av.push(u); adj.set(v, av);
    }
    const start = capEdges[0]![0];
    const loop: number[] = [start];
    let prev = -1, curr = start;
    for (let s = 0; s < capEdges.length + 2; s++) {
      const nbs = adj.get(curr) ?? [];
      const next = nbs.find((nb) => nb !== prev && (!loop.includes(nb) || (nb === start && loop.length >= 3)));
      if (next === undefined || next === start) break;
      loop.push(next);
      prev = curr;
      curr = next;
    }
    if (loop.length >= 3) {
      const p0 = mesh.vertices[loop[0]!]!, p1 = mesh.vertices[loop[1]!]!, p2 = mesh.vertices[loop[2]!]!;
      const capN = p1.clone().sub(p0).cross(p2.clone().sub(p0));
      const wantDir = discard === 'positive' ? n : n.clone().negate();
      if (capN.dot(wantDir) < 0) loop.reverse();
      nextFaces.push({ vertices: loop });
      capAdded = true;
    }
  }

  mesh.faces.length = 0;
  mesh.faces.push(...nextFaces);
  if (discard !== 'none') pruneUnusedVertices(mesh);
  return { cutVerticesCount: edgeMidCache.size, capAdded };
}

export function joinEditableMeshes(meshes: readonly EditableMesh[]): EditableMesh {
  const out = new EditableMesh();
  for (const src of meshes) {
    const vOff = out.vertices.length;
    for (const v of src.vertices) out.vertices.push(v.clone());
    for (const f of src.faces) out.faces.push({ vertices: f.vertices.map((vi) => vi + vOff) });
  }
  return out;
}

export function separateConnectedComponents(mesh: EditableMesh): EditableMesh[] {
  const vertFaces = Array.from({ length: mesh.vertices.length }, () => [] as number[]);
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    for (const vi of mesh.faces[fi]!.vertices) vertFaces[vi]!.push(fi);
  }
  const visitedF = new Uint8Array(mesh.faces.length);
  const components: EditableMesh[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    if (visitedF[fi]) continue;
    const faceGroup: number[] = [];
    const queue: number[] = [fi];
    visitedF[fi] = 1;
    while (queue.length > 0) {
      const cur = queue.shift()!;
      faceGroup.push(cur);
      for (const vi of mesh.faces[cur]!.vertices) {
        for (const nbF of vertFaces[vi]!) {
          if (!visitedF[nbF]) {
            visitedF[nbF] = 1;
            queue.push(nbF);
          }
        }
      }
    }
    const sub = new EditableMesh();
    const remap = new Map<number, number>();
    for (const fIdx of faceGroup) {
      const verts: number[] = [];
      for (const vi of mesh.faces[fIdx]!.vertices) {
        let m = remap.get(vi);
        if (m === undefined) {
          m = sub.vertices.length;
          remap.set(vi, m);
          sub.vertices.push(mesh.vertices[vi]!.clone());
        }
        verts.push(m);
      }
      sub.faces.push({ vertices: verts });
    }
    components.push(sub);
  }
  return components;
}

export function mirrorEditableMesh(mesh: EditableMesh, axis: 'x' | 'y' | 'z' = 'x', mergeSeamEps = 1e-4): EditableMesh {
  const out = new EditableMesh();
  for (const v of mesh.vertices) out.vertices.push(v.clone());
  for (const f of mesh.faces) out.faces.push({ vertices: [...f.vertices] });

  const origVCount = out.vertices.length;
  for (let i = 0; i < origVCount; i++) {
    const c = out.vertices[i]!.clone();
    c[axis] = -c[axis];
    out.vertices.push(c);
  }
  const origFCount = out.faces.length;
  for (let fi = 0; fi < origFCount; fi++) {
    const vs = out.faces[fi]!.vertices;
    out.faces.push({ vertices: [...vs].reverse().map((vi) => vi + origVCount) });
  }
  if (mergeSeamEps > 0) out.weldVertices(mergeSeamEps);
  return out;
}

export function applyProportionalTransform(
  mesh: EditableMesh,
  pivotIndices: readonly number[],
  delta: Vector3,
  radius: number,
  falloff: 'smooth' | 'linear' | 'sharp' = 'smooth',
  mirrorAxis?: 'x' | 'y' | 'z',
): number {
  if (pivotIndices.length === 0 || radius <= 0) return 0;
  const pivots = pivotIndices.filter((i) => i >= 0 && i < mesh.vertices.length).map((i) => mesh.vertices[i]!.clone());
  if (pivots.length === 0) return 0;
  const allPivots = [...pivots];
  if (mirrorAxis) {
    for (const p of pivots) {
      const mp = p.clone();
      mp[mirrorAxis] = -mp[mirrorAxis];
      allPivots.push(mp);
    }
  }

  let affected = 0;
  for (let vi = 0; vi < mesh.vertices.length; vi++) {
    const v = mesh.vertices[vi]!;
    let minD = Infinity;
    for (const p of allPivots) minD = Math.min(minD, v.distanceTo(p));
    if (minD > radius) continue;
    const t = 1 - clamp(minD / radius, 0, 1);
    const w = falloff === 'linear' ? t : falloff === 'sharp' ? t * t : t * t * (3 - 2 * t);
    const signedDelta = delta.clone();
    if (mirrorAxis && pivots.length > 0 && Math.abs(v[mirrorAxis] - allPivots[1]?.[mirrorAxis]!) < Math.abs(v[mirrorAxis] - pivots[0]![mirrorAxis]!)) {
      signedDelta[mirrorAxis] = -signedDelta[mirrorAxis];
    }
    v.addScaledVector(signedDelta, w);
    affected++;
  }
  return affected;
}

export function pruneUnusedVertices(mesh: EditableMesh): void {
  const used = new Uint8Array(mesh.vertices.length);
  for (const f of mesh.faces) {
    for (const vi of f.vertices) {
      if (vi >= 0 && vi < mesh.vertices.length) used[vi] = 1;
    }
  }
  const remap = new Int32Array(mesh.vertices.length).fill(-1);
  const nextVerts: Vector3[] = [];
  for (let i = 0; i < mesh.vertices.length; i++) {
    if (used[i]) {
      remap[i] = nextVerts.length;
      nextVerts.push(mesh.vertices[i]!);
    }
  }
  for (const f of mesh.faces) {
    f.vertices = f.vertices.map((vi) => remap[vi]!);
  }
  mesh.vertices.length = 0;
  mesh.vertices.push(...nextVerts);
}
