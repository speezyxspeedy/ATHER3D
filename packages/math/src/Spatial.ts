import { Vector3 } from './Vector3.js';

export class Plane {
  constructor(public normal = new Vector3(1, 0, 0), public constant = 0) {}
  set(normal: Vector3, constant: number): this { this.normal.copy(normal); this.constant = constant; return this; }
  normalize(): this {
    const length = this.normal.length();
    if (length === 0) throw new RangeError('A plane normal cannot be zero.');
    this.normal.multiplyScalar(1 / length);
    this.constant /= length;
    return this;
  }
  distanceToPoint(point: Vector3): number { return this.normal.dot(point) + this.constant; }
}

export class Sphere {
  constructor(public center = new Vector3(), public radius = 0) {
    if (!Number.isFinite(radius) || radius < 0) throw new RangeError('Sphere radius must be finite and non-negative.');
  }
  containsPoint(point: Vector3): boolean { return this.center.distanceToSquared(point) <= this.radius * this.radius; }
  intersectsSphere(sphere: Sphere): boolean {
    const radius = this.radius + sphere.radius;
    return this.center.distanceToSquared(sphere.center) <= radius * radius;
  }
}

export class Box3 {
  constructor(
    public min = new Vector3(Infinity, Infinity, Infinity),
    public max = new Vector3(-Infinity, -Infinity, -Infinity),
  ) {}
  makeEmpty(): this {
    this.min.set(Infinity, Infinity, Infinity);
    this.max.set(-Infinity, -Infinity, -Infinity);
    return this;
  }
  isEmpty(): boolean { return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z; }
  expandByPoint(point: Vector3): this {
    this.min.set(Math.min(this.min.x, point.x), Math.min(this.min.y, point.y), Math.min(this.min.z, point.z));
    this.max.set(Math.max(this.max.x, point.x), Math.max(this.max.y, point.y), Math.max(this.max.z, point.z));
    return this;
  }
  containsPoint(point: Vector3): boolean {
    return point.x >= this.min.x && point.x <= this.max.x &&
      point.y >= this.min.y && point.y <= this.max.y &&
      point.z >= this.min.z && point.z <= this.max.z;
  }
  intersectsBox(box: Box3): boolean {
    if (this.isEmpty() || box.isEmpty()) return false;
    return !(box.max.x < this.min.x || box.min.x > this.max.x ||
      box.max.y < this.min.y || box.min.y > this.max.y ||
      box.max.z < this.min.z || box.min.z > this.max.z);
  }
  intersectsSphere(sphere: Sphere): boolean {
    if (this.isEmpty()) return false;
    const x = Math.max(this.min.x, Math.min(this.max.x, sphere.center.x));
    const y = Math.max(this.min.y, Math.min(this.max.y, sphere.center.y));
    const z = Math.max(this.min.z, Math.min(this.max.z, sphere.center.z));
    return (x - sphere.center.x) ** 2 + (y - sphere.center.y) ** 2 + (z - sphere.center.z) ** 2 <= sphere.radius ** 2;
  }
  getCenter(target = new Vector3()): Vector3 {
    return this.isEmpty() ? target.set(0, 0, 0) : target.set(
      (this.min.x + this.max.x) / 2, (this.min.y + this.max.y) / 2, (this.min.z + this.max.z) / 2,
    );
  }
  getBoundingSphere(target = new Sphere()): Sphere {
    this.getCenter(target.center);
    target.radius = this.isEmpty() ? 0 : target.center.distanceTo(this.max);
    return target;
  }
}

export class Ray {
  constructor(public origin = new Vector3(), public direction = new Vector3(0, 0, -1)) {
    this.direction.normalize();
  }
  at(distance: number, target = new Vector3()): Vector3 {
    return target.copy(this.direction).multiplyScalar(distance).add(this.origin);
  }
  distanceToPoint(point: Vector3): number {
    const toPoint = point.clone().sub(this.origin);
    const projection = toPoint.dot(this.direction);
    if (projection < 0) return this.origin.distanceTo(point);
    return this.at(projection, new Vector3()).distanceTo(point);
  }
  intersectSphere(sphere: Sphere, target = new Vector3()): Vector3 | null {
    const toCenter = sphere.center.clone().sub(this.origin);
    const projection = toCenter.dot(this.direction);
    const perpendicularSquared = toCenter.lengthSquared() - projection * projection;
    const radiusSquared = sphere.radius * sphere.radius;
    if (perpendicularSquared > radiusSquared) return null;
    const halfChord = Math.sqrt(radiusSquared - perpendicularSquared);
    const near = projection - halfChord;
    const far = projection + halfChord;
    if (far < 0) return null;
    return this.at(near >= 0 ? near : far, target);
  }
  intersectBox(box: Box3, target = new Vector3()): Vector3 | null {
    let tMin = -Infinity; let tMax = Infinity;
    const origins = [this.origin.x, this.origin.y, this.origin.z];
    const directions = [this.direction.x, this.direction.y, this.direction.z];
    const mins = [box.min.x, box.min.y, box.min.z];
    const maxs = [box.max.x, box.max.y, box.max.z];
    for (let axis = 0; axis < 3; axis++) {
      const direction = directions[axis]!;
      if (Math.abs(direction) < Number.EPSILON) {
        if (origins[axis]! < mins[axis]! || origins[axis]! > maxs[axis]!) return null;
        continue;
      }
      let near = (mins[axis]! - origins[axis]!) / direction;
      let far = (maxs[axis]! - origins[axis]!) / direction;
      if (near > far) [near, far] = [far, near];
      tMin = Math.max(tMin, near);
      tMax = Math.min(tMax, far);
      if (tMax < tMin) return null;
    }
    if (tMax < 0) return null;
    return this.at(tMin >= 0 ? tMin : tMax, target);
  }
}
