import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial, type Material } from '@aether3d/materials';
import { Matrix4 } from '@aether3d/math';
import { Mesh } from './Mesh.js';

export const MAX_GPU_BONES = 64;
export const MAX_GPU_MORPH_TARGETS = 4;

export interface MatrixLike {
  readonly elements: Float32Array | Float64Array | readonly number[];
}

export interface BoneLike {
  readonly worldMatrix: MatrixLike;
}

/**
 * Hardware-skinned & morph-target enabled mesh supporting up to 64 GPU bone matrices
 * (`uBoneMatrices`) and 4 GPU blend shapes (`uMorphWeights`).
 */
export class SkinnedMesh extends Mesh {
  readonly boneMatrices: Float32Array;
  readonly morphTargetWeights: Float32Array;
  boneCount: number;
  morphTargetCount = 0;
  boneVersion = 1;
  private inverseBindMatrices: Float32Array | null = null;
  private readonly scratchMat = new Matrix4();
  private readonly scratchInv = new Matrix4();
  private readonly scratchJointWorld = new Matrix4();

  constructor(
    geometry: BufferGeometry,
    material: Material = new MeshStandardMaterial(),
    boneCount = 16,
  ) {
    super(geometry, material);
    if (!Number.isInteger(boneCount) || boneCount < 1 || boneCount > MAX_GPU_BONES) {
      throw new RangeError(`SkinnedMesh boneCount must be between 1 and ${MAX_GPU_BONES}.`);
    }
    this.boneCount = boneCount;
    this.boneMatrices = new Float32Array(MAX_GPU_BONES * 16);
    this.morphTargetWeights = new Float32Array(MAX_GPU_MORPH_TARGETS);
    this.resetBindPose();

    let morphs = 0;
    for (let i = 0; i < MAX_GPU_MORPH_TARGETS; i++) {
      if (geometry.getAttribute(`morphPosition${i}`)) morphs = i + 1;
    }
    this.morphTargetCount = morphs;
  }

  resetBindPose(): this {
    for (let b = 0; b < MAX_GPU_BONES; b++) {
      const o = b * 16;
      this.boneMatrices.fill(0, o, o + 16);
      this.boneMatrices[o] = 1;
      this.boneMatrices[o + 5] = 1;
      this.boneMatrices[o + 10] = 1;
      this.boneMatrices[o + 15] = 1;
    }
    this.boneVersion++;
    return this;
  }

  setBoneMatrixAt(boneIndex: number, matrix: Matrix4 | MatrixLike): this {
    if (!Number.isInteger(boneIndex) || boneIndex < 0 || boneIndex >= MAX_GPU_BONES) {
      throw new RangeError(`Bone index ${boneIndex} exceeds MAX_GPU_BONES (${MAX_GPU_BONES}).`);
    }
    const els = matrix.elements;
    const off = boneIndex * 16;
    for (let i = 0; i < 16; i++) {
      this.boneMatrices[off + i] = els[i] ?? 0;
    }
    if (boneIndex + 1 > this.boneCount) this.boneCount = boneIndex + 1;
    this.boneVersion++;
    return this;
  }

  setInverseBindMatrices(inverses: readonly MatrixLike[] | Float32Array): this {
    if (inverses instanceof Float32Array) {
      this.inverseBindMatrices = new Float32Array(inverses);
    } else {
      const buf = new Float32Array(inverses.length * 16);
      for (let i = 0; i < inverses.length; i++) {
        const src = inverses[i]!.elements;
        for (let k = 0; k < 16; k++) buf[i * 16 + k] = src[k] ?? 0;
      }
      this.inverseBindMatrices = buf;
    }
    return this;
  }

  syncFromBones(bones: readonly BoneLike[], inverseBind?: readonly MatrixLike[]): this {
    const count = Math.min(MAX_GPU_BONES, bones.length);
    this.boneCount = Math.max(1, count);
    for (let i = 0; i < count; i++) {
      this.scratchJointWorld.elements.set(bones[i]!.worldMatrix.elements);
      if (inverseBind && inverseBind[i]) {
        this.scratchInv.elements.set(inverseBind[i]!.elements);
        this.scratchMat.multiplyMatrices(this.scratchJointWorld, this.scratchInv);
      } else if (this.inverseBindMatrices && (i + 1) * 16 <= this.inverseBindMatrices.length) {
        this.scratchInv.elements.set(this.inverseBindMatrices.subarray(i * 16, i * 16 + 16));
        this.scratchMat.multiplyMatrices(this.scratchJointWorld, this.scratchInv);
      } else {
        this.scratchMat.copy(this.scratchJointWorld);
      }
      this.boneMatrices.set(this.scratchMat.elements, i * 16);
    }
    this.boneVersion++;
    return this;
  }

  setMorphWeight(targetIndex: number, weight: number): this {
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= MAX_GPU_MORPH_TARGETS) {
      throw new RangeError(`Morph target index must be between 0 and ${MAX_GPU_MORPH_TARGETS - 1}.`);
    }
    this.morphTargetWeights[targetIndex] = Number.isFinite(weight) ? weight : 0;
    return this;
  }

  attachMorphTargetDeltas(targetIndex: number, deltaPositions: Float32Array): this {
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= MAX_GPU_MORPH_TARGETS) {
      throw new RangeError(`Morph target index must be between 0 and ${MAX_GPU_MORPH_TARGETS - 1}.`);
    }
    const pos = this.geometry.getAttribute('position');
    if (pos && deltaPositions.length !== pos.count * 3) {
      throw new RangeError('Morph target position delta length must match vertex count * 3.');
    }
    this.geometry.setAttribute(`morphPosition${targetIndex}`, new BufferAttribute(deltaPositions, 3));
    if (targetIndex + 1 > this.morphTargetCount) this.morphTargetCount = targetIndex + 1;
    this.geometry.version++;
    return this;
  }
}
