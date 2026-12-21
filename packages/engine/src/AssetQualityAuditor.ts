import { MeshStandardMaterial } from '@aether3d/materials';
import { InstancedMesh, LODGroup, Mesh, Scene } from '@aether3d/scene';
import { DataTexture } from '@aether3d/textures';

export interface AssetDefectFinding {
  readonly code:
    | 'missing_uvs'
    | 'missing_normals'
    | 'missing_tangents'
    | 'degenerate_triangles'
    | 'wrong_normal_colorspace'
    | 'disposed_texture'
    | 'unmipmapped_large_texture'
    | 'high_poly_without_lod'
    | 'uninstanced_duplicate_draws'
    | 'disposed_material';
  readonly severity: 'critical' | 'warning' | 'info';
  readonly nodeName: string;
  readonly detail: string;
  readonly suggestion: string;
}

export interface AssetQualityReport {
  readonly totalMeshes: number;
  readonly totalTriangles: number;
  readonly totalTexturesScanned: number;
  readonly lodGroupCount: number;
  readonly findings: readonly AssetDefectFinding[];
  readonly criticalCount: number;
  readonly warningCount: number;
  readonly healthScore: number; // [0..100]
  readonly grade: 'EXCELLENT' | 'PRODUCTION' | 'NEEDS_ATTENTION' | 'CRITICAL';
}

/**
 * Automated read-only asset quality intelligence inspector validating geometry winding/UVs/normals/tangents,
 * texture memory & color spaces, LOD utilization, and draw-call batching across a Scene.
 */
export function auditAssetQuality(scene: Scene): AssetQualityReport {
  const findings: AssetDefectFinding[] = [];
  const geoMeshCounts = new Map<object, number>();
  const scannedTextures = new Set<object>();
  let totalMeshes = 0;
  let totalTriangles = 0;
  let lodGroupCount = 0;

  scene.traverse((node) => {
    if (node instanceof LODGroup) {
      lodGroupCount++;
      return;
    }
    if (!(node instanceof Mesh) || !node.visible) return;
    totalMeshes++;
    const label = node.name || `Mesh_${totalMeshes}`;
    const geo = node.geometry;
    const mat = node.material;

    const pos = geo.getAttribute('position');
    const nrm = geo.getAttribute('normal');
    const uv = geo.getAttribute('uv');
    const tangent = geo.getAttribute('tangent');
    const idx = geo.index;
    const triCount = idx ? Math.floor(idx.length / 3) : pos ? Math.floor(pos.count / 3) : 0;
    const instances = node instanceof InstancedMesh ? Math.max(1, node.count) : 1;
    totalTriangles += triCount * instances;

    if (!(node instanceof InstancedMesh)) {
      geoMeshCounts.set(geo, (geoMeshCounts.get(geo) ?? 0) + 1);
    }

    if (mat.disposed) {
      findings.push({
        code: 'disposed_material',
        severity: 'critical',
        nodeName: label,
        detail: 'Mesh references a disposed Material.',
        suggestion: 'Assign an active material instance before rendering.',
      });
    }

    if (!nrm) {
      findings.push({
        code: 'missing_normals',
        severity: 'warning',
        nodeName: label,
        detail: 'Geometry lacks a vertex normal attribute.',
        suggestion: 'Call geometry.computeVertexNormals() cleanly after mesh assembly.',
      });
    }

    const usesTexture = Boolean(mat.map) || (mat instanceof MeshStandardMaterial && Boolean(mat.normalMap));
    if (usesTexture && !uv && !(mat instanceof MeshStandardMaterial && mat.triplanar)) {
      findings.push({
        code: 'missing_uvs',
        severity: 'critical',
        nodeName: label,
        detail: 'Textured or normal-mapped material applied to geometry without uv attribute.',
        suggestion: 'Generate box or planar UVs via generateBoxProjectionUvs() or enable triplanar mapping.',
      });
    }

    if (mat instanceof MeshStandardMaterial && mat.normalMap) {
      if (mat.normalMap.disposed) {
        findings.push({
          code: 'disposed_texture',
          severity: 'critical',
          nodeName: label,
          detail: 'Material references a disposed normalMap.',
          suggestion: 'Reassign or regenerate normalMap before rendering.',
        });
      } else {
        scannedTextures.add(mat.normalMap);
        if (mat.normalMap.colorSpace !== 'linear') {
          findings.push({
            code: 'wrong_normal_colorspace',
            severity: 'critical',
            nodeName: label,
            detail: `normalMap uses colorSpace="${mat.normalMap.colorSpace}" instead of "linear".`,
            suggestion: 'Always construct normal/roughness/AO textures with colorSpace: "linear".',
          });
        }
      }
      if (!tangent && !mat.triplanar) {
        findings.push({
          code: 'missing_tangents',
          severity: 'warning',
          nodeName: label,
          detail: 'Normal-mapped mesh lacks precomputed tangent attribute.',
          suggestion: 'Run geometry.computeTangents() during asset initialization.',
        });
      }
    }

    if (mat.map && mat.map instanceof DataTexture) {
      scannedTextures.add(mat.map);
      if (mat.map.disposed) {
        findings.push({
          code: 'disposed_texture',
          severity: 'critical',
          nodeName: label,
          detail: 'Material map is disposed.',
          suggestion: 'Assign an active DataTexture or Texture2D.',
        });
      } else if (mat.map.width >= 512 && !mat.map.generateMipmaps) {
        findings.push({
          code: 'unmipmapped_large_texture',
          severity: 'info',
          nodeName: label,
          detail: `${mat.map.width}px texture lacks mipmaps.`,
          suggestion: 'Enable generateMipmaps: true to reduce shimmering and cache pressure.',
        });
      }
    }

    // Check degenerate triangle ratio cleanly on sample of up to 256 tris
    if (pos && triCount > 0) {
      const checkCount = Math.min(triCount, 256);
      let degen = 0;
      for (let t = 0; t < checkCount; t++) {
        const i0 = idx ? idx[t * 3]! : t * 3;
        const i1 = idx ? idx[t * 3 + 1]! : t * 3 + 1;
        const i2 = idx ? idx[t * 3 + 2]! : t * 3 + 2;
        const ax = pos.array[i1 * 3]! - pos.array[i0 * 3]!;
        const ay = pos.array[i1 * 3 + 1]! - pos.array[i0 * 3 + 1]!;
        const az = pos.array[i1 * 3 + 2]! - pos.array[i0 * 3 + 2]!;
        const bx = pos.array[i2 * 3]! - pos.array[i0 * 3]!;
        const by = pos.array[i2 * 3 + 1]! - pos.array[i0 * 3 + 1]!;
        const bz = pos.array[i2 * 3 + 2]! - pos.array[i0 * 3 + 2]!;
        const cx = ay * bz - az * by;
        const cy = az * bx - ax * bz;
        const cz = ax * by - ay * bx;
        if (cx * cx + cy * cy + cz * cz < 1e-12) degen++;
      }
      if (degen > 4) {
        findings.push({
          code: 'degenerate_triangles',
          severity: 'warning',
          nodeName: label,
          detail: `Detected ${degen}/${checkCount} sampled zero-area triangles.`,
          suggestion: 'Run repairMeshGeometry() to weld vertices and cull degenerate faces.',
        });
      }
    }

    if (triCount > 8000 && !(node.parent instanceof LODGroup)) {
      findings.push({
        code: 'high_poly_without_lod',
        severity: 'warning',
        nodeName: label,
        detail: `${triCount} triangles rendered without an enclosing LODGroup.`,
        suggestion: 'Wrap detailed meshes in LODGroup using decimateMeshLOD() tiers.',
      });
    }
  });

  for (const [, count] of geoMeshCounts.entries()) {
    if (count >= 12) {
      findings.push({
        code: 'uninstanced_duplicate_draws',
        severity: 'info',
        nodeName: 'SceneBatching',
        detail: `Shared BufferGeometry rendered across ${count} separate draw calls.`,
        suggestion: 'Batch repeated props using InstancedMesh to cut CPU draw overhead.',
      });
    }
  }

  let criticalCount = 0;
  let warningCount = 0;
  for (const f of findings) {
    if (f.severity === 'critical') criticalCount++;
    else if (f.severity === 'warning') warningCount++;
  }
  const healthScore = Math.max(0, Math.min(100, 100 - criticalCount * 18 - warningCount * 6 - findings.length * 1));
  const grade =
    healthScore >= 90 ? 'EXCELLENT' : healthScore >= 75 ? 'PRODUCTION' : healthScore >= 50 ? 'NEEDS_ATTENTION' : 'CRITICAL';

  return {
    totalMeshes,
    totalTriangles,
    totalTexturesScanned: scannedTextures.size,
    lodGroupCount,
    findings,
    criticalCount,
    warningCount,
    healthScore,
    grade,
  };
}
