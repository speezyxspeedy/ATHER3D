import { Vector3, clamp, lerp } from '@aether3d/math';
import { Scene, type SceneNode } from '@aether3d/scene';
import { EditorHistory, type EditorCommand } from './EditorSession.js';

export type WorldAuthoringToolKind =
  | 'orbit_inspect'
  | 'sculpt_raise'
  | 'sculpt_lower'
  | 'sculpt_flatten'
  | 'sculpt_smooth'
  | 'paint_flora'
  | 'place_landmark';

export interface TerrainHeightmapTarget {
  readonly columns: number;
  readonly rows: number;
  readonly data: Float32Array;
}

/**
 * Undoable terrain sculpt brushstroke command operating on any Heightmap-compatible target.
 */
export class TerrainSculptCommand implements EditorCommand {
  readonly label: string;
  private beforeData: Float32Array | null = null;
  private afterData: Float32Array | null = null;

  constructor(
    private readonly target: TerrainHeightmapTarget,
    private readonly worldWidth: number,
    private readonly worldDepth: number,
    private readonly centerX: number,
    private readonly centerZ: number,
    private readonly radius: number,
    private readonly strength: number,
    private readonly mode: 'raise' | 'lower' | 'flatten' | 'smooth',
    private readonly onModified?: () => void,
  ) {
    this.label = `Sculpt (${mode}) at (${centerX.toFixed(1)}, ${centerZ.toFixed(1)})`;
  }

  execute(): void {
    if (!this.beforeData) {
      this.beforeData = new Float32Array(this.target.data);
      const { columns, rows, data } = this.target;
      const safeRad = Math.max(0.5, this.radius);

      // Compute reference height for flatten
      const u = clamp(this.centerX / this.worldWidth + 0.5, 0, 1);
      const v = clamp(this.centerZ / this.worldDepth + 0.5, 0, 1);
      const refC = Math.round(u * (columns - 1));
      const refR = Math.round(v * (rows - 1));
      const refHeight = data[refR * columns + refC] ?? 0;

      for (let z = 0; z < rows; z++) {
        const wz = (z / (rows - 1) - 0.5) * this.worldDepth;
        for (let x = 0; x < columns; x++) {
          const wx = (x / (columns - 1) - 0.5) * this.worldWidth;
          const dist = Math.hypot(wx - this.centerX, wz - this.centerZ);
          if (dist > safeRad) continue;
          const t = clamp(dist / safeRad, 0, 1);
          const falloff = 1 - t * t * (3 - 2 * t);
          const idx = z * columns + x;
          if (this.mode === 'raise') {
            data[idx] = (data[idx] ?? 0) + this.strength * falloff;
          } else if (this.mode === 'lower') {
            data[idx] = (data[idx] ?? 0) - Math.abs(this.strength) * falloff;
          } else if (this.mode === 'flatten') {
            data[idx] = lerp(data[idx] ?? 0, refHeight, clamp(falloff * Math.abs(this.strength) * 0.5, 0, 1));
          } else {
            const left = data[z * columns + Math.max(0, x - 1)] ?? 0;
            const right = data[z * columns + Math.min(columns - 1, x + 1)] ?? 0;
            const down = data[Math.max(0, z - 1) * columns + x] ?? 0;
            const up = data[Math.min(rows - 1, z + 1) * columns + x] ?? 0;
            data[idx] = lerp(data[idx] ?? 0, (left + right + down + up) * 0.25, falloff * 0.6);
          }
        }
      }
      this.afterData = new Float32Array(data);
    } else if (this.afterData) {
      this.target.data.set(this.afterData);
    }
    this.onModified?.();
  }

  undo(): void {
    if (!this.beforeData) return;
    this.target.data.set(this.beforeData);
    this.onModified?.();
  }
}

/**
 * Undoable node placement command attaching an authored prop/landmark into a parent/Scene.
 */
export class PlaceWorldAssetCommand implements EditorCommand {
  readonly label: string;
  constructor(
    private readonly parent: Scene | SceneNode,
    private readonly assetNode: SceneNode,
    private readonly x: number,
    private readonly y: number,
    private readonly z: number,
    private readonly rotY = 0,
  ) {
    this.label = `Place ${assetNode.name || 'Asset'} at (${x.toFixed(1)}, ${z.toFixed(1)})`;
  }

  execute(): void {
    this.assetNode.position.set(this.x, this.y, this.z);
    this.assetNode.rotation.setFromAxisAngle(new Vector3(0, 1, 0), this.rotY);
    this.parent.add(this.assetNode);
  }

  undo(): void {
    this.parent.remove(this.assetNode);
  }
}

export interface WorldAuthoringSnapshot {
  readonly activeTool: WorldAuthoringToolKind;
  readonly brushRadius: number;
  readonly brushStrength: number;
  readonly activeStyleId: string;
  readonly activeSeason: string;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/**
 * High-level interactive authoring state managing terrain brushes, asset placement,
 * undo/redo history, and serialized preset snapshots.
 */
export class StylizedWorldAuthoringSession {
  readonly history = new EditorHistory();
  activeTool: WorldAuthoringToolKind = 'orbit_inspect';
  brushRadius = 8.0;
  brushStrength = 0.85;
  activeStyleId = 'stylized_japanese_landscape';
  activeSeason = 'spring_sakura';

  applyTerrainStroke(
    target: TerrainHeightmapTarget,
    worldWidth: number,
    worldDepth: number,
    worldX: number,
    worldZ: number,
    onModified?: () => void,
  ): boolean {
    const mode =
      this.activeTool === 'sculpt_raise'
        ? 'raise'
        : this.activeTool === 'sculpt_lower'
          ? 'lower'
          : this.activeTool === 'sculpt_flatten'
            ? 'flatten'
            : this.activeTool === 'sculpt_smooth'
              ? 'smooth'
              : null;
    if (!mode) return false;

    this.history.execute(
      new TerrainSculptCommand(
        target,
        worldWidth,
        worldDepth,
        worldX,
        worldZ,
        this.brushRadius,
        this.brushStrength,
        mode,
        onModified,
      ),
    );
    return true;
  }

  placeAsset(
    parent: Scene | SceneNode,
    node: SceneNode,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ): void {
    this.history.execute(new PlaceWorldAssetCommand(parent, node, x, y, z, rotY));
  }

  undo(): boolean {
    return this.history.undo() !== null;
  }

  redo(): boolean {
    return this.history.redo() !== null;
  }

  getSnapshot(): WorldAuthoringSnapshot {
    return {
      activeTool: this.activeTool,
      brushRadius: this.brushRadius,
      brushStrength: this.brushStrength,
      activeStyleId: this.activeStyleId,
      activeSeason: this.activeSeason,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
    };
  }
}
