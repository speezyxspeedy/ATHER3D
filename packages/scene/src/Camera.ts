import { Matrix4, Vector3 } from '@aether3d/math';
import { SceneNode } from './SceneNode.js';

export abstract class Camera extends SceneNode {
  readonly projectionMatrix = new Matrix4();
  aspect = 1;
  abstract updateProjectionMatrix(): this;

  getViewMatrix(target = new Matrix4()): Matrix4 {
    this.updateWorldMatrix(false);
    return target.copy(this.worldMatrix).invert();
  }
}

export class PerspectiveCamera extends Camera {
  constructor(
    public fov = 60,
    aspect = 1,
    public near = 0.1,
    public far = 1000,
  ) {
    super();
    this.aspect = aspect;
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix(): this {
    this.projectionMatrix.makePerspective(this.fov * Math.PI / 180, this.aspect, this.near, this.far);
    return this;
  }
}

export class OrthographicCamera extends Camera {
  constructor(
    public left = -1,
    public right = 1,
    public top = 1,
    public bottom = -1,
    public near = 0.1,
    public far = 1000,
  ) {
    super();
    this.updateProjectionMatrix();
  }

  updateProjectionMatrix(): this {
    this.projectionMatrix.makeOrthographic(this.left, this.right, this.top, this.bottom, this.near, this.far);
    return this;
  }
}

export function orientCamera(camera: Camera, target: Vector3): Camera {
  camera.lookAt(target);
  return camera;
}
