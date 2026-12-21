import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Mesh } from '@aether3d/scene';

export function parseObj(source: string): Mesh {
  const rawPositions: number[] = [];
  const rawUvs: number[] = [];
  const rawNormals: number[] = [];

  const outPositions: number[] = [];
  const outUvs: number[] = [];
  const outNormals: number[] = [];
  let hasAnyUv = false;
  let hasAnyNormal = false;
  let objectName = '';

  const lines = source.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const keyword = parts[0];

    if (keyword === 'o' || keyword === 'g') {
      if (!objectName && parts[1]) objectName = parts[1];
    } else if (keyword === 'v') {
      if (parts.length < 4) throw new Error(`Invalid OBJ vertex line: "${line}"`);
      rawPositions.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    } else if (keyword === 'vt') {
      if (parts.length < 3) throw new Error(`Invalid OBJ UV line: "${line}"`);
      rawUvs.push(Number(parts[1]), Number(parts[2]));
    } else if (keyword === 'vn') {
      if (parts.length < 4) throw new Error(`Invalid OBJ normal line: "${line}"`);
      rawNormals.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
    } else if (keyword === 'f') {
      if (parts.length < 4) throw new Error(`OBJ face requires at least 3 vertices: "${line}"`);
      const verts = parts.slice(1).map((token) => parseFaceVertex(token, rawPositions.length / 3, rawUvs.length / 2, rawNormals.length / 3));
      for (let i = 1; i < verts.length - 1; i++) {
        const tri = [verts[0]!, verts[i]!, verts[i + 1]!];
        for (const v of tri) {
          outPositions.push(
            rawPositions[v.v * 3]!,
            rawPositions[v.v * 3 + 1]!,
            rawPositions[v.v * 3 + 2]!,
          );
          if (v.vt !== null) {
            hasAnyUv = true;
            outUvs.push(rawUvs[v.vt * 2]!, rawUvs[v.vt * 2 + 1]!);
          } else {
            outUvs.push(0, 0);
          }
          if (v.vn !== null) {
            hasAnyNormal = true;
            outNormals.push(
              rawNormals[v.vn * 3]!,
              rawNormals[v.vn * 3 + 1]!,
              rawNormals[v.vn * 3 + 2]!,
            );
          } else {
            outNormals.push(0, 0, 1);
          }
        }
      }
    }
  }

  if (outPositions.length === 0) {
    throw new Error('OBJ source contains no triangle faces.');
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(outPositions), 3));
  if (hasAnyUv) {
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(outUvs), 2));
  }
  if (hasAnyNormal) {
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(outNormals), 3));
  } else {
    geometry.computeVertexNormals();
  }
  geometry.computeBoundingSphere();

  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: 0xffffff }));
  mesh.name = objectName;
  return mesh;
}

function parseFaceVertex(
  token: string,
  posCount: number,
  uvCount: number,
  normalCount: number,
): { v: number; vt: number | null; vn: number | null } {
  const segs = token.split('/');
  const v = resolveObjIndex(segs[0] ?? '', posCount, 'vertex');
  const vt = segs[1] ? resolveObjIndex(segs[1], uvCount, 'UV') : null;
  const vn = segs[2] ? resolveObjIndex(segs[2], normalCount, 'normal') : null;
  return { v, vt, vn };
}

function resolveObjIndex(raw: string, total: number, kind: string): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed === 0) {
    throw new Error(`Invalid OBJ ${kind} index "${raw}".`);
  }
  const index = parsed > 0 ? parsed - 1 : total + parsed;
  if (index < 0 || index >= total) {
    throw new RangeError(`OBJ ${kind} index ${parsed} is out of bounds (count=${total}).`);
  }
  return index;
}

export function parseStl(input: ArrayBuffer | Uint8Array | string): Mesh {
  if (typeof input === 'string') {
    return parseAsciiStl(input);
  }
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = view.getUint32(80, true);
    if (84 + triCount * 50 === bytes.byteLength) {
      return parseBinaryStl(view, triCount);
    }
  }
  const text = new TextDecoder().decode(bytes);
  if (text.trimStart().startsWith('solid')) {
    return parseAsciiStl(text);
  }
  throw new Error('Invalid STL data: neither valid binary STL length nor ASCII "solid" header.');
}

function parseBinaryStl(view: DataView, triCount: number): Mesh {
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  for (let i = 0; i < triCount; i++) {
    const base = 84 + i * 50;
    const nx = view.getFloat32(base, true);
    const ny = view.getFloat32(base + 4, true);
    const nz = view.getFloat32(base + 8, true);
    for (let v = 0; v < 3; v++) {
      const vBase = base + 12 + v * 12;
      const out = i * 9 + v * 3;
      positions[out] = view.getFloat32(vBase, true);
      positions[out + 1] = view.getFloat32(vBase + 4, true);
      positions[out + 2] = view.getFloat32(vBase + 8, true);
      normals[out] = nx;
      normals[out + 1] = ny;
      normals[out + 2] = nz;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.computeBoundingSphere();
  return new Mesh(geometry, new MeshStandardMaterial({ color: 0xffffff }));
}

function parseAsciiStl(text: string): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  let currentNormal: [number, number, number] = [0, 0, 1];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('facet normal ')) {
      const parts = line.split(/\s+/);
      currentNormal = [Number(parts[2]), Number(parts[3]), Number(parts[4])];
    } else if (line.startsWith('vertex ')) {
      const parts = line.split(/\s+/);
      positions.push(Number(parts[1]), Number(parts[2]), Number(parts[3]));
      normals.push(currentNormal[0], currentNormal[1], currentNormal[2]);
    }
  }
  if (positions.length === 0 || positions.length % 9 !== 0) {
    throw new Error('ASCII STL contains no valid triangle facets.');
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.computeBoundingSphere();
  return new Mesh(geometry, new MeshStandardMaterial({ color: 0xffffff }));
}
