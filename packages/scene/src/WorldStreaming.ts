import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import { Group, type SceneNode } from './SceneNode.js';
import type { Camera } from './Camera.js';
import { LODGroup } from './LODGroup.js';

export interface StreamingCellFactory<T> {
  loadCell(cx: number, cz: number, cellSize: number): T;
  unloadCell?(cx: number, cz: number, data: T): void;
  estimateBytes?(data: T): number;
}

export interface StreamingCellEntry<T> {
  readonly key: string;
  readonly cx: number;
  readonly cz: number;
  readonly bytes: number;
  readonly data: T;
  lastTouchedFrame: number;
}

export interface WorldStreamingStats {
  readonly activeCells: number;
  readonly queuedLoads: number;
  readonly totalBytes: number;
  readonly loadsExecuted: number;
  readonly unloadsExecuted: number;
  readonly originShifts: number;
}

/**
 * Floating-origin shift controller maintaining high-precision local coordinates
 * relative to an accumulated 64-bit world offset for massive multi-kilometer scenes.
 */
export class FloatingOriginController {
  readonly worldOffset = new Vector3();
  shiftCount = 0;

  constructor(readonly thresholdMeters = 1024) {
    if (!Number.isFinite(thresholdMeters) || thresholdMeters < 16) {
      throw new RangeError('FloatingOriginController thresholdMeters must be >= 16.');
    }
  }

  /**
   * Shifts all managed root nodes inversely when camera local offset exceeds thresholdMeters.
   */
  update(cameraPosition: Vector3, roots: readonly SceneNode[]): Vector3 | null {
    const distXZ = Math.hypot(cameraPosition.x, cameraPosition.z);
    if (distXZ < this.thresholdMeters) return null;

    const shiftX = Math.trunc(cameraPosition.x / (this.thresholdMeters * 0.5)) * (this.thresholdMeters * 0.5);
    const shiftZ = Math.trunc(cameraPosition.z / (this.thresholdMeters * 0.5)) * (this.thresholdMeters * 0.5);
    if (Math.abs(shiftX) < 1 && Math.abs(shiftZ) < 1) return null;

    this.worldOffset.x += shiftX;
    this.worldOffset.z += shiftZ;
    for (const root of roots) {
      root.position.x -= shiftX;
      root.position.z -= shiftZ;
    }
    cameraPosition.x -= shiftX;
    cameraPosition.z -= shiftZ;
    this.shiftCount++;
    return new Vector3(shiftX, 0, shiftZ);
  }

  toWorldPosition(localPos: Vector3, out = new Vector3()): Vector3 {
    return out.copy(localPos).add(this.worldOffset);
  }
}

export interface WorldStreamingOptions {
  readonly cellSize?: number;
  readonly loadRadius?: number;
  readonly unloadRadius?: number;
  readonly maxLoadsPerFrame?: number;
  readonly maxResidentBytes?: number;
}

/**
 * Spatial cell-based open-world streaming scheduler prioritizing camera proximity and
 * view forward direction while enforcing per-frame load budgets and LRU memory limits.
 */
export class WorldStreamingManager<T> {
  readonly cellSize: number;
  readonly loadRadius: number;
  readonly unloadRadius: number;
  readonly maxLoadsPerFrame: number;
  readonly maxResidentBytes: number;
  private readonly loaded = new Map<string, StreamingCellEntry<T>>();
  private frameCounter = 0;
  private loadsExecuted = 0;
  private unloadsExecuted = 0;
  private queuedLoads = 0;

  constructor(
    private readonly factory: StreamingCellFactory<T>,
    options: WorldStreamingOptions = {},
  ) {
    this.cellSize = Math.max(8, options.cellSize ?? 64);
    this.loadRadius = Math.max(1, Math.round(options.loadRadius ?? 2));
    this.unloadRadius = Math.max(this.loadRadius + 1, Math.round(options.unloadRadius ?? this.loadRadius + 1));
    this.maxLoadsPerFrame = Math.max(1, Math.round(options.maxLoadsPerFrame ?? 2));
    this.maxResidentBytes = Math.max(1024 * 1024, options.maxResidentBytes ?? 64 * 1024 * 1024);
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  getCell(cx: number, cz: number): StreamingCellEntry<T> | undefined {
    return this.loaded.get(this.cellKey(cx, cz));
  }

  getLoadedCells(): readonly StreamingCellEntry<T>[] {
    return [...this.loaded.values()];
  }

  update(cameraPos: Vector3, cameraForward?: Vector3): void {
    this.frameCounter++;
    const camCx = Math.floor(cameraPos.x / this.cellSize + 0.5);
    const camCz = Math.floor(cameraPos.z / this.cellSize + 0.5);

    const candidates: Array<{ cx: number; cz: number; key: string; priority: number }> = [];
    for (let dz = -this.loadRadius; dz <= this.loadRadius; dz++) {
      for (let dx = -this.loadRadius; dx <= this.loadRadius; dx++) {
        if (dx * dx + dz * dz > this.loadRadius * this.loadRadius + 0.5) continue;
        const cx = camCx + dx;
        const cz = camCz + dz;
        const key = this.cellKey(cx, cz);
        const existing = this.loaded.get(key);
        if (existing) {
          existing.lastTouchedFrame = this.frameCounter;
          continue;
        }
        let priority = dx * dx + dz * dz;
        if (cameraForward) {
          const dot = dx * cameraForward.x + dz * cameraForward.z;
          priority -= dot * 0.75; // Prioritize cells ahead of view frustum
        }
        candidates.push({ cx, cz, key, priority });
      }
    }

    candidates.sort((a, b) => a.priority - b.priority);
    this.queuedLoads = candidates.length;

    const toLoad = Math.min(this.maxLoadsPerFrame, candidates.length);
    for (let i = 0; i < toLoad; i++) {
      const c = candidates[i]!;
      const data = this.factory.loadCell(c.cx, c.cz, this.cellSize);
      const bytes = Math.max(1024, this.factory.estimateBytes?.(data) ?? 256 * 1024);
      this.loaded.set(c.key, {
        key: c.key,
        cx: c.cx,
        cz: c.cz,
        bytes,
        data,
        lastTouchedFrame: this.frameCounter,
      });
      this.loadsExecuted++;
      this.queuedLoads--;
    }

    // Distance unload
    const maxDistSq = this.unloadRadius * this.unloadRadius + 0.5;
    for (const [key, entry] of [...this.loaded.entries()]) {
      const dx = entry.cx - camCx;
      const dz = entry.cz - camCz;
      if (dx * dx + dz * dz > maxDistSq) {
        this.factory.unloadCell?.(entry.cx, entry.cz, entry.data);
        this.loaded.delete(key);
        this.unloadsExecuted++;
      }
    }

    // Memory-aware LRU eviction if exceeding budget
    let totalBytes = this.computeTotalBytes();
    if (totalBytes > this.maxResidentBytes) {
      const byAge = [...this.loaded.values()].sort((a, b) => a.lastTouchedFrame - b.lastTouchedFrame);
      for (const old of byAge) {
        if (totalBytes <= this.maxResidentBytes) break;
        if (old.lastTouchedFrame === this.frameCounter) continue;
        this.factory.unloadCell?.(old.cx, old.cz, old.data);
        this.loaded.delete(old.key);
        totalBytes -= old.bytes;
        this.unloadsExecuted++;
      }
    }
  }

  private computeTotalBytes(): number {
    let total = 0;
    for (const entry of this.loaded.values()) total += entry.bytes;
    return total;
  }

  getStats(originShifts = 0): WorldStreamingStats {
    return {
      activeCells: this.loaded.size,
      queuedLoads: this.queuedLoads,
      totalBytes: this.computeTotalBytes(),
      loadsExecuted: this.loadsExecuted,
      unloadsExecuted: this.unloadsExecuted,
      originShifts,
    };
  }

  dispose(): void {
    for (const entry of this.loaded.values()) {
      this.factory.unloadCell?.(entry.cx, entry.cz, entry.data);
    }
    this.loaded.clear();
  }
}

/**
 * Generates cross-plane / multi-angle billboard impostor card geometry for distant LOD clusters.
 */
export function createImpostorCardGeometry(width = 2.4, height = 3.6, crossed = true): BufferGeometry {
  const planes = crossed ? 2 : 1;
  const positions = new Float32Array(planes * 4 * 3);
  const uvs = new Float32Array(planes * 4 * 2);
  const indices: number[] = [];
  const hw = width * 0.5;

  for (let p = 0; p < planes; p++) {
    const vOff = p * 4;
    const pOff = vOff * 3;
    const uOff = vOff * 2;
    if (p === 0) {
      positions.set([-hw, 0, 0, hw, 0, 0, hw, height, 0, -hw, height, 0], pOff);
    } else {
      positions.set([0, 0, -hw, 0, 0, hw, 0, height, hw, 0, height, -hw], pOff);
    }
    uvs.set([0, 0, 1, 0, 1, 1, 0, 1], uOff);
    indices.push(vOff, vOff + 1, vOff + 2, vOff, vOff + 2, vOff + 3);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex(new Uint16Array(indices));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Hierarchical LOD cluster toggling a detailed children container vs single proxy impostor/merged node.
 */
export class HierarchicalLODCluster extends Group {
  readonly detailedRoot = new Group();
  readonly hlod = new LODGroup();
  readonly proxyRoot = new Group();

  constructor(hlodSwitchDistance = 90) {
    super();
    this.hlod.addLevel(this.detailedRoot, 0);
    this.hlod.addLevel(this.proxyRoot, Math.max(5, hlodSwitchDistance));
    this.add(this.hlod);
  }

  update(cameraOrPos: Camera | Vector3): number {
    return this.hlod.updateLod(cameraOrPos, 0.08);
  }
}
