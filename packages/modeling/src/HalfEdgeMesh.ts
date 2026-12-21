import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import type { EditableFace, EditableMesh } from './EditableMesh.js';

export interface HalfEdgeVertex {
  id: number;
  position: Vector3;
  halfEdge: number; // -1 if isolated
}

export interface HalfEdgeRecord {
  id: number;
  origin: number;
  twin: number; // -1 if boundary
  next: number;
  prev: number;
  face: number; // -1 if outside
  edge: number;
}

export interface HalfEdgeEdge {
  id: number;
  halfEdge: number;
  crease: number;
}

export interface HalfEdgeFace {
  id: number;
  halfEdge: number;
  materialIndex: number;
}

export interface TopologyReport {
  vertexCount: number;
  edgeCount: number;
  halfEdgeCount: number;
  faceCount: number;
  triangleCount: number;
  quadCount: number;
  ngonCount: number;
  boundaryEdgeCount: number;
  nonManifoldEdgeCount: number;
  isolatedVertexCount: number;
  eulerCharacteristic: number;
  isManifold: boolean;
  isClosed: boolean;
  issues: string[];
}

function projectPlanarUv(pos: Vector3, normal: Vector3, scale: number): readonly [number, number] {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (ay >= ax && ay >= az) {
    return [pos.x * scale + 0.5, pos.z * scale + 0.5];
  }
  if (ax >= ay && ax >= az) {
    return [pos.z * scale + 0.5, pos.y * scale + 0.5];
  }
  return [pos.x * scale + 0.5, pos.y * scale + 0.5];
}

/**
 * Half-Edge (Doubly-Connected Edge List / DCEL) topological mesh structure
 * supporting manifold inspection, neighborhood traversal, edge-loop queries,
 * boundary loop extraction, and clean BufferGeometry export.
 */
export class HalfEdgeMesh {
  readonly vertices: HalfEdgeVertex[] = [];
  readonly halfEdges: HalfEdgeRecord[] = [];
  readonly edges: HalfEdgeEdge[] = [];
  readonly faces: HalfEdgeFace[] = [];
  private nonManifoldDirectedKeys = 0;

  static fromVerticesAndFaces(
    vertices: readonly Vector3[],
    faces: readonly EditableFace[],
  ): HalfEdgeMesh {
    const heMesh = new HalfEdgeMesh();
    for (let i = 0; i < vertices.length; i++) {
      heMesh.vertices.push({
        id: i,
        position: vertices[i]!.clone(),
        halfEdge: -1,
      });
    }

    const directedMap = new Map<string, number>();
    const edgePairMap = new Map<string, number>();

    for (let fi = 0; fi < faces.length; fi++) {
      const faceVerts = faces[fi]?.vertices;
      if (!faceVerts || faceVerts.length < 3) continue;

      const faceId = heMesh.faces.length;
      const startHe = heMesh.halfEdges.length;
      const n = faceVerts.length;

      heMesh.faces.push({
        id: faceId,
        halfEdge: startHe,
        materialIndex: 0,
      });

      for (let i = 0; i < n; i++) {
        const origin = faceVerts[i]!;
        const dest = faceVerts[(i + 1) % n]!;
        const heId = heMesh.halfEdges.length;

        const lo = Math.min(origin, dest);
        const hi = Math.max(origin, dest);
        const edgeKey = `${lo}:${hi}`;
        let edgeId = edgePairMap.get(edgeKey);
        if (edgeId === undefined) {
          edgeId = heMesh.edges.length;
          edgePairMap.set(edgeKey, edgeId);
          heMesh.edges.push({ id: edgeId, halfEdge: heId, crease: 0 });
        }

        const dirKey = `${origin}->${dest}`;
        if (directedMap.has(dirKey)) {
          heMesh.nonManifoldDirectedKeys++;
        } else {
          directedMap.set(dirKey, heId);
        }

        heMesh.halfEdges.push({
          id: heId,
          origin,
          twin: -1,
          next: startHe + ((i + 1) % n),
          prev: startHe + ((i + n - 1) % n),
          face: faceId,
          edge: edgeId,
        });

        const vert = heMesh.vertices[origin];
        if (vert && vert.halfEdge === -1) {
          vert.halfEdge = heId;
        }
      }
    }

    // Link opposite half-edge twins cleanly
    for (const he of heMesh.halfEdges) {
      if (he.twin !== -1) continue;
      const nextHe = heMesh.halfEdges[he.next];
      if (!nextHe) continue;
      const revKey = `${nextHe.origin}->${he.origin}`;
      const twinId = directedMap.get(revKey);
      if (twinId !== undefined && twinId !== he.id) {
        const twin = heMesh.halfEdges[twinId];
        if (twin && twin.twin === -1) {
          he.twin = twinId;
          twin.twin = he.id;
        }
      }
    }

    return heMesh;
  }

  static fromEditableMesh(mesh: EditableMesh): HalfEdgeMesh {
    return HalfEdgeMesh.fromVerticesAndFaces(mesh.vertices, mesh.faces);
  }

  static fromBufferGeometry(geometry: BufferGeometry, weldEpsilon = 1e-5): HalfEdgeMesh {
    const pos = geometry.getAttribute('position');
    if (!pos || pos.itemSize < 3) {
      throw new Error('HalfEdgeMesh.fromBufferGeometry requires a position attribute.');
    }

    const invEps = 1 / Math.max(1e-7, weldEpsilon);
    const weldedVerts: Vector3[] = [];
    const vertLookup = new Map<string, number>();
    const vertRemap = new Int32Array(pos.count);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.array[i * pos.itemSize] ?? 0;
      const y = pos.array[i * pos.itemSize + 1] ?? 0;
      const z = pos.array[i * pos.itemSize + 2] ?? 0;
      const key = `${Math.round(x * invEps)},${Math.round(y * invEps)},${Math.round(z * invEps)}`;
      let vi = vertLookup.get(key);
      if (vi === undefined) {
        vi = weldedVerts.length;
        vertLookup.set(key, vi);
        weldedVerts.push(new Vector3(x, y, z));
      }
      vertRemap[i] = vi;
    }

    const index = geometry.index;
    const triCount = index ? Math.floor(index.length / 3) : Math.floor(pos.count / 3);
    const faces: EditableFace[] = [];

    for (let t = 0; t < triCount; t++) {
      const i0 = vertRemap[index ? (index[t * 3] ?? 0) : t * 3]!;
      const i1 = vertRemap[index ? (index[t * 3 + 1] ?? 0) : t * 3 + 1]!;
      const i2 = vertRemap[index ? (index[t * 3 + 2] ?? 0) : t * 3 + 2]!;
      if (i0 !== i1 && i1 !== i2 && i0 !== i2) {
        faces.push({ vertices: [i0, i1, i2] });
      }
    }

    return HalfEdgeMesh.fromVerticesAndFaces(weldedVerts, faces);
  }

  getFaceVertices(faceIndex: number): number[] {
    const face = this.faces[faceIndex];
    if (!face) return [];
    const result: number[] = [];
    const start = face.halfEdge;
    let curr = start;
    let guard = 0;
    while (guard < 256) {
      const he = this.halfEdges[curr];
      if (!he) break;
      result.push(he.origin);
      curr = he.next;
      if (curr === start) break;
      guard++;
    }
    return result;
  }

  getEdgeFaces(edgeIndex: number): number[] {
    const edge = this.edges[edgeIndex];
    if (!edge) return [];
    const out: number[] = [];
    for (const he of this.halfEdges) {
      if (he.edge === edgeIndex && he.face >= 0 && !out.includes(he.face)) {
        out.push(he.face);
      }
    }
    return out;
  }

  isBoundaryEdge(edgeIndex: number): boolean {
    const edge = this.edges[edgeIndex];
    if (!edge) return false;
    const he = this.halfEdges[edge.halfEdge];
    return Boolean(he && he.twin === -1 && this.getEdgeFaces(edgeIndex).length === 1);
  }

  getVertexFaces(vertexIndex: number): number[] {
    const out: number[] = [];
    for (const he of this.halfEdges) {
      if (he.origin === vertexIndex && he.face >= 0 && !out.includes(he.face)) {
        out.push(he.face);
      }
    }
    return out;
  }

  getVertexNeighbors(vertexIndex: number): number[] {
    const neighbors = new Set<number>();
    for (const he of this.halfEdges) {
      if (he.origin === vertexIndex) {
        const next = this.halfEdges[he.next];
        if (next) neighbors.add(next.origin);
      } else {
        const next = this.halfEdges[he.next];
        if (next && next.origin === vertexIndex) {
          neighbors.add(he.origin);
        }
      }
    }
    return Array.from(neighbors);
  }

  findBoundaryLoops(): number[][] {
    const boundaryNextByOrigin = new Map<number, number[]>();
    for (const he of this.halfEdges) {
      if (he.twin !== -1) continue;
      const dest = this.halfEdges[he.next]?.origin;
      if (dest === undefined) continue;
      const list = boundaryNextByOrigin.get(he.origin) ?? [];
      list.push(dest);
      boundaryNextByOrigin.set(he.origin, list);
    }

    const visitedEdges = new Set<string>();
    const loops: number[][] = [];
    for (const [startOrigin, targets] of boundaryNextByOrigin) {
      for (const firstTarget of targets) {
        const firstKey = `${startOrigin}->${firstTarget}`;
        if (visitedEdges.has(firstKey)) continue;

        const loop: number[] = [startOrigin];
        let curr = startOrigin;
        let next = firstTarget;
        let guard = 0;
        while (guard < 4096) {
          const edgeKey = `${curr}->${next}`;
          if (visitedEdges.has(edgeKey)) break;
          visitedEdges.add(edgeKey);
          if (next === startOrigin) break;
          loop.push(next);
          const candidates = boundaryNextByOrigin.get(next);
          if (!candidates || candidates.length === 0) break;
          const candidate = candidates.find((c) => !visitedEdges.has(`${next}->${c}`));
          if (candidate === undefined) break;
          curr = next;
          next = candidate;
          guard++;
        }
        if (loop.length >= 3) loops.push(loop);
      }
    }
    return loops;
  }

  /**
   * Walks across opposite quad edges to find continuous edge-ring indices starting at `edgeIndex`.
   */
  findEdgeRing(edgeIndex: number, maxSteps = 256): number[] {
    const startEdge = this.edges[edgeIndex];
    if (!startEdge) return [];
    const ringEdges = new Set<number>([edgeIndex]);

    const walkDirection = (startHeId: number): void => {
      let currHeId = startHeId;
      for (let s = 0; s < maxSteps; s++) {
        const he = this.halfEdges[currHeId];
        if (!he || he.face === -1) break;
        if (this.getFaceVertices(he.face).length !== 4) break;
        const opp = this.halfEdges[he.next]?.next;
        if (opp === undefined) break;
        const oppEdge = this.halfEdges[opp]?.edge;
        if (oppEdge === undefined || ringEdges.has(oppEdge)) break;
        ringEdges.add(oppEdge);
        const oppTwin = this.halfEdges[opp]?.twin;
        if (oppTwin === undefined || oppTwin === -1) break;
        currHeId = oppTwin;
      }
    };

    walkDirection(startEdge.halfEdge);
    const twinId = this.halfEdges[startEdge.halfEdge]?.twin ?? -1;
    if (twinId !== -1) walkDirection(twinId);
    return Array.from(ringEdges);
  }

  /**
   * Walks longitudinally through valence-4 quad vertices (`next -> twin -> next`) to collect a continuous edge loop.
   */
  findEdgeLoop(edgeIndex: number, maxSteps = 256): number[] {
    const startEdge = this.edges[edgeIndex];
    if (!startEdge) return [];
    const loopEdges = new Set<number>([edgeIndex]);

    const stepForward = (startHeId: number): void => {
      let currId = startHeId;
      for (let s = 0; s < maxSteps; s++) {
        const he = this.halfEdges[currId];
        if (!he) break;
        const destVert = this.halfEdges[he.next]?.origin;
        if (destVert === undefined || this.getVertexNeighbors(destVert).length !== 4) break;
        const turn1 = this.halfEdges[he.next];
        if (!turn1 || turn1.twin === -1) break;
        const straight = this.halfEdges[turn1.twin]?.next;
        if (straight === undefined) break;
        const straightHe = this.halfEdges[straight];
        if (!straightHe || loopEdges.has(straightHe.edge)) break;
        loopEdges.add(straightHe.edge);
        currId = straight;
      }
    };

    stepForward(startEdge.halfEdge);
    const twinId = this.halfEdges[startEdge.halfEdge]?.twin ?? -1;
    if (twinId !== -1) stepForward(twinId);
    return Array.from(loopEdges);
  }

  analyzeTopology(): TopologyReport {
    const issues: string[] = [];
    let triangleCount = 0;
    let quadCount = 0;
    let ngonCount = 0;

    for (let fi = 0; fi < this.faces.length; fi++) {
      const count = this.getFaceVertices(fi).length;
      if (count === 3) triangleCount++;
      else if (count === 4) quadCount++;
      else if (count > 4) ngonCount++;
    }

    const edgeHalfEdgeCounts = new Int32Array(this.edges.length);
    for (const he of this.halfEdges) {
      edgeHalfEdgeCounts[he.edge] = (edgeHalfEdgeCounts[he.edge] ?? 0) + 1;
    }

    let boundaryEdgeCount = 0;
    let nonManifoldEdgeCount = this.nonManifoldDirectedKeys;
    for (let ei = 0; ei < this.edges.length; ei++) {
      const c = edgeHalfEdgeCounts[ei] ?? 0;
      if (c === 1) boundaryEdgeCount++;
      else if (c > 2) nonManifoldEdgeCount++;
    }

    let isolatedVertexCount = 0;
    for (const v of this.vertices) {
      if (v.halfEdge === -1) isolatedVertexCount++;
    }

    if (nonManifoldEdgeCount > 0) {
      issues.push(`${nonManifoldEdgeCount} non-manifold edge(s) shared by >2 faces or duplicate winding.`);
    }
    if (isolatedVertexCount > 0) {
      issues.push(`${isolatedVertexCount} isolated unused vertex(es).`);
    }

    const vertexCount = this.vertices.length;
    const edgeCount = this.edges.length;
    const faceCount = this.faces.length;
    const eulerCharacteristic = vertexCount - edgeCount + faceCount;

    return {
      vertexCount,
      edgeCount,
      halfEdgeCount: this.halfEdges.length,
      faceCount,
      triangleCount,
      quadCount,
      ngonCount,
      boundaryEdgeCount,
      nonManifoldEdgeCount,
      isolatedVertexCount,
      eulerCharacteristic,
      isManifold: nonManifoldEdgeCount === 0 && isolatedVertexCount === 0 && faceCount > 0,
      isClosed: boundaryEdgeCount === 0 && nonManifoldEdgeCount === 0 && faceCount > 0,
      issues,
    };
  }

  /**
   * Returns whether enclosed signed volume was negative and flipped outward winding into a repaired clone.
   */
  repairNormalsOutward(): HalfEdgeMesh {
    let signedVol6 = 0;
    const faceLists: EditableFace[] = [];
    for (let fi = 0; fi < this.faces.length; fi++) {
      const verts = this.getFaceVertices(fi);
      faceLists.push({ vertices: verts });
      if (verts.length < 3) continue;
      const p0 = this.vertices[verts[0]!]!.position;
      for (let i = 1; i < verts.length - 1; i++) {
        const p1 = this.vertices[verts[i]!]!.position;
        const p2 = this.vertices[verts[i + 1]!]!.position;
        signedVol6 += p0.dot(p1.clone().cross(p2));
      }
    }
    const baseVerts = this.vertices.map((v) => v.position);
    if (signedVol6 >= 0) {
      return HalfEdgeMesh.fromVerticesAndFaces(baseVerts, faceLists);
    }
    return HalfEdgeMesh.fromVerticesAndFaces(
      baseVerts,
      faceLists.map((f) => ({ vertices: [...f.vertices].reverse() })),
    );
  }

  toBufferGeometry(options: { uvScale?: number; computeTangents?: boolean } = {}): BufferGeometry {
    const uvScale = options.uvScale ?? 1.0;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let fi = 0; fi < this.faces.length; fi++) {
      const verts = this.getFaceVertices(fi);
      if (verts.length < 3) continue;

      const a = this.vertices[verts[0]!]!.position;
      const b = this.vertices[verts[1]!]!.position;
      const c = this.vertices[verts[2]!]!.position;
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      if (normal.lengthSquared() < 1e-12) normal.set(0, 1, 0);
      else normal.normalize();

      const cornerStart = positions.length / 3;
      for (const vi of verts) {
        const p = this.vertices[vi]!.position;
        positions.push(p.x, p.y, p.z);
        normals.push(normal.x, normal.y, normal.z);
        const [u, v] = projectPlanarUv(p, normal, uvScale);
        uvs.push(u, v);
      }

      for (let i = 1; i < verts.length - 1; i++) {
        indices.push(cornerStart, cornerStart + i, cornerStart + i + 1);
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    if (options.computeTangents ?? true) {
      geometry.computeTangents();
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
