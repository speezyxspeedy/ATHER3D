import { Euler, Vector3, clamp } from '@aether3d/math';
import type { Camera } from '@aether3d/scene';

export interface FirstPersonControlsOptions {
  moveSpeed?: number;
  lookSpeed?: number;
  maxPitch?: number;
}

export interface FirstPersonSurface {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
}

export class FirstPersonControls {
  moveSpeed: number;
  lookSpeed: number;
  maxPitch: number;
  yaw = 0;
  pitch = 0;

  private readonly keys = new Set<string>();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private disposed = false;

  private readonly onKeyDown = (event: unknown): void => {
    const code = (event as { code?: string }).code;
    if (code) this.keys.add(code);
  };

  private readonly onKeyUp = (event: unknown): void => {
    const code = (event as { code?: string }).code;
    if (code) this.keys.delete(code);
  };

  private readonly onPointerDown = (event: unknown): void => {
    const e = event as { clientX?: number; clientY?: number };
    this.dragging = true;
    this.lastX = e.clientX ?? 0;
    this.lastY = e.clientY ?? 0;
  };

  private readonly onPointerMove = (event: unknown): void => {
    const e = event as { movementX?: number; movementY?: number; clientX?: number; clientY?: number };
    if (!this.dragging && e.movementX === undefined) return;
    const dx = e.movementX ?? (e.clientX ?? 0) - this.lastX;
    const dy = e.movementY ?? (e.clientY ?? 0) - this.lastY;
    this.lastX = e.clientX ?? this.lastX;
    this.lastY = e.clientY ?? this.lastY;
    this.rotate(-dx * this.lookSpeed, -dy * this.lookSpeed);
  };

  private readonly onPointerUp = (): void => {
    this.dragging = false;
  };

  constructor(
    readonly camera: Camera,
    private readonly domElement?: FirstPersonSurface,
    options: FirstPersonControlsOptions = {},
  ) {
    this.moveSpeed = options.moveSpeed ?? 6;
    this.lookSpeed = options.lookSpeed ?? 0.0025;
    this.maxPitch = options.maxPitch ?? Math.PI * 0.49;

    if (domElement) {
      domElement.addEventListener('pointerdown', this.onPointerDown);
      domElement.addEventListener('pointermove', this.onPointerMove);
      domElement.addEventListener('pointerup', this.onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown);
      window.addEventListener('keyup', this.onKeyUp);
    }
  }

  rotate(deltaYaw: number, deltaPitch: number): void {
    this.yaw += deltaYaw;
    this.pitch = clamp(this.pitch + deltaPitch, -this.maxPitch, this.maxPitch);
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.rotation.setFromEuler(this.euler);
  }

  move(forwardAmount: number, rightAmount: number, deltaSeconds: number): void {
    this.forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();
    const step = this.moveSpeed * deltaSeconds;
    this.camera.position.x += this.forward.x * forwardAmount * step + this.right.x * rightAmount * step;
    this.camera.position.z += this.forward.z * forwardAmount * step + this.right.z * rightAmount * step;
  }

  update(deltaSeconds: number): void {
    if (this.disposed) throw new Error('Cannot update disposed FirstPersonControls.');
    let forwardInput = 0;
    let rightInput = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forwardInput += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forwardInput -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rightInput += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rightInput -= 1;
    if (forwardInput !== 0 || rightInput !== 0) {
      this.move(forwardInput, rightInput, deltaSeconds);
    }
    this.euler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.rotation.setFromEuler(this.euler);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.keys.clear();
    if (this.domElement) {
      this.domElement.removeEventListener('pointerdown', this.onPointerDown);
      this.domElement.removeEventListener('pointermove', this.onPointerMove);
      this.domElement.removeEventListener('pointerup', this.onPointerUp);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown);
      window.removeEventListener('keyup', this.onKeyUp);
    }
  }
}
