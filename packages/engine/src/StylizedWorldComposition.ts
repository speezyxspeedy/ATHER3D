import { HemisphereLight, PointLight, SpotLight } from '@aether3d/lighting';
import {
  Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  ShaderMaterial,
  VISUAL_STYLE_LIBRARY,
  applyVisualStyleToToonMaterial,
  type VisualStyleId,
} from '@aether3d/materials';
import { Vector3, clamp } from '@aether3d/math';
import {
  BloomPass,
  KuwaharaPainterlyPass,
  OutlineEdgePass,
  ToneMappingPass,
  VignettePass,
  type PostProcessComposer,
} from '@aether3d/postprocessing';
import {
  AmbientLight,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Scene,
  type SceneNode,
} from '@aether3d/scene';

export interface CompositionLayerSummary {
  readonly foregroundCount: number;
  readonly midgroundCount: number;
  readonly backgroundCount: number;
  readonly foregroundRatio: number;
  readonly midgroundRatio: number;
  readonly backgroundRatio: number;
}

export interface WorldCompositionReport {
  readonly score: number;
  readonly grade: 'AAA' | 'PRODUCTION' | 'NEEDS_POLISH' | 'BLOCKED';
  readonly layers: CompositionLayerSummary;
  readonly focalHierarchyScore: number;
  readonly colorHarmonyScore: number;
  readonly clutterRisk: number;
  readonly totalVisualNodes: number;
  readonly distinctRadiusSpread: number;
  readonly issues: readonly string[];
  readonly recommendations: readonly string[];
}

export interface CompositionEvaluationOptions {
  readonly focalPoint?: Vector3;
  readonly foregroundMaxDist?: number;
  readonly midgroundMaxDist?: number;
  readonly clutterCellSize?: number;
}

function approxRadiusOf(mesh: Mesh): number {
  const geo = mesh.geometry;
  const r = geo.boundingSphere?.radius ?? 1;
  const maxScale = Math.max(Math.abs(mesh.scale.x), Math.abs(mesh.scale.y), Math.abs(mesh.scale.z), 0.1);
  return r * maxScale;
}

/**
 * Evaluates spatial composition depth layers (foreground / midground / background),
 * scale focal hierarchy, palette coherence, and clutter crowding across a Scene.
 */
export function evaluateWorldComposition(
  scene: Scene,
  camera?: PerspectiveCamera | null,
  options: CompositionEvaluationOptions = {},
): WorldCompositionReport {
  const camPos = camera?.position ?? new Vector3(0, 12, 34);
  const fgDist = options.foregroundMaxDist ?? 24;
  const mgDist = options.midgroundMaxDist ?? 72;
  const cellSize = Math.max(2, options.clutterCellSize ?? 5);

  const meshes: Mesh[] = [];
  scene.traverse((node: SceneNode) => {
    if (node instanceof Mesh && node.visible) {
      meshes.push(node);
    }
  });

  let fg = 0;
  let mg = 0;
  let bg = 0;
  let maxHeroSize = 0;
  let avgPropSize = 0;
  let propCount = 0;
  const cellCounts = new Map<string, number>();
  const hueBuckets = new Set<number>();

  for (const m of meshes) {
    m.updateWorldMatrix(false);
    const wx = m.worldMatrix.elements[12] ?? m.position.x;
    const wy = m.worldMatrix.elements[13] ?? m.position.y;
    const wz = m.worldMatrix.elements[14] ?? m.position.z;
    const d = Math.hypot(wx - camPos.x, wy - camPos.y, wz - camPos.z);

    const weight = m instanceof InstancedMesh ? Math.min(8, Math.ceil(m.count / 12)) : 1;
    if (d <= fgDist) fg += weight;
    else if (d <= mgDist) mg += weight;
    else bg += weight;

    const r = approxRadiusOf(m);
    if (r > maxHeroSize) maxHeroSize = r;
    avgPropSize += r;
    propCount++;

    if (!(m instanceof InstancedMesh) && r < 22) {
      const ck = `${Math.floor(wx / cellSize)}_${Math.floor(wz / cellSize)}`;
      cellCounts.set(ck, (cellCounts.get(ck) ?? 0) + 1);
    }

    const col = m.material.color;
    const hueHash = Math.round(col.r * 5) * 36 + Math.round(col.g * 5) * 6 + Math.round(col.b * 5);
    hueBuckets.add(hueHash);
  }

  const totalLayers = Math.max(1, fg + mg + bg);
  const fgRatio = fg / totalLayers;
  const mgRatio = mg / totalLayers;
  const bgRatio = bg / totalLayers;

  const layers: CompositionLayerSummary = {
    foregroundCount: fg,
    midgroundCount: mg,
    backgroundCount: bg,
    foregroundRatio: Number(fgRatio.toFixed(3)),
    midgroundRatio: Number(mgRatio.toFixed(3)),
    backgroundRatio: Number(bgRatio.toFixed(3)),
  };

  let maxCellDensity = 0;
  for (const c of cellCounts.values()) {
    if (c > maxCellDensity) maxCellDensity = c;
  }
  const clutterRisk = clamp((maxCellDensity - 4) / 8, 0, 1);

  const avgSize = propCount > 0 ? avgPropSize / propCount : 1;
  const hierarchyRatio = maxHeroSize / Math.max(0.5, avgSize);
  const focalHierarchyScore = clamp(Math.round(hierarchyRatio * 24), 25, 100);
  const colorHarmonyScore = clamp(
    Math.round(100 - Math.max(0, hueBuckets.size - 14) * 3.5),
    45,
    100,
  );

  const issues: string[] = [];
  const recommendations: string[] = [];

  let depthBalanceScore = 100;
  if (fg === 0) {
    depthBalanceScore -= 18;
    issues.push('No foreground framing elements within 24m of active camera.');
    recommendations.push('Place framing branches, stone lanterns, boulders, or foliage clumps in the foreground.');
  }
  if (mg === 0) {
    depthBalanceScore -= 25;
    issues.push('Midground focal anchor missing between 24m and 72m.');
    recommendations.push('Position primary architectural landmark (Torii, Pagoda, Bridge, or Pond) in the midground.');
  }
  if (bg === 0) {
    depthBalanceScore -= 14;
    issues.push('Background mountain ridges or horizon silhouettes missing beyond 72m.');
    recommendations.push('Include valley peaks or distant pine clusters with atmospheric distance tinting.');
  }
  if (clutterRisk > 0.55) {
    issues.push(`High spatial crowding detected in local grid cell (${maxCellDensity} overlapping single meshes).`);
    recommendations.push('Increase spacing along trails and convert dense repeating props into InstancedMesh.');
  }
  if (hueBuckets.size > 16) {
    issues.push(`Wide un-curated color spread (${hueBuckets.size} distinct albedo clusters).`);
    recommendations.push('Harmonize secondary surfaces using a unified VisualStyleId from VISUAL_STYLE_LIBRARY.');
  }

  const score = clamp(
    Math.round(
      depthBalanceScore * 0.4 +
        focalHierarchyScore * 0.25 +
        colorHarmonyScore * 0.2 +
        (1 - clutterRisk) * 100 * 0.15,
    ),
    0,
    100,
  );

  const grade: WorldCompositionReport['grade'] =
    score >= 86 ? 'AAA' : score >= 70 ? 'PRODUCTION' : score >= 45 ? 'NEEDS_POLISH' : 'BLOCKED';

  return {
    score,
    grade,
    layers,
    focalHierarchyScore,
    colorHarmonyScore,
    clutterRisk: Number(clutterRisk.toFixed(3)),
    totalVisualNodes: meshes.length,
    distinctRadiusSpread: Number((maxHeroSize - avgSize).toFixed(2)),
    issues,
    recommendations,
  };
}

export interface WorldArtDirectionIntent {
  readonly theme: string;
  readonly styleId: VisualStyleId;
  readonly biome?: 'japanese_valley' | 'anime_highlands' | 'painterly_forest' | 'coastal_cliffs' | 'hybrid_mountain_basin';
  readonly timeOfDay?: 'dawn' | 'day' | 'golden_hour' | 'dusk' | 'night';
  readonly season?: 'spring_sakura' | 'summer_lush' | 'autumn_maple' | 'winter_frost';
}

export interface WorldArtDirectionPlan {
  readonly styleId: VisualStyleId;
  readonly styleName: string;
  readonly renderMode: string;
  readonly biome: string;
  readonly season: string;
  readonly timeOfDay: string;
  readonly keyLandmarks: readonly string[];
  readonly materialDirectives: {
    readonly defaultBands: number;
    readonly rampSoftness: number;
    readonly shadowTintHex: number;
    readonly outlineWidthPx: number;
    readonly outlineColorHex: number;
    readonly distanceTintHex: number;
    readonly distanceTintStrength: number;
    readonly painterlyBrushStrength: number;
    readonly foliageSubsurface: number;
  };
  readonly atmosphereDirectives: {
    readonly skyZenithHex: number;
    readonly skyHorizonHex: number;
    readonly fogHex: number;
    readonly fogDensity: number;
    readonly sunHex: number;
    readonly sunIntensity: number;
  };
  readonly recommendedVfx: readonly string[];
  readonly cameraPresets: readonly string[];
}

/**
 * AI-agent-friendly typed art direction generator translating a high-level creative intent
 * into an actionable scene blueprint, material tuning rules, lighting setup, and VFX list.
 */
export function generateWorldArtDirectionPlan(intent: WorldArtDirectionIntent): WorldArtDirectionPlan {
  const style = VISUAL_STYLE_LIBRARY[intent.styleId];
  const biome = intent.biome ?? (intent.styleId === 'stylized_japanese_landscape' ? 'japanese_valley' : 'painterly_forest');
  const season = intent.season ?? (biome === 'japanese_valley' ? 'spring_sakura' : 'summer_lush');
  const timeOfDay = intent.timeOfDay ?? 'golden_hour';

  const landmarks =
    biome === 'japanese_valley'
      ? ['Vermilion Torii Gate', '3-Tier Pagoda Sanctuary', 'Arched Wooden Bridge', 'Stone Toro Lanterns', 'Waterfall Plunge Pool']
      : biome === 'coastal_cliffs'
        ? ['Coastal Pier Pavilion', 'Cliff Stone Lantern', 'Turquoise Lagoon Basin', 'Boulder Sea Stacks']
        : biome === 'anime_highlands'
          ? ['Terraced Shrine Arch', 'Floating Vista Stones', 'Wind-Swept Blossom Grove']
          : ['Storybook Cottage', 'Mossy Stone Crossing', 'Sunlit Forest Clearing', 'Hollow Timber Footbridge'];

  const recommendedVfx =
    season === 'spring_sakura'
      ? ['cherry_petals', 'fireflies', 'waterfall_mist', 'wind_trails']
      : season === 'autumn_maple'
        ? ['drifting_leaves', 'wind_trails', 'fireflies']
        : season === 'winter_frost'
          ? ['wind_trails', 'magic_sparkles', 'waterfall_mist']
          : ['fireflies', 'waterfall_mist', 'wind_trails'];

  return {
    styleId: style.id,
    styleName: style.name,
    renderMode: style.renderMode,
    biome,
    season,
    timeOfDay,
    keyLandmarks: landmarks,
    materialDirectives: {
      defaultBands: style.defaultBands,
      rampSoftness: style.rampSoftness,
      shadowTintHex: style.palette.shadowTintHex,
      outlineWidthPx: style.outlineWidthPx,
      outlineColorHex: style.outlineColorHex,
      distanceTintHex: style.palette.distanceTintHex,
      distanceTintStrength: style.palette.distanceTintStrength,
      painterlyBrushStrength: style.painterlyBrushStrength,
      foliageSubsurface: style.subsurfaceDefault,
    },
    atmosphereDirectives: {
      skyZenithHex: style.palette.skyZenithHex,
      skyHorizonHex: style.palette.skyHorizonHex,
      fogHex: style.palette.fogHex,
      fogDensity: style.palette.fogDensity,
      sunHex: style.palette.sunHex,
      sunIntensity: timeOfDay === 'night' ? style.palette.sunIntensity * 0.35 : style.palette.sunIntensity,
    },
    recommendedVfx,
    cameraPresets: ['valley_panorama', 'torii_low_approach', 'pond_bridge_glide', 'waterfall_cascade_view', 'hero_orbit'],
  };
}

/**
 * Applies any Visual Style profile across scene lights, fog, toon materials, and post-processing passes.
 */
export function applyVisualStyleToScene(
  scene: Scene,
  styleId: VisualStyleId,
  composer?: PostProcessComposer | null,
): void {
  const style = VISUAL_STYLE_LIBRARY[styleId];
  scene.backgroundColor = style.palette.skyZenithHex;
  scene.fogColor = style.palette.fogHex;
  scene.fogDensity = style.palette.fogDensity;

  scene.traverse((node: SceneNode) => {
    if (node instanceof DirectionalLight) {
      node.color.setHex(style.palette.sunHex);
      node.intensity = style.palette.sunIntensity;
    } else if (node instanceof AmbientLight) {
      node.color.setHex(style.palette.ambientHex);
    } else if (node instanceof HemisphereLight) {
      node.color.setHex(style.palette.hemiSkyHex);
      node.groundColor.setHex(style.palette.hemiGroundHex);
    } else if (node instanceof Mesh) {
      const mat = node.material;
      if (mat instanceof MeshToonMaterial) {
        applyVisualStyleToToonMaterial(mat, styleId, { preserveBaseColor: true });
      }
    }
  });

  if (composer) {
    for (const pass of composer.getPasses()) {
      if (pass instanceof OutlineEdgePass) {
        pass.enabled = style.post.outlineEdgeStrength > 0.01;
        pass.strength = style.post.outlineEdgeStrength;
        pass.thickness = Math.max(0.5, style.post.outlineWidthScale);
        const oc = style.outlineColorHex;
        pass.edgeColor = [((oc >> 16) & 255) / 255, ((oc >> 8) & 255) / 255, (oc & 255) / 255];
      } else if (pass instanceof KuwaharaPainterlyPass) {
        pass.enabled = style.post.kuwaharaStrength > 0.01;
        pass.strength = style.post.kuwaharaStrength;
        pass.radius = style.post.kuwaharaRadius;
      } else if (pass instanceof BloomPass) {
        pass.threshold = style.post.bloomThreshold;
        pass.strength = style.post.bloomStrength;
      } else if (pass instanceof ToneMappingPass) {
        pass.saturation = style.post.saturation;
        pass.contrast = style.post.contrast;
      } else if (pass instanceof VignettePass) {
        pass.darkness = style.post.vignetteStrength * 2.5;
      }
    }
  }
}

export interface StylizedWorldQualityReport {
  readonly styleId: VisualStyleId;
  readonly overallScore: number;
  readonly grade: 'AAA' | 'PRODUCTION' | 'NEEDS_POLISH' | 'BLOCKED';
  readonly styleConsistencyRatio: number;
  readonly compositionScore: number;
  readonly lightingScore: number;
  readonly environmentCompletenessScore: number;
  readonly meshCount: number;
  readonly totalInstances: number;
  readonly diagnostics: readonly string[];
}

/**
 * Runs an automated multi-domain quality audit on a stylized scene checking material coherence
 * against the target Visual Style, shadow/lighting balance, composition layers, water & foliage presence.
 */
export function evaluateStylizedWorldQuality(
  scene: Scene,
  styleId: VisualStyleId,
  camera?: PerspectiveCamera | null,
): StylizedWorldQualityReport {
  const style = VISUAL_STYLE_LIBRARY[styleId];
  const comp = evaluateWorldComposition(scene, camera);

  let meshCount = 0;
  let totalInstances = 0;
  let styleAlignedMaterials = 0;
  let hasDirectionalKey = false;
  let hasShadowCaster = false;
  let hasFillLight = false;
  let hasWater = false;
  let hasNatureInstancing = false;
  const matsSeen = new Set<Material>();

  scene.traverse((node: SceneNode) => {
    if (node instanceof DirectionalLight) {
      hasDirectionalKey = true;
      if (node.castShadow) hasShadowCaster = true;
    } else if (node instanceof AmbientLight || node instanceof HemisphereLight || node instanceof PointLight || node instanceof SpotLight) {
      hasFillLight = true;
    } else if (node instanceof Mesh && node.visible) {
      meshCount++;
      if (node instanceof InstancedMesh) {
        totalInstances += node.count;
        if (node.name.includes('grass') || node.name.includes('sakura') || node.name.includes('pine') || node.name.includes('foliage') || node.name.includes('reed') || node.name.includes('bush')) {
          hasNatureInstancing = true;
        }
      }
      if (node.name.includes('water') || node instanceof Mesh && node.material instanceof ShaderMaterial) {
        hasWater = true;
      }
      const mat = node.material;
      if (!matsSeen.has(mat)) {
        matsSeen.add(mat);
        if (style.renderMode === 'pbr') {
          if (mat instanceof MeshStandardMaterial || mat instanceof MeshPhysicalMaterial) styleAlignedMaterials++;
        } else if (style.renderMode === 'hybrid_pbr_toon') {
          if (mat instanceof MeshToonMaterial || mat instanceof MeshPhysicalMaterial || mat instanceof MeshStandardMaterial || mat instanceof ShaderMaterial) {
            styleAlignedMaterials++;
          }
        } else {
          if (mat instanceof MeshToonMaterial || mat instanceof ShaderMaterial) styleAlignedMaterials++;
        }
      }
    }
  });

  const styleRatio = matsSeen.size > 0 ? styleAlignedMaterials / matsSeen.size : 0;
  let lightingScore = 40;
  if (hasDirectionalKey) lightingScore += 25;
  if (hasShadowCaster) lightingScore += 20;
  if (hasFillLight) lightingScore += 15;

  let envScore = 40;
  if (hasNatureInstancing) envScore += 30;
  if (hasWater) envScore += 20;
  if (scene.fogDensity > 0) envScore += 10;

  const diagnostics: string[] = [...comp.issues];
  if (styleRatio < 0.7) {
    diagnostics.push(
      `Only ${Math.round(styleRatio * 100)}% of scene materials align with ${style.name} (${style.renderMode}).`,
    );
  }
  if (!hasShadowCaster) {
    diagnostics.push('Enable castShadow on key DirectionalLight for grounded stylized silhouettes.');
  }
  if (!hasNatureInstancing) {
    diagnostics.push('No GPU-instanced vegetation layers detected; foliage batching improves frame time.');
  }

  const overallScore = clamp(
    Math.round(comp.score * 0.35 + styleRatio * 100 * 0.25 + lightingScore * 0.2 + envScore * 0.2),
    0,
    100,
  );
  const grade: StylizedWorldQualityReport['grade'] =
    overallScore >= 86 ? 'AAA' : overallScore >= 70 ? 'PRODUCTION' : overallScore >= 45 ? 'NEEDS_POLISH' : 'BLOCKED';

  return {
    styleId,
    overallScore,
    grade,
    styleConsistencyRatio: Number(styleRatio.toFixed(3)),
    compositionScore: comp.score,
    lightingScore,
    environmentCompletenessScore: envScore,
    meshCount,
    totalInstances,
    diagnostics,
  };
}
