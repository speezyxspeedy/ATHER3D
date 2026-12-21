export type QualityPresetId =
  | 'low'
  | 'medium'
  | 'high'
  | 'ultra'
  | 'cinematic'
  | 'anime-stylized'
  | 'realistic'
  | 'hybrid';

export interface QualityProfile {
  readonly id: QualityPresetId;
  readonly resolutionScale: number;
  readonly shadowResolution: number;
  readonly shadowCascades: number;
  readonly maxLights: number;
  readonly bloomEnabled: boolean;
  readonly antiAliasing: 'none' | 'fxaa' | 'msaa';
  readonly artDirection: 'realistic' | 'anime' | 'hybrid';
}

export const QUALITY_PROFILES: Record<QualityPresetId, QualityProfile> = {
  low: { id: 'low', resolutionScale: 0.75, shadowResolution: 512, shadowCascades: 1, maxLights: 2, bloomEnabled: false, antiAliasing: 'none', artDirection: 'realistic' },
  medium: { id: 'medium', resolutionScale: 1.0, shadowResolution: 1024, shadowCascades: 2, maxLights: 4, bloomEnabled: false, antiAliasing: 'fxaa', artDirection: 'realistic' },
  high: { id: 'high', resolutionScale: 1.0, shadowResolution: 2048, shadowCascades: 4, maxLights: 8, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'realistic' },
  ultra: { id: 'ultra', resolutionScale: 1.0, shadowResolution: 2048, shadowCascades: 4, maxLights: 12, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'realistic' },
  cinematic: { id: 'cinematic', resolutionScale: 1.25, shadowResolution: 4096, shadowCascades: 4, maxLights: 12, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'realistic' },
  'anime-stylized': { id: 'anime-stylized', resolutionScale: 1.0, shadowResolution: 1024, shadowCascades: 2, maxLights: 6, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'anime' },
  realistic: { id: 'realistic', resolutionScale: 1.0, shadowResolution: 2048, shadowCascades: 4, maxLights: 12, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'realistic' },
  hybrid: { id: 'hybrid', resolutionScale: 1.0, shadowResolution: 2048, shadowCascades: 4, maxLights: 8, bloomEnabled: true, antiAliasing: 'msaa', artDirection: 'hybrid' },
};

export interface VisualContextMetadata {
  category: 'character' | 'weapon' | 'architecture' | 'terrain' | 'foliage' | 'prop';
  surface: 'skin' | 'hair' | 'metal' | 'wood' | 'stone' | 'cloth' | 'water';
  biome?: 'forest' | 'desert' | 'snow' | 'urban' | 'dungeon';
  weather?: 'clear' | 'rain' | 'snow' | 'fog';
  style?: 'realistic' | 'anime' | 'hybrid';
  age?: number; // 0 = pristine, 1 = heavily weathered
}

export interface VisualRecommendation {
  readonly materialClass: 'MeshStandardMaterial' | 'MeshPhysicalMaterial' | 'MeshToonMaterial';
  readonly roughness: number;
  readonly metalness: number;
  readonly clearcoat: number;
  readonly toonBands?: number;
  readonly detailNormalStrength?: number;
  readonly specularIntensity?: number;
  readonly recommendedLayerMode?: 'height' | 'rust' | 'moss' | 'snow' | 'wetness' | 'dirt' | 'peeling_paint';
  readonly suggestedUniversalId?: string;
  readonly recommendedPostPasses?: readonly string[];
  readonly suggestedMaps: readonly string[];
  readonly rationale: readonly string[];
}

export function adviseVisualContext(ctx: VisualContextMetadata): VisualRecommendation {
  const style = ctx.style ?? 'realistic';
  const age = Math.max(0, Math.min(1, ctx.age ?? 0));
  const rationale: string[] = [];
  const suggestedMaps: string[] = ['baseMap'];

  if (style === 'anime' && (ctx.category === 'character' || ctx.surface === 'hair' || ctx.surface === 'cloth')) {
    rationale.push('Anime stylized character/surface selected: recommending MeshToonMaterial with 3-band cel ramp and rim highlight.');
    return {
      materialClass: 'MeshToonMaterial',
      roughness: 0.7,
      metalness: 0,
      clearcoat: 0,
      toonBands: 3,
      detailNormalStrength: 0,
      specularIntensity: 0.85,
      suggestedUniversalId: ctx.surface === 'cloth' ? 'silk' : 'anime_eye_gloss',
      recommendedPostPasses: ['BloomPass', 'ToneMappingPass', 'FXAAPass'],
      suggestedMaps,
      rationale,
    };
  }

  let roughness = 0.6;
  let metalness = 0;
  let clearcoat = 0;
  let detailNormalStrength = 0.35;
  let specularIntensity = 1.0;
  let materialClass: VisualRecommendation['materialClass'] = 'MeshStandardMaterial';
  let recommendedLayerMode: VisualRecommendation['recommendedLayerMode'];
  let suggestedUniversalId = 'concrete';

  if (ctx.surface === 'metal') {
    metalness = Math.max(0.25, 0.92 - age * 0.45);
    roughness = Math.min(0.95, 0.22 + age * 0.45);
    detailNormalStrength = 0.55;
    suggestedUniversalId = age > 0.45 ? 'cast_iron' : ctx.category === 'weapon' ? 'gunmetal' : 'brushed_titanium';
    suggestedMaps.push('normalMap', 'metallicRoughnessMap', 'detailNormalMap');
    if (age > 0.35) recommendedLayerMode = 'rust';
    rationale.push('Metallic surface: high metalness reduced by oxidation/age, paired with RNM micro-scratches detailNormalMap.');
  } else if (ctx.surface === 'stone') {
    roughness = 0.85;
    detailNormalStrength = 0.72;
    suggestedUniversalId = ctx.biome === 'urban' ? 'asphalt' : 'granite';
    suggestedMaps.push('normalMap', 'detailNormalMap');
    if (age > 0.35) recommendedLayerMode = 'dirt';
    rationale.push('Stone surface: matte roughness with high-frequency RNM detailNormalMap porosity.');
  } else if (ctx.surface === 'wood') {
    roughness = 0.72 + age * 0.15;
    detailNormalStrength = 0.52;
    suggestedUniversalId = age > 0.5 ? 'weathered_wood' : 'oak';
    suggestedMaps.push('normalMap', 'detailNormalMap');
    rationale.push('Wood surface: grain normal map with pore detail and age-adjusted roughness.');
  } else if (ctx.surface === 'skin') {
    roughness = 0.48;
    clearcoat = 0.12;
    detailNormalStrength = 0.3;
    specularIntensity = 0.68;
    materialClass = 'MeshPhysicalMaterial';
    suggestedUniversalId = 'skin';
    suggestedMaps.push('normalMap', 'detailNormalMap');
    rationale.push('Skin surface: calibrated dielectric reflectance with micro-pore detail and subtle oil clearcoat.');
  } else if (ctx.surface === 'cloth') {
    roughness = 0.86;
    detailNormalStrength = 0.45;
    specularIntensity = 0.75;
    suggestedUniversalId = ctx.category === 'character' ? 'ripstop_nylon' : 'canvas';
    suggestedMaps.push('normalMap', 'detailNormalMap');
    rationale.push('Cloth surface: woven normal texture with subdued dielectric specular.');
  } else if (ctx.surface === 'water') {
    roughness = 0.08;
    clearcoat = 0.8;
    detailNormalStrength = 0.4;
    specularIntensity = 1.25;
    materialClass = 'MeshPhysicalMaterial';
    suggestedUniversalId = 'water';
    suggestedMaps.push('normalMap');
    rationale.push('Water surface: low roughness, dynamic ripples, and crisp Fresnel reflectance.');
  }

  if (ctx.weather === 'rain') {
    roughness = Math.max(0.08, roughness * 0.45);
    clearcoat = Math.max(clearcoat, 0.55);
    specularIntensity = Math.min(1.6, specularIntensity * 1.2);
    materialClass = 'MeshPhysicalMaterial';
    recommendedLayerMode = 'wetness';
    rationale.push('Rain exposure: lowered roughness, added wet clearcoat sheen, and enabled wetness surface layer blend.');
  } else if (ctx.weather === 'snow' || ctx.biome === 'snow') {
    recommendedLayerMode = 'snow';
    rationale.push('Snow/alpine exposure: apply top-facing snow surface layer blending.');
  }

  if (ctx.biome === 'forest' && age > 0.4 && (ctx.surface === 'stone' || ctx.surface === 'wood')) {
    recommendedLayerMode = 'moss';
    rationale.push('Aged forest surface: pair with moss height-blended weathering.');
  }

  const recommendedPostPasses =
    ctx.weather === 'fog' || ctx.category === 'architecture' || ctx.category === 'terrain'
      ? ['SSAOPass', 'BloomPass', 'VolumetricLightShaftPass', 'ColorGradingPass', 'ToneMappingPass', 'SharpenPass', 'FXAAPass']
      : ['SSAOPass', 'BloomPass', 'ColorGradingPass', 'ToneMappingPass', 'SharpenPass', 'FXAAPass'];

  const result: VisualRecommendation = {
    materialClass,
    roughness: Number(roughness.toFixed(2)),
    metalness: Number(metalness.toFixed(2)),
    clearcoat: Number(clearcoat.toFixed(2)),
    detailNormalStrength: Number(detailNormalStrength.toFixed(2)),
    specularIntensity: Number(specularIntensity.toFixed(2)),
    suggestedUniversalId,
    recommendedPostPasses,
    suggestedMaps,
    rationale,
    ...(recommendedLayerMode !== undefined ? { recommendedLayerMode } : {}),
  };

  return result;
}
