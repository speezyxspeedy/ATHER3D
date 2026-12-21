import { Quaternion, Vector3, clamp } from '@aether3d/math';
import { Mesh, Scene, SceneNode } from '@aether3d/scene';
import type { EditorCommand } from './EditorSession.js';

/**
 * Multi-selection tracker with primary active target and change callbacks.
 */
export class SelectionManager {
  private readonly selected = new Set<SceneNode>();
  private primaryNode: SceneNode | null = null;
  private readonly listeners = new Set<(nodes: readonly SceneNode[]) => void>();

  selectSingle(node: SceneNode): void {
    this.selected.clear();
    this.selected.add(node);
    this.primaryNode = node;
    this.notify();
  }

  toggleSelection(node: SceneNode): void {
    if (this.selected.has(node)) {
      this.selected.delete(node);
      if (this.primaryNode === node) {
        this.primaryNode = this.selected.values().next().value ?? null;
      }
    } else {
      this.selected.add(node);
      this.primaryNode = node;
    }
    this.notify();
  }

  clear(): void {
    this.selected.clear();
    this.primaryNode = null;
    this.notify();
  }

  get primary(): SceneNode | null {
    return this.primaryNode;
  }

  get nodes(): readonly SceneNode[] {
    return [...this.selected];
  }

  onChange(cb: (nodes: readonly SceneNode[]) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify(): void {
    const snapshot = this.nodes;
    for (const cb of this.listeners) cb(snapshot);
  }
}

export type GizmoAxis = 'x' | 'y' | 'z' | 'uniform';

/**
 * Functional 3D Transform Gizmo Solver computing snapped world-space translations,
 * axis rotations, and scale deltas directly from pointer/world drag displacements.
 */
export class TransformGizmoSolver {
  translateSnap = 0; // meters, 0 = smooth
  rotateSnapDeg = 0; // degrees, 0 = smooth
  scaleSnap = 0;

  applyTranslationDrag(node: SceneNode, axis: GizmoAxis, worldDelta: Vector3): Vector3 {
    const out = node.position.clone();
    if (axis === 'x' || axis === 'uniform') out.x += worldDelta.x;
    if (axis === 'y' || axis === 'uniform') out.y += worldDelta.y;
    if (axis === 'z' || axis === 'uniform') out.z += worldDelta.z;
    if (this.translateSnap > 0) {
      out.x = Math.round(out.x / this.translateSnap) * this.translateSnap;
      out.y = Math.round(out.y / this.translateSnap) * this.translateSnap;
      out.z = Math.round(out.z / this.translateSnap) * this.translateSnap;
    }
    node.position.copy(out);
    node.updateWorldMatrix(true);
    return out;
  }

  applyRotationDrag(node: SceneNode, axis: Exclude<GizmoAxis, 'uniform'>, deltaRad: number): Quaternion {
    let rad = deltaRad;
    if (this.rotateSnapDeg > 0) {
      const snapRad = (this.rotateSnapDeg * Math.PI) / 180;
      rad = Math.round(rad / snapRad) * snapRad;
    }
    const axisVec = axis === 'x' ? new Vector3(1, 0, 0) : axis === 'y' ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1);
    const deltaQ = new Quaternion().setFromAxisAngle(axisVec, rad);
    node.rotation.multiplyQuaternions(deltaQ, node.rotation).normalize();
    node.updateWorldMatrix(true);
    return node.rotation.clone();
  }

  applyScaleDrag(node: SceneNode, axis: GizmoAxis, scaleFactor: number): Vector3 {
    const safeF = clamp(scaleFactor, 0.05, 10);
    if (axis === 'uniform') {
      node.scale.multiplyScalar(safeF);
    } else {
      node.scale[axis] = Math.max(0.05, node.scale[axis] * safeF);
    }
    if (this.scaleSnap > 0) {
      node.scale.x = Math.max(0.05, Math.round(node.scale.x / this.scaleSnap) * this.scaleSnap);
      node.scale.y = Math.max(0.05, Math.round(node.scale.y / this.scaleSnap) * this.scaleSnap);
      node.scale.z = Math.max(0.05, Math.round(node.scale.z / this.scaleSnap) * this.scaleSnap);
    }
    node.updateWorldMatrix(true);
    return node.scale.clone();
  }
}

/**
 * Places a node onto an arbitrary terrain/surface height sampler for editor drag-and-drop placement.
 */
export function placeAssetOnSurface(
  scene: Scene,
  node: SceneNode,
  worldX: number,
  worldZ: number,
  heightSampler: (x: number, z: number) => number,
  yOffset = 0,
): void {
  const y = heightSampler(worldX, worldZ) + yOffset;
  node.position.set(worldX, y, worldZ);
  if (!node.parent) scene.add(node);
  node.updateWorldMatrix(true);
}

/**
 * Undoable editor command for mutating mesh material hex color cleanly.
 */
export class SetMaterialColorCommand implements EditorCommand {
  readonly label: string;
  private readonly prevHex: number;

  constructor(private readonly mesh: Mesh, private readonly nextHex: number) {
    this.label = `Set Material Color (${mesh.name || 'Mesh'})`;
    const c = mesh.material.color;
    this.prevHex =
      (Math.round(clamp(c.r, 0, 1) * 255) << 16) |
      (Math.round(clamp(c.g, 0, 1) * 255) << 8) |
      Math.round(clamp(c.b, 0, 1) * 255);
  }

  execute(): void {
    this.mesh.material.color.setHex(this.nextHex);
  }

  undo(): void {
    this.mesh.material.color.setHex(this.prevHex);
  }
}
