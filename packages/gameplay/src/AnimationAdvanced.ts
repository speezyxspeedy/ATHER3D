import { Quaternion, clamp } from '@aether3d/math';
import type { SceneNode } from '@aether3d/scene';

export type InterpolationMode = 'linear' | 'step' | 'cubicspline';
export type EasingMode = 'in' | 'out' | 'inOut';
export type AnimationLoopMode = 'once' | 'repeat' | 'pingpong';
export type AnimationBlendMode = 'normal' | 'additive';

export interface EaseEvaluator {
  ease(t: number): number;
}

/**
 * Babylon.js-style easing function base class supporting in / out / inOut modes.
 */
export class EasingFunction implements EaseEvaluator {
  constructor(public mode: EasingMode = 'inOut') {}

  protected easeInCore(gradient: number): number {
    return gradient;
  }

  ease(t: number): number {
    const x = clamp(t, 0, 1);
    switch (this.mode) {
      case 'in':
        return this.easeInCore(x);
      case 'out':
        return 1 - this.easeInCore(1 - x);
      case 'inOut':
        return x < 0.5
          ? 0.5 * this.easeInCore(x * 2)
          : 1 - 0.5 * this.easeInCore((1 - x) * 2);
    }
  }
}

export class QuadraticEase extends EasingFunction {
  protected override easeInCore(g: number): number {
    return g * g;
  }
}

export class CubicEase extends EasingFunction {
  protected override easeInCore(g: number): number {
    return g * g * g;
  }
}

export class SineEase extends EasingFunction {
  protected override easeInCore(g: number): number {
    return 1 - Math.cos((g * Math.PI) * 0.5);
  }
}

export class BackEase extends EasingFunction {
  constructor(mode: EasingMode = 'inOut', public amplitude = 1.70158) {
    super(mode);
  }
  protected override easeInCore(g: number): number {
    const c = this.amplitude;
    return g * g * ((c + 1) * g - c);
  }
}

export class ElasticEase extends EasingFunction {
  constructor(mode: EasingMode = 'out', public oscillations = 3, public springiness = 3) {
    super(mode);
  }
  protected override easeInCore(g: number): number {
    if (g <= 0 || g >= 1) return g;
    const p = 1 / Math.max(0.1, this.oscillations);
    const s = p / 4;
    return -Math.pow(2, 10 * (g - 1)) * Math.sin(((g - 1 - s) * (2 * Math.PI)) / p);
  }
}

export class BounceEase extends EasingFunction {
  constructor(mode: EasingMode = 'out', public bounces = 4, public bounciness = 2.2) {
    super(mode);
  }
  protected override easeInCore(g: number): number {
    const outT = 1 - g;
    if (outT < 1 / 2.75) return 1 - 7.5625 * outT * outT;
    if (outT < 2 / 2.75) {
      const t = outT - 1.5 / 2.75;
      return 1 - (7.5625 * t * t + 0.75);
    }
    if (outT < 2.5 / 2.75) {
      const t = outT - 2.25 / 2.75;
      return 1 - (7.5625 * t * t + 0.9375);
    }
    const t = outT - 2.625 / 2.75;
    return 1 - (7.5625 * t * t + 0.984375);
  }
}

export type TrackTargetProperty = 'position' | 'rotation' | 'scale' | 'weights';

export interface KeyframeTrackOptions {
  node: SceneNode;
  property: TrackTargetProperty;
  times: ArrayLike<number>;
  values: ArrayLike<number>;
  interpolation?: InterpolationMode;
  easing?: EaseEvaluator;
}

/**
 * Unified Three.js/glTF-compatible keyframe track supporting linear, step,
 * cubic Hermite spline (glTF CUBICSPLINE: [inTangent, value, outTangent]), and Babylon easing.
 */
export class KeyframeTrack {
  readonly node: SceneNode;
  readonly property: TrackTargetProperty;
  readonly times: Float32Array;
  readonly values: Float32Array;
  readonly valueSize: number;
  readonly interpolation: InterpolationMode;
  readonly easing?: EaseEvaluator;

  constructor(options: KeyframeTrackOptions) {
    this.node = options.node;
    this.property = options.property;
    this.interpolation = options.interpolation ?? 'linear';
    if (options.easing) this.easing = options.easing;

    this.times = Float32Array.from(options.times);
    this.values = Float32Array.from(options.values);
    if (this.times.length === 0) {
      throw new RangeError('KeyframeTrack requires at least one keyframe time.');
    }

    const perKeyFactor = this.interpolation === 'cubicspline' ? 3 : 1;
    if (this.property === 'rotation') {
      this.valueSize = 4;
    } else if (this.property === 'position' || this.property === 'scale') {
      this.valueSize = 3;
    } else {
      const inferred = Math.floor(this.values.length / (this.times.length * perKeyFactor));
      if (inferred < 1) {
        throw new RangeError('Weights KeyframeTrack has insufficient value entries.');
      }
      this.valueSize = inferred;
    }

    if (this.values.length !== this.times.length * this.valueSize * perKeyFactor) {
      throw new RangeError(
        `KeyframeTrack "${this.property}" expected ${this.times.length * this.valueSize * perKeyFactor} values, got ${this.values.length}.`,
      );
    }

    for (let i = 0; i < this.times.length; i++) {
      const t = this.times[i]!;
      if (!Number.isFinite(t) || t < 0 || (i > 0 && t < this.times[i - 1]!)) {
        throw new RangeError('KeyframeTrack times must be finite, non-negative, and monotonic.');
      }
    }
  }

  get duration(): number {
    return this.times[this.times.length - 1] ?? 0;
  }

  evaluateInto(timeSeconds: number, out: Float32Array): void {
    const count = this.times.length;
    const stride = this.valueSize;
    const spline = this.interpolation === 'cubicspline';
    const keyStride = spline ? stride * 3 : stride;

    const firstT = this.times[0]!;
    const lastT = this.times[count - 1]!;
    const t = clamp(timeSeconds, firstT, lastT);

    let hi = 0;
    while (hi < count - 1 && this.times[hi]! < t) hi++;
    const lo = hi === 0 ? 0 : t <= this.times[hi]! && this.times[hi]! > this.times[hi - 1]! ? hi - 1 : hi;
    const t0 = this.times[lo]!;
    const t1 = this.times[hi]!;
    const dt = t1 - t0;
    let alpha = dt > 1e-7 ? clamp((t - t0) / dt, 0, 1) : 0;
    if (this.easing) alpha = this.easing.ease(alpha);

    if (this.interpolation === 'step' || dt <= 1e-7 || lo === hi) {
      const valOffset = spline ? lo * keyStride + stride : lo * keyStride;
      for (let k = 0; k < stride; k++) {
        out[k] = this.values[valOffset + k] ?? 0;
      }
      if (this.property === 'rotation') normalizeQuatArray(out);
      return;
    }

    if (spline) {
      // glTF CUBICSPLINE Hermite interpolation
      const v0Offset = lo * keyStride + stride;
      const b0Offset = lo * keyStride + stride * 2;
      const a1Offset = hi * keyStride;
      const v1Offset = hi * keyStride + stride;

      const s = alpha;
      const s2 = s * s;
      const s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1;
      const h10 = s3 - 2 * s2 + s;
      const h01 = -2 * s3 + 3 * s2;
      const h11 = s3 - s2;

      for (let k = 0; k < stride; k++) {
        const p0 = this.values[v0Offset + k] ?? 0;
        const m0 = (this.values[b0Offset + k] ?? 0) * dt;
        const m1 = (this.values[a1Offset + k] ?? 0) * dt;
        const p1 = this.values[v1Offset + k] ?? 0;
        out[k] = h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1;
      }
      if (this.property === 'rotation') normalizeQuatArray(out);
      return;
    }

    // Linear / Quaternion SLERP
    const offA = lo * stride;
    const offB = hi * stride;
    if (this.property === 'rotation') {
      slerpQuatBuffers(this.values, offA, this.values, offB, alpha, out);
    } else {
      for (let k = 0; k < stride; k++) {
        const a = this.values[offA + k] ?? 0;
        const b = this.values[offB + k] ?? 0;
        out[k] = a + (b - a) * alpha;
      }
    }
  }
}

export class VectorKeyframeTrack extends KeyframeTrack {
  constructor(
    node: SceneNode,
    property: 'position' | 'scale',
    times: ArrayLike<number>,
    values: ArrayLike<number>,
    interpolation: InterpolationMode = 'linear',
    easing?: EaseEvaluator,
  ) {
    super({ node, property, times, values, interpolation, ...(easing ? { easing } : {}) });
  }
}

export class QuaternionKeyframeTrack extends KeyframeTrack {
  constructor(
    node: SceneNode,
    times: ArrayLike<number>,
    values: ArrayLike<number>,
    interpolation: InterpolationMode = 'linear',
    easing?: EaseEvaluator,
  ) {
    super({ node, property: 'rotation', times, values, interpolation, ...(easing ? { easing } : {}) });
  }
}

export class NumberKeyframeTrack extends KeyframeTrack {
  constructor(
    node: SceneNode,
    times: ArrayLike<number>,
    values: ArrayLike<number>,
    interpolation: InterpolationMode = 'linear',
    easing?: EaseEvaluator,
  ) {
    super({ node, property: 'weights', times, values, interpolation, ...(easing ? { easing } : {}) });
  }
}

export class KeyframedClip {
  readonly duration: number;
  readonly tracks: readonly KeyframeTrack[];

  constructor(
    readonly name: string,
    tracks: readonly KeyframeTrack[],
    duration?: number,
  ) {
    if (!name.trim()) throw new TypeError('KeyframedClip requires a non-empty name.');
    if (tracks.length === 0) throw new RangeError('KeyframedClip requires at least one KeyframeTrack.');
    let maxD = 0;
    for (const tr of tracks) maxD = Math.max(maxD, tr.duration);
    this.tracks = tracks;
    this.duration = duration ?? maxD;
  }
}

export interface KeyframedActionOptions {
  loop?: AnimationLoopMode;
  blendMode?: AnimationBlendMode;
  weight?: number;
  timeScale?: number;
  clampWhenFinished?: boolean;
}

/**
 * Three.js-style AnimationAction supporting fadeIn, fadeOut, crossFadeTo, pingpong/repeat/once loops,
 * additive blending, and effective weight/time-scale modulation.
 */
export class KeyframedAction {
  loop: AnimationLoopMode = 'repeat';
  blendMode: AnimationBlendMode = 'normal';
  weight: number;
  timeScale: number;
  clampWhenFinished: boolean;
  time = 0;
  paused = false;
  enabled = false;
  onFinished?: () => void;

  private pingDirection = 1;
  private weightFadeTime = 0;
  private weightFadeDuration = 0;
  private weightFadeStart = 1;
  private weightFadeTarget = 1;

  private scaleWarpTime = 0;
  private scaleWarpDuration = 0;
  private scaleWarpStart = 1;
  private scaleWarpTarget = 1;

  private readonly restPositions = new Map<SceneNode, readonly [number, number, number]>();

  constructor(
    readonly mixer: AnimationMixer,
    readonly clip: KeyframedClip,
    options: KeyframedActionOptions = {},
  ) {
    this.loop = options.loop ?? 'repeat';
    this.blendMode = options.blendMode ?? 'normal';
    this.weight = options.weight ?? 1;
    this.timeScale = options.timeScale ?? 1;
    this.clampWhenFinished = options.clampWhenFinished ?? false;
    for (const t of clip.tracks) {
      if (!this.restPositions.has(t.node)) {
        this.restPositions.set(t.node, [t.node.position.x, t.node.position.y, t.node.position.z]);
      }
    }
  }

  play(): this {
    this.enabled = true;
    this.paused = false;
    return this;
  }

  stop(): this {
    this.enabled = false;
    this.time = 0;
    this.pingDirection = 1;
    return this;
  }

  reset(): this {
    this.time = 0;
    this.pingDirection = 1;
    this.enabled = true;
    this.paused = false;
    return this;
  }

  setEffectiveWeight(weight: number): this {
    this.weight = clamp(weight, 0, 1);
    this.weightFadeDuration = 0;
    return this;
  }

  setEffectiveTimeScale(scale: number): this {
    this.timeScale = scale;
    this.scaleWarpDuration = 0;
    return this;
  }

  fadeIn(durationSeconds: number): this {
    this.enabled = true;
    this.paused = false;
    this.weightFadeStart = this.weight;
    this.weightFadeTarget = 1;
    this.weightFadeDuration = Math.max(1e-4, durationSeconds);
    this.weightFadeTime = 0;
    return this;
  }

  fadeOut(durationSeconds: number): this {
    this.weightFadeStart = this.weight;
    this.weightFadeTarget = 0;
    this.weightFadeDuration = Math.max(1e-4, durationSeconds);
    this.weightFadeTime = 0;
    return this;
  }

  /** Smoothly crossfade out of this action and into `targetAction` over `durationSeconds`. */
  crossFadeTo(targetAction: KeyframedAction, durationSeconds: number, warp = false): this {
    this.fadeOut(durationSeconds);
    targetAction.reset().setEffectiveWeight(0).fadeIn(durationSeconds);
    if (warp && this.clip.duration > 1e-4 && targetAction.clip.duration > 1e-4) {
      const ratio = this.clip.duration / targetAction.clip.duration;
      targetAction.warp(ratio, 1.0, durationSeconds);
    }
    return this;
  }

  warp(startTimeScale: number, endTimeScale: number, durationSeconds: number): this {
    this.scaleWarpStart = startTimeScale;
    this.scaleWarpTarget = endTimeScale;
    this.scaleWarpDuration = Math.max(1e-4, durationSeconds);
    this.scaleWarpTime = 0;
    this.timeScale = startTimeScale;
    return this;
  }

  advance(deltaSeconds: number): void {
    if (!this.enabled) return;

    if (this.weightFadeDuration > 0) {
      this.weightFadeTime += deltaSeconds;
      const u = clamp(this.weightFadeTime / this.weightFadeDuration, 0, 1);
      this.weight = this.weightFadeStart + (this.weightFadeTarget - this.weightFadeStart) * u;
      if (u >= 1) {
        this.weightFadeDuration = 0;
        if (this.weight <= 1e-5) {
          this.enabled = false;
          return;
        }
      }
    }

    if (this.scaleWarpDuration > 0) {
      this.scaleWarpTime += deltaSeconds;
      const u = clamp(this.scaleWarpTime / this.scaleWarpDuration, 0, 1);
      this.timeScale = this.scaleWarpStart + (this.scaleWarpTarget - this.scaleWarpStart) * u;
      if (u >= 1) this.scaleWarpDuration = 0;
    }

    if (this.paused) return;

    const dur = this.clip.duration;
    if (dur <= 1e-6) {
      this.time = 0;
      if (this.loop === 'once') {
        if (!this.clampWhenFinished) this.enabled = false;
        this.paused = true;
        this.onFinished?.();
      }
      return;
    }

    const dt = deltaSeconds * this.timeScale * this.pingDirection;
    this.time += dt;

    if (this.loop === 'once') {
      if (this.time >= dur) {
        this.time = dur;
        this.paused = true;
        if (!this.clampWhenFinished) this.enabled = false;
        this.onFinished?.();
      } else if (this.time < 0) {
        this.time = 0;
        this.paused = true;
        if (!this.clampWhenFinished) this.enabled = false;
        this.onFinished?.();
      }
    } else if (this.loop === 'repeat') {
      this.time = ((this.time % dur) + dur) % dur;
    } else {
      // pingpong
      if (this.time >= dur) {
        this.time = dur - (this.time - dur);
        this.pingDirection = -1;
      } else if (this.time <= 0) {
        this.time = -this.time;
        this.pingDirection = 1;
      }
    }
  }
}

interface NodeBlendAccum {
  posW: number;
  posX: number;
  posY: number;
  posZ: number;
  addPosX: number;
  addPosY: number;
  addPosZ: number;

  scaleW: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;

  rotW: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  rotQw: number;
  addRot: Quaternion | null;
}

/**
 * Multi-track Three.js-style AnimationMixer supporting normalized weighted cross-fades
 * and additive animation layers across arbitrary SceneNode/Bone targets.
 */
export class AnimationMixer {
  private readonly actions = new Map<KeyframedClip, KeyframedAction>();
  private readonly scratch = new Float32Array(16);
  private readonly accumulators = new Map<SceneNode, NodeBlendAccum>();
  private readonly morphCallbacks = new Map<SceneNode, (weights: Float32Array) => void>();

  clipAction(clip: KeyframedClip, options?: KeyframedActionOptions): KeyframedAction {
    let action = this.actions.get(clip);
    if (!action) {
      action = new KeyframedAction(this, clip, options);
      this.actions.set(clip, action);
    }
    return action;
  }

  registerMorphTargetHandler(node: SceneNode, handler: (weights: Float32Array) => void): void {
    this.morphCallbacks.set(node, handler);
  }

  stopAllAction(): this {
    for (const action of this.actions.values()) action.stop();
    return this;
  }

  update(deltaSeconds: number): this {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('AnimationMixer deltaSeconds must be finite and non-negative.');
    }
    this.accumulators.clear();

    const getAccum = (node: SceneNode): NodeBlendAccum => {
      let acc = this.accumulators.get(node);
      if (!acc) {
        acc = {
          posW: 0,
          posX: 0,
          posY: 0,
          posZ: 0,
          addPosX: 0,
          addPosY: 0,
          addPosZ: 0,
          scaleW: 0,
          scaleX: 0,
          scaleY: 0,
          scaleZ: 0,
          rotW: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0,
          rotQw: 0,
          addRot: null,
        };
        this.accumulators.set(node, acc);
      }
      return acc;
    };

    for (const action of this.actions.values()) {
      action.advance(deltaSeconds);
      if (!action.enabled || action.weight <= 1e-5) continue;

      const w = action.weight;
      for (const track of action.clip.tracks) {
        if (track.node.isDisposed) continue;
        const buf =
          track.valueSize <= this.scratch.length
            ? this.scratch
            : new Float32Array(track.valueSize);
        track.evaluateInto(action.time, buf);

        if (track.property === 'weights') {
          const cb = this.morphCallbacks.get(track.node);
          if (cb) {
            const out = new Float32Array(track.valueSize);
            for (let i = 0; i < track.valueSize; i++) out[i] = (buf[i] ?? 0) * w;
            cb(out);
          }
          continue;
        }

        const acc = getAccum(track.node);
        if (track.property === 'position') {
          if (action.blendMode === 'additive') {
            acc.addPosX += (buf[0] ?? 0) * w;
            acc.addPosY += (buf[1] ?? 0) * w;
            acc.addPosZ += (buf[2] ?? 0) * w;
          } else {
            acc.posW += w;
            acc.posX += (buf[0] ?? 0) * w;
            acc.posY += (buf[1] ?? 0) * w;
            acc.posZ += (buf[2] ?? 0) * w;
          }
        } else if (track.property === 'scale') {
          acc.scaleW += w;
          acc.scaleX += (buf[0] ?? 1) * w;
          acc.scaleY += (buf[1] ?? 1) * w;
          acc.scaleZ += (buf[2] ?? 1) * w;
        } else if (track.property === 'rotation') {
          let qx = buf[0] ?? 0;
          let qy = buf[1] ?? 0;
          let qz = buf[2] ?? 0;
          let qw = buf[3] ?? 1;
          if (action.blendMode === 'additive') {
            const id = new Quaternion(0, 0, 0, 1);
            const deltaQ = new Quaternion(qx, qy, qz, qw);
            slerpQuatObj(id, deltaQ, w, deltaQ);
            if (!acc.addRot) acc.addRot = deltaQ;
            else acc.addRot.multiply(deltaQ);
          } else {
            if (acc.rotW > 0) {
              const dot = acc.rotX * qx + acc.rotY * qy + acc.rotZ * qz + acc.rotQw * qw;
              if (dot < 0) {
                qx = -qx;
                qy = -qy;
                qz = -qz;
                qw = -qw;
              }
            }
            acc.rotW += w;
            acc.rotX += qx * w;
            acc.rotY += qy * w;
            acc.rotZ += qz * w;
            acc.rotQw += qw * w;
          }
        }
      }
    }

    for (const [node, acc] of this.accumulators.entries()) {
      if (acc.posW > 1e-5) {
        const inv = 1 / acc.posW;
        node.position.set(acc.posX * inv + acc.addPosX, acc.posY * inv + acc.addPosY, acc.posZ * inv + acc.addPosZ);
      } else if (acc.addPosX !== 0 || acc.addPosY !== 0 || acc.addPosZ !== 0) {
        node.position.set(node.position.x + acc.addPosX, node.position.y + acc.addPosY, node.position.z + acc.addPosZ);
      }

      if (acc.scaleW > 1e-5) {
        const inv = 1 / acc.scaleW;
        node.scale.set(acc.scaleX * inv, acc.scaleY * inv, acc.scaleZ * inv);
      }

      if (acc.rotW > 1e-5) {
        const inv = 1 / acc.rotW;
        node.rotation.set(acc.rotX * inv, acc.rotY * inv, acc.rotZ * inv, acc.rotQw * inv).normalize();
      }
      if (acc.addRot) {
        node.rotation.multiply(acc.addRot).normalize();
      }
    }

    return this;
  }
}

/**
 * Babylon.js-style AnimationGroup wrapping multiple targeted tracks under unified playback control.
 */
export class AnimationGroup {
  isPlaying = false;
  isStarted = false;
  speedRatio = 1;
  loopAnimation = true;
  from = 0;
  to = 0;
  private currentFrameTime = 0;
  private readonly mixer = new AnimationMixer();
  private readonly clips: KeyframedClip[] = [];

  constructor(readonly name: string) {}

  addTargetedAnimation(track: KeyframeTrack): this {
    const clip = new KeyframedClip(`${this.name}:${track.node.name}:${track.property}`, [track]);
    this.clips.push(clip);
    this.to = Math.max(this.to, clip.duration);
    return this;
  }

  start(loop = true, speedRatio = 1, from = 0, to?: number): this {
    this.loopAnimation = loop;
    this.speedRatio = speedRatio;
    this.from = from;
    if (to !== undefined) this.to = to;
    this.currentFrameTime = from;
    this.isStarted = true;
    this.isPlaying = true;
    for (const clip of this.clips) {
      const act = this.mixer.clipAction(clip);
      act.loop = loop ? 'repeat' : 'once';
      act.setEffectiveTimeScale(speedRatio);
      act.time = from;
      act.play();
    }
    return this;
  }

  pause(): this {
    this.isPlaying = false;
    return this;
  }

  stop(): this {
    this.isPlaying = false;
    this.isStarted = false;
    this.mixer.stopAllAction();
    return this;
  }

  goToFrame(timeSeconds: number): this {
    this.currentFrameTime = clamp(timeSeconds, this.from, Math.max(this.from, this.to));
    for (const clip of this.clips) {
      const act = this.mixer.clipAction(clip);
      act.time = this.currentFrameTime;
      act.play();
    }
    this.mixer.update(0);
    return this;
  }

  setWeightForAllAnimatables(weight: number): this {
    for (const clip of this.clips) {
      this.mixer.clipAction(clip).setEffectiveWeight(weight);
    }
    return this;
  }

  update(deltaSeconds: number): this {
    if (!this.isPlaying) return this;
    this.mixer.update(deltaSeconds * this.speedRatio);
    return this;
  }
}

export interface AnimationTransitionRule {
  from: string | '*';
  to: string;
  durationSeconds: number;
  condition: (params: Readonly<Record<string, number | boolean>>) => boolean;
}

/**
 * Data-driven Animation State Machine orchestrating smooth crossfades inside an AnimationMixer.
 */
export class AnimationStateMachine {
  private readonly states = new Map<string, KeyframedClip>();
  private readonly transitions: AnimationTransitionRule[] = [];
  private readonly params: Record<string, number | boolean> = {};
  currentState: string | null = null;

  constructor(readonly mixer: AnimationMixer) {}

  addState(name: string, clip: KeyframedClip): this {
    this.states.set(name, clip);
    if (!this.currentState) {
      this.currentState = name;
      this.mixer.clipAction(clip).reset().setEffectiveWeight(1).play();
    }
    return this;
  }

  setParameter(name: string, value: number | boolean): this {
    this.params[name] = value;
    return this;
  }

  getParameter(name: string): number | boolean | undefined {
    return this.params[name];
  }

  addTransition(rule: AnimationTransitionRule): this {
    this.transitions.push(rule);
    return this;
  }

  forceState(name: string, blendDuration = 0.2): this {
    const nextClip = this.states.get(name);
    if (!nextClip || this.currentState === name) return this;
    const prevClip = this.currentState ? this.states.get(this.currentState) : undefined;
    if (prevClip) {
      const prevAction = this.mixer.clipAction(prevClip);
      const nextAction = this.mixer.clipAction(nextClip);
      prevAction.crossFadeTo(nextAction, blendDuration, true);
    } else {
      this.mixer.clipAction(nextClip).reset().setEffectiveWeight(1).play();
    }
    this.currentState = name;
    return this;
  }

  update(deltaSeconds: number): this {
    for (const rule of this.transitions) {
      if ((rule.from === '*' || rule.from === this.currentState) && rule.to !== this.currentState) {
        if (rule.condition(this.params)) {
          this.forceState(rule.to, rule.durationSeconds);
          break;
        }
      }
    }
    this.mixer.update(deltaSeconds);
    return this;
  }
}

function normalizeQuatArray(q: Float32Array): void {
  const len = Math.hypot(q[0] ?? 0, q[1] ?? 0, q[2] ?? 0, q[3] ?? 1);
  if (len > 1e-8) {
    const inv = 1 / len;
    q[0] = (q[0] ?? 0) * inv;
    q[1] = (q[1] ?? 0) * inv;
    q[2] = (q[2] ?? 0) * inv;
    q[3] = (q[3] ?? 1) * inv;
  } else {
    q[0] = 0;
    q[1] = 0;
    q[2] = 0;
    q[3] = 1;
  }
}

function slerpQuatBuffers(
  aBuf: Float32Array,
  offA: number,
  bBuf: Float32Array,
  offB: number,
  t: number,
  out: Float32Array,
): void {
  const ax = aBuf[offA] ?? 0;
  const ay = aBuf[offA + 1] ?? 0;
  const az = aBuf[offA + 2] ?? 0;
  const aw = aBuf[offA + 3] ?? 1;
  let bx = bBuf[offB] ?? 0;
  let by = bBuf[offB + 1] ?? 0;
  let bz = bBuf[offB + 2] ?? 0;
  let bw = bBuf[offB + 3] ?? 1;

  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    out[0] = ax + (bx - ax) * t;
    out[1] = ay + (by - ay) * t;
    out[2] = az + (bz - az) * t;
    out[3] = aw + (bw - aw) * t;
    normalizeQuatArray(out);
    return;
  }
  const theta = Math.acos(clamp(dot, -1, 1));
  const sinTheta = Math.sin(theta);
  const wA = Math.sin((1 - t) * theta) / sinTheta;
  const wB = Math.sin(t * theta) / sinTheta;
  out[0] = ax * wA + bx * wB;
  out[1] = ay * wA + by * wB;
  out[2] = az * wA + bz * wB;
  out[3] = aw * wA + bw * wB;
}

function slerpQuatObj(a: Quaternion, b: Quaternion, t: number, out: Quaternion): Quaternion {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    return out.set(
      a.x + (bx - a.x) * t,
      a.y + (by - a.y) * t,
      a.z + (bz - a.z) * t,
      a.w + (bw - a.w) * t,
    ).normalize();
  }
  const theta = Math.acos(clamp(dot, -1, 1));
  const sinTheta = Math.sin(theta);
  const wA = Math.sin((1 - t) * theta) / sinTheta;
  const wB = Math.sin(t * theta) / sinTheta;
  return out.set(a.x * wA + bx * wB, a.y * wA + by * wB, a.z * wA + bz * wB, a.w * wA + bw * wB);
}
