import { Vector3 } from '@aether3d/math';
import type { EditorCommand, EditorHistory } from './EditorSession.js';

export type ModelingInteractionMode = 'object' | 'edit' | 'sculpt' | 'uv' | 'nodes';
export type EditSubElementMode = 'vertex' | 'edge' | 'face';
export type ViewportShadingMode = 'solid' | 'wireframe' | 'xray' | 'material' | 'normals';
export type ViewportCameraPreset = 'perspective' | 'orthographic_front' | 'orthographic_top' | 'orthographic_right';
export type TransformPivotMode = 'median' | 'active_element' | 'world_origin' | 'cursor_3d';

export interface ProportionalEditState {
  enabled: boolean;
  radius: number;
  falloff: 'smooth' | 'linear' | 'sharp';
}

export interface EditableTopologyTarget {
  vertices: Vector3[];
  faces: Array<{ vertices: number[] }>;
}

/**
 * Snapshot-backed undoable command executing any EditableMesh modeling operation cleanly.
 */
export class EditableMeshMutationCommand implements EditorCommand {
  readonly label: string;
  private readonly prevVerts: Vector3[];
  private readonly prevFaces: Array<{ vertices: number[] }>;
  private nextVerts: Vector3[] | null = null;
  private nextFaces: Array<{ vertices: number[] }> | null = null;

  constructor(
    readonly target: EditableTopologyTarget,
    label: string,
    private readonly mutator: (mesh: EditableTopologyTarget) => void,
  ) {
    this.label = label;
    this.prevVerts = target.vertices.map((v) => v.clone());
    this.prevFaces = target.faces.map((f) => ({ vertices: [...f.vertices] }));
  }

  execute(): void {
    if (!this.nextVerts || !this.nextFaces) {
      this.mutator(this.target);
      this.nextVerts = this.target.vertices.map((v) => v.clone());
      this.nextFaces = this.target.faces.map((f) => ({ vertices: [...f.vertices] }));
    } else {
      this.applySnapshot(this.nextVerts, this.nextFaces);
    }
  }

  undo(): void {
    this.applySnapshot(this.prevVerts, this.prevFaces);
  }

  private applySnapshot(verts: readonly Vector3[], faces: ReadonlyArray<{ vertices: number[] }>): void {
    this.target.vertices.length = 0;
    for (const v of verts) this.target.vertices.push(v.clone());
    this.target.faces.length = 0;
    for (const f of faces) this.target.faces.push({ vertices: [...f.vertices] });
  }
}

/**
 * Stateful 3D Modeling Workspace Controller tracking Object/Edit/Sculpt/UV/Node modes,
 * vertex/edge/face multi-selection, snapping, pivot point, shading overlays, and undoable ops.
 */
export class ModelingWorkspaceSession {
  interactionMode: ModelingInteractionMode = 'object';
  elementMode: EditSubElementMode = 'face';
  viewShading: ViewportShadingMode = 'material';
  viewportCamera: ViewportCameraPreset = 'perspective';
  pivotMode: TransformPivotMode = 'median';
  showTopologyOverlay = false;
  showNormalVectors = false;
  cursor3D = new Vector3();

  readonly selectedVertices = new Set<number>();
  readonly selectedEdges = new Set<string>();
  readonly selectedFaces = new Set<number>();
  readonly proportional: ProportionalEditState = {
    enabled: false,
    radius: 0.75,
    falloff: 'smooth',
  };
  readonly keyShortcuts: Record<string, string> = {
    Tab: 'toggle_edit_mode',
    KeyE: 'extrude',
    KeyI: 'inset',
    KeyB: 'bevel',
    KeyG: 'grab',
    KeyR: 'rotate',
    KeyS: 'scale',
    KeyO: 'toggle_proportional',
    KeyZ: 'cycle_view_shading',
  };

  setInteractionMode(mode: ModelingInteractionMode): void {
    this.interactionMode = mode;
  }

  selectVertices(indices: readonly number[], additive = false): void {
    if (!additive) this.selectedVertices.clear();
    for (const i of indices) this.selectedVertices.add(i);
  }

  selectFaces(indices: readonly number[], additive = false): void {
    if (!additive) this.selectedFaces.clear();
    for (const i of indices) this.selectedFaces.add(i);
  }

  selectEdge(a: number, b: number, additive = false): void {
    if (!additive) this.selectedEdges.clear();
    const k = a < b ? `${a}:${b}` : `${b}:${a}`;
    this.selectedEdges.add(k);
  }

  computeActivePivot(target: EditableTopologyTarget): Vector3 {
    if (this.pivotMode === 'world_origin') return new Vector3(0, 0, 0);
    if (this.pivotMode === 'cursor_3d') return this.cursor3D.clone();

    const pts: Vector3[] = [];
    if (this.elementMode === 'vertex' && this.selectedVertices.size > 0) {
      for (const vi of this.selectedVertices) {
        const v = target.vertices[vi];
        if (v) pts.push(v);
      }
    } else if (this.elementMode === 'face' && this.selectedFaces.size > 0) {
      for (const fi of this.selectedFaces) {
        const f = target.faces[fi];
        if (f) {
          for (const vi of f.vertices) {
            const v = target.vertices[vi];
            if (v) pts.push(v);
          }
        }
      }
    }
    if (pts.length === 0) {
      for (const v of target.vertices) pts.push(v);
    }
    if (pts.length === 0) return new Vector3();
    if (this.pivotMode === 'active_element') return pts[pts.length - 1]!.clone();

    const avg = new Vector3();
    for (const p of pts) avg.add(p);
    return avg.divideScalar(pts.length);
  }

  executeEdit(history: EditorHistory, target: EditableTopologyTarget, label: string, op: (m: EditableTopologyTarget) => void): void {
    history.execute(new EditableMeshMutationCommand(target, label, op));
  }

  getMeshTelemetry(target: EditableTopologyTarget): {
    vertices: number;
    faces: number;
    ngons: number;
    selectedCount: number;
  } {
    let ngons = 0;
    for (const f of target.faces) {
      if (f.vertices.length > 4) ngons++;
    }
    const selectedCount =
      this.elementMode === 'vertex'
        ? this.selectedVertices.size
        : this.elementMode === 'edge'
          ? this.selectedEdges.size
          : this.selectedFaces.size;
    return {
      vertices: target.vertices.length,
      faces: target.faces.length,
      ngons,
      selectedCount,
    };
  }
}
