import { Quaternion, Vector3, clamp, lerp } from '@aether3d/math';
import { PerspectiveCamera } from '@aether3d/scene';

export type CinematicRigMode =
  | 'first_person'
  | 'third_person'
  | 'over_shoulder'
  | 'vehicle'
  | 'cinematic';

export interface CameraLensConfig {
  focalLengthMm: number; // e.g. 24, 35, 50, 85mm -> maps cleanly to vertical FOV on 36x24mm sensor
  apertureFStop: number; // f/1.4 .. f/22
  focusDistance: number; // meters -> feeds DepthOfFieldPass
  shakeIntensity: number;
}

export function focalLengthToVerticalFovDeg(focalLengthMm: number, sensorHeightMm = 24): number {
  const safeF = clamp(focalLengthMm, 10, 300);
  return (2 * Math.atan(sensorHeightMm / (2 * safeF)) * 180) / Math.PI;
}

/**
 * Smooth Catmull-Rom 3D Camera Rail / Dolly Track for cinematics and cutscenes.
 */
export class CameraRail {
  constructor(
    readonly points: readonly Vector3[],
    readonly lookTargets: readonly Vector3[] = [],
  ) {
    if (points.length < 2) throw new RangeError('CameraRail requires at least two waypoints.');
  }

  evaluatePosition(t: number, out = new Vector3()): Vector3 {
    const safeT = clamp(t, 0, 1) * (this.points.length - 1);
    const i1 = Math.min(this.points.length - 2, Math.floor(safeT));
    const localT = safeT - i1;
    const p0 = this.points[Math.max(0, i1 - 1)]!;
    const p1 = this.points[i1]!;
    const p2 = this.points[i1 + 1]!;
    const p3 = this.points[Math.min(this.points.length - 1, i1 + 2)]!;
    return catmullRomVec3(p0, p1, p2, p3, localT, out);
  }

  evaluateLookAt(t: number, out = new Vector3()): Vector3 | null {
    if (this.lookTargets.length === 0) return null;
    if (this.lookTargets.length === 1) return out.copy(this.lookTargets[0]!);
    const safeT = clamp(t, 0, 1) * (this.lookTargets.length - 1);
    const idx = Math.min(this.lookTargets.length - 2, Math.floor(safeT));
    const frac = safeT - idx;
    const a = this.lookTargets[idx]!;
    const b = this.lookTargets[idx + 1]!;
    return out.set(lerp(a.x, b.x, frac), lerp(a.y, b.y, frac), lerp(a.z, b.z, frac));
  }
}

function catmullRomVec3(p0: Vector3, p1: Vector3, p2: Vector3, p3: Vector3, t: number, out: Vector3): Vector3 {
  const t2 = t * t;
  const t3 = t2 * t;
  const c = (v0: number, v1: number, v2: number, v3: number): number =>
    0.5 * (2 * v1 + (-v0 + v2) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t2 + (-v0 + 3 * v1 - 3 * v2 + v3) * t3);
  return out.set(c(p0.x, p1.x, p2.x, p3.x), c(p0.y, p1.y, p2.y, p3.y), c(p0.z, p1.z, p2.z, p3.z));
}

/**
 * Smooth Camera Transition & Lens Blender interpolating position, quaternion slerp,
 * focal length (FOV), and Depth-Of-Field focus distance.
 */
export class CameraBlender {
  readonly currentPos = new Vector3();
  readonly currentRot = new Quaternion();
  focalLengthMm = 35;
  focusDistance = 12;
  apertureFStop = 4.0;

  blendTo(
    camera: PerspectiveCamera,
    targetPos: Vector3,
    targetRot: Quaternion,
    targetFocalMm: number,
    targetFocusDist: number,
    dt: number,
    smoothSpeed = 6.5,
  ): void {
    const a = 1 - Math.exp(-Math.max(0.1, smoothSpeed) * clamp(dt, 0, 0.1));
    this.currentPos.set(
      lerp(this.currentPos.x, targetPos.x, a),
      lerp(this.currentPos.y, targetPos.y, a),
      lerp(this.currentPos.z, targetPos.z, a),
    );
    this.currentRot.copy(slerpQuat(this.currentRot, targetRot, a));
    this.focalLengthMm = lerp(this.focalLengthMm, targetFocalMm, a);
    this.focusDistance = lerp(this.focusDistance, targetFocusDist, a);

    camera.position.copy(this.currentPos);
    camera.rotation.copy(this.currentRot);
    camera.fov = focalLengthToVerticalFovDeg(this.focalLengthMm);
    camera.updateProjectionMatrix();
  }
}

function slerpQuat(a: Quaternion, b: Quaternion, t: number): Quaternion {
  let dot = a.dot(b);
  let bx = b.x; let by = b.y; let bz = b.z; let bw = b.w;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  const res = new Quaternion(
    lerp(a.x, bx, t),
    lerp(a.y, by, t),
    lerp(a.z, bz, t),
    lerp(a.w, bw, t),
  );
  return res.normalize();
}

/**
 * Spring weapon recoil & trauma camera shake generator returning frame pitch/yaw/roll & offset.
 */
export class CameraShakeAndRecoilRig {
  trauma = 0;
  recoilPitch = 0;
  recoilYaw = 0;
  private elapsed = 0;

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  addWeaponRecoil(kickPitchRad: number, kickYawRad = 0): void {
    this.recoilPitch = clamp(this.recoilPitch + kickPitchRad, -0.45, 0.45);
    this.recoilYaw = clamp(this.recoilYaw + kickYawRad, -0.25, 0.25);
  }

  step(dt: number): { pitchOffset: number; yawOffset: number; rollOffset: number; posJitterY: number } {
    const safeDt = clamp(dt, 0, 0.1);
    this.elapsed += safeDt * 24;
    this.trauma = Math.max(0, this.trauma - safeDt * 1.65);
    const recover = Math.exp(-9.5 * safeDt);
    this.recoilPitch *= recover;
    this.recoilYaw *= recover;

    const sq = this.trauma * this.trauma;
    const shakePitch = Math.sin(this.elapsed * 1.37) * 0.042 * sq;
    const shakeYaw = Math.cos(this.elapsed * 1.91) * 0.036 * sq;
    const rollOffset = Math.sin(this.elapsed * 2.13) * 0.055 * sq;
    const posJitterY = Math.cos(this.elapsed * 2.8) * 0.12 * sq;

    return {
      pitchOffset: this.recoilPitch + shakePitch,
      yawOffset: this.recoilYaw + shakeYaw,
      rollOffset,
      posJitterY,
    };
  }
}

export interface CameraObstacleBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Ray-pulls third-person / shoulder camera inward to prevent wall geometry clipping.
 */
export function resolveCameraCollision(
  pivot: Vector3,
  desiredCameraPos: Vector3,
  obstacles: readonly CameraObstacleBox[],
  clearanceRadius = 0.25,
): Vector3 {
  const delta = desiredCameraPos.clone().sub(pivot);
  const fullDist = delta.length();
  if (fullDist < 1e-4) return desiredCameraPos.clone();

  let minT = 1;
  for (const box of obstacles) {
    let t0 = 0;
    let t1 = 1;
    const minB = [box.minX - clearanceRadius, box.minY - clearanceRadius, box.minZ - clearanceRadius];
    const maxB = [box.maxX + clearanceRadius, box.maxY + clearanceRadius, box.maxZ + clearanceRadius];
    const pArr = [pivot.x, pivot.y, pivot.z];
    const dArr = [delta.x, delta.y, delta.z];
    let hit = true;
    for (let k = 0; k < 3; k++) {
      if (Math.abs(dArr[k]!) < 1e-7) {
        if (pArr[k]! < minB[k]! || pArr[k]! > maxB[k]!) {
          hit = false;
          break;
        }
      } else {
        let a = (minB[k]! - pArr[k]!) / dArr[k]!;
        let b = (maxB[k]! - pArr[k]!) / dArr[k]!;
        if (a > b) { const tmp = a; a = b; b = tmp; }
        t0 = Math.max(t0, a);
        t1 = Math.min(t1, b);
        if (t0 > t1) {
          hit = false;
          break;
        }
      }
    }
    if (hit && t0 > 0.01 && t0 < minT) {
      minT = t0;
    }
  }

  return pivot.clone().addScaledVector(delta, clamp(minT * 0.96, 0.15, 1));
}

export interface CameraZoneVolume {
  readonly id: string;
  readonly center: Vector3;
  readonly halfExtents: Vector3;
  readonly mode: CinematicRigMode;
  readonly focalLengthMm: number;
  readonly focusDistance: number;
}

export function findActiveCameraZone(zones: readonly CameraZoneVolume[], targetPos: Vector3): CameraZoneVolume | null {
  for (const z of zones) {
    if (
      Math.abs(targetPos.x - z.center.x) <= z.halfExtents.x &&
      Math.abs(targetPos.y - z.center.y) <= z.halfExtents.y &&
      Math.abs(targetPos.z - z.center.z) <= z.halfExtents.z
    ) {
      return z;
    }
  }
  return null;
}
