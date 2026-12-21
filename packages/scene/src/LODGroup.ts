import { Vector3 } from '@aether3d/math';
import type { Camera } from './Camera.js';
import { Group, type SceneNode } from './SceneNode.js';

export interface LODLevel {
  readonly distance: number;
  readonly object: SceneNode;
}

/**
 * Runtime hierarchical distance-based Level-of-Detail node.
 * Automatically toggles child visibility based on distance to the active camera,
 * preventing abrupt popping with optional hysteresis.
 */
export class LODGroup extends Group {
  readonly isLODGroup = true;
  readonly levels: LODLevel[] = [];
  autoUpdate = true;
  private currentIndex = -1;
  private readonly tmpNodePos = new Vector3();
  private readonly tmpCamPos = new Vector3();

  get activeLevelIndex(): number {
    return this.currentIndex;
  }

  addLevel(object: SceneNode, distance = 0): this {
    if (!Number.isFinite(distance) || distance < 0) {
      throw new RangeError('LODGroup level distance must be finite and non-negative.');
    }
    this.add(object);
    this.levels.push({ distance, object });
    this.levels.sort((a, b) => a.distance - b.distance);
    if (this.currentIndex < 0) {
      this.currentIndex = 0;
    }
    this.applyVisibility();
    return this;
  }

  updateLod(cameraOrPos: Camera | Vector3, hysteresisRatio = 0.08): number {
    if (this.levels.length === 0) return -1;
    if (cameraOrPos instanceof Vector3) {
      this.tmpCamPos.copy(cameraOrPos);
    } else {
      const ce = cameraOrPos.worldMatrix.elements;
      this.tmpCamPos.set(ce[12] ?? 0, ce[13] ?? 0, ce[14] ?? 0);
    }
    const we = this.worldMatrix.elements;
    this.tmpNodePos.set(we[12] ?? this.position.x, we[13] ?? this.position.y, we[14] ?? this.position.z);
    const dist = this.tmpNodePos.distanceTo(this.tmpCamPos);

    let chosen = 0;
    for (let i = 0; i < this.levels.length; i++) {
      const threshold = this.levels[i]!.distance;
      const effectiveThreshold =
        i === this.currentIndex
          ? threshold * (1 - Math.max(0, Math.min(0.45, hysteresisRatio)))
          : threshold;
      if (dist >= effectiveThreshold) {
        chosen = i;
      } else {
        break;
      }
    }

    if (chosen !== this.currentIndex) {
      this.currentIndex = chosen;
    }
    this.applyVisibility();
    return this.currentIndex;
  }

  private applyVisibility(): void {
    for (let i = 0; i < this.levels.length; i++) {
      this.levels[i]!.object.visible = i === this.currentIndex;
    }
  }
}
