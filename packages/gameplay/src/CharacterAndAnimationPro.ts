import { Quaternion, Vector3, clamp, lerp } from '@aether3d/math';
import type { Bone, MorphTargetController, Skeleton, TwoBoneIKSolver } from './SkeletonAndIK.js';

export interface AnimationEventMarker {
  readonly timeSeconds: number;
  readonly eventName: string;
  readonly payload?: unknown;
}

export class AnimationEventDispatcher {
  private readonly listeners = new Map<string, Set<(marker: AnimationEventMarker) => void>>();

  on(eventName: string, cb: (marker: AnimationEventMarker) => void): () => void {
    let set = this.listeners.get(eventName);
    if (!set) {
      set = new Set();
      this.listeners.set(eventName, set);
    }
    set.add(cb);
    return () => set!.delete(cb);
  }

  evaluateInterval(prevTime: number, nextTime: number, markers: readonly AnimationEventMarker[]): AnimationEventMarker[] {
    const fired: AnimationEventMarker[] = [];
    for (const m of markers) {
      const crossed =
        nextTime >= prevTime
          ? m.timeSeconds > prevTime && m.timeSeconds <= nextTime
          : m.timeSeconds > prevTime || m.timeSeconds <= nextTime;
      if (crossed) {
        fired.push(m);
        for (const cb of this.listeners.get(m.eventName) ?? []) cb(m);
      }
    }
    return fired;
  }
}

export interface BlendSample1D<T = Record<string, number>> {
  readonly threshold: number;
  readonly pose: T;
}

/**
 * 1D parametric blend tree interpolating continuous pose weights (e.g., idle -> walk -> sprint).
 */
export class BlendTree1D {
  private readonly samples: Array<BlendSample1D<Record<string, number>>>;

  constructor(samples: readonly BlendSample1D<Record<string, number>>[]) {
    if (samples.length === 0) throw new RangeError('BlendTree1D requires at least one sample.');
    this.samples = [...samples].sort((a, b) => a.threshold - b.threshold);
  }

  evaluate(parameter: number): Record<string, number> {
    if (this.samples.length === 1 || parameter <= this.samples[0]!.threshold) {
      return { ...this.samples[0]!.pose };
    }
    const last = this.samples[this.samples.length - 1]!;
    if (parameter >= last.threshold) return { ...last.pose };

    for (let i = 0; i < this.samples.length - 1; i++) {
      const a = this.samples[i]!;
      const b = this.samples[i + 1]!;
      if (parameter >= a.threshold && parameter <= b.threshold) {
        const span = Math.max(1e-5, b.threshold - a.threshold);
        const t = (parameter - a.threshold) / span;
        const out: Record<string, number> = {};
        const keys = new Set([...Object.keys(a.pose), ...Object.keys(b.pose)]);
        for (const k of keys) {
          out[k] = lerp(a.pose[k] ?? 0, b.pose[k] ?? 0, t);
        }
        return out;
      }
    }
    return { ...last.pose };
  }
}

export interface BlendSample2D {
  readonly x: number;
  readonly y: number;
  readonly id: string;
}

/**
 * 2D inverse-distance-weighted directional locomotion blend tree (strafe X vs forward Y).
 */
export class BlendTree2D {
  constructor(readonly samples: readonly BlendSample2D[]) {
    if (samples.length === 0) throw new RangeError('BlendTree2D requires at least one sample.');
  }

  evaluateWeights(x: number, y: number): Record<string, number> {
    const weights: Record<string, number> = {};
    let weightSum = 0;
    for (const s of this.samples) {
      const dist = Math.hypot(x - s.x, y - s.y);
      if (dist < 1e-4) {
        for (const all of this.samples) weights[all.id] = all.id === s.id ? 1 : 0;
        return weights;
      }
      const w = 1 / (dist * dist);
      weights[s.id] = w;
      weightSum += w;
    }
    if (weightSum > 0) {
      for (const k of Object.keys(weights)) weights[k] = weights[k]! / weightSum;
    }
    return weights;
  }
}

export interface SkeletonValidationReport {
  readonly valid: boolean;
  readonly boneCount: number;
  readonly rootBones: number;
  readonly missingRestPoses: number;
  readonly issues: readonly string[];
}

export function validateSkeleton(skeleton: Skeleton): SkeletonValidationReport {
  const issues: string[] = [];
  let roots = 0;
  const seenNames = new Set<string>();
  for (const b of skeleton.bones) {
    if (!b.parent) roots++;
    if (b.name) {
      if (seenNames.has(b.name)) issues.push(`Duplicate bone name "${b.name}".`);
      seenNames.add(b.name);
    }
  }
  if (skeleton.bones.length === 0) issues.push('Skeleton contains zero bones.');
  if (roots === 0 && skeleton.bones.length > 0) issues.push('No root bone detected.');
  return {
    valid: issues.length === 0,
    boneCount: skeleton.bones.length,
    rootBones: roots,
    missingRestPoses: 0,
    issues,
  };
}

/**
 * Keyframe decimation compressing linear scalar animation tracks within an error epsilon.
 */
export function compressScalarTrack(
  times: readonly number[],
  values: readonly number[],
  epsilon = 0.002,
): { times: number[]; values: number[]; compressionRatio: number } {
  if (times.length <= 2 || times.length !== values.length) {
    return { times: [...times], values: [...values], compressionRatio: 1 };
  }
  const outTimes: number[] = [times[0]!];
  const outValues: number[] = [values[0]!];
  let lastKeptIdx = 0;

  for (let i = 1; i < times.length - 1; i++) {
    const t0 = times[lastKeptIdx]!;
    const v0 = values[lastKeptIdx]!;
    const t1 = times[i + 1]!;
    const v1 = values[i + 1]!;
    const alpha = (times[i]! - t0) / Math.max(1e-6, t1 - t0);
    const interp = lerp(v0, v1, alpha);
    if (Math.abs(interp - values[i]!) > epsilon) {
      outTimes.push(times[i]!);
      outValues.push(values[i]!);
      lastKeptIdx = i;
    }
  }
  outTimes.push(times[times.length - 1]!);
  outValues.push(values[values.length - 1]!);
  return {
    times: outTimes,
    values: outValues,
    compressionRatio: times.length / Math.max(1, outTimes.length),
  };
}

/**
 * Retargets bone local rotations & scaled root translation across differently proportioned skeletons.
 */
export function retargetPoseByBoneName(source: Skeleton, target: Skeleton, heightScale = 1): number {
  let matched = 0;
  for (const sBone of source.bones) {
    if (!sBone.name) continue;
    const tBone = target.getBoneByName(sBone.name);
    if (!tBone) continue;
    tBone.rotation.copy(sBone.rotation);
    if (!tBone.parent) {
      tBone.position.set(
        sBone.position.x * heightScale,
        sBone.position.y * heightScale,
        sBone.position.z * heightScale,
      );
    }
    matched++;
  }
  target.update();
  return matched;
}

/**
 * Warps root translation smoothly over a traversal/parkour window so hands/feet land on anchor.
 */
export function computeMotionWarpPosition(
  startPos: Vector3,
  targetAnchor: Vector3,
  normalizedTime: number,
): Vector3 {
  const t = clamp(normalizedTime, 0, 1);
  const smooth = t * t * (3 - 2 * t);
  return new Vector3(
    lerp(startPos.x, targetAnchor.x, smooth),
    lerp(startPos.y, targetAnchor.y, smooth),
    lerp(startPos.z, targetAnchor.z, smooth),
  );
}

export interface MotionMatchingFeatureFrame {
  readonly clipId: string;
  readonly timeSeconds: number;
  readonly velX: number;
  readonly velZ: number;
  readonly yawRate: number;
}

/**
 * Research prototype for feature-vector Motion Matching nearest-pose search.
 */
export class MotionMatchingDatabase {
  readonly researchStatus = 'research_prototype' as const;
  private readonly frames: MotionMatchingFeatureFrame[] = [];

  addFrame(frame: MotionMatchingFeatureFrame): this {
    this.frames.push(frame);
    return this;
  }

  findBestMatch(desiredVelX: number, desiredVelZ: number, desiredYawRate = 0): MotionMatchingFeatureFrame | null {
    let best: MotionMatchingFeatureFrame | null = null;
    let bestCost = Infinity;
    for (const f of this.frames) {
      const dx = f.velX - desiredVelX;
      const dz = f.velZ - desiredVelZ;
      const dy = (f.yawRate - desiredYawRate) * 0.5;
      const cost = dx * dx + dz * dz + dy * dy;
      if (cost < bestCost) {
        bestCost = cost;
        best = f;
      }
    }
    return best;
  }
}

export type VisemeChannel = 'A' | 'E' | 'I' | 'O' | 'U';

/**
 * Coordinates facial expression blendshapes, automatic eye blinking, gaze tracking, and viseme lip-sync.
 */
export class FacialAndGazeController {
  readonly expressions: Record<string, number> = { smile: 0, angry: 0, blink: 0 };
  readonly visemes: Record<VisemeChannel, number> = { A: 0, E: 0, I: 0, O: 0, U: 0 };
  private blinkTimer = 2.4;

  constructor(
    private readonly morphController: MorphTargetController | null = null,
    private readonly headBone: Bone | null = null,
  ) {}

  setExpression(name: string, weight: number): void {
    this.expressions[name] = clamp(weight, 0, 1);
  }

  setViseme(viseme: VisemeChannel, weight: number): void {
    for (const k of Object.keys(this.visemes) as VisemeChannel[]) {
      this.visemes[k] = k === viseme ? clamp(weight, 0, 1) : 0;
    }
  }

  update(dt: number, lookTarget?: Vector3): void {
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkTimer = 3.2;
      this.expressions.blink = 1;
    } else {
      this.expressions.blink = Math.max(0, (this.expressions.blink ?? 0) - dt * 6);
    }

    if (this.morphController) {
      for (const [k, w] of Object.entries(this.expressions)) {
        this.morphController.setWeight(k, w);
      }
      for (const [v, w] of Object.entries(this.visemes)) {
        this.morphController.setWeight(`viseme_${v}`, w);
      }
      this.morphController.apply();
    }

    if (this.headBone && lookTarget) {
      const forward = lookTarget.clone().sub(this.headBone.position).normalize();
      const targetYaw = clamp(Math.atan2(forward.x, forward.z), -1.0, 1.0);
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), targetYaw);
      this.headBone.rotation.copy(q);
    }
  }
}

/**
 * Terrain-aware foot placement IK adapting hip/ankle joints over slopes and steps.
 */
export function solveFootPlacement(
  ikSolver: TwoBoneIKSolver,
  rootBone: Bone,
  midBone: Bone,
  endBone: Bone,
  worldXZ: readonly [number, number],
  groundSampler: (x: number, z: number) => number,
  poleTarget?: Vector3,
): number {
  const groundY = groundSampler(worldXZ[0], worldXZ[1]);
  const target = new Vector3(worldXZ[0], groundY, worldXZ[1]);
  const pole = poleTarget ?? new Vector3(worldXZ[0], groundY + 0.65, worldXZ[1] + 0.55);
  ikSolver.solve(rootBone, midBone, endBone, target, pole);
  return groundY;
}
