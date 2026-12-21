import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { Material, MeshStandardMaterial } from '@aether3d/materials';
import { Vector3, lerp, smoothstep } from '@aether3d/math';
import { Mesh } from '@aether3d/scene';
import { SeededRandom } from '@aether3d/utils';

export interface FbmOptions {
  octaves?: number;
  lacunarity?: number;
  persistence?: number;
  frequency?: number;
}

export class Noise2D {
  private readonly perm: Uint8Array;

  constructor(seed = 0x517cc1b7) {
    const rng = new SeededRandom(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = rng.int(0, i + 1);
      const tmp = p[i]!;
      p[i] = p[j]!;
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]!;
  }

  sample(x: number, y: number): number {
    const xi = Math.floor(x) & 255;
    const yi = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = smoothstep(0, 1, xf);
    const v = smoothstep(0, 1, yf);

    const aa = this.hash(xi, yi);
    const ab = this.hash(xi, yi + 1);
    const ba = this.hash(xi + 1, yi);
    const bb = this.hash(xi + 1, yi + 1);

    const x1 = lerp(aa, ba, u);
    const x2 = lerp(ab, bb, u);
    return lerp(x1, x2, v) * 2 - 1;
  }

  fbm(x: number, y: number, options: FbmOptions = {}): number {
    const octaves = options.octaves ?? 4;
    const lacunarity = options.lacunarity ?? 2;
    const persistence = options.persistence ?? 0.5;
    let frequency = options.frequency ?? 1;
    let amplitude = 1;
    let total = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += this.sample(x * frequency, y * frequency) * amplitude;
      norm += amplitude;
      amplitude *= persistence;
      frequency *= lacunarity;
    }
    return norm === 0 ? 0 : total / norm;
  }

  private hash(x: number, y: number): number {
    const idx = this.perm[(this.perm[x & 255]! + (y & 255)) & 255]!;
    return idx / 255;
  }
}

export class Heightmap {
  readonly data: Float32Array;

  constructor(
    readonly columns: number,
    readonly rows: number,
    data?: Float32Array,
  ) {
    if (!Number.isInteger(columns) || columns < 2 || !Number.isInteger(rows) || rows < 2) {
      throw new RangeError('Heightmap dimensions must be integers >= 2.');
    }
    if (data && data.length !== columns * rows) {
      throw new RangeError(`Heightmap data length ${data.length} does not match ${columns * rows}.`);
    }
    this.data = data ? new Float32Array(data) : new Float32Array(columns * rows);
  }

  static fromNoise(
    columns: number,
    rows: number,
    noise: Noise2D,
    options: FbmOptions & { scale?: number; amplitude?: number; offsetX?: number; offsetZ?: number } = {},
  ): Heightmap {
    const map = new Heightmap(columns, rows);
    const scale = options.scale ?? 0.08;
    const amplitude = options.amplitude ?? 6;
    const offsetX = options.offsetX ?? 0;
    const offsetZ = options.offsetZ ?? 0;
    for (let z = 0; z < rows; z++) {
      for (let x = 0; x < columns; x++) {
        map.data[z * columns + x] = noise.fbm((x + offsetX) * scale, (z + offsetZ) * scale, options) * amplitude;
      }
    }
    return map;
  }

  getAt(col: number, row: number): number {
    const c = Math.max(0, Math.min(this.columns - 1, col));
    const r = Math.max(0, Math.min(this.rows - 1, row));
    return this.data[r * this.columns + c]!;
  }

  sampleHeight(u: number, v: number): number {
    const fx = Math.max(0, Math.min(1, u)) * (this.columns - 1);
    const fz = Math.max(0, Math.min(1, v)) * (this.rows - 1);
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(this.columns - 1, x0 + 1);
    const z1 = Math.min(this.rows - 1, z0 + 1);
    const tx = fx - x0;
    const tz = fz - z0;

    const h00 = this.getAt(x0, z0);
    const h10 = this.getAt(x1, z0);
    const h01 = this.getAt(x0, z1);
    const h11 = this.getAt(x1, z1);
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  sampleNormal(u: number, v: number, width: number, depth: number, target = new Vector3()): Vector3 {
    const stepU = 1 / (this.columns - 1);
    const stepV = 1 / (this.rows - 1);
    const hL = this.sampleHeight(u - stepU, v);
    const hR = this.sampleHeight(u + stepU, v);
    const hD = this.sampleHeight(u, v - stepV);
    const hU = this.sampleHeight(u, v + stepV);
    const dx = (2 * width) / (this.columns - 1);
    const dz = (2 * depth) / (this.rows - 1);
    return target.set((hL - hR) / dx, 1, (hD - hU) / dz).normalize();
  }
}

export interface TerrainChunkOptions {
  width?: number;
  depth?: number;
  segmentsX?: number;
  segmentsZ?: number;
  material?: Material;
}

export class TerrainChunk extends Mesh {
  readonly width: number;
  readonly depth: number;
  readonly segmentsX: number;
  readonly segmentsZ: number;
  private chunkDisposed = false;

  constructor(readonly heightmap: Heightmap, options: TerrainChunkOptions = {}) {
    const width = options.width ?? 32;
    const depth = options.depth ?? 32;
    const segmentsX = options.segmentsX ?? heightmap.columns - 1;
    const segmentsZ = options.segmentsZ ?? heightmap.rows - 1;
    if (width <= 0 || depth <= 0) throw new RangeError('TerrainChunk width and depth must be positive.');
    if (!Number.isInteger(segmentsX) || segmentsX < 1 || !Number.isInteger(segmentsZ) || segmentsZ < 1) {
      throw new RangeError('TerrainChunk segments must be positive integers.');
    }

    const geometry = buildTerrainGeometry(heightmap, width, depth, segmentsX, segmentsZ);
    const material = options.material ?? new MeshStandardMaterial({ color: 0x4b7f52, roughness: 0.88, metalness: 0.02 });
    super(geometry, material);

    this.width = width;
    this.depth = depth;
    this.segmentsX = segmentsX;
    this.segmentsZ = segmentsZ;
  }

  getHeightAtWorld(x: number, z: number): number {
    const u = (x - this.position.x) / this.width + 0.5;
    const v = (z - this.position.z) / this.depth + 0.5;
    return this.position.y + this.heightmap.sampleHeight(u, v);
  }

  override dispose(): void {
    if (this.chunkDisposed) return;
    this.chunkDisposed = true;
    this.geometry.dispose();
    this.material.dispose();
    super.dispose();
  }
}

function buildTerrainGeometry(
  heightmap: Heightmap,
  width: number,
  depth: number,
  segmentsX: number,
  segmentsZ: number,
): BufferGeometry {
  const cols = segmentsX + 1;
  const rows = segmentsZ + 1;
  const vertexCount = cols * rows;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(segmentsX * segmentsZ * 6);
  const normalScratch = new Vector3();

  for (let z = 0; z < rows; z++) {
    const v = z / segmentsZ;
    for (let x = 0; x < cols; x++) {
      const u = x / segmentsX;
      const idx = z * cols + x;
      const px = (u - 0.5) * width;
      const pz = (v - 0.5) * depth;
      const py = heightmap.sampleHeight(u, v);
      positions[idx * 3] = px;
      positions[idx * 3 + 1] = py;
      positions[idx * 3 + 2] = pz;

      heightmap.sampleNormal(u, v, width, depth, normalScratch);
      normals[idx * 3] = normalScratch.x;
      normals[idx * 3 + 1] = normalScratch.y;
      normals[idx * 3 + 2] = normalScratch.z;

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
  geometry.computeBoundingSphere();
  return geometry;
}
