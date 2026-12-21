/**
 * Stylized Voronoi cel-shaded water configuration presets and 2D ping-pong wave equation solver.
 *
 * Concepts and Voronoi water parameterization adapted from cortiz2894/stylized-components
 * (`waterFloor` & `WaterWaveSimulation`, MIT License, Copyright (c) 2026 Christian Ortiz).
 */

export type StylizedWaterPresetName =
  | 'anime_lagoon'
  | 'shallow_pond'
  | 'tropical_reef'
  | 'moonlit_cove';

export interface StylizedWaterConfig {
  scale: number;
  smoothness: number;
  edgeThreshold: number;
  edgeSoftness: number;
  flowX: number;
  flowZ: number;
  cellSpeed: number;
  distortAmount: number;
  deepColor: readonly [number, number, number];
  midColor: readonly [number, number, number];
  highlightColor: readonly [number, number, number];
  opacity: number;
  causticIntensity: number;
  sparkleDensity: number;
  sparkleThreshold: number;
  waveHeight: number;
  waveSpeed: number;
}

export const STYLIZED_WATER_PRESETS: Record<StylizedWaterPresetName, StylizedWaterConfig> = {
  anime_lagoon: {
    scale: 1.6,
    smoothness: 0.28,
    edgeThreshold: 0.08,
    edgeSoftness: 0.04,
    flowX: 0.14,
    flowZ: 0.09,
    cellSpeed: 1.15,
    distortAmount: 0.45,
    deepColor: [0.05, 0.36, 0.62],
    midColor: [0.16, 0.66, 0.85],
    highlightColor: [0.92, 0.99, 1.0],
    opacity: 0.86,
    causticIntensity: 0.72,
    sparkleDensity: 0.65,
    sparkleThreshold: 0.86,
    waveHeight: 0.12,
    waveSpeed: 1.2,
  },
  shallow_pond: {
    scale: 2.1,
    smoothness: 0.32,
    edgeThreshold: 0.1,
    edgeSoftness: 0.05,
    flowX: 0.05,
    flowZ: 0.04,
    cellSpeed: 0.85,
    distortAmount: 0.3,
    deepColor: [0.08, 0.34, 0.38],
    midColor: [0.22, 0.58, 0.56],
    highlightColor: [0.85, 0.96, 0.93],
    opacity: 0.8,
    causticIntensity: 0.55,
    sparkleDensity: 0.4,
    sparkleThreshold: 0.9,
    waveHeight: 0.06,
    waveSpeed: 0.9,
  },
  tropical_reef: {
    scale: 1.4,
    smoothness: 0.24,
    edgeThreshold: 0.07,
    edgeSoftness: 0.03,
    flowX: 0.18,
    flowZ: -0.1,
    cellSpeed: 1.35,
    distortAmount: 0.52,
    deepColor: [0.02, 0.42, 0.68],
    midColor: [0.12, 0.82, 0.88],
    highlightColor: [0.96, 1.0, 1.0],
    opacity: 0.84,
    causticIntensity: 0.9,
    sparkleDensity: 0.85,
    sparkleThreshold: 0.82,
    waveHeight: 0.16,
    waveSpeed: 1.4,
  },
  moonlit_cove: {
    scale: 1.5,
    smoothness: 0.35,
    edgeThreshold: 0.09,
    edgeSoftness: 0.06,
    flowX: 0.07,
    flowZ: 0.05,
    cellSpeed: 0.75,
    distortAmount: 0.38,
    deepColor: [0.03, 0.09, 0.22],
    midColor: [0.11, 0.26, 0.48],
    highlightColor: [0.76, 0.88, 1.0],
    opacity: 0.9,
    causticIntensity: 0.35,
    sparkleDensity: 0.7,
    sparkleThreshold: 0.84,
    waveHeight: 0.1,
    waveSpeed: 0.95,
  },
};

export function createStylizedWaterConfig(
  preset: StylizedWaterPresetName = 'anime_lagoon',
  overrides: Partial<StylizedWaterConfig> = {},
): StylizedWaterConfig {
  return {
    ...STYLIZED_WATER_PRESETS[preset],
    ...overrides,
  };
}

export interface WaveSimulation2DOptions {
  resolution?: number;
  speed?: number;
  damping?: number;
  borderWidth?: number;
}

/**
 * 2D discrete wave equation solver (`h_next = 2*h_cur - h_prev + c^2 * laplacian`)
 * with absorbing borders and local impulse injection.
 */
export class WaveSimulation2D {
  readonly resolution: number;
  speed: number;
  damping: number;
  borderWidth: number;
  private cur: Float32Array;
  private prev: Float32Array;
  private next: Float32Array;

  constructor(options: WaveSimulation2DOptions = {}) {
    this.resolution = Math.max(8, Math.floor(options.resolution ?? 64));
    this.speed = options.speed ?? 0.22;
    this.damping = options.damping ?? 0.985;
    this.borderWidth = options.borderWidth ?? 0.08;
    const count = this.resolution * this.resolution;
    this.cur = new Float32Array(count);
    this.prev = new Float32Array(count);
    this.next = new Float32Array(count);
  }

  /** Inject a radial displacement at normalized `[0, 1]` coordinates `(u, v)`. */
  inject(u: number, v: number, amplitude: number, radiusNormalized = 0.05): void {
    const res = this.resolution;
    const cx = u * (res - 1);
    const cy = v * (res - 1);
    const radPx = Math.max(1, radiusNormalized * res);
    const minX = Math.max(1, Math.floor(cx - radPx));
    const maxX = Math.min(res - 2, Math.ceil(cx + radPx));
    const minY = Math.max(1, Math.floor(cy - radPx));
    const maxY = Math.min(res - 2, Math.ceil(cy + radPx));

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > radPx) continue;
        const falloff = 1 - dist / radPx;
        const idx = y * res + x;
        const current = this.cur[idx] ?? 0;
        this.cur[idx] = Math.max(-1, Math.min(1, current + amplitude * falloff * falloff));
      }
    }
  }

  /** Advance the wave heightfield by one simulation step. */
  step(substeps = 1): void {
    const res = this.resolution;
    const c2 = Math.min(0.45, Math.max(0.0, this.speed));
    const bw = Math.max(0.001, this.borderWidth);

    for (let s = 0; s < substeps; s++) {
      for (let y = 1; y < res - 1; y++) {
        const ny = y / (res - 1);
        for (let x = 1; x < res - 1; x++) {
          const nx = x / (res - 1);
          const idx = y * res + x;
          const h = this.cur[idx] ?? 0;
          const p = this.prev[idx] ?? 0;
          const left = this.cur[idx - 1] ?? 0;
          const right = this.cur[idx + 1] ?? 0;
          const up = this.cur[idx + res] ?? 0;
          const down = this.cur[idx - res] ?? 0;
          const laplacian = left + right + up + down - 4 * h;

          let hNext = (2 * h - p + c2 * laplacian) * this.damping;
          const edge = Math.min(Math.min(nx, 1 - nx), Math.min(ny, 1 - ny));
          if (edge < bw) {
            const t = edge / bw;
            hNext *= t * t * (3 - 2 * t);
          }
          this.next[idx] = Math.max(-1, Math.min(1, hNext));
        }
      }

      const oldPrev = this.prev;
      this.prev = this.cur;
      this.cur = this.next;
      this.next = oldPrev;
    }
  }

  /** Bilinearly sample wave height at normalized `[0, 1]` coordinates `(u, v)`. */
  sampleHeight(u: number, v: number): number {
    const res = this.resolution;
    const fx = Math.max(0, Math.min(1, u)) * (res - 1);
    const fy = Math.max(0, Math.min(1, v)) * (res - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(res - 1, x0 + 1);
    const y1 = Math.min(res - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;

    const h00 = this.cur[y0 * res + x0] ?? 0;
    const h10 = this.cur[y0 * res + x1] ?? 0;
    const h01 = this.cur[y1 * res + x0] ?? 0;
    const h11 = this.cur[y1 * res + x1] ?? 0;
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    return hx0 + (hx1 - hx0) * ty;
  }

  getHeightField(): Float32Array {
    return this.cur;
  }

  clear(): void {
    this.cur.fill(0);
    this.prev.fill(0);
    this.next.fill(0);
  }
}
