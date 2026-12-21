import { BufferAttribute, BufferGeometry, MeshTriangleBVH } from '@aether3d/geometry';
import { Vector3, clamp, lerp } from '@aether3d/math';
import { EditableMesh, type EditableFace } from './EditableMesh.js';
import { smoothLaplacian, smoothTaubin } from './SubdivisionAndNormals.js';

export type SculptBrushKind =
  | 'draw'
  | 'clay'
  | 'grab'
  | 'inflate'
  | 'pinch'
  | 'flatten'
  | 'crease'
  | 'smooth'
  | 'scrape'
  | 'polish'
  | 'custom';

export interface SculptBrushSpec {
  readonly kind: SculptBrushKind;
  readonly hitPosition: Vector3;
  readonly hitNormal: Vector3;
  readonly dragDelta?: Vector3;
  readonly radius: number;
  readonly strength: number;
  readonly invert?: boolean;
  readonly lockFaceSet?: number;
  readonly customFalloff?: (normalizedDist: number, currentOffset: Vector3) => number;
}

export interface SculptLayer {
  readonly id: string;
  weight: number;
  readonly offsets: Float32Array;
}

/**
 * Sculptable mesh representation with per-vertex masks, face sets, symmetry mirroring,
 * non-destructive sculpt layers, 11 brush kernels, dyntopo refinement, and surface-nets voxel remeshing.
 */
export class SculptMesh {
  readonly vertices: Vector3[];
  readonly faces: EditableFace[];
  readonly vertexNormals: Vector3[];
  readonly mask: Float32Array;
  readonly faceSets: Int32Array;
  readonly layers = new Map<string, SculptLayer>();
  symmetryX = false;
  symmetryY = false;
  symmetryZ = false;
  private activeLayerId: string | null = null;

  constructor(source: EditableMesh) {
    this.vertices = source.vertices.map((v) => v.clone());
    this.faces = source.faces.map((f) => ({ vertices: [...f.vertices] }));
    this.vertexNormals = source.vertices.map(() => new Vector3(0, 1, 0));
    this.mask = new Float32Array(this.vertices.length);
    this.faceSets = new Int32Array(this.faces.length);
    this.recomputeNormals();
  }

  addLayer(id: string, weight = 1.0): this {
    this.layers.set(id, { id, weight, offsets: new Float32Array(this.vertices.length * 3) });
    this.activeLayerId = id;
    return this;
  }

  setActiveLayer(id: string | null): void {
    this.activeLayerId = id;
  }

  setMaskBox(min: Vector3, max: Vector3, maskWeight = 1.0): void {
    const w = clamp(maskWeight, 0, 1);
    for (let i = 0; i < this.vertices.length; i++) {
      const v = this.vertices[i]!;
      if (v.x >= min.x && v.x <= max.x && v.y >= min.y && v.y <= max.y && v.z >= min.z && v.z <= max.z) {
        this.mask[i] = w;
      }
    }
  }

  clearMask(): void {
    this.mask.fill(0);
  }

  assignFaceSet(faceIndices: readonly number[], setId: number): void {
    for (const fi of faceIndices) {
      if (fi >= 0 && fi < this.faceSets.length) this.faceSets[fi] = setId;
    }
  }

  recomputeNormals(): void {
    for (const n of this.vertexNormals) n.set(0, 0, 0);
    for (const f of this.faces) {
      if (f.vertices.length < 3) continue;
      const a = this.vertices[f.vertices[0]!]!;
      const b = this.vertices[f.vertices[1]!]!;
      const c = this.vertices[f.vertices[2]!]!;
      const fn = b.clone().sub(a).cross(c.clone().sub(a));
      for (const vi of f.vertices) this.vertexNormals[vi]?.add(fn);
    }
    for (const n of this.vertexNormals) {
      if (n.lengthSquared() < 1e-10) n.set(0, 1, 0);
      else n.normalize();
    }
  }

  applyBrushStroke(spec: SculptBrushSpec): number {
    const hits: Array<{ pos: Vector3; nrm: Vector3; drag: Vector3 }> = [
      {
        pos: spec.hitPosition.clone(),
        nrm: spec.hitNormal.clone().normalize(),
        drag: spec.dragDelta?.clone() ?? new Vector3(),
      },
    ];
    if (this.symmetryX) {
      hits.push({
        pos: new Vector3(-spec.hitPosition.x, spec.hitPosition.y, spec.hitPosition.z),
        nrm: new Vector3(-spec.hitNormal.x, spec.hitNormal.y, spec.hitNormal.z).normalize(),
        drag: spec.dragDelta ? new Vector3(-spec.dragDelta.x, spec.dragDelta.y, spec.dragDelta.z) : new Vector3(),
      });
    }
    if (this.symmetryY) {
      hits.push({
        pos: new Vector3(spec.hitPosition.x, -spec.hitPosition.y, spec.hitPosition.z),
        nrm: new Vector3(spec.hitNormal.x, -spec.hitNormal.y, spec.hitNormal.z).normalize(),
        drag: spec.dragDelta ? new Vector3(spec.dragDelta.x, -spec.dragDelta.y, spec.dragDelta.z) : new Vector3(),
      });
    }
    if (this.symmetryZ) {
      hits.push({
        pos: new Vector3(spec.hitPosition.x, spec.hitPosition.y, -spec.hitPosition.z),
        nrm: new Vector3(spec.hitNormal.x, spec.hitNormal.y, -spec.hitNormal.z).normalize(),
        drag: spec.dragDelta ? new Vector3(spec.dragDelta.x, spec.dragDelta.y, -spec.dragDelta.z) : new Vector3(),
      });
    }

    const lockedVerts = new Uint8Array(this.vertices.length);
    if (spec.lockFaceSet !== undefined) {
      lockedVerts.fill(1);
      for (let fi = 0; fi < this.faces.length; fi++) {
        if (this.faceSets[fi] === spec.lockFaceSet) {
          for (const vi of this.faces[fi]!.vertices) lockedVerts[vi] = 0;
        }
      }
    }

    const r = Math.max(1e-4, spec.radius);
    const sign = spec.invert ? -1 : 1;
    const str = clamp(spec.strength, 0.005, 1.5) * sign;
    let totalMoved = 0;

    // Neighbor list built lazily for smooth/polish strokes
    const needNeighbors = spec.kind === 'smooth' || spec.kind === 'polish';
    let neighbors: Set<number>[] | null = null;
    if (needNeighbors) {
      neighbors = Array.from({ length: this.vertices.length }, () => new Set<number>());
      for (const f of this.faces) {
        for (let i = 0; i < f.vertices.length; i++) {
          const u = f.vertices[i]!, v = f.vertices[(i + 1) % f.vertices.length]!;
          neighbors[u]!.add(v); neighbors[v]!.add(u);
        }
      }
    }

    const activeLayer = this.activeLayerId ? this.layers.get(this.activeLayerId) : undefined;

    for (const h of hits) {
      // Plane average for clay / flatten / scrape / polish
      const planeCenter = h.pos;
      const planeNormal = h.nrm;

      for (let vi = 0; vi < this.vertices.length; vi++) {
        if (lockedVerts[vi]) continue;
        const maskFactor = 1 - clamp(this.mask[vi] ?? 0, 0, 1);
        if (maskFactor <= 0.01) continue;

        const v = this.vertices[vi]!;
        const dist = v.distanceTo(h.pos);
        if (dist > r) continue;

        const nd = dist / r;
        const smoothFalloff = (1 - nd * nd);
        const falloff = spec.customFalloff
          ? spec.customFalloff(nd, v.clone().sub(h.pos))
          : smoothFalloff * smoothFalloff;

        const vn = this.vertexNormals[vi]!;
        const disp = new Vector3();

        if (spec.kind === 'draw' || spec.kind === 'custom') {
          disp.copy(planeNormal).multiplyScalar(str * falloff * r * 0.25);
        } else if (spec.kind === 'inflate') {
          disp.copy(vn).multiplyScalar(str * falloff * r * 0.25);
        } else if (spec.kind === 'clay') {
          const planeDist = v.clone().sub(planeCenter).dot(planeNormal);
          const targetDist = r * 0.14 * str;
          disp.copy(planeNormal).multiplyScalar((targetDist - planeDist) * falloff * 0.6);
        } else if (spec.kind === 'flatten' || spec.kind === 'scrape' || spec.kind === 'polish') {
          const planeDist = v.clone().sub(planeCenter).dot(planeNormal);
          const filter = spec.kind === 'scrape' ? (planeDist > 0 ? 1 : 0) : 1;
          disp.copy(planeNormal).multiplyScalar(-planeDist * Math.abs(str) * falloff * filter);
          if (spec.kind === 'polish' && neighbors) {
            const avg = new Vector3();
            const nbs = neighbors[vi]!;
            if (nbs.size > 0) {
              for (const nb of nbs) avg.add(this.vertices[nb]!);
              avg.divideScalar(nbs.size).sub(v);
              disp.addScaledVector(avg, 0.35 * Math.abs(str) * falloff);
            }
          }
        } else if (spec.kind === 'crease') {
          const toC = h.pos.clone().sub(v);
          disp.addScaledVector(toC, Math.abs(str) * falloff * 0.3);
          disp.addScaledVector(planeNormal, -str * falloff * r * 0.28);
        } else if (spec.kind === 'pinch') {
          const toC = h.pos.clone().sub(v);
          disp.addScaledVector(toC, Math.abs(str) * falloff * 0.45);
        } else if (spec.kind === 'grab') {
          disp.copy(h.drag).multiplyScalar(Math.abs(str) * falloff);
        } else if (spec.kind === 'smooth' && neighbors) {
          const nbs = neighbors[vi]!;
          if (nbs.size > 0) {
            const avg = new Vector3();
            for (const nb of nbs) avg.add(this.vertices[nb]!);
            avg.divideScalar(nbs.size);
            disp.copy(avg).sub(v).multiplyScalar(Math.abs(str) * falloff);
          }
        }

        disp.multiplyScalar(maskFactor);
        v.add(disp);
        if (activeLayer && vi * 3 + 2 < activeLayer.offsets.length) {
          activeLayer.offsets[vi * 3] = activeLayer.offsets[vi * 3]! + disp.x;
          activeLayer.offsets[vi * 3 + 1] = activeLayer.offsets[vi * 3 + 1]! + disp.y;
          activeLayer.offsets[vi * 3 + 2] = activeLayer.offsets[vi * 3 + 2]! + disp.z;
        }
        totalMoved++;
      }
    }

    this.recomputeNormals();
    return totalMoved;
  }

  /**
   * Local Dynamic Topology (Dyntopo) subdivision splitting triangles within `radius` of `center`
   * whenever any edge exceeds `maxEdgeLength`.
   */
  dyntopoSubdivideAtStroke(center: Vector3, radius: number, maxEdgeLength: number): number {
    const rSq = radius * radius;
    const maxLenSq = maxEdgeLength * maxEdgeLength;
    const edgeMid = new Map<string, number>();

    const getMid = (a: number, b: number): number => {
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      const hit = edgeMid.get(k);
      if (hit !== undefined) return hit;
      const va = this.vertices[a]!, vb = this.vertices[b]!;
      const idx = this.vertices.length;
      this.vertices.push(new Vector3((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5));
      this.vertexNormals.push(this.vertexNormals[a]!.clone().add(this.vertexNormals[b]!).normalize());
      edgeMid.set(k, idx);
      return idx;
    };

    let splits = 0;
    const nextFaces: EditableFace[] = [];
    for (const f of this.faces) {
      if (f.vertices.length < 3) continue;
      // Split first triangle fan if inside stroke sphere & exceeds edge length
      const a = f.vertices[0]!, b = f.vertices[1]!, c = f.vertices[2]!;
      const va = this.vertices[a]!, vb = this.vertices[b]!, vc = this.vertices[c]!;
      const centroidX = (va.x + vb.x + vc.x) / 3;
      const centroidY = (va.y + vb.y + vc.y) / 3;
      const centroidZ = (va.z + vb.z + vc.z) / 3;
      const dSq = (centroidX - center.x) ** 2 + (centroidY - center.y) ** 2 + (centroidZ - center.z) ** 2;
      const longEdge =
        va.distanceToSquared(vb) > maxLenSq ||
        vb.distanceToSquared(vc) > maxLenSq ||
        vc.distanceToSquared(va) > maxLenSq;

      if (f.vertices.length === 3 && dSq <= rSq && longEdge) {
        const m0 = getMid(a, b);
        const m1 = getMid(b, c);
        const m2 = getMid(c, a);
        nextFaces.push(
          { vertices: [a, m0, m2] },
          { vertices: [m0, b, m1] },
          { vertices: [m2, m1, c] },
          { vertices: [m0, m1, m2] },
        );
        splits++;
      } else {
        nextFaces.push(f);
      }
    }
    if (splits > 0) {
      this.faces.length = 0;
      this.faces.push(...nextFaces);
      this.recomputeNormals();
    }
    return splits;
  }

  toEditableMesh(): EditableMesh {
    const out = new EditableMesh();
    for (const v of this.vertices) out.vertices.push(v.clone());
    for (const f of this.faces) out.faces.push({ vertices: [...f.vertices] });
    return out;
  }
}

/**
 * Uniform volumetric Surface-Nets voxel remesher reconstructing an even, sculpt-ready quad/tri shell
 * around any closed or messy polygonal surface via BVH unsigned distance field thresholding.
 */
export function voxelRemeshSurface(
  source: EditableMesh,
  resolution = 16,
  smoothPasses = 3,
): EditableMesh {
  const geo = source.toBufferGeometry({ flatShaded: false, computeTangents: false });
  const bvh = new MeshTriangleBVH(geo, 8);
  geo.computeBoundingBox();
  const min = geo.boundingBox.min.clone();
  const max = geo.boundingBox.max.clone();
  const res = Math.max(8, Math.min(36, Math.round(resolution)));
  const spanX = Math.max(0.1, max.x - min.x);
  const spanY = Math.max(0.1, max.y - min.y);
  const spanZ = Math.max(0.1, max.z - min.z);
  const voxelSize = Math.max(spanX, spanY, spanZ) / Math.max(4, res - 3);
  const pad = voxelSize * 1.5;
  min.set(min.x - pad, min.y - pad, min.z - pad);

  const nx = Math.max(6, Math.ceil((spanX + pad * 2) / voxelSize) + 1);
  const ny = Math.max(6, Math.ceil((spanY + pad * 2) / voxelSize) + 1);
  const nz = Math.max(6, Math.ceil((spanZ + pad * 2) / voxelSize) + 1);

  const occ = new Uint8Array(nx * ny * nz);
  const nearPt = new Map<number, { pt: Vector3; nrm: Vector3 }>();
  const sampleP = new Vector3();
  const threshSq = (voxelSize * 0.78) ** 2;

  for (let z = 0; z < nz; z++) {
    for (let y = 0; y < ny; y++) {
      for (let x = 0; x < nx; x++) {
        sampleP.set(min.x + x * voxelSize, min.y + y * voxelSize, min.z + z * voxelSize);
        const cp = bvh.closestPoint(sampleP);
        if (cp && cp.distanceSq <= threshSq) {
          const idx = (z * ny + y) * nx + x;
          occ[idx] = 1;
          nearPt.set(idx, { pt: cp.point.clone(), nrm: cp.normal.clone() });
        }
      }
    }
  }

  // Emit projected surface vertices at occupied cells & outward quads along sign transitions
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  const out = new EditableMesh();

  for (let i = 0; i < occ.length; i++) {
    if (!occ[i]) continue;
    cellVert[i] = out.vertices.length;
    out.vertices.push(nearPt.get(i)!.pt.clone());
  }

  const dirs = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ] as const;

  for (let z = 1; z < nz - 1; z++) {
    for (let y = 1; y < ny - 1; y++) {
      for (let x = 1; x < nx - 1; x++) {
        const idx = (z * ny + y) * nx + x;
        const v0 = cellVert[idx]!;
        if (v0 === -1) continue;
        // Connect locally co-occupied shell neighbors cleanly
        for (const [dx, dy, dz] of dirs) {
          const nIdx = ((z + dz) * ny + (y + dy)) * nx + (x + dx);
          if (occ[nIdx]) continue;
          // Open boundary normal face on voxel shell
          const a = cellVert[((z + (dx === 0 ? 0 : 0)) * ny + (y + (dz === 0 ? 0 : 0))) * nx + x];
          if (dx !== 0 && y + 1 < ny && z + 1 < nz) {
            const vA = cellVert[(z * ny + (y + 1)) * nx + x]!;
            const vB = cellVert[((z + 1) * ny + (y + 1)) * nx + x]!;
            const vC = cellVert[((z + 1) * ny + y) * nx + x]!;
            if (vA >= 0 && vB >= 0 && vC >= 0) {
              out.faces.push({ vertices: dx > 0 ? [v0, vA, vB, vC] : [v0, vC, vB, vA] });
            }
          } else if (dy !== 0 && x + 1 < nx && z + 1 < nz) {
            const vA = cellVert[(z * ny + y) * nx + (x + 1)]!;
            const vB = cellVert[((z + 1) * ny + y) * nx + (x + 1)]!;
            const vC = cellVert[((z + 1) * ny + y) * nx + x]!;
            if (vA >= 0 && vB >= 0 && vC >= 0) {
              out.faces.push({ vertices: dy > 0 ? [v0, vC, vB, vA] : [v0, vA, vB, vC] });
            }
          } else if (dz !== 0 && x + 1 < nx && y + 1 < ny) {
            const vA = cellVert[(z * ny + y) * nx + (x + 1)]!;
            const vB = cellVert[(z * ny + (y + 1)) * nx + (x + 1)]!;
            const vC = cellVert[(z * ny + (y + 1)) * nx + x]!;
            if (vA >= 0 && vB >= 0 && vC >= 0) {
              out.faces.push({ vertices: dz > 0 ? [v0, vA, vB, vC] : [v0, vC, vB, vA] });
            }
          }
          void a;
        }
      }
    }
  }

  geo.dispose();
  if (out.faces.length === 0) {
    // Fallback convex subdivided copy if object was smaller than voxel resolution
    return smoothTaubin(source.subdivide(), smoothPasses);
  }
  if (smoothPasses > 0) smoothTaubin(out, smoothPasses);
  return out;
}

/**
 * Retopology Shrinkwrap: projects every vertex of `source` onto the closest surface point
 * on `target` via MeshTriangleBVH, optionally offsetting along surface normal and relaxing curvature.
 */
export function shrinkwrapToTarget(
  source: EditableMesh,
  target: BufferGeometry,
  normalOffset = 0.002,
  relaxIterations = 1,
): EditableMesh {
  const bvh = new MeshTriangleBVH(target, 6);
  for (const v of source.vertices) {
    const hit = bvh.closestPoint(v);
    if (hit) {
      v.copy(hit.point).addScaledVector(hit.normal, normalOffset);
    }
  }
  if (relaxIterations > 0) {
    smoothLaplacian(source, relaxIterations, 0.25, true);
    for (const v of source.vertices) {
      const hit = bvh.closestPoint(v);
      if (hit) v.copy(hit.point).addScaledVector(hit.normal, normalOffset);
    }
  }
  return source;
}

export interface PoleAnalysisReport {
  readonly totalVertices: number;
  readonly regularQuadValence4Count: number;
  readonly nPolesValence3: number;
  readonly ePolesValence5Plus: number;
  readonly quadTopologyScore: number;
}

export function detectMeshPoles(mesh: EditableMesh): PoleAnalysisReport {
  const valence = new Array<Set<number>>(mesh.vertices.length);
  for (let i = 0; i < mesh.vertices.length; i++) valence[i] = new Set<number>();
  for (const f of mesh.faces) {
    for (let i = 0; i < f.vertices.length; i++) {
      const a = f.vertices[i]!, b = f.vertices[(i + 1) % f.vertices.length]!;
      valence[a]!.add(b); valence[b]!.add(a);
    }
  }
  let val4 = 0, val3 = 0, val5p = 0;
  for (const set of valence) {
    if (set.size === 4) val4++;
    else if (set.size === 3) val3++;
    else if (set.size >= 5) val5p++;
  }
  return {
    totalVertices: mesh.vertices.length,
    regularQuadValence4Count: val4,
    nPolesValence3: val3,
    ePolesValence5Plus: val5p,
    quadTopologyScore: Number((val4 / Math.max(1, mesh.vertices.length)).toFixed(3)),
  };
}

/**
 * 3D Trilinear Free-Form Deformation (FFD) Lattice Cage transforming mesh vertices smoothly.
 */
export class LatticeCage3D {
  readonly points: Vector3[];

  constructor(
    readonly min: Vector3,
    readonly max: Vector3,
    readonly nx = 3,
    readonly ny = 3,
    readonly nz = 3,
  ) {
    this.points = [];
    for (let z = 0; z < nz; z++) {
      const tz = z / Math.max(1, nz - 1);
      for (let y = 0; y < ny; y++) {
        const ty = y / Math.max(1, ny - 1);
        for (let x = 0; x < nx; x++) {
          const tx = x / Math.max(1, nx - 1);
          this.points.push(new Vector3(lerp(min.x, max.x, tx), lerp(min.y, max.y, ty), lerp(min.z, max.z, tz)));
        }
      }
    }
  }

  getPoint(ix: number, iy: number, iz: number): Vector3 {
    return this.points[(iz * this.ny + iy) * this.nx + ix]!;
  }

  deformMesh(mesh: EditableMesh): void {
    const sx = Math.max(1e-5, this.max.x - this.min.x);
    const sy = Math.max(1e-5, this.max.y - this.min.y);
    const sz = Math.max(1e-5, this.max.z - this.min.z);

    for (const v of mesh.vertices) {
      const gx = clamp((v.x - this.min.x) / sx, 0, 1) * (this.nx - 1);
      const gy = clamp((v.y - this.min.y) / sy, 0, 1) * (this.ny - 1);
      const gz = clamp((v.z - this.min.z) / sz, 0, 1) * (this.nz - 1);
      const x0 = Math.min(this.nx - 2, Math.floor(gx)), y0 = Math.min(this.ny - 2, Math.floor(gy)), z0 = Math.min(this.nz - 2, Math.floor(gz));
      const tx = gx - x0, ty = gy - y0, tz = gz - z0;

      const out = new Vector3();
      for (let dz = 0; dz <= 1; dz++) {
        for (let dy = 0; dy <= 1; dy++) {
          for (let dx = 0; dx <= 1; dx++) {
            const w = (dx ? tx : 1 - tx) * (dy ? ty : 1 - ty) * (dz ? tz : 1 - tz);
            out.addScaledVector(this.getPoint(x0 + dx, y0 + dy, z0 + dz), w);
          }
        }
      }
      v.copy(out);
    }
  }
}

export function applyAnalyticDeformer(
  geometry: BufferGeometry,
  mode: 'bend' | 'twist' | 'taper' | 'wave' | 'squash_stretch',
  strength = 0.6,
  frequency = 2.0,
): BufferGeometry {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3) return geometry;
  geometry.computeBoundingBox();
  const minY = geometry.boundingBox.min.y;
  const maxY = geometry.boundingBox.max.y;
  const spanY = Math.max(1e-4, maxY - minY);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.array[i * pos.itemSize]!;
    let y = pos.array[i * pos.itemSize + 1]!;
    let z = pos.array[i * pos.itemSize + 2]!;
    const t = (y - minY) / spanY;

    if (mode === 'twist') {
      const ang = t * strength;
      const c = Math.cos(ang), s = Math.sin(ang);
      const nx = x * c - z * s, nz = x * s + z * c;
      x = nx; z = nz;
    } else if (mode === 'bend') {
      const ang = t * strength;
      x += Math.sin(ang) * spanY * 0.25;
      y -= (1 - Math.cos(ang)) * spanY * 0.18;
    } else if (mode === 'taper') {
      const s = Math.max(0.2, 1 + (t - 0.5) * strength);
      x *= s; z *= s;
    } else if (mode === 'wave') {
      y += Math.sin(x * frequency + z * frequency) * strength * 0.25;
    } else if (mode === 'squash_stretch') {
      const yScale = 1 + strength;
      const xzScale = 1 / Math.sqrt(Math.max(0.25, yScale));
      y = minY + (y - minY) * yScale;
      x *= xzScale; z *= xzScale;
    }
    pos.array[i * pos.itemSize] = x;
    pos.array[i * pos.itemSize + 1] = y;
    pos.array[i * pos.itemSize + 2] = z;
  }
  geometry.computeVertexNormals();
  if (geometry.getAttribute('uv')) geometry.computeTangents();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function applyBlendShapesGeometry(
  baseGeometry: BufferGeometry,
  targets: ReadonlyArray<{ deltaPositions: Float32Array; weight: number }>,
): BufferGeometry {
  const out = baseGeometry.clone();
  const pos = out.getAttribute('position');
  if (!pos) return out;
  for (const t of targets) {
    const w = t.weight;
    if (Math.abs(w) < 1e-5) continue;
    const len = Math.min(pos.array.length, t.deltaPositions.length);
    for (let i = 0; i < len; i++) {
      pos.array[i] = pos.array[i]! + t.deltaPositions[i]! * w;
    }
  }
  out.computeVertexNormals();
  if (out.getAttribute('uv')) out.computeTangents();
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}
