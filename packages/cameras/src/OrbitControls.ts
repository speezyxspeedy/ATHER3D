import { Vector3 } from '@aether3d/math';
import { Camera } from '@aether3d/scene';

export interface OrbitControlsOptions {
  minDistance?: number;
  maxDistance?: number;
  minPolarAngle?: number;
  maxPolarAngle?: number;
  rotateSpeed?: number;
  zoomSpeed?: number;
}

export class OrbitControls {
  readonly target = new Vector3();
  enabled = true;
  private readonly minDistance: number;
  private readonly maxDistance: number;
  private readonly minPolarAngle: number;
  private readonly maxPolarAngle: number;
  private readonly rotateSpeed: number;
  private readonly zoomSpeed: number;
  private theta: number;
  private phi: number;
  private radius: number;
  private pointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;
  private previousTouchAction = '';
  private element: HTMLElement | null = null;

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.enabled || event.button !== 0 || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.element?.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (!this.enabled || event.pointerId !== this.pointerId || !this.element) return;
    const height = Math.max(this.element.clientHeight, 1);
    this.theta -= (2 * Math.PI * (event.clientX - this.lastX) / height) * this.rotateSpeed;
    this.phi -= (2 * Math.PI * (event.clientY - this.lastY) / height) * this.rotateSpeed;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.update();
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    if (this.element?.hasPointerCapture(event.pointerId)) this.element.releasePointerCapture(event.pointerId);
    this.pointerId = null;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (!this.enabled) return;
    event.preventDefault();
    this.radius *= Math.exp(event.deltaY * 0.001 * this.zoomSpeed);
    this.update();
  };

  constructor(
    readonly camera: Camera,
    element: HTMLElement,
    options: OrbitControlsOptions = {},
  ) {
    this.minDistance = options.minDistance ?? 0.1;
    this.maxDistance = options.maxDistance ?? 1000;
    this.minPolarAngle = options.minPolarAngle ?? 0.001;
    this.maxPolarAngle = options.maxPolarAngle ?? Math.PI - 0.001;
    this.rotateSpeed = options.rotateSpeed ?? 1;
    this.zoomSpeed = options.zoomSpeed ?? 1;
    if (![this.minDistance, this.maxDistance, this.minPolarAngle, this.maxPolarAngle, this.rotateSpeed, this.zoomSpeed]
      .every(Number.isFinite) || this.minDistance <= 0 || this.maxDistance < this.minDistance ||
      this.minPolarAngle < 0 || this.maxPolarAngle > Math.PI || this.maxPolarAngle < this.minPolarAngle ||
      this.rotateSpeed < 0 || this.zoomSpeed < 0) {
      throw new RangeError('Orbit control limits and speeds are invalid.');
    }
    if (camera.parent) {
      camera.parent.updateWorldMatrix(true);
      if (!isIdentity(camera.parent.worldMatrix.elements)) {
        throw new Error('OrbitControls currently require a camera whose parent has an identity world transform.');
      }
    }
    const offset = camera.position.clone().sub(this.target);
    this.radius = Math.max(offset.length(), this.minDistance);
    this.theta = Math.atan2(offset.x, offset.z);
    this.phi = Math.acos(Math.max(-1, Math.min(1, offset.y / this.radius)));
    this.connect(element);
    this.update();
  }

  update(): this {
    if (this.camera.isDisposed) throw new Error('Cannot update controls for a disposed camera.');
    this.radius = Math.max(this.minDistance, Math.min(this.maxDistance, this.radius));
    this.phi = Math.max(this.minPolarAngle, Math.min(this.maxPolarAngle, this.phi));
    const sinPhiRadius = Math.sin(this.phi) * this.radius;
    this.camera.position.set(
      this.target.x + sinPhiRadius * Math.sin(this.theta),
      this.target.y + Math.cos(this.phi) * this.radius,
      this.target.z + sinPhiRadius * Math.cos(this.theta),
    );
    this.camera.lookAt(this.target);
    return this;
  }

  dispose(): void {
    this.disconnect();
  }

  private connect(element: HTMLElement): void {
    if (this.element) this.disconnect();
    this.element = element;
    this.previousTouchAction = element.style.touchAction;
    element.style.touchAction = 'none';
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
  }

  private disconnect(): void {
    if (!this.element) return;
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    this.element.removeEventListener('wheel', this.onWheel);
    this.element.style.touchAction = this.previousTouchAction;
    this.element = null;
    this.pointerId = null;
  }
}

function isIdentity(matrix: ArrayLike<number>): boolean {
  for (let i = 0; i < 16; i++) {
    const expected = i % 5 === 0 ? 1 : 0;
    if (Math.abs(matrix[i]! - expected) > 1e-8) return false;
  }
  return true;
}
