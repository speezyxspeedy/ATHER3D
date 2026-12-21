import { Vector3 } from '@aether3d/math';
import type { SceneNode } from '@aether3d/scene';

export class SphereCollider {
  readonly kind = 'sphere' as const;

  constructor(readonly radius: number) {
    if (!Number.isFinite(radius) || radius <= 0) throw new RangeError('Sphere collider radius must be positive.');
  }
}

export class BoxCollider {
  readonly kind = 'box' as const;
  readonly halfExtents: Vector3;

  constructor(halfExtents: Vector3) {
    if (![halfExtents.x, halfExtents.y, halfExtents.z].every((value) => Number.isFinite(value) && value > 0)) {
      throw new RangeError('Box collider half-extents must be finite and positive.');
    }
    this.halfExtents = halfExtents.clone();
  }
}

export type Collider = SphereCollider | BoxCollider;
export type RigidBodyType = 'dynamic' | 'static';

export interface RigidBodyOptions {
  type?: RigidBodyType;
  mass?: number;
  velocity?: Vector3;
  restitution?: number;
  friction?: number;
}

export class RigidBody {
  readonly type: RigidBodyType;
  readonly mass: number;
  readonly velocity: Vector3;
  readonly restitution: number;
  readonly friction: number;

  constructor(
    readonly node: SceneNode,
    readonly collider: Collider,
    options: RigidBodyOptions = {},
  ) {
    this.type = options.type ?? 'dynamic';
    this.mass = options.mass ?? 1;
    this.velocity = options.velocity?.clone() ?? new Vector3();
    this.restitution = options.restitution ?? 0;
    this.friction = options.friction ?? 0.6;
    if (this.type !== 'dynamic' && this.type !== 'static') throw new TypeError('Rigid-body type must be dynamic or static.');
    if (!Number.isFinite(this.mass) || (this.type === 'dynamic' && this.mass <= 0) ||
        (this.type === 'static' && this.mass < 0)) {
      throw new RangeError('Rigid-body mass must be positive for dynamic bodies and non-negative for static bodies.');
    }
    if (!Number.isFinite(this.restitution) || this.restitution < 0 || this.restitution > 1) {
      throw new RangeError('Rigid-body restitution must be between zero and one.');
    }
    if (!Number.isFinite(this.friction) || this.friction < 0 || this.friction > 1) {
      throw new RangeError('Rigid-body friction must be between zero and one.');
    }
    if (![this.velocity.x, this.velocity.y, this.velocity.z].every(Number.isFinite)) {
      throw new RangeError('Rigid-body velocity components must be finite.');
    }
  }

  get inverseMass(): number { return this.type === 'dynamic' ? 1 / this.mass : 0; }
}

export interface PhysicsBackend {
  readonly name: string;
  addBody?(body: RigidBody): void;
  removeBody?(body: RigidBody): void;
  step(
    deltaSeconds: number,
    bodies: readonly RigidBody[],
    gravity: Vector3,
  ): { contactCount: number; broadphasePairCount: number };
  raycast?(
    origin: Vector3,
    direction: Vector3,
    maxDistance: number,
    bodies: readonly RigidBody[],
  ): PhysicsRaycastHit | null;
  dispose?(): void;
}

export interface PhysicsWorldOptions {
  fixedDeltaSeconds?: number;
  maxSubsteps?: number;
  broadphaseCellSize?: number;
  backend?: PhysicsBackend;
}

interface Contact {
  normal: Vector3;
  penetration: number;
}

export interface PhysicsRaycastHit {
  body: RigidBody;
  point: Vector3;
  normal: Vector3;
  distance: number;
}

interface Bounds3 {
  minimum: Vector3;
  maximum: Vector3;
}

const MAX_BROADPHASE_CELLS_PER_BODY = 4096;

export class PhysicsWorld {
  readonly gravity = new Vector3(0, -9.81, 0);
  readonly fixedDeltaSeconds: number;
  readonly maxSubsteps: number;
  readonly broadphaseCellSize: number;
  droppedTimeSeconds = 0;
  contactCount = 0;
  broadphasePairCount = 0;
  private readonly bodies = new Set<RigidBody>();
  private readonly bodiesByNode = new Map<SceneNode, RigidBody>();
  private readonly backend: PhysicsBackend | null;
  private accumulator = 0;

  constructor(options: PhysicsWorldOptions = {}) {
    this.fixedDeltaSeconds = options.fixedDeltaSeconds ?? 1 / 60;
    this.maxSubsteps = options.maxSubsteps ?? 5;
    this.broadphaseCellSize = options.broadphaseCellSize ?? 4;
    this.backend = options.backend ?? null;
    if (!Number.isFinite(this.fixedDeltaSeconds) || this.fixedDeltaSeconds <= 0 ||
        !Number.isFinite(this.broadphaseCellSize) || this.broadphaseCellSize <= 0 ||
        !Number.isInteger(this.maxSubsteps) || this.maxSubsteps < 1) {
      throw new RangeError('Physics step size, broadphase cell size, and maximum substeps must be positive.');
    }
  }

  get backendName(): string {
    return this.backend?.name ?? 'native';
  }

  addBody(body: RigidBody): this {
    if (body.node.isDisposed) throw new Error('Cannot add a rigid body for a disposed scene node.');
    if (this.bodies.has(body)) throw new Error('Rigid body is already in this physics world.');
    if (this.bodiesByNode.has(body.node)) throw new Error('A scene node can have only one rigid body in this physics world.');
    this.assertSupportedTransform(body);
    this.bodies.add(body);
    this.bodiesByNode.set(body.node, body);
    this.backend?.addBody?.(body);
    return this;
  }

  removeBody(body: RigidBody): boolean {
    if (!this.bodies.delete(body)) return false;
    this.bodiesByNode.delete(body.node);
    this.backend?.removeBody?.(body);
    return true;
  }

  dispose(): void {
    this.backend?.dispose?.();
    this.bodies.clear();
    this.bodiesByNode.clear();
  }

  advance(deltaSeconds: number): number {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('Physics delta must be finite and non-negative.');
    }
    const acceptedDelta = Math.min(deltaSeconds, this.fixedDeltaSeconds * this.maxSubsteps * 2);
    this.droppedTimeSeconds += deltaSeconds - acceptedDelta;
    this.accumulator += acceptedDelta;
    let steps = 0;
    while (this.accumulator >= this.fixedDeltaSeconds && steps < this.maxSubsteps) {
      this.step();
      this.accumulator -= this.fixedDeltaSeconds;
      steps++;
    }
    if (this.accumulator >= this.fixedDeltaSeconds) {
      const remainder = this.accumulator % this.fixedDeltaSeconds;
      this.droppedTimeSeconds += this.accumulator - remainder;
      this.accumulator = remainder;
    }
    return steps;
  }

  step(): number {
    if (![this.gravity.x, this.gravity.y, this.gravity.z].every(Number.isFinite)) {
      throw new RangeError('Physics gravity components must be finite.');
    }
    const bodies = [...this.bodies];
    if (this.backend) {
      const result = this.backend.step(this.fixedDeltaSeconds, bodies, this.gravity);
      this.contactCount = result.contactCount;
      this.broadphasePairCount = result.broadphasePairCount;
      return this.contactCount;
    }
    for (const body of bodies) {
      this.assertSupportedTransform(body);
      if (body.type !== 'dynamic') continue;
      const delta = this.fixedDeltaSeconds;
      body.velocity.set(
        body.velocity.x + this.gravity.x * delta,
        body.velocity.y + this.gravity.y * delta,
        body.velocity.z + this.gravity.z * delta,
      );
      body.node.position.set(
        body.node.position.x + body.velocity.x * delta,
        body.node.position.y + body.velocity.y * delta,
        body.node.position.z + body.velocity.z * delta,
      );
    }

    let contacts = 0;
    const pairs = this.findBroadphasePairs(bodies);
    this.broadphasePairCount = pairs.length;
    for (const [a, b] of pairs) {
      const contact = collide(a, b);
      if (!contact) continue;
      resolveContact(a, b, contact);
      contacts++;
    }
    this.contactCount = contacts;
    return contacts;
  }

  raycast(origin: Vector3, direction: Vector3, maxDistance = Number.POSITIVE_INFINITY): PhysicsRaycastHit | null {
    const directionLengthSquared = direction.lengthSquared();
    if (![origin.x, origin.y, origin.z, direction.x, direction.y, direction.z, directionLengthSquared]
      .every(Number.isFinite) || directionLengthSquared <= 1e-12) {
      throw new RangeError('Ray origin and non-zero direction must contain finite values.');
    }
    if (Number.isNaN(maxDistance) || maxDistance < 0) {
      throw new RangeError('Raycast maximum distance must be non-negative.');
    }
    if (this.backend?.raycast) {
      return this.backend.raycast(origin, direction, maxDistance, [...this.bodies]);
    }
    const rayDirection = direction.clone().normalize();
    let closestHit: PhysicsRaycastHit | null = null;
    for (const body of this.bodies) {
      this.assertSupportedTransform(body);
      const distance = body.collider.kind === 'sphere'
        ? raySphere(origin, rayDirection, body.node.position, body.collider.radius * maxAbsScale(body.node.scale))
        : rayBox(origin, rayDirection, body.node.position, scaledHalfExtents(body));
      if (distance === null || distance > maxDistance ||
          (closestHit && distance >= closestHit.distance)) continue;
      const point = origin.clone().add(rayDirection.clone().multiplyScalar(distance));
      const normal = body.collider.kind === 'sphere'
        ? point.clone().sub(body.node.position).normalize()
        : boxNormal(point, body.node.position, scaledHalfExtents(body));
      closestHit = { body, point, normal, distance };
    }
    return closestHit;
  }

  clear(): void {
    this.bodies.clear();
    this.bodiesByNode.clear();
    this.accumulator = 0;
    this.contactCount = 0;
    this.broadphasePairCount = 0;
  }

  private findBroadphasePairs(bodies: readonly RigidBody[]): Array<[RigidBody, RigidBody]> {
    const cells = new Map<string, RigidBody[]>();
    const oversized: RigidBody[] = [];
    const bodyIndices = new Map(bodies.map((body, index) => [body, index]));
    const pairKeys = new Set<string>();
    const pairs: Array<[RigidBody, RigidBody]> = [];
    const addPair = (first: RigidBody, second: RigidBody): void => {
      if (first.inverseMass + second.inverseMass === 0) return;
      const firstIndex = bodyIndices.get(first)!;
      const secondIndex = bodyIndices.get(second)!;
      const lowIndex = Math.min(firstIndex, secondIndex);
      const highIndex = Math.max(firstIndex, secondIndex);
      const key = `${lowIndex}:${highIndex}`;
      if (pairKeys.has(key)) return;
      pairKeys.add(key);
      pairs.push([bodies[lowIndex]!, bodies[highIndex]!]);
    };

    for (const body of bodies) {
      const bounds = bodyBounds(body);
      const minimumX = Math.floor(bounds.minimum.x / this.broadphaseCellSize);
      const minimumY = Math.floor(bounds.minimum.y / this.broadphaseCellSize);
      const minimumZ = Math.floor(bounds.minimum.z / this.broadphaseCellSize);
      const maximumX = Math.floor(bounds.maximum.x / this.broadphaseCellSize);
      const maximumY = Math.floor(bounds.maximum.y / this.broadphaseCellSize);
      const maximumZ = Math.floor(bounds.maximum.z / this.broadphaseCellSize);
      const cellCount = (maximumX - minimumX + 1) * (maximumY - minimumY + 1) * (maximumZ - minimumZ + 1);
      if (![minimumX, minimumY, minimumZ, maximumX, maximumY, maximumZ, cellCount]
        .every(Number.isSafeInteger) || cellCount > MAX_BROADPHASE_CELLS_PER_BODY) {
        oversized.push(body);
        continue;
      }

      for (let x = minimumX; x <= maximumX; x++) {
        for (let y = minimumY; y <= maximumY; y++) {
          for (let z = minimumZ; z <= maximumZ; z++) {
            const key = `${x},${y},${z}`;
            let bucket = cells.get(key);
            if (!bucket) {
              bucket = [];
              cells.set(key, bucket);
            }
            for (const other of bucket) addPair(body, other);
            bucket.push(body);
          }
        }
      }
    }

    for (const body of oversized) {
      for (const other of bodies) {
        if (body !== other) addPair(body, other);
      }
    }
    return pairs;
  }

  private assertSupportedTransform(body: RigidBody): void {
    if (body.node.isDisposed) throw new Error('Physics world contains a disposed scene node.');
    const transformValues = [
      body.node.position.x, body.node.position.y, body.node.position.z,
      body.node.scale.x, body.node.scale.y, body.node.scale.z,
      body.node.rotation.x, body.node.rotation.y, body.node.rotation.z, body.node.rotation.w,
    ];
    if (!transformValues.every(Number.isFinite)) {
      throw new RangeError('Rigid-body transforms must contain finite position, rotation, and scale values.');
    }
    if ([body.node.scale.x, body.node.scale.y, body.node.scale.z].some((value) => value === 0)) {
      throw new RangeError('Rigid-body scale components must be non-zero.');
    }
    const parent = body.node.parent;
    if (parent) {
      parent.updateWorldMatrix(true);
      const elements = parent.worldMatrix.elements;
      if (!elements.every(Number.isFinite)) {
        throw new RangeError('Rigid-body parent transforms must contain finite values.');
      }
      const identity = elements.every((value, index) => Math.abs(value - (index % 5 === 0 ? 1 : 0)) < 1e-6);
      if (!identity) throw new Error('Rigid bodies require an identity-transformed scene parent.');
    }
    const rotation = body.node.rotation;
    if (Math.abs(rotation.x) > 1e-6 || Math.abs(rotation.y) > 1e-6 ||
        Math.abs(rotation.z) > 1e-6 || Math.abs(Math.abs(rotation.w) - 1) > 1e-6) {
      throw new Error('This axis-aligned physics world does not support rotated rigid bodies.');
    }
  }
}

function collide(a: RigidBody, b: RigidBody): Contact | null {
  if (a.collider.kind === 'sphere' && b.collider.kind === 'sphere') return sphereSphere(a, b);
  if (a.collider.kind === 'box' && b.collider.kind === 'box') return boxBox(a, b);
  if (a.collider.kind === 'sphere' && b.collider.kind === 'box') return sphereBox(a, b);
  const contact = sphereBox(b, a);
  return contact ? { normal: contact.normal.multiplyScalar(-1), penetration: contact.penetration } : null;
}

function sphereSphere(a: RigidBody, b: RigidBody): Contact | null {
  const radiusA = (a.collider as SphereCollider).radius * maxAbsScale(a.node.scale);
  const radiusB = (b.collider as SphereCollider).radius * maxAbsScale(b.node.scale);
  const delta = b.node.position.clone().sub(a.node.position);
  const distance = delta.length();
  const penetration = radiusA + radiusB - distance;
  if (penetration <= 0) return null;
  const normal = distance > 1e-8 ? delta.multiplyScalar(1 / distance) : new Vector3(1, 0, 0);
  return { normal, penetration };
}

function boxBox(a: RigidBody, b: RigidBody): Contact | null {
  const halfA = scaledHalfExtents(a);
  const halfB = scaledHalfExtents(b);
  const delta = b.node.position.clone().sub(a.node.position);
  const overlaps = [
    halfA.x + halfB.x - Math.abs(delta.x),
    halfA.y + halfB.y - Math.abs(delta.y),
    halfA.z + halfB.z - Math.abs(delta.z),
  ];
  if (overlaps.some((overlap) => overlap <= 0)) return null;
  const axis = overlaps[0]! <= overlaps[1]! && overlaps[0]! <= overlaps[2]! ? 0
    : overlaps[1]! <= overlaps[2]! ? 1 : 2;
  const normal = new Vector3();
  const component = axis === 0 ? delta.x : axis === 1 ? delta.y : delta.z;
  if (axis === 0) normal.x = component < 0 ? -1 : 1;
  else if (axis === 1) normal.y = component < 0 ? -1 : 1;
  else normal.z = component < 0 ? -1 : 1;
  return { normal, penetration: overlaps[axis]! };
}

function sphereBox(sphere: RigidBody, box: RigidBody): Contact | null {
  const collider = sphere.collider as SphereCollider;
  const radius = collider.radius * maxAbsScale(sphere.node.scale);
  const half = scaledHalfExtents(box);
  const relative = sphere.node.position.clone().sub(box.node.position);
  const closest = new Vector3(
    clamp(relative.x, -half.x, half.x),
    clamp(relative.y, -half.y, half.y),
    clamp(relative.z, -half.z, half.z),
  );
  const delta = closest.clone().sub(relative);
  const distanceSquared = delta.lengthSquared();
  if (distanceSquared > radius * radius) return null;
  if (distanceSquared > 1e-12) {
    const distance = Math.sqrt(distanceSquared);
    return { normal: delta.multiplyScalar(1 / distance), penetration: radius - distance };
  }

  const faceDistances = [half.x - Math.abs(relative.x), half.y - Math.abs(relative.y), half.z - Math.abs(relative.z)];
  const axis = faceDistances[0]! <= faceDistances[1]! && faceDistances[0]! <= faceDistances[2]! ? 0
    : faceDistances[1]! <= faceDistances[2]! ? 1 : 2;
  const component = axis === 0 ? relative.x : axis === 1 ? relative.y : relative.z;
  const normal = new Vector3();
  if (axis === 0) normal.x = component < 0 ? 1 : -1;
  else if (axis === 1) normal.y = component < 0 ? 1 : -1;
  else normal.z = component < 0 ? 1 : -1;
  return { normal, penetration: radius + faceDistances[axis]! };
}

function resolveContact(a: RigidBody, b: RigidBody, contact: Contact): void {
  const inverseMassA = a.inverseMass;
  const inverseMassB = b.inverseMass;
  const inverseMassSum = inverseMassA + inverseMassB;
  const correctionMagnitude = Math.max(contact.penetration - 0.001, 0) * 0.8 / inverseMassSum;
  const correction = contact.normal.clone().multiplyScalar(correctionMagnitude);
  a.node.position.sub(correction.clone().multiplyScalar(inverseMassA));
  b.node.position.add(correction.multiplyScalar(inverseMassB));

  const relativeVelocity = b.velocity.clone().sub(a.velocity);
  const velocityAlongNormal = relativeVelocity.dot(contact.normal);
  if (velocityAlongNormal > 0) return;
  const restitution = Math.max(a.restitution, b.restitution);
  const impulseMagnitude = -(1 + restitution) * velocityAlongNormal / inverseMassSum;
  const impulse = contact.normal.clone().multiplyScalar(impulseMagnitude);
  a.velocity.sub(impulse.clone().multiplyScalar(inverseMassA));
  b.velocity.add(impulse.clone().multiplyScalar(inverseMassB));

  const tangent = relativeVelocity.sub(contact.normal.clone().multiplyScalar(velocityAlongNormal));
  const tangentLength = tangent.length();
  if (tangentLength <= 1e-8) return;
  tangent.multiplyScalar(1 / tangentLength);
  let frictionImpulse = -relativeVelocity.dot(tangent) / inverseMassSum;
  const frictionLimit = impulseMagnitude * Math.sqrt(a.friction * b.friction);
  frictionImpulse = clamp(frictionImpulse, -frictionLimit, frictionLimit);
  const friction = tangent.multiplyScalar(frictionImpulse);
  a.velocity.sub(friction.clone().multiplyScalar(inverseMassA));
  b.velocity.add(friction.multiplyScalar(inverseMassB));
}

function scaledHalfExtents(body: RigidBody): Vector3 {
  const collider = body.collider as BoxCollider;
  return new Vector3(
    collider.halfExtents.x * Math.abs(body.node.scale.x),
    collider.halfExtents.y * Math.abs(body.node.scale.y),
    collider.halfExtents.z * Math.abs(body.node.scale.z),
  );
}

function bodyBounds(body: RigidBody): Bounds3 {
  const radius = body.collider.kind === 'sphere' ? body.collider.radius * maxAbsScale(body.node.scale) : null;
  const half = radius === null
    ? scaledHalfExtents(body)
    : new Vector3(radius, radius, radius);
  return {
    minimum: body.node.position.clone().sub(half),
    maximum: body.node.position.clone().add(half),
  };
}

function raySphere(origin: Vector3, direction: Vector3, center: Vector3, radius: number): number | null {
  const offset = origin.clone().sub(center);
  const projection = offset.dot(direction);
  const discriminant = projection * projection - (offset.lengthSquared() - radius * radius);
  if (discriminant < 0) return null;
  const root = Math.sqrt(discriminant);
  const near = -projection - root;
  const far = -projection + root;
  if (near >= 0) return near;
  return far >= 0 ? far : null;
}

function rayBox(origin: Vector3, direction: Vector3, center: Vector3, half: Vector3): number | null {
  let minimum = Number.NEGATIVE_INFINITY;
  let maximum = Number.POSITIVE_INFINITY;
  for (const axis of ['x', 'y', 'z'] as const) {
    const rayComponent = direction[axis];
    const offset = origin[axis] - center[axis];
    const halfExtent = half[axis];
    if (Math.abs(rayComponent) <= 1e-12) {
      if (offset < -halfExtent || offset > halfExtent) return null;
      continue;
    }
    let near = (-halfExtent - offset) / rayComponent;
    let far = (halfExtent - offset) / rayComponent;
    if (near > far) [near, far] = [far, near];
    minimum = Math.max(minimum, near);
    maximum = Math.min(maximum, far);
    if (minimum > maximum) return null;
  }
  if (maximum < 0) return null;
  return minimum >= 0 ? minimum : maximum;
}

function boxNormal(point: Vector3, center: Vector3, half: Vector3): Vector3 {
  const distances = [
    Math.abs(Math.abs(point.x - center.x) - half.x),
    Math.abs(Math.abs(point.y - center.y) - half.y),
    Math.abs(Math.abs(point.z - center.z) - half.z),
  ];
  const axis = distances[0]! <= distances[1]! && distances[0]! <= distances[2]! ? 0
    : distances[1]! <= distances[2]! ? 1 : 2;
  const normal = new Vector3();
  if (axis === 0) normal.x = point.x < center.x ? -1 : 1;
  else if (axis === 1) normal.y = point.y < center.y ? -1 : 1;
  else normal.z = point.z < center.z ? -1 : 1;
  return normal;
}

function maxAbsScale(scale: Vector3): number {
  return Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
