import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import { HalfEdgeMesh } from './HalfEdgeMesh.js';

export interface EditableFace {
  vertices: number[];
}

export interface EditableExportOptions {
  uvScale?: number;
  flatShaded?: boolean;
  computeTangents?: boolean;
}

function projectBoxUv(pos: Vector3, normal: Vector3, scale: number): readonly [number, number] {
  const ax = Math.abs(normal.x);
  const ay = Math.abs(normal.y);
  const az = Math.abs(normal.z);
  if (ay >= ax && ay >= az) return [pos.x * scale + 0.5, pos.z * scale + 0.5];
  if (ax >= ay && ax >= az) return [pos.z * scale + 0.5, pos.y * scale + 0.5];
  return [pos.x * scale + 0.5, pos.y * scale + 0.5];
}

export class EditableMesh {
  readonly vertices: Vector3[] = [];
  readonly faces: EditableFace[] = [];

  static createBox(width = 1, height = 1, depth = 1): EditableMesh {
    const mesh = new EditableMesh();
    const hx = width * 0.5;
    const hy = height * 0.5;
    const hz = depth * 0.5;
    mesh.vertices.push(
      new Vector3(-hx, -hy, hz),
      new Vector3(hx, -hy, hz),
      new Vector3(hx, hy, hz),
      new Vector3(-hx, hy, hz),
      new Vector3(-hx, -hy, -hz),
      new Vector3(hx, -hy, -hz),
      new Vector3(hx, hy, -hz),
      new Vector3(-hx, hy, -hz),
    );
    mesh.faces.push(
      { vertices: [0, 1, 2, 3] }, // front
      { vertices: [5, 4, 7, 6] }, // back
      { vertices: [3, 2, 6, 7] }, // top
      { vertices: [4, 5, 1, 0] }, // bottom
      { vertices: [1, 5, 6, 2] }, // right
      { vertices: [4, 0, 3, 7] }, // left
    );
    return mesh;
  }

  static fromBufferGeometry(geometry: BufferGeometry, weldEpsilon = 1e-5): EditableMesh {
    const he = HalfEdgeMesh.fromBufferGeometry(geometry, weldEpsilon);
    const out = new EditableMesh();
    for (const v of he.vertices) out.vertices.push(v.position.clone());
    for (let fi = 0; fi < he.faces.length; fi++) {
      out.faces.push({ vertices: he.getFaceVertices(fi) });
    }
    return out;
  }

  toHalfEdgeMesh(): HalfEdgeMesh {
    return HalfEdgeMesh.fromEditableMesh(this);
  }

  computeFaceNormal(faceIndex: number): Vector3 {
    const face = this.faces[faceIndex];
    if (!face || face.vertices.length < 3) {
      throw new RangeError(`Invalid face index ${faceIndex}.`);
    }
    const a = this.vertices[face.vertices[0]!]!;
    const b = this.vertices[face.vertices[1]!]!;
    const c = this.vertices[face.vertices[2]!]!;
    const ab = b.clone().sub(a);
    const ac = c.clone().sub(a);
    const n = ab.cross(ac);
    return n.lengthSquared() < 1e-12 ? new Vector3(0, 1, 0) : n.normalize();
  }

  computeFaceCentroid(faceIndex: number): Vector3 {
    const face = this.faces[faceIndex];
    if (!face || face.vertices.length === 0) {
      throw new RangeError(`Invalid face index ${faceIndex}.`);
    }
    const c = new Vector3();
    for (const vi of face.vertices) c.add(this.vertices[vi]!);
    return c.divideScalar(face.vertices.length);
  }

  /**
   * Merges coincident vertices within `epsilon` and prunes degenerate polygons.
   */
  weldVertices(epsilon = 1e-5): this {
    const inv = 1 / Math.max(1e-7, epsilon);
    const nextVerts: Vector3[] = [];
    const lookup = new Map<string, number>();
    const remap = new Int32Array(this.vertices.length);

    for (let i = 0; i < this.vertices.length; i++) {
      const p = this.vertices[i]!;
      const key = `${Math.round(p.x * inv)},${Math.round(p.y * inv)},${Math.round(p.z * inv)}`;
      let mapped = lookup.get(key);
      if (mapped === undefined) {
        mapped = nextVerts.length;
        lookup.set(key, mapped);
        nextVerts.push(p.clone());
      }
      remap[i] = mapped;
    }

    const nextFaces: EditableFace[] = [];
    for (const f of this.faces) {
      const dedup: number[] = [];
      for (const vi of f.vertices) {
        const mapped = remap[vi]!;
        if (dedup.length === 0 || dedup[dedup.length - 1] !== mapped) {
          dedup.push(mapped);
        }
      }
      if (dedup.length > 1 && dedup[0] === dedup[dedup.length - 1]) {
        dedup.pop();
      }
      if (dedup.length >= 3) {
        nextFaces.push({ vertices: dedup });
      }
    }

    this.vertices.length = 0;
    this.vertices.push(...nextVerts);
    this.faces.length = 0;
    this.faces.push(...nextFaces);
    return this;
  }

  extrudeFace(faceIndex: number, distance: number): number[] {
    const face = this.faces[faceIndex];
    if (!face || face.vertices.length < 3) {
      throw new RangeError(`Invalid face index ${faceIndex}.`);
    }
    const normal = this.computeFaceNormal(faceIndex);
    const offset = normal.multiplyScalar(distance);
    const original = [...face.vertices];
    const extrudedIndices: number[] = [];

    for (const vi of original) {
      const v = this.vertices[vi]!.clone().add(offset);
      extrudedIndices.push(this.vertices.length);
      this.vertices.push(v);
    }

    face.vertices = [...extrudedIndices];

    const n = original.length;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      this.faces.push({
        vertices: [original[i]!, original[next]!, extrudedIndices[next]!, extrudedIndices[i]!],
      });
    }
    return extrudedIndices;
  }

  insetFace(faceIndex: number, factor = 0.25): number[] {
    if (factor <= 0 || factor >= 1) {
      throw new RangeError('Inset factor must be between 0 and 1 (exclusive).');
    }
    const face = this.faces[faceIndex];
    if (!face || face.vertices.length < 3) {
      throw new RangeError(`Invalid face index ${faceIndex}.`);
    }
    const original = [...face.vertices];
    const center = this.computeFaceCentroid(faceIndex);

    const innerIndices: number[] = [];
    for (const vi of original) {
      const v = this.vertices[vi]!;
      innerIndices.push(this.vertices.length);
      this.vertices.push(
        new Vector3(
          v.x + (center.x - v.x) * factor,
          v.y + (center.y - v.y) * factor,
          v.z + (center.z - v.z) * factor,
        ),
      );
    }

    face.vertices = [...innerIndices];
    const n = original.length;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      this.faces.push({
        vertices: [original[i]!, original[next]!, innerIndices[next]!, innerIndices[i]!],
      });
    }
    return innerIndices;
  }

  /**
   * Hard-surface face chamfer combining inset and face normal offset.
   */
  bevelFace(faceIndex: number, insetFactor = 0.14, depthOffset = 0.08): number[] {
    const n = this.computeFaceNormal(faceIndex);
    const inner = this.insetFace(faceIndex, insetFactor);
    const delta = n.multiplyScalar(depthOffset);
    for (const vi of inner) {
      this.vertices[vi]!.add(delta);
    }
    return inner;
  }

  /**
   * Chamfers every edge across the mesh simultaneously, creating crisp beveled hard-surface edges
   * and convex vertex corner caps while preserving closed manifold winding.
   */
  bevelAllEdges(width = 0.06): this {
    if (!Number.isFinite(width) || width <= 0) {
      throw new RangeError('bevelAllEdges width must be positive.');
    }

    const oldVerts = this.vertices.map((v) => v.clone());
    const oldFaces = this.faces.map((f) => ({ vertices: [...f.vertices] }));
    const oldFaceNormals = oldFaces.map((_, fi) => this.computeFaceNormal(fi));

    const newVerts: Vector3[] = [];
    const cornerMap = new Map<string, number>();
    const edgeOwners = new Map<string, Array<{ fi: number; a: number; b: number }>>();
    const vertexCorners = Array.from(
      { length: oldVerts.length },
      () => [] as Array<{ fi: number; cIdx: number }>,
    );

    const nextFaces: EditableFace[] = [];

    for (let fi = 0; fi < oldFaces.length; fi++) {
      const verts = oldFaces[fi]!.vertices;
      const n = verts.length;
      if (n < 3) continue;

      const shrunkFace: number[] = [];
      for (let i = 0; i < n; i++) {
        const vi = verts[i]!;
        const vPrev = oldVerts[verts[(i + n - 1) % n]!]!;
        const vCurr = oldVerts[vi]!;
        const vNext = oldVerts[verts[(i + 1) % n]!]!;

        const ePrev = vPrev.clone().sub(vCurr);
        const eNext = vNext.clone().sub(vCurr);
        const lenPrev = ePrev.length();
        const lenNext = eNext.length();
        const stepPrev = lenPrev > 1e-6 ? Math.min(width, lenPrev * 0.35) / lenPrev : 0;
        const stepNext = lenNext > 1e-6 ? Math.min(width, lenNext * 0.35) / lenNext : 0;

        const cPos = vCurr
          .clone()
          .addScaledVector(ePrev, stepPrev)
          .addScaledVector(eNext, stepNext);
        const cIdx = newVerts.length;
        newVerts.push(cPos);
        cornerMap.set(`${fi}:${vi}`, cIdx);
        shrunkFace.push(cIdx);
        vertexCorners[vi]!.push({ fi, cIdx });

        const dest = verts[(i + 1) % n]!;
        const lo = Math.min(vi, dest);
        const hi = Math.max(vi, dest);
        const eKey = `${lo}:${hi}`;
        const list = edgeOwners.get(eKey) ?? [];
        list.push({ fi, a: vi, b: dest });
        edgeOwners.set(eKey, list);
      }

      nextFaces.push({ vertices: shrunkFace });
    }

    // Create chamfer quad strips across every shared manifold edge
    for (const owners of edgeOwners.values()) {
      if (owners.length !== 2) continue;
      const e0 = owners[0]!;
      const e1 = owners[1]!;
      const ca0 = cornerMap.get(`${e0.fi}:${e0.a}`);
      const cb0 = cornerMap.get(`${e0.fi}:${e0.b}`);
      const ca1 = cornerMap.get(`${e1.fi}:${e0.a}`);
      const cb1 = cornerMap.get(`${e1.fi}:${e0.b}`);
      if (ca0 !== undefined && cb0 !== undefined && ca1 !== undefined && cb1 !== undefined) {
        nextFaces.push({ vertices: [ca0, ca1, cb1, cb0] });
      }
    }

    // Create oriented corner cap polygons at each vertex sharing >= 3 faces
    for (let vi = 0; vi < oldVerts.length; vi++) {
      const list = vertexCorners[vi]!;
      if (list.length < 3) continue;

      const nAvg = new Vector3();
      for (const item of list) nAvg.add(oldFaceNormals[item.fi]!);
      if (nAvg.lengthSquared() < 1e-10) nAvg.set(0, 1, 0);
      else nAvg.normalize();

      const center = oldVerts[vi]!;
      const refAxis = Math.abs(nAvg.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
      const tan = refAxis.clone().cross(nAvg).normalize();
      const bitan = nAvg.clone().cross(tan).normalize();

      const sorted = [...list].sort((lhs, rhs) => {
        const dL = newVerts[lhs.cIdx]!.clone().sub(center);
        const dR = newVerts[rhs.cIdx]!.clone().sub(center);
        return Math.atan2(dL.dot(bitan), dL.dot(tan)) - Math.atan2(dR.dot(bitan), dR.dot(tan));
      });

      const verts = sorted.map((s) => s.cIdx);
      const p0 = newVerts[verts[0]!]!;
      const p1 = newVerts[verts[1]!]!;
      const p2 = newVerts[verts[2]!]!;
      const capNormal = p1.clone().sub(p0).cross(p2.clone().sub(p0));
      if (capNormal.dot(nAvg) < 0) verts.reverse();
      nextFaces.push({ vertices: verts });
    }

    this.vertices.length = 0;
    this.vertices.push(...newVerts);
    this.faces.length = 0;
    this.faces.push(...nextFaces);
    return this;
  }

  /**
   * Connects two opposing faces of equal vertex count with a watertight quad loop and removes the interior caps.
   */
  bridgeFaces(faceIdxA: number, faceIdxB: number): number[] {
    if (faceIdxA === faceIdxB) {
      throw new RangeError('Cannot bridge a face to itself.');
    }
    const fA = this.faces[faceIdxA];
    const fB = this.faces[faceIdxB];
    if (!fA || !fB || fA.vertices.length !== fB.vertices.length || fA.vertices.length < 3) {
      throw new RangeError('bridgeFaces requires two valid faces with matching vertex counts.');
    }

    const vertsA = [...fA.vertices];
    const vertsB = [...fB.vertices].reverse(); // opposite face normal orientation aligns around loop
    const n = vertsA.length;

    // Pick cyclic rotation of vertsB minimizing edge-bridge twist
    let bestShift = 0;
    let bestDistSum = Infinity;
    for (let shift = 0; shift < n; shift++) {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        sum += this.vertices[vertsA[i]!]!.distanceToSquared(this.vertices[vertsB[(i + shift) % n]!]!);
      }
      if (sum < bestDistSum) {
        bestDistSum = sum;
        bestShift = shift;
      }
    }

    // Remove the two interior capped faces first, then emit properly oriented outward bridge quads
    const high = Math.max(faceIdxA, faceIdxB);
    const low = Math.min(faceIdxA, faceIdxB);
    this.faces.splice(high, 1);
    this.faces.splice(low, 1);

    const createdIndices: number[] = [];
    for (let i = 0; i < n; i++) {
      const a0 = vertsA[i]!;
      const a1 = vertsA[(i + 1) % n]!;
      const b0 = vertsB[(i + bestShift) % n]!;
      const b1 = vertsB[(i + 1 + bestShift) % n]!;
      createdIndices.push(this.faces.length);
      this.faces.push({ vertices: [a0, a1, b1, b0] });
    }
    return createdIndices;
  }

  /**
   * Bilinear quad midpoint split (sharp cage preserve).
   */
  subdivide(): this {
    const oldFaces = [...this.faces];
    this.faces.length = 0;
    const edgeMidpoints = new Map<string, number>();

    const getMidpoint = (a: number, b: number): number => {
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const existing = edgeMidpoints.get(key);
      if (existing !== undefined) return existing;
      const va = this.vertices[a]!;
      const vb = this.vertices[b]!;
      const idx = this.vertices.length;
      this.vertices.push(new Vector3((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5));
      edgeMidpoints.set(key, idx);
      return idx;
    };

    for (const face of oldFaces) {
      const n = face.vertices.length;
      if (n < 3) continue;
      const center = new Vector3();
      for (const vi of face.vertices) center.add(this.vertices[vi]!);
      center.divideScalar(n);
      const centerIdx = this.vertices.length;
      this.vertices.push(center);

      const mids = face.vertices.map((vi, i) => getMidpoint(vi, face.vertices[(i + 1) % n]!));
      for (let i = 0; i < n; i++) {
        const prevMid = mids[(i + n - 1) % n]!;
        this.faces.push({
          vertices: [prevMid, face.vertices[i]!, mids[i]!, centerIdx],
        });
      }
    }
    return this;
  }

  /**
   * Smooth Catmull-Clark subdivision surface refinement turning coarse cages into C2-smooth quads.
   */
  subdivideCatmullClark(iterations = 1): this {
    const steps = Math.max(1, Math.min(4, Math.floor(iterations)));
    for (let step = 0; step < steps; step++) {
      const oldVerts = this.vertices.map((v) => v.clone());
      const oldFaces = this.faces.map((f) => ({ vertices: [...f.vertices] }));

      // Compute face centroids
      const facePoints: Vector3[] = [];
      const vertIncidentFaces = Array.from({ length: oldVerts.length }, () => [] as number[]);
      const edgeAdj = new Map<string, { a: number; b: number; faces: number[]; pointIdx: number }>();

      for (let fi = 0; fi < oldFaces.length; fi++) {
        const verts = oldFaces[fi]!.vertices;
        const fp = new Vector3();
        for (let i = 0; i < verts.length; i++) {
          const vi = verts[i]!;
          fp.add(oldVerts[vi]!);
          vertIncidentFaces[vi]!.push(fi);

          const nextVi = verts[(i + 1) % verts.length]!;
          const lo = Math.min(vi, nextVi);
          const hi = Math.max(vi, nextVi);
          const key = `${lo}:${hi}`;
          let rec = edgeAdj.get(key);
          if (!rec) {
            rec = { a: lo, b: hi, faces: [], pointIdx: -1 };
            edgeAdj.set(key, rec);
          }
          rec.faces.push(fi);
        }
        fp.divideScalar(Math.max(1, verts.length));
        facePoints.push(fp);
      }

      const nextVerts: Vector3[] = [];

      // 1. Update original vertices via Catmull-Clark stencil
      const vertEdges = Array.from(
        { length: oldVerts.length },
        () => [] as { a: number; b: number; faces: number[]; pointIdx: number }[],
      );
      for (const rec of edgeAdj.values()) {
        vertEdges[rec.a]!.push(rec);
        vertEdges[rec.b]!.push(rec);
      }

      for (let vi = 0; vi < oldVerts.length; vi++) {
        const p = oldVerts[vi]!;
        const incFaces = vertIncidentFaces[vi]!;
        const incEdges = vertEdges[vi]!;
        const boundaryEdges = incEdges.filter((e) => e.faces.length === 1);

        if (boundaryEdges.length >= 2) {
          const updated = p.clone().multiplyScalar(0.5);
          for (let i = 0; i < 2; i++) {
            const be = boundaryEdges[i]!;
            const other = be.a === vi ? oldVerts[be.b]! : oldVerts[be.a]!;
            updated.addScaledVector(p.clone().add(other).multiplyScalar(0.5), 0.25);
          }
          nextVerts.push(updated);
        } else {
          const n = incFaces.length;
          if (n === 0 || incEdges.length !== n) {
            nextVerts.push(p.clone());
            continue;
          }
          const avgF = new Vector3();
          for (const fi of incFaces) avgF.add(facePoints[fi]!);
          avgF.divideScalar(n);

          const avgR = new Vector3();
          for (const e of incEdges) {
            avgR.add(oldVerts[e.a]!.clone().add(oldVerts[e.b]!).multiplyScalar(0.5));
          }
          avgR.divideScalar(n);

          const smoothed = avgF
            .clone()
            .addScaledVector(avgR, 2)
            .addScaledVector(p, n - 3)
            .divideScalar(n);
          nextVerts.push(smoothed);
        }
      }

      // 2. Append face points
      const facePointIndices: number[] = [];
      for (const fp of facePoints) {
        facePointIndices.push(nextVerts.length);
        nextVerts.push(fp);
      }

      // 3. Append edge points
      for (const rec of edgeAdj.values()) {
        const ep = oldVerts[rec.a]!.clone().add(oldVerts[rec.b]!);
        if (rec.faces.length === 2) {
          ep.add(facePoints[rec.faces[0]!]!).add(facePoints[rec.faces[1]!]!).multiplyScalar(0.25);
        } else {
          ep.multiplyScalar(0.5);
        }
        rec.pointIdx = nextVerts.length;
        nextVerts.push(ep);
      }

      // 4. Emit subdivided quad faces
      const nextFaces: EditableFace[] = [];
      for (let fi = 0; fi < oldFaces.length; fi++) {
        const verts = oldFaces[fi]!.vertices;
        const n = verts.length;
        if (n < 3) continue;
        const fpIdx = facePointIndices[fi]!;

        const edgePts: number[] = [];
        for (let i = 0; i < n; i++) {
          const a = verts[i]!;
          const b = verts[(i + 1) % n]!;
          const key = a < b ? `${a}:${b}` : `${b}:${a}`;
          edgePts.push(edgeAdj.get(key)!.pointIdx);
        }

        for (let i = 0; i < n; i++) {
          const prevEdgePt = edgePts[(i + n - 1) % n]!;
          const currVert = verts[i]!;
          const currEdgePt = edgePts[i]!;
          nextFaces.push({ vertices: [prevEdgePt, currVert, currEdgePt, fpIdx] });
        }
      }

      this.vertices.length = 0;
      this.vertices.push(...nextVerts);
      this.faces.length = 0;
      this.faces.push(...nextFaces);
    }
    return this;
  }

  toBufferGeometry(options: EditableExportOptions = {}): BufferGeometry {
    const uvScale = options.uvScale ?? 1.0;
    const flatShaded = options.flatShaded ?? true;

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    if (!flatShaded) {
      // Smooth shared vertex normals with planar box projection UVs
      const accumNormals = Array.from({ length: this.vertices.length }, () => new Vector3());
      for (let fi = 0; fi < this.faces.length; fi++) {
        const fn = this.computeFaceNormal(fi);
        for (const vi of this.faces[fi]!.vertices) {
          accumNormals[vi]!.add(fn);
        }
      }
      for (let vi = 0; vi < this.vertices.length; vi++) {
        const v = this.vertices[vi]!;
        const n = accumNormals[vi]!;
        if (n.lengthSquared() < 1e-12) n.set(0, 1, 0);
        else n.normalize();
        positions.push(v.x, v.y, v.z);
        normals.push(n.x, n.y, n.z);
        const [u, vCoord] = projectBoxUv(v, n, uvScale);
        uvs.push(u, vCoord);
      }
      for (const face of this.faces) {
        if (face.vertices.length < 3) continue;
        for (let i = 1; i < face.vertices.length - 1; i++) {
          indices.push(face.vertices[0]!, face.vertices[i]!, face.vertices[i + 1]!);
        }
      }
    } else {
      for (let fi = 0; fi < this.faces.length; fi++) {
        const face = this.faces[fi]!;
        if (face.vertices.length < 3) continue;
        const normal = this.computeFaceNormal(fi);
        const baseIdx = positions.length / 3;
        for (const vi of face.vertices) {
          const v = this.vertices[vi]!;
          positions.push(v.x, v.y, v.z);
          normals.push(normal.x, normal.y, normal.z);
          const [u, vCoord] = projectBoxUv(v, normal, uvScale);
          uvs.push(u, vCoord);
        }
        for (let i = 1; i < face.vertices.length - 1; i++) {
          indices.push(baseIdx, baseIdx + i, baseIdx + i + 1);
        }
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geometry.setIndex(indices);
    if ((options.computeTangents ?? true) && indices.length >= 3) {
      geometry.computeTangents();
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
