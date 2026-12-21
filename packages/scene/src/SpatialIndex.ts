import { Box3, type Ray, Vector3 } from '@aether3d/math';
import { Mesh } from './Mesh.js';
import type { Scene } from './Scene.js';

export interface SpatialEntry<T> {
  readonly bounds: Box3;
  readonly center: Vector3;
  readonly item: T;
}

interface BVHNode<T> {
  readonly bounds: Box3;
  readonly left: BVHNode<T> | null;
  readonly right: BVHNode<T> | null;
  readonly items: readonly SpatialEntry<T>[];
}

/**
 * Recursive AABB Bounding Volume Hierarchy accelerating spatial ray queries and
 * region intersection lookups without linear O(N) scene scans.
 */
export class BVHTree<T> {
  private readonly root: BVHNode<T> | null;
  readonly size: number;

  constructor(entries: readonly SpatialEntry<T>[], maxLeafSize = 4) {
    this.size = entries.length;
    this.root = entries.length > 0 ? this.build([...entries], Math.max(1, maxLeafSize), 0) : null;
  }

  static fromScene(scene: Scene): BVHTree<Mesh> {
    scene.updateWorldMatrix();
    const entries: SpatialEntry<Mesh>[] = [];
    scene.traverse((node) => {
      if (!(node instanceof Mesh) || !node.visible || node.geometry.disposed) return;
      const geo = node.geometry;
      if (geo.boundsDirty) geo.computeBoundingBox();
      const box = new Box3();
      const e = node.worldMatrix.elements;
      const min = geo.boundingBox.min;
      const max = geo.boundingBox.max;
      // Conservative transformed AABB using all 8 corners
      const tmp = new Vector3();
      for (let mask = 0; mask < 8; mask++) {
        const lx = mask & 1 ? max.x : min.x;
        const ly = mask & 2 ? max.y : min.y;
        const lz = mask & 4 ? max.z : min.z;
        tmp.set(
          (e[0] ?? 1) * lx + (e[4] ?? 0) * ly + (e[8] ?? 0) * lz + (e[12] ?? 0),
          (e[1] ?? 0) * lx + (e[5] ?? 1) * ly + (e[9] ?? 0) * lz + (e[13] ?? 0),
          (e[2] ?? 0) * lx + (e[6] ?? 0) * ly + (e[10] ?? 1) * lz + (e[14] ?? 0),
        );
        box.expandByPoint(tmp);
      }
      entries.push({ bounds: box, center: box.getCenter(), item: node });
    });
    return new BVHTree<Mesh>(entries);
  }

  queryRay(ray: Ray): T[] {
    const out: T[] = [];
    if (!this.root) return out;
    const hitPoint = new Vector3();
    const stack: BVHNode<T>[] = [this.root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (!ray.intersectBox(node.bounds, hitPoint)) continue;
      if (node.items.length > 0) {
        for (const entry of node.items) {
          if (ray.intersectBox(entry.bounds, hitPoint)) {
            out.push(entry.item);
          }
        }
      } else {
        if (node.left) stack.push(node.left);
        if (node.right) stack.push(node.right);
      }
    }
    return out;
  }

  queryBox(query: Box3): T[] {
    const out: T[] = [];
    if (!this.root) return out;
    const stack: BVHNode<T>[] = [this.root];
    while (stack.length > 0) {
      const node = stack.pop()!;
      if (!node.bounds.intersectsBox(query)) continue;
      if (node.items.length > 0) {
        for (const entry of node.items) {
          if (entry.bounds.intersectsBox(query)) {
            out.push(entry.item);
          }
        }
      } else {
        if (node.left) stack.push(node.left);
        if (node.right) stack.push(node.right);
      }
    }
    return out;
  }

  private build(entries: SpatialEntry<T>[], maxLeaf: number, depth: number): BVHNode<T> {
    const bounds = new Box3();
    for (const item of entries) {
      bounds.expandByPoint(item.bounds.min);
      bounds.expandByPoint(item.bounds.max);
    }
    if (entries.length <= maxLeaf || depth >= 20) {
      return { bounds, left: null, right: null, items: entries };
    }
    const spanX = bounds.max.x - bounds.min.x;
    const spanY = bounds.max.y - bounds.min.y;
    const spanZ = bounds.max.z - bounds.min.z;
    const axis = spanX >= spanY && spanX >= spanZ ? 'x' : spanY >= spanZ ? 'y' : 'z';
    entries.sort((a, b) => a.center[axis] - b.center[axis]);
    const mid = Math.floor(entries.length / 2);
    return {
      bounds,
      left: this.build(entries.slice(0, mid), maxLeaf, depth + 1),
      right: this.build(entries.slice(mid), maxLeaf, depth + 1),
      items: [],
    };
  }
}
