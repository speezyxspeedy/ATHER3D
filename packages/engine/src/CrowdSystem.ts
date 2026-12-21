import { createChamferedBoxGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3, clamp } from '@aether3d/math';
import { InstancedMesh, Scene } from '@aether3d/scene';

export interface CrowdAgentSpec {
  readonly id: string;
  readonly position: Vector3;
  readonly velocity: Vector3;
  readonly colorHex: number;
  readonly heightScale: number;
  phase: number;
}

export interface CrowdTelemetry {
  readonly totalAgents: number;
  readonly renderedInstances: number;
  readonly tier0FullCount: number;
  readonly tier1ReducedCount: number;
  readonly tier2BillboardCount: number;
  readonly culledCount: number;
}

/**
 * High-density GPU instanced crowd renderer separating AI/navigation state cleanly from visual animation LODs.
 * Supports thousands of characters in a single InstancedMesh draw call with distance LOD tiers & appearance variation.
 */
export class CrowdSystem {
  readonly instancedMesh: InstancedMesh;
  readonly agents: CrowdAgentSpec[] = [];
  readonly maxAgents: number;
  maxRenderDistance = 180;
  private elapsed = 0;
  private lastTelemetry: CrowdTelemetry = {
    totalAgents: 0,
    renderedInstances: 0,
    tier0FullCount: 0,
    tier1ReducedCount: 0,
    tier2BillboardCount: 0,
    culledCount: 0,
  };

  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpScale = new Vector3();
  private readonly tmpMat = new Matrix4();
  private readonly yAxis = new Vector3(0, 1, 0);
  private readonly tmpColor = new Color();

  constructor(
    readonly scene: Scene,
    options: { maxAgents?: number; baseMaterial?: MeshStandardMaterial } = {},
  ) {
    this.maxAgents = Math.max(16, Math.round(options.maxAgents ?? 1500));
    const bodyGeo = createChamferedBoxGeometry(0.54, 1.72, 0.34, 0.06);
    const mat =
      options.baseMaterial ??
      new MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.68,
        metalness: 0.08,
      });
    this.instancedMesh = new InstancedMesh(bodyGeo, mat, this.maxAgents);
    this.instancedMesh.castShadow = true;
    this.instancedMesh.receiveShadow = true;
    this.instancedMesh.count = 0;
    this.scene.add(this.instancedMesh);
  }

  addAgent(spec: Omit<CrowdAgentSpec, 'phase'> & { phase?: number }): boolean {
    if (this.agents.length >= this.maxAgents) return false;
    this.agents.push({
      id: spec.id,
      position: spec.position.clone(),
      velocity: spec.velocity.clone(),
      colorHex: spec.colorHex,
      heightScale: clamp(spec.heightScale, 0.7, 1.35),
      phase: spec.phase ?? this.agents.length * 0.73,
    });
    return true;
  }

  update(dt: number, cameraPos: Vector3): CrowdTelemetry {
    this.elapsed += clamp(dt, 0, 0.1);
    const maxDistSq = this.maxRenderDistance * this.maxRenderDistance;
    let instanceIdx = 0;
    let tier0 = 0;
    let tier1 = 0;
    let tier2 = 0;
    let culled = 0;

    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i]!;
      const dx = a.position.x - cameraPos.x;
      const dy = a.position.y - cameraPos.y;
      const dz = a.position.z - cameraPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;
      if (distSq > maxDistSq) {
        culled++;
        continue;
      }

      const speed = Math.hypot(a.velocity.x, a.velocity.z);
      a.phase += (1.8 + speed * 2.4) * dt;
      const yaw = speed > 0.05 ? Math.atan2(a.velocity.x, a.velocity.z) : 0;

      let strideBob = 0;
      let leanScale = 1;
      if (distSq < 28 * 28) {
        tier0++;
        strideBob = Math.abs(Math.sin(a.phase)) * 0.09 * clamp(speed, 0, 1.4);
        leanScale = 1 + Math.sin(a.phase * 2) * 0.02;
      } else if (distSq < 80 * 80) {
        tier1++;
        const quantizedPhase = Math.round(a.phase * 4) / 4;
        strideBob = Math.abs(Math.sin(quantizedPhase)) * 0.06;
      } else {
        tier2++;
      }

      this.tmpPos.set(a.position.x, a.position.y + 0.86 * a.heightScale + strideBob, a.position.z);
      this.tmpQuat.setFromAxisAngle(this.yAxis, yaw);
      this.tmpScale.set(1, a.heightScale * leanScale, 1);
      this.tmpMat.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.instancedMesh.setMatrixAt(instanceIdx, this.tmpMat);
      this.tmpColor.setHex(a.colorHex);
      this.instancedMesh.setColorAt(instanceIdx, this.tmpColor);
      instanceIdx++;
    }

    this.instancedMesh.count = instanceIdx;
    this.lastTelemetry = {
      totalAgents: this.agents.length,
      renderedInstances: instanceIdx,
      tier0FullCount: tier0,
      tier1ReducedCount: tier1,
      tier2BillboardCount: tier2,
      culledCount: culled,
    };
    return this.lastTelemetry;
  }

  getTelemetry(): CrowdTelemetry {
    return this.lastTelemetry;
  }

  dispose(): void {
    this.scene.remove(this.instancedMesh);
    this.instancedMesh.geometry.dispose();
    this.instancedMesh.material.dispose();
  }
}
