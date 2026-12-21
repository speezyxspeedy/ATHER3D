import { Vector3, clamp, lerp } from '@aether3d/math';
import type { Camera, SceneNode } from '@aether3d/scene';

export interface ArcRotateCameraOptions {
  alpha?: number;
  beta?: number;
  radius?: number;
  target?: Vector3;
  inertia?: number;
  lowerRadiusLimit?: number;
  upperRadiusLimit?: number;
  lowerBetaLimit?: number;
  upperBetaLimit?: number;
  angularSensibility?: number;
  wheelPrecision?: number;
}

/**
 * Babylon.js-style spherical orbital camera controller (`alpha`, `beta`, `radius`, `target`)
 * with damped inertia and optional pointer/wheel DOM binding.
 */
export class ArcRotateCameraController {
  alpha: number;
  beta: number;
  radius: number;
  readonly target: Vector3;
  inertia: number;
  lowerRadiusLimit: number;
  upperRadiusLimit: number;
  lowerBetaLimit: number;
  upperBetaLimit: number;
  angularSensibility: number;
  wheelPrecision: number;

  private inertialAlphaOffset = 0;
  private inertialBetaOffset = 0;
  private inertialRadiusOffset = 0;
  private element: HTMLElement | null = null;
  private pointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0 || this.pointerId !== null) return;
    this.pointerId = event.pointerId;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.element?.setPointerCapture(event.pointerId);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    const dx = event.clientX - this.lastX;
    const dy = event.clientY - this.lastY;
    this.lastX = event.clientX;
    this.lastY = event.clientY;
    this.inertialAlphaOffset -= dx / this.angularSensibility;
    this.inertialBetaOffset -= dy / this.angularSensibility;
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.pointerId) return;
    if (this.element?.hasPointerCapture(event.pointerId)) {
      this.element.releasePointerCapture(event.pointerId);
    }
    this.pointerId = null;
  };

  private readonly onWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.inertialRadiusOffset += (event.deltaY * 0.01) / Math.max(this.wheelPrecision, 0.01);
  };

  constructor(
    readonly camera: Camera,
    options: ArcRotateCameraOptions = {},
  ) {
    this.alpha = options.alpha ?? Math.PI * 0.35;
    this.beta = options.beta ?? Math.PI * 0.38;
    this.radius = options.radius ?? 6.0;
    this.target = options.target ? options.target.clone() : new Vector3(0, 1, 0);
    this.inertia = clamp(options.inertia ?? 0.88, 0, 0.99);
    this.lowerRadiusLimit = options.lowerRadiusLimit ?? 1.0;
    this.upperRadiusLimit = options.upperRadiusLimit ?? 120;
    this.lowerBetaLimit = options.lowerBetaLimit ?? 0.08;
    this.upperBetaLimit = options.upperBetaLimit ?? Math.PI - 0.08;
    this.angularSensibility = Math.max(10, options.angularSensibility ?? 240);
    this.wheelPrecision = options.wheelPrecision ?? 1.0;
    this.applyTransform();
  }

  attachControl(element: HTMLElement): this {
    this.detachControl();
    this.element = element;
    element.addEventListener('pointerdown', this.onPointerDown);
    element.addEventListener('pointermove', this.onPointerMove);
    element.addEventListener('pointerup', this.onPointerUp);
    element.addEventListener('pointercancel', this.onPointerUp);
    element.addEventListener('wheel', this.onWheel, { passive: false });
    return this;
  }

  detachControl(): void {
    if (!this.element) return;
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    this.element.removeEventListener('pointermove', this.onPointerMove);
    this.element.removeEventListener('pointerup', this.onPointerUp);
    this.element.removeEventListener('pointercancel', this.onPointerUp);
    this.element.removeEventListener('wheel', this.onWheel);
    this.element = null;
    this.pointerId = null;
  }

  setTarget(target: Vector3): this {
    this.target.copy(target);
    this.applyTransform();
    return this;
  }

  spinTo(alpha: number, beta: number, radius = this.radius): this {
    this.alpha = alpha;
    this.beta = clamp(beta, this.lowerBetaLimit, this.upperBetaLimit);
    this.radius = clamp(radius, this.lowerRadiusLimit, this.upperRadiusLimit);
    this.inertialAlphaOffset = 0;
    this.inertialBetaOffset = 0;
    this.inertialRadiusOffset = 0;
    this.applyTransform();
    return this;
  }

  update(deltaSeconds = 1 / 60): void {
    this.alpha += this.inertialAlphaOffset;
    this.beta = clamp(this.beta + this.inertialBetaOffset, this.lowerBetaLimit, this.upperBetaLimit);
    this.radius = clamp(this.radius + this.inertialRadiusOffset, this.lowerRadiusLimit, this.upperRadiusLimit);

    const decay = Math.pow(this.inertia, Math.max(0.1, deltaSeconds * 60));
    this.inertialAlphaOffset *= decay;
    this.inertialBetaOffset *= decay;
    this.inertialRadiusOffset *= decay;
    if (Math.abs(this.inertialAlphaOffset) < 1e-6) this.inertialAlphaOffset = 0;
    if (Math.abs(this.inertialBetaOffset) < 1e-6) this.inertialBetaOffset = 0;
    if (Math.abs(this.inertialRadiusOffset) < 1e-6) this.inertialRadiusOffset = 0;

    this.applyTransform();
  }

  private applyTransform(): void {
    const sinBeta = Math.sin(this.beta);
    const x = this.target.x + this.radius * sinBeta * Math.cos(this.alpha);
    const y = this.target.y + this.radius * Math.cos(this.beta);
    const z = this.target.z + this.radius * sinBeta * Math.sin(this.alpha);
    this.camera.position.set(x, y, z);
    this.camera.lookAt(this.target);
  }
}

export interface FollowCameraOptions {
  radius?: number;
  heightOffset?: number;
  rotationOffset?: number;
  cameraAcceleration?: number;
  maxCameraSpeed?: number;
}

/**
 * Babylon.js-style smoothly damped third-person FollowCamera for characters and vehicles.
 */
export class FollowCameraController {
  radius: number;
  heightOffset: number;
  rotationOffset: number;
  cameraAcceleration: number;
  maxCameraSpeed: number;
  lockedTarget: SceneNode | null;
  private readonly targetLook = new Vector3();

  constructor(
    readonly camera: Camera,
    lockedTarget: SceneNode | null = null,
    options: FollowCameraOptions = {},
  ) {
    this.lockedTarget = lockedTarget;
    this.radius = options.radius ?? 7.0;
    this.heightOffset = options.heightOffset ?? 2.4;
    this.rotationOffset = options.rotationOffset ?? 0;
    this.cameraAcceleration = options.cameraAcceleration ?? 0.08;
    this.maxCameraSpeed = options.maxCameraSpeed ?? 25;
  }

  update(deltaSeconds = 1 / 60): void {
    const target = this.lockedTarget;
    if (!target) return;

    const q = target.rotation;
    // Extract forward vector from target quaternion (local +Z)
    const fwdX = 2 * (q.x * q.z + q.w * q.y);
    const fwdZ = 1 - 2 * (q.x * q.x + q.y * q.y);
    const yaw = Math.atan2(fwdX, fwdZ) + this.rotationOffset;

    const desiredX = target.position.x - Math.sin(yaw) * this.radius;
    const desiredY = target.position.y + this.heightOffset;
    const desiredZ = target.position.z - Math.cos(yaw) * this.radius;

    const dx = desiredX - this.camera.position.x;
    const dy = desiredY - this.camera.position.y;
    const dz = desiredZ - this.camera.position.z;
    const blend = clamp(deltaSeconds * 60 * this.cameraAcceleration, 0.02, 1);

    const stepDist = Math.hypot(dx * blend, dy * blend, dz * blend);
    const maxStep = this.maxCameraSpeed * Math.max(0.001, deltaSeconds);
    const scale = stepDist > maxStep && stepDist > 1e-6 ? maxStep / stepDist : 1;

    this.camera.position.set(
      this.camera.position.x + dx * blend * scale,
      this.camera.position.y + dy * blend * scale,
      this.camera.position.z + dz * blend * scale,
    );

    this.targetLook.set(
      lerp(this.targetLook.x, target.position.x, clamp(deltaSeconds * 10, 0.1, 1)),
      lerp(this.targetLook.y, target.position.y + 1.0, clamp(deltaSeconds * 10, 0.1, 1)),
      lerp(this.targetLook.z, target.position.z, clamp(deltaSeconds * 10, 0.1, 1)),
    );
    this.camera.lookAt(this.targetLook);
  }
}
