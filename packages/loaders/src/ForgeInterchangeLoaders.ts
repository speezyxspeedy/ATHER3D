import { BufferAttribute, BufferGeometry, validateMeshGeometry, type MeshValidationReport } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Mesh } from '@aether3d/scene';

export interface ImportDiagnosticReport {
  readonly format: 'ply_ascii' | 'ply_binary_le' | 'fbx_ascii';
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly preservedAttributes: readonly string[];
  readonly validation: MeshValidationReport;
  readonly warnings: readonly string[];
  readonly unsupportedFeatures: readonly string[];
}

export interface PlyParseResult {
  readonly mesh: Mesh;
  readonly diagnostics: ImportDiagnosticReport;
}

interface PlyProperty {
  readonly name: string;
  readonly type: string;
  readonly isList: boolean;
  readonly countType?: string;
}

const PLY_TYPE_SIZE: Record<string, number> = {
  char: 1, int8: 1, uchar: 1, uint8: 1,
  short: 2, int16: 2, ushort: 2, uint16: 2,
  int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4,
  double: 8, float64: 8,
};

function readPlyScalar(view: DataView, offset: number, type: string): { value: number; bytes: number } {
  switch (type) {
    case 'char': case 'int8': return { value: view.getInt8(offset), bytes: 1 };
    case 'uchar': case 'uint8': return { value: view.getUint8(offset), bytes: 1 };
    case 'short': case 'int16': return { value: view.getInt16(offset, true), bytes: 2 };
    case 'ushort': case 'uint16': return { value: view.getUint16(offset, true), bytes: 2 };
    case 'int': case 'int32': return { value: view.getInt32(offset, true), bytes: 4 };
    case 'uint': case 'uint32': return { value: view.getUint32(offset, true), bytes: 4 };
    case 'double': case 'float64': return { value: view.getFloat64(offset, true), bytes: 8 };
    case 'float': case 'float32':
    default: return { value: view.getFloat32(offset, true), bytes: 4 };
  }
}

/**
 * Parses ASCII (`ascii 1.0`) or Binary Little-Endian (`binary_little_endian 1.0`) PLY files,
 * preserving positions, normals, UVs (`s`/`t` or `u`/`v`), vertex colors, and polygonal faces.
 */
export function parsePly(input: string | Uint8Array | ArrayBuffer): PlyParseResult {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);

  // Locate `end_header` cleanly in header byte range
  const asciiDecoder = new TextDecoder('utf-8');
  const headSlice = asciiDecoder.decode(bytes.subarray(0, Math.min(bytes.length, 8192)));
  const endMarker = headSlice.match(/end_header(?:\r?\n)/);
  if (!endMarker || endMarker.index === undefined) {
    throw new Error('Invalid PLY: missing end_header marker.');
  }
  const headerText = headSlice.slice(0, endMarker.index + endMarker[0].length);
  const headerByteLen = new TextEncoder().encode(headerText).length;
  const lines = headerText.split(/\r?\n/);

  let format: 'ply_ascii' | 'ply_binary_le' = 'ply_ascii';
  let vertCount = 0;
  let faceCount = 0;
  let currentElement = '';
  const vertProps: PlyProperty[] = [];
  const faceProps: PlyProperty[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('comment') || line === 'ply' || line === 'end_header') continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'format') {
      if (parts[1] === 'binary_little_endian') format = 'ply_binary_le';
      else if (parts[1] !== 'ascii') throw new Error(`Unsupported PLY format "${parts[1]}".`);
    } else if (parts[0] === 'element') {
      currentElement = parts[1] ?? '';
      if (currentElement === 'vertex') vertCount = Number(parts[2] ?? 0);
      else if (currentElement === 'face') faceCount = Number(parts[2] ?? 0);
    } else if (parts[0] === 'property') {
      const target = currentElement === 'vertex' ? vertProps : currentElement === 'face' ? faceProps : null;
      if (!target) continue;
      if (parts[1] === 'list') {
        target.push({ name: parts[4] ?? 'vertex_indices', type: parts[3] ?? 'int', isList: true, countType: parts[2] ?? 'uchar' });
      } else {
        target.push({ name: parts[2] ?? '', type: parts[1] ?? 'float', isList: false });
      }
    }
  }

  const positions = new Float32Array(vertCount * 3);
  const hasNorm = vertProps.some((p) => p.name === 'nx');
  const hasUv = vertProps.some((p) => p.name === 's' || p.name === 'u' || p.name === 'texture_u');
  const hasColor = vertProps.some((p) => p.name === 'red' || p.name === 'r');
  const normals = hasNorm ? new Float32Array(vertCount * 3) : null;
  const uvs = hasUv ? new Float32Array(vertCount * 2) : null;
  const colors = hasColor ? new Float32Array(vertCount * 3) : null;
  const indices: number[] = [];

  if (format === 'ply_ascii') {
    const bodyText = asciiDecoder.decode(bytes.subarray(headerByteLen)).trim();
    const bodyLines = bodyText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    for (let i = 0; i < vertCount; i++) {
      const cols = bodyLines[i]?.trim().split(/\s+/) ?? [];
      for (let p = 0; p < vertProps.length; p++) {
        const prop = vertProps[p]!;
        const val = Number(cols[p] ?? 0);
        assignPlyVertProp(prop.name, prop.type, val, i, positions, normals, uvs, colors);
      }
    }
    for (let f = 0; f < faceCount; f++) {
      const cols = bodyLines[vertCount + f]?.trim().split(/\s+/) ?? [];
      const n = Number(cols[0] ?? 0);
      for (let k = 1; k < n - 1; k++) {
        indices.push(Number(cols[1]), Number(cols[1 + k]), Number(cols[2 + k]));
      }
    }
  } else {
    const view = new DataView(bytes.buffer, bytes.byteOffset + headerByteLen, bytes.byteLength - headerByteLen);
    let ptr = 0;
    for (let i = 0; i < vertCount; i++) {
      for (const prop of vertProps) {
        if (prop.isList) continue;
        const { value, bytes: sz } = readPlyScalar(view, ptr, prop.type);
        ptr += sz;
        assignPlyVertProp(prop.name, prop.type, value, i, positions, normals, uvs, colors);
      }
    }
    const listProp = faceProps.find((p) => p.isList) ?? { name: 'vertex_indices', type: 'int', isList: true, countType: 'uchar' };
    for (let f = 0; f < faceCount; f++) {
      const cnt = readPlyScalar(view, ptr, listProp.countType ?? 'uchar');
      ptr += cnt.bytes;
      const poly: number[] = [];
      for (let k = 0; k < cnt.value; k++) {
        const idx = readPlyScalar(view, ptr, listProp.type);
        ptr += idx.bytes;
        poly.push(idx.value);
      }
      for (let k = 1; k < poly.length - 1; k++) {
        indices.push(poly[0]!, poly[k]!, poly[k + 1]!);
      }
    }
  }

  void PLY_TYPE_SIZE;
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  if (normals) geo.setAttribute('normal', new BufferAttribute(normals, 3));
  if (uvs) geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new BufferAttribute(colors, 3));
  if (indices.length >= 3) geo.setIndex(indices);
  if (!normals) geo.computeVertexNormals();
  if (uvs && indices.length >= 3) geo.computeTangents();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mesh = new Mesh(geo, new MeshStandardMaterial({ color: 0xffffff }));
  mesh.name = 'ImportedPlyMesh';
  const validation = validateMeshGeometry(geo);
  return {
    mesh,
    diagnostics: {
      format,
      vertexCount: vertCount,
      triangleCount: Math.floor(indices.length / 3),
      preservedAttributes: Array.from(geo.attributes.keys()),
      validation,
      warnings: validation.issues,
      unsupportedFeatures: [],
    },
  };
}

function assignPlyVertProp(
  name: string,
  type: string,
  val: number,
  vi: number,
  pos: Float32Array,
  nrm: Float32Array | null,
  uv: Float32Array | null,
  col: Float32Array | null,
): void {
  if (name === 'x') pos[vi * 3] = val;
  else if (name === 'y') pos[vi * 3 + 1] = val;
  else if (name === 'z') pos[vi * 3 + 2] = val;
  else if (nrm && name === 'nx') nrm[vi * 3] = val;
  else if (nrm && name === 'ny') nrm[vi * 3 + 1] = val;
  else if (nrm && name === 'nz') nrm[vi * 3 + 2] = val;
  else if (uv && (name === 's' || name === 'u' || name === 'texture_u')) uv[vi * 2] = val;
  else if (uv && (name === 't' || name === 'v' || name === 'texture_v')) uv[vi * 2 + 1] = val;
  else if (col && (name === 'red' || name === 'r')) col[vi * 3] = type === 'uchar' || type === 'uint8' ? val / 255 : val;
  else if (col && (name === 'green' || name === 'g')) col[vi * 3 + 1] = type === 'uchar' || type === 'uint8' ? val / 255 : val;
  else if (col && (name === 'blue' || name === 'b')) col[vi * 3 + 2] = type === 'uchar' || type === 'uint8' ? val / 255 : val;
}

/**
 * ASCII FBX geometry parser extracting Geometry Vertices, negative-terminated PolygonVertexIndex
 * N-gon polygons, unit scales, and explicit compatibility diagnostics.
 */
export function parseFbxAscii(source: string, unitScaleMeters = 0.01): PlyParseResult {
  if (source.startsWith('Kaydara FBX Binary')) {
    throw new Error('Binary FBX requires external SDK conversion; ASCII FBX (2014+) is supported natively.');
  }
  const vertMatch = source.match(/Vertices:\s*\*\d+\s*\{\s*a:\s*([\s\S]*?)\}/);
  const polyMatch = source.match(/PolygonVertexIndex:\s*\*\d+\s*\{\s*a:\s*([\s\S]*?)\}/);
  if (!vertMatch || !polyMatch) {
    throw new Error('ASCII FBX does not contain valid Geometry Vertices / PolygonVertexIndex blocks.');
  }
  const vertsRaw = vertMatch[1]!.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
  const polyRaw = polyMatch[1]!.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));

  const positions = new Float32Array(vertsRaw.length);
  for (let i = 0; i < vertsRaw.length; i++) positions[i] = vertsRaw[i]! * unitScaleMeters;

  const indices: number[] = [];
  let poly: number[] = [];
  for (const idx of polyRaw) {
    if (idx < 0) {
      poly.push(~idx); // FBX encodes polygon end via bitwise NOT (-index - 1)
      for (let i = 1; i < poly.length - 1; i++) {
        indices.push(poly[0]!, poly[i]!, poly[i + 1]!);
      }
      poly = [];
    } else {
      poly.push(idx);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mesh = new Mesh(geo, new MeshStandardMaterial({ color: 0xffffff }));
  mesh.name = 'ImportedFbxAsciiMesh';
  const validation = validateMeshGeometry(geo);
  return {
    mesh,
    diagnostics: {
      format: 'fbx_ascii',
      vertexCount: positions.length / 3,
      triangleCount: Math.floor(indices.length / 3),
      preservedAttributes: ['position', 'normal'],
      validation,
      warnings: validation.issues,
      unsupportedFeatures: [
        'Binary FBX blobs are rejected explicitly; convert to ASCII FBX or glTF/GLB.',
        'Skeletal skinning weights & animation curves are skipped in static FBX geometry import.',
      ],
    },
  };
}
