import { BufferGeometry } from '@aether3d/geometry';
import { Mesh } from '@aether3d/scene';
import { exportBinaryStl, exportObj } from './Exporters.js';

export interface ExportDiagnosticReport {
  readonly format: 'obj' | 'stl_binary' | 'ply_ascii' | 'ply_binary_le';
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly preservedAttributes: readonly string[];
  readonly discardedAttributes: readonly string[];
  readonly warnings: readonly string[];
}

function getGeo(target: BufferGeometry | Mesh): BufferGeometry {
  return target instanceof Mesh ? target.geometry : target;
}

export function exportPlyAscii(target: BufferGeometry | Mesh): { text: string; diagnostics: ExportDiagnosticReport } {
  const geo = getGeo(target);
  const pos = geo.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count === 0) {
    throw new Error('exportPlyAscii requires a non-empty position attribute.');
  }
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const col = geo.getAttribute('color');
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);

  const lines: string[] = [
    'ply',
    'format ascii 1.0',
    `element vertex ${pos.count}`,
    'property float x',
    'property float y',
    'property float z',
  ];
  const preserved: string[] = ['position'];
  const discarded: string[] = [];

  if (nrm) { lines.push('property float nx', 'property float ny', 'property float nz'); preserved.push('normal'); }
  if (uv) { lines.push('property float s', 'property float t'); preserved.push('uv'); }
  if (col) { lines.push('property uchar red', 'property uchar green', 'property uchar blue'); preserved.push('color'); }
  for (const attr of geo.attributes.keys()) {
    if (!['position', 'normal', 'uv', 'color'].includes(attr)) discarded.push(attr);
  }
  lines.push(`element face ${triCount}`, 'property list uchar int vertex_indices', 'end_header');

  for (let i = 0; i < pos.count; i++) {
    let row = `${pos.array[i * pos.itemSize]} ${pos.array[i * pos.itemSize + 1]} ${pos.array[i * pos.itemSize + 2]}`;
    if (nrm) row += ` ${nrm.array[i * nrm.itemSize]} ${nrm.array[i * nrm.itemSize + 1]} ${nrm.array[i * nrm.itemSize + 2]}`;
    if (uv) row += ` ${uv.array[i * uv.itemSize]} ${uv.array[i * uv.itemSize + 1]}`;
    if (col) {
      const mul = col.array instanceof Float32Array ? 255 : 1;
      row += ` ${Math.round((col.array[i * col.itemSize] ?? 1) * mul)} ${Math.round((col.array[i * col.itemSize + 1] ?? 1) * mul)} ${Math.round((col.array[i * col.itemSize + 2] ?? 1) * mul)}`;
    }
    lines.push(row);
  }
  for (let t = 0; t < triCount; t++) {
    const a = idx ? idx[t * 3]! : t * 3;
    const b = idx ? idx[t * 3 + 1]! : t * 3 + 1;
    const c = idx ? idx[t * 3 + 2]! : t * 3 + 2;
    lines.push(`3 ${a} ${b} ${c}`);
  }

  return {
    text: lines.join('\n') + '\n',
    diagnostics: {
      format: 'ply_ascii',
      vertexCount: pos.count,
      triangleCount: triCount,
      preservedAttributes: preserved,
      discardedAttributes: discarded,
      warnings: discarded.length > 0 ? [`Attributes [${discarded.join(', ')}] omitted in ASCII PLY export.`] : [],
    },
  };
}

export function exportPlyBinary(target: BufferGeometry | Mesh): { data: Uint8Array; diagnostics: ExportDiagnosticReport } {
  const geo = getGeo(target);
  const pos = geo.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count === 0) {
    throw new Error('exportPlyBinary requires a non-empty position attribute.');
  }
  const nrm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const idx = geo.index;
  const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);

  const lines = [
    'ply',
    'format binary_little_endian 1.0',
    `element vertex ${pos.count}`,
    'property float x',
    'property float y',
    'property float z',
  ];
  const preserved: string[] = ['position'];
  let vertStride = 12;
  if (nrm) { lines.push('property float nx', 'property float ny', 'property float nz'); vertStride += 12; preserved.push('normal'); }
  if (uv) { lines.push('property float s', 'property float t'); vertStride += 8; preserved.push('uv'); }
  lines.push(`element face ${triCount}`, 'property list uchar int vertex_indices', 'end_header');
  const headerBytes = new TextEncoder().encode(lines.join('\n') + '\n');

  const faceStride = 1 + 12; // uchar(3) + 3x int32
  const out = new Uint8Array(headerBytes.length + pos.count * vertStride + triCount * faceStride);
  out.set(headerBytes, 0);
  const view = new DataView(out.buffer);
  let ptr = headerBytes.length;

  for (let i = 0; i < pos.count; i++) {
    view.setFloat32(ptr, pos.array[i * pos.itemSize]!, true); ptr += 4;
    view.setFloat32(ptr, pos.array[i * pos.itemSize + 1]!, true); ptr += 4;
    view.setFloat32(ptr, pos.array[i * pos.itemSize + 2]!, true); ptr += 4;
    if (nrm) {
      view.setFloat32(ptr, nrm.array[i * nrm.itemSize]!, true); ptr += 4;
      view.setFloat32(ptr, nrm.array[i * nrm.itemSize + 1]!, true); ptr += 4;
      view.setFloat32(ptr, nrm.array[i * nrm.itemSize + 2]!, true); ptr += 4;
    }
    if (uv) {
      view.setFloat32(ptr, uv.array[i * uv.itemSize]!, true); ptr += 4;
      view.setFloat32(ptr, uv.array[i * uv.itemSize + 1]!, true); ptr += 4;
    }
  }
  for (let t = 0; t < triCount; t++) {
    view.setUint8(ptr, 3); ptr += 1;
    view.setInt32(ptr, idx ? idx[t * 3]! : t * 3, true); ptr += 4;
    view.setInt32(ptr, idx ? idx[t * 3 + 1]! : t * 3 + 1, true); ptr += 4;
    view.setInt32(ptr, idx ? idx[t * 3 + 2]! : t * 3 + 2, true); ptr += 4;
  }

  const discarded = Array.from(geo.attributes.keys()).filter((k) => !preserved.includes(k));
  return {
    data: out,
    diagnostics: {
      format: 'ply_binary_le',
      vertexCount: pos.count,
      triangleCount: triCount,
      preservedAttributes: preserved,
      discardedAttributes: discarded,
      warnings: discarded.length > 0 ? [`Attributes [${discarded.join(', ')}] omitted in binary PLY.`] : [],
    },
  };
}

export function exportMeshWithDiagnostics(
  target: BufferGeometry | Mesh,
  format: 'obj' | 'stl_binary' | 'ply_ascii' | 'ply_binary_le',
): { payload: string | Uint8Array; diagnostics: ExportDiagnosticReport } {
  const geo = getGeo(target);
  const pos = geo.getAttribute('position');
  const triCount = geo.index ? Math.floor(geo.index.length / 3) : pos ? Math.floor(pos.count / 3) : 0;

  if (format === 'ply_ascii') {
    const res = exportPlyAscii(geo);
    return { payload: res.text, diagnostics: res.diagnostics };
  }
  if (format === 'ply_binary_le') {
    const res = exportPlyBinary(geo);
    return { payload: res.data, diagnostics: res.diagnostics };
  }
  if (format === 'obj') {
    const text = exportObj(target);
    const preserved = ['position', ...(geo.getAttribute('uv') ? ['uv'] : []), ...(geo.getAttribute('normal') ? ['normal'] : [])];
    const discarded = Array.from(geo.attributes.keys()).filter((k) => !preserved.includes(k));
    return {
      payload: text,
      diagnostics: {
        format: 'obj',
        vertexCount: pos?.count ?? 0,
        triangleCount: triCount,
        preservedAttributes: preserved,
        discardedAttributes: discarded,
        warnings: discarded.length > 0 ? [`OBJ omits [${discarded.join(', ')}].`] : [],
      },
    };
  }

  const bin = exportBinaryStl(target);
  const discarded = Array.from(geo.attributes.keys()).filter((k) => k !== 'position');
  return {
    payload: bin,
    diagnostics: {
      format: 'stl_binary',
      vertexCount: pos?.count ?? 0,
      triangleCount: triCount,
      preservedAttributes: ['position'],
      discardedAttributes: discarded,
      warnings: ['STL stores raw unindexed facets; UVs/vertex normals/colors are excluded cleanly by specification.'],
    },
  };
}
