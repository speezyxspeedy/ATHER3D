import { Mesh, SceneNode } from '@aether3d/scene';
import type { PrefabDefinition, PrefabOverrides, PrefabRegistry } from './PrefabRegistry.js';

export interface PrefabInstanceRecord {
  readonly instanceId: string;
  readonly prefabId: string;
  readonly node: SceneNode;
  readonly overrides: PrefabOverrides;
}

/**
 * Tracks instantiated prefab handles and safely propagates prototype changes across
 * active scene instances without overwriting explicit per-instance property overrides.
 */
export class PrefabInstanceTracker {
  private readonly records: PrefabInstanceRecord[] = [];
  private nextId = 1;

  constructor(private readonly registry: PrefabRegistry) {}

  spawn(prefabId: string, overrides: PrefabOverrides = {}): PrefabInstanceRecord {
    const node = this.registry.instantiate(prefabId, overrides);
    const rec: PrefabInstanceRecord = {
      instanceId: `pinst_${this.nextId++}`,
      prefabId,
      node,
      overrides: { ...overrides },
    };
    this.records.push(rec);
    return rec;
  }

  propagateColorAndVisibility(prefabId: string, patch: { colorHex?: number; visible?: boolean }): number {
    let updated = 0;
    for (const rec of this.records) {
      if (rec.node.isDisposed || rec.prefabId !== prefabId) continue;
      if (patch.visible !== undefined && rec.overrides.visible === undefined) {
        rec.node.visible = patch.visible;
      }
      if (patch.colorHex !== undefined && rec.overrides.color === undefined && rec.node instanceof Mesh) {
        rec.node.material.color.setHex(patch.colorHex);
      }
      updated++;
    }
    return updated;
  }

  collectDependencyIds(prefabId: string, out = new Set<string>()): Set<string> {
    if (out.has(prefabId)) return out;
    out.add(prefabId);
    const resolved: PrefabDefinition = this.registry.resolve(prefabId);
    for (const child of resolved.children ?? []) {
      this.collectDependencyIds(child.prefabId, out);
    }
    return out;
  }

  get instanceCount(): number {
    return this.records.filter((r) => !r.node.isDisposed).length;
  }
}
