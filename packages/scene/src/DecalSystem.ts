import type { BufferGeometry } from '@aether3d/geometry';
import type { Material } from '@aether3d/materials';
import { Euler, Vector3 } from '@aether3d/math';
import { Mesh } from './Mesh.js';
import type { Scene } from './Scene.js';

export interface SurfaceDecalSystemOptions {
  maxDecals?: number;
  defaultOffset?: number;
}

export interface SpawnSurfaceDecalOptions {
  geometry: BufferGeometry;
  material: Material;
  point: Vector3;
  normal: Vector3;
  rayDirection?: Vector3;
  scale?: number;
  offset?: number;
  rollRadians?: number;
}

/**
 * Reusable FIFO pooled surface-projected decal manager for bullet craters, blast scorches,
 * tire skids, blood splatters, and impact wear aligned to world-space surface normals.
 */
export class SurfaceDecalSystem {
  readonly maxDecals: number;
  readonly defaultOffset: number;
  private readonly scene: Scene;
  private readonly pool: Mesh[] = [];
  private cursor = 0;
  private disposed = false;

  constructor(scene: Scene, options: SurfaceDecalSystemOptions = {}) {
    this.scene = scene;
    this.maxDecals = Math.max(1, Math.floor(options.maxDecals ?? 48));
    this.defaultOffset = Math.max(0.0005, options.defaultOffset ?? 0.008);
  }

  get count(): number {
    let active = 0;
    for (const m of this.pool) {
      if (m.visible) active++;
    }
    return active;
  }

  spawnDecal(options: SpawnSurfaceDecalOptions): Mesh {
    if (this.disposed) throw new Error('Cannot spawn decals on a disposed SurfaceDecalSystem.');

    let decal: Mesh;
    if (this.pool.length < this.maxDecals) {
      decal = new Mesh(options.geometry, options.material);
      decal.castShadow = false;
      decal.receiveShadow = true;
      this.scene.add(decal);
      this.pool.push(decal);
    } else {
      decal = this.pool[this.cursor % this.pool.length]!;
      decal.geometry = options.geometry;
      decal.material = options.material;
    }
    this.cursor = (this.cursor + 1) % this.maxDecals;

    const n = options.normal.clone().normalize();
    if (options.rayDirection && n.dot(options.rayDirection) > 0) {
      n.negate();
    }
    const offset = options.offset ?? this.defaultOffset;
    const scale = Math.max(0.05, options.scale ?? 1);
    decal.scale.set(scale, scale, 1);
    decal.position.set(
      options.point.x + n.x * offset,
      options.point.y + n.y * offset,
      options.point.z + n.z * offset,
    );

    const lookTarget = new Vector3(
      options.point.x + n.x * 2,
      options.point.y + n.y * 2,
      options.point.z + n.z * 2,
    );
    decal.lookAt(lookTarget);

    if (options.rollRadians !== undefined && options.rollRadians !== 0) {
      // Optional surface roll applied neatly on horizontal ground decals
      if (Math.abs(n.y) > 0.92) {
        decal.setRotationFromEuler(
          new Euler(n.y > 0 ? -Math.PI / 2 : Math.PI / 2, options.rollRadians, 0),
        );
      }
    }

    decal.visible = true;
    return decal;
  }

  clear(): void {
    for (const m of this.pool) {
      m.visible = false;
    }
    this.cursor = 0;
  }

  dispose(): void {
    if (this.disposed) return;
    for (const m of this.pool) {
      this.scene.remove(m);
    }
    this.pool.length = 0;
    this.disposed = true;
  }
}
