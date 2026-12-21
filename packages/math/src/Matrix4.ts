import { Quaternion } from './Quaternion.js';
import { Vector3 } from './Vector3.js';

export interface DecomposedTransform {
  position: Vector3;
  rotation: Quaternion;
  scale: Vector3;
}

export class Matrix4 {
  readonly elements = new Float64Array(16);
  private readonly multiplyScratch = new Float64Array(16);
  private readonly inverseScratch = new Float64Array(32);

  constructor() { this.identity(); }

  identity(): this {
    this.elements.fill(0);
    this.elements[0] = 1; this.elements[5] = 1; this.elements[10] = 1; this.elements[15] = 1;
    return this;
  }

  copy(value: Matrix4): this { this.elements.set(value.elements); return this; }
  clone(): Matrix4 { return new Matrix4().copy(this); }

  makeTranslation(x: number, y: number, z: number): this {
    this.identity(); this.elements[12] = x; this.elements[13] = y; this.elements[14] = z; return this;
  }

  makeScale(x: number, y: number, z: number): this {
    this.identity(); this.elements[0] = x; this.elements[5] = y; this.elements[10] = z; return this;
  }

  multiply(matrix: Matrix4): this { return this.multiplyMatrices(this, matrix); }
  premultiply(matrix: Matrix4): this { return this.multiplyMatrices(matrix, this); }

  multiplyMatrices(a: Matrix4, b: Matrix4): this {
    const ae = a.elements; const be = b.elements; const result = this.multiplyScratch;
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        result[column * 4 + row] =
          ae[row]! * be[column * 4]! +
          ae[4 + row]! * be[column * 4 + 1]! +
          ae[8 + row]! * be[column * 4 + 2]! +
          ae[12 + row]! * be[column * 4 + 3]!;
      }
    }
    this.elements.set(result);
    return this;
  }

  compose(position: Vector3, rotation: Quaternion, scale: Vector3): this {
    const x = rotation.x; const y = rotation.y; const z = rotation.z; const w = rotation.w;
    const x2 = x + x; const y2 = y + y; const z2 = z + z;
    const xx = x * x2; const xy = x * y2; const xz = x * z2;
    const yy = y * y2; const yz = y * z2; const zz = z * z2;
    const wx = w * x2; const wy = w * y2; const wz = w * z2;
    const e = this.elements;
    e[0] = (1 - (yy + zz)) * scale.x; e[1] = (xy + wz) * scale.x; e[2] = (xz - wy) * scale.x; e[3] = 0;
    e[4] = (xy - wz) * scale.y; e[5] = (1 - (xx + zz)) * scale.y; e[6] = (yz + wx) * scale.y; e[7] = 0;
    e[8] = (xz + wy) * scale.z; e[9] = (yz - wx) * scale.z; e[10] = (1 - (xx + yy)) * scale.z; e[11] = 0;
    e[12] = position.x; e[13] = position.y; e[14] = position.z; e[15] = 1;
    return this;
  }

  decompose(): DecomposedTransform {
    const e = this.elements;
    const sx = Math.hypot(e[0]!, e[1]!, e[2]!);
    const sy = Math.hypot(e[4]!, e[5]!, e[6]!);
    const sz = Math.hypot(e[8]!, e[9]!, e[10]!);
    if (sx === 0 || sy === 0 || sz === 0) throw new RangeError('Cannot decompose a matrix with zero scale.');
    const scale = new Vector3(sx, sy, sz);
    if (this.determinant() < 0) scale.x = -scale.x;
    const rotationMatrix = this.clone();
    const re = rotationMatrix.elements;
    re[0] = e[0]! / scale.x; re[1] = e[1]! / scale.x; re[2] = e[2]! / scale.x;
    re[4] = e[4]! / scale.y; re[5] = e[5]! / scale.y; re[6] = e[6]! / scale.y;
    re[8] = e[8]! / scale.z; re[9] = e[9]! / scale.z; re[10] = e[10]! / scale.z;
    return {
      position: new Vector3(e[12]!, e[13]!, e[14]!),
      rotation: new Quaternion().setFromRotationMatrix(rotationMatrix),
      scale,
    };
  }

  determinant(): number {
    const e = this.elements;
    const n11 = e[0]!; const n12 = e[4]!; const n13 = e[8]!; const n14 = e[12]!;
    const n21 = e[1]!; const n22 = e[5]!; const n23 = e[9]!; const n24 = e[13]!;
    const n31 = e[2]!; const n32 = e[6]!; const n33 = e[10]!; const n34 = e[14]!;
    const n41 = e[3]!; const n42 = e[7]!; const n43 = e[11]!; const n44 = e[15]!;
    return n41 * (
      n14*n23*n32 - n13*n24*n32 - n14*n22*n33 + n12*n24*n33 + n13*n22*n34 - n12*n23*n34
    ) + n42 * (
      n11*n23*n34 - n11*n24*n33 + n14*n21*n33 - n13*n21*n34 + n13*n24*n31 - n14*n23*n31
    ) + n43 * (
      n11*n24*n32 - n11*n22*n34 - n14*n21*n32 + n12*n21*n34 + n14*n22*n31 - n12*n24*n31
    ) + n44 * (
      -n13*n22*n31 - n11*n23*n32 + n11*n22*n33 + n13*n21*n32 - n12*n21*n33 + n12*n23*n31
    );
  }

  invert(): this {
    const source = this.elements;
    const augmented = this.inverseScratch;
    augmented.fill(0);
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        augmented[row * 8 + column] = source[column * 4 + row]!;
      }
      augmented[row * 8 + 4 + row] = 1;
    }

    for (let column = 0; column < 4; column++) {
      let pivot = column;
      for (let row = column + 1; row < 4; row++) {
        if (Math.abs(augmented[row * 8 + column]!) > Math.abs(augmented[pivot * 8 + column]!)) pivot = row;
      }
      if (Math.abs(augmented[pivot * 8 + column]!) < Number.EPSILON) throw new RangeError('Matrix4 is singular.');
      if (pivot !== column) {
        for (let i = 0; i < 8; i++) {
          const current = column * 8 + i; const pivotIndex = pivot * 8 + i;
          const value = augmented[current]!;
          augmented[current] = augmented[pivotIndex]!;
          augmented[pivotIndex] = value;
        }
      }
      const pivotOffset = column * 8;
      const divisor = augmented[pivotOffset + column]!;
      for (let i = 0; i < 8; i++) augmented[pivotOffset + i] = augmented[pivotOffset + i]! / divisor;
      for (let row = 0; row < 4; row++) {
        if (row === column) continue;
        const targetOffset = row * 8;
        const factor = augmented[targetOffset + column]!;
        for (let i = 0; i < 8; i++) {
          augmented[targetOffset + i] = augmented[targetOffset + i]! - factor * augmented[pivotOffset + i]!;
        }
      }
    }

    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        this.elements[column * 4 + row] = augmented[row * 8 + 4 + column]!;
      }
    }
    return this;
  }

  makePerspective(fovYRadians: number, aspect: number, near: number, far: number): this {
    if (![fovYRadians, aspect, near, far].every(Number.isFinite) ||
        !(fovYRadians > 0 && fovYRadians < Math.PI) || !(aspect > 0) || !(near > 0) || !(far > near)) {
      throw new RangeError('Perspective parameters must satisfy 0 < fov < PI, aspect > 0, and 0 < near < far.');
    }
    const top = near * Math.tan(fovYRadians / 2);
    const height = 2 * top; const width = aspect * height;
    const left = -width / 2; const right = left + width; const bottom = top - height;
    const e = this.elements;
    e.fill(0);
    e[0] = (2 * near) / (right - left);
    e[5] = (2 * near) / (top - bottom);
    e[8] = (right + left) / (right - left);
    e[9] = (top + bottom) / (top - bottom);
    e[10] = -(far + near) / (far - near);
    e[11] = -1;
    e[14] = (-2 * far * near) / (far - near);
    return this;
  }

  makeOrthographic(left: number, right: number, top: number, bottom: number, near: number, far: number): this {
    if (![left, right, top, bottom, near, far].every(Number.isFinite) ||
        !(left < right) || !(bottom < top) || !(near < far)) {
      throw new RangeError('Orthographic bounds must be finite and ordered with non-zero extent.');
    }
    const e = this.elements;
    e.fill(0);
    e[0] = 2 / (right - left); e[5] = 2 / (top - bottom); e[10] = -2 / (far - near); e[15] = 1;
    e[12] = -(right + left) / (right - left);
    e[13] = -(top + bottom) / (top - bottom);
    e[14] = -(far + near) / (far - near);
    return this;
  }
}
