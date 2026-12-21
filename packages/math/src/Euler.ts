export type EulerOrder = 'XYZ' | 'YXZ' | 'ZXY' | 'ZYX' | 'YZX' | 'XZY';

export class Euler {
  constructor(
    public x = 0,
    public y = 0,
    public z = 0,
    public order: EulerOrder = 'XYZ',
  ) {}

  set(x: number, y: number, z: number, order: EulerOrder = this.order): this {
    this.x = x; this.y = y; this.z = z; this.order = order; return this;
  }
  copy(value: Euler): this { return this.set(value.x, value.y, value.z, value.order); }
  clone(): Euler { return new Euler(this.x, this.y, this.z, this.order); }
}
