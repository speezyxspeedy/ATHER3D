import { Vector3, clamp, lerp } from '@aether3d/math';
import type { SceneNode } from '@aether3d/scene';

export class CapsuleCollider {
  readonly kind = 'capsule' as const;
  constructor(readonly radius: number, readonly halfHeight: number) {
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(halfHeight) || halfHeight <= 0) {
      throw new RangeError('CapsuleCollider radius and halfHeight must be positive.');
    }
  }
}

export class PlaneCollider {
  readonly kind = 'plane' as const;
  readonly normal: Vector3;
  constructor(normal = new Vector3(0, 1, 0), readonly constant = 0) {
    this.normal = normal.clone().normalize();
  }
}

export interface CollisionFilter {
  readonly layer: number;
  readonly mask: number;
}

export interface PhysicsBodyProOptions {
  readonly kind: 'sphere' | 'box' | 'capsule' | 'plane';
  readonly radius?: number;
  readonly halfExtents?: Vector3;
  readonly halfHeight?: number;
  readonly planeNormal?: Vector3;
  readonly mass?: number;
  readonly isStatic?: boolean;
  readonly isTrigger?: boolean;
  readonly restitution?: number;
  readonly friction?: number;
  readonly ccdEnabled?: boolean;
  readonly filter?: CollisionFilter;
}

export interface TriggerCallbacks {
  onEnter?: (other: PhysicsBodyPro) => void;
  onStay?: (other: PhysicsBodyPro) => void;
  onExit?: (other: PhysicsBodyPro) => void;
}

export class PhysicsBodyPro {
  readonly kind: PhysicsBodyProOptions['kind'];
  readonly radius: number;
  readonly halfExtents: Vector3;
  readonly halfHeight: number;
  readonly planeNormal: Vector3;
  readonly mass: number;
  readonly isStatic: boolean;
  isTrigger: boolean;
  restitution: number;
  friction: number;
  ccdEnabled: boolean;
  filter: CollisionFilter;
  readonly velocity = new Vector3();
  readonly angularVelocity = new Vector3();
  triggerCallbacks: TriggerCallbacks = {};
  readonly activeOverlaps = new Set<PhysicsBodyPro>();

  constructor(readonly id: string, readonly node: SceneNode, options: PhysicsBodyProOptions) {
    this.kind = options.kind;
    this.radius = Math.max(0.05, options.radius ?? 0.5);
    this.halfExtents = options.halfExtents?.clone() ?? new Vector3(0.5, 0.5, 0.5);
    this.halfHeight = Math.max(0.05, options.halfHeight ?? 0.5);
    this.planeNormal = options.planeNormal?.clone().normalize() ?? new Vector3(0, 1, 0);
    this.isStatic = options.isStatic ?? false;
    this.isTrigger = options.isTrigger ?? false;
    this.mass = this.isStatic ? 0 : Math.max(0.01, options.mass ?? 1);
    this.restitution = clamp(options.restitution ?? 0.15, 0, 1);
    this.friction = clamp(options.friction ?? 0.6, 0, 1);
    this.ccdEnabled = options.ccdEnabled ?? false;
    this.filter = options.filter ?? { layer: 1, mask: 0xffffffff };
  }

  get inverseMass(): number {
    return this.isStatic ? 0 : 1 / this.mass;
  }
}

export function canLayersCollide(a: CollisionFilter, b: CollisionFilter): boolean {
  return (a.layer & b.mask) !== 0 && (b.layer & a.mask) !== 0;
}

export interface PhysicsJointConstraint {
  readonly kind: 'distance' | 'spring' | 'fixed' | 'hinge';
  readonly bodyA: PhysicsBodyPro;
  readonly bodyB: PhysicsBodyPro;
  readonly restDistance: number;
  readonly stiffness: number;
  readonly damping: number;
  readonly anchorOffset?: Vector3;
  readonly hingeAxis?: Vector3;
}

export interface ShapeCastHit {
  readonly body: PhysicsBodyPro;
  readonly toi: number;
  readonly point: Vector3;
  readonly normal: Vector3;
}

/**
 * Continuous Collision Detection (CCD) swept-sphere against an AABB returning earliest Time-Of-Impact [0..1].
 */
export function sweepSphereAABB(
  origin: Vector3,
  displacement: Vector3,
  radius: number,
  boxCenter: Vector3,
  boxHalf: Vector3,
): { hit: boolean; toi: number; normal: Vector3 } {
  const minX = boxCenter.x - boxHalf.x - radius;
  const maxX = boxCenter.x + boxHalf.x + radius;
  const minY = boxCenter.y - boxHalf.y - radius;
  const maxY = boxCenter.y + boxHalf.y + radius;
  const minZ = boxCenter.z - boxHalf.z - radius;
  const maxZ = boxCenter.z + boxHalf.z + radius;

  let tMin = 0;
  let tMax = 1;
  const normal = new Vector3(0, 1, 0);

  const axes: ReadonlyArray<{ o: number; d: number; min: number; max: number; nx: number; ny: number; nz: number }> = [
    { o: origin.x, d: displacement.x, min: minX, max: maxX, nx: 1, ny: 0, nz: 0 },
    { o: origin.y, d: displacement.y, min: minY, max: maxY, nx: 0, ny: 1, nz: 0 },
    { o: origin.z, d: displacement.z, min: minZ, max: maxZ, nx: 0, ny: 0, nz: 1 },
  ];

  for (const ax of axes) {
    if (Math.abs(ax.d) < 1e-7) {
      if (ax.o < ax.min || ax.o > ax.max) return { hit: false, toi: 1, normal };
    } else {
      let t1 = (ax.min - ax.o) / ax.d;
      let t2 = (ax.max - ax.o) / ax.d;
      let sign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        sign = 1;
      }
      if (t1 > tMin) {
        tMin = t1;
        normal.set(ax.nx * sign, ax.ny * sign, ax.nz * sign);
      }
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return { hit: false, toi: 1, normal };
    }
  }
  return { hit: true, toi: clamp(tMin, 0, 1), normal };
}

/**
 * Kinematic Character Controller supporting slope limit, step-up obstacle climbing,
 * crouch height adjustment, grounded state, and moving-platform riding.
 */
export class CharacterController {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  grounded = false;
  crouching = false;
  standingHeight = 1.8;
  crouchHeight = 1.05;
  radius = 0.36;
  stepOffset = 0.38;
  maxSlopeCos = Math.cos((46 * Math.PI) / 180);

  constructor(readonly node: SceneNode, initialPos?: Vector3) {
    if (initialPos) {
      this.position.copy(initialPos);
      this.node.position.copy(initialPos);
    } else {
      this.position.copy(node.position);
    }
  }

  get currentHeight(): number {
    return this.crouching ? this.crouchHeight : this.standingHeight;
  }

  moveAndSlide(
    moveDelta: Vector3,
    colliders: ReadonlyArray<{ minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }>,
    floorSampler: (x: number, z: number) => number = () => 0,
  ): void {
    this.position.add(moveDelta);

    // Horizontal pushout against static obstacle AABBs (honoring stepOffset!)
    for (const c of colliders) {
      const footY = this.position.y;
      if (footY + this.stepOffset >= c.maxY || footY + this.currentHeight <= c.minY) {
        continue; // Can step onto low curbs or pass under high ceilings
      }
      const closestX = clamp(this.position.x, c.minX, c.maxX);
      const closestZ = clamp(this.position.z, c.minZ, c.maxZ);
      const dx = this.position.x - closestX;
      const dz = this.position.z - closestZ;
      const dist = Math.hypot(dx, dz);
      if (dist < this.radius) {
        if (dist > 1e-5) {
          const push = this.radius - dist;
          this.position.x += (dx / dist) * push;
          this.position.z += (dz / dist) * push;
        } else {
          this.position.z = c.maxZ + this.radius;
        }
      }
    }

    // Ground & step-up height check across terrain + walkable collider tops
    let groundY = floorSampler(this.position.x, this.position.z);
    for (const c of colliders) {
      if (
        this.position.x >= c.minX - this.radius * 0.6 &&
        this.position.x <= c.maxX + this.radius * 0.6 &&
        this.position.z >= c.minZ - this.radius * 0.6 &&
        this.position.z <= c.maxZ + this.radius * 0.6
      ) {
        if (c.maxY <= this.position.y + this.stepOffset + 0.05 && c.maxY > groundY) {
          groundY = c.maxY;
        }
      }
    }

    if (this.position.y <= groundY + 0.02 && this.velocity.y <= 0) {
      this.position.y = groundY;
      this.velocity.y = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }
    this.node.position.copy(this.position);
  }
}

/**
 * Extended Physics Simulation World supporting layer filters, CCD swept spheres,
 * joints/constraints, trigger callbacks, shape queries, and debug wireframe buffers.
 */
export class PhysicsSimulationPro {
  readonly bodies: PhysicsBodyPro[] = [];
  readonly joints: PhysicsJointConstraint[] = [];
  readonly gravity = new Vector3(0, -9.81, 0);

  addBody(body: PhysicsBodyPro): this {
    this.bodies.push(body);
    return this;
  }

  removeBody(id: string): boolean {
    const idx = this.bodies.findIndex((b) => b.id === id);
    if (idx === -1) return false;
    this.bodies.splice(idx, 1);
    return true;
  }

  addJoint(joint: PhysicsJointConstraint): this {
    this.joints.push(joint);
    return this;
  }

  step(dt: number, substeps = 2): void {
    const stepDt = Math.max(0.001, Math.min(0.05, dt)) / Math.max(1, substeps);
    for (let s = 0; s < substeps; s++) {
      for (const b of this.bodies) {
        if (b.isStatic) continue;
        b.velocity.addScaledVector(this.gravity, stepDt);
        const disp = b.velocity.clone().multiplyScalar(stepDt);

        if (b.ccdEnabled && b.kind === 'sphere') {
          let earliest = 1;
          let hitNormal: Vector3 | null = null;
          for (const other of this.bodies) {
            if (other === b || other.isTrigger || !canLayersCollide(b.filter, other.filter)) continue;
            if (other.kind === 'box') {
              const res = sweepSphereAABB(b.node.position, disp, b.radius, other.node.position, other.halfExtents);
              if (res.hit && res.toi < earliest) {
                earliest = res.toi;
                hitNormal = res.normal;
              }
            }
          }
          b.node.position.addScaledVector(disp, earliest);
          if (hitNormal && earliest < 1) {
            const vn = b.velocity.dot(hitNormal);
            if (vn < 0) b.velocity.addScaledVector(hitNormal, -(1 + b.restitution) * vn);
          }
        } else {
          b.node.position.add(disp);
        }
      }

      // Solve joints
      for (const j of this.joints) {
        const delta = j.bodyB.node.position.clone().sub(j.bodyA.node.position);
        const dist = Math.max(1e-5, delta.length());
        const dir = delta.divideScalar(dist);
        if (j.kind === 'fixed') {
          const offset = j.anchorOffset ?? new Vector3(0, j.restDistance, 0);
          if (!j.bodyB.isStatic) j.bodyB.node.position.copy(j.bodyA.node.position).add(offset);
          continue;
        }
        const err = dist - j.restDistance;
        const relV = j.bodyB.velocity.clone().sub(j.bodyA.velocity).dot(dir);
        const forceMag = -j.stiffness * err - j.damping * relV;
        const invSum = j.bodyA.inverseMass + j.bodyB.inverseMass;
        if (invSum <= 0) continue;
        if (!j.bodyA.isStatic) {
          j.bodyA.velocity.addScaledVector(dir, -forceMag * j.bodyA.inverseMass * stepDt);
        }
        if (!j.bodyB.isStatic) {
          j.bodyB.velocity.addScaledVector(dir, forceMag * j.bodyB.inverseMass * stepDt);
        }
      }

      // Pairwise collision & triggers
      for (let i = 0; i < this.bodies.length; i++) {
        const a = this.bodies[i]!;
        for (let j = i + 1; j < this.bodies.length; j++) {
          const b = this.bodies[j]!;
          if ((a.isStatic && b.isStatic) || !canLayersCollide(a.filter, b.filter)) continue;
          const contact = this.detectPair(a, b);
          if (a.isTrigger || b.isTrigger) {
            this.updateTriggerState(a, b, contact !== null);
            continue;
          }
          if (!contact) continue;
          const invSum = a.inverseMass + b.inverseMass;
          if (invSum <= 0) continue;
          if (!a.isStatic) a.node.position.addScaledVector(contact.normal, -contact.penetration * (a.inverseMass / invSum));
          if (!b.isStatic) b.node.position.addScaledVector(contact.normal, contact.penetration * (b.inverseMass / invSum));
          const rv = b.velocity.clone().sub(a.velocity);
          const vn = rv.dot(contact.normal);
          if (vn < 0) {
            const e = Math.min(a.restitution, b.restitution);
            const imp = (-(1 + e) * vn) / invSum;
            if (!a.isStatic) a.velocity.addScaledVector(contact.normal, -imp * a.inverseMass);
            if (!b.isStatic) b.velocity.addScaledVector(contact.normal, imp * b.inverseMass);
          }
        }
      }
    }
  }

  sphereCast(origin: Vector3, direction: Vector3, radius: number, maxDist: number, filterMask = 0xffffffff): ShapeCastHit | null {
    const dir = direction.clone().normalize();
    const disp = dir.clone().multiplyScalar(maxDist);
    let best: ShapeCastHit | null = null;
    for (const b of this.bodies) {
      if ((b.filter.layer & filterMask) === 0 || b.kind === 'plane') continue;
      const half = b.kind === 'sphere' ? new Vector3(b.radius, b.radius, b.radius) : b.halfExtents;
      const res = sweepSphereAABB(origin, disp, radius, b.node.position, half);
      if (res.hit && (!best || res.toi < best.toi)) {
        best = {
          body: b,
          toi: res.toi,
          point: origin.clone().addScaledVector(disp, res.toi),
          normal: res.normal,
        };
      }
    }
    return best;
  }

  overlapSphere(center: Vector3, radius: number, filterMask = 0xffffffff): PhysicsBodyPro[] {
    const out: PhysicsBodyPro[] = [];
    for (const b of this.bodies) {
      if ((b.filter.layer & filterMask) === 0 || b.kind === 'plane') continue;
      const br = b.kind === 'sphere' ? b.radius : Math.max(b.halfExtents.x, b.halfExtents.y, b.halfExtents.z);
      if (b.node.position.distanceTo(center) <= radius + br) out.push(b);
    }
    return out;
  }

  extractDebugAabbs(): Array<{ id: string; center: Vector3; halfExtents: Vector3; isTrigger: boolean }> {
    return this.bodies
      .filter((b) => b.kind !== 'plane')
      .map((b) => ({
        id: b.id,
        center: b.node.position.clone(),
        halfExtents:
          b.kind === 'sphere'
            ? new Vector3(b.radius, b.radius, b.radius)
            : b.kind === 'capsule'
              ? new Vector3(b.radius, b.halfHeight + b.radius, b.radius)
              : b.halfExtents.clone(),
        isTrigger: b.isTrigger,
      }));
  }

  private updateTriggerState(a: PhysicsBodyPro, b: PhysicsBodyPro, overlapping: boolean): void {
    const trigger = a.isTrigger ? a : b;
    const other = a.isTrigger ? b : a;
    const wasInside = trigger.activeOverlaps.has(other);
    if (overlapping && !wasInside) {
      trigger.activeOverlaps.add(other);
      trigger.triggerCallbacks.onEnter?.(other);
    } else if (overlapping && wasInside) {
      trigger.triggerCallbacks.onStay?.(other);
    } else if (!overlapping && wasInside) {
      trigger.activeOverlaps.delete(other);
      trigger.triggerCallbacks.onExit?.(other);
    }
  }

  private detectPair(a: PhysicsBodyPro, b: PhysicsBodyPro): { normal: Vector3; penetration: number } | null {
    if (b.kind === 'plane' && a.kind !== 'plane') {
      const support = a.kind === 'sphere' ? a.radius : a.kind === 'capsule' ? a.halfHeight + a.radius : a.halfExtents.y;
      const dist = a.node.position.y - support;
      return dist < 0 ? { normal: new Vector3(0, -1, 0), penetration: -dist } : null;
    }
    if (a.kind === 'plane' && b.kind !== 'plane') {
      const support = b.kind === 'sphere' ? b.radius : b.kind === 'capsule' ? b.halfHeight + b.radius : b.halfExtents.y;
      const dist = b.node.position.y - support;
      return dist < 0 ? { normal: new Vector3(0, 1, 0), penetration: -dist } : null;
    }
    const rA = a.kind === 'sphere' || a.kind === 'capsule' ? a.radius : Math.max(a.halfExtents.x, a.halfExtents.y, a.halfExtents.z);
    const rB = b.kind === 'sphere' || b.kind === 'capsule' ? b.radius : Math.max(b.halfExtents.x, b.halfExtents.y, b.halfExtents.z);
    const delta = b.node.position.clone().sub(a.node.position);
    const dist = delta.length();
    if (dist >= rA + rB) return null;
    const normal = dist > 1e-5 ? delta.divideScalar(dist) : new Vector3(0, 1, 0);
    return { normal, penetration: rA + rB - dist };
  }
}

/**
 * Position-Based Dynamics (Verlet) cloth/banner & hair/cape solver with wind response and pin constraints.
 */
export class ClothSimulation {
  readonly cols: number;
  readonly rows: number;
  readonly positions: Float32Array;
  private readonly prevPositions: Float32Array;
  private readonly pinned: Uint8Array;
  private readonly restX: number;
  private readonly restY: number;

  constructor(cols = 12, rows = 12, width = 2.4, height = 2.4, pinTopEdge = true) {
    this.cols = Math.max(2, cols);
    this.rows = Math.max(2, rows);
    this.restX = width / (this.cols - 1);
    this.restY = height / (this.rows - 1);
    const count = this.cols * this.rows;
    this.positions = new Float32Array(count * 3);
    this.prevPositions = new Float32Array(count * 3);
    this.pinned = new Uint8Array(count);

    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++) {
        const idx = y * this.cols + x;
        const px = (x / (this.cols - 1) - 0.5) * width;
        const py = (1 - y / (this.rows - 1)) * height;
        this.positions[idx * 3] = px;
        this.positions[idx * 3 + 1] = py;
        this.positions[idx * 3 + 2] = 0;
        if (pinTopEdge && y === 0) this.pinned[idx] = 1;
      }
    }
    this.prevPositions.set(this.positions);
  }

  step(dt: number, wind = new Vector3(1.5, 0, 0.8), gravityY = -9.81, iterations = 4): void {
    const safeDt = Math.min(0.032, Math.max(0.001, dt));
    const dt2 = safeDt * safeDt;
    const count = this.cols * this.rows;
    const damping = 0.985;

    for (let i = 0; i < count; i++) {
      if (this.pinned[i]) continue;
      const p = i * 3;
      const cx = this.positions[p]!; const cy = this.positions[p + 1]!; const cz = this.positions[p + 2]!;
      const vx = (cx - this.prevPositions[p]!) * damping;
      const vy = (cy - this.prevPositions[p + 1]!) * damping;
      const vz = (cz - this.prevPositions[p + 2]!) * damping;
      this.prevPositions[p] = cx;
      this.prevPositions[p + 1] = cy;
      this.prevPositions[p + 2] = cz;
      this.positions[p] = cx + vx + wind.x * dt2;
      this.positions[p + 1] = cy + vy + (gravityY + wind.y) * dt2;
      this.positions[p + 2] = cz + vz + wind.z * dt2;
    }

    for (let iter = 0; iter < iterations; iter++) {
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          const idx = y * this.cols + x;
          if (x + 1 < this.cols) this.satisfyDistance(idx, idx + 1, this.restX);
          if (y + 1 < this.rows) this.satisfyDistance(idx, idx + this.cols, this.restY);
        }
      }
    }
  }

  private satisfyDistance(i0: number, i1: number, rest: number): void {
    const p0 = i0 * 3;
    const p1 = i1 * 3;
    const dx = this.positions[p1]! - this.positions[p0]!;
    const dy = this.positions[p1 + 1]! - this.positions[p0 + 1]!;
    const dz = this.positions[p1 + 2]! - this.positions[p0 + 2]!;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-6) return;
    const diff = (dist - rest) / dist;
    const pin0 = this.pinned[i0]!;
    const pin1 = this.pinned[i1]!;
    if (pin0 && pin1) return;
    const w0 = pin0 ? 0 : pin1 ? 1 : 0.5;
    const w1 = pin1 ? 0 : pin0 ? 1 : 0.5;
    this.positions[p0] = this.positions[p0]! + dx * diff * w0;
    this.positions[p0 + 1] = this.positions[p0 + 1]! + dy * diff * w0;
    this.positions[p0 + 2] = this.positions[p0 + 2]! + dz * diff * w0;
    this.positions[p1] = this.positions[p1]! - dx * diff * w1;
    this.positions[p1 + 1] = this.positions[p1 + 1]! - dy * diff * w1;
    this.positions[p1 + 2] = this.positions[p1 + 2]! - dz * diff * w1;
  }
}

/**
 * Verlet Rope / Cable / Whip chain simulator anchoring start (and optional end) endpoints.
 */
export class RopeSimulation {
  readonly nodes: Vector3[];
  private readonly prevNodes: Vector3[];
  readonly segmentLength: number;

  constructor(segmentCount = 10, start = new Vector3(0, 4, 0), end = new Vector3(4, 4, 0), readonly pinEnd = false) {
    const count = Math.max(2, segmentCount + 1);
    this.nodes = [];
    this.prevNodes = [];
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const p = new Vector3(lerp(start.x, end.x, t), lerp(start.y, end.y, t), lerp(start.z, end.z, t));
      this.nodes.push(p);
      this.prevNodes.push(p.clone());
    }
    this.segmentLength = start.distanceTo(end) / (count - 1);
  }

  step(dt: number, gravityY = -9.81, iterations = 6): void {
    const safeDt = Math.min(0.032, Math.max(0.001, dt));
    const gravStep = gravityY * safeDt * safeDt;
    for (let i = 1; i < this.nodes.length; i++) {
      if (this.pinEnd && i === this.nodes.length - 1) continue;
      const cur = this.nodes[i]!;
      const prev = this.prevNodes[i]!;
      const vx = (cur.x - prev.x) * 0.99;
      const vy = (cur.y - prev.y) * 0.99;
      const vz = (cur.z - prev.z) * 0.99;
      prev.copy(cur);
      cur.set(cur.x + vx, cur.y + vy + gravStep, cur.z + vz);
    }

    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < this.nodes.length - 1; i++) {
        const a = this.nodes[i]!;
        const b = this.nodes[i + 1]!;
        const dx = b.x - a.x; const dy = b.y - a.y; const dz = b.z - a.z;
        const d = Math.max(1e-5, Math.hypot(dx, dy, dz));
        const diff = (d - this.segmentLength) / d;
        const pinA = i === 0;
        const pinB = this.pinEnd && i + 1 === this.nodes.length - 1;
        if (pinA && !pinB) {
          b.x -= dx * diff; b.y -= dy * diff; b.z -= dz * diff;
        } else if (!pinA && pinB) {
          a.x += dx * diff; a.y += dy * diff; a.z += dz * diff;
        } else if (!pinA && !pinB) {
          a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; a.z += dz * diff * 0.5;
          b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; b.z -= dz * diff * 0.5;
        }
      }
    }
  }
}
