import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Vector3, lerp } from '@aether3d/math';
import { EditableMesh, type EditableFace } from './EditableMesh.js';

function lerpVec3(a: Vector3, b: Vector3, t: number): Vector3 {
  return new Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

function ek(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

/**
 * Genuine Loop triangle subdivision refining arbitrary meshes with boundary rules
 * and sharp/crease edge preservation.
 */
export function subdivideLoopTriangles(
  mesh: EditableMesh,
  iterations = 1,
  sharpEdgeKeys = new Set<string>(),
): EditableMesh {
  const out = new EditableMesh();
  for (const v of mesh.vertices) out.vertices.push(v.clone());
  // Fan-triangulate any quads/N-gons first
  for (const f of mesh.faces) {
    if (f.vertices.length < 3) continue;
    for (let i = 1; i < f.vertices.length - 1; i++) {
      out.faces.push({ vertices: [f.vertices[0]!, f.vertices[i]!, f.vertices[i + 1]!] });
    }
  }

  const steps = Math.max(1, Math.min(4, Math.floor(iterations)));
  const activeSharps = new Set(sharpEdgeKeys);

  for (let s = 0; s < steps; s++) {
    const oldVerts = out.vertices.map((v) => v.clone());
    const oldFaces = out.faces.map((f) => f.vertices);
    const vCount = oldVerts.length;

    const vertNeighbors = Array.from({ length: vCount }, () => new Set<number>());
    const vertSharpNbs = Array.from({ length: vCount }, () => [] as number[]);
    const vertBoundaryNbs = Array.from({ length: vCount }, () => [] as number[]);
    const edgeAdj = new Map<string, { a: number; b: number; opp: number[]; oddIdx: number }>();

    for (const f of oldFaces) {
      if (f.length !== 3) continue;
      const [v0, v1, v2] = [f[0]!, f[1]!, f[2]!];
      vertNeighbors[v0]!.add(v1); vertNeighbors[v0]!.add(v2);
      vertNeighbors[v1]!.add(v2); vertNeighbors[v1]!.add(v0);
      vertNeighbors[v2]!.add(v0); vertNeighbors[v2]!.add(v1);

      for (const [u, v, opp] of [[v0, v1, v2], [v1, v2, v0], [v2, v0, v1]] as const) {
        const key = ek(u, v);
        let rec = edgeAdj.get(key);
        if (!rec) {
          rec = { a: Math.min(u, v), b: Math.max(u, v), opp: [], oddIdx: -1 };
          edgeAdj.set(key, rec);
        }
        rec.opp.push(opp);
      }
    }

    for (const [key, rec] of edgeAdj.entries()) {
      if (rec.opp.length === 1) {
        vertBoundaryNbs[rec.a]!.push(rec.b);
        vertBoundaryNbs[rec.b]!.push(rec.a);
      }
      if (activeSharps.has(key)) {
        vertSharpNbs[rec.a]!.push(rec.b);
        vertSharpNbs[rec.b]!.push(rec.a);
      }
    }

    // Even vertex updates (Warren Loop weights)
    const nextVerts: Vector3[] = [];
    for (let i = 0; i < vCount; i++) {
      const p = oldVerts[i]!;
      const bNbs = vertBoundaryNbs[i]!;
      const sNbs = vertSharpNbs[i]!;
      if (bNbs.length >= 2) {
        const q = p.clone().multiplyScalar(0.75)
          .addScaledVector(oldVerts[bNbs[0]!]!, 0.125)
          .addScaledVector(oldVerts[bNbs[1]!]!, 0.125);
        nextVerts.push(q);
      } else if (sNbs.length === 2) {
        const q = p.clone().multiplyScalar(0.75)
          .addScaledVector(oldVerts[sNbs[0]!]!, 0.125)
          .addScaledVector(oldVerts[sNbs[1]!]!, 0.125);
        nextVerts.push(q);
      } else {
        const nbs = Array.from(vertNeighbors[i]!);
        const n = nbs.length;
        if (n < 2) {
          nextVerts.push(p.clone());
          continue;
        }
        const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
        const sum = new Vector3();
        for (const nb of nbs) sum.add(oldVerts[nb]!);
        nextVerts.push(p.clone().multiplyScalar(1 - n * beta).addScaledVector(sum, beta));
      }
    }

    // Odd edge midpoints
    const nextSharps = new Set<string>();
    for (const [key, rec] of edgeAdj.entries()) {
      const va = oldVerts[rec.a]!, vb = oldVerts[rec.b]!;
      const isSharp = activeSharps.has(key);
      let odd: Vector3;
      if (rec.opp.length !== 2 || isSharp) {
        odd = va.clone().add(vb).multiplyScalar(0.5);
      } else {
        const vo0 = oldVerts[rec.opp[0]!]!, vo1 = oldVerts[rec.opp[1]!]!;
        odd = va.clone().add(vb).multiplyScalar(0.375)
          .add(vo0.clone().add(vo1).multiplyScalar(0.125));
      }
      rec.oddIdx = nextVerts.length;
      nextVerts.push(odd);
      if (isSharp) {
        nextSharps.add(ek(rec.a, rec.oddIdx));
        nextSharps.add(ek(rec.oddIdx, rec.b));
      }
    }

    const nextFaces: EditableFace[] = [];
    for (const f of oldFaces) {
      if (f.length !== 3) continue;
      const [v0, v1, v2] = [f[0]!, f[1]!, f[2]!];
      const m01 = edgeAdj.get(ek(v0, v1))!.oddIdx;
      const m12 = edgeAdj.get(ek(v1, v2))!.oddIdx;
      const m20 = edgeAdj.get(ek(v2, v0))!.oddIdx;
      nextFaces.push(
        { vertices: [v0, m01, m20] },
        { vertices: [v1, m12, m01] },
        { vertices: [v2, m20, m12] },
        { vertices: [m01, m12, m20] },
      );
    }

    out.vertices.length = 0; out.vertices.push(...nextVerts);
    out.faces.length = 0; out.faces.push(...nextFaces);
    activeSharps.clear();
    for (const sk of nextSharps) activeSharps.add(sk);
  }
  return out;
}

/**
 * Crease-aware Catmull-Clark subdivision preserving sharp edges weighted by `creaseWeights` in [0..1].
 */
export function subdivideCreaseAwareCatmullClark(
  mesh: EditableMesh,
  creaseWeights: Map<string, number>,
  iterations = 1,
): EditableMesh {
  const out = new EditableMesh();
  for (const v of mesh.vertices) out.vertices.push(v.clone());
  for (const f of mesh.faces) out.faces.push({ vertices: [...f.vertices] });

  const weights = new Map<string, number>(creaseWeights);
  const steps = Math.max(1, Math.min(4, Math.floor(iterations)));

  for (let s = 0; s < steps; s++) {
    const oldV = out.vertices.map((v) => v.clone());
    const oldF = out.faces.map((f) => f.vertices);
    const facePts: Vector3[] = [];
    const vertFaces = Array.from({ length: oldV.length }, () => [] as number[]);
    const edges = new Map<string, { a: number; b: number; faces: number[]; midIdx: number; weight: number }>();

    for (let fi = 0; fi < oldF.length; fi++) {
      const vs = oldF[fi]!;
      const fp = new Vector3();
      for (let i = 0; i < vs.length; i++) {
        const u = vs[i]!, v = vs[(i + 1) % vs.length]!;
        fp.add(oldV[u]!);
        vertFaces[u]!.push(fi);
        const k = ek(u, v);
        let rec = edges.get(k);
        if (!rec) {
          rec = { a: Math.min(u, v), b: Math.max(u, v), faces: [], midIdx: -1, weight: weights.get(k) ?? 0 };
          edges.set(k, rec);
        }
        rec.faces.push(fi);
      }
      facePts.push(fp.divideScalar(Math.max(1, vs.length)));
    }

    const vertEdges = Array.from({ length: oldV.length }, () => [] as typeof edges extends Map<string, infer T> ? T[] : never);
    for (const rec of edges.values()) {
      vertEdges[rec.a]!.push(rec);
      vertEdges[rec.b]!.push(rec);
    }

    const nextV: Vector3[] = [];
    for (let vi = 0; vi < oldV.length; vi++) {
      const p = oldV[vi]!;
      const incF = vertFaces[vi]!;
      const incE = vertEdges[vi]!;
      const sharpE = incE.filter((e) => e.weight > 0.05 || e.faces.length === 1);

      if (sharpE.length >= 3) {
        nextV.push(p.clone()); // Corner vertex locked cleanly on >= 3 sharp creases
      } else if (sharpE.length === 2) {
        const e0 = sharpE[0]!, e1 = sharpE[1]!;
        const o0 = e0.a === vi ? oldV[e0.b]! : oldV[e0.a]!;
        const o1 = e1.a === vi ? oldV[e1.b]! : oldV[e1.a]!;
        const creasePos = p.clone().multiplyScalar(0.75).addScaledVector(o0, 0.125).addScaledVector(o1, 0.125);
        const w = Math.min(1, Math.max(e0.weight, e1.weight, e0.faces.length === 1 ? 1 : 0));
        if (w < 0.99 && incF.length === incE.length && incF.length >= 3) {
          const avgF = new Vector3(); for (const fi of incF) avgF.add(facePts[fi]!); avgF.divideScalar(incF.length);
          const avgR = new Vector3(); for (const e of incE) avgR.add(oldV[e.a]!.clone().add(oldV[e.b]!).multiplyScalar(0.5)); avgR.divideScalar(incE.length);
          const smoothPos = avgF.addScaledVector(avgR, 2).addScaledVector(p, incF.length - 3).divideScalar(incF.length);
          nextV.push(lerpVec3(smoothPos, creasePos, w));
        } else {
          nextV.push(creasePos);
        }
      } else if (incF.length === incE.length && incF.length >= 3) {
        const n = incF.length;
        const avgF = new Vector3(); for (const fi of incF) avgF.add(facePts[fi]!); avgF.divideScalar(n);
        const avgR = new Vector3(); for (const e of incE) avgR.add(oldV[e.a]!.clone().add(oldV[e.b]!).multiplyScalar(0.5)); avgR.divideScalar(n);
        nextV.push(avgF.addScaledVector(avgR, 2).addScaledVector(p, n - 3).divideScalar(n));
      } else {
        nextV.push(p.clone());
      }
    }

    const facePtIdx: number[] = [];
    for (const fp of facePts) { facePtIdx.push(nextV.length); nextV.push(fp); }

    const nextWeights = new Map<string, number>();
    for (const rec of edges.values()) {
      const sharpMid = oldV[rec.a]!.clone().add(oldV[rec.b]!).multiplyScalar(0.5);
      let ep: Vector3;
      if (rec.faces.length !== 2) {
        ep = sharpMid;
      } else {
        const smoothMid = oldV[rec.a]!.clone().add(oldV[rec.b]!).add(facePts[rec.faces[0]!]!).add(facePts[rec.faces[1]!]!).multiplyScalar(0.25);
        ep = lerpVec3(smoothMid, sharpMid, Math.min(1, rec.weight));
      }
      rec.midIdx = nextV.length;
      nextV.push(ep);
      if (rec.weight > 0.05) {
        const childW = Math.max(0, rec.weight - 0.15);
        nextWeights.set(ek(rec.a, rec.midIdx), childW);
        nextWeights.set(ek(rec.midIdx, rec.b), childW);
      }
    }

    const nextF: EditableFace[] = [];
    for (let fi = 0; fi < oldF.length; fi++) {
      const vs = oldF[fi]!;
      const n = vs.length;
      const fpI = facePtIdx[fi]!;
      const mids = vs.map((u, i) => edges.get(ek(u, vs[(i + 1) % n]!))!.midIdx);
      for (let i = 0; i < n; i++) {
        nextF.push({ vertices: [mids[(i + n - 1) % n]!, vs[i]!, mids[i]!, fpI] });
      }
    }
    out.vertices.length = 0; out.vertices.push(...nextV);
    out.faces.length = 0; out.faces.push(...nextF);
    weights.clear();
    for (const [k, w] of nextWeights.entries()) weights.set(k, w);
  }
  return out;
}

/**
 * Standard Laplacian vertex smoothing relaxing mesh vertices toward 1-ring neighbor centroids.
 */
export function smoothLaplacian(mesh: EditableMesh, iterations = 2, factor = 0.45, preserveBoundary = true): EditableMesh {
  const nbs = Array.from({ length: mesh.vertices.length }, () => new Set<number>());
  const edgeFaceCounts = new Map<string, number>();
  for (const f of mesh.faces) {
    for (let i = 0; i < f.vertices.length; i++) {
      const a = f.vertices[i]!, b = f.vertices[(i + 1) % f.vertices.length]!;
      nbs[a]!.add(b); nbs[b]!.add(a);
      const k = ek(a, b);
      edgeFaceCounts.set(k, (edgeFaceCounts.get(k) ?? 0) + 1);
    }
  }
  const locked = new Uint8Array(mesh.vertices.length);
  if (preserveBoundary) {
    for (const [k, c] of edgeFaceCounts.entries()) {
      if (c === 1) {
        const [u, v] = k.split(':').map(Number);
        locked[u!] = 1; locked[v!] = 1;
      }
    }
  }
  const buf = mesh.vertices.map((v) => v.clone());
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < mesh.vertices.length; i++) {
      if (locked[i] || nbs[i]!.size === 0) {
        buf[i]!.copy(mesh.vertices[i]!);
        continue;
      }
      const avg = new Vector3();
      for (const nb of nbs[i]!) avg.add(mesh.vertices[nb]!);
      avg.divideScalar(nbs[i]!.size);
      buf[i]!.copy(lerpVec3(mesh.vertices[i]!, avg, factor));
    }
    for (let i = 0; i < mesh.vertices.length; i++) mesh.vertices[i]!.copy(buf[i]!);
  }
  return mesh;
}

/**
 * Volume-preserving Taubin (lambda + mu) two-pass Laplacian smoothing avoiding surface shrinkage.
 */
export function smoothTaubin(mesh: EditableMesh, iterations = 4, lambda = 0.5, mu = -0.53): EditableMesh {
  for (let i = 0; i < iterations; i++) {
    smoothLaplacian(mesh, 1, lambda, true);
    smoothLaplacian(mesh, 1, mu, true);
  }
  return mesh;
}

export interface DetectedEdgeInfo {
  readonly a: number;
  readonly b: number;
  readonly dihedralDeg: number;
  readonly isBoundary: boolean;
}

export function detectSharpEdges(mesh: EditableMesh, thresholdDeg = 42): DetectedEdgeInfo[] {
  const fNormals = mesh.faces.map((_, fi) => mesh.computeFaceNormal(fi));
  const edgeFaces = new Map<string, { a: number; b: number; faces: number[] }>();
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i]!, b = vs[(i + 1) % vs.length]!;
      const k = ek(a, b);
      let rec = edgeFaces.get(k);
      if (!rec) { rec = { a: Math.min(a, b), b: Math.max(a, b), faces: [] }; edgeFaces.set(k, rec); }
      rec.faces.push(fi);
    }
  }
  const sharp: DetectedEdgeInfo[] = [];
  for (const rec of edgeFaces.values()) {
    if (rec.faces.length === 1) {
      sharp.push({ a: rec.a, b: rec.b, dihedralDeg: 180, isBoundary: true });
    } else if (rec.faces.length >= 2) {
      const dot = Math.max(-1, Math.min(1, fNormals[rec.faces[0]!]!.dot(fNormals[rec.faces[1]!]!)));
      const deg = (Math.acos(dot) * 180) / Math.PI;
      if (deg >= thresholdDeg) {
        sharp.push({ a: rec.a, b: rec.b, dihedralDeg: Number(deg.toFixed(2)), isBoundary: false });
      }
    }
  }
  return sharp;
}

/**
 * Exports BufferGeometry with area + angle-weighted smooth vertex normals across faces whose
 * dihedral angle <= `hardEdgeAngleDeg`, splitting hard edges crisp without faceting flat curves!
 */
export function buildWeightedNormalGeometry(
  mesh: EditableMesh,
  hardEdgeAngleDeg = 42,
  uvScale = 1.0,
): BufferGeometry {
  const cosThresh = Math.cos((hardEdgeAngleDeg * Math.PI) / 180);
  const fNorms = mesh.faces.map((_, fi) => mesh.computeFaceNormal(fi));
  const fAreas = mesh.faces.map((f) => {
    if (f.vertices.length < 3) return 0;
    const p0 = mesh.vertices[f.vertices[0]!]!, p1 = mesh.vertices[f.vertices[1]!]!, p2 = mesh.vertices[f.vertices[2]!]!;
    return 0.5 * p1.clone().sub(p0).cross(p2.clone().sub(p0)).length();
  });

  const vertFaces = Array.from({ length: mesh.vertices.length }, () => [] as number[]);
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    for (const vi of mesh.faces[fi]!.vertices) vertFaces[vi]!.push(fi);
  }

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const f = mesh.faces[fi]!;
    if (f.vertices.length < 3) continue;
    const fn = fNorms[fi]!;
    const base = positions.length / 3;

    for (let ci = 0; ci < f.vertices.length; ci++) {
      const vi = f.vertices[ci]!;
      const p = mesh.vertices[vi]!;
      const pPrev = mesh.vertices[f.vertices[(ci + f.vertices.length - 1) % f.vertices.length]!]!;
      const pNext = mesh.vertices[f.vertices[(ci + 1) % f.vertices.length]!]!;
      const e1 = pPrev.clone().sub(p).normalize();
      const e2 = pNext.clone().sub(p).normalize();
      const cornerAngle = Math.acos(Math.max(-1, Math.min(1, e1.dot(e2))));

      const weightedN = fn.clone().multiplyScalar(Math.max(1e-4, fAreas[fi]! * cornerAngle));
      for (const otherFi of vertFaces[vi]!) {
        if (otherFi === fi) continue;
        if (fn.dot(fNorms[otherFi]!) >= cosThresh) {
          weightedN.addScaledVector(fNorms[otherFi]!, Math.max(1e-4, fAreas[otherFi]!));
        }
      }
      if (weightedN.lengthSquared() < 1e-10) weightedN.copy(fn);
      else weightedN.normalize();

      positions.push(p.x, p.y, p.z);
      normals.push(weightedN.x, weightedN.y, weightedN.z);
      const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
      if (ay >= ax && ay >= az) uvs.push(p.x * uvScale + 0.5, p.z * uvScale + 0.5);
      else if (ax >= ay && ax >= az) uvs.push(p.z * uvScale + 0.5, p.y * uvScale + 0.5);
      else uvs.push(p.x * uvScale + 0.5, p.y * uvScale + 0.5);
    }

    for (let i = 1; i < f.vertices.length - 1; i++) {
      indices.push(base, base + i, base + i + 1);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  if (indices.length >= 3) geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export interface SurfaceContinuityReport {
  readonly meanDihedralDeg: number;
  readonly maxDihedralDeg: number;
  readonly hardEdgeCount: number;
  readonly continuityClass: 'G0_faceted' | 'G1_smooth' | 'C2_fair';
}

export function analyzeSurfaceContinuity(mesh: EditableMesh, sharpThreshDeg = 38): SurfaceContinuityReport {
  const fNorms = mesh.faces.map((_, fi) => mesh.computeFaceNormal(fi));
  const edgeFaces = new Map<string, number[]>();
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const vs = mesh.faces[fi]!.vertices;
    for (let i = 0; i < vs.length; i++) {
      const k = ek(vs[i]!, vs[(i + 1) % vs.length]!);
      const arr = edgeFaces.get(k) ?? [];
      arr.push(fi);
      edgeFaces.set(k, arr);
    }
  }
  let sumDeg = 0, cnt = 0, maxDeg = 0, hardEdgeCount = 0;
  for (const fs of edgeFaces.values()) {
    if (fs.length < 2) continue;
    const dot = Math.max(-1, Math.min(1, fNorms[fs[0]!]!.dot(fNorms[fs[1]!]!)));
    const deg = (Math.acos(dot) * 180) / Math.PI;
    sumDeg += deg;
    cnt++;
    if (deg > maxDeg) maxDeg = deg;
    if (deg >= sharpThreshDeg) hardEdgeCount++;
  }
  const meanDeg = cnt > 0 ? sumDeg / cnt : 0;
  return {
    meanDihedralDeg: Number(meanDeg.toFixed(2)),
    maxDihedralDeg: Number(maxDeg.toFixed(2)),
    hardEdgeCount,
    continuityClass: meanDeg < 14 && hardEdgeCount === 0 ? 'C2_fair' : meanDeg < 34 ? 'G1_smooth' : 'G0_faceted',
  };
}
