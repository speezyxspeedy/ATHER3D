import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Material, MeshStandardMaterial } from '@aether3d/materials';
import { Color, Vector3 } from '@aether3d/math';
import { Mesh } from '@aether3d/scene';

export interface WaveOctave {
  directionX: number;
  directionZ: number;
  amplitude: number;
  wavelength: number;
  speed: number;
}

export interface WaterSurfaceOptions {
  width?: number;
  depth?: number;
  segmentsX?: number;
  segmentsZ?: number;
  color?: Color | number | string;
  opacity?: number;
  waves?: readonly WaveOctave[];
  material?: Material;
}

const DEFAULT_WAVES: readonly WaveOctave[] = [
  { directionX: 0.85, directionZ: 0.52, amplitude: 0.14, wavelength: 6.5, speed: 1.6 },
  { directionX: -0.45, directionZ: 0.89, amplitude: 0.08, wavelength: 3.8, speed: 2.2 },
];

export class WaterSurface extends Mesh {
  readonly width: number;
  readonly depth: number;
  readonly segmentsX: number;
  readonly segmentsZ: number;
  readonly waves: WaveOctave[];

  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private waterDisposed = false;

  constructor(options: WaterSurfaceOptions = {}) {
    const width = options.width ?? 24;
    const depth = options.depth ?? 24;
    const segmentsX = options.segmentsX ?? 24;
    const segmentsZ = options.segmentsZ ?? 24;
    if (width <= 0 || depth <= 0) throw new RangeError('WaterSurface dimensions must be positive.');
    if (!Number.isInteger(segmentsX) || segmentsX < 1 || !Number.isInteger(segmentsZ) || segmentsZ < 1) {
      throw new RangeError('WaterSurface segments must be positive integers.');
    }

    const cols = segmentsX + 1;
    const rows = segmentsZ + 1;
    const vertexCount = cols * rows;
    const positions = new Float32Array(vertexCount * 3);
    const normals = new Float32Array(vertexCount * 3);
    const uvs = new Float32Array(vertexCount * 2);
    const indices = new Uint32Array(segmentsX * segmentsZ * 6);

    for (let z = 0; z < rows; z++) {
      const v = z / segmentsZ;
      for (let x = 0; x < cols; x++) {
        const u = x / segmentsX;
        const idx = z * cols + x;
        positions[idx * 3] = (u - 0.5) * width;
        positions[idx * 3 + 1] = 0;
        positions[idx * 3 + 2] = (v - 0.5) * depth;
        normals[idx * 3 + 1] = 1;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    let ptr = 0;
    for (let z = 0; z < segmentsZ; z++) {
      for (let x = 0; x < segmentsX; x++) {
        const a = z * cols + x;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices[ptr++] = a;
        indices[ptr++] = c;
        indices[ptr++] = b;
        indices[ptr++] = b;
        indices[ptr++] = c;
        indices[ptr++] = d;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
    geometry.setIndex(indices);

    const material =
      options.material ??
      new MeshStandardMaterial({
        color: options.color ?? 0x1d7ea8,
        alphaMode: 'blend',
        opacity: options.opacity ?? 0.82,
        roughness: 0.08,
        metalness: 0.12,
        side: 'double',
      });

    super(geometry, material);
    this.width = width;
    this.depth = depth;
    this.segmentsX = segmentsX;
    this.segmentsZ = segmentsZ;
    this.waves = (options.waves ?? DEFAULT_WAVES).map((w) => ({ ...w }));
    this.positions = positions;
    this.normals = normals;
    this.update(0);
  }

  getHeightAt(x: number, z: number, time: number): number {
    let y = 0;
    for (const wave of this.waves) {
      const k = (Math.PI * 2) / Math.max(wave.wavelength, 0.001);
      const len = Math.hypot(wave.directionX, wave.directionZ) || 1;
      const dx = wave.directionX / len;
      const dz = wave.directionZ / len;
      y += wave.amplitude * Math.sin(k * (dx * x + dz * z) + wave.speed * time);
    }
    return this.position.y + y;
  }

  update(time: number): void {
    if (this.waterDisposed) throw new Error('Cannot update a disposed WaterSurface.');
    if (!Number.isFinite(time)) throw new RangeError('WaterSurface time must be finite.');

    const cols = this.segmentsX + 1;
    const rows = this.segmentsZ + 1;
    const normalScratch = new Vector3();

    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < cols; x++) {
        const idx = z * cols + x;
        const px = this.positions[idx * 3]!;
        const pz = this.positions[idx * 3 + 2]!;
        let height = 0;
        let dYdX = 0;
        let dYdZ = 0;
        for (const wave of this.waves) {
          const k = (Math.PI * 2) / Math.max(wave.wavelength, 0.001);
          const len = Math.hypot(wave.directionX, wave.directionZ) || 1;
          const dx = wave.directionX / len;
          const dz = wave.directionZ / len;
          const phase = k * (dx * px + dz * pz) + wave.speed * time;
          height += wave.amplitude * Math.sin(phase);
          const slope = wave.amplitude * k * Math.cos(phase);
          dYdX += slope * dx;
          dYdZ += slope * dz;
        }
        this.positions[idx * 3 + 1] = height;
        normalScratch.set(-dYdX, 1, -dYdZ).normalize();
        this.normals[idx * 3] = normalScratch.x;
        this.normals[idx * 3 + 1] = normalScratch.y;
        this.normals[idx * 3 + 2] = normalScratch.z;
      }
    }

    this.geometry.version++;
    this.geometry.boundsDirty = true;
  }

  override dispose(): void {
    if (this.waterDisposed) return;
    this.waterDisposed = true;
    this.geometry.dispose();
    this.material.dispose();
    super.dispose();
  }
}
