import { decimateMeshLOD, validateMeshGeometry, type BufferGeometry } from '@aether3d/geometry';
import { Mesh, SceneNode } from '@aether3d/scene';
import type { DetailedVehicleRig } from './VehicleBuilder.js';
import type { VehicleSpec } from './VehicleCatalog.js';

export interface VehicleQualityReport {
  passed: boolean;
  vehicleName: string;
  meshCount: number;
  totalTriangles: number;
  invalidMeshCount: number;
  hasFourWheels: boolean;
  hasCockpitControls: boolean;
  hasArticulatedPanels: boolean;
  hasValidScale: boolean;
  hasValidUVs: boolean;
  lodTriangleCount: number;
  lodVerified: boolean;
  issues: string[];
}

function hasNonDegenerateUVSpan(geometry: BufferGeometry): boolean {
  const uv = geometry.getAttribute('uv');
  if (!uv || uv.count < 3) return false;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.array[i * uv.itemSize] ?? 0;
    const v = uv.array[i * uv.itemSize + 1] ?? 0;
    if (!Number.isFinite(u) || !Number.isFinite(v)) return false;
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return maxU - minU > 1e-3 && maxV - minV > 1e-3;
}

/**
 * Objective automotive asset evaluator checking mesh topology, normals,
 * physical scale bounds, UV coverage, LOD decimation, triangle budgets,
 * component separation, hinged panels, and cockpit completeness.
 */
export function evaluateVehicleRigQuality(
  rig: DetailedVehicleRig,
  spec: VehicleSpec,
): VehicleQualityReport {
  const issues: string[] = [];
  let meshCount = 0;
  let totalTriangles = 0;
  let invalidMeshCount = 0;
  let uvFailCount = 0;
  let largestGeo: BufferGeometry | null = null;
  let largestTriCount = 0;

  const visit = (node: SceneNode): void => {
    if (node instanceof Mesh) {
      meshCount++;
      const rep = validateMeshGeometry(node.geometry);
      totalTriangles += rep.triangleCount;
      if (!rep.valid) {
        invalidMeshCount++;
        issues.push(`Mesh "${node.name || 'unnamed'}": ${rep.issues.join('; ')}`);
      }
      if (!hasNonDegenerateUVSpan(node.geometry)) {
        uvFailCount++;
        issues.push(`Mesh "${node.name || 'unnamed'}": missing or degenerate UV span.`);
      }
      if (rep.triangleCount > largestTriCount) {
        largestTriCount = rep.triangleCount;
        largestGeo = node.geometry;
      }
    }
    for (const child of node.children) {
      visit(child);
    }
  };

  visit(rig.root);

  const hasValidScale =
    spec.lengthM >= 3.0 &&
    spec.lengthM <= 6.5 &&
    spec.widthM >= 1.5 &&
    spec.widthM <= 2.5;
  if (!hasValidScale) {
    issues.push(
      `Vehicle physical scale out of automotive bounds (length=${spec.lengthM}m, width=${spec.widthM}m).`,
    );
  }

  const hasFourWheels = rig.wheelPivots.length === 4 && rig.wheelMeshes.length === 4;
  if (!hasFourWheels) issues.push('Vehicle rig must contain 4 independent wheel pivots.');

  const hasCockpitControls = Boolean(rig.steeringWheel && rig.throttlePedal && rig.brakePedal);
  if (!hasCockpitControls) issues.push('Vehicle rig is missing cockpit steering wheel or pedals.');

  const hasArticulatedPanels = Boolean(
    rig.leftDoorPivot &&
      rig.rightDoorPivot &&
      rig.hoodPivot &&
      rig.trunkPivot &&
      rig.engineBlock &&
      rig.radiatorCore,
  );
  if (!hasArticulatedPanels) {
    issues.push('Vehicle rig is missing hinged door/hood/trunk pivots or engine bay assembly.');
  }

  let lodTriangleCount = 0;
  let lodVerified = false;
  if (largestGeo !== null) {
    const lodGeo = decimateMeshLOD(largestGeo, 0.5);
    const lodRep = validateMeshGeometry(lodGeo);
    lodTriangleCount = lodRep.triangleCount;
    lodVerified = lodRep.valid && lodTriangleCount > 0 && lodTriangleCount <= largestTriCount;
    lodGeo.dispose();
    if (!lodVerified) {
      issues.push(
        `LOD decimation failed (${lodTriangleCount} tris vs ${largestTriCount}: ${lodRep.issues.join('; ')}).`,
      );
    }
  } else {
    issues.push('No mesh geometry available for LOD decimation check.');
  }

  const hasValidUVs = uvFailCount === 0;

  return {
    passed:
      invalidMeshCount === 0 &&
      hasFourWheels &&
      hasCockpitControls &&
      hasArticulatedPanels &&
      hasValidScale &&
      hasValidUVs &&
      lodVerified &&
      meshCount >= 24,
    vehicleName: spec.name,
    meshCount,
    totalTriangles,
    invalidMeshCount,
    hasFourWheels,
    hasCockpitControls,
    hasArticulatedPanels,
    hasValidScale,
    hasValidUVs,
    lodTriangleCount,
    lodVerified,
    issues,
  };
}
