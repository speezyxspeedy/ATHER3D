import { Vector3, clamp } from '@aether3d/math';
import { WaterSurface } from './WaterSurface.js';

export interface ShallowWaterOptions {
  readonly cols?: number;
  readonly rows?: number;
  readonly width?: number;
  readonly depth?: number;
  readonly waveSpeed?: number;
  readonly damping?: number;
}

export interface WaterDroplet {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
}

/**
 * Physically-based 2D shallow-water wave heightfield PDE solver (discrete wave equation
 * with solid obstacle boundary masking, directional splash impulses, droplets, and mesh sync).
 * Distinct from analytic sinusoidal/Gerstner waves (`WaterSurface`).
 */
export class ShallowWaterField {
  readonly simulationType = 'shallow_water_pde' as const;
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly depth: number;
  readonly waveSpeed: number;
  readonly damping: number;

  readonly heights: Float32Array;
  private readonly velocities: Float32Array;
  private readonly obstacles: Uint8Array;
  readonly droplets: WaterDroplet[] = [];

  constructor(options: ShallowWaterOptions = {}) {
    this.cols = Math.max(8, Math.round(options.cols ?? 48));
    this.rows = Math.max(8, Math.round(options.rows ?? 48));
    this.width = Math.max(2, options.width ?? 24);
    this.depth = Math.max(2, options.depth ?? 24);
    this.waveSpeed = Math.max(0.5, options.waveSpeed ?? 5.5);
    this.damping = clamp(options.damping ?? 0.985, 0.8, 0.9999);

    const n = this.cols * this.rows;
    this.heights = new Float32Array(n);
    this.velocities = new Float32Array(n);
    this.obstacles = new Uint8Array(n);
  }

  setObstacleCircle(worldX: number, worldZ: number, radius: number, blocked = true): void {
    const rSq = radius * radius;
    for (let z = 0; z < this.rows; z++) {
      const wz = (z / (this.rows - 1) - 0.5) * this.depth;
      for (let x = 0; x < this.cols; x++) {
        const wx = (x / (this.cols - 1) - 0.5) * this.width;
        const dx = wx - worldX;
        const dz = wz - worldZ;
        if (dx * dx + dz * dz <= rSq) {
          this.obstacles[z * this.cols + x] = blocked ? 1 : 0;
        }
      }
    }
  }

  addSplashImpulse(worldX: number, worldZ: number, radius = 1.6, strength = -0.85, spawnDroplets = true): void {
    const invR = 1 / Math.max(0.15, radius);
    for (let z = 1; z < this.rows - 1; z++) {
      const wz = (z / (this.rows - 1) - 0.5) * this.depth;
      for (let x = 1; x < this.cols - 1; x++) {
        const wx = (x / (this.cols - 1) - 0.5) * this.width;
        const dist = Math.hypot(wx - worldX, wz - worldZ);
        if (dist > radius) continue;
        const idx = z * this.cols + x;
        if (this.obstacles[idx]) continue;
        const falloff = Math.cos((dist * invR) * Math.PI * 0.5);
        this.velocities[idx] = (this.velocities[idx] ?? 0) + strength * falloff;
      }
    }

    if (spawnDroplets) {
      const count = Math.min(12, Math.max(3, Math.round(Math.abs(strength) * 6)));
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        this.droplets.push({
          x: worldX,
          y: 0.08,
          z: worldZ,
          vx: Math.cos(a) * (1.2 + Math.abs(strength)),
          vy: 2.2 + Math.abs(strength) * 1.4,
          vz: Math.sin(a) * (1.2 + Math.abs(strength)),
          life: 0.75,
        });
      }
    }
  }

  step(dt: number): void {
    const safeDt = Math.min(0.032, Math.max(0.001, dt));
    const dx = this.width / (this.cols - 1);
    const c2dt = Math.min(0.45, (this.waveSpeed * this.waveSpeed * safeDt) / (dx * dx));

    for (let z = 1; z < this.rows - 1; z++) {
      for (let x = 1; x < this.cols - 1; x++) {
        const idx = z * this.cols + x;
        if (this.obstacles[idx]) {
          this.heights[idx] = 0;
          this.velocities[idx] = 0;
          continue;
        }
        const hC = this.heights[idx]!;
        const hL = this.obstacles[idx - 1] ? hC : this.heights[idx - 1]!;
        const hR = this.obstacles[idx + 1] ? hC : this.heights[idx + 1]!;
        const hD = this.obstacles[idx - this.cols] ? hC : this.heights[idx - this.cols]!;
        const hU = this.obstacles[idx + this.cols] ? hC : this.heights[idx + this.cols]!;
        const laplacian = hL + hR + hD + hU - 4 * hC;
        this.velocities[idx] = (this.velocities[idx]! + laplacian * c2dt * 60) * this.damping;
      }
    }

    for (let z = 1; z < this.rows - 1; z++) {
      for (let x = 1; x < this.cols - 1; x++) {
        const idx = z * this.cols + x;
        if (this.obstacles[idx]) continue;
        this.heights[idx] = clamp(this.heights[idx]! + this.velocities[idx]! * safeDt, -2.5, 2.5);
      }
    }

    // Update splash droplets
    for (let i = this.droplets.length - 1; i >= 0; i--) {
      const d = this.droplets[i]!;
      d.life -= safeDt;
      if (d.life <= 0 || d.y < 0) {
        this.droplets.splice(i, 1);
        continue;
      }
      d.vy -= 9.81 * safeDt;
      d.x += d.vx * safeDt;
      d.y += d.vy * safeDt;
      d.z += d.vz * safeDt;
    }
  }

  sampleHeightAt(worldX: number, worldZ: number): number {
    const u = clamp(worldX / this.width + 0.5, 0, 1) * (this.cols - 1);
    const v = clamp(worldZ / this.depth + 0.5, 0, 1) * (this.rows - 1);
    const x0 = Math.floor(u);
    const z0 = Math.floor(v);
    const x1 = Math.min(this.cols - 1, x0 + 1);
    const z1 = Math.min(this.rows - 1, z0 + 1);
    const tx = u - x0;
    const tz = v - z0;
    const h00 = this.heights[z0 * this.cols + x0]!;
    const h10 = this.heights[z0 * this.cols + x1]!;
    const h01 = this.heights[z1 * this.cols + x0]!;
    const h11 = this.heights[z1 * this.cols + x1]!;
    return (h00 * (1 - tx) + h10 * tx) * (1 - tz) + (h01 * (1 - tx) + h11 * tx) * tz;
  }

  /**
   * Projects live shallow-water heights + central-difference normals directly onto a WaterSurface mesh.
   */
  applyToWaterSurface(water: WaterSurface, additive = true): void {
    const posAttr = water.geometry.getAttribute('position');
    const nrmAttr = water.geometry.getAttribute('normal');
    if (!posAttr || !nrmAttr) return;
    const nVec = new Vector3();
    const dx = this.width / (this.cols - 1);
    const dz = this.depth / (this.rows - 1);

    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.array[i * 3]!;
      const wz = posAttr.array[i * 3 + 2]!;
      const h = this.sampleHeightAt(wx, wz);
      posAttr.array[i * 3 + 1] = additive ? posAttr.array[i * 3 + 1]! + h : h;

      const hL = this.sampleHeightAt(wx - dx, wz);
      const hR = this.sampleHeightAt(wx + dx, wz);
      const hD = this.sampleHeightAt(wx, wz - dz);
      const hU = this.sampleHeightAt(wx, wz + dz);
      nVec.set((hL - hR) / (2 * dx), 1, (hD - hU) / (2 * dz)).normalize();
      nrmAttr.array[i * 3] = nVec.x;
      nrmAttr.array[i * 3 + 1] = nVec.y;
      nrmAttr.array[i * 3 + 2] = nVec.z;
    }
    water.geometry.version++;
    water.geometry.boundsDirty = true;
  }
}
