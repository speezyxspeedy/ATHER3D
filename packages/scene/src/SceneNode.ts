import { Euler, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { EventEmitter } from '@aether3d/core';

interface NodeEvents {
  added: [parent: SceneNode];
  removed: [parent: SceneNode];
  disposed: [];
}

export class SceneNode {
  readonly position = new Vector3();
  readonly rotation = new Quaternion();
  readonly scale = new Vector3(1, 1, 1);
  readonly localMatrix = new Matrix4();
  readonly worldMatrix = new Matrix4();
  readonly events = new EventEmitter<NodeEvents>();
  private readonly childNodes: SceneNode[] = [];
  parent: SceneNode | null = null;
  visible = true;
  layers = 1;
  name = '';
  private disposed = false;

  get children(): readonly SceneNode[] { return this.childNodes; }

  add(...nodes: SceneNode[]): this {
    this.assertActive();
    for (const node of nodes) {
      if (node === this) throw new Error('A scene node cannot parent itself.');
      for (let ancestor: SceneNode | null = this; ancestor; ancestor = ancestor.parent) {
        if (ancestor === node) throw new Error('Adding this node would create a scene graph cycle.');
      }
      if (node.disposed) throw new Error('A disposed scene node cannot be attached.');
      node.parent?.remove(node);
      node.parent = this;
      this.childNodes.push(node);
      node.events.emit('added', this);
    }
    return this;
  }

  remove(node: SceneNode): this {
    const index = this.childNodes.indexOf(node);
    if (index < 0) return this;
    this.childNodes.splice(index, 1);
    node.parent = null;
    node.events.emit('removed', this);
    return this;
  }

  setRotationFromEuler(euler: Euler): this {
    this.rotation.setFromEuler(euler);
    return this;
  }

  lookAt(target: Vector3, up = new Vector3(0, 1, 0)): this {
    const z = this.position.clone().sub(target).normalize();
    if (z.lengthSquared() === 0) z.z = 1;
    const x = up.clone().cross(z).normalize();
    if (x.lengthSquared() === 0) {
      z.x += 1e-6;
      z.normalize();
      x.copy(up).cross(z).normalize();
    }
    const y = z.clone().cross(x);
    const rotationMatrix = new Matrix4();
    const e = rotationMatrix.elements;
    e[0] = x.x; e[1] = x.y; e[2] = x.z;
    e[4] = y.x; e[5] = y.y; e[6] = y.z;
    e[8] = z.x; e[9] = z.y; e[10] = z.z;
    this.rotation.setFromRotationMatrix(rotationMatrix);
    return this;
  }

  updateWorldMatrix(updateChildren = true): this {
    this.localMatrix.compose(this.position, this.rotation, this.scale);
    if (this.parent) this.worldMatrix.multiplyMatrices(this.parent.worldMatrix, this.localMatrix);
    else this.worldMatrix.copy(this.localMatrix);
    if (updateChildren) for (const child of this.childNodes) child.updateWorldMatrix(true);
    return this;
  }

  traverse(visitor: (node: SceneNode) => void): void {
    visitor(this);
    for (const child of this.childNodes) child.traverse(visitor);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.parent?.remove(this);
    for (const child of [...this.childNodes]) child.dispose();
    this.childNodes.length = 0;
    this.events.emit('disposed');
    this.events.removeAllListeners();
  }

  get isDisposed(): boolean { return this.disposed; }

  private assertActive(): void {
    if (this.disposed) throw new Error('This scene node has been disposed.');
  }
}

export class Group extends SceneNode {}
