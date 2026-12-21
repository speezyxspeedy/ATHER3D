import { PlaneGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Euler, Vector3, clamp } from '@aether3d/math';
import { SceneNode, SurfaceDecalSystem } from '@aether3d/scene';
import { DataTexture } from '@aether3d/textures';

export interface WindBlastWave {
  readonly origin: Vector3;
  readonly startTime: number;
  readonly radiusSpeed: number;
  readonly maxRadius: number;
  readonly strength: number;
}

/**
 * Shared dynamic wind field combining ambient gusts and radial explosion blast pulses.
 */
export class WorldWindField {
  baseDirection = new Vector3(1, 0, 0.35).normalize();
  baseSpeed = 3.2;
  gustAmplitude = 2.4;
  private readonly blasts: WindBlastWave[] = [];

  addBlastPulse(origin: Vector3, currentTime: number, strength = 18, maxRadius = 26): void {
    this.blasts.push({
      origin: origin.clone(),
      startTime: currentTime,
      radiusSpeed: 28,
      maxRadius,
      strength,
    });
  }

  sampleAt(worldPos: Vector3, timeSeconds: number, out = new Vector3()): Vector3 {
    const gust =
      Math.sin(worldPos.x * 0.14 + timeSeconds * 1.9) * 0.6 +
      Math.cos(worldPos.z * 0.17 - timeSeconds * 2.5) * 0.4;
    const speed = this.baseSpeed + gust * this.gustAmplitude;
    out.copy(this.baseDirection).multiplyScalar(speed);

    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]!;
      const age = timeSeconds - b.startTime;
      const frontR = age * b.radiusSpeed;
      if (frontR > b.maxRadius + 4) {
        this.blasts.splice(i, 1);
        continue;
      }
      const dx = worldPos.x - b.origin.x;
      const dz = worldPos.z - b.origin.z;
      const dist = Math.hypot(dx, dz);
      const band = Math.max(0, 1 - Math.abs(dist - frontR) / 3.5);
      if (band > 0 && dist > 1e-4) {
        const push = band * b.strength * (1 - clamp(frontR / b.maxRadius, 0, 1));
        out.x += (dx / dist) * push;
        out.z += (dz / dist) * push;
      }
    }
    return out;
  }
}

/**
 * Dynamic snow, mud, and sand surface displacement grid tracking wheel ruts,
 * bootprints, and blast craters with live DataTexture export.
 */
export class SurfaceDisplacementGrid {
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly depth: number;
  readonly heights: Float32Array;
  readonly texture: DataTexture;
  private readonly texPixels: Uint8Array;

  constructor(cols = 64, rows = 64, width = 32, depth = 32) {
    this.cols = Math.max(8, cols);
    this.rows = Math.max(8, rows);
    this.width = Math.max(2, width);
    this.depth = Math.max(2, depth);
    this.heights = new Float32Array(this.cols * this.rows);
    this.texPixels = new Uint8Array(this.cols * this.rows * 4);
    for (let i = 0; i < this.cols * this.rows; i++) {
      this.texPixels[i * 4] = 255;
      this.texPixels[i * 4 + 1] = 255;
      this.texPixels[i * 4 + 2] = 255;
      this.texPixels[i * 4 + 3] = 255;
    }
    this.texture = new DataTexture(this.cols, this.rows, this.texPixels, { colorSpace: 'linear' });
  }

  stampDepression(worldX: number, worldZ: number, radius = 0.45, depth = 0.16): void {
    const rSq = radius * radius;
    let modified = false;
    for (let z = 0; z < this.rows; z++) {
      const wz = (z / (this.rows - 1) - 0.5) * this.depth;
      for (let x = 0; x < this.cols; x++) {
        const wx = (x / (this.cols - 1) - 0.5) * this.width;
        const dSq = (wx - worldX) * (wx - worldX) + (wz - worldZ) * (wz - worldZ);
        if (dSq > rSq) continue;
        const idx = z * this.cols + x;
        const falloff = 1 - Math.sqrt(dSq) / Math.max(0.05, radius);
        const nextVal = Math.max(-1.0, Math.min(this.heights[idx]!, -depth * falloff));
        if (nextVal !== this.heights[idx]) {
          this.heights[idx] = nextVal;
          const b = Math.round(clamp(1 + nextVal, 0, 1) * 255);
          this.texPixels[idx * 4] = b;
          this.texPixels[idx * 4 + 1] = b;
          this.texPixels[idx * 4 + 2] = b;
          modified = true;
        }
      }
    }
    if (modified) this.texture.update(this.texPixels);
  }

  sampleDisplacementAt(worldX: number, worldZ: number): number {
    const x = Math.round(clamp(worldX / this.width + 0.5, 0, 1) * (this.cols - 1));
    const z = Math.round(clamp(worldZ / this.depth + 0.5, 0, 1) * (this.rows - 1));
    return this.heights[z * this.cols + x] ?? 0;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

/**
 * Interactive hinged door / gate with lock state, smooth opening kinematics, and toggle callbacks.
 */
export class InteractiveDoor {
  isOpen = false;
  locked = false;
  openAngleRad: number;
  currentAngle = 0;
  private readonly yAxis = new Vector3(0, 1, 0);

  constructor(
    readonly id: string,
    readonly pivotNode: SceneNode,
    openAngleDeg = 92,
  ) {
    this.openAngleRad = (openAngleDeg * Math.PI) / 180;
  }

  toggle(): boolean {
    if (this.locked) return false;
    this.isOpen = !this.isOpen;
    return true;
  }

  update(dt: number): void {
    const target = this.isOpen ? this.openAngleRad : 0;
    const blend = 1 - Math.exp(-8 * clamp(dt, 0, 0.1));
    this.currentAngle += (target - this.currentAngle) * blend;
    this.pivotNode.rotation.setFromAxisAngle(this.yAxis, this.currentAngle);
  }
}

/**
 * Distance-driven footprint & tire track emitter stamping surface-aligned decals onto SurfaceDecalSystem.
 */
export class FootprintAndTrackSpawner {
  private lastPos = new Vector3();
  private initialized = false;
  private stepToggle = 1;
  private readonly geo: PlaneGeometry;
  private readonly mat: MeshStandardMaterial;
  readonly up = new Vector3(0, 1, 0);
  count = 0;

  constructor(
    private readonly decals: SurfaceDecalSystem,
    readonly stepStrideMeters = 1.15,
    colorHex = 0x26211d,
  ) {
    this.geo = new PlaneGeometry(0.32, 0.48, 1, 1);
    this.mat = new MeshStandardMaterial({ color: colorHex, roughness: 0.92, metalness: 0.02 });
  }

  update(worldPos: Vector3, forwardYawRad: number, onSurface = true, displacementGrid?: SurfaceDisplacementGrid): boolean {
    if (!onSurface) return false;
    if (!this.initialized) {
      this.lastPos.copy(worldPos);
      this.initialized = true;
      return false;
    }
    const dist = Math.hypot(worldPos.x - this.lastPos.x, worldPos.z - this.lastPos.z);
    if (dist < this.stepStrideMeters) return false;

    this.lastPos.copy(worldPos);
    const sideOffset = this.stepToggle * 0.16;
    this.stepToggle = -this.stepToggle;
    const sx = worldPos.x + Math.cos(forwardYawRad) * sideOffset;
    const sz = worldPos.z - Math.sin(forwardYawRad) * sideOffset;

    const mesh = this.decals.spawnDecal({
      geometry: this.geo,
      material: this.mat,
      point: new Vector3(sx, worldPos.y, sz),
      normal: this.up,
      rollRadians: forwardYawRad,
      scale: 1,
    });
    mesh.setRotationFromEuler(new Euler(-Math.PI / 2, forwardYawRad, 0));
    displacementGrid?.stampDepression(sx, sz, 0.35, 0.14);
    this.count++;
    return true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}
