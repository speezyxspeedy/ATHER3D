export class Vector2 {
  constructor(public x = 0, public y = 0) {}

  set(x: number, y: number): this { this.x = x; this.y = y; return this; }
  copy(value: Vector2): this { return this.set(value.x, value.y); }
  clone(): Vector2 { return new Vector2(this.x, this.y); }
  add(value: Vector2): this { this.x += value.x; this.y += value.y; return this; }
  sub(value: Vector2): this { this.x -= value.x; this.y -= value.y; return this; }
  multiplyScalar(value: number): this { this.x *= value; this.y *= value; return this; }
  dot(value: Vector2): number { return this.x * value.x + this.y * value.y; }
  lengthSquared(): number { return this.dot(this); }
  length(): number { return Math.hypot(this.x, this.y); }
  normalize(): this {
    const length = this.length();
    return length > 0 ? this.multiplyScalar(1 / length) : this.set(0, 0);
  }
  distanceTo(value: Vector2): number { return Math.hypot(this.x - value.x, this.y - value.y); }
}
