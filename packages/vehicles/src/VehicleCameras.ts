import { PerspectiveCamera } from '@aether3d/scene';
import { Vector3, clamp, lerp } from '@aether3d/math';
import type { VehicleSpec } from './VehicleCatalog.js';
import type { VehicleSimulationState } from './VehicleDynamics.js';

export type CameraMode =
  | 'chase'
  | 'hood'
  | 'bumper'
  | 'cockpit'
  | 'wheel'
  | 'cinematic'
  | 'replay';

export const CAMERA_MODE_ORDER: readonly CameraMode[] = [
  'chase',
  'hood',
  'bumper',
  'cockpit',
  'wheel',
  'cinematic',
  'replay',
];

export interface ReplayFrame {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
}

export class VehicleCameraController {
  mode: CameraMode = 'chase';
  baseFov = 62;
  shakeIntensity = 0;

  private readonly smoothPos = new Vector3();
  private readonly replayBuffer: ReplayFrame[] = [];
  private readonly maxReplayFrames = 360;
  private replayReadIdx = 0;

  cycleMode(): CameraMode {
    const idx = CAMERA_MODE_ORDER.indexOf(this.mode);
    const next = CAMERA_MODE_ORDER[(idx + 1) % CAMERA_MODE_ORDER.length]!;
    this.mode = next;
    if (next === 'replay' && this.replayBuffer.length > 0) {
      this.replayReadIdx = 0;
    }
    return next;
  }

  addImpactShake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, this.shakeIntensity + amount);
  }

  reset(x: number, z: number, yaw: number): void {
    const backX = -Math.sin(yaw);
    const backZ = -Math.cos(yaw);
    this.smoothPos.set(x + backX * 8.5, 3.8, z + backZ * 8.5);
    this.shakeIntensity = 0;
    this.replayBuffer.length = 0;
    this.replayReadIdx = 0;
  }

  recordReplay(sim: VehicleSimulationState): void {
    if (this.replayBuffer.length >= this.maxReplayFrames) {
      this.replayBuffer.shift();
    }
    this.replayBuffer.push({
      x: sim.x,
      y: sim.y,
      z: sim.z,
      yaw: sim.yaw,
      speedMs: sim.speedMs,
    });
  }

  update(
    camera: PerspectiveCamera,
    sim: VehicleSimulationState,
    spec: VehicleSpec,
    dt: number,
    elapsedSec: number,
    usingNitro: boolean,
  ): void {
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.5);
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity;

    const fwdX = Math.sin(sim.yaw);
    const fwdZ = Math.cos(sim.yaw);
    const rightX = Math.cos(sim.yaw);
    const rightZ = -Math.sin(sim.yaw);

    const speedNorm = clamp(sim.speedMs / 48, 0, 1);
    const targetFov =
      this.mode === 'cockpit'
        ? 72 + speedNorm * 8
        : this.baseFov + speedNorm * 16 + (usingNitro ? 5 : 0);

    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = lerp(camera.fov, targetFov, clamp(dt * 6, 0, 1));
      camera.updateProjectionMatrix();
    }

    let desiredX = sim.x;
    let desiredY = 3.5;
    let desiredZ = sim.z;
    let lookX = sim.x + fwdX * 6;
    let lookY = 1.1;
    let lookZ = sim.z + fwdZ * 6;
    let snap = false;

    switch (this.mode) {
      case 'chase': {
        const dist = 7.8 + speedNorm * 2.2;
        desiredX = sim.x - fwdX * dist;
        desiredY = 3.2 + speedNorm * 0.65;
        desiredZ = sim.z - fwdZ * dist;
        lookX = sim.x + fwdX * 5;
        lookY = 1.15;
        lookZ = sim.z + fwdZ * 5;
        break;
      }
      case 'hood': {
        desiredX = sim.x + fwdX * (spec.lengthM * 0.12);
        desiredY = spec.heightM * 0.92 + sim.bodyPitchRad * 1.2;
        desiredZ = sim.z + fwdZ * (spec.lengthM * 0.12);
        lookX = sim.x + fwdX * 18;
        lookY = spec.heightM * 0.8;
        lookZ = sim.z + fwdZ * 18;
        snap = true;
        break;
      }
      case 'bumper': {
        desiredX = sim.x + fwdX * (spec.lengthM * 0.52);
        desiredY = 0.58;
        desiredZ = sim.z + fwdZ * (spec.lengthM * 0.52);
        lookX = sim.x + fwdX * 22;
        lookY = 0.62;
        lookZ = sim.z + fwdZ * 22;
        snap = true;
        break;
      }
      case 'cockpit': {
        const seatOffset = -spec.widthM * 0.21;
        desiredX = sim.x + rightX * seatOffset - fwdX * 0.12;
        desiredY = spec.heightM * 0.86;
        desiredZ = sim.z + rightZ * seatOffset - fwdZ * 0.12;
        lookX = sim.x + rightX * seatOffset + fwdX * 20;
        lookY = spec.heightM * 0.8;
        lookZ = sim.z + rightZ * seatOffset + fwdZ * 20;
        snap = true;
        break;
      }
      case 'wheel': {
        desiredX = sim.x - rightX * (spec.trackWidthM * 0.72) - fwdX * 0.9;
        desiredY = 0.68;
        desiredZ = sim.z - rightZ * (spec.trackWidthM * 0.72) - fwdZ * 0.9;
        lookX = sim.x + fwdX * 4;
        lookY = 0.45;
        lookZ = sim.z + fwdZ * 4;
        snap = true;
        break;
      }
      case 'cinematic': {
        const orbit = elapsedSec * 0.45;
        desiredX = sim.x + Math.cos(orbit) * 8.5;
        desiredY = 2.8 + Math.sin(elapsedSec * 0.7) * 0.7;
        desiredZ = sim.z + Math.sin(orbit) * 8.5;
        lookX = sim.x;
        lookY = 0.9;
        lookZ = sim.z;
        break;
      }
      case 'replay': {
        const frame = this.replayBuffer[this.replayReadIdx] ?? {
          x: sim.x,
          y: sim.y,
          z: sim.z,
          yaw: sim.yaw,
          speedMs: sim.speedMs,
        };
        if (this.replayBuffer.length > 0) {
          this.replayReadIdx = (this.replayReadIdx + 1) % this.replayBuffer.length;
        }
        desiredX = frame.x - Math.sin(frame.yaw) * 10 + 3;
        desiredY = 4.4;
        desiredZ = frame.z - Math.cos(frame.yaw) * 10;
        lookX = frame.x;
        lookY = 1.0;
        lookZ = frame.z;
        break;
      }
    }

    if (snap) {
      this.smoothPos.set(desiredX + shakeX * 0.3, desiredY + shakeY * 0.3, desiredZ);
    } else {
      const alpha = clamp(dt * 8.5, 0, 1);
      this.smoothPos.x = lerp(this.smoothPos.x, desiredX + shakeX, alpha);
      this.smoothPos.y = lerp(this.smoothPos.y, desiredY + shakeY, alpha);
      this.smoothPos.z = lerp(this.smoothPos.z, desiredZ, alpha);
    }

    // Clamp above ground
    this.smoothPos.y = Math.max(0.35, this.smoothPos.y);
    camera.position.copy(this.smoothPos);
    camera.lookAt(new Vector3(lookX, lookY, lookZ));
  }
}
