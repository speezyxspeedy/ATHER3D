import { validateMeshGeometry } from '@aether3d/geometry';
import { HemisphereLight, PointLight, SpotLight } from '@aether3d/lighting';
import {
  Material,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderMaterial,
} from '@aether3d/materials';
import { Vector3 } from '@aether3d/math';
import {
  AmbientLight,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  Scene,
  type SceneNode,
} from '@aether3d/scene';
import { Texture2D } from '@aether3d/textures';

export type DiagnosticSeverity = 'critical' | 'warning' | 'info';

export type SceneDiagnosticCategory =
  | 'missing_material'
  | 'repetitive_texture'
  | 'geometry_normals'
  | 'lighting_quality'
  | 'environment_atmosphere'
  | 'expensive_shader_overdraw'
  | 'excessive_draw_calls'
  | 'lod_configuration'
  | 'texture_settings'
  | 'rendering_bottleneck';

export interface SceneDiagnosticIssue {
  readonly id: string;
  readonly severity: DiagnosticSeverity;
  readonly category: SceneDiagnosticCategory;
  readonly message: string;
  readonly recommendation: string;
  readonly autoFixable: boolean;
  readonly nodeName?: string;
}

export interface SceneQualityMetrics {
  readonly meshCount: number;
  readonly instancedMeshCount: number;
  readonly instancedInstanceTotal: number;
  readonly uniqueMaterialCount: number;
  readonly uniqueGeometryCount: number;
  readonly uniqueTextureCount: number;
  readonly estimatedTriangles: number;
  readonly estimatedTextureBytes: number;
  readonly repeatedBatchCandidates: number;
  readonly transparentMeshCount: number;
  readonly directionalLightCount: number;
  readonly pointLightCount: number;
  readonly spotLightCount: number;
  readonly hasShadowCaster: boolean;
  readonly sceneExtentMeters: number;
}

export type SceneQualityGrade = 'AAA' | 'PRODUCTION' | 'NEEDS_POLISH' | 'BLOCKED';

export interface SceneQualityReport {
  readonly score: number;
  readonly grade: SceneQualityGrade;
  readonly metrics: SceneQualityMetrics;
  readonly issues: readonly SceneDiagnosticIssue[];
}

export interface AnalyzeSceneOptions {
  readonly highPolyLodThreshold?: number;
  readonly drawCallWarnThreshold?: number;
  readonly outdoorExtentThresholdMeters?: number;
  readonly transparentWarnThreshold?: number;
}

export interface AutoFixResult {
  readonly fixedIssues: number;
  readonly actions: readonly string[];
}

function triangleCountOf(mesh: Mesh): number {
  const geo = mesh.geometry;
  const baseTris = geo.index
    ? Math.floor(geo.index.length / 3)
    : Math.floor((geo.getAttribute('position')?.count ?? 0) / 3);
  if (mesh instanceof InstancedMesh) {
    return baseTris * Math.max(0, mesh.count);
  }
  return baseTris;
}

function hasLodAncestor(node: SceneNode): boolean {
  let curr = node.parent;
  while (curr) {
    if ((curr as { isLODGroup?: boolean }).isLODGroup === true) return true;
    curr = curr.parent;
  }
  return false;
}

/**
 * Automated AI Scene Quality Inspector evaluating a live Aether3D `Scene` across all 10
 * visual, asset, lighting, atmosphere, texture, geometry, LOD, and draw-call diagnostics.
 */
export function analyzeSceneQuality(
  scene: Scene,
  options: AnalyzeSceneOptions = {},
): SceneQualityReport {
  const highPolyThreshold = options.highPolyLodThreshold ?? 1500;
  const drawCallWarn = options.drawCallWarnThreshold ?? 220;
  const outdoorExtentThreshold = options.outdoorExtentThresholdMeters ?? 18;
  const transparentWarn = options.transparentWarnThreshold ?? 14;

  const issues: SceneDiagnosticIssue[] = [];
  const materials = new Set<Material>();
  const geometries = new Set<Mesh['geometry']>();
  const textures = new Set<Texture2D<Uint8Array | Float32Array>>();
  const batchGroups = new Map<string, { geo: Mesh['geometry']; mat: Material; count: number; name: string }>();
  const geoIds = new WeakMap<Mesh['geometry'], number>();
  const matIds = new WeakMap<Material, number>();
  let nextGeoId = 1;
  let nextMatId = 1;

  const minBound = new Vector3(Infinity, Infinity, Infinity);
  const maxBound = new Vector3(-Infinity, -Infinity, -Infinity);

  let meshCount = 0;
  let instancedMeshCount = 0;
  let instancedInstanceTotal = 0;
  let estimatedTriangles = 0;
  let transparentMeshCount = 0;
  let doubleSidedOpaqueCount = 0;
  let customShaderCount = 0;
  let placeholderMaterialCount = 0;
  let unvariedSurfaceCount = 0;
  let missingNormalCount = 0;
  let missingTangentCount = 0;
  let missingUvCount = 0;
  let unLodHighPolyCount = 0;

  let directionalLightCount = 0;
  let pointLightCount = 0;
  let spotLightCount = 0;
  let hasShadowCaster = false;
  let ambientSum = 0;
  let hasFillLight = false;

  const inspectTexture = (
    tex: unknown,
    expectedLinear: boolean,
    role: string,
    ownerName: string,
  ): void => {
    if (!(tex instanceof Texture2D) || tex.disposed) return;
    const firstSeen = !textures.has(tex);
    textures.add(tex);
    if (!firstSeen) return;

    if (expectedLinear && tex.colorSpace !== 'linear') {
      issues.push({
        id: `tex-colorspace-${role}-${ownerName}`,
        severity: 'critical',
        category: 'texture_settings',
        message: `${role} texture on "${ownerName}" uses "${tex.colorSpace}" instead of "linear" color space.`,
        recommendation: 'Create data maps (normal/roughness/AO/detailNormal/height) with colorSpace: "linear".',
        autoFixable: false,
        nodeName: ownerName,
      });
    } else if (!expectedLinear && tex.colorSpace !== 'srgb' && tex.dataType === 'uint8') {
      issues.push({
        id: `tex-srgb-${role}-${ownerName}`,
        severity: 'warning',
        category: 'texture_settings',
        message: `Diffuse ${role} texture on "${ownerName}" uses "linear" color space instead of "srgb".`,
        recommendation: 'Set colorSpace: "srgb" on uint8 albedo textures for accurate linear gamma decoding.',
        autoFixable: false,
        nodeName: ownerName,
      });
    }

    if ((tex.width > 16 || tex.height > 16) && !tex.generateMipmaps) {
      issues.push({
        id: `tex-nomip-${role}-${ownerName}`,
        severity: 'warning',
        category: 'texture_settings',
        message: `${tex.width}x${tex.height} ${role} texture on "${ownerName}" disables mipmaps.`,
        recommendation: 'Enable generateMipmaps: true to avoid shimmering and aliasing at grazing camera angles.',
        autoFixable: false,
        nodeName: ownerName,
      });
    }
    if ((tex.width > 64 || tex.height > 64) && tex.anisotropy <= 1) {
      issues.push({
        id: `tex-aniso-${role}-${ownerName}`,
        severity: 'info',
        category: 'texture_settings',
        message: `${role} texture on "${ownerName}" uses anisotropy=${tex.anisotropy}.`,
        recommendation: 'Raise anisotropy (e.g. 8) on floor/ground/architectural maps for crisp oblique sharpness.',
        autoFixable: false,
        nodeName: ownerName,
      });
    }
  };

  scene.updateWorldMatrix();

  scene.traverse((node) => {
    if (!node.visible) return;

    if (node instanceof AmbientLight) {
      ambientSum += node.intensity;
      hasFillLight = true;
      return;
    }
    if (node instanceof HemisphereLight) {
      ambientSum += node.intensity * 0.5;
      hasFillLight = true;
      return;
    }
    if (node instanceof DirectionalLight) {
      directionalLightCount++;
      if (node.castShadow) hasShadowCaster = true;
      return;
    }
    if (node instanceof SpotLight) {
      spotLightCount++;
      return;
    }
    if (node instanceof PointLight) {
      pointLightCount++;
      return;
    }

    if (!(node instanceof Mesh)) return;
    meshCount++;
    const label = node.name || `Mesh#${meshCount}`;
    const geo = node.geometry;
    const mat = node.material;
    geometries.add(geo);
    materials.add(mat);

    if (geo.boundsDirty) geo.computeBoundingBox();
    const wx = node.worldMatrix.elements[12] ?? 0;
    const wy = node.worldMatrix.elements[13] ?? 0;
    const wz = node.worldMatrix.elements[14] ?? 0;
    const sx = Math.hypot(node.worldMatrix.elements[0] ?? 1, node.worldMatrix.elements[1] ?? 0, node.worldMatrix.elements[2] ?? 0);
    const sy = Math.hypot(node.worldMatrix.elements[4] ?? 0, node.worldMatrix.elements[5] ?? 1, node.worldMatrix.elements[6] ?? 0);
    const sz = Math.hypot(node.worldMatrix.elements[8] ?? 0, node.worldMatrix.elements[9] ?? 0, node.worldMatrix.elements[10] ?? 1);
    const localMin = geo.boundingBox.min;
    const localMax = geo.boundingBox.max;
    minBound.x = Math.min(minBound.x, wx + localMin.x * sx);
    minBound.y = Math.min(minBound.y, wy + localMin.y * sy);
    minBound.z = Math.min(minBound.z, wz + localMin.z * sz);
    maxBound.x = Math.max(maxBound.x, wx + localMax.x * sx);
    maxBound.y = Math.max(maxBound.y, wy + localMax.y * sy);
    maxBound.z = Math.max(maxBound.z, wz + localMax.z * sz);
    const maxDim = Math.max(
      (localMax.x - localMin.x) * sx,
      (localMax.y - localMin.y) * sy,
      (localMax.z - localMin.z) * sz,
    );

    const tris = triangleCountOf(node);
    estimatedTriangles += tris;

    if (node instanceof InstancedMesh) {
      instancedMeshCount++;
      instancedInstanceTotal += node.count;
    } else {
      let gid = geoIds.get(geo);
      if (!gid) {
        gid = nextGeoId++;
        geoIds.set(geo, gid);
      }
      let mid = matIds.get(mat);
      if (!mid) {
        mid = nextMatId++;
        matIds.set(mat, mid);
      }
      const key = `${gid}:${mid}`;
      const existing = batchGroups.get(key);
      if (existing) existing.count++;
      else batchGroups.set(key, { geo, mat, count: 1, name: label });
    }

    // 1. Placeholder / Missing PBR surface maps
    if (mat instanceof MeshBasicMaterial && mat.color.getHex() === 0xffffff && !mat.map && maxDim > 0.5) {
      placeholderMaterialCount++;
    } else if (
      mat instanceof MeshStandardMaterial &&
      !mat.map &&
      !mat.normalMap &&
      !mat.metallicRoughnessMap &&
      mat.color.getHex() === 0xffffff &&
      maxDim > 0.5
    ) {
      placeholderMaterialCount++;
    }

    // 2. Repetitive / flat large surfaces without normal or micro-detail variation
    if (
      mat instanceof MeshStandardMaterial &&
      maxDim >= 6 &&
      !mat.normalMap &&
      !mat.detailNormalMap
    ) {
      unvariedSurfaceCount++;
    }

    // 3. Geometry normals / tangents / UV validation (cached per unique geometry)
    if (!geo.getAttribute('normal')) {
      missingNormalCount++;
    }
    const usesNormal =
      mat instanceof MeshStandardMaterial && (Boolean(mat.normalMap) || Boolean(mat.detailNormalMap));
    if (usesNormal && !geo.getAttribute('uv')) {
      missingUvCount++;
    }
    if (usesNormal && geo.index && !geo.getAttribute('tangent')) {
      missingTangentCount++;
    }

    // 6. Transparency & expensive double-sided overdraw
    if (mat.alphaMode === 'blend' || mat.opacity < 0.99) transparentMeshCount++;
    else if (mat.side === 'double') doubleSidedOpaqueCount++;
    if (mat instanceof ShaderMaterial) customShaderCount++;

    // 8. High-poly mesh without LOD wrapper
    const baseTris = geo.index
      ? Math.floor(geo.index.length / 3)
      : Math.floor((geo.getAttribute('position')?.count ?? 0) / 3);
    if (baseTris >= highPolyThreshold && !hasLodAncestor(node)) {
      unLodHighPolyCount++;
    }

    // 9. Texture validation
    inspectTexture(mat.map, false, 'albedo', label);
    if (mat instanceof MeshStandardMaterial) {
      inspectTexture(mat.normalMap, true, 'normalMap', label);
      inspectTexture(mat.detailNormalMap, true, 'detailNormalMap', label);
      inspectTexture(mat.metallicRoughnessMap, true, 'metallicRoughnessMap', label);
      inspectTexture(mat.aoMap, true, 'aoMap', label);
    }
  });

  if (placeholderMaterialCount > 0) {
    issues.push({
      id: 'placeholder-materials',
      severity: 'warning',
      category: 'missing_material',
      message: `${placeholderMaterialCount} large mesh(es) use untextured white placeholder materials.`,
      recommendation: 'Assign calibrated presets via createUniversalMaterial(...) or generatePbrMaterialMaps(...).',
      autoFixable: false,
    });
  }

  if (unvariedSurfaceCount > 0) {
    issues.push({
      id: 'flat-large-surfaces',
      severity: 'warning',
      category: 'repetitive_texture',
      message: `${unvariedSurfaceCount} large surface(s) (>= 6m) lack both normalMap and detailNormalMap.`,
      recommendation: 'Attach normalMap and detailNormalMap (with RNM micro-grain or triplanar projection) to eliminate flat plastic sheen.',
      autoFixable: false,
    });
  }

  if (missingNormalCount > 0) {
    issues.push({
      id: 'missing-vertex-normals',
      severity: 'critical',
      category: 'geometry_normals',
      message: `${missingNormalCount} mesh(es) lack vertex normals.`,
      recommendation: 'Call geometry.computeVertexNormals() or applySafeSceneFixes(scene).',
      autoFixable: true,
    });
  }
  if (missingTangentCount > 0) {
    issues.push({
      id: 'missing-tangents',
      severity: 'warning',
      category: 'geometry_normals',
      message: `${missingTangentCount} normal-mapped indexed mesh(es) lack tangent frames (falling back to screen derivative TBN).`,
      recommendation: 'Call geometry.computeTangents() or applySafeSceneFixes(scene) for crisp artifact-free normal mapping.',
      autoFixable: true,
    });
  }
  if (missingUvCount > 0) {
    issues.push({
      id: 'missing-uvs-normal',
      severity: 'critical',
      category: 'geometry_normals',
      message: `${missingUvCount} normal-mapped mesh(es) have no UV attribute.`,
      recommendation: 'Generate UVs via generateBoxProjectionUvs() or enable triplanar projection.',
      autoFixable: false,
    });
  }

  if (geometries.size > 0) {
    let invalidGeoCount = 0;
    for (const geo of geometries) {
      if (geo.disposed) continue;
      if (!geo.getAttribute('position')) {
        invalidGeoCount++;
        continue;
      }
      const rep = validateMeshGeometry(geo);
      if (rep.nonFiniteVertices > 0 || rep.outOfRangeIndices > 0) {
        invalidGeoCount++;
      }
    }
    if (invalidGeoCount > 0) {
      issues.push({
        id: 'invalid-geometry-buffers',
        severity: 'critical',
        category: 'geometry_normals',
        message: `${invalidGeoCount} geometry buffer(s) contain non-finite vertices or out-of-range indices.`,
        recommendation: 'Run repairMeshGeometry() before rendering.',
        autoFixable: false,
      });
    }
  }

  // 4. Lighting Quality
  if (directionalLightCount === 0 && pointLightCount === 0 && spotLightCount === 0) {
    issues.push({
      id: 'no-scene-lights',
      severity: 'critical',
      category: 'lighting_quality',
      message: 'Scene has no directional, point, or spot lights; shaded PBR surfaces will appear nearly unlit.',
      recommendation: 'Add a shadow-casting DirectionalLight and HemisphereLight, or run applySafeSceneFixes(scene).',
      autoFixable: true,
    });
  } else if (directionalLightCount > 0 && !hasShadowCaster) {
    issues.push({
      id: 'no-shadow-caster',
      severity: 'warning',
      category: 'lighting_quality',
      message: 'DirectionalLight present but castShadow is disabled.',
      recommendation: 'Enable light.castShadow = true with multi-cascade shadows to ground geometry.',
      autoFixable: true,
    });
  }
  if (!hasFillLight && meshCount > 0) {
    issues.push({
      id: 'no-ambient-fill',
      severity: 'info',
      category: 'lighting_quality',
      message: 'Scene has no AmbientLight or HemisphereLight sky-ground fill; shadow crevices may crush to pure black.',
      recommendation: 'Add a HemisphereLight for sky-to-ground indirect bounce.',
      autoFixable: false,
    });
  }
  if (ambientSum > 0.85) {
    issues.push({
      id: 'washed-out-ambient',
      severity: 'warning',
      category: 'lighting_quality',
      message: `Combined ambient/hemisphere intensity (${ambientSum.toFixed(2)}) washes out shadow contrast.`,
      recommendation: 'Keep ambient intensity <= 0.35 and rely on key DirectionalLight + SSAO for strong lighting separation.',
      autoFixable: false,
    });
  }
  if (directionalLightCount > 4 || pointLightCount > 4 || spotLightCount > 4) {
    issues.push({
      id: 'exceeds-webgl2-light-cap',
      severity: 'warning',
      category: 'lighting_quality',
      message: `Light counts (dir=${directionalLightCount}, pt=${pointLightCount}, spot=${spotLightCount}) exceed WebGL2 forward shader slots (4 per type).`,
      recommendation: 'Keep at most 4 active lights per type or cull distant auxiliary lights.',
      autoFixable: false,
    });
  }

  // 5. Atmosphere & Volumetric Depth
  const fogVolumes = scene.getFogVolumes(true);
  const hasVolumetricFog =
    scene.fogDensity > 0 ||
    (scene.volumetricLighting.enabled && scene.volumetricLighting.density > 0) ||
    fogVolumes.length > 0;
  const extent =
    meshCount > 0 && Number.isFinite(minBound.x)
      ? Math.hypot(maxBound.x - minBound.x, maxBound.y - minBound.y, maxBound.z - minBound.z)
      : 0;
  if (extent >= outdoorExtentThreshold && (!scene.skyAtmosphere || !hasVolumetricFog)) {
    issues.push({
      id: 'missing-outdoor-atmosphere',
      severity: 'warning',
      category: 'environment_atmosphere',
      message: `Large ${extent.toFixed(1)}m scene lacks ${!scene.skyAtmosphere ? 'skyAtmosphere' : 'aerial/volumetric fog'}.`,
      recommendation: 'Enable scene.skyAtmosphere = true and VolumetricAtmosphereController or scene.fogDensity (~0.003–0.012).',
      autoFixable: true,
    });
  }
  if (scene.fogDensity > 0.08 || (scene.volumetricLighting.enabled && scene.volumetricLighting.density > 0.08)) {
    issues.push({
      id: 'excessive-fog-density',
      severity: 'warning',
      category: 'environment_atmosphere',
      message: 'Global fog density exceeds 0.08 and may severely obscure mid/far geometry.',
      recommendation: 'Keep global density in 0.003–0.035 and use localized FogVolumes for thick pockets of smoke or mist.',
      autoFixable: false,
    });
  }
  if (fogVolumes.length > 8) {
    issues.push({
      id: 'fog-volume-limit',
      severity: 'info',
      category: 'environment_atmosphere',
      message: `Scene has ${fogVolumes.length} active FogVolumes; VolumetricFogPass evaluates up to 8 closest active volumes per pass.`,
      recommendation: 'Consolidate distant small FogVolumes or disable inactive zone volumes via volume.enabled = false.',
      autoFixable: false,
    });
  }

  // 6. Overdraw & Custom Shader Warning
  if (transparentMeshCount > transparentWarn) {
    issues.push({
      id: 'excessive-transparent-overdraw',
      severity: 'warning',
      category: 'expensive_shader_overdraw',
      message: `${transparentMeshCount} alpha-blended meshes increase fill-rate overdraw.`,
      recommendation: 'Switch sharp foliage/fences to alphaMode: "mask" with alphaTest instead of full alpha blending.',
      autoFixable: false,
    });
  }
  if (doubleSidedOpaqueCount > 12 || customShaderCount > 16) {
    issues.push({
      id: 'heavy-fill-cost',
      severity: 'info',
      category: 'expensive_shader_overdraw',
      message: `${doubleSidedOpaqueCount} double-sided opaque meshes and ${customShaderCount} custom ShaderMaterials active.`,
      recommendation: 'Prefer front-face culling on closed manifold geometry.',
      autoFixable: false,
    });
  }

  // 7. Instancing Batch Candidates
  let repeatedBatchCandidates = 0;
  for (const group of batchGroups.values()) {
    if (group.count >= 4) repeatedBatchCandidates += group.count - 1;
  }
  if (repeatedBatchCandidates >= 6) {
    issues.push({
      id: 'instancing-opportunity',
      severity: 'warning',
      category: 'excessive_draw_calls',
      message: `${repeatedBatchCandidates} non-instanced meshes repeat identical geometry+material pairs.`,
      recommendation: 'Merge repeated trees, props, pillars, or clutter into InstancedMesh to cut WebGL2 draw calls.',
      autoFixable: false,
    });
  }

  // 8. LOD Coverage
  if (unLodHighPolyCount > 0) {
    issues.push({
      id: 'missing-lod-groups',
      severity: 'info',
      category: 'lod_configuration',
      message: `${unLodHighPolyCount} high-detail mesh(es) (>= ${highPolyThreshold} tris) have no LODGroup wrapper.`,
      recommendation: 'Wrap high-poly assets in LODGroup using decimateMeshLOD() for distance scaling.',
      autoFixable: false,
    });
  }

  // 10. Overall Bottleneck Check
  const nonInstanced = meshCount - instancedMeshCount;
  const estDrawCalls = nonInstanced + instancedMeshCount;
  if (estDrawCalls > drawCallWarn) {
    issues.push({
      id: 'high-draw-call-budget',
      severity: 'warning',
      category: 'rendering_bottleneck',
      message: `Scene submits ~${estDrawCalls} meshes before frustum culling (threshold ${drawCallWarn}).`,
      recommendation: 'Enable InstancedMesh batching, packTextureAtlas(), and LODGroup culling.',
      autoFixable: false,
    });
  }

  let estimatedTextureBytes = 0;
  for (const tex of textures) {
    estimatedTextureBytes += tex.pixels.byteLength;
  }

  let score = 100;
  for (const issue of issues) {
    if (issue.severity === 'critical') score -= 18;
    else if (issue.severity === 'warning') score -= 7;
    else score -= 2;
  }
  score = Math.max(0, Math.min(100, score));

  const hasCritical = issues.some((i) => i.severity === 'critical');
  const grade: SceneQualityGrade =
    hasCritical && score < 60
      ? 'BLOCKED'
      : score >= 88 && !hasCritical
        ? 'AAA'
        : score >= 70
          ? 'PRODUCTION'
          : 'NEEDS_POLISH';

  return {
    score,
    grade,
    metrics: {
      meshCount,
      instancedMeshCount,
      instancedInstanceTotal,
      uniqueMaterialCount: materials.size,
      uniqueGeometryCount: geometries.size,
      uniqueTextureCount: textures.size,
      estimatedTriangles,
      estimatedTextureBytes,
      repeatedBatchCandidates,
      transparentMeshCount,
      directionalLightCount,
      pointLightCount,
      spotLightCount,
      hasShadowCaster,
      sceneExtentMeters: Number(extent.toFixed(2)),
    },
    issues,
  };
}

/**
 * Applies strictly safe, reversible visual and geometric repairs directly on a live Scene
 * (computes missing normals & tangents, enables sky atmosphere/aerial fog outdoors, enables shadows).
 */
export function applySafeSceneFixes(scene: Scene): AutoFixResult {
  const actions: string[] = [];
  let fixedNormals = 0;
  let fixedTangents = 0;
  let hasDirectional = false;
  let enabledShadow = 0;

  const minBound = new Vector3(Infinity, Infinity, Infinity);
  const maxBound = new Vector3(-Infinity, -Infinity, -Infinity);
  let meshCount = 0;

  scene.updateWorldMatrix();
  scene.traverse((node) => {
    if (!node.visible) return;
    if (node instanceof DirectionalLight) {
      hasDirectional = true;
      if (!node.castShadow) {
        node.castShadow = true;
        enabledShadow++;
      }
      return;
    }
    if (!(node instanceof Mesh)) return;
    meshCount++;
    const geo = node.geometry;
    if (!geo.getAttribute('normal') && geo.getAttribute('position')) {
      geo.computeVertexNormals();
      fixedNormals++;
    }
    const usesNormal =
      node.material instanceof MeshStandardMaterial &&
      (Boolean(node.material.normalMap) || Boolean(node.material.detailNormalMap));
    if (usesNormal && geo.index && geo.getAttribute('uv') && !geo.getAttribute('tangent')) {
      geo.computeTangents();
      fixedTangents++;
    }
    if (geo.boundsDirty) geo.computeBoundingBox();
    const wx = node.worldMatrix.elements[12] ?? 0;
    const wy = node.worldMatrix.elements[13] ?? 0;
    const wz = node.worldMatrix.elements[14] ?? 0;
    minBound.x = Math.min(minBound.x, wx + geo.boundingBox.min.x);
    minBound.y = Math.min(minBound.y, wy + geo.boundingBox.min.y);
    minBound.z = Math.min(minBound.z, wz + geo.boundingBox.min.z);
    maxBound.x = Math.max(maxBound.x, wx + geo.boundingBox.max.x);
    maxBound.y = Math.max(maxBound.y, wy + geo.boundingBox.max.y);
    maxBound.z = Math.max(maxBound.z, wz + geo.boundingBox.max.z);
  });

  if (fixedNormals > 0) actions.push(`Computed vertex normals for ${fixedNormals} mesh(es).`);
  if (fixedTangents > 0) actions.push(`Computed tangent attributes for ${fixedTangents} normal-mapped mesh(es).`);
  if (enabledShadow > 0) actions.push(`Enabled directional shadow casting on ${enabledShadow} light(s).`);

  if (!hasDirectional && meshCount > 0) {
    const keyLight = new DirectionalLight(0xfff1d8, 2.4);
    keyLight.position.set(22, 34, 18);
    keyLight.lookAt(new Vector3(0, 0, 0));
    keyLight.castShadow = true;
    scene.add(keyLight);
    actions.push('Added default shadow-casting DirectionalLight to unlit scene.');
  }

  const extent =
    meshCount > 0 && Number.isFinite(minBound.x)
      ? Math.hypot(maxBound.x - minBound.x, maxBound.y - minBound.y, maxBound.z - minBound.z)
      : 0;
  if (extent >= 18) {
    if (!scene.skyAtmosphere) {
      scene.skyAtmosphere = true;
      actions.push('Enabled Rayleigh/Mie skyAtmosphere on outdoor scene.');
    }
    if (scene.fogDensity <= 0) {
      scene.fogColor = scene.fogColor ?? 0x9cb9d6;
      scene.fogDensity = 0.0042;
      actions.push('Configured aerial exponential depth fog (fogDensity=0.0042).');
    }
  }

  return {
    fixedIssues: actions.length,
    actions,
  };
}
