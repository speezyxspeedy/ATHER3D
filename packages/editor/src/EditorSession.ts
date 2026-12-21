import { EventEmitter } from '@aether3d/core';
import { Quaternion, Vector3 } from '@aether3d/math';
import { Profiler } from '@aether3d/profiler';
import { Scene, SceneNode } from '@aether3d/scene';
import { deserializeScene, serializeScene } from '@aether3d/serialization';

export interface EditorCommand {
  readonly label: string;
  execute(): void;
  undo(): void;
}

export class EditorHistory {
  private readonly undoStack: EditorCommand[] = [];
  private readonly redoStack: EditorCommand[] = [];

  constructor(readonly maxEntries = 200) {
    if (!Number.isInteger(maxEntries) || maxEntries < 1) {
      throw new RangeError('EditorHistory maxEntries must be a positive integer.');
    }
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  execute(command: EditorCommand): void {
    command.execute();
    this.undoStack.push(command);
    if (this.undoStack.length > this.maxEntries) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo(): EditorCommand | null {
    const command = this.undoStack.pop();
    if (!command) return null;
    command.undo();
    this.redoStack.push(command);
    return command;
  }

  redo(): EditorCommand | null {
    const command = this.redoStack.pop();
    if (!command) return null;
    command.execute();
    this.undoStack.push(command);
    return command;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}

export class AddNodeCommand implements EditorCommand {
  readonly label: string;

  constructor(
    private readonly parent: SceneNode,
    private readonly node: SceneNode,
  ) {
    this.label = `Add ${node.name || 'Node'}`;
  }

  execute(): void {
    this.parent.add(this.node);
  }

  undo(): void {
    this.parent.remove(this.node);
  }
}

export class RemoveNodeCommand implements EditorCommand {
  readonly label: string;

  constructor(
    private readonly parent: SceneNode,
    private readonly node: SceneNode,
  ) {
    this.label = `Remove ${node.name || 'Node'}`;
  }

  execute(): void {
    this.parent.remove(this.node);
  }

  undo(): void {
    this.parent.add(this.node);
  }
}

export interface TransformSnapshot {
  position?: Vector3;
  rotation?: Quaternion;
  scale?: Vector3;
}

export class SetTransformCommand implements EditorCommand {
  readonly label = 'Transform Node';
  private readonly prevPos: Vector3;
  private readonly prevRot: Quaternion;
  private readonly prevScale: Vector3;
  private readonly nextPos: Vector3;
  private readonly nextRot: Quaternion;
  private readonly nextScale: Vector3;

  constructor(
    private readonly node: SceneNode,
    next: TransformSnapshot,
  ) {
    this.prevPos = node.position.clone();
    this.prevRot = node.rotation.clone();
    this.prevScale = node.scale.clone();
    this.nextPos = (next.position ?? node.position).clone();
    this.nextRot = (next.rotation ?? node.rotation).clone();
    this.nextScale = (next.scale ?? node.scale).clone();
  }

  execute(): void {
    this.node.position.copy(this.nextPos);
    this.node.rotation.copy(this.nextRot);
    this.node.scale.copy(this.nextScale);
    this.node.updateWorldMatrix();
  }

  undo(): void {
    this.node.position.copy(this.prevPos);
    this.node.rotation.copy(this.prevRot);
    this.node.scale.copy(this.prevScale);
    this.node.updateWorldMatrix();
  }
}

export type EditorMode = 'edit' | 'play' | 'paused';

interface EditorEvents {
  selectionChanged: [selection: readonly SceneNode[]];
  modeChanged: [mode: EditorMode];
  sceneReplaced: [scene: Scene];
}

export class EditorSession {
  readonly history = new EditorHistory();
  readonly profiler = new Profiler();
  readonly events = new EventEmitter<EditorEvents>();
  private authoringScene: Scene;
  private runtimeScene: Scene | null = null;
  private readonly selected = new Set<SceneNode>();
  private currentMode: EditorMode = 'edit';

  constructor(initialScene = new Scene()) {
    this.authoringScene = initialScene;
  }

  get mode(): EditorMode {
    return this.currentMode;
  }

  get scene(): Scene {
    return this.authoringScene;
  }

  get activeScene(): Scene {
    return this.runtimeScene ?? this.authoringScene;
  }

  get selection(): readonly SceneNode[] {
    return [...this.selected];
  }

  select(node: SceneNode | null, additive = false): void {
    if (!additive) this.selected.clear();
    if (node) this.selected.add(node);
    this.events.emit('selectionChanged', this.selection);
  }

  execute(command: EditorCommand): void {
    if (this.currentMode !== 'edit') {
      throw new Error('Cannot execute authoring commands while in play mode.');
    }
    command && this.history.execute(command);
  }

  play(): Scene {
    if (this.currentMode === 'play') return this.activeScene;
    if (this.currentMode === 'paused') {
      this.currentMode = 'play';
      this.events.emit('modeChanged', this.currentMode);
      return this.activeScene;
    }
    const snapshot = serializeScene(this.authoringScene);
    this.runtimeScene = deserializeScene(snapshot);
    this.currentMode = 'play';
    this.events.emit('modeChanged', this.currentMode);
    return this.runtimeScene;
  }

  pause(): void {
    if (this.currentMode !== 'play') return;
    this.currentMode = 'paused';
    this.events.emit('modeChanged', this.currentMode);
  }

  stop(): void {
    if (this.currentMode === 'edit') return;
    this.runtimeScene?.dispose();
    this.runtimeScene = null;
    this.currentMode = 'edit';
    this.events.emit('modeChanged', this.currentMode);
  }

  saveSceneJson(): string {
    return JSON.stringify(serializeScene(this.authoringScene), null, 2);
  }

  loadSceneJson(json: string): Scene {
    this.stop();
    this.history.clear();
    this.selected.clear();
    this.authoringScene = deserializeScene(json);
    this.events.emit('selectionChanged', []);
    this.events.emit('sceneReplaced', this.authoringScene);
    return this.authoringScene;
  }
}
