import { Matrix4, Quaternion, Vector3, clamp, lerp } from '@aether3d/math';
import { SceneNode } from '@aether3d/scene';

export interface GeometryAttributeLike {
  readonly array: ArrayLike<number> & { [index: number]: number };
  readonly itemSize: number;
  readonly count: number;
}

export interface SkinnableGeometryLike {
  getAttribute(name: string): GeometryAttributeLike | undefined;
  computeVertexNormals?(): unknown;
  computeBoundingBox?(): unknown;
  computeBoundingSphere?(): unknown;
}

/**
 * Hierarchical skeletal joint storing its bind/rest TRS for fast pose resets.
 */
export class Bone extends SceneNode {
  readonly restPosition = new Vector3();
  readonly restRotation = new Quaternion();
  readonly restScale = new Vector3(1, 1, 1);

  constructor(name = '') {
    super();
    this.name = name;
  }

  captureRestPose(): this {
    this.restPosition.copy(this.position);
    this.restRotation.copy(this.rotation);
    this.restScale.copy(this.scale);
    return this;
  }

  resetToRestPose(): this {
    this.position.copy(this.restPosition);
    this.rotation.copy(this.restRotation);
    this.scale.copy(this.restScale);
    return this;
  }
}

/**
 * Hierarchical Skeleton storing bones, inverse bind matrices, and palette boneMatrices
 * compatible with Three.js & Babylon.js skeletal skinning workflows.
 */
export class Skeleton {
  readonly bones: Bone[];
  readonly boneInverses: Matrix4[];
  readonly boneMatrices: Float32Array;
  private readonly scratchMatrix = new Matrix4();

  constructor(bones: readonly Bone[], boneInverses?: readonly Matrix4[]) {
    this.bones = [...bones];
    this.boneMatrices = new Float32Array(this.bones.length * 16);
    if (boneInverses && boneInverses.length === this.bones.length) {
      this.boneInverses = boneInverses.map((m) => m.clone());
    } else {
      this.boneInverses = this.bones.map(() => new Matrix4());
      this.calculateInverses();
    }
  }

  getBoneByName(name: string): Bone | undefined {
    return this.bones.find((b) => b.name === name);
  }

  calculateInverses(): this {
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i]!;
      bone.updateWorldMatrix(true);
      this.boneInverses[i]!.copy(bone.worldMatrix).invert();
    }
    return this;
  }

  pose(): this {
    for (const bone of this.bones) {
      bone.resetToRestPose();
    }
    this.update();
    return this;
  }

  update(): this {
    for (const bone of this.bones) {
      if (!bone.parent || !(bone.parent instanceof Bone)) {
        bone.updateWorldMatrix(true);
      }
    }
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i]!;
      const inv = this.boneInverses[i]!;
      this.scratchMatrix.multiplyMatrices(bone.worldMatrix, inv);
      this.boneMatrices.set(this.scratchMatrix.elements, i * 16);
    }
    return this;
  }
}

/**
 * Applies 4-influence Linear Blend Skinning (LBS) directly to vertex positions and normals,
 * enabling real-time skinned meshes across both WebGL2 and WebGPU without shader restrictions.
 */
export function applyLinearBlendSkinning(
  restPositions: Float32Array,
  restNormals: Float32Array | null,
  skinIndices: Uint16Array | Uint8Array | Float32Array,
  skinWeights: Float32Array,
  skeleton: Skeleton,
  targetGeometry: SkinnableGeometryLike,
): void {
  const posAttr = targetGeometry.getAttribute('position');
  if (!posAttr || posAttr.itemSize < 3) return;
  const normAttr = targetGeometry.getAttribute('normal');
  const posOut = posAttr.array;
  const normOut = normAttr ? normAttr.array : null;
  const mats = skeleton.boneMatrices;
  const vertexCount = posAttr.count;

  for (let v = 0; v < vertexCount; v++) {
    const pOff = v * 3;
    const sOff = v * 4;
    const vx = restPositions[pOff] ?? 0;
    const vy = restPositions[pOff + 1] ?? 0;
    const vz = restPositions[pOff + 2] ?? 0;

    const nx = restNormals ? (restNormals[pOff] ?? 0) : 0;
    const ny = restNormals ? (restNormals[pOff + 1] ?? 1) : 1;
    const nz = restNormals ? (restNormals[pOff + 2] ?? 0) : 0;

    let rx = 0;
    let ry = 0;
    let rz = 0;
    let rnx = 0;
    let rny = 0;
    let rnz = 0;

    for (let k = 0; k < 4; k++) {
      const w = skinWeights[sOff + k] ?? 0;
      if (w <= 1e-5) continue;
      const boneIdx = Math.max(0, Math.min(skeleton.bones.length - 1, Math.round(skinIndices[sOff + k] ?? 0)));
      const m = boneIdx * 16;

      rx += w * ((mats[m]! * vx + mats[m + 4]! * vy + mats[m + 8]! * vz) + mats[m + 12]!);
      ry += w * ((mats[m + 1]! * vx + mats[m + 5]! * vy + mats[m + 9]! * vz) + mats[m + 13]!);
      rz += w * ((mats[m + 2]! * vx + mats[m + 6]! * vy + mats[m + 10]! * vz) + mats[m + 14]!);

      if (restNormals && normOut) {
        rnx += w * (mats[m]! * nx + mats[m + 4]! * ny + mats[m + 8]! * nz);
        rny += w * (mats[m + 1]! * nx + mats[m + 5]! * ny + mats[m + 9]! * nz);
        rnz += w * (mats[m + 2]! * nx + mats[m + 6]! * ny + mats[m + 10]! * nz);
      }
    }

    posOut[pOff] = rx;
    posOut[pOff + 1] = ry;
    posOut[pOff + 2] = rz;

    if (restNormals && normOut) {
      const nLen = Math.hypot(rnx, rny, rnz) || 1;
      normOut[pOff] = rnx / nLen;
      normOut[pOff + 1] = rny / nLen;
      normOut[pOff + 2] = rnz / nLen;
    }
  }
}

export interface MorphTargetDefinition {
  name: string;
  deltaPositions: Float32Array;
  deltaNormals?: Float32Array;
  weight: number;
}

/**
 * Blendshape / MorphTarget controller for expressive facial shapes, chest breathing, and soft-tissue flex.
 */
function copyNumericBuffer(
  dst: ArrayLike<number> & { [index: number]: number },
  src: Float32Array,
): void {
  if ('set' in dst && typeof dst.set === 'function') {
    (dst as { set(array: ArrayLike<number>): void }).set(src);
    return;
  }
  const len = Math.min(dst.length, src.length);
  for (let i = 0; i < len; i++) {
    dst[i] = src[i] ?? 0;
  }
}

export class MorphTargetController {
  readonly basePositions: Float32Array;
  readonly baseNormals: Float32Array | null;
  readonly targets: MorphTargetDefinition[] = [];

  constructor(private readonly geometry: SkinnableGeometryLike) {
    const pos = geometry.getAttribute('position');
    if (!pos || pos.itemSize < 3) {
      throw new Error('MorphTargetController requires a position attribute.');
    }
    this.basePositions = Float32Array.from(pos.array);
    const norm = geometry.getAttribute('normal');
    this.baseNormals = norm ? Float32Array.from(norm.array) : null;
  }

  addTarget(name: string, deltaPositions: Float32Array, deltaNormals?: Float32Array): this {
    if (deltaPositions.length !== this.basePositions.length) {
      throw new RangeError(`Morph target "${name}" deltaPositions length mismatch.`);
    }
    this.targets.push({
      name,
      deltaPositions: Float32Array.from(deltaPositions),
      ...(deltaNormals ? { deltaNormals: Float32Array.from(deltaNormals) } : {}),
      weight: 0,
    });
    return this;
  }

  setWeight(name: string, weight: number): this {
    const target = this.targets.find((t) => t.name === name);
    if (target) target.weight = clamp(weight, 0, 1);
    return this;
  }

  apply(): this {
    const pos = this.geometry.getAttribute('position');
    if (!pos) return this;
    const out = pos.array;
    copyNumericBuffer(out, this.basePositions);

    const normAttr = this.geometry.getAttribute('normal');
    const normOut = this.baseNormals && normAttr ? normAttr.array : null;
    if (normOut && this.baseNormals) {
      copyNumericBuffer(normOut, this.baseNormals);
    }

    for (const target of this.targets) {
      const w = target.weight;
      if (Math.abs(w) <= 1e-6) continue;
      for (let i = 0; i < out.length; i++) {
        out[i] = (out[i] ?? 0) + (target.deltaPositions[i] ?? 0) * w;
      }
      if (normOut && target.deltaNormals) {
        for (let i = 0; i < normOut.length; i++) {
          normOut[i] = (normOut[i] ?? 0) + (target.deltaNormals[i] ?? 0) * w;
        }
      }
    }

    if (normOut) {
      for (let i = 0; i < normOut.length; i += 3) {
        const len = Math.hypot(normOut[i] ?? 0, normOut[i + 1] ?? 1, normOut[i + 2] ?? 0) || 1;
        normOut[i] = (normOut[i] ?? 0) / len;
        normOut[i + 1] = (normOut[i + 1] ?? 0) / len;
        normOut[i + 2] = (normOut[i + 2] ?? 0) / len;
      }
    }
    return this;
  }
}

/**
 * Exact analytical Law-of-Cosines Two-Bone IK Solver for knees, elbows, and mechanical linkages.
 * Modifies `rootNode.rotation` and `midNode.rotation` in parent-local space toward `targetWorldPos`.
 */
export class TwoBoneIKSolver {
  solve(
    rootNode: SceneNode,
    midNode: SceneNode,
    endNode: SceneNode,
    targetWorldPos: Vector3,
    poleWorldPos: Vector3,
    upperAxis = new Vector3(0, -1, 0),
    bendAxis = new Vector3(1, 0, 0),
  ): void {
    rootNode.updateWorldMatrix(true);
    const rootWorld = new Vector3(
      rootNode.worldMatrix.elements[12]!,
      rootNode.worldMatrix.elements[13]!,
      rootNode.worldMatrix.elements[14]!,
    );
    const midWorld = new Vector3(
      midNode.worldMatrix.elements[12]!,
      midNode.worldMatrix.elements[13]!,
      midNode.worldMatrix.elements[14]!,
    );
    const endWorld = new Vector3(
      endNode.worldMatrix.elements[12]!,
      endNode.worldMatrix.elements[13]!,
      endNode.worldMatrix.elements[14]!,
    );

    const len1 = Math.max(1e-4, rootWorld.distanceTo(midWorld));
    const len2 = Math.max(1e-4, midWorld.distanceTo(endWorld));
    const toTarget = targetWorldPos.clone().sub(rootWorld);
    const maxReach = (len1 + len2) * 0.999;
    const minReach = Math.abs(len1 - len2) + 1e-4;
    const dist = clamp(toTarget.length(), minReach, maxReach);
    const targetDir = toTarget.lengthSquared() > 1e-8 ? toTarget.normalize() : new Vector3(0, -1, 0);

    // Compute interior angles via Law of Cosines
    const cosRootAngle = clamp((len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist), -1, 1);
    const cosMidAngle = clamp((len1 * len1 + len2 * len2 - dist * dist) / (2 * len1 * len2), -1, 1);
    const rootOffsetAngle = Math.acos(cosRootAngle);
    const kneeFlexAngle = Math.PI - Math.acos(cosMidAngle);

    // Pole plane normal determines knee/elbow bend direction
    const toPole = poleWorldPos.clone().sub(rootWorld);
    const poleOrtho = toPole.sub(targetDir.clone().multiplyScalar(toPole.dot(targetDir)));
    const poleDir = poleOrtho.lengthSquared() > 1e-6 ? poleOrtho.normalize() : bendAxis.clone().normalize();

    const bendAxisWorld = targetDir.clone().cross(poleDir);
    if (bendAxisWorld.lengthSquared() < 1e-6) bendAxisWorld.copy(bendAxis).normalize();
    else bendAxisWorld.normalize();

    // Align local bone axis with desired upper limb vector
    const upperDirWorld = rotateVecAroundAxis(targetDir, bendAxisWorld, rootOffsetAngle);
    const worldAim = quatFromUnitVectors(upperAxis, upperDirWorld);

    if (rootNode.parent) {
      rootNode.parent.updateWorldMatrix(false);
      const parentQ = rootNode.parent.worldMatrix.decompose().rotation;
      const parentInv = new Quaternion(-parentQ.x, -parentQ.y, -parentQ.z, parentQ.w).normalize();
      rootNode.rotation.copy(parentInv).multiply(worldAim).normalize();
    } else {
      rootNode.rotation.copy(worldAim);
    }

    midNode.rotation.setFromAxisAngle(bendAxis, -kneeFlexAngle);
    rootNode.updateWorldMatrix(true);
  }
}

/**
 * Multi-bone iterative Cyclic Coordinate Descent (CCDIK) solver for spines, arms, tails, and tentacles.
 */
export class CCDIKSolver {
  solve(
    bones: readonly SceneNode[],
    endEffector: SceneNode,
    targetWorldPos: Vector3,
    iterations = 8,
    tolerance = 0.01,
    maxStepRad = 0.45,
  ): void {
    if (bones.length === 0) return;

    for (let iter = 0; iter < iterations; iter++) {
      endEffector.updateWorldMatrix(false);
      const effPos = new Vector3(
        endEffector.worldMatrix.elements[12]!,
        endEffector.worldMatrix.elements[13]!,
        endEffector.worldMatrix.elements[14]!,
      );
      if (effPos.distanceTo(targetWorldPos) <= tolerance) break;

      for (let i = bones.length - 1; i >= 0; i--) {
        const bone = bones[i]!;
        bone.updateWorldMatrix(true);
        const bPos = new Vector3(
          bone.worldMatrix.elements[12]!,
          bone.worldMatrix.elements[13]!,
          bone.worldMatrix.elements[14]!,
        );
        endEffector.updateWorldMatrix(false);
        const curEffPos = new Vector3(
          endEffector.worldMatrix.elements[12]!,
          endEffector.worldMatrix.elements[13]!,
          endEffector.worldMatrix.elements[14]!,
        );

        const toEff = curEffPos.sub(bPos);
        const toTarget = targetWorldPos.clone().sub(bPos);
        if (toEff.lengthSquared() < 1e-8 || toTarget.lengthSquared() < 1e-8) continue;

        toEff.normalize();
        toTarget.normalize();
        const dot = clamp(toEff.dot(toTarget), -1, 1);
        const angle = clamp(Math.acos(dot), -maxStepRad, maxStepRad);
        if (Math.abs(angle) < 1e-4) continue;

        const axisWorld = toEff.cross(toTarget);
        if (axisWorld.lengthSquared() < 1e-8) continue;
        axisWorld.normalize();

        const deltaWorld = new Quaternion().setFromAxisAngle(axisWorld, angle);
        const worldRot = bone.worldMatrix.decompose().rotation;
        const nextWorldRot = deltaWorld.multiply(worldRot).normalize();

        if (bone.parent) {
          bone.parent.updateWorldMatrix(false);
          const pRot = bone.parent.worldMatrix.decompose().rotation;
          const pInv = new Quaternion(-pRot.x, -pRot.y, -pRot.z, pRot.w).normalize();
          bone.rotation.copy(pInv).multiply(nextWorldRot).normalize();
        } else {
          bone.rotation.copy(nextWorldRot);
        }
        bone.updateWorldMatrix(true);
      }
    }
  }
}

/**
 * Smoothly damped LookAt aim constraint for character heads, eyes, and mechanical turrets.
 */
export class LookAtConstraint {
  private readonly currentRot = new Quaternion();
  private initialized = false;

  constructor(
    public weight = 1,
    public damping = 10,
    public maxAngleRad = Math.PI * 0.42,
  ) {}

  update(
    node: SceneNode,
    targetWorldPos: Vector3,
    dt: number,
    forwardAxis = new Vector3(0, 0, 1),
  ): void {
    node.updateWorldMatrix(false);
    const nodePos = new Vector3(
      node.worldMatrix.elements[12]!,
      node.worldMatrix.elements[13]!,
      node.worldMatrix.elements[14]!,
    );
    const dirWorld = targetWorldPos.clone().sub(nodePos);
    if (dirWorld.lengthSquared() < 1e-6) return;
    dirWorld.normalize();

    let desiredLocal = quatFromUnitVectors(forwardAxis, dirWorld);
    if (node.parent) {
      node.parent.updateWorldMatrix(false);
      const pRot = node.parent.worldMatrix.decompose().rotation;
      const pInv = new Quaternion(-pRot.x, -pRot.y, -pRot.z, pRot.w).normalize();
      desiredLocal = pInv.multiply(desiredLocal).normalize();
    }

    // Clamp deflection angle against identity rest forward
    const angle = 2 * Math.acos(clamp(Math.abs(desiredLocal.w), 0, 1));
    if (angle > this.maxAngleRad && angle > 1e-5) {
      const s = this.maxAngleRad / angle;
      slerpQ(new Quaternion(0, 0, 0, 1), desiredLocal, s, desiredLocal);
    }

    if (!this.initialized) {
      this.currentRot.copy(node.rotation);
      this.initialized = true;
    }

    const blended = new Quaternion();
    slerpQ(node.rotation, desiredLocal, clamp(this.weight, 0, 1), blended);
    slerpQ(this.currentRot, blended, clamp(dt * this.damping, 0, 1), this.currentRot);
    node.rotation.copy(this.currentRot);
  }
}

/**
 * Verlet spring-bone secondary motion for realistic hair, capes, scarves, tails, and antennas.
 */
export class SpringBoneChain {
  private readonly prevTipPositions: Vector3[] = [];
  private readonly curTipPositions: Vector3[] = [];
  private readonly boneLengths: number[] = [];
  private readonly localRestAxes: Vector3[] = [];
  private initialized = false;

  constructor(
    readonly bones: readonly SceneNode[],
    public stiffness = 0.28,
    public drag = 0.22,
    public gravityY = -3.8,
  ) {
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i]!;
      const next = bones[i + 1];
      const len = next ? Math.max(0.08, next.position.length()) : 0.24;
      this.boneLengths.push(len);
      const axis = next && next.position.lengthSquared() > 1e-6
        ? next.position.clone().normalize()
        : new Vector3(0, -1, 0);
      this.localRestAxes.push(axis);
      this.prevTipPositions.push(new Vector3());
      this.curTipPositions.push(new Vector3());
      void b;
    }
  }

  step(dt: number, windForce = new Vector3()): void {
    const safeDt = clamp(dt, 0.001, 0.04);
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i]!;
      bone.updateWorldMatrix(true);
      const headWorld = new Vector3(
        bone.worldMatrix.elements[12]!,
        bone.worldMatrix.elements[13]!,
        bone.worldMatrix.elements[14]!,
      );
      const boneRotWorld = bone.worldMatrix.decompose().rotation;
      const localAxis = this.localRestAxes[i]!;
      const restDirWorld = rotateVecByQuat(localAxis, boneRotWorld).normalize();
      const len = this.boneLengths[i]!;
      const restTip = headWorld.clone().add(restDirWorld.clone().multiplyScalar(len));

      if (!this.initialized) {
        this.prevTipPositions[i]!.copy(restTip);
        this.curTipPositions[i]!.copy(restTip);
        continue;
      }

      const curTip = this.curTipPositions[i]!;
      const prevTip = this.prevTipPositions[i]!;
      const vel = curTip.clone().sub(prevTip).multiplyScalar(1 - clamp(this.drag, 0.02, 0.95));
      prevTip.copy(curTip);

      // Integrate velocity + stiffness return toward rest pose + gravity + wind
      const nextTip = curTip.clone().add(vel);
      nextTip.add(restTip.clone().sub(curTip).multiplyScalar(clamp(this.stiffness, 0.02, 0.9)));
      nextTip.x += windForce.x * safeDt * safeDt * 18;
      nextTip.y += (this.gravityY + windForce.y) * safeDt * safeDt * 6;
      nextTip.z += windForce.z * safeDt * safeDt * 18;

      // Preserve segment length from joint head
      const toTip = nextTip.sub(headWorld);
      if (toTip.lengthSquared() < 1e-8) toTip.copy(restDirWorld);
      else toTip.normalize();
      curTip.copy(headWorld).add(toTip.clone().multiplyScalar(len));

      const aimDelta = quatFromUnitVectors(restDirWorld, toTip);
      const desiredWorld = aimDelta.multiply(boneRotWorld).normalize();
      if (bone.parent) {
        bone.parent.updateWorldMatrix(false);
        const pRot = bone.parent.worldMatrix.decompose().rotation;
        const pInv = new Quaternion(-pRot.x, -pRot.y, -pRot.z, pRot.w).normalize();
        bone.rotation.copy(pInv).multiply(desiredWorld).normalize();
      } else {
        bone.rotation.copy(desiredWorld);
      }
      bone.updateWorldMatrix(true);
    }
    this.initialized = true;
  }
}

export class SpringBoneSystem {
  readonly chains: SpringBoneChain[] = [];

  addChain(chain: SpringBoneChain): this {
    this.chains.push(chain);
    return this;
  }

  update(dt: number, windForce = new Vector3()): void {
    for (const c of this.chains) c.step(dt, windForce);
  }
}

export interface LocomotionOutput {
  phase: number;
  pelvisBobY: number;
  pelvisSwayX: number;
  pelvisTwistY: number;
  chestTwistY: number;
  forwardLeanX: number;
  leftFootOffset: Vector3;
  rightFootOffset: Vector3;
  leftArmSwingX: number;
  rightArmSwingX: number;
}

/**
 * Real-time procedural biped locomotion solver producing grounded stride arcs,
 * hip bob, lateral weight transfer, counter-rotating spine, and speed-scaled lean.
 */
export class ProceduralLocomotionSolver {
  phase = 0;

  update(
    dt: number,
    speedMs: number,
    strideLength = 1.1,
    stepHeight = 0.24,
  ): LocomotionOutput {
    const absSpeed = Math.abs(speedMs);
    const speedFactor = clamp(absSpeed / 6.5, 0, 1.3);
    const frequency = absSpeed / Math.max(0.2, strideLength);
    this.phase = (this.phase + dt * frequency * Math.PI * 2) % (Math.PI * 2);

    const sinP = Math.sin(this.phase);
    const sin2P = Math.sin(this.phase * 2);
    const cosP = Math.cos(this.phase);

    const liftL = Math.max(0, sinP) * stepHeight * speedFactor;
    const liftR = Math.max(0, -sinP) * stepHeight * speedFactor;
    const strideReach = 0.36 * clamp(speedFactor, 0, 1.15);

    return {
      phase: this.phase,
      pelvisBobY: (sin2P * 0.045 - 0.025) * clamp(speedFactor, 0.08, 1.1),
      pelvisSwayX: cosP * 0.035 * speedFactor,
      pelvisTwistY: cosP * 0.14 * speedFactor,
      chestTwistY: -cosP * 0.18 * speedFactor,
      forwardLeanX: lerp(0.02, 0.24, clamp(speedFactor, 0, 1)),
      leftFootOffset: new Vector3(0, liftL, cosP * strideReach),
      rightFootOffset: new Vector3(0, liftR, -cosP * strideReach),
      leftArmSwingX: -cosP * 0.55 * speedFactor,
      rightArmSwingX: cosP * 0.55 * speedFactor,
    };
  }
}

function quatFromUnitVectors(from: Vector3, to: Vector3, out = new Quaternion()): Quaternion {
  const a = from.clone().normalize();
  const b = to.clone().normalize();
  let r = a.dot(b) + 1;
  if (r < 1e-6) {
    r = 0;
    if (Math.abs(a.x) > Math.abs(a.z)) {
      out.set(-a.y, a.x, 0, r);
    } else {
      out.set(0, -a.z, a.y, r);
    }
  } else {
    const c = a.cross(b);
    out.set(c.x, c.y, c.z, r);
  }
  return out.normalize();
}

function rotateVecByQuat(v: Vector3, q: Quaternion): Vector3 {
  const ix = q.w * v.x + q.y * v.z - q.z * v.y;
  const iy = q.w * v.y + q.z * v.x - q.x * v.z;
  const iz = q.w * v.z + q.x * v.y - q.y * v.x;
  const iw = -q.x * v.x - q.y * v.y - q.z * v.z;
  return new Vector3(
    ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  );
}

function rotateVecAroundAxis(v: Vector3, axis: Vector3, angle: number): Vector3 {
  const q = new Quaternion().setFromAxisAngle(axis, angle);
  return rotateVecByQuat(v, q);
}

function slerpQ(a: Quaternion, b: Quaternion, t: number, out: Quaternion): Quaternion {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }
  if (dot > 0.9995) {
    return out.set(
      a.x + (bx - a.x) * t,
      a.y + (by - a.y) * t,
      a.z + (bz - a.z) * t,
      a.w + (bw - a.w) * t,
    ).normalize();
  }
  const theta = Math.acos(clamp(dot, -1, 1));
  const sinTheta = Math.sin(theta);
  const wA = Math.sin((1 - t) * theta) / sinTheta;
  const wB = Math.sin(t * theta) / sinTheta;
  return out.set(a.x * wA + bx * wB, a.y * wA + by * wB, a.z * wA + bz * wB, a.w * wA + bw * wB);
}
