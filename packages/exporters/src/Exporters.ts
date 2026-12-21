import { BufferGeometry } from '@aether3d/geometry';
import { Mesh } from '@aether3d/scene';

function resolveGeometry(target: BufferGeometry | Mesh): BufferGeometry {
  return target instanceof Mesh ? target.geometry : target;
}

export function exportObj(target: BufferGeometry | Mesh, name?: string): string {
  const geometry = resolveGeometry(target);
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count === 0) {
    throw new Error('Cannot export geometry without a non-empty position attribute.');
  }
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  const objectName = name ?? (target instanceof Mesh && target.name ? target.name : 'AetherMesh');

  const lines: string[] = [`# Exported by @aether3d/exporters`, `o ${objectName}`];
  for (let i = 0; i < pos.count; i++) {
    lines.push(`v ${pos.array[i * 3]} ${pos.array[i * 3 + 1]} ${pos.array[i * 3 + 2]}`);
  }
  if (uv && uv.itemSize >= 2) {
    for (let i = 0; i < uv.count; i++) {
      lines.push(`vt ${uv.array[i * 2]} ${uv.array[i * 2 + 1]}`);
    }
  }
  if (normal && normal.itemSize >= 3) {
    for (let i = 0; i < normal.count; i++) {
      lines.push(`vn ${normal.array[i * 3]} ${normal.array[i * 3 + 1]} ${normal.array[i * 3 + 2]}`);
    }
  }

  const indexCount = geometry.index ? geometry.index.length : pos.count;
  const formatRef = (idx1: number): string => {
    if (uv && normal) return `${idx1}/${idx1}/${idx1}`;
    if (uv) return `${idx1}/${idx1}`;
    if (normal) return `${idx1}//${idx1}`;
    return `${idx1}`;
  };

  for (let i = 0; i + 2 < indexCount; i += 3) {
    const a = (geometry.index ? geometry.index[i]! : i) + 1;
    const b = (geometry.index ? geometry.index[i + 1]! : i + 1) + 1;
    const c = (geometry.index ? geometry.index[i + 2]! : i + 2) + 1;
    lines.push(`f ${formatRef(a)} ${formatRef(b)} ${formatRef(c)}`);
  }

  return lines.join('\n') + '\n';
}

export function exportBinaryStl(target: BufferGeometry | Mesh): Uint8Array {
  const geometry = resolveGeometry(target);
  const pos = geometry.getAttribute('position');
  if (!pos || pos.itemSize < 3 || pos.count === 0) {
    throw new Error('Cannot export geometry without a non-empty position attribute.');
  }
  const indexCount = geometry.index ? geometry.index.length : pos.count;
  const triCount = Math.floor(indexCount / 3);
  const buffer = new Uint8Array(84 + triCount * 50);
  const view = new DataView(buffer.buffer);
  view.setUint32(80, triCount, true);

  for (let t = 0; t < triCount; t++) {
    const ia = geometry.index ? geometry.index[t * 3]! : t * 3;
    const ib = geometry.index ? geometry.index[t * 3 + 1]! : t * 3 + 1;
    const ic = geometry.index ? geometry.index[t * 3 + 2]! : t * 3 + 2;

    const ax = pos.array[ia * 3]!;
    const ay = pos.array[ia * 3 + 1]!;
    const az = pos.array[ia * 3 + 2]!;
    const bx = pos.array[ib * 3]!;
    const by = pos.array[ib * 3 + 1]!;
    const bz = pos.array[ib * 3 + 2]!;
    const cx = pos.array[ic * 3]!;
    const cy = pos.array[ic * 3 + 1]!;
    const cz = pos.array[ic * 3 + 2]!;

    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const base = 84 + t * 50;
    view.setFloat32(base, nx, true);
    view.setFloat32(base + 4, ny, true);
    view.setFloat32(base + 8, nz, true);

    view.setFloat32(base + 12, ax, true);
    view.setFloat32(base + 16, ay, true);
    view.setFloat32(base + 20, az, true);

    view.setFloat32(base + 24, bx, true);
    view.setFloat32(base + 28, by, true);
    view.setFloat32(base + 32, bz, true);

    view.setFloat32(base + 36, cx, true);
    view.setFloat32(base + 40, cy, true);
    view.setFloat32(base + 44, cz, true);
  }

  return buffer;
}
