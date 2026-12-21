import type { Matrix4 } from './Matrix4.js';

export class Matrix3 {
  readonly elements = new Float64Array(9);

  constructor() { this.identity(); }

  identity(): this {
    this.elements.fill(0);
    this.elements[0] = 1; this.elements[4] = 1; this.elements[8] = 1;
    return this;
  }

  setFromMatrix4(matrix: Matrix4): this {
    const source = matrix.elements;
    const e = this.elements;
    e[0] = source[0]!; e[1] = source[1]!; e[2] = source[2]!;
    e[3] = source[4]!; e[4] = source[5]!; e[5] = source[6]!;
    e[6] = source[8]!; e[7] = source[9]!; e[8] = source[10]!;
    return this;
  }

  determinant(): number {
    const e = this.elements;
    return e[0]! * (e[4]! * e[8]! - e[5]! * e[7]!) -
      e[3]! * (e[1]! * e[8]! - e[2]! * e[7]!) +
      e[6]! * (e[1]! * e[5]! - e[2]! * e[4]!);
  }

  invert(): this {
    const e = this.elements;
    const a = e[0]!; const b = e[3]!; const c = e[6]!;
    const d = e[1]!; const f = e[4]!; const g = e[7]!;
    const h = e[2]!; const i = e[5]!; const j = e[8]!;
    const determinant = a * (f * j - g * i) - b * (d * j - g * h) + c * (d * i - f * h);
    if (Math.abs(determinant) < Number.EPSILON) throw new RangeError('Matrix3 is singular.');
    const inverse = 1 / determinant;
    e[0] = (f * j - g * i) * inverse;
    e[3] = (c * i - b * j) * inverse;
    e[6] = (b * g - c * f) * inverse;
    e[1] = (g * h - d * j) * inverse;
    e[4] = (a * j - c * h) * inverse;
    e[7] = (c * d - a * g) * inverse;
    e[2] = (d * i - f * h) * inverse;
    e[5] = (b * h - a * i) * inverse;
    e[8] = (a * f - b * d) * inverse;
    return this;
  }

  transpose(): this {
    const e = this.elements;
    let value = e[1]!; e[1] = e[3]!; e[3] = value;
    value = e[2]!; e[2] = e[6]!; e[6] = value;
    value = e[5]!; e[5] = e[7]!; e[7] = value;
    return this;
  }

  getNormalMatrix(matrix: Matrix4): this {
    return this.setFromMatrix4(matrix).invert().transpose();
  }
}
