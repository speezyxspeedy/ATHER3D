import { Vector3 } from './Vector3.js';

export class Spherical {
  constructor(public radius = 1, public phi = 0, public theta = 0) {}
  set(radius: number, phi: number, theta: number): this {
    this.radius = radius; this.phi = phi; this.theta = theta; return this;
  }
  setFromVector3(value: Vector3): this {
    this.radius = value.length();
    if (this.radius === 0) return this.set(0, 0, 0);
    this.phi = Math.acos(Math.max(-1, Math.min(1, value.y / this.radius)));
    this.theta = Math.atan2(value.z, value.x);
    return this;
  }
  toVector3(target = new Vector3()): Vector3 {
    const sinPhiRadius = Math.sin(this.phi) * this.radius;
    return target.set(sinPhiRadius * Math.cos(this.theta), this.radius * Math.cos(this.phi), sinPhiRadius * Math.sin(this.theta));
  }
}

export class Cylindrical {
  constructor(public radius = 1, public theta = 0, public y = 0) {}
  set(radius: number, theta: number, y: number): this {
    this.radius = radius; this.theta = theta; this.y = y; return this;
  }
  setFromVector3(value: Vector3): this {
    return this.set(Math.hypot(value.x, value.z), Math.atan2(value.x, value.z), value.y);
  }
  toVector3(target = new Vector3()): Vector3 {
    return target.set(this.radius * Math.sin(this.theta), this.y, this.radius * Math.cos(this.theta));
  }
}
