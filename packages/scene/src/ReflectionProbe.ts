import type { TextureUploadSource2D } from '@aether3d/materials';
import { Vector3 } from '@aether3d/math';
import { SceneNode } from './SceneNode.js';
import type { Scene } from './Scene.js';

export interface ReflectionProbeOptions {
  readonly environmentMap?: TextureUploadSource2D | null;
  readonly intensity?: number;
  readonly influenceRadius?: number;
  readonly boxExtents?: readonly [number, number, number];
  readonly priority?: number;
  readonly enabled?: boolean;
}

/**
 * Spatial IBL reflection probe node enabling localized HDR/prefiltered environment
 * overrides across indoor interiors, metallic alcoves, tunnels, or shrines.
 */
export class ReflectionProbe extends SceneNode {
  environmentMap: TextureUploadSource2D | null;
  intensity: number;
  influenceRadius: number;
  readonly boxExtents: Vector3;
  priority: number;
  enabled: boolean;

  constructor(options: ReflectionProbeOptions = {}) {
    super();
    this.environmentMap = options.environmentMap ?? null;
    this.intensity = Math.max(0, options.intensity ?? 1.0);
    this.influenceRadius = Math.max(1, options.influenceRadius ?? 28);
    const ext = options.boxExtents ?? [24, 16, 24];
    this.boxExtents = new Vector3(ext[0], ext[1], ext[2]);
    this.priority = options.priority ?? 0;
    this.enabled = options.enabled ?? true;
  }

  containsWorldPoint(x: number, y: number, z: number): number {
    this.updateWorldMatrix(false);
    const px = this.worldMatrix.elements[12] ?? this.position.x;
    const py = this.worldMatrix.elements[13] ?? this.position.y;
    const pz = this.worldMatrix.elements[14] ?? this.position.z;
    const dx = Math.abs(x - px);
    const dy = Math.abs(y - py);
    const dz = Math.abs(z - pz);
    if (dx > this.boxExtents.x || dy > this.boxExtents.y || dz > this.boxExtents.z) {
      return 0;
    }
    const dist = Math.hypot(x - px, y - py, z - pz);
    if (dist >= this.influenceRadius) return 0;
    return Math.max(0, 1 - dist / this.influenceRadius);
  }
}

export function findBestReflectionProbe(
  scene: Scene,
  worldX: number,
  worldY: number,
  worldZ: number,
): ReflectionProbe | null {
  let best: ReflectionProbe | null = null;
  let bestScore = -1;
  scene.traverse((node) => {
    if (!(node instanceof ReflectionProbe) || !node.visible || !node.enabled || !node.environmentMap) {
      return;
    }
    if (node.environmentMap.disposed) return;
    const w = node.containsWorldPoint(worldX, worldY, worldZ);
    if (w <= 0) return;
    const score = node.priority * 100 + w;
    if (score > bestScore) {
      bestScore = score;
      best = node;
    }
  });
  return best;
}
