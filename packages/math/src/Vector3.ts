import type { Matrix4 } from './Matrix4.js';

export class Vector3 {
  constructor(public x = 0, public y = 0, public z = 0) {}

  set(x: number, y: number, z: number): this { this.x = x; this.y = y; this.z = z; return this; }
  copy(value: Vector3): this { return this.set(value.x, value.y, value.z); }
  clone(): Vector3 { return new Vector3(this.x, this.y, this.z); }
  add(value: Vector3): this { this.x += value.x; this.y += value.y; this.z += value.z; return this; }
  addScaledVector(value: Vector3, scale: number): this {
    this.x += value.x * scale;
    this.y += value.y * scale;
    this.z += value.z * scale;
    return this;
  }
  sub(value: Vector3): this { this.x -= value.x; this.y -= value.y; this.z -= value.z; return this; }
  multiply(value: Vector3): this { this.x *= value.x; this.y *= value.y; this.z *= value.z; return this; }
  multiplyScalar(value: number): this { this.x *= value; this.y *= value; this.z *= value; return this; }
  negate(): this { return this.multiplyScalar(-1); }
  divideScalar(value: number): this { return this.multiplyScalar(value === 0 ? 0 : 1 / value); }
  dot(value: Vector3): number { return this.x * value.x + this.y * value.y + this.z * value.z; }
  cross(value: Vector3): this { return this.crossVectors(this, value); }
  crossVectors(a: Vector3, b: Vector3): this {
    const x = a.y * b.z - a.z * b.y;
    const y = a.z * b.x - a.x * b.z;
    const z = a.x * b.y - a.y * b.x;
    return this.set(x, y, z);
  }
  lengthSquared(): number { return this.dot(this); }
  length(): number { return Math.sqrt(this.lengthSquared()); }
  normalize(): this { return this.divideScalar(this.length()); }
  distanceToSquared(value: Vector3): number {
    const x = this.x - value.x; const y = this.y - value.y; const z = this.z - value.z;
    return x * x + y * y + z * z;
  }
  distanceTo(value: Vector3): number { return Math.sqrt(this.distanceToSquared(value)); }
  applyMatrix4(matrix: Matrix4): this {
    const e = matrix.elements;
    const x = this.x; const y = this.y; const z = this.z;
    const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    const divisor = w === 0 ? 1 : 1 / w;
    return this.set(
      (e[0]! * x + e[4]! * y + e[8]! * z + e[12]!) * divisor,
      (e[1]! * x + e[5]! * y + e[9]! * z + e[13]!) * divisor,
      (e[2]! * x + e[6]! * y + e[10]! * z + e[14]!) * divisor,
    );
  }
  transformDirection(matrix: Matrix4): this {
    const e = matrix.elements; const x = this.x; const y = this.y; const z = this.z;
    return this.set(
      e[0]! * x + e[4]! * y + e[8]! * z,
      e[1]! * x + e[5]! * y + e[9]! * z,
      e[2]! * x + e[6]! * y + e[10]! * z,
    ).normalize();
  }
  equals(value: Vector3, epsilon = 1e-10): boolean {
    return Math.abs(this.x - value.x) <= epsilon &&
      Math.abs(this.y - value.y) <= epsilon &&
      Math.abs(this.z - value.z) <= epsilon;
  }
}
