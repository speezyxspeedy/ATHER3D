import { BufferGeometry } from '@aether3d/geometry';
import { Matrix4, Quaternion, Vector3 } from '@aether3d/math';

export function assertVectorClose(
  actual: Vector3,
  expected: Vector3,
  epsilon = 1e-5,
  label = 'Vector3',
): void {
  const dx = Math.abs(actual.x - expected.x);
  const dy = Math.abs(actual.y - expected.y);
  const dz = Math.abs(actual.z - expected.z);
  if (dx > epsilon || dy > epsilon || dz > epsilon) {
    throw new Error(
      `${label} mismatch: expected (${expected.x}, ${expected.y}, ${expected.z}), got (${actual.x}, ${actual.y}, ${actual.z})`,
    );
  }
}

export function assertQuaternionClose(
  actual: Quaternion,
  expected: Quaternion,
  epsilon = 1e-5,
  label = 'Quaternion',
): void {
  const dot = Math.abs(
    actual.x * expected.x + actual.y * expected.y + actual.z * expected.z + actual.w * expected.w,
  );
  if (1 - dot > epsilon) {
    throw new Error(
      `${label} mismatch: expected (${expected.x}, ${expected.y}, ${expected.z}, ${expected.w}), got (${actual.x}, ${actual.y}, ${actual.z}, ${actual.w})`,
    );
  }
}

export function assertMatrixClose(
  actual: Matrix4,
  expected: Matrix4,
  epsilon = 1e-5,
  label = 'Matrix4',
): void {
  for (let i = 0; i < 16; i++) {
    const a = actual.elements[i]!;
    const e = expected.elements[i]!;
    if (Math.abs(a - e) > epsilon) {
      throw new Error(`${label} element[${i}] mismatch: expected ${e}, got ${a}`);
    }
  }
}

export function assertGeometryValid(geometry: BufferGeometry): void {
  if (geometry.disposed) throw new Error('Geometry is disposed.');
  const position = geometry.getAttribute('position');
  if (!position || position.itemSize < 3 || position.count === 0) {
    throw new Error('Geometry must have a non-empty position attribute with itemSize >= 3.');
  }
  for (let i = 0; i < position.array.length; i++) {
    if (!Number.isFinite(position.array[i])) {
      throw new Error(`Geometry position attribute contains non-finite value at index ${i}.`);
    }
  }
  if (geometry.index) {
    for (let i = 0; i < geometry.index.length; i++) {
      const idx = geometry.index[i]!;
      if (idx < 0 || idx >= position.count) {
        throw new RangeError(`Geometry index ${idx} at offset ${i} is out of bounds (count=${position.count}).`);
      }
    }
  }
}
