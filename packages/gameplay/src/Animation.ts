import { Quaternion } from '@aether3d/math';
import type { SceneNode } from '@aether3d/scene';

export type AnimationProperty = 'position' | 'scale' | 'rotation';

export interface AnimationTrackOptions {
  node: SceneNode;
  property: AnimationProperty;
  times: ArrayLike<number>;
  values: ArrayLike<number>;
}

interface AnimationTrack {
  readonly node: SceneNode;
  readonly property: AnimationProperty;
  readonly times: Float32Array;
  readonly values: Float32Array;
  readonly components: number;
}

export class AnimationClip {
  readonly duration: number;
  private readonly tracks: readonly AnimationTrack[];

  constructor(
    readonly name: string,
    tracks: readonly AnimationTrackOptions[],
    duration?: number,
  ) {
    if (!name.trim()) throw new TypeError('Animation clips require a non-empty name.');
    if (tracks.length === 0) throw new RangeError('Animation clips require at least one track.');
    const seen = new Map<SceneNode, Set<AnimationProperty>>();
    let maximumTime = 0;
    this.tracks = tracks.map((track) => {
      if (track.node.isDisposed) throw new Error('Animation tracks cannot target disposed scene nodes.');
      const components = track.property === 'rotation' ? 4 : 3;
      if (track.times.length < 1 || track.values.length !== track.times.length * components) {
        throw new RangeError(`Animation ${track.property} track has mismatched keyframe data.`);
      }
      let properties = seen.get(track.node);
      if (!properties) {
        properties = new Set();
        seen.set(track.node, properties);
      }
      if (properties.has(track.property)) {
        throw new Error(`Animation clip contains duplicate ${track.property} tracks for "${track.node.name}".`);
      }
      properties.add(track.property);
      const times = Float32Array.from(track.times);
      const values = Float32Array.from(track.values);
      for (let index = 0; index < times.length; index++) {
        if (!Number.isFinite(times[index]!) || times[index]! < 0 ||
            (index > 0 && times[index]! <= times[index - 1]!)) {
          throw new RangeError('Animation keyframe times must be finite, non-negative, and strictly increasing.');
        }
        maximumTime = Math.max(maximumTime, times[index]!);
      }
      for (const value of values) {
        if (!Number.isFinite(value)) throw new RangeError('Animation values must be finite.');
      }
      return { node: track.node, property: track.property, times, values, components };
    });
    this.duration = duration ?? maximumTime;
    if (!Number.isFinite(this.duration) || this.duration < maximumTime) {
      throw new RangeError('Animation duration must be finite and at least the final keyframe time.');
    }
  }

  apply(timeSeconds: number): void {
    if (!Number.isFinite(timeSeconds)) throw new RangeError('Animation time must be finite.');
    const time = Math.max(0, Math.min(timeSeconds, this.duration));
    for (const track of this.tracks) {
      if (track.node.isDisposed) continue;
      const lastKey = track.times.length - 1;
      let nextKey = 0;
      while (nextKey < lastKey && track.times[nextKey]! < time) nextKey++;
      const previousKey = time > track.times[lastKey]! ? lastKey : Math.max(0, nextKey - 1);
      if (previousKey === lastKey) nextKey = lastKey;
      const start = track.times[previousKey]!;
      const end = track.times[nextKey]!;
      const amount = end === start ? 0 : (time - start) / (end - start);
      const a = previousKey * track.components;
      const b = nextKey * track.components;
      if (track.property === 'position' || track.property === 'scale') {
        const target = track.property === 'position' ? track.node.position : track.node.scale;
        target.set(
          interpolate(track.values[a]!, track.values[b]!, amount),
          interpolate(track.values[a + 1]!, track.values[b + 1]!, amount),
          interpolate(track.values[a + 2]!, track.values[b + 2]!, amount),
        );
      } else {
        applyQuaternion(track.node.rotation, track.values, a, b, amount);
      }
    }
  }
}

export interface AnimationPlayOptions {
  loop?: boolean;
  speed?: number;
}

export class AnimationPlayer {
  clip: AnimationClip | null = null;
  timeSeconds = 0;
  playing = false;
  finished = false;
  loop = true;
  speed = 1;

  play(clip: AnimationClip, options: AnimationPlayOptions = {}): this {
    const speed = options.speed ?? 1;
    if (!Number.isFinite(speed) || speed < 0) throw new RangeError('Animation playback speed must be finite and non-negative.');
    this.clip = clip;
    this.timeSeconds = 0;
    this.loop = options.loop ?? true;
    this.speed = speed;
    this.playing = true;
    this.finished = false;
    clip.apply(0);
    return this;
  }

  pause(): this {
    this.playing = false;
    return this;
  }

  update(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) {
      throw new RangeError('Animation delta must be finite and non-negative.');
    }
    const clip = this.clip;
    if (!clip || !this.playing) return;
    if (clip.duration === 0) {
      clip.apply(0);
      if (!this.loop) {
        this.playing = false;
        this.finished = true;
      }
      return;
    }
    const nextTime = this.timeSeconds + deltaSeconds * this.speed;
    if (this.loop) {
      this.timeSeconds = nextTime % clip.duration;
    } else {
      this.timeSeconds = Math.min(nextTime, clip.duration);
      if (nextTime >= clip.duration) {
        this.playing = false;
        this.finished = true;
      }
    }
    clip.apply(this.timeSeconds);
  }
}

function interpolate(start: number, end: number, amount: number): number {
  return start + (end - start) * amount;
}

function applyQuaternion(
  target: Quaternion,
  values: Float32Array,
  a: number,
  b: number,
  amount: number,
): void {
  let bx = values[b]!;
  let by = values[b + 1]!;
  let bz = values[b + 2]!;
  let bw = values[b + 3]!;
  const ax = values[a]!;
  const ay = values[a + 1]!;
  const az = values[a + 2]!;
  const aw = values[a + 3]!;
  let dot = ax * bx + ay * by + az * bz + aw * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx; by = -by; bz = -bz; bw = -bw;
  }
  if (dot > 0.9995) {
    target.set(
      interpolate(ax, bx, amount),
      interpolate(ay, by, amount),
      interpolate(az, bz, amount),
      interpolate(aw, bw, amount),
    ).normalize();
    return;
  }
  const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
  const sine = Math.sin(angle);
  const startWeight = Math.sin((1 - amount) * angle) / sine;
  const endWeight = Math.sin(amount * angle) / sine;
  target.set(
    ax * startWeight + bx * endWeight,
    ay * startWeight + by * endWeight,
    az * startWeight + bz * endWeight,
    aw * startWeight + bw * endWeight,
  ).normalize();
}
