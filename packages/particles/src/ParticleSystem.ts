import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshBasicMaterial, type MaterialOptions } from '@aether3d/materials';
import { Color, Vector3, lerp } from '@aether3d/math';
import { Mesh } from '@aether3d/scene';
import { SeededRandom } from '@aether3d/utils';

export type EmitterShape = 'point' | 'box' | 'sphere' | 'cone';

export interface ParticleEmitterOptions {
  maxParticles?: number;
  emissionRate?: number;
  lifetime?: readonly [number, number];
  speed?: readonly [number, number];
  shape?: EmitterShape;
  shapeRadius?: number;
  boxExtents?: readonly [number, number, number];
  coneAngle?: number;
  gravity?: readonly [number, number, number];
  drag?: number;
  startSize?: number;
  endSize?: number;
  color?: Color | number | string;
  map?: MaterialOptions['map'];
  opacity?: number;
  loop?: boolean;
  seed?: number;
}

interface ParticleState {
  active: boolean;
  age: number;
  lifetime: number;
  px: number;
  py: number;
  pz: number;
  vx: number;
  vy: number;
  vz: number;
}

export class ParticleEmitter extends Mesh {
  readonly maxParticles: number;
  emissionRate: number;
  lifetime: readonly [number, number];
  speed: readonly [number, number];
  shape: EmitterShape;
  shapeRadius: number;
  boxExtents: readonly [number, number, number];
  coneAngle: number;
  readonly gravity: Vector3;
  drag: number;
  startSize: number;
  endSize: number;
  loop: boolean;
  playing = true;

  private readonly particles: ParticleState[];
  private readonly random: SeededRandom;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly uvs: Float32Array;
  private readonly indices: Uint32Array;
  private emissionAccumulator = 0;
  private activeParticleCount = 0;
  private emitterDisposed = false;

  constructor(options: ParticleEmitterOptions = {}) {
    const maxParticles = options.maxParticles ?? 256;
    if (!Number.isInteger(maxParticles) || maxParticles < 1) {
      throw new RangeError('ParticleEmitter maxParticles must be a positive integer.');
    }

    const positions = new Float32Array(maxParticles * 4 * 3);
    const normals = new Float32Array(maxParticles * 4 * 3);
    const uvs = new Float32Array(maxParticles * 4 * 2);
    const indices = new Uint32Array(maxParticles * 6);

    for (let i = 0; i < maxParticles; i++) {
      const uvOffset = i * 8;
      uvs[uvOffset] = 0;
      uvs[uvOffset + 1] = 0;
      uvs[uvOffset + 2] = 1;
      uvs[uvOffset + 3] = 0;
      uvs[uvOffset + 4] = 1;
      uvs[uvOffset + 5] = 1;
      uvs[uvOffset + 6] = 0;
      uvs[uvOffset + 7] = 1;

      const normalOffset = i * 12;
      for (let v = 0; v < 4; v++) {
        normals[normalOffset + v * 3 + 2] = 1;
      }

      const vBase = i * 4;
      const iOffset = i * 6;
      indices[iOffset] = vBase;
      indices[iOffset + 1] = vBase + 1;
      indices[iOffset + 2] = vBase + 2;
      indices[iOffset + 3] = vBase;
      indices[iOffset + 4] = vBase + 2;
      indices[iOffset + 5] = vBase + 3;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material = new MeshBasicMaterial({
      color: options.color ?? 0xffffff,
      alphaMode: 'blend',
      opacity: options.opacity ?? 0.9,
      side: 'double',
      ...(options.map !== undefined ? { map: options.map } : {}),
    });

    super(geometry, material);

    this.maxParticles = maxParticles;
    this.emissionRate = options.emissionRate ?? 24;
    this.lifetime = options.lifetime ?? [0.6, 1.4];
    this.speed = options.speed ?? [1, 3];
    this.shape = options.shape ?? 'cone';
    this.shapeRadius = options.shapeRadius ?? 0.25;
    this.boxExtents = options.boxExtents ?? [0.5, 0.5, 0.5];
    this.coneAngle = options.coneAngle ?? Math.PI / 6;
    const g = options.gravity ?? [0, -2, 0];
    this.gravity = new Vector3(g[0], g[1], g[2]);
    this.drag = options.drag ?? 0.05;
    this.startSize = options.startSize ?? 0.2;
    this.endSize = options.endSize ?? 0.02;
    this.loop = options.loop ?? true;
    this.random = new SeededRandom(options.seed ?? 0x1234abcd);
    this.positions = positions;
    this.normals = normals;
    this.uvs = uvs;
    this.indices = indices;

    this.particles = Array.from({ length: maxParticles }, () => ({
      active: false,
      age: 0,
      lifetime: 1,
      px: 0,
      py: 0,
      pz: 0,
      vx: 0,
      vy: 0,
      vz: 0,
    }));
  }

  get activeCount(): number {
    return this.activeParticleCount;
  }

  play(): void {
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  stop(): void {
    this.playing = false;
    this.emissionAccumulator = 0;
    for (const p of this.particles) p.active = false;
    this.activeParticleCount = 0;
    this.positions.fill(0);
    this.geometry.version++;
    this.geometry.boundsDirty = true;
  }

  burst(count: number): number {
    if (this.emitterDisposed) throw new Error('Cannot emit from a disposed ParticleEmitter.');
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError('Particle burst count must be a non-negative integer.');
    }
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      if (this.spawnOne()) spawned++;
      else break;
    }
    this.rebuildGeometry();
    return spawned;
  }

  update(deltaTime: number): void {
    if (this.emitterDisposed) throw new Error('Cannot update a disposed ParticleEmitter.');
    if (!Number.isFinite(deltaTime) || deltaTime < 0) {
      throw new RangeError('ParticleEmitter deltaTime must be a non-negative finite number.');
    }

    if (this.playing && this.loop && this.emissionRate > 0) {
      this.emissionAccumulator += deltaTime * this.emissionRate;
      const toSpawn = Math.floor(this.emissionAccumulator);
      if (toSpawn > 0) {
        this.emissionAccumulator -= toSpawn;
        for (let i = 0; i < toSpawn; i++) {
          if (!this.spawnOne()) break;
        }
      }
    }

    const damping = Math.max(0, 1 - this.drag * deltaTime);
    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += deltaTime;
      if (p.age >= p.lifetime) {
        p.active = false;
        continue;
      }
      p.vx = (p.vx + this.gravity.x * deltaTime) * damping;
      p.vy = (p.vy + this.gravity.y * deltaTime) * damping;
      p.vz = (p.vz + this.gravity.z * deltaTime) * damping;
      p.px += p.vx * deltaTime;
      p.py += p.vy * deltaTime;
      p.pz += p.vz * deltaTime;
    }

    this.rebuildGeometry();
  }

  override dispose(): void {
    if (this.emitterDisposed) return;
    this.emitterDisposed = true;
    this.geometry.dispose();
    this.material.dispose();
    super.dispose();
  }

  private spawnOne(): boolean {
    const slot = this.particles.find((p) => !p.active);
    if (!slot) return false;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = this.random.range(this.lifetime[0], this.lifetime[1]);

    const speed = this.random.range(this.speed[0], this.speed[1]);
    let dx = 0;
    let dy = 1;
    let dz = 0;

    if (this.shape === 'point') {
      slot.px = 0;
      slot.py = 0;
      slot.pz = 0;
    } else if (this.shape === 'box') {
      slot.px = this.random.range(-this.boxExtents[0], this.boxExtents[0]);
      slot.py = this.random.range(-this.boxExtents[1], this.boxExtents[1]);
      slot.pz = this.random.range(-this.boxExtents[2], this.boxExtents[2]);
    } else if (this.shape === 'sphere') {
      const theta = this.random.range(0, Math.PI * 2);
      const cosPhi = this.random.range(-1, 1);
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      dx = sinPhi * Math.cos(theta);
      dy = cosPhi;
      dz = sinPhi * Math.sin(theta);
      const r = this.random.range(0, this.shapeRadius);
      slot.px = dx * r;
      slot.py = dy * r;
      slot.pz = dz * r;
    } else {
      const theta = this.random.range(0, Math.PI * 2);
      const angle = this.random.range(0, this.coneAngle);
      const sinA = Math.sin(angle);
      dx = sinA * Math.cos(theta);
      dy = Math.cos(angle);
      dz = sinA * Math.sin(theta);
      const r = this.random.range(0, this.shapeRadius);
      slot.px = Math.cos(theta) * r;
      slot.py = 0;
      slot.pz = Math.sin(theta) * r;
    }

    slot.vx = dx * speed;
    slot.vy = dy * speed;
    slot.vz = dz * speed;
    return true;
  }

  private rebuildGeometry(): void {
    let activeCount = 0;
    this.positions.fill(0);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      activeCount++;
      const t = Math.min(1, p.age / Math.max(p.lifetime, 0.0001));
      const half = lerp(this.startSize, this.endSize, t) * 0.5;
      const offset = i * 12;
      this.positions[offset] = p.px - half;
      this.positions[offset + 1] = p.py - half;
      this.positions[offset + 2] = p.pz;

      this.positions[offset + 3] = p.px + half;
      this.positions[offset + 4] = p.py - half;
      this.positions[offset + 5] = p.pz;

      this.positions[offset + 6] = p.px + half;
      this.positions[offset + 7] = p.py + half;
      this.positions[offset + 8] = p.pz;

      this.positions[offset + 9] = p.px - half;
      this.positions[offset + 10] = p.py + half;
      this.positions[offset + 11] = p.pz;
    }
    this.activeParticleCount = activeCount;
    this.geometry.version++;
    this.geometry.boundsDirty = true;
  }
}

export class ParticleSystem {
  private readonly emitters = new Set<ParticleEmitter>();

  add(emitter: ParticleEmitter): this {
    this.emitters.add(emitter);
    return this;
  }

  remove(emitter: ParticleEmitter): boolean {
    return this.emitters.delete(emitter);
  }

  get count(): number {
    return this.emitters.size;
  }

  update(deltaTime: number): void {
    for (const emitter of this.emitters) {
      emitter.update(deltaTime);
    }
  }

  dispose(): void {
    for (const emitter of this.emitters) emitter.dispose();
    this.emitters.clear();
  }
}
