import type { Euler } from './Euler.js';
import type { Matrix4 } from './Matrix4.js';

export class Quaternion {
  constructor(public x = 0, public y = 0, public z = 0, public w = 1) {}
  set(x: number, y: number, z: number, w: number): this {
    this.x = x; this.y = y; this.z = z; this.w = w; return this;
  }
  identity(): this { return this.set(0, 0, 0, 1); }
  copy(value: Quaternion): this { return this.set(value.x, value.y, value.z, value.w); }
  clone(): Quaternion { return new Quaternion(this.x, this.y, this.z, this.w); }
  dot(value: Quaternion): number {
    return this.x * value.x + this.y * value.y + this.z * value.z + this.w * value.w;
  }
  normalize(): this {
    const length = Math.sqrt(this.dot(this));
    if (length === 0) return this.identity();
    const inverse = 1 / length;
    return this.set(this.x * inverse, this.y * inverse, this.z * inverse, this.w * inverse);
  }
  multiply(value: Quaternion): this { return this.multiplyQuaternions(this, value); }
  premultiply(value: Quaternion): this { return this.multiplyQuaternions(value, this); }
  multiplyQuaternions(a: Quaternion, b: Quaternion): this {
    const x = a.x; const y = a.y; const z = a.z; const w = a.w;
    const qx = b.x; const qy = b.y; const qz = b.z; const qw = b.w;
    return this.set(
      x * qw + w * qx + y * qz - z * qy,
      y * qw + w * qy + z * qx - x * qz,
      z * qw + w * qz + x * qy - y * qx,
      w * qw - x * qx - y * qy - z * qz,
    );
  }
  setFromAxisAngle(axis: { x: number; y: number; z: number }, angle: number): this {
    const axisLength = Math.hypot(axis.x, axis.y, axis.z);
    if (axisLength === 0 || !Number.isFinite(angle)) {
      throw new RangeError('Axis-angle rotation requires a finite angle and non-zero axis.');
    }
    const half = angle / 2; const sine = Math.sin(half) / axisLength;
    return this.set(axis.x * sine, axis.y * sine, axis.z * sine, Math.cos(half));
  }
  setFromEuler(euler: Euler): this {
    const c1 = Math.cos(euler.x / 2); const c2 = Math.cos(euler.y / 2); const c3 = Math.cos(euler.z / 2);
    const s1 = Math.sin(euler.x / 2); const s2 = Math.sin(euler.y / 2); const s3 = Math.sin(euler.z / 2);
    switch (euler.order) {
      case 'XYZ': return this.set(s1*c2*c3 + c1*s2*s3, c1*s2*c3 - s1*c2*s3, c1*c2*s3 + s1*s2*c3, c1*c2*c3 - s1*s2*s3);
      case 'YXZ': return this.set(s1*c2*c3 + c1*s2*s3, c1*s2*c3 - s1*c2*s3, c1*c2*s3 - s1*s2*c3, c1*c2*c3 + s1*s2*s3);
      case 'ZXY': return this.set(s1*c2*c3 - c1*s2*s3, c1*s2*c3 + s1*c2*s3, c1*c2*s3 + s1*s2*c3, c1*c2*c3 - s1*s2*s3);
      case 'ZYX': return this.set(s1*c2*c3 - c1*s2*s3, c1*s2*c3 + s1*c2*s3, c1*c2*s3 - s1*s2*c3, c1*c2*c3 + s1*s2*s3);
      case 'YZX': return this.set(s1*c2*c3 + c1*s2*s3, c1*s2*c3 + s1*c2*s3, c1*c2*s3 - s1*s2*c3, c1*c2*c3 - s1*s2*s3);
      case 'XZY': return this.set(s1*c2*c3 - c1*s2*s3, c1*s2*c3 + s1*c2*s3, c1*c2*s3 + s1*s2*c3, c1*c2*c3 + s1*s2*s3);
    }
  }
  setFromRotationMatrix(matrix: Matrix4): this {
    const e = matrix.elements;
    const m11 = e[0]!; const m12 = e[4]!; const m13 = e[8]!;
    const m21 = e[1]!; const m22 = e[5]!; const m23 = e[9]!;
    const m31 = e[2]!; const m32 = e[6]!; const m33 = e[10]!;
    const trace = m11 + m22 + m33;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      return this.set((m32 - m23) * s, (m13 - m31) * s, (m21 - m12) * s, 0.25 / s);
    }
    if (m11 > m22 && m11 > m33) {
      const s = 2 * Math.sqrt(1 + m11 - m22 - m33);
      return this.set(0.25 * s, (m12 + m21) / s, (m13 + m31) / s, (m32 - m23) / s);
    }
    if (m22 > m33) {
      const s = 2 * Math.sqrt(1 + m22 - m11 - m33);
      return this.set((m12 + m21) / s, 0.25 * s, (m23 + m32) / s, (m13 - m31) / s);
    }
    const s = 2 * Math.sqrt(1 + m33 - m11 - m22);
    return this.set((m13 + m31) / s, (m23 + m32) / s, 0.25 * s, (m21 - m12) / s);
  }
}
