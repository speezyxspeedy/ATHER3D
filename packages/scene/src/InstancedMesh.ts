import { BufferGeometry } from '@aether3d/geometry';
import { Material } from '@aether3d/materials';
import { Color, Matrix4 } from '@aether3d/math';
import { Mesh } from './Mesh.js';

export class InstancedMesh extends Mesh {
  readonly instanceMatrix: Float32Array;
  instanceColor: Float32Array | null = null;
  count: number;
  instanceMatrixVersion = 0;
  instanceColorVersion = 0;

  constructor(
    geometry: BufferGeometry,
    material: Material | undefined,
    readonly maxCount: number,
  ) {
    super(geometry, material);
    if (!Number.isInteger(maxCount) || maxCount < 1) {
      throw new RangeError('InstancedMesh maxCount must be a positive integer.');
    }
    this.count = maxCount;
    this.instanceMatrix = new Float32Array(maxCount * 16);
    for (let i = 0; i < maxCount; i++) {
      const offset = i * 16;
      this.instanceMatrix[offset] = 1;
      this.instanceMatrix[offset + 5] = 1;
      this.instanceMatrix[offset + 10] = 1;
      this.instanceMatrix[offset + 15] = 1;
    }
  }

  setMatrixAt(index: number, matrix: Matrix4): void {
    this.assertIndex(index);
    this.instanceMatrix.set(matrix.elements, index * 16);
    this.instanceMatrixVersion++;
  }

  getMatrixAt(index: number, target = new Matrix4()): Matrix4 {
    this.assertIndex(index);
    const offset = index * 16;
    for (let i = 0; i < 16; i++) {
      target.elements[i] = this.instanceMatrix[offset + i]!;
    }
    return target;
  }

  setColorAt(index: number, color: Color): void {
    this.assertIndex(index);
    if (!this.instanceColor) {
      this.instanceColor = new Float32Array(this.maxCount * 3);
      this.instanceColor.fill(1);
    }
    const offset = index * 3;
    this.instanceColor[offset] = color.r;
    this.instanceColor[offset + 1] = color.g;
    this.instanceColor[offset + 2] = color.b;
    this.instanceColorVersion++;
  }

  markInstancesDirty(matrices = true, colors = false): void {
    if (matrices) this.instanceMatrixVersion++;
    if (colors) this.instanceColorVersion++;
  }

  getColorAt(index: number, target = new Color()): Color {
    this.assertIndex(index);
    if (!this.instanceColor) return target.setRGB(1, 1, 1);
    const offset = index * 3;
    return target.setRGB(
      this.instanceColor[offset]!,
      this.instanceColor[offset + 1]!,
      this.instanceColor[offset + 2]!,
    );
  }

  private assertIndex(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.maxCount) {
      throw new RangeError(`Instance index ${index} out of bounds [0, ${this.maxCount}).`);
    }
  }
}
