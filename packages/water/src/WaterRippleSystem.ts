/**
 * WaterRippleSystem — ring-buffer emitter and analytical evaluator for
 * concentric water ripple events.
 *
 * Adapted from cortiz2894/stylized-components `rippleStore.ts`
 * (MIT License, Copyright (c) 2026 Christian Ortiz).
 */

export const MAX_WATER_RIPPLES = 8;

export interface WaterRippleEvent {
  x: number;
  z: number;
  t: number;
}

export interface WaterRippleConfig {
  /** Ring expansion speed in world units per second. */
  speed: number;
  /** Ring line thickness in world units. */
  width: number;
  /** Exponential fade rate over elapsed time. */
  decay: number;
  /** Visual intensity multiplier. */
  strength: number;
  /** Number of concentric rings per event. */
  rings: number;
  /** Time offset between consecutive rings in seconds. */
  spacing: number;
}

export const DEFAULT_WATER_RIPPLE_CONFIG: WaterRippleConfig = {
  speed: 1.5,
  width: 0.12,
  decay: 1.6,
  strength: 5.5,
  rings: 2,
  spacing: 1.0,
};

export interface PackedRippleUniforms {
  centers: Float32Array;
  times: Float32Array;
  count: number;
}

export class WaterRippleSystem {
  private readonly buffer: WaterRippleEvent[] = [];
  private config: WaterRippleConfig;

  constructor(config: Partial<WaterRippleConfig> = {}) {
    this.config = { ...DEFAULT_WATER_RIPPLE_CONFIG, ...config };
  }

  /** Emit a new ripple at world `(x, z)` at timestamp `t` (seconds). */
  addRipple(x: number, z: number, t: number): void {
    if (this.buffer.length >= MAX_WATER_RIPPLES) {
      this.buffer.shift();
    }
    this.buffer.push({ x, z, t });
  }

  /** Read-only view of active ripples. */
  getRipples(): readonly WaterRippleEvent[] {
    return this.buffer;
  }

  /** Update ripple visual configuration (undefined fields are ignored). */
  setConfig(partial: Partial<WaterRippleConfig>): void {
    if (partial.speed !== undefined) this.config.speed = partial.speed;
    if (partial.width !== undefined) this.config.width = partial.width;
    if (partial.decay !== undefined) this.config.decay = partial.decay;
    if (partial.strength !== undefined) this.config.strength = partial.strength;
    if (partial.rings !== undefined) this.config.rings = partial.rings;
    if (partial.spacing !== undefined) this.config.spacing = partial.spacing;
  }

  getConfig(): Readonly<WaterRippleConfig> {
    return this.config;
  }

  /** Remove ripples whose visual energy has decayed below `minAmplitude`. */
  pruneExpired(currentTime: number, minAmplitude = 0.01): void {
    const maxAge =
      -Math.log(Math.max(minAmplitude, 1e-4)) / Math.max(this.config.decay, 0.01) +
      Math.max(0, this.config.rings - 1) * this.config.spacing;
    for (let i = this.buffer.length - 1; i >= 0; i--) {
      const entry = this.buffer[i];
      if (entry && currentTime - entry.t > maxAge) {
        this.buffer.splice(i, 1);
      }
    }
  }

  /** Analytical concentric ring intensity at `(worldX, worldZ)` at `currentTime`. */
  evaluateAt(worldX: number, worldZ: number, currentTime: number): number {
    let total = 0;
    const { speed, width, decay, strength, rings, spacing } = this.config;
    const halfWidth = Math.max(width * 0.5, 1e-4);

    for (const ripple of this.buffer) {
      const dx = worldX - ripple.x;
      const dz = worldZ - ripple.z;
      const dist = Math.hypot(dx, dz);
      for (let r = 0; r < rings; r++) {
        const age = currentTime - (ripple.t + r * spacing);
        if (age < 0) continue;
        const radius = age * speed;
        const delta = Math.abs(dist - radius);
        if (delta >= halfWidth) continue;
        const ringProfile = 1 - delta / halfWidth;
        const fade = Math.exp(-age * decay);
        total += ringProfile * ringProfile * fade * strength;
      }
    }
    return total;
  }

  /** Pack active ripples into fixed-size typed arrays suitable for GPU uniforms. */
  packUniforms(): PackedRippleUniforms {
    const centers = new Float32Array(MAX_WATER_RIPPLES * 2);
    const times = new Float32Array(MAX_WATER_RIPPLES);
    const count = Math.min(this.buffer.length, MAX_WATER_RIPPLES);
    for (let i = 0; i < count; i++) {
      const ripple = this.buffer[i]!;
      centers[i * 2] = ripple.x;
      centers[i * 2 + 1] = ripple.z;
      times[i] = ripple.t;
    }
    return { centers, times, count };
  }

  clear(): void {
    this.buffer.length = 0;
  }
}

export const defaultWaterRippleSystem = new WaterRippleSystem();
