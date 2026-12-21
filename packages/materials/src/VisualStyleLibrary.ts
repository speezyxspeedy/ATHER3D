import { Color } from '@aether3d/math';
import {
  Material,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  type PhysicalMaterialOptions,
  type ToonMaterialOptions,
  type ToonStyleMode,
} from './Material.js';

export type VisualStyleId =
  | 'hand_painted_fantasy'
  | 'anime_inspired_3d'
  | 'cel_shaded_cartoon'
  | 'painterly_environment'
  | 'stylized_japanese_landscape'
  | 'stylized_nature'
  | 'low_poly_diorama'
  | 'storybook_fantasy'
  | 'soft_pastel'
  | 'dark_fantasy'
  | 'stylized_scifi'
  | 'hybrid_realistic_stylized'
  | 'photorealistic_pbr';

export type MaterialRenderMode = 'toon' | 'painterly' | 'hybrid_pbr_toon' | 'pbr';

export interface VisualStylePalette {
  readonly skyZenithHex: number;
  readonly skyHorizonHex: number;
  readonly fogHex: number;
  readonly fogDensity: number;
  readonly sunHex: number;
  readonly sunIntensity: number;
  readonly ambientHex: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly shadowTintHex: number;
  readonly distanceTintHex: number;
  readonly distanceTintStrength: number;
  readonly keyFoliageHex: number;
  readonly blossomOrAccentHex: number;
  readonly woodOrArchitectureHex: number;
  readonly stoneHex: number;
  readonly waterDeepHex: number;
  readonly waterShallowHex: number;
}

export interface VisualStylePostTuning {
  readonly outlineEdgeStrength: number;
  readonly outlineWidthScale: number;
  readonly kuwaharaStrength: number;
  readonly kuwaharaRadius: number;
  readonly bloomThreshold: number;
  readonly bloomStrength: number;
  readonly saturation: number;
  readonly contrast: number;
  readonly vignetteStrength: number;
}

export interface VisualStyleDefinition {
  readonly id: VisualStyleId;
  readonly name: string;
  readonly category: 'stylized' | 'painterly' | 'hybrid' | 'realistic';
  readonly description: string;
  readonly renderMode: MaterialRenderMode;
  readonly defaultToonStyle: ToonStyleMode;
  readonly defaultBands: number;
  readonly rampSoftness: number;
  readonly shadowThreshold: number;
  readonly outlineColorHex: number;
  readonly outlineWidthPx: number;
  readonly painterlyBrushStrength: number;
  readonly rimPower: number;
  readonly rimStrength: number;
  readonly subsurfaceDefault: number;
  readonly roughnessRange: readonly [number, number];
  readonly palette: VisualStylePalette;
  readonly post: VisualStylePostTuning;
  readonly recommendedFor: readonly string[];
}

export const VISUAL_STYLE_LIBRARY: Record<VisualStyleId, VisualStyleDefinition> = {
  hand_painted_fantasy: {
    id: 'hand_painted_fantasy',
    name: 'Hand-Painted Fantasy',
    category: 'painterly',
    description: 'Warm sunlit highlights, saturated azure shadows, sculpted brush grain, and gentle form edges.',
    renderMode: 'painterly',
    defaultToonStyle: 'painterly',
    defaultBands: 4,
    rampSoftness: 0.24,
    shadowThreshold: 0.46,
    outlineColorHex: 0x382a34,
    outlineWidthPx: 0.65,
    painterlyBrushStrength: 0.26,
    rimPower: 2.8,
    rimStrength: 0.34,
    subsurfaceDefault: 0.32,
    roughnessRange: [0.48, 0.92],
    palette: {
      skyZenithHex: 0x4b8ed6,
      skyHorizonHex: 0xf4deb0,
      fogHex: 0xd9cdb8,
      fogDensity: 0.0042,
      sunHex: 0xffe4ad,
      sunIntensity: 2.8,
      ambientHex: 0x9ab7d9,
      hemiSkyHex: 0xaed2f6,
      hemiGroundHex: 0x4f4338,
      shadowTintHex: 0x4d5b84,
      distanceTintHex: 0x8bb6df,
      distanceTintStrength: 0.34,
      keyFoliageHex: 0x5fb85c,
      blossomOrAccentHex: 0xf6a94b,
      woodOrArchitectureHex: 0x9b6543,
      stoneHex: 0x8f8a82,
      waterDeepHex: 0x165e7e,
      waterShallowHex: 0x4bb4bd,
    },
    post: {
      outlineEdgeStrength: 0.16,
      outlineWidthScale: 0.75,
      kuwaharaStrength: 0.28,
      kuwaharaRadius: 2,
      bloomThreshold: 0.88,
      bloomStrength: 0.34,
      saturation: 1.14,
      contrast: 1.05,
      vignetteStrength: 0.14,
    },
    recommendedFor: ['fantasy valley', 'village', 'ancient ruins', 'adventure world'],
  },

  anime_inspired_3d: {
    id: 'anime_inspired_3d',
    name: 'Anime-Inspired 3D',
    category: 'stylized',
    description: 'Crisp stepped cel bands, luminous sky/atmosphere, tinted cool shadows, and sharp ink silhouettes.',
    renderMode: 'toon',
    defaultToonStyle: 'cel',
    defaultBands: 3,
    rampSoftness: 0.06,
    shadowThreshold: 0.48,
    outlineColorHex: 0x262033,
    outlineWidthPx: 1.45,
    painterlyBrushStrength: 0.06,
    rimPower: 3.4,
    rimStrength: 0.48,
    subsurfaceDefault: 0.38,
    roughnessRange: [0.35, 0.84],
    palette: {
      skyZenithHex: 0x3b86e0,
      skyHorizonHex: 0xbce6ff,
      fogHex: 0xa6d2f2,
      fogDensity: 0.0036,
      sunHex: 0xfff3d4,
      sunIntensity: 3.05,
      ambientHex: 0xbfdcf7,
      hemiSkyHex: 0x9ad1ff,
      hemiGroundHex: 0x455863,
      shadowTintHex: 0x5c6ea6,
      distanceTintHex: 0x9fd0f7,
      distanceTintStrength: 0.42,
      keyFoliageHex: 0x62ca6b,
      blossomOrAccentHex: 0xffa8c7,
      woodOrArchitectureHex: 0xa65c44,
      stoneHex: 0x9ca4b4,
      waterDeepHex: 0x0e5ca8,
      waterShallowHex: 0x3bc8f0,
    },
    post: {
      outlineEdgeStrength: 0.38,
      outlineWidthScale: 1.15,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.85,
      bloomStrength: 0.42,
      saturation: 1.18,
      contrast: 1.07,
      vignetteStrength: 0.1,
    },
    recommendedFor: ['anime vista', 'characters', 'shrine hill', 'sky islands'],
  },

  cel_shaded_cartoon: {
    id: 'cel_shaded_cartoon',
    name: 'Cel-Shaded Cartoon',
    category: 'stylized',
    description: 'High-contrast 2-band graphic cel response, bold dark ink contours, and punchy saturated primaries.',
    renderMode: 'toon',
    defaultToonStyle: 'cel',
    defaultBands: 2,
    rampSoftness: 0.02,
    shadowThreshold: 0.52,
    outlineColorHex: 0x16121c,
    outlineWidthPx: 2.0,
    painterlyBrushStrength: 0.0,
    rimPower: 3.8,
    rimStrength: 0.56,
    subsurfaceDefault: 0.15,
    roughnessRange: [0.3, 0.8],
    palette: {
      skyZenithHex: 0x3b96f0,
      skyHorizonHex: 0xe2f5ff,
      fogHex: 0xcbe8fa,
      fogDensity: 0.0025,
      sunHex: 0xfff7dc,
      sunIntensity: 3.15,
      ambientHex: 0xc8e2f8,
      hemiSkyHex: 0x9cd3ff,
      hemiGroundHex: 0x4c5848,
      shadowTintHex: 0x3d486e,
      distanceTintHex: 0xafdcf7,
      distanceTintStrength: 0.22,
      keyFoliageHex: 0x52cc5e,
      blossomOrAccentHex: 0xff705c,
      woodOrArchitectureHex: 0xb86f3c,
      stoneHex: 0x9ca3af,
      waterDeepHex: 0x1066ba,
      waterShallowHex: 0x4cd7f5,
    },
    post: {
      outlineEdgeStrength: 0.72,
      outlineWidthScale: 1.45,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.94,
      bloomStrength: 0.2,
      saturation: 1.24,
      contrast: 1.12,
      vignetteStrength: 0.08,
    },
    recommendedFor: ['cartoon platformer', 'stylized town', 'comedy adventure'],
  },

  painterly_environment: {
    id: 'painterly_environment',
    name: 'Painterly Environment',
    category: 'painterly',
    description: 'Impressionist canvas feel with soft multi-band gradients, warm golden foliage, and Kuwahara smoothing.',
    renderMode: 'painterly',
    defaultToonStyle: 'painterly',
    defaultBands: 5,
    rampSoftness: 0.34,
    shadowThreshold: 0.44,
    outlineColorHex: 0x2c2e38,
    outlineWidthPx: 0.35,
    painterlyBrushStrength: 0.36,
    rimPower: 2.3,
    rimStrength: 0.26,
    subsurfaceDefault: 0.34,
    roughnessRange: [0.55, 0.95],
    palette: {
      skyZenithHex: 0x5596c4,
      skyHorizonHex: 0xebd7b2,
      fogHex: 0xd6cab4,
      fogDensity: 0.0048,
      sunHex: 0xffe0a3,
      sunIntensity: 2.65,
      ambientHex: 0xb6cbe0,
      hemiSkyHex: 0xb5d3ea,
      hemiGroundHex: 0x484d3a,
      shadowTintHex: 0x495b73,
      distanceTintHex: 0xb6c7d9,
      distanceTintStrength: 0.46,
      keyFoliageHex: 0x6ea657,
      blossomOrAccentHex: 0xe6a14c,
      woodOrArchitectureHex: 0x82593e,
      stoneHex: 0x8a877e,
      waterDeepHex: 0x255e73,
      waterShallowHex: 0x65a8ad,
    },
    post: {
      outlineEdgeStrength: 0.1,
      outlineWidthScale: 0.55,
      kuwaharaStrength: 0.62,
      kuwaharaRadius: 3,
      bloomThreshold: 0.9,
      bloomStrength: 0.28,
      saturation: 1.12,
      contrast: 1.03,
      vignetteStrength: 0.18,
    },
    recommendedFor: ['forest clearing', 'meadowland', 'oil painting world'],
  },

  stylized_japanese_landscape: {
    id: 'stylized_japanese_landscape',
    name: 'Stylized Japanese Landscape',
    category: 'stylized',
    description: 'Sunlit mountain mist, vermilion wood accents, sakura cherry blossoms, emerald pines, and clear streams.',
    renderMode: 'toon',
    defaultToonStyle: 'cel',
    defaultBands: 4,
    rampSoftness: 0.16,
    shadowThreshold: 0.46,
    outlineColorHex: 0x2b2130,
    outlineWidthPx: 0.95,
    painterlyBrushStrength: 0.18,
    rimPower: 3.1,
    rimStrength: 0.38,
    subsurfaceDefault: 0.45,
    roughnessRange: [0.42, 0.88],
    palette: {
      skyZenithHex: 0x4c93d4,
      skyHorizonHex: 0xfde2d2,
      fogHex: 0xd6dceb,
      fogDensity: 0.0044,
      sunHex: 0xffe6bd,
      sunIntensity: 2.95,
      ambientHex: 0xc2d4eb,
      hemiSkyHex: 0xb8d9f5,
      hemiGroundHex: 0x3b4a42,
      shadowTintHex: 0x52658f,
      distanceTintHex: 0x99bde0,
      distanceTintStrength: 0.44,
      keyFoliageHex: 0x4ca662,
      blossomOrAccentHex: 0xf7a4bc,
      woodOrArchitectureHex: 0xc43c2b,
      stoneHex: 0x8d919c,
      waterDeepHex: 0x165e78,
      waterShallowHex: 0x52c2cc,
    },
    post: {
      outlineEdgeStrength: 0.24,
      outlineWidthScale: 0.9,
      kuwaharaStrength: 0.16,
      kuwaharaRadius: 2,
      bloomThreshold: 0.84,
      bloomStrength: 0.44,
      saturation: 1.15,
      contrast: 1.06,
      vignetteStrength: 0.14,
    },
    recommendedFor: ['japanese valley', 'torii shrine', 'sakura grove', 'waterfall temple'],
  },

  stylized_nature: {
    id: 'stylized_nature',
    name: 'Stylized Nature World',
    category: 'stylized',
    description: 'Lush chartreuse canopies, translucent grass blades, warm sunlit glades, and subtle indigo shadows.',
    renderMode: 'toon',
    defaultToonStyle: 'painterly',
    defaultBands: 4,
    rampSoftness: 0.2,
    shadowThreshold: 0.45,
    outlineColorHex: 0x22362d,
    outlineWidthPx: 0.5,
    painterlyBrushStrength: 0.15,
    rimPower: 2.4,
    rimStrength: 0.36,
    subsurfaceDefault: 0.48,
    roughnessRange: [0.5, 0.92],
    palette: {
      skyZenithHex: 0x4c9fe0,
      skyHorizonHex: 0xd6f0cf,
      fogHex: 0xbde0c4,
      fogDensity: 0.0038,
      sunHex: 0xfff0be,
      sunIntensity: 2.9,
      ambientHex: 0xaed4b8,
      hemiSkyHex: 0xaee3d0,
      hemiGroundHex: 0x344a32,
      shadowTintHex: 0x3d666b,
      distanceTintHex: 0x93ccb9,
      distanceTintStrength: 0.38,
      keyFoliageHex: 0x62c45a,
      blossomOrAccentHex: 0xf5d64e,
      woodOrArchitectureHex: 0x7d5840,
      stoneHex: 0x7d8a82,
      waterDeepHex: 0x186366,
      waterShallowHex: 0x4cc4b0,
    },
    post: {
      outlineEdgeStrength: 0.15,
      outlineWidthScale: 0.7,
      kuwaharaStrength: 0.2,
      kuwaharaRadius: 2,
      bloomThreshold: 0.88,
      bloomStrength: 0.36,
      saturation: 1.16,
      contrast: 1.04,
      vignetteStrength: 0.12,
    },
    recommendedFor: ['meadows', 'riverside', 'alpine pass', 'botanical vista'],
  },

  low_poly_diorama: {
    id: 'low_poly_diorama',
    name: 'Low-Poly Stylized Diorama',
    category: 'stylized',
    description: 'Crisp faceted planes, clean toy-scale shadows, subtle edge accentuation, and cheerful saturated surfaces.',
    renderMode: 'toon',
    defaultToonStyle: 'cel',
    defaultBands: 3,
    rampSoftness: 0.08,
    shadowThreshold: 0.5,
    outlineColorHex: 0x242836,
    outlineWidthPx: 0.45,
    painterlyBrushStrength: 0.0,
    rimPower: 3.0,
    rimStrength: 0.3,
    subsurfaceDefault: 0.12,
    roughnessRange: [0.45, 0.85],
    palette: {
      skyZenithHex: 0x5aa4ed,
      skyHorizonHex: 0xe6f2ff,
      fogHex: 0xd9e8f5,
      fogDensity: 0.002,
      sunHex: 0xfff5db,
      sunIntensity: 2.85,
      ambientHex: 0xc2d8f0,
      hemiSkyHex: 0xb6dbff,
      hemiGroundHex: 0x4a5248,
      shadowTintHex: 0x536385,
      distanceTintHex: 0xc7dff5,
      distanceTintStrength: 0.18,
      keyFoliageHex: 0x67bf5a,
      blossomOrAccentHex: 0xff8a4f,
      woodOrArchitectureHex: 0x9e6c45,
      stoneHex: 0x989fa8,
      waterDeepHex: 0x1b71b8,
      waterShallowHex: 0x59cbe8,
    },
    post: {
      outlineEdgeStrength: 0.22,
      outlineWidthScale: 0.75,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.93,
      bloomStrength: 0.22,
      saturation: 1.12,
      contrast: 1.06,
      vignetteStrength: 0.1,
    },
    recommendedFor: ['tabletop island', 'isometric diorama', 'strategy terrain'],
  },

  storybook_fantasy: {
    id: 'storybook_fantasy',
    name: 'Storybook Fantasy World',
    category: 'painterly',
    description: 'Gentle cozy contrast, golden afternoon glow, rounded timber charm, and soft watercolor atmosphere.',
    renderMode: 'painterly',
    defaultToonStyle: 'painterly',
    defaultBands: 5,
    rampSoftness: 0.3,
    shadowThreshold: 0.42,
    outlineColorHex: 0x3b2c32,
    outlineWidthPx: 0.8,
    painterlyBrushStrength: 0.28,
    rimPower: 2.5,
    rimStrength: 0.36,
    subsurfaceDefault: 0.36,
    roughnessRange: [0.5, 0.9],
    palette: {
      skyZenithHex: 0x6ba6db,
      skyHorizonHex: 0xf7dfbd,
      fogHex: 0xead4ba,
      fogDensity: 0.004,
      sunHex: 0xffdd9c,
      sunIntensity: 2.75,
      ambientHex: 0xcbbcd9,
      hemiSkyHex: 0xf2d9c2,
      hemiGroundHex: 0x4c4036,
      shadowTintHex: 0x685b85,
      distanceTintHex: 0xd4c2d9,
      distanceTintStrength: 0.35,
      keyFoliageHex: 0x72b865,
      blossomOrAccentHex: 0xf59582,
      woodOrArchitectureHex: 0x965e40,
      stoneHex: 0xa19992,
      waterDeepHex: 0x2b6b8a,
      waterShallowHex: 0x6ec9cc,
    },
    post: {
      outlineEdgeStrength: 0.2,
      outlineWidthScale: 0.85,
      kuwaharaStrength: 0.38,
      kuwaharaRadius: 2,
      bloomThreshold: 0.85,
      bloomStrength: 0.38,
      saturation: 1.12,
      contrast: 1.02,
      vignetteStrength: 0.16,
    },
    recommendedFor: ['enchanted village', 'cottages', 'whimsical woods'],
  },

  soft_pastel: {
    id: 'soft_pastel',
    name: 'Soft Pastel World',
    category: 'stylized',
    description: 'High-key airy brightness, lavender-blue shadows, gentle specular bloom, and dreamy low-contrast depth.',
    renderMode: 'painterly',
    defaultToonStyle: 'painterly',
    defaultBands: 4,
    rampSoftness: 0.28,
    shadowThreshold: 0.38,
    outlineColorHex: 0x605475,
    outlineWidthPx: 0.75,
    painterlyBrushStrength: 0.12,
    rimPower: 2.6,
    rimStrength: 0.42,
    subsurfaceDefault: 0.45,
    roughnessRange: [0.42, 0.82],
    palette: {
      skyZenithHex: 0x87b7eb,
      skyHorizonHex: 0xfce6ee,
      fogHex: 0xf0dff0,
      fogDensity: 0.0038,
      sunHex: 0xfff0d9,
      sunIntensity: 2.6,
      ambientHex: 0xded3eb,
      hemiSkyHex: 0xf7e3ed,
      hemiGroundHex: 0x69617a,
      shadowTintHex: 0x8f82b0,
      distanceTintHex: 0xe6d6f0,
      distanceTintStrength: 0.45,
      keyFoliageHex: 0x8bd4a3,
      blossomOrAccentHex: 0xf7b0d2,
      woodOrArchitectureHex: 0xc29584,
      stoneHex: 0xc2bdc7,
      waterDeepHex: 0x5292bf,
      waterShallowHex: 0x99e0eb,
    },
    post: {
      outlineEdgeStrength: 0.14,
      outlineWidthScale: 0.75,
      kuwaharaStrength: 0.18,
      kuwaharaRadius: 2,
      bloomThreshold: 0.82,
      bloomStrength: 0.45,
      saturation: 1.04,
      contrast: 0.96,
      vignetteStrength: 0.08,
    },
    recommendedFor: ['dreamscape', 'cloud sanctuary', 'cozy puzzle world'],
  },

  dark_fantasy: {
    id: 'dark_fantasy',
    name: 'Stylized Dark Fantasy',
    category: 'stylized',
    description: 'Moody slate-violet fog, dramatic cool key-light, crisp ember rims, and weathered carved silhouettes.',
    renderMode: 'toon',
    defaultToonStyle: 'cel',
    defaultBands: 4,
    rampSoftness: 0.14,
    shadowThreshold: 0.54,
    outlineColorHex: 0x0b0b12,
    outlineWidthPx: 1.3,
    painterlyBrushStrength: 0.22,
    rimPower: 3.6,
    rimStrength: 0.52,
    subsurfaceDefault: 0.18,
    roughnessRange: [0.45, 0.95],
    palette: {
      skyZenithHex: 0x161d33,
      skyHorizonHex: 0x4b536e,
      fogHex: 0x2c334a,
      fogDensity: 0.0068,
      sunHex: 0xb8cff5,
      sunIntensity: 1.9,
      ambientHex: 0x3b486b,
      hemiSkyHex: 0x55648a,
      hemiGroundHex: 0x181a24,
      shadowTintHex: 0x1d2338,
      distanceTintHex: 0x2e3752,
      distanceTintStrength: 0.55,
      keyFoliageHex: 0x2d5446,
      blossomOrAccentHex: 0xe6683c,
      woodOrArchitectureHex: 0x4a3b36,
      stoneHex: 0x555b66,
      waterDeepHex: 0x112536,
      waterShallowHex: 0x2c566b,
    },
    post: {
      outlineEdgeStrength: 0.42,
      outlineWidthScale: 1.15,
      kuwaharaStrength: 0.1,
      kuwaharaRadius: 2,
      bloomThreshold: 0.86,
      bloomStrength: 0.38,
      saturation: 0.92,
      contrast: 1.15,
      vignetteStrength: 0.3,
    },
    recommendedFor: ['cursed shrine', 'cathedral ruins', 'twilight marsh'],
  },

  stylized_scifi: {
    id: 'stylized_scifi',
    name: 'Stylized Sci-Fi World',
    category: 'stylized',
    description: 'Clean graphic silhouettes, anisotropic alloy highlights, cyan-coral rim accents, and clear atmospheric haze.',
    renderMode: 'toon',
    defaultToonStyle: 'metal',
    defaultBands: 3,
    rampSoftness: 0.08,
    shadowThreshold: 0.5,
    outlineColorHex: 0x101829,
    outlineWidthPx: 1.1,
    painterlyBrushStrength: 0.02,
    rimPower: 3.8,
    rimStrength: 0.58,
    subsurfaceDefault: 0.1,
    roughnessRange: [0.16, 0.72],
    palette: {
      skyZenithHex: 0x183c6e,
      skyHorizonHex: 0x7bc2de,
      fogHex: 0x548fb3,
      fogDensity: 0.004,
      sunHex: 0xe8f6ff,
      sunIntensity: 2.95,
      ambientHex: 0x5a8ab8,
      hemiSkyHex: 0x73b6e0,
      hemiGroundHex: 0x242c3d,
      shadowTintHex: 0x283c63,
      distanceTintHex: 0x4b89b5,
      distanceTintStrength: 0.4,
      keyFoliageHex: 0x2ba89a,
      blossomOrAccentHex: 0xff6b57,
      woodOrArchitectureHex: 0x62748c,
      stoneHex: 0x455163,
      waterDeepHex: 0x0c3c66,
      waterShallowHex: 0x2ee0e0,
    },
    post: {
      outlineEdgeStrength: 0.34,
      outlineWidthScale: 1.0,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.82,
      bloomStrength: 0.48,
      saturation: 1.14,
      contrast: 1.1,
      vignetteStrength: 0.14,
    },
    recommendedFor: ['orbital colony', 'stylized mech hangar', 'xenobiology ridge'],
  },

  hybrid_realistic_stylized: {
    id: 'hybrid_realistic_stylized',
    name: 'Hybrid Realistic-Stylized',
    category: 'hybrid',
    description: 'Physically grounded stone, timber, and water materials harmonized with stylized foliage, outlines, and graded sun shafts.',
    renderMode: 'hybrid_pbr_toon',
    defaultToonStyle: 'cel',
    defaultBands: 4,
    rampSoftness: 0.18,
    shadowThreshold: 0.48,
    outlineColorHex: 0x242029,
    outlineWidthPx: 0.7,
    painterlyBrushStrength: 0.1,
    rimPower: 3.0,
    rimStrength: 0.32,
    subsurfaceDefault: 0.36,
    roughnessRange: [0.18, 0.92],
    palette: {
      skyZenithHex: 0x437fc2,
      skyHorizonHex: 0xe3d6c1,
      fogHex: 0xc2d0de,
      fogDensity: 0.0038,
      sunHex: 0xffebcc,
      sunIntensity: 3.0,
      ambientHex: 0xadc2d9,
      hemiSkyHex: 0x9ec4eb,
      hemiGroundHex: 0x3b352c,
      shadowTintHex: 0x4c5a78,
      distanceTintHex: 0x9cb9d9,
      distanceTintStrength: 0.32,
      keyFoliageHex: 0x4f9c4e,
      blossomOrAccentHex: 0xf2a4b6,
      woodOrArchitectureHex: 0x7d583d,
      stoneHex: 0x828487,
      waterDeepHex: 0x10455e,
      waterShallowHex: 0x3c8f9c,
    },
    post: {
      outlineEdgeStrength: 0.18,
      outlineWidthScale: 0.75,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.9,
      bloomStrength: 0.3,
      saturation: 1.06,
      contrast: 1.06,
      vignetteStrength: 0.14,
    },
    recommendedFor: ['hybrid pbr world', 'stylized realism action rpg', 'cinematic compound'],
  },

  photorealistic_pbr: {
    id: 'photorealistic_pbr',
    name: 'Photorealistic PBR Baseline',
    category: 'realistic',
    description: 'Calibrated microfacet PBR materials, ACES tonemapping contrast, atmospheric scattering, and zero cartoon outlines.',
    renderMode: 'pbr',
    defaultToonStyle: 'cel',
    defaultBands: 4,
    rampSoftness: 0.35,
    shadowThreshold: 0.5,
    outlineColorHex: 0x000000,
    outlineWidthPx: 0.0,
    painterlyBrushStrength: 0.0,
    rimPower: 4.0,
    rimStrength: 0.0,
    subsurfaceDefault: 0.15,
    roughnessRange: [0.06, 0.96],
    palette: {
      skyZenithHex: 0x3b74b8,
      skyHorizonHex: 0xd4e2ed,
      fogHex: 0xbdcedb,
      fogDensity: 0.0032,
      sunHex: 0xfff4e0,
      sunIntensity: 3.2,
      ambientHex: 0xb8cde0,
      hemiSkyHex: 0xa6cbe8,
      hemiGroundHex: 0x38342e,
      shadowTintHex: 0x444c59,
      distanceTintHex: 0xb8cce0,
      distanceTintStrength: 0.15,
      keyFoliageHex: 0x3e6b38,
      blossomOrAccentHex: 0xd9a0a8,
      woodOrArchitectureHex: 0x6e4d37,
      stoneHex: 0x7d7f82,
      waterDeepHex: 0x0b2d3d,
      waterShallowHex: 0x2b6270,
    },
    post: {
      outlineEdgeStrength: 0.0,
      outlineWidthScale: 0.0,
      kuwaharaStrength: 0.0,
      kuwaharaRadius: 2,
      bloomThreshold: 0.96,
      bloomStrength: 0.2,
      saturation: 1.0,
      contrast: 1.04,
      vignetteStrength: 0.12,
    },
    recommendedFor: ['pbr validation', 'architectural viz', 'realistic simulation'],
  },
};

export function listVisualStyles(): readonly VisualStyleDefinition[] {
  return Object.values(VISUAL_STYLE_LIBRARY);
}

export function getVisualStyle(id: VisualStyleId): VisualStyleDefinition {
  return VISUAL_STYLE_LIBRARY[id];
}

export function shiftColorHsl(
  hex: number,
  hueShiftDeg = 0,
  saturationMult = 1,
  lightnessMult = 1,
): number {
  const c = new Color().setHex(hex);
  const r = c.r;
  const g = c.g;
  const b = c.b;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) * 0.5;
  const d = max - min;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }

  h = (((h + hueShiftDeg / 360) % 1) + 1) % 1;
  s = Math.max(0, Math.min(1, s * saturationMult));
  const nl = Math.max(0.02, Math.min(0.98, l * lightnessMult));

  const hue2rgb = (p: number, q: number, t: number): number => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  let nr = nl;
  let ng = nl;
  let nb = nl;
  if (s > 1e-6) {
    const q = nl < 0.5 ? nl * (1 + s) : nl + s - nl * s;
    const p = 2 * nl - q;
    nr = hue2rgb(p, q, h + 1 / 3);
    ng = hue2rgb(p, q, h);
    nb = hue2rgb(p, q, h - 1 / 3);
  }
  return (
    (Math.round(nr * 255) << 16) |
    (Math.round(ng * 255) << 8) |
    Math.round(nb * 255)
  );
}

export interface StyleMaterialRequest {
  readonly styleId: VisualStyleId;
  readonly role?: 'foliage' | 'blossom' | 'wood' | 'stone' | 'cloth' | 'skin' | 'hair' | 'metal' | 'terrain';
  readonly colorHex?: number;
  readonly roughness?: number;
  readonly metalness?: number;
  readonly outlineScale?: number;
  readonly forcePbr?: boolean;
  readonly overrides?: ToonMaterialOptions & PhysicalMaterialOptions;
}

/**
 * Creates either a MeshToonMaterial or MeshPhysicalMaterial aligned to the active Visual Style profile.
 */
export function createMaterialFromVisualStyle(
  request: StyleMaterialRequest,
): MeshToonMaterial | MeshPhysicalMaterial {
  const style = VISUAL_STYLE_LIBRARY[request.styleId];
  const role = request.role ?? 'stone';
  const defaultHex =
    role === 'foliage'
      ? style.palette.keyFoliageHex
      : role === 'blossom'
        ? style.palette.blossomOrAccentHex
        : role === 'wood'
          ? style.palette.woodOrArchitectureHex
          : role === 'terrain'
            ? style.palette.keyFoliageHex
            : style.palette.stoneHex;
  const baseHex = request.colorHex ?? defaultHex;

  const usePbr =
    request.forcePbr === true ||
    style.renderMode === 'pbr' ||
    (style.renderMode === 'hybrid_pbr_toon' &&
      (role === 'stone' || role === 'wood' || role === 'metal' || role === 'terrain'));

  if (usePbr) {
    const [minR, maxR] = style.roughnessRange;
    const rough = Math.max(
      minR,
      Math.min(maxR, request.roughness ?? (role === 'metal' ? 0.24 : role === 'wood' ? 0.68 : 0.78)),
    );
    const metal = request.metalness ?? (role === 'metal' ? 0.88 : 0.04);
    return new MeshPhysicalMaterial({
      color: baseHex,
      roughness: rough,
      metalness: metal,
      subsurface: role === 'foliage' || role === 'blossom' || role === 'skin' ? style.subsurfaceDefault : 0,
      subsurfaceColor: role === 'blossom' ? 0xffd2de : 0xa5e69a,
      ...request.overrides,
    });
  }

  const toonMode: ToonStyleMode =
    role === 'hair'
      ? 'hair'
      : role === 'skin'
        ? 'skin'
        : role === 'cloth'
          ? 'cloth'
          : role === 'metal'
            ? 'metal'
            : style.renderMode === 'painterly'
              ? 'painterly'
              : style.defaultToonStyle;

  const outlineScale = request.outlineScale ?? (role === 'terrain' || role === 'foliage' ? 0 : 1);
  return new MeshToonMaterial({
    color: baseHex,
    toonStyle: toonMode,
    bands: style.defaultBands,
    rampSoftness: style.rampSoftness,
    shadowThreshold: style.shadowThreshold,
    shadowTint: style.palette.shadowTintHex,
    rimColor: style.palette.sunHex,
    rimPower: style.rimPower,
    rimStrength: style.rimStrength,
    outlineWidth: style.outlineWidthPx * outlineScale,
    outlineColor: style.outlineColorHex,
    painterlyBrushStrength: style.painterlyBrushStrength,
    subsurface: role === 'foliage' || role === 'blossom' || role === 'skin' ? style.subsurfaceDefault : 0,
    subsurfaceColor: role === 'blossom' ? 0xffdbe5 : role === 'foliage' ? 0x9ce37d : 0xffb4a2,
    distanceTintColor: style.palette.distanceTintHex,
    distanceTintStrength: style.palette.distanceTintStrength,
    distanceTintRange: [32, 175],
    ...request.overrides,
  });
}

/**
 * Generates a subtle runtime variation of any MeshToonMaterial or MeshStandardMaterial
 * using deterministic seed-driven hue/saturation/lightness shifts.
 */
export function createMaterialVariation<T extends Material>(
  base: T,
  seed: number,
  options: {
    readonly hueJitterDeg?: number;
    readonly saturationRange?: readonly [number, number];
    readonly brightnessRange?: readonly [number, number];
    readonly outlineWidthJitter?: number;
  } = {},
): T {
  const s = ((Math.imul(Math.floor(seed) || 1, 1664525) + 1013904223) >>> 0) / 4294967296;
  const s2 = ((Math.imul(Math.floor(seed + 17) || 1, 2246822519) + 3266489917) >>> 0) / 4294967296;
  const s3 = ((Math.imul(Math.floor(seed + 53) || 1, 3266489917) + 668265263) >>> 0) / 4294967296;

  const hue = (s * 2 - 1) * (options.hueJitterDeg ?? 8);
  const [satMin, satMax] = options.saturationRange ?? [0.92, 1.08];
  const [litMin, litMax] = options.brightnessRange ?? [0.9, 1.1];
  const sat = satMin + (satMax - satMin) * s2;
  const lit = litMin + (litMax - litMin) * s3;
  const shiftedHex = shiftColorHsl(base.color.getHex(), hue, sat, lit);

  if (base instanceof MeshToonMaterial) {
    return new MeshToonMaterial({
      color: shiftedHex,
      opacity: base.opacity,
      alphaMode: base.alphaMode,
      alphaTest: base.alphaTest,
      side: base.side,
      map: base.map,
      normalMap: base.normalMap,
      normalScale: base.normalScale,
      emissive: base.emissive.clone(),
      emissiveIntensity: base.emissiveIntensity,
      toonStyle: base.toonStyle,
      bands: base.bands,
      rampSoftness: base.rampSoftness,
      shadowThreshold: base.shadowThreshold,
      rimColor: base.rimColor.clone(),
      rimPower: base.rimPower,
      rimStrength: base.rimStrength,
      rimThreshold: base.rimThreshold,
      shadowTint: base.shadowTint.clone(),
      specularColor: base.specularColor.clone(),
      specularSize: base.specularSize,
      specularSoftness: base.specularSoftness,
      hairHighlightShift: base.hairHighlightShift,
      outlineWidth: Math.max(0, base.outlineWidth + (s - 0.5) * (options.outlineWidthJitter ?? 0)),
      outlineColor: base.outlineColor.clone(),
      subsurface: base.subsurface,
      subsurfaceColor: base.subsurfaceColor.clone(),
      distanceTintColor: base.distanceTintColor.clone(),
      distanceTintStrength: base.distanceTintStrength,
      distanceTintRange: base.distanceTintRange,
      painterlyBrushStrength: base.painterlyBrushStrength,
      warmKeyBias: base.warmKeyBias,
    }) as unknown as T;
  }

  if (base instanceof MeshStandardMaterial) {
    return new MeshPhysicalMaterial({
      color: shiftedHex,
      opacity: base.opacity,
      alphaMode: base.alphaMode,
      alphaTest: base.alphaTest,
      side: base.side,
      map: base.map,
      normalMap: base.normalMap,
      roughness: Math.max(0.05, Math.min(1, base.roughness + (s2 - 0.5) * 0.08)),
      metalness: base.metalness,
    }) as unknown as T;
  }

  return base;
}

/**
 * Updates an existing MeshToonMaterial live to adopt key art-direction parameters from a Visual Style.
 */
export function applyVisualStyleToToonMaterial(
  material: MeshToonMaterial,
  styleId: VisualStyleId,
  options: { readonly outlineScale?: number; readonly preserveBaseColor?: boolean } = {},
): MeshToonMaterial {
  const style = VISUAL_STYLE_LIBRARY[styleId];
  material.bands = style.defaultBands;
  material.rampSoftness = style.rampSoftness;
  material.shadowThreshold = style.shadowThreshold;
  material.shadowTint.setHex(style.palette.shadowTintHex);
  material.rimColor.setHex(style.palette.sunHex);
  material.rimPower = style.rimPower;
  material.rimStrength = style.rimStrength;
  material.outlineColor.setHex(style.outlineColorHex);
  material.outlineWidth = style.outlineWidthPx * (options.outlineScale ?? (material.outlineWidth > 0 ? 1 : 0));
  material.painterlyBrushStrength = style.painterlyBrushStrength;
  material.distanceTintColor.setHex(style.palette.distanceTintHex);
  material.distanceTintStrength = style.palette.distanceTintStrength;
  if (!options.preserveBaseColor) {
    material.color.setHex(style.palette.keyFoliageHex);
  }
  return material;
}
