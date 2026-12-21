import { Vector3 } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';
import {
  createExtrudedBevelGeometry,
  createLatheProfileGeometry,
} from './SurfaceModeling.js';

export interface BoulderGeometryOptions {
  radius?: number;
  subdivisions?: number;
  seed?: number;
  aspectX?: number;
  aspectY?: number;
  aspectZ?: number;
  flatness?: number;
  jaggedness?: number;
  uvScale?: number;
}

export interface JerseyBarrierGeometryOptions {
  length?: number;
  height?: number;
  baseWidth?: number;
  topWidth?: number;
  bevel?: number;
  uvScale?: number;
}

export interface OrganicTrunkGeometryOptions {
  height?: number;
  baseRadius?: number;
  topRadius?: number;
  curveOffset?: number;
  radialSegments?: number;
  heightSegments?: number;
  flares?: number;
}

export interface OrganicFoliageClusterOptions {
  radius?: number;
  lobes?: number;
  seed?: number;
  widthSegments?: number;
  heightSegments?: number;
}

export interface FlutedBarrelGeometryOptions {
  radius?: number;
  height?: number;
  segments?: number;
  ribDepth?: number;
}

export interface PicatinnyRailGeometryOptions {
  length?: number;
  width?: number;
  height?: number;
  slotCount?: number;
}

export interface AnatomicalLimbGeometryOptions {
  length?: number;
  radiusTop?: number;
  radiusMid?: number;
  radiusBottom?: number;
  radialSegments?: number;
  aspectZ?: number;
}

export interface HescoBastionGeometryOptions {
  width?: number;
  height?: number;
  depth?: number;
  cells?: number;
  uvScale?: number;
}

function deterministicHash3(x: number, y: number, z: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453123;
  return n - Math.floor(n);
}

function fbm3(x: number, y: number, z: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let oct = 0; oct < 3; oct++) {
    const vx = Math.sin(x * freq + seed * 0.7) * Math.cos(y * freq * 1.17 - z * freq * 0.83);
    const vy = Math.cos(y * freq * 1.31 + z * freq * 0.91 - seed * 0.43) * Math.sin(x * freq * 0.89);
    const h = deterministicHash3(Math.round(x * freq * 2), Math.round(y * freq * 2), Math.round(z * freq * 2), seed + oct * 11) * 2 - 1;
    sum += amp * (0.65 * (vx + vy) * 0.5 + 0.35 * h);
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

function projectBoxUv(px: number, py: number, pz: number, nx: number, ny: number, nz: number, scaleU: number, scaleV: number): [number, number] {
  const ax = Math.abs(nx);
  const ay = Math.abs(ny);
  const az = Math.abs(nz);
  if (ax >= ay && ax >= az) {
    return [(nx >= 0 ? -pz : pz) * scaleU, py * scaleV];
  }
  if (ay >= az) {
    return [px * scaleU, (ny >= 0 ? -pz : pz) * scaleV];
  }
  return [(nz >= 0 ? px : -px) * scaleU, py * scaleV];
}

function pushFaceQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  p2: readonly [number, number, number],
  p3: readonly [number, number, number],
  outwardHint: readonly [number, number, number],
  tileU = 1,
  tileV = 1,
): void {
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-10) return;

  const flip = nx * outwardHint[0] + ny * outwardHint[1] + nz * outwardHint[2] < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  nx /= len;
  ny /= len;
  nz /= len;

  const ordered = flip ? [p0, p3, p2, p1] : [p0, p1, p2, p3];
  const baseIdx = positions.length / 3;
  for (const pt of ordered) {
    positions.push(pt[0], pt[1], pt[2]);
    normals.push(nx, ny, nz);
    const [u, v] = projectBoxUv(pt[0], pt[1], pt[2], nx, ny, nz, tileU, tileV);
    uvs.push(u, v);
  }
  indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
}

function pushFaceTri(
  positions: number[],
  normals: number[],
  uvs: number[],
  indices: number[],
  p0: readonly [number, number, number],
  p1: readonly [number, number, number],
  p2: readonly [number, number, number],
  outwardHint: readonly [number, number, number],
  tileU = 1,
  tileV = 1,
): void {
  const ax = p1[0] - p0[0];
  const ay = p1[1] - p0[1];
  const az = p1[2] - p0[2];
  const bx = p2[0] - p0[0];
  const by = p2[1] - p0[1];
  const bz = p2[2] - p0[2];
  let nx = ay * bz - az * by;
  let ny = az * bx - ax * bz;
  let nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz);
  if (len <= 1e-10) return;

  const flip = nx * outwardHint[0] + ny * outwardHint[1] + nz * outwardHint[2] < 0;
  if (flip) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  nx /= len;
  ny /= len;
  nz /= len;

  const ordered = flip ? [p0, p2, p1] : [p0, p1, p2];
  const baseIdx = positions.length / 3;
  for (const pt of ordered) {
    positions.push(pt[0], pt[1], pt[2]);
    normals.push(nx, ny, nz);
    const [u, v] = projectBoxUv(pt[0], pt[1], pt[2], nx, ny, nz, tileU, tileV);
    uvs.push(u, v);
  }
  indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
}

/**
 * Hard-surface beveled box with chamfered 45-degree edges and corners that catch
 * realistic GGX key and rim specular highlights without inflating draw calls.
 */
export function createChamferedBoxGeometry(
  width: number,
  height: number,
  depth: number,
  bevel = 0.015,
  tileU = 1,
  tileV = 1,
): BufferGeometry {
  const hw = Math.max(0.0005, width * 0.5);
  const hh = Math.max(0.0005, height * 0.5);
  const hd = Math.max(0.0005, depth * 0.5);
  const b = Math.max(0, Math.min(bevel, hw * 0.42, hh * 0.42, hd * 0.42));

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  if (b <= 1e-6) {
    pushFaceQuad(positions, normals, uvs, indices, [-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd], [0, 0, 1], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd], [0, 0, -1], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd], [1, 0, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd], [-1, 0, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd], [0, 1, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd], [0, -1, 0], tileU, tileV);
  } else {
    const iw = hw - b;
    const ih = hh - b;
    const id = hd - b;

    // 6 Primary planar faces (inset by chamfer width `b`)
    pushFaceQuad(positions, normals, uvs, indices, [-iw, -ih, hd], [iw, -ih, hd], [iw, ih, hd], [-iw, ih, hd], [0, 0, 1], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [iw, -ih, -hd], [-iw, -ih, -hd], [-iw, ih, -hd], [iw, ih, -hd], [0, 0, -1], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [hw, -ih, id], [hw, -ih, -id], [hw, ih, -id], [hw, ih, id], [1, 0, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-hw, -ih, -id], [-hw, -ih, id], [-hw, ih, id], [-hw, ih, -id], [-1, 0, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-iw, hh, id], [iw, hh, id], [iw, hh, -id], [-iw, hh, -id], [0, 1, 0], tileU, tileV);
    pushFaceQuad(positions, normals, uvs, indices, [-iw, -hh, -id], [iw, -hh, -id], [iw, -hh, id], [-iw, -hh, id], [0, -1, 0], tileU, tileV);

    // 4 Vertical edge chamfers along Y
    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const p0: [number, number, number] = [sx * hw, -ih, sz * id];
        const p1: [number, number, number] = [sx * iw, -ih, sz * hd];
        const p2: [number, number, number] = [sx * iw, ih, sz * hd];
        const p3: [number, number, number] = [sx * hw, ih, sz * id];
        pushFaceQuad(positions, normals, uvs, indices, p0, p1, p2, p3, [sx, 0, sz], tileU, tileV);
      }
    }

    // 4 Horizontal edge chamfers along X
    for (const sy of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const p0: [number, number, number] = [-iw, sy * hh, sz * id];
        const p1: [number, number, number] = [iw, sy * hh, sz * id];
        const p2: [number, number, number] = [iw, sy * ih, sz * hd];
        const p3: [number, number, number] = [-iw, sy * ih, sz * hd];
        pushFaceQuad(positions, normals, uvs, indices, p0, p1, p2, p3, [0, sy, sz], tileU, tileV);
      }
    }

    // 4 Horizontal edge chamfers along Z
    for (const sx of [-1, 1] as const) {
      for (const sy of [-1, 1] as const) {
        const p0: [number, number, number] = [sx * hw, sy * ih, -id];
        const p1: [number, number, number] = [sx * hw, sy * ih, id];
        const p2: [number, number, number] = [sx * iw, sy * hh, id];
        const p3: [number, number, number] = [sx * iw, sy * hh, -id];
        pushFaceQuad(positions, normals, uvs, indices, p0, p1, p2, p3, [sx, sy, 0], tileU, tileV);
      }
    }

    // 8 Corner chamfer triangles
    for (const sx of [-1, 1] as const) {
      for (const sy of [-1, 1] as const) {
        for (const sz of [-1, 1] as const) {
          pushFaceTri(
            positions,
            normals,
            uvs,
            indices,
            [sx * hw, sy * ih, sz * id],
            [sx * iw, sy * hh, sz * id],
            [sx * iw, sy * ih, sz * hd],
            [sx, sy, sz],
            tileU,
            tileV,
          );
        }
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an angular faceted stratified rock / boulder geometry with seamless
 * triplanar UV charts and flattened terrain anchor base.
 */
export function createBoulderGeometry(options: BoulderGeometryOptions = {}): BufferGeometry {
  const radius = Math.max(0.05, options.radius ?? 1.0);
  const subdivisions = Math.max(1, Math.min(4, Math.floor(options.subdivisions ?? 2)));
  const seed = options.seed ?? 13.7;
  const aspectX = options.aspectX ?? 1.25;
  const aspectY = options.aspectY ?? 0.78;
  const aspectZ = options.aspectZ ?? 1.05;
  const flatness = options.flatness ?? 0.55;
  const jaggedness = options.jaggedness ?? 0.34;
  const uvScale = options.uvScale ?? 0.65;

  const t = (1 + Math.sqrt(5)) * 0.5;
  const verts: Vector3[] = [
    new Vector3(-1, t, 0), new Vector3(1, t, 0), new Vector3(-1, -t, 0), new Vector3(1, -t, 0),
    new Vector3(0, -1, t), new Vector3(0, 1, t), new Vector3(0, -1, -t), new Vector3(0, 1, -t),
    new Vector3(t, 0, -1), new Vector3(t, 0, 1), new Vector3(-t, 0, -1), new Vector3(-t, 0, 1),
  ].map((v) => v.normalize());

  let tris: Array<[number, number, number]> = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
    [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
    [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];

  const midpointCache = new Map<string, number>();
  const getMidpoint = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const existing = midpointCache.get(key);
    if (existing !== undefined) return existing;
    const va = verts[a]!;
    const vb = verts[b]!;
    const mid = new Vector3((va.x + vb.x) * 0.5, (va.y + vb.y) * 0.5, (va.z + vb.z) * 0.5).normalize();
    const idx = verts.length;
    verts.push(mid);
    midpointCache.set(key, idx);
    return idx;
  };

  for (let s = 0; s < subdivisions; s++) {
    const nextTris: Array<[number, number, number]> = [];
    for (const [i0, i1, i2] of tris) {
      const a = getMidpoint(i0, i1);
      const b = getMidpoint(i1, i2);
      const c = getMidpoint(i2, i0);
      nextTris.push([i0, a, c], [i1, b, a], [i2, c, b], [a, b, c]);
    }
    tris = nextTris;
  }

  // Deterministic rock displacement + cleavage planes + base flattening
  const displaced: Vector3[] = verts.map((dir) => {
    const nBase = fbm3(dir.x * 2.1, dir.y * 2.1, dir.z * 2.1, seed);
    const nRidge = Math.abs(fbm3(dir.x * 4.2 + 3.1, dir.y * 4.2 - 1.7, dir.z * 4.2 + 5.3, seed + 17));
    const scaleFactor = Math.max(0.55, 1 + jaggedness * (0.65 * nBase - 0.42 * nRidge));
    const px = dir.x * radius * aspectX * scaleFactor;
    let py = dir.y * radius * aspectY * scaleFactor;
    const pz = dir.z * radius * aspectZ * scaleFactor;
    const minY = -radius * aspectY * flatness;
    if (py < minY) {
      py = minY + (py - minY) * 0.14;
    }
    return new Vector3(px, py, pz);
  });

  // Chart-split triplanar indexing prevents UV wrap seams while preserving smooth facet groups
  const chartVertMap = new Map<string, number>();
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const [a, b, c] of tris) {
    const pa = displaced[a]!;
    const pb = displaced[b]!;
    const pc = displaced[c]!;
    const e1 = pb.clone().sub(pa);
    const e2 = pc.clone().sub(pa);
    const fn = e1.cross(e2);
    const ax = Math.abs(fn.x);
    const ay = Math.abs(fn.y);
    const az = Math.abs(fn.z);
    let chart = 0;
    if (ax >= ay && ax >= az) chart = fn.x >= 0 ? 0 : 1;
    else if (ay >= az) chart = fn.y >= 0 ? 2 : 3;
    else chart = fn.z >= 0 ? 4 : 5;

    for (const vIdx of [a, b, c]) {
      const key = `${vIdx}_${chart}`;
      let outIdx = chartVertMap.get(key);
      if (outIdx === undefined) {
        const p = displaced[vIdx]!;
        outIdx = positions.length / 3;
        positions.push(p.x, p.y, p.z);
        if (chart === 0 || chart === 1) uvs.push(p.z * uvScale, p.y * uvScale);
        else if (chart === 2 || chart === 3) uvs.push(p.x * uvScale, p.z * uvScale);
        else uvs.push(p.x * uvScale, p.y * uvScale);
        chartVertMap.set(key, outIdx);
      }
      indices.push(outIdx);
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

/**
 * Generates an authentic flared reinforced concrete Jersey barrier profile
 * with chamfered end caps and distortion-free world-space box UVs.
 */
export function createJerseyBarrierGeometry(options: JerseyBarrierGeometryOptions = {}): BufferGeometry {
  const length = Math.max(0.4, options.length ?? 3.6);
  const height = Math.max(0.3, options.height ?? 1.12);
  const baseWidth = Math.max(0.25, options.baseWidth ?? 0.68);
  const topWidth = Math.max(0.1, options.topWidth ?? 0.22);
  const bevel = options.bevel ?? 0.04;
  const uvScale = options.uvScale ?? 0.8;

  const halfH = height * 0.5;
  const halfB = baseWidth * 0.5;
  const halfT = topWidth * 0.5;
  const halfS = Math.min(halfB * 0.86, halfT * 1.38);
  const toeH = height * 0.14;
  const flareH = height * 0.34;

  const geo = createExtrudedBevelGeometry(
    [
      { x: -halfB, y: -halfH },
      { x: halfB, y: -halfH },
      { x: halfB, y: -halfH + toeH },
      { x: halfS, y: -halfH + flareH },
      { x: halfT, y: halfH - 0.03 },
      { x: halfT * 0.8, y: halfH },
      { x: -halfT * 0.8, y: halfH },
      { x: -halfT, y: halfH - 0.03 },
      { x: -halfS, y: -halfH + flareH },
      { x: -halfB, y: -halfH + toeH },
    ],
    length,
    bevel,
  );

  // Orient length cleanly along X and cross-section along Z/Y
  const pos = geo.getAttribute('position')!;
  for (let i = 0; i < pos.count; i++) {
    const oldX = pos.array[i * 3] ?? 0;
    const oldZ = pos.array[i * 3 + 2] ?? 0;
    pos.array[i * 3] = oldZ;
    pos.array[i * 3 + 2] = -oldX;
  }
  geo.computeVertexNormals();

  // Replace wrapped perimeter UVs with distortion-free world box projection
  const norm = geo.getAttribute('normal')!;
  const uv = geo.getAttribute('uv')!;
  for (let i = 0; i < pos.count; i++) {
    const [u, v] = projectBoxUv(
      pos.array[i * 3] ?? 0,
      pos.array[i * 3 + 1] ?? 0,
      pos.array[i * 3 + 2] ?? 0,
      norm.array[i * 3] ?? 0,
      norm.array[i * 3 + 1] ?? 1,
      norm.array[i * 3 + 2] ?? 0,
      uvScale,
      uvScale,
    );
    uv.array[i * 2] = u;
    uv.array[i * 2 + 1] = v;
  }
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.version++;
  return geo;
}

/**
 * Generates an organic tapered tree trunk with flared root buttresses and subtle curvature.
 */
export function createOrganicTrunkGeometry(options: OrganicTrunkGeometryOptions = {}): BufferGeometry {
  const height = Math.max(0.5, options.height ?? 3.6);
  const baseRadius = Math.max(0.05, options.baseRadius ?? 0.28);
  const topRadius = Math.max(0.02, options.topRadius ?? 0.11);
  const curveOffset = options.curveOffset ?? 0.24;
  const radSegs = Math.max(6, Math.floor(options.radialSegments ?? 10));
  const hSegs = Math.max(4, Math.floor(options.heightSegments ?? 8));
  const flares = Math.max(3, Math.floor(options.flares ?? 4));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let yIdx = 0; yIdx <= hSegs; yIdx++) {
    const t = yIdx / hSegs;
    const y = t * height;
    const swayX = Math.sin(t * Math.PI * 0.85) * curveOffset;
    const swayZ = (1 - Math.cos(t * Math.PI * 0.7)) * curveOffset * 0.45;
    const radiusBase = baseRadius + (topRadius - baseRadius) * Math.pow(t, 0.78);
    const rootFlareWeight = Math.exp(-t * 5.2) * 0.34;

    for (let s = 0; s <= radSegs; s++) {
      const u = s / radSegs;
      const theta = u * Math.PI * 2;
      const r = radiusBase * (1 + rootFlareWeight * (0.5 + 0.5 * Math.cos(theta * flares)));
      positions.push(swayX + Math.cos(theta) * r, y, swayZ - Math.sin(theta) * r);
      uvs.push(u * 2, t * (height / 1.5));
    }
  }

  const stride = radSegs + 1;
  for (let yIdx = 0; yIdx < hSegs; yIdx++) {
    for (let s = 0; s < radSegs; s++) {
      const a = yIdx * stride + s;
      const b = a + stride;
      const c = b + 1;
      const d = a + 1;
      indices.push(a, d, b, d, c, b);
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

/**
 * Generates an organic multi-lobed foliage canopy cluster instead of primitive single spheres.
 */
export function createOrganicFoliageClusterGeometry(
  options: OrganicFoliageClusterOptions = {},
): BufferGeometry {
  const radius = Math.max(0.2, options.radius ?? 1.65);
  const lobes = Math.max(3, Math.min(8, Math.floor(options.lobes ?? 5)));
  const seed = options.seed ?? 31.4;
  const wSegs = Math.max(6, Math.floor(options.widthSegments ?? 9));
  const hSegs = Math.max(4, Math.floor(options.heightSegments ?? 6));

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let l = 0; l < lobes; l++) {
    const isTop = l === 0;
    const ang = ((l - 1) / Math.max(1, lobes - 1)) * Math.PI * 2 + seed * 0.25;
    const offsetR = isTop ? 0 : radius * (0.42 + 0.14 * deterministicHash3(l, 1, 2, seed));
    const cx = isTop ? 0 : Math.cos(ang) * offsetR;
    const cy = isTop ? radius * 0.28 : (deterministicHash3(l, 3, 4, seed) - 0.35) * radius * 0.28;
    const cz = isTop ? 0 : Math.sin(ang) * offsetR;
    const lobeScaleX = (isTop ? 0.92 : 0.72) * radius;
    const lobeScaleY = (isTop ? 0.76 : 0.62) * radius;
    const lobeScaleZ = (isTop ? 0.92 : 0.72) * radius;

    const baseVert = positions.length / 3;
    for (let y = 0; y <= hSegs; y++) {
      const v = y / hSegs;
      const phi = v * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let x = 0; x <= wSegs; x++) {
        const u = x / wSegs;
        const theta = u * Math.PI * 2;
        const nx = Math.cos(theta) * sinP;
        const ny = cosP;
        const nz = -Math.sin(theta) * sinP;
        const jitter = 0.88 + 0.24 * Math.sin(nx * 5.2 + nz * 4.7 + l * 1.9 + seed);
        positions.push(cx + nx * lobeScaleX * jitter, cy + ny * lobeScaleY * jitter, cz + nz * lobeScaleZ * jitter);
        uvs.push(u * 2, v * 2);
      }
    }

    const row = wSegs + 1;
    for (let y = 0; y < hSegs; y++) {
      for (let x = 0; x < wSegs; x++) {
        const a = baseVert + y * row + x;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        if (y !== 0) indices.push(a, c, b);
        if (y !== hSegs - 1) indices.push(b, c, d);
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Bias canopy normals upward to emulate sunlit foliage scattering
  const norm = geo.getAttribute('normal')!;
  for (let i = 0; i < norm.count; i++) {
    const nx = norm.array[i * 3] ?? 0;
    const ny = (norm.array[i * 3 + 1] ?? 0) + 0.32;
    const nz = norm.array[i * 3 + 2] ?? 0;
    const len = Math.max(Math.hypot(nx, ny, nz), 1e-6);
    norm.array[i * 3] = nx / len;
    norm.array[i * 3 + 1] = ny / len;
    norm.array[i * 3 + 2] = nz / len;
  }
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an industrial 55-gallon ribbed drum geometry with rolled chimes and rolling hoops.
 */
export function createFlutedBarrelGeometry(options: FlutedBarrelGeometryOptions = {}): BufferGeometry {
  const r = Math.max(0.1, options.radius ?? 0.42);
  const h = Math.max(0.2, options.height ?? 1.18);
  const segs = Math.max(8, Math.floor(options.segments ?? 20));
  const rib = Math.max(0.004, options.ribDepth ?? 0.022);
  const halfH = h * 0.5;

  const geo = createLatheProfileGeometry(
    [
      { radius: 0.001, y: -halfH },
      { radius: r, y: -halfH },
      { radius: r + 0.012, y: -halfH + 0.025 },
      { radius: r, y: -halfH + 0.055 },
      { radius: r, y: -halfH * 0.38 },
      { radius: r + rib, y: -halfH * 0.34 },
      { radius: r, y: -halfH * 0.3 },
      { radius: r, y: halfH * 0.3 },
      { radius: r + rib, y: halfH * 0.34 },
      { radius: r, y: halfH * 0.38 },
      { radius: r, y: halfH - 0.055 },
      { radius: r + 0.016, y: halfH - 0.025 },
      { radius: r + 0.016, y: halfH },
      { radius: r - 0.028, y: halfH },
      { radius: r - 0.032, y: halfH - 0.018 },
      { radius: 0.001, y: halfH - 0.018 },
    ],
    segs,
  );
  geo.computeTangents();
  return geo;
}

/**
 * Generates a machined MIL-STD-1913 Picatinny rail geometry with raised cross-slot recoil lugs.
 */
export function createPicatinnyRailGeometry(options: PicatinnyRailGeometryOptions = {}): BufferGeometry {
  const length = Math.max(0.04, options.length ?? 0.42);
  const width = Math.max(0.01, options.width ?? 0.022);
  const height = Math.max(0.005, options.height ?? 0.011);
  const slotCount = Math.max(2, Math.floor(options.slotCount ?? Math.max(4, Math.round(length / 0.015))));

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hw = width * 0.5;
  const stemW = width * 0.38;
  const halfLen = length * 0.5;
  const baseTopY = -height * 0.05;
  const bottomY = -height * 0.5;
  const toothTopY = height * 0.5;

  // Base riser beam
  const addBoxSection = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
  ): void => {
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], 4, 4);
    pushFaceQuad(positions, normals, uvs, indices, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], 4, 4);
    pushFaceQuad(positions, normals, uvs, indices, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], 4, 4);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], 4, 4);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], 4, 4);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], 4, 4);
  };

  addBoxSection(-stemW, stemW, bottomY, baseTopY, -halfLen, halfLen);

  // Machined raised teeth along Z
  const pitch = length / slotCount;
  const lugHalfZ = pitch * 0.28;
  for (let i = 0; i < slotCount; i++) {
    const cz = -halfLen + (i + 0.5) * pitch;
    addBoxSection(-hw, hw, baseTopY, toothTopY, cz - lugHalfZ, cz + lugHalfZ);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates an organically tapered anatomical limb or combat sleeve mesh centered along Y
 * (`[-length/2 .. +length/2]`) with shoulder/thigh swell, forearm/calf contour, and rounded joints.
 */
export function createAnatomicalLimbGeometry(
  options: AnatomicalLimbGeometryOptions = {},
): BufferGeometry {
  const len = Math.max(0.08, options.length ?? 0.34);
  const rTop = Math.max(0.012, options.radiusTop ?? 0.068);
  const rMid = Math.max(0.012, options.radiusMid ?? rTop * 1.06);
  const rBot = Math.max(0.01, options.radiusBottom ?? rTop * 0.72);
  const segs = Math.max(8, Math.floor(options.radialSegments ?? 14));
  const aspectZ = Math.max(0.65, Math.min(1.4, options.aspectZ ?? 1.06));
  const half = len * 0.5;

  const geo = createLatheProfileGeometry(
    [
      { radius: 0.001, y: -half - rBot * 0.45 },
      { radius: rBot * 0.85, y: -half - rBot * 0.12 },
      { radius: rBot, y: -half + len * 0.06 },
      { radius: rBot * 0.55 + rMid * 0.45, y: -half + len * 0.34 },
      { radius: rMid, y: half * 0.24 },
      { radius: rMid * 0.35 + rTop * 0.65, y: half - len * 0.14 },
      { radius: rTop * 0.92, y: half + rTop * 0.1 },
      { radius: 0.001, y: half + rTop * 0.48 },
    ],
    segs,
  );

  if (Math.abs(aspectZ - 1.0) > 1e-4) {
    const pos = geo.getAttribute('position');
    if (pos) {
      for (let i = 0; i < pos.count; i++) {
        pos.array[i * 3 + 2] = (pos.array[i * 3 + 2] ?? 0) * aspectZ;
      }
      geo.computeVertexNormals();
    }
  }
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates a modular military HESCO bastion / sand-filled gabion wall section with bulging
 * geotextile cells, crowned earth fill mounds, and steel mesh corner posts.
 */
export function createHescoBastionGeometry(
  options: HescoBastionGeometryOptions = {},
): BufferGeometry {
  const width = Math.max(0.6, options.width ?? 2.4);
  const height = Math.max(0.5, options.height ?? 1.25);
  const depth = Math.max(0.5, options.depth ?? 1.05);
  const cells = Math.max(1, Math.min(8, Math.floor(options.cells ?? 3)));
  const uvScale = Math.max(0.1, options.uvScale ?? 0.9);

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const halfH = height * 0.5;
  const halfD = depth * 0.5;
  const cellW = width / cells;
  const bulge = Math.min(depth * 0.09, cellW * 0.085);

  const addCell = (cx: number, cw: number): void => {
    const x0 = cx - cw * 0.485;
    const x1 = cx + cw * 0.485;
    const xm0 = cx - cw * 0.34;
    const xm1 = cx + cw * 0.34;
    const y0 = -halfH;
    const ym0 = -halfH + height * 0.16;
    const ym1 = halfH - height * 0.16;
    const y1 = halfH;
    const crownY = halfH + height * 0.065;
    const zF = halfD;
    const zB = -halfD;
    const zFB = halfD + bulge;
    const zBB = -halfD - bulge;

    // Front bulging lower, middle & upper geotextile panels + end walls
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, zF], [x1, y0, zF], [x1, ym0, zFB], [x0, ym0, zFB], [0, -0.3, 1], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x0, ym0, zFB], [x1, ym0, zFB], [x1, ym1, zFB], [x0, ym1, zFB], [0, 0, 1], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x0, ym1, zFB], [x1, ym1, zFB], [x1, y1, zF], [x0, y1, zF], [0, 0.3, 1], uvScale, uvScale);

    pushFaceQuad(positions, normals, uvs, indices, [x1, y0, zB], [x0, y0, zB], [x0, ym0, zBB], [x1, ym0, zBB], [0, -0.3, -1], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x1, ym0, zBB], [x0, ym0, zBB], [x0, ym1, zBB], [x1, ym1, zBB], [0, 0, -1], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x1, ym1, zBB], [x0, ym1, zBB], [x0, y1, zB], [x1, y1, zB], [0, 0.3, -1], uvScale, uvScale);

    // Side cell dividers & bottom
    pushFaceQuad(positions, normals, uvs, indices, [x1, y0, zF], [x1, y0, zB], [x1, y1, zB], [x1, y1, zF], [1, 0, 0], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, zB], [x0, y0, zF], [x0, y1, zF], [x0, y1, zB], [-1, 0, 0], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y0, zB], [x1, y0, zB], [x1, y0, zF], [x0, y0, zF], [0, -1, 0], uvScale, uvScale);

    // Domed earth fill crown across top of cell
    const cz0 = -halfD * 0.56;
    const cz1 = halfD * 0.56;
    pushFaceQuad(positions, normals, uvs, indices, [x0, y1, zF], [x1, y1, zF], [xm1, crownY, cz1], [xm0, crownY, cz1], [0, 1, 0.4], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [xm0, crownY, cz0], [xm1, crownY, cz0], [x1, y1, zB], [x0, y1, zB], [0, 1, -0.4], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [xm0, crownY, cz1], [xm1, crownY, cz1], [xm1, crownY, cz0], [xm0, crownY, cz0], [0, 1, 0], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x1, y1, zF], [x1, y1, zB], [xm1, crownY, cz0], [xm1, crownY, cz1], [0.4, 1, 0], uvScale, uvScale);
    pushFaceQuad(positions, normals, uvs, indices, [x0, y1, zB], [x0, y1, zF], [xm0, crownY, cz1], [xm0, crownY, cz0], [-0.4, 1, 0], uvScale, uvScale);
  };

  for (let c = 0; c < cells; c++) {
    const cx = -width * 0.5 + (c + 0.5) * cellW;
    addCell(cx, cellW);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}
