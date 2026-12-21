import { clamp } from '@aether3d/math';

export interface FluidGridOptions {
  readonly width?: number;
  readonly height?: number;
  readonly cellSize?: number;
  readonly buoyancy?: number;
  readonly dissipation?: number;
  readonly vorticityStrength?: number;
}

export interface FireFlickerOutput {
  readonly colorHex: number;
  readonly intensity: number;
  readonly peakTemp: number;
  readonly averageSmoke: number;
  readonly heatDistortionStrength: number;
}

/**
 * 2D Eulerian incompressible fluid solver simulating smoke, fire temperature,
 * thermal buoyancy, vorticity confinement, wind advection, and synchronized lighting outputs.
 * Clearly designated as a grid-based PDE fluid simulation (`simulationType = 'eulerian_grid_pde'`).
 */
export class FluidSmokeGrid2D {
  readonly simulationType = 'eulerian_grid_pde' as const;
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly buoyancy: number;
  readonly dissipation: number;
  readonly vorticityStrength: number;

  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly smoke: Float32Array;
  readonly temperature: Float32Array;

  private readonly uTmp: Float32Array;
  private readonly vTmp: Float32Array;
  private readonly smokeTmp: Float32Array;
  private readonly tempTmp: Float32Array;
  private readonly div: Float32Array;
  private readonly pressure: Float32Array;
  private readonly curl: Float32Array;

  constructor(options: FluidGridOptions = {}) {
    this.width = Math.max(12, Math.round(options.width ?? 36));
    this.height = Math.max(12, Math.round(options.height ?? 48));
    this.cellSize = Math.max(0.1, options.cellSize ?? 1.0);
    this.buoyancy = options.buoyancy ?? 3.6;
    this.dissipation = clamp(options.dissipation ?? 0.96, 0.8, 0.999);
    this.vorticityStrength = clamp(options.vorticityStrength ?? 1.6, 0, 8);

    const n = this.width * this.height;
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.smoke = new Float32Array(n);
    this.temperature = new Float32Array(n);
    this.uTmp = new Float32Array(n);
    this.vTmp = new Float32Array(n);
    this.smokeTmp = new Float32Array(n);
    this.tempTmp = new Float32Array(n);
    this.div = new Float32Array(n);
    this.pressure = new Float32Array(n);
    this.curl = new Float32Array(n);
  }

  injectPlume(
    normX: number,
    normY: number,
    radiusCells = 3,
    smokeAmt = 0.85,
    tempAmt = 1.0,
    velX = 0,
    velY = 2.4,
  ): void {
    const cx = clamp(normX, 0.05, 0.95) * (this.width - 1);
    const cy = clamp(normY, 0.05, 0.95) * (this.height - 1);
    const rSq = radiusCells * radiusCells;

    for (let y = 1; y < this.height - 1; y++) {
      for (let x = 1; x < this.width - 1; x++) {
        const dSq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (dSq > rSq) continue;
        const w = 1 - Math.sqrt(dSq) / Math.max(0.5, radiusCells);
        const idx = y * this.width + x;
        this.smoke[idx] = clamp(this.smoke[idx]! + smokeAmt * w, 0, 2.5);
        this.temperature[idx] = clamp(this.temperature[idx]! + tempAmt * w, 0, 3.0);
        this.u[idx] = this.u[idx]! + velX * w;
        this.v[idx] = this.v[idx]! + velY * w;
      }
    }
  }

  applyWind(windX: number, windY = 0): void {
    for (let i = 0; i < this.u.length; i++) {
      this.u[i] = this.u[i]! + windX;
      this.v[i] = this.v[i]! + windY;
    }
  }

  step(dt: number): void {
    const safeDt = Math.min(0.04, Math.max(0.002, dt));
    const w = this.width;
    const h = this.height;

    // 1. Buoyancy & vorticity confinement
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const dvDx = (this.v[idx + 1]! - this.v[idx - 1]!) * 0.5;
        const duDy = (this.u[idx + w]! - this.u[idx - w]!) * 0.5;
        this.curl[idx] = dvDx - duDy;
      }
    }

    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        this.v[idx] = this.v[idx]! + (this.temperature[idx]! * this.buoyancy - this.smoke[idx]! * 0.35) * safeDt;
        const dwDx = (Math.abs(this.curl[idx + 1]!) - Math.abs(this.curl[idx - 1]!)) * 0.5;
        const dwDy = (Math.abs(this.curl[idx + w]!) - Math.abs(this.curl[idx - w]!)) * 0.5;
        const len = Math.max(1e-4, Math.hypot(dwDx, dwDy));
        this.u[idx] = this.u[idx]! + (dwDy / len) * this.curl[idx]! * this.vorticityStrength * safeDt;
        this.v[idx] = this.v[idx]! - (dwDx / len) * this.curl[idx]! * this.vorticityStrength * safeDt;
      }
    }

    // 2. Pressure projection (incompressible flow)
    this.pressure.fill(0);
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        this.div[idx] = -0.5 * (this.u[idx + 1]! - this.u[idx - 1]! + this.v[idx + w]! - this.v[idx - w]!);
      }
    }
    for (let iter = 0; iter < 14; iter++) {
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const idx = y * w + x;
          this.pressure[idx] =
            (this.div[idx]! +
              this.pressure[idx - 1]! +
              this.pressure[idx + 1]! +
              this.pressure[idx - w]! +
              this.pressure[idx + w]!) *
            0.25;
        }
      }
    }
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        this.u[idx] = this.u[idx]! - 0.5 * (this.pressure[idx + 1]! - this.pressure[idx - 1]!);
        this.v[idx] = this.v[idx]! - 0.5 * (this.pressure[idx + w]! - this.pressure[idx - w]!);
      }
    }

    // 3. Semi-Lagrangian advection
    this.advect(this.u, this.uTmp, safeDt, 0.99);
    this.advect(this.v, this.vTmp, safeDt, 0.99);
    this.advect(this.smoke, this.smokeTmp, safeDt, this.dissipation);
    this.advect(this.temperature, this.tempTmp, safeDt, Math.max(0.82, this.dissipation - 0.05));
    this.u.set(this.uTmp);
    this.v.set(this.vTmp);
    this.smoke.set(this.smokeTmp);
    this.temperature.set(this.tempTmp);
  }

  private advect(field: Float32Array, dst: Float32Array, dt: number, decay: number): void {
    const w = this.width;
    const h = this.height;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const idx = y * w + x;
        const sx = clamp(x - this.u[idx]! * dt / this.cellSize, 0.5, w - 1.5);
        const sy = clamp(y - this.v[idx]! * dt / this.cellSize, 0.5, h - 1.5);
        const x0 = Math.floor(sx);
        const y0 = Math.floor(sy);
        const fx = sx - x0;
        const fy = sy - y0;
        const a = field[y0 * w + x0]!;
        const b = field[y0 * w + x0 + 1]!;
        const c = field[(y0 + 1) * w + x0]!;
        const d = field[(y0 + 1) * w + x0 + 1]!;
        dst[idx] = ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) * decay;
      }
    }
  }

  /**
   * Computes lighting intensity, blackbody fire tint, and heat distortion magnitude from live fluid grid state.
   */
  evaluateCombustionOutputs(): FireFlickerOutput {
    let peakTemp = 0;
    let sumSmoke = 0;
    let sumTemp = 0;
    for (let i = 0; i < this.smoke.length; i++) {
      const t = this.temperature[i]!;
      if (t > peakTemp) peakTemp = t;
      sumTemp += t;
      sumSmoke += this.smoke[i]!;
    }
    const n = Math.max(1, this.smoke.length);
    const avgTemp = sumTemp / n;
    const avgSmoke = sumSmoke / n;
    const intensity = clamp(peakTemp * 6.5 + avgTemp * 14, 0, 28);
    const heatMix = clamp(peakTemp * 0.55, 0, 1);
    const r = 255;
    const g = Math.round(92 + heatMix * 124);
    const b = Math.round(28 + heatMix * 76);
    const colorHex = (r << 16) | (g << 8) | b;
    return {
      colorHex,
      intensity,
      peakTemp,
      averageSmoke: avgSmoke,
      heatDistortionStrength: clamp(avgTemp * 1.4, 0, 0.65),
    };
  }

  /**
   * Encodes temperature/smoke field cleanly to RGBA8 image bytes for DataTexture upload.
   */
  toRgbaSmokeTextureBytes(out = new Uint8Array(this.width * this.height * 4)): Uint8Array {
    for (let i = 0; i < this.width * this.height; i++) {
      const s = clamp(this.smoke[i]!, 0, 1);
      const t = clamp(this.temperature[i]!, 0, 1);
      const p = i * 4;
      out[p] = Math.round(clamp(s * 0.45 + t * 0.98, 0, 1) * 255);
      out[p + 1] = Math.round(clamp(s * 0.42 + t * t * 0.72, 0, 1) * 255);
      out[p + 2] = Math.round(clamp(s * 0.44 + t * 0.22, 0, 1) * 255);
      out[p + 3] = Math.round(clamp(Math.max(s, t) * 0.95, 0, 1) * 255);
    }
    return out;
  }
}
