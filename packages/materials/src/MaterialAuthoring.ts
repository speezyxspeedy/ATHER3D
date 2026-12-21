import {
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  type PhysicalMaterialOptions,
  type ToonMaterialOptions,
  type ToonStyleMode,
} from './Material.js';

export type StylizedProfileId =
  | 'genshin_character'
  | 'genshin_hair'
  | 'genshin_environment'
  | 'anime_cloth'
  | 'stylized_foliage'
  | 'anime_eye_gloss'
  | 'painterly_stone'
  | 'cel_metal';

export interface StylizedArtProfile {
  readonly id: StylizedProfileId;
  readonly label: string;
  readonly baseColorHex: number;
  readonly shadowTintHex: number;
  readonly rimColorHex: number;
  readonly bands: number;
  readonly rimPower: number;
  readonly rimStrength: number;
  readonly outlineWidthPx: number;
  readonly outlineColorHex: number;
}

export const STYLIZED_ART_PROFILES: Record<StylizedProfileId, StylizedArtProfile> = {
  genshin_character: {
    id: 'genshin_character',
    label: 'Anime Character Cel (Warm Key / Cool Shadow)',
    baseColorHex: 0xfbe5d6,
    shadowTintHex: 0x9aa4cf,
    rimColorHex: 0xffe4be,
    bands: 3,
    rimPower: 3.4,
    rimStrength: 0.42,
    outlineWidthPx: 1.6,
    outlineColorHex: 0x3b2c38,
  },
  genshin_hair: {
    id: 'genshin_hair',
    label: 'Anime Stylized Hair Band + Dual Rim',
    baseColorHex: 0x5c7cfa,
    shadowTintHex: 0x374378,
    rimColorHex: 0xbae6fd,
    bands: 4,
    rimPower: 4.0,
    rimStrength: 0.55,
    outlineWidthPx: 1.4,
    outlineColorHex: 0x1e2544,
  },
  genshin_environment: {
    id: 'genshin_environment',
    label: 'Painterly Stylized World Terrain & Architecture',
    baseColorHex: 0x8bb872,
    shadowTintHex: 0x456b7d,
    rimColorHex: 0xfef9c3,
    bands: 4,
    rimPower: 2.6,
    rimStrength: 0.2,
    outlineWidthPx: 0.0,
    outlineColorHex: 0x26343d,
  },
  anime_cloth: {
    id: 'anime_cloth',
    label: 'Stylized Garment Silk & Embroidery',
    baseColorHex: 0xe2e8f0,
    shadowTintHex: 0x647498,
    rimColorHex: 0xf8fafc,
    bands: 3,
    rimPower: 2.9,
    rimStrength: 0.38,
    outlineWidthPx: 1.5,
    outlineColorHex: 0x23293a,
  },
  stylized_foliage: {
    id: 'stylized_foliage',
    label: 'Vibrant Sunlit Canopy & Breeze Foliage',
    baseColorHex: 0x6bc96c,
    shadowTintHex: 0x2d695b,
    rimColorHex: 0xd9f99d,
    bands: 3,
    rimPower: 2.2,
    rimStrength: 0.35,
    outlineWidthPx: 0.0,
    outlineColorHex: 0x1f473c,
  },
  anime_eye_gloss: {
    id: 'anime_eye_gloss',
    label: 'Crisp High-Contrast Anime Iris & Cornea',
    baseColorHex: 0x3b82f6,
    shadowTintHex: 0x1e295e,
    rimColorHex: 0xe0f2fe,
    bands: 2,
    rimPower: 5.2,
    rimStrength: 0.72,
    outlineWidthPx: 1.0,
    outlineColorHex: 0x172554,
  },
  painterly_stone: {
    id: 'painterly_stone',
    label: 'Warm-Cool Painterly Stylized Masonry',
    baseColorHex: 0xa4acb8,
    shadowTintHex: 0x475569,
    rimColorHex: 0xfde68a,
    bands: 4,
    rimPower: 2.8,
    rimStrength: 0.24,
    outlineWidthPx: 1.2,
    outlineColorHex: 0x27303f,
  },
  cel_metal: {
    id: 'cel_metal',
    label: 'Stylized High-Specularity Cel Armor',
    baseColorHex: 0x94a3b8,
    shadowTintHex: 0x334155,
    rimColorHex: 0xf8fafc,
    bands: 3,
    rimPower: 4.5,
    rimStrength: 0.65,
    outlineWidthPx: 1.4,
    outlineColorHex: 0x1e293b,
  },
};

const PROFILE_TOON_STYLE: Record<StylizedProfileId, ToonStyleMode> = {
  genshin_character: 'skin',
  genshin_hair: 'hair',
  genshin_environment: 'painterly',
  anime_cloth: 'cloth',
  stylized_foliage: 'painterly',
  anime_eye_gloss: 'eye',
  painterly_stone: 'painterly',
  cel_metal: 'metal',
};

export function createStylizedToonMaterial(
  profileId: StylizedProfileId,
  overrides: ToonMaterialOptions = {},
): MeshToonMaterial {
  const p = STYLIZED_ART_PROFILES[profileId];
  const style = PROFILE_TOON_STYLE[profileId];
  return new MeshToonMaterial({
    toonStyle: style,
    color: p.baseColorHex,
    bands: p.bands,
    rampSoftness: style === 'painterly' ? 0.14 : style === 'hair' || style === 'metal' ? 0.03 : 0.06,
    shadowThreshold: style === 'skin' ? 0.44 : 0.5,
    rimColor: p.rimColorHex,
    rimPower: p.rimPower,
    rimStrength: p.rimStrength,
    shadowTint: p.shadowTintHex,
    specularSize: style === 'eye' ? 0.45 : style === 'hair' || style === 'metal' ? 0.34 : style === 'painterly' ? 0.08 : 0.16,
    specularSoftness: style === 'painterly' ? 0.18 : 0.04,
    outlineWidth: p.outlineWidthPx,
    outlineColor: p.outlineColorHex,
    ...overrides,
  });
}

export type RealisticRecipeId =
  | 'automotive_clearcoat'
  | 'brushed_titanium'
  | 'subsurface_skin'
  | 'anisotropic_silk'
  | 'architectural_glass';

export const REALISTIC_MATERIAL_RECIPES: Record<RealisticRecipeId, PhysicalMaterialOptions> = {
  automotive_clearcoat: {
    color: 0xd92638,
    metalness: 0.78,
    roughness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  },
  brushed_titanium: {
    color: 0xbac3cf,
    metalness: 0.94,
    roughness: 0.24,
    anisotropy: 0.72,
    clearcoat: 0.2,
    clearcoatRoughness: 0.18,
  },
  subsurface_skin: {
    color: 0xf2c2ab,
    metalness: 0.0,
    roughness: 0.48,
    subsurface: 0.68,
    subsurfaceColor: 0xe6654e,
    clearcoat: 0.1,
    clearcoatRoughness: 0.35,
  },
  anisotropic_silk: {
    color: 0x475569,
    metalness: 0.12,
    roughness: 0.42,
    sheen: 0.85,
    sheenRoughness: 0.32,
    sheenColor: 0xcbd5e1,
    anisotropy: 0.5,
  },
  architectural_glass: {
    color: 0xcce8ff,
    metalness: 0.05,
    roughness: 0.05,
    transmission: 0.9,
    ior: 1.52,
    alphaMode: 'blend',
    opacity: 0.32,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
  },
};

export function createRealisticPbrMaterial(
  recipeId: RealisticRecipeId,
  overrides: PhysicalMaterialOptions = {},
): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    ...REALISTIC_MATERIAL_RECIPES[recipeId],
    ...overrides,
  });
}

export interface LayeredSurfaceInput {
  colorHex: number;
  roughness: number;
  metalness: number;
  clearcoat?: number;
}

/**
 * Computes physically interpolated blended material scalar parameters between a base layer
 * and a wear/coating overlay layer using `layerBlend` in `[0, 1]`.
 */
export function blendLayeredMaterialSpecs(
  base: LayeredSurfaceInput,
  overlay: LayeredSurfaceInput,
  layerBlend: number,
): PhysicalMaterialOptions {
  const t = Math.max(0, Math.min(1, layerBlend));
  const r0 = (base.colorHex >> 16) & 255;
  const g0 = (base.colorHex >> 8) & 255;
  const b0 = base.colorHex & 255;
  const r1 = (overlay.colorHex >> 16) & 255;
  const g1 = (overlay.colorHex >> 8) & 255;
  const b1 = overlay.colorHex & 255;

  const r = Math.round(r0 + (r1 - r0) * t);
  const g = Math.round(g0 + (g1 - g0) * t);
  const b = Math.round(b0 + (b1 - b0) * t);

  return {
    color: (r << 16) | (g << 8) | b,
    roughness: Number((base.roughness + (overlay.roughness - base.roughness) * t).toFixed(3)),
    metalness: Number((base.metalness + (overlay.metalness - base.metalness) * t).toFixed(3)),
    clearcoat: Number(((base.clearcoat ?? 0) + ((overlay.clearcoat ?? 0) - (base.clearcoat ?? 0)) * t).toFixed(3)),
  };
}

export type UniversalMaterialId =
  | 'polished_steel' | 'brushed_steel' | 'stainless_steel' | 'anodized_aluminium' | 'chrome'
  | 'copper' | 'brass' | 'bronze' | 'gold' | 'silver' | 'titanium' | 'galvanized_steel'
  | 'cast_iron' | 'rusted_iron' | 'painted_metal'
  | 'smooth_concrete' | 'rough_concrete' | 'exposed_aggregate' | 'wet_concrete' | 'cracked_concrete'
  | 'asphalt' | 'wet_asphalt' | 'granite' | 'marble' | 'limestone' | 'sandstone' | 'slate'
  | 'brick' | 'ceramic' | 'plaster' | 'gravel'
  | 'oak' | 'pine' | 'walnut' | 'mahogany' | 'birch' | 'weathered_wood' | 'plywood'
  | 'clear_glass' | 'frosted_glass' | 'tinted_glass' | 'wet_glass' | 'automotive_glass'
  | 'abs_plastic' | 'soft_touch_plastic' | 'glossy_plastic' | 'matte_plastic'
  | 'rubber' | 'tire_rubber' | 'silicone'
  | 'skin' | 'hair_anisotropic' | 'eye_cornea' | 'cotton' | 'denim' | 'canvas' | 'nylon'
  | 'silk' | 'leather' | 'suede' | 'armor_composite'
  | 'sand' | 'soil' | 'mud' | 'snow' | 'ice' | 'moss' | 'foliage' | 'bark' | 'water';

export interface UniversalMaterialSpec extends PhysicalMaterialOptions {
  readonly family: 'metal' | 'stone' | 'wood' | 'glass' | 'polymer' | 'character' | 'natural';
  readonly label: string;
}

export const UNIVERSAL_MATERIAL_CATALOG: Record<UniversalMaterialId, UniversalMaterialSpec> = {
  polished_steel: { family: 'metal', label: 'Polished Steel', color: 0xc2c8d0, metalness: 0.98, roughness: 0.12, anisotropy: 0.18 },
  brushed_steel: { family: 'metal', label: 'Brushed Steel', color: 0xa6aeb8, metalness: 0.94, roughness: 0.28, anisotropy: 0.65 },
  stainless_steel: { family: 'metal', label: 'Stainless Steel', color: 0xd0d6de, metalness: 0.96, roughness: 0.2, anisotropy: 0.45 },
  anodized_aluminium: { family: 'metal', label: 'Anodized Aluminium', color: 0x383e48, metalness: 0.88, roughness: 0.34, clearcoat: 0.24, clearcoatRoughness: 0.2, anisotropy: 0.48 },
  chrome: { family: 'metal', label: 'Mirror Chrome', color: 0xedeff2, metalness: 1.0, roughness: 0.05 },
  copper: { family: 'metal', label: 'Brushed Copper', color: 0xd68462, metalness: 0.96, roughness: 0.22, anisotropy: 0.42 },
  brass: { family: 'metal', label: 'Machined Brass', color: 0xd9b056, metalness: 0.95, roughness: 0.22, anisotropy: 0.38 },
  bronze: { family: 'metal', label: 'Cast Bronze', color: 0xb07e4e, metalness: 0.92, roughness: 0.3 },
  gold: { family: 'metal', label: '24K Gold', color: 0xf6cc5c, metalness: 0.99, roughness: 0.14 },
  silver: { family: 'metal', label: 'Sterling Silver', color: 0xeceef4, metalness: 0.98, roughness: 0.1 },
  titanium: { family: 'metal', label: 'Brushed Titanium', color: 0x9aa0aa, metalness: 0.94, roughness: 0.24, anisotropy: 0.72, clearcoat: 0.18, clearcoatRoughness: 0.18 },
  galvanized_steel: { family: 'metal', label: 'Galvanized Steel', color: 0xb8c0c6, metalness: 0.88, roughness: 0.36 },
  cast_iron: { family: 'metal', label: 'Sand-Cast Iron', color: 0x484a4e, metalness: 0.86, roughness: 0.62 },
  rusted_iron: { family: 'metal', label: 'Oxidized Rusted Iron', color: 0x8a4024, metalness: 0.22, roughness: 0.88 },
  painted_metal: { family: 'metal', label: 'Painted Chassis Coat', color: 0xd92638, metalness: 0.72, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.05 },
  smooth_concrete: { family: 'stone', label: 'Troweled Smooth Concrete', color: 0xb8bcc0, metalness: 0.02, roughness: 0.72 },
  rough_concrete: { family: 'stone', label: 'Board-Formed Rough Concrete', color: 0x96999c, metalness: 0.02, roughness: 0.9 },
  exposed_aggregate: { family: 'stone', label: 'Exposed Aggregate', color: 0x98948e, metalness: 0.02, roughness: 0.92 },
  wet_concrete: { family: 'stone', label: 'Wet Rain Concrete', color: 0x6a6e74, metalness: 0.04, roughness: 0.22, clearcoat: 0.82, clearcoatRoughness: 0.06, ior: 1.33 },
  cracked_concrete: { family: 'stone', label: 'Cracked Concrete', color: 0x8e9092, metalness: 0.02, roughness: 0.92 },
  asphalt: { family: 'stone', label: 'Dry Road Asphalt', color: 0x3b3e44, metalness: 0.04, roughness: 0.86 },
  wet_asphalt: { family: 'stone', label: 'Wet Road Asphalt', color: 0x24282e, metalness: 0.08, roughness: 0.16, clearcoat: 0.9, clearcoatRoughness: 0.04, ior: 1.33 },
  granite: { family: 'stone', label: 'Granite Slab', color: 0x908e8a, metalness: 0.02, roughness: 0.68 },
  marble: { family: 'stone', label: 'Polished Marble', color: 0xe8e4de, metalness: 0.02, roughness: 0.16, clearcoat: 0.55, clearcoatRoughness: 0.08 },
  limestone: { family: 'stone', label: 'Architectural Limestone', color: 0xccc2ae, metalness: 0.0, roughness: 0.86 },
  sandstone: { family: 'stone', label: 'Desert Sandstone', color: 0xc6a274, metalness: 0.0, roughness: 0.9 },
  slate: { family: 'stone', label: 'Split Slate Stone', color: 0x4a525c, metalness: 0.04, roughness: 0.74 },
  brick: { family: 'stone', label: 'Kiln Masonry Brick', color: 0x984434, metalness: 0.02, roughness: 0.86 },
  ceramic: { family: 'stone', label: 'Glazed Ceramic Tile', color: 0xe4e8ec, metalness: 0.02, roughness: 0.16, clearcoat: 0.75, clearcoatRoughness: 0.06 },
  plaster: { family: 'stone', label: 'Architectural Plaster', color: 0xd8d0c4, metalness: 0.0, roughness: 0.88 },
  gravel: { family: 'stone', label: 'Crushed Gravel Bed', color: 0x807e7a, metalness: 0.02, roughness: 0.94 },
  oak: { family: 'wood', label: 'Quarter-Sawn Oak', color: 0xa4764a, metalness: 0.0, roughness: 0.6 },
  pine: { family: 'wood', label: 'Raw Timber Pine', color: 0xcca670, metalness: 0.0, roughness: 0.74 },
  walnut: { family: 'wood', label: 'Oiled Dark Walnut', color: 0x5e3e2a, metalness: 0.02, roughness: 0.42, clearcoat: 0.22, clearcoatRoughness: 0.2 },
  mahogany: { family: 'wood', label: 'Lacquered Mahogany', color: 0x763426, metalness: 0.02, roughness: 0.28, clearcoat: 0.65, clearcoatRoughness: 0.1 },
  birch: { family: 'wood', label: 'Pale Birch Veneer', color: 0xdac6a4, metalness: 0.0, roughness: 0.56 },
  weathered_wood: { family: 'wood', label: 'Weathered Driftwood', color: 0x7e766c, metalness: 0.0, roughness: 0.92 },
  plywood: { family: 'wood', label: 'Structural Plywood', color: 0xbc9a6a, metalness: 0.0, roughness: 0.78 },
  clear_glass: { family: 'glass', label: 'Architectural Clear Glass', color: 0xe4f2ff, metalness: 0.04, roughness: 0.04, transmission: 0.95, ior: 1.52, alphaMode: 'blend', opacity: 0.24, clearcoat: 1.0, clearcoatRoughness: 0.02 },
  frosted_glass: { family: 'glass', label: 'Acid-Etched Frosted Glass', color: 0xdbeafe, metalness: 0.02, roughness: 0.42, transmission: 0.72, ior: 1.5, alphaMode: 'blend', opacity: 0.62, clearcoat: 0.2, clearcoatRoughness: 0.35 },
  tinted_glass: { family: 'glass', label: 'Smoked Privacy Glass', color: 0x2a3c4e, metalness: 0.08, roughness: 0.06, transmission: 0.65, ior: 1.52, alphaMode: 'blend', opacity: 0.54, clearcoat: 1.0, clearcoatRoughness: 0.03 },
  wet_glass: { family: 'glass', label: 'Rain-Beaded Glass', color: 0xcbe4f8, metalness: 0.05, roughness: 0.08, transmission: 0.85, ior: 1.48, alphaMode: 'blend', opacity: 0.36, clearcoat: 1.0, clearcoatRoughness: 0.02 },
  automotive_glass: { family: 'glass', label: 'Laminated Windshield Glass', color: 0xaad4f5, metalness: 0.08, roughness: 0.03, transmission: 0.88, ior: 1.52, alphaMode: 'blend', opacity: 0.34, clearcoat: 1.0, clearcoatRoughness: 0.02, iridescence: 0.35 },
  abs_plastic: { family: 'polymer', label: 'Micro-Textured ABS Plastic', color: 0x30343a, metalness: 0.04, roughness: 0.42, specularIntensity: 0.9 },
  soft_touch_plastic: { family: 'polymer', label: 'Soft-Touch Polymer Grip', color: 0x24262b, metalness: 0.0, roughness: 0.72, specularIntensity: 0.55 },
  glossy_plastic: { family: 'polymer', label: 'Injection-Molded Glossy Acrylic', color: 0xd9383a, metalness: 0.0, roughness: 0.14, clearcoat: 0.85, clearcoatRoughness: 0.06 },
  matte_plastic: { family: 'polymer', label: 'Matte Tactical Polymer', color: 0x343840, metalness: 0.04, roughness: 0.68 },
  rubber: { family: 'polymer', label: 'Industrial EPDM Rubber', color: 0x222428, metalness: 0.0, roughness: 0.84, specularIntensity: 0.45 },
  tire_rubber: { family: 'polymer', label: 'Carbon-Black Tire Compound', color: 0x1e2024, metalness: 0.0, roughness: 0.78, specularIntensity: 0.5 },
  silicone: { family: 'polymer', label: 'Translucent Silicone', color: 0xc8d4de, metalness: 0.0, roughness: 0.36, subsurface: 0.45, subsurfaceColor: 0x9ab0c4, alphaMode: 'blend', opacity: 0.88 },
  skin: { family: 'character', label: 'Realistic Human Skin SSS', color: 0xf2c2ab, metalness: 0.0, roughness: 0.48, subsurface: 0.68, subsurfaceColor: 0xe6654e, clearcoat: 0.1, clearcoatRoughness: 0.35 },
  hair_anisotropic: { family: 'character', label: 'Anisotropic Hair Strands', color: 0x3b2a22, metalness: 0.02, roughness: 0.34, anisotropy: 0.82, sheen: 0.35, sheenColor: 0x8b6e5c },
  eye_cornea: { family: 'character', label: 'Wet Eye Cornea', color: 0xeef8ff, metalness: 0.02, roughness: 0.03, clearcoat: 1.0, clearcoatRoughness: 0.02, ior: 1.4, alphaMode: 'blend', opacity: 0.35 },
  cotton: { family: 'character', label: 'Woven Cotton', color: 0xd4d6da, metalness: 0.0, roughness: 0.92, sheen: 0.46, sheenRoughness: 0.75, sheenColor: 0xf1f5f9 },
  denim: { family: 'character', label: 'Heavy Indigo Denim', color: 0x384e72, metalness: 0.0, roughness: 0.88, sheen: 0.38, sheenRoughness: 0.72, sheenColor: 0x7a96be },
  canvas: { family: 'character', label: 'Tactical Ripstop Canvas', color: 0x80765e, metalness: 0.0, roughness: 0.92, sheen: 0.4, sheenRoughness: 0.76, sheenColor: 0xc2b89e },
  nylon: { family: 'character', label: 'Cordura Nylon', color: 0x343a34, metalness: 0.06, roughness: 0.62, sheen: 0.3, sheenRoughness: 0.55, sheenColor: 0x6e786e },
  silk: { family: 'character', label: 'Anisotropic Silk', color: 0x475569, metalness: 0.12, roughness: 0.42, sheen: 0.85, sheenRoughness: 0.32, sheenColor: 0xcbd5e1, anisotropy: 0.5 },
  leather: { family: 'character', label: 'Full-Grain Leather', color: 0x5c3622, metalness: 0.02, roughness: 0.52, clearcoat: 0.18, clearcoatRoughness: 0.36 },
  suede: { family: 'character', label: 'Napped Suede', color: 0x7c543c, metalness: 0.0, roughness: 0.94, sheen: 0.72, sheenRoughness: 0.82, sheenColor: 0xb88c6c },
  armor_composite: { family: 'character', label: 'Ballistic Kevlar Composite', color: 0x2c343e, metalness: 0.45, roughness: 0.34, clearcoat: 0.44, clearcoatRoughness: 0.2 },
  sand: { family: 'natural', label: 'Dry Desert Sand', color: 0xd8bc8a, metalness: 0.0, roughness: 0.92, sheen: 0.14, sheenColor: 0xf2dfb8 },
  soil: { family: 'natural', label: 'Rich Loam Soil', color: 0x58402c, metalness: 0.0, roughness: 0.94 },
  mud: { family: 'natural', label: 'Wet Clay Mud', color: 0x4e3b2a, metalness: 0.02, roughness: 0.28, clearcoat: 0.65, clearcoatRoughness: 0.08, ior: 1.33 },
  snow: { family: 'natural', label: 'Powder Snow SSS', color: 0xf2f6fc, metalness: 0.0, roughness: 0.68, subsurface: 0.35, subsurfaceColor: 0xb8d8f8, clearcoat: 0.15, clearcoatRoughness: 0.32 },
  ice: { family: 'natural', label: 'Glacial Refractive Ice', color: 0xbce4f8, metalness: 0.04, roughness: 0.12, clearcoat: 0.9, clearcoatRoughness: 0.06, ior: 1.31, subsurface: 0.42, subsurfaceColor: 0x7ad4f8 },
  moss: { family: 'natural', label: 'Velvet Forest Moss', color: 0x4a7230, metalness: 0.0, roughness: 0.94, sheen: 0.55, sheenRoughness: 0.8, sheenColor: 0x8cc256, subsurface: 0.22, subsurfaceColor: 0x5ea634 },
  foliage: { family: 'natural', label: 'Subsurface Leaf Canopy', color: 0x74a44e, metalness: 0.0, roughness: 0.62, subsurface: 0.65, subsurfaceColor: 0x8cd046, sheen: 0.25, sheenColor: 0xcce49a },
  bark: { family: 'natural', label: 'Rough Tree Bark', color: 0x5a4636, metalness: 0.0, roughness: 0.92 },
  water: { family: 'natural', label: 'Reflective Clear Water', color: 0x1d7ea8, metalness: 0.1, roughness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.02, ior: 1.33, alphaMode: 'blend', opacity: 0.78 },
};

export interface UniversalMaterialOptions extends PhysicalMaterialOptions {
  wetness?: number;
  wear?: number;
}

/**
 * Parameterized factory constructing a physically calibrated MeshPhysicalMaterial from the
 * universal material family catalog with optional dynamic wetness & surface wear modifiers.
 */
export function createUniversalMaterial(
  id: UniversalMaterialId,
  options: UniversalMaterialOptions = {},
): MeshPhysicalMaterial {
  const { wetness = 0, wear = 0, ...overrides } = options;
  const spec = UNIVERSAL_MATERIAL_CATALOG[id];
  const wet = Math.max(0, Math.min(1, wetness));
  const wAmt = Math.max(0, Math.min(1, wear));

  let baseRough = spec.roughness ?? 0.5;
  baseRough = Math.min(1, baseRough + wAmt * 0.22);
  baseRough = Math.max(0.04, baseRough * (1 - wet * 0.8));

  const coat = Math.max(spec.clearcoat ?? 0, wet * 0.9);
  const coatRough = Math.min(spec.clearcoatRoughness ?? 0.25, wet > 0.05 ? 0.04 : 0.3);

  let hex = typeof spec.color === 'number' ? spec.color : 0xffffff;
  if (wet > 0) {
    const d = 1 - wet * 0.36;
    const r = Math.round(((hex >> 16) & 255) * d);
    const g = Math.round(((hex >> 8) & 255) * d);
    const b = Math.round((hex & 255) * d);
    hex = (r << 16) | (g << 8) | b;
  }

  return new MeshPhysicalMaterial({
    ...spec,
    color: hex,
    roughness: Number(baseRough.toFixed(3)),
    clearcoat: Number(coat.toFixed(3)),
    clearcoatRoughness: Number(coatRough.toFixed(3)),
    ...overrides,
  });
}

export type StylizedScenePresetId =
  | 'anime_character'
  | 'anime_environment'
  | 'cel_shaded_action'
  | 'hand_painted_fantasy'
  | 'stylized_low_poly'
  | 'comic_book'
  | 'outline_focused'
  | 'painterly_environment'
  | 'semi_realistic_anime'
  | 'hybrid_pbr_toon';

export interface StylizedScenePresetSpec {
  readonly id: StylizedScenePresetId;
  readonly label: string;
  readonly skyColorHex: number;
  readonly fogColorHex: number;
  readonly shadowTintHex: number;
  readonly rimStrengthMultiplier: number;
  readonly outlineScale: number;
  readonly edgePassStrength: number;
  readonly kuwaharaStrength: number;
  readonly bloomThreshold: number;
  readonly bloomStrength: number;
  readonly saturation: number;
  readonly defaultBands: number;
}

export const STYLIZED_SCENE_PRESETS: Record<StylizedScenePresetId, StylizedScenePresetSpec> = {
  anime_character: {
    id: 'anime_character',
    label: 'Anime Character Showcase',
    skyColorHex: 0x7cb8f0,
    fogColorHex: 0xaad4f5,
    shadowTintHex: 0x6f7db8,
    rimStrengthMultiplier: 1.15,
    outlineScale: 1.0,
    edgePassStrength: 0.35,
    kuwaharaStrength: 0,
    bloomThreshold: 0.9,
    bloomStrength: 0.36,
    saturation: 1.12,
    defaultBands: 3,
  },
  anime_environment: {
    id: 'anime_environment',
    label: 'Anime Stylized Environment (Genshin/Makoto Inspired)',
    skyColorHex: 0x5ca4eb,
    fogColorHex: 0x9dd1f2,
    shadowTintHex: 0x456d8f,
    rimStrengthMultiplier: 0.9,
    outlineScale: 0.65,
    edgePassStrength: 0.22,
    kuwaharaStrength: 0.25,
    bloomThreshold: 0.85,
    bloomStrength: 0.48,
    saturation: 1.18,
    defaultBands: 4,
  },
  cel_shaded_action: {
    id: 'cel_shaded_action',
    label: 'Crisp Cel-Shaded Action Game',
    skyColorHex: 0x6a9ee0,
    fogColorHex: 0x95bee8,
    shadowTintHex: 0x3b4d7a,
    rimStrengthMultiplier: 1.35,
    outlineScale: 1.25,
    edgePassStrength: 0.55,
    kuwaharaStrength: 0,
    bloomThreshold: 0.88,
    bloomStrength: 0.4,
    saturation: 1.15,
    defaultBands: 2,
  },
  hand_painted_fantasy: {
    id: 'hand_painted_fantasy',
    label: 'Hand-Painted Fantasy',
    skyColorHex: 0x92b4d8,
    fogColorHex: 0xc8d9ba,
    shadowTintHex: 0x4b5c6e,
    rimStrengthMultiplier: 0.65,
    outlineScale: 0.5,
    edgePassStrength: 0.15,
    kuwaharaStrength: 0.55,
    bloomThreshold: 0.92,
    bloomStrength: 0.3,
    saturation: 1.14,
    defaultBands: 5,
  },
  stylized_low_poly: {
    id: 'stylized_low_poly',
    label: 'Stylized Clean Low-Poly',
    skyColorHex: 0x76c2f0,
    fogColorHex: 0xcce8fa,
    shadowTintHex: 0x587996,
    rimStrengthMultiplier: 0.8,
    outlineScale: 0.35,
    edgePassStrength: 0.18,
    kuwaharaStrength: 0,
    bloomThreshold: 0.94,
    bloomStrength: 0.28,
    saturation: 1.1,
    defaultBands: 3,
  },
  comic_book: {
    id: 'comic_book',
    label: 'Graphic Comic-Book Ink & Cel',
    skyColorHex: 0x80b5eb,
    fogColorHex: 0xcadff5,
    shadowTintHex: 0x26314a,
    rimStrengthMultiplier: 1.4,
    outlineScale: 1.75,
    edgePassStrength: 0.9,
    kuwaharaStrength: 0,
    bloomThreshold: 0.95,
    bloomStrength: 0.22,
    saturation: 1.22,
    defaultBands: 2,
  },
  outline_focused: {
    id: 'outline_focused',
    label: 'Clean Architectural / Ink Outline Focused',
    skyColorHex: 0xdbe6f2,
    fogColorHex: 0xe6edf5,
    shadowTintHex: 0x62748a,
    rimStrengthMultiplier: 0.7,
    outlineScale: 1.45,
    edgePassStrength: 0.85,
    kuwaharaStrength: 0,
    bloomThreshold: 1.0,
    bloomStrength: 0.15,
    saturation: 0.98,
    defaultBands: 3,
  },
  painterly_environment: {
    id: 'painterly_environment',
    label: 'Lush Brush-Stroke Painterly World',
    skyColorHex: 0x6fb2d9,
    fogColorHex: 0xd4c9b2,
    shadowTintHex: 0x42566e,
    rimStrengthMultiplier: 0.75,
    outlineScale: 0.3,
    edgePassStrength: 0.1,
    kuwaharaStrength: 0.78,
    bloomThreshold: 0.89,
    bloomStrength: 0.36,
    saturation: 1.16,
    defaultBands: 5,
  },
  semi_realistic_anime: {
    id: 'semi_realistic_anime',
    label: 'Semi-Realistic Anime (Stylized Lighting + Rich Normal Detail)',
    skyColorHex: 0x689cd6,
    fogColorHex: 0xadc2db,
    shadowTintHex: 0x4d5d82,
    rimStrengthMultiplier: 1.0,
    outlineScale: 0.85,
    edgePassStrength: 0.25,
    kuwaharaStrength: 0.12,
    bloomThreshold: 0.86,
    bloomStrength: 0.42,
    saturation: 1.08,
    defaultBands: 4,
  },
  hybrid_pbr_toon: {
    id: 'hybrid_pbr_toon',
    label: 'Hybrid PBR World + Cel Characters',
    skyColorHex: 0x7baee0,
    fogColorHex: 0xa4c4df,
    shadowTintHex: 0x4b5c7d,
    rimStrengthMultiplier: 1.1,
    outlineScale: 1.0,
    edgePassStrength: 0.2,
    kuwaharaStrength: 0,
    bloomThreshold: 0.9,
    bloomStrength: 0.36,
    saturation: 1.06,
    defaultBands: 3,
  },
};

/**
 * Converts a physically based standard/physical material into a matching stylized toon
 * material while preserving base albedo color, diffuse map, normal map, and opacity rules.
 */
export function convertPbrToToonMaterial(
  source: MeshStandardMaterial,
  overrides: ToonMaterialOptions = {},
): MeshToonMaterial {
  const toon = new MeshToonMaterial({
    color: source.color.clone(),
    opacity: source.opacity,
    alphaMode: source.alphaMode,
    alphaTest: source.alphaTest,
    side: source.side,
    map: source.map,
    normalMap: source.normalMap,
    toonStyle: source.metalness > 0.55 ? 'metal' : 'cel',
    bands: 3,
    outlineWidth: 1.1,
    ...overrides,
  });
  return toon;
}
