import { BufferAttribute, BufferGeometry, createChamferedBoxGeometry } from '@aether3d/geometry';
import { Material, MeshStandardMaterial } from '@aether3d/materials';
import { Euler, Vector3 } from '@aether3d/math';
import { Group, Mesh, Scene } from '@aether3d/scene';

class LcgRandom {
  private state: number;
  constructor(seed: number) {
    this.state = (seed >>> 0) || 1;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
}

export interface FractureShardOptions {
  readonly halfExtents?: readonly [number, number, number];
  readonly sectors?: number;
  readonly layers?: number;
  readonly irregular?: number;
  readonly seed?: number;
}

/**
 * Generates deterministic convex/wedge polyhedral fracture shard BufferGeometries
 * approximating a Voronoi spatial cell split across angular sectors and vertical layers.
 */
export function createFractureShards(options: FractureShardOptions = {}): BufferGeometry[] {
  const [hx, hy, hz] = options.halfExtents ?? [0.6, 0.6, 0.6];
  const sectors = Math.max(3, Math.min(10, Math.floor(options.sectors ?? 5)));
  const layers = Math.max(1, Math.min(3, Math.floor(options.layers ?? 2)));
  const irregular = Math.max(0, Math.min(0.45, options.irregular ?? 0.25));
  const rng = new LcgRandom(options.seed ?? 501);
  const shards: BufferGeometry[] = [];

  for (let ly = 0; ly < layers; ly++) {
    const y0 = -hy + (ly / layers) * (hy * 2);
    const y1 = -hy + ((ly + 1) / layers) * (hy * 2);
    const yc = (y0 + y1) * 0.5;
    const hHalf = (y1 - y0) * 0.48;

    for (let s = 0; s < sectors; s++) {
      const a0 = (s / sectors) * Math.PI * 2;
      const a1 = ((s + 1) / sectors) * Math.PI * 2;
      const aMid = (a0 + a1) * 0.5 + (rng.next() - 0.5) * irregular * (a1 - a0);
      const rScale = 0.72 + rng.next() * 0.42;

      const ox = Math.cos(aMid) * hx * 0.52 * rScale;
      const oz = Math.sin(aMid) * hz * 0.52 * rScale;

      const pts = [
        new Vector3(0, y0, 0),
        new Vector3(Math.cos(a0) * hx * rScale, y0, Math.sin(a0) * hz * rScale),
        new Vector3(Math.cos(a1) * hx * rScale, y0, Math.sin(a1) * hz * rScale),
        new Vector3(0, y1, 0),
        new Vector3(Math.cos(a0) * hx * (rScale * 0.9), y1, Math.sin(a0) * hz * (rScale * 0.9)),
        new Vector3(Math.cos(a1) * hx * (rScale * 0.9), y1, Math.sin(a1) * hz * (rScale * 0.9)),
      ].map((p) => new Vector3(p.x - ox, p.y - yc, p.z - oz));

      const faces: readonly [number, number, number][] = [
        [0, 2, 1],
        [3, 4, 5],
        [0, 1, 4], [0, 4, 3],
        [1, 2, 5], [1, 5, 4],
        [2, 0, 3], [2, 3, 5],
      ];

      const positions = new Float32Array(faces.length * 3 * 3);
      const uvs = new Float32Array(faces.length * 3 * 2);
      for (let f = 0; f < faces.length; f++) {
        const [ia, ib, ic] = faces[f]!;
        const va = pts[ia]!;
        const vb = pts[ib]!;
        const vc = pts[ic]!;
        const off = f * 9;
        positions[off] = va.x; positions[off + 1] = va.y; positions[off + 2] = va.z;
        positions[off + 3] = vb.x; positions[off + 4] = vb.y; positions[off + 5] = vb.z;
        positions[off + 6] = vc.x; positions[off + 7] = vc.y; positions[off + 8] = vc.z;

        const uOff = f * 6;
        uvs[uOff] = 0; uvs[uOff + 1] = 0;
        uvs[uOff + 2] = 1; uvs[uOff + 3] = 0;
        uvs[uOff + 4] = 0.5; uvs[uOff + 5] = 1;
      }

      const indices = new Uint16Array(faces.length * 3);
      for (let i = 0; i < indices.length; i++) indices[i] = i;

      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(positions, 3));
      geo.setAttribute('uv', new BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      geo.computeTangents();
      geo.computeBoundingSphere();
      // Tag centroid offset so shards spawn radially around their original volume
      (geo as unknown as { shardCentroid?: Vector3 }).shardCentroid = new Vector3(ox, yc, oz);
      void hHalf;
      shards.push(geo);
    }
  }
  return shards;
}

export type DestructibleMaterialKind = 'glass' | 'concrete' | 'wood' | 'metal';
export type DamageStage = 'pristine' | 'cracked' | 'breached' | 'shattered';

export interface DestructiblePropOptions {
  readonly mesh: Mesh;
  readonly maxHp?: number;
  readonly materialKind?: DestructibleMaterialKind;
  readonly damagedMaterial?: Material;
  readonly shardMaterial?: Material;
  readonly halfExtents?: readonly [number, number, number];
  readonly floorY?: number;
  readonly lodDistanceCutoff?: number;
  readonly onShatter?: (prop: DestructibleProp, impactOrigin: Vector3) => void;
  readonly onImpactDecal?: (prop: DestructibleProp, impactOrigin: Vector3) => void;
}

interface ActiveShard {
  readonly mesh: Mesh;
  readonly vel: Vector3;
  readonly angVel: Vector3;
  readonly rotEuler: Euler;
  life: number;
  readonly maxLife: number;
  readonly floorY: number;
}

export class DestructibleProp {
  readonly mesh: Mesh;
  readonly maxHp: number;
  readonly materialKind: DestructibleMaterialKind;
  hp: number;
  shattered = false;
  readonly damagedMaterial: Material | null;
  readonly shardMaterial: Material;
  readonly intactMaterial: Material;
  readonly halfExtents: readonly [number, number, number];
  readonly floorY: number;
  readonly lodDistanceCutoff: number;
  readonly dependents: DestructibleProp[] = [];
  private readonly originalPositions: Float32Array | null;
  private readonly onShatter?: (prop: DestructibleProp, impactOrigin: Vector3) => void;
  private readonly onImpactDecal?: (prop: DestructibleProp, impactOrigin: Vector3) => void;

  constructor(options: DestructiblePropOptions) {
    this.mesh = options.mesh;
    this.maxHp = Math.max(1, options.maxHp ?? 60);
    this.materialKind = options.materialKind ?? 'wood';
    this.hp = this.maxHp;
    this.intactMaterial = options.mesh.material;
    this.damagedMaterial = options.damagedMaterial ?? null;
    const defaultShardColor =
      this.materialKind === 'glass'
        ? 0xaee6ff
        : this.materialKind === 'concrete'
          ? 0x7b8086
          : this.materialKind === 'metal'
            ? 0x5c6470
            : 0x6b5842;
    this.shardMaterial =
      options.shardMaterial ??
      (options.mesh.material instanceof MeshStandardMaterial
        ? options.mesh.material
        : new MeshStandardMaterial({
            color: defaultShardColor,
            roughness: this.materialKind === 'glass' ? 0.08 : this.materialKind === 'metal' ? 0.36 : 0.88,
            metalness: this.materialKind === 'metal' ? 0.85 : 0.05,
            opacity: this.materialKind === 'glass' ? 0.55 : 1,
            alphaMode: this.materialKind === 'glass' ? 'blend' : 'opaque',
          }));
    this.halfExtents = options.halfExtents ?? [0.65, 0.65, 0.65];
    this.floorY = options.floorY ?? 0.06;
    this.lodDistanceCutoff = Math.max(12, options.lodDistanceCutoff ?? 90);
    const pos = this.mesh.geometry.getAttribute('position');
    this.originalPositions = pos ? Float32Array.from(pos.array) : null;
    if (options.onShatter) this.onShatter = options.onShatter;
    if (options.onImpactDecal) this.onImpactDecal = options.onImpactDecal;
  }

  get damageStage(): DamageStage {
    if (this.shattered || this.hp <= 0) return 'shattered';
    const ratio = this.hp / this.maxHp;
    if (ratio >= 0.99) return 'pristine';
    if (ratio >= 0.45) return 'cracked';
    return 'breached';
  }

  addDependent(prop: DestructibleProp): this {
    if (prop !== this && !this.dependents.includes(prop)) {
      this.dependents.push(prop);
    }
    return this;
  }

  applyVertexDent(impactWorld: Vector3, dentDepth = 0.08, radius = 0.55): void {
    if (this.materialKind === 'glass') return;
    const pos = this.mesh.geometry.getAttribute('position');
    if (!pos) return;
    const localImpact = new Vector3(
      impactWorld.x - this.mesh.position.x,
      impactWorld.y - this.mesh.position.y,
      impactWorld.z - this.mesh.position.z,
    );
    const rSq = radius * radius;
    let deformed = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.array[i * 3]!;
      const y = pos.array[i * 3 + 1]!;
      const z = pos.array[i * 3 + 2]!;
      const dx = x - localImpact.x;
      const dy = y - localImpact.y;
      const dz = z - localImpact.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;
      const len = Math.max(1e-4, Math.hypot(x, y, z));
      const w = 1 - Math.sqrt(dSq) / Math.max(0.05, radius);
      pos.array[i * 3] = x - (x / len) * dentDepth * w;
      pos.array[i * 3 + 1] = y - (y / len) * dentDepth * w;
      pos.array[i * 3 + 2] = z - (z / len) * dentDepth * w;
      deformed = true;
    }
    if (deformed) {
      this.mesh.geometry.version++;
      this.mesh.geometry.computeVertexNormals();
    }
  }

  reset(): void {
    this.hp = this.maxHp;
    this.shattered = false;
    this.mesh.material = this.intactMaterial;
    this.mesh.visible = true;
    const pos = this.mesh.geometry.getAttribute('position');
    if (pos && this.originalPositions) {
      for (let i = 0; i < pos.array.length; i++) {
        pos.array[i] = this.originalPositions[i]!;
      }
      this.mesh.geometry.version++;
      this.mesh.geometry.computeVertexNormals();
    }
  }

  /**
   * Internal damage hook returning `true` if this hit caused destruction.
   */
  applyDamageInternal(amount: number): boolean {
    if (this.shattered || amount <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= this.maxHp * 0.5 && this.damagedMaterial && this.mesh.material !== this.damagedMaterial) {
      this.mesh.material = this.damagedMaterial;
    }
    if (this.hp <= 0) {
      this.shattered = true;
      this.mesh.visible = false;
      return true;
    }
    return false;
  }

  triggerShatterCallback(impactOrigin: Vector3): void {
    this.onShatter?.(this, impactOrigin);
  }

  triggerImpactDecal(impactOrigin: Vector3): void {
    this.onImpactDecal?.(this, impactOrigin);
  }
}

/**
 * Reusable engine physics-debris fracture & destruction manager supporting damaged
 * material transitions, multi-shard bursts, ground bounce, and automatic pool cleanup.
 */
export class DestructibleSystem {
  readonly scene: Scene;
  readonly debrisGroup = new Group();
  private readonly props: DestructibleProp[] = [];
  private readonly activeShards: ActiveShard[] = [];
  private readonly shardGeometries: BufferGeometry[];
  private readonly fallbackShardGeo: BufferGeometry;
  private readonly maxActiveShards: number;
  private readonly rng = new LcgRandom(7331);
  private disposed = false;

  constructor(scene: Scene, options: { maxActiveShards?: number } = {}) {
    this.scene = scene;
    this.maxActiveShards = Math.max(12, options.maxActiveShards ?? 96);
    this.shardGeometries = createFractureShards({ sectors: 5, layers: 2, seed: 809 });
    this.fallbackShardGeo = createChamferedBoxGeometry(0.25, 0.16, 0.22, 0.025, 1, 1);
    this.scene.add(this.debrisGroup);
  }

  get propCount(): number {
    return this.props.length;
  }

  get shardCount(): number {
    return this.activeShards.length;
  }

  register(options: DestructiblePropOptions): DestructibleProp {
    const prop = new DestructibleProp(options);
    this.props.push(prop);
    return prop;
  }

  damageProp(prop: DestructibleProp, amount: number, impactOrigin?: Vector3, viewerPos?: Vector3): boolean {
    if (this.disposed) return false;
    const broke = prop.applyDamageInternal(amount);
    const origin = impactOrigin ?? prop.mesh.position;

    if (!broke) {
      if (prop.materialKind === 'metal' || prop.materialKind === 'wood') {
        prop.applyVertexDent(origin, prop.materialKind === 'metal' ? 0.09 : 0.05, 0.55);
      }
      prop.triggerImpactDecal(origin);
      return false;
    }

    prop.mesh.updateWorldMatrix(false);
    const e = prop.mesh.worldMatrix.elements;
    const wx = e[12] ?? prop.mesh.position.x;
    const wy = e[13] ?? prop.mesh.position.y;
    const wz = e[14] ?? prop.mesh.position.z;
    const center = new Vector3(wx, wy, wz);
    const dist = viewerPos ? center.distanceTo(viewerPos) : 0;

    // Destruction LOD: distant collapses skip full multi-shard spawning or spawn reduced 2-shard puff
    const maxSpawns = dist > prop.lodDistanceCutoff ? 0 : dist > prop.lodDistanceCutoff * 0.5 ? 3 : this.shardGeometries.length;
    if (maxSpawns > 0) {
      this.spawnShardBurst(center, prop.halfExtents, prop.shardMaterial, prop.floorY, origin, maxSpawns);
    }
    prop.triggerShatterCallback(origin);

    // Structural support collapse cascade
    for (const dep of prop.dependents) {
      if (!dep.shattered) {
        this.damageProp(dep, dep.maxHp, center, viewerPos);
      }
    }
    return true;
  }

  private spawnShardBurst(
    center: Vector3,
    halfExtents: readonly [number, number, number],
    material: Material,
    floorY: number,
    impactOrigin: Vector3,
    limitCount = this.shardGeometries.length,
  ): void {
    const outDir = center.clone().sub(impactOrigin);
    if (outDir.lengthSquared() < 1e-4) outDir.set(0, 1, 0);
    else outDir.normalize();

    const loopCount = Math.min(limitCount, this.shardGeometries.length);
    for (let i = 0; i < loopCount; i++) {
      if (this.activeShards.length >= this.maxActiveShards) {
        const oldest = this.activeShards.shift();
        if (oldest) this.debrisGroup.remove(oldest.mesh);
      }
      const geo = this.shardGeometries[i] ?? this.fallbackShardGeo;
      const offset = (geo as unknown as { shardCentroid?: Vector3 }).shardCentroid ?? new Vector3();
      const mesh = new Mesh(geo, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(
        center.x + offset.x * halfExtents[0] * 1.4,
        center.y + offset.y * halfExtents[1] * 1.4,
        center.z + offset.z * halfExtents[2] * 1.4,
      );
      const scaleMod = 0.65 + this.rng.next() * 0.55;
      mesh.scale.set(
        halfExtents[0] * scaleMod,
        halfExtents[1] * scaleMod,
        halfExtents[2] * scaleMod,
      );
      const rot = new Euler(this.rng.next() * 3, this.rng.next() * 3, this.rng.next() * 3);
      mesh.setRotationFromEuler(rot);
      this.debrisGroup.add(mesh);

      const radial = new Vector3(offset.x + (this.rng.next() - 0.5) * 0.6, 0.8 + this.rng.next() * 1.4, offset.z + (this.rng.next() - 0.5) * 0.6);
      radial.normalize();
      const speed = 3.4 + this.rng.next() * 5.2;
      this.activeShards.push({
        mesh,
        vel: new Vector3(
          radial.x * speed + outDir.x * 2.5,
          2.2 + this.rng.next() * 3.8,
          radial.z * speed + outDir.z * 2.5,
        ),
        angVel: new Vector3(
          (this.rng.next() - 0.5) * 11,
          (this.rng.next() - 0.5) * 11,
          (this.rng.next() - 0.5) * 11,
        ),
        rotEuler: rot,
        life: 0,
        maxLife: 4.5 + this.rng.next() * 2.0,
        floorY,
      });
    }
  }

  update(deltaSeconds: number): void {
    if (this.disposed) return;
    const dt = Math.min(0.05, Math.max(0, deltaSeconds));
    const gravity = -16.5;

    for (let i = this.activeShards.length - 1; i >= 0; i--) {
      const shard = this.activeShards[i]!;
      shard.life += dt;
      if (shard.life >= shard.maxLife) {
        this.debrisGroup.remove(shard.mesh);
        this.activeShards.splice(i, 1);
        continue;
      }

      shard.vel.y += gravity * dt;
      shard.mesh.position.x += shard.vel.x * dt;
      shard.mesh.position.y += shard.vel.y * dt;
      shard.mesh.position.z += shard.vel.z * dt;

      if (shard.mesh.position.y <= shard.floorY) {
        shard.mesh.position.y = shard.floorY;
        if (Math.abs(shard.vel.y) > 0.85) {
          shard.vel.y = -shard.vel.y * 0.36;
          shard.vel.x *= 0.68;
          shard.vel.z *= 0.68;
          shard.angVel.multiplyScalar(0.65);
        } else {
          shard.vel.set(0, 0, 0);
          shard.angVel.multiplyScalar(0.8);
        }
      }

      shard.rotEuler.x += shard.angVel.x * dt;
      shard.rotEuler.y += shard.angVel.y * dt;
      shard.rotEuler.z += shard.angVel.z * dt;
      shard.mesh.setRotationFromEuler(shard.rotEuler);

      // Gentle scale-down during final 0.8s before despawn
      const rem = shard.maxLife - shard.life;
      if (rem < 0.8) {
        const s = Math.max(0.05, rem / 0.8);
        shard.mesh.scale.multiplyScalar(0.92 + 0.08 * s);
      }
    }
  }

  clearDebris(): void {
    for (const s of this.activeShards) {
      this.debrisGroup.remove(s.mesh);
    }
    this.activeShards.length = 0;
  }

  resetAll(): void {
    this.clearDebris();
    for (const prop of this.props) prop.reset();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearDebris();
    this.scene.remove(this.debrisGroup);
    for (const g of this.shardGeometries) g.dispose();
    this.fallbackShardGeo.dispose();
  }
}
