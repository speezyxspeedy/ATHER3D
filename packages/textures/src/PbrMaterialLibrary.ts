import { generateNormalMapFromHeight } from './ProceduralTextures.js';
import { tileableNoise2D, waveNoise2D } from './ProceduralNoise.js';
import { DataTexture } from './Texture2D.js';

export type PbrPresetId =
  | 'steel'
  | 'stainless_steel'
  | 'aluminum'
  | 'anodized_black'
  | 'chrome'
  | 'rust'
  | 'copper'
  | 'bronze'
  | 'brass'
  | 'gold'
  | 'silver'
  | 'titanium'
  | 'galvanized_steel'
  | 'cast_iron'
  | 'painted_metal'
  | 'carbon_fiber'
  | 'concrete'
  | 'exposed_aggregate'
  | 'wet_concrete'
  | 'cracked_concrete'
  | 'brick'
  | 'marble'
  | 'granite'
  | 'limestone'
  | 'sandstone'
  | 'slate'
  | 'ceramic'
  | 'plaster'
  | 'gravel'
  | 'asphalt'
  | 'wood'
  | 'oak'
  | 'pine'
  | 'walnut'
  | 'mahogany'
  | 'birch'
  | 'weathered_wood'
  | 'plywood'
  | 'stone'
  | 'abs_plastic'
  | 'rubber'
  | 'tire_rubber'
  | 'fabric'
  | 'denim'
  | 'canvas'
  | 'cotton'
  | 'nylon'
  | 'leather'
  | 'skin'
  | 'bark'
  | 'moss'
  | 'mud'
  | 'ice'
  | 'sand'
  | 'soil'
  | 'snow'
  | 'water_ripples';

export interface PbrMaterialPresetSpec {
  id: PbrPresetId;
  label: string;
  baseColor: readonly [number, number, number];
  secondaryColor: readonly [number, number, number];
  metalness: number;
  roughness: number;
  roughnessVariance: number;
  normalStrength: number;
  pattern: 'brushed' | 'noise' | 'weave' | 'brick' | 'vein' | 'grain' | 'granular' | 'planks' | 'tile';
  scale: number;
}

export interface GeneratedPbrMaterialMaps {
  preset: PbrMaterialPresetSpec;
  albedo: DataTexture;
  normal: DataTexture;
  metallicRoughness: DataTexture;
  ao: DataTexture;
  dispose(): void;
}

export const PBR_MATERIAL_PRESETS: Record<PbrPresetId, PbrMaterialPresetSpec> = {
  steel: {
    id: 'steel',
    label: 'Brushed Steel',
    baseColor: [168, 174, 182],
    secondaryColor: [128, 134, 142],
    metalness: 0.94,
    roughness: 0.28,
    roughnessVariance: 0.14,
    normalStrength: 1.4,
    pattern: 'brushed',
    scale: 12,
  },
  aluminum: {
    id: 'aluminum',
    label: 'Anodized Aluminum',
    baseColor: [204, 210, 218],
    secondaryColor: [176, 182, 190],
    metalness: 0.92,
    roughness: 0.24,
    roughnessVariance: 0.1,
    normalStrength: 1.1,
    pattern: 'brushed',
    scale: 16,
  },
  chrome: {
    id: 'chrome',
    label: 'Polished Chrome',
    baseColor: [232, 236, 242],
    secondaryColor: [218, 224, 232],
    metalness: 0.98,
    roughness: 0.08,
    roughnessVariance: 0.04,
    normalStrength: 0.5,
    pattern: 'brushed',
    scale: 8,
  },
  rust: {
    id: 'rust',
    label: 'Oxidized Rust',
    baseColor: [138, 64, 36],
    secondaryColor: [78, 42, 32],
    metalness: 0.22,
    roughness: 0.86,
    roughnessVariance: 0.14,
    normalStrength: 3.0,
    pattern: 'noise',
    scale: 10,
  },
  copper: {
    id: 'copper',
    label: 'Brushed Copper',
    baseColor: [214, 132, 98],
    secondaryColor: [172, 98, 72],
    metalness: 0.95,
    roughness: 0.22,
    roughnessVariance: 0.1,
    normalStrength: 1.2,
    pattern: 'brushed',
    scale: 14,
  },
  carbon_fiber: {
    id: 'carbon_fiber',
    label: 'Carbon Fiber Weave',
    baseColor: [38, 42, 48],
    secondaryColor: [20, 22, 26],
    metalness: 0.35,
    roughness: 0.32,
    roughnessVariance: 0.18,
    normalStrength: 2.2,
    pattern: 'weave',
    scale: 16,
  },
  concrete: {
    id: 'concrete',
    label: 'Poured Concrete',
    baseColor: [148, 150, 152],
    secondaryColor: [110, 112, 116],
    metalness: 0.02,
    roughness: 0.88,
    roughnessVariance: 0.1,
    normalStrength: 2.4,
    pattern: 'noise',
    scale: 8,
  },
  brick: {
    id: 'brick',
    label: 'Masonry Brick',
    baseColor: [152, 68, 52],
    secondaryColor: [188, 184, 174],
    metalness: 0.02,
    roughness: 0.84,
    roughnessVariance: 0.12,
    normalStrength: 3.2,
    pattern: 'brick',
    scale: 6,
  },
  marble: {
    id: 'marble',
    label: 'Polished Marble',
    baseColor: [232, 228, 222],
    secondaryColor: [132, 138, 146],
    metalness: 0.02,
    roughness: 0.16,
    roughnessVariance: 0.08,
    normalStrength: 0.9,
    pattern: 'vein',
    scale: 6,
  },
  asphalt: {
    id: 'asphalt',
    label: 'Road Asphalt',
    baseColor: [56, 58, 64],
    secondaryColor: [38, 40, 45],
    metalness: 0.04,
    roughness: 0.82,
    roughnessVariance: 0.14,
    normalStrength: 2.5,
    pattern: 'noise',
    scale: 18,
  },
  wood: {
    id: 'wood',
    label: 'Hardwood Plank',
    baseColor: [146, 98, 58],
    secondaryColor: [92, 56, 30],
    metalness: 0.02,
    roughness: 0.64,
    roughnessVariance: 0.14,
    normalStrength: 2.0,
    pattern: 'grain',
    scale: 8,
  },
  stone: {
    id: 'stone',
    label: 'Granite Stone',
    baseColor: [134, 136, 132],
    secondaryColor: [84, 86, 88],
    metalness: 0.03,
    roughness: 0.85,
    roughnessVariance: 0.12,
    normalStrength: 2.8,
    pattern: 'noise',
    scale: 10,
  },
  fabric: {
    id: 'fabric',
    label: 'Woven Fabric',
    baseColor: [78, 96, 128],
    secondaryColor: [52, 66, 92],
    metalness: 0.0,
    roughness: 0.92,
    roughnessVariance: 0.08,
    normalStrength: 2.2,
    pattern: 'weave',
    scale: 20,
  },
  leather: {
    id: 'leather',
    label: 'Full-Grain Leather',
    baseColor: [92, 54, 34],
    secondaryColor: [64, 36, 22],
    metalness: 0.02,
    roughness: 0.52,
    roughnessVariance: 0.12,
    normalStrength: 1.8,
    pattern: 'noise',
    scale: 14,
  },
  ice: {
    id: 'ice',
    label: 'Glacial Ice',
    baseColor: [188, 228, 248],
    secondaryColor: [122, 184, 224],
    metalness: 0.05,
    roughness: 0.14,
    roughnessVariance: 0.1,
    normalStrength: 1.6,
    pattern: 'vein',
    scale: 8,
  },
  sand: {
    id: 'sand',
    label: 'Desert Sand',
    baseColor: [216, 188, 138],
    secondaryColor: [184, 152, 102],
    metalness: 0.0,
    roughness: 0.9,
    roughnessVariance: 0.08,
    normalStrength: 2.0,
    pattern: 'grain',
    scale: 12,
  },
  soil: {
    id: 'soil',
    label: 'Loam Soil',
    baseColor: [88, 64, 44],
    secondaryColor: [56, 40, 28],
    metalness: 0.0,
    roughness: 0.94,
    roughnessVariance: 0.06,
    normalStrength: 2.6,
    pattern: 'noise',
    scale: 12,
  },
  snow: {
    id: 'snow',
    label: 'Fresh Snow',
    baseColor: [242, 246, 252],
    secondaryColor: [210, 224, 240],
    metalness: 0.0,
    roughness: 0.68,
    roughnessVariance: 0.12,
    normalStrength: 1.2,
    pattern: 'noise',
    scale: 10,
  },
  stainless_steel: {
    id: 'stainless_steel',
    label: 'Stainless Steel',
    baseColor: [198, 204, 212],
    secondaryColor: [164, 170, 178],
    metalness: 0.96,
    roughness: 0.2,
    roughnessVariance: 0.09,
    normalStrength: 1.0,
    pattern: 'brushed',
    scale: 18,
  },
  anodized_black: {
    id: 'anodized_black',
    label: 'Anodized Dark Aluminium',
    baseColor: [44, 48, 56],
    secondaryColor: [28, 31, 38],
    metalness: 0.88,
    roughness: 0.34,
    roughnessVariance: 0.1,
    normalStrength: 0.9,
    pattern: 'brushed',
    scale: 20,
  },
  bronze: {
    id: 'bronze',
    label: 'Cast Bronze',
    baseColor: [176, 126, 78],
    secondaryColor: [122, 82, 48],
    metalness: 0.92,
    roughness: 0.3,
    roughnessVariance: 0.12,
    normalStrength: 1.4,
    pattern: 'noise',
    scale: 12,
  },
  brass: {
    id: 'brass',
    label: 'Machined Brass',
    baseColor: [218, 176, 86],
    secondaryColor: [176, 134, 58],
    metalness: 0.95,
    roughness: 0.22,
    roughnessVariance: 0.08,
    normalStrength: 1.0,
    pattern: 'brushed',
    scale: 16,
  },
  gold: {
    id: 'gold',
    label: '24K Satin Gold',
    baseColor: [246, 204, 92],
    secondaryColor: [218, 168, 58],
    metalness: 0.98,
    roughness: 0.16,
    roughnessVariance: 0.06,
    normalStrength: 0.6,
    pattern: 'brushed',
    scale: 10,
  },
  silver: {
    id: 'silver',
    label: 'Sterling Silver',
    baseColor: [236, 238, 244],
    secondaryColor: [210, 214, 222],
    metalness: 0.98,
    roughness: 0.12,
    roughnessVariance: 0.05,
    normalStrength: 0.6,
    pattern: 'brushed',
    scale: 12,
  },
  titanium: {
    id: 'titanium',
    label: 'Aerospace Titanium',
    baseColor: [148, 152, 162],
    secondaryColor: [116, 122, 132],
    metalness: 0.94,
    roughness: 0.26,
    roughnessVariance: 0.1,
    normalStrength: 1.2,
    pattern: 'brushed',
    scale: 22,
  },
  galvanized_steel: {
    id: 'galvanized_steel',
    label: 'Galvanized Spangle Steel',
    baseColor: [184, 192, 198],
    secondaryColor: [142, 148, 156],
    metalness: 0.88,
    roughness: 0.36,
    roughnessVariance: 0.18,
    normalStrength: 1.5,
    pattern: 'tile',
    scale: 14,
  },
  cast_iron: {
    id: 'cast_iron',
    label: 'Sand-Cast Iron',
    baseColor: [72, 74, 78],
    secondaryColor: [44, 46, 50],
    metalness: 0.86,
    roughness: 0.62,
    roughnessVariance: 0.16,
    normalStrength: 2.6,
    pattern: 'granular',
    scale: 24,
  },
  painted_metal: {
    id: 'painted_metal',
    label: 'Powder-Coated Steel',
    baseColor: [84, 108, 126],
    secondaryColor: [64, 84, 98],
    metalness: 0.18,
    roughness: 0.38,
    roughnessVariance: 0.1,
    normalStrength: 0.9,
    pattern: 'noise',
    scale: 16,
  },
  exposed_aggregate: {
    id: 'exposed_aggregate',
    label: 'Exposed Aggregate Concrete',
    baseColor: [152, 148, 142],
    secondaryColor: [98, 96, 92],
    metalness: 0.02,
    roughness: 0.9,
    roughnessVariance: 0.14,
    normalStrength: 3.0,
    pattern: 'granular',
    scale: 22,
  },
  wet_concrete: {
    id: 'wet_concrete',
    label: 'Rain-Slicked Concrete',
    baseColor: [104, 108, 114],
    secondaryColor: [68, 72, 78],
    metalness: 0.04,
    roughness: 0.24,
    roughnessVariance: 0.22,
    normalStrength: 1.4,
    pattern: 'noise',
    scale: 10,
  },
  cracked_concrete: {
    id: 'cracked_concrete',
    label: 'Fractured Structural Concrete',
    baseColor: [142, 144, 146],
    secondaryColor: [82, 84, 88],
    metalness: 0.02,
    roughness: 0.92,
    roughnessVariance: 0.12,
    normalStrength: 3.1,
    pattern: 'vein',
    scale: 9,
  },
  granite: {
    id: 'granite',
    label: 'Speckled Granite',
    baseColor: [144, 142, 138],
    secondaryColor: [74, 72, 70],
    metalness: 0.02,
    roughness: 0.72,
    roughnessVariance: 0.14,
    normalStrength: 2.2,
    pattern: 'granular',
    scale: 26,
  },
  limestone: {
    id: 'limestone',
    label: 'Cut Limestone',
    baseColor: [204, 194, 174],
    secondaryColor: [168, 156, 136],
    metalness: 0.0,
    roughness: 0.86,
    roughnessVariance: 0.1,
    normalStrength: 1.9,
    pattern: 'noise',
    scale: 12,
  },
  sandstone: {
    id: 'sandstone',
    label: 'Layered Sandstone',
    baseColor: [198, 162, 116],
    secondaryColor: [152, 118, 78],
    metalness: 0.0,
    roughness: 0.9,
    roughnessVariance: 0.1,
    normalStrength: 2.3,
    pattern: 'grain',
    scale: 10,
  },
  slate: {
    id: 'slate',
    label: 'Roof & Architectural Slate',
    baseColor: [74, 82, 92],
    secondaryColor: [46, 52, 60],
    metalness: 0.04,
    roughness: 0.74,
    roughnessVariance: 0.16,
    normalStrength: 2.4,
    pattern: 'tile',
    scale: 6,
  },
  ceramic: {
    id: 'ceramic',
    label: 'Glazed Architectural Ceramic',
    baseColor: [228, 232, 236],
    secondaryColor: [154, 160, 168],
    metalness: 0.02,
    roughness: 0.18,
    roughnessVariance: 0.12,
    normalStrength: 1.6,
    pattern: 'tile',
    scale: 8,
  },
  plaster: {
    id: 'plaster',
    label: 'Troweled Stucco Plaster',
    baseColor: [216, 208, 196],
    secondaryColor: [176, 168, 156],
    metalness: 0.0,
    roughness: 0.88,
    roughnessVariance: 0.08,
    normalStrength: 1.5,
    pattern: 'noise',
    scale: 9,
  },
  gravel: {
    id: 'gravel',
    label: 'Crushed Ballast Gravel',
    baseColor: [128, 126, 122],
    secondaryColor: [72, 70, 68],
    metalness: 0.02,
    roughness: 0.94,
    roughnessVariance: 0.1,
    normalStrength: 3.4,
    pattern: 'granular',
    scale: 28,
  },
  oak: {
    id: 'oak',
    label: 'Quarter-Sawn Oak Plank',
    baseColor: [164, 118, 74],
    secondaryColor: [112, 74, 42],
    metalness: 0.0,
    roughness: 0.62,
    roughnessVariance: 0.14,
    normalStrength: 1.8,
    pattern: 'planks',
    scale: 6,
  },
  pine: {
    id: 'pine',
    label: 'Raw Knotty Pine',
    baseColor: [204, 166, 112],
    secondaryColor: [154, 116, 68],
    metalness: 0.0,
    roughness: 0.72,
    roughnessVariance: 0.12,
    normalStrength: 1.6,
    pattern: 'grain',
    scale: 10,
  },
  walnut: {
    id: 'walnut',
    label: 'Oiled Dark Walnut',
    baseColor: [94, 62, 42],
    secondaryColor: [54, 34, 22],
    metalness: 0.02,
    roughness: 0.44,
    roughnessVariance: 0.12,
    normalStrength: 1.4,
    pattern: 'grain',
    scale: 9,
  },
  mahogany: {
    id: 'mahogany',
    label: 'Lacquered Mahogany',
    baseColor: [118, 52, 38],
    secondaryColor: [74, 28, 20],
    metalness: 0.02,
    roughness: 0.3,
    roughnessVariance: 0.1,
    normalStrength: 1.1,
    pattern: 'grain',
    scale: 8,
  },
  birch: {
    id: 'birch',
    label: 'Scandinavian Pale Birch',
    baseColor: [218, 198, 164],
    secondaryColor: [176, 152, 116],
    metalness: 0.0,
    roughness: 0.58,
    roughnessVariance: 0.1,
    normalStrength: 1.2,
    pattern: 'grain',
    scale: 12,
  },
  weathered_wood: {
    id: 'weathered_wood',
    label: 'Sun-Bleached Barn Timber',
    baseColor: [126, 118, 108],
    secondaryColor: [78, 72, 64],
    metalness: 0.0,
    roughness: 0.9,
    roughnessVariance: 0.12,
    normalStrength: 2.8,
    pattern: 'planks',
    scale: 5,
  },
  plywood: {
    id: 'plywood',
    label: 'Construction Plywood',
    baseColor: [188, 154, 106],
    secondaryColor: [146, 114, 72],
    metalness: 0.0,
    roughness: 0.78,
    roughnessVariance: 0.14,
    normalStrength: 1.7,
    pattern: 'grain',
    scale: 14,
  },
  abs_plastic: {
    id: 'abs_plastic',
    label: 'Micro-Textured ABS Polymer',
    baseColor: [48, 52, 58],
    secondaryColor: [36, 40, 46],
    metalness: 0.04,
    roughness: 0.42,
    roughnessVariance: 0.08,
    normalStrength: 0.8,
    pattern: 'granular',
    scale: 32,
  },
  rubber: {
    id: 'rubber',
    label: 'Matte EPDM Rubber',
    baseColor: [34, 36, 40],
    secondaryColor: [22, 24, 28],
    metalness: 0.0,
    roughness: 0.82,
    roughnessVariance: 0.08,
    normalStrength: 1.2,
    pattern: 'noise',
    scale: 24,
  },
  tire_rubber: {
    id: 'tire_rubber',
    label: 'Vulcanized Tire Compound',
    baseColor: [30, 32, 36],
    secondaryColor: [18, 20, 22],
    metalness: 0.0,
    roughness: 0.78,
    roughnessVariance: 0.12,
    normalStrength: 2.2,
    pattern: 'tile',
    scale: 12,
  },
  denim: {
    id: 'denim',
    label: 'Twill Indigo Denim',
    baseColor: [56, 78, 114],
    secondaryColor: [38, 54, 82],
    metalness: 0.0,
    roughness: 0.88,
    roughnessVariance: 0.08,
    normalStrength: 2.0,
    pattern: 'weave',
    scale: 24,
  },
  canvas: {
    id: 'canvas',
    label: 'Heavy Military Canvas',
    baseColor: [128, 118, 94],
    secondaryColor: [94, 86, 68],
    metalness: 0.0,
    roughness: 0.92,
    roughnessVariance: 0.08,
    normalStrength: 2.4,
    pattern: 'weave',
    scale: 20,
  },
  cotton: {
    id: 'cotton',
    label: 'Combed Cotton Fabric',
    baseColor: [212, 214, 218],
    secondaryColor: [182, 184, 190],
    metalness: 0.0,
    roughness: 0.9,
    roughnessVariance: 0.06,
    normalStrength: 1.4,
    pattern: 'weave',
    scale: 28,
  },
  nylon: {
    id: 'nylon',
    label: 'Ballistic Cordura Nylon',
    baseColor: [52, 58, 52],
    secondaryColor: [34, 38, 34],
    metalness: 0.04,
    roughness: 0.64,
    roughnessVariance: 0.12,
    normalStrength: 2.1,
    pattern: 'weave',
    scale: 26,
  },
  skin: {
    id: 'skin',
    label: 'Human Dermal Pore',
    baseColor: [228, 184, 158],
    secondaryColor: [198, 146, 122],
    metalness: 0.0,
    roughness: 0.48,
    roughnessVariance: 0.08,
    normalStrength: 1.0,
    pattern: 'granular',
    scale: 28,
  },
  bark: {
    id: 'bark',
    label: 'Furrowed Oak Bark',
    baseColor: [92, 72, 54],
    secondaryColor: [48, 36, 26],
    metalness: 0.0,
    roughness: 0.92,
    roughnessVariance: 0.1,
    normalStrength: 3.4,
    pattern: 'grain',
    scale: 12,
  },
  moss: {
    id: 'moss',
    label: 'Velvety Forest Moss',
    baseColor: [74, 114, 48],
    secondaryColor: [42, 68, 28],
    metalness: 0.0,
    roughness: 0.94,
    roughnessVariance: 0.08,
    normalStrength: 2.6,
    pattern: 'granular',
    scale: 24,
  },
  mud: {
    id: 'mud',
    label: 'Wet Clay Mud',
    baseColor: [82, 62, 44],
    secondaryColor: [52, 38, 26],
    metalness: 0.02,
    roughness: 0.34,
    roughnessVariance: 0.24,
    normalStrength: 2.2,
    pattern: 'noise',
    scale: 10,
  },
  water_ripples: {
    id: 'water_ripples',
    label: 'Wind-Rippled Water Normal Set',
    baseColor: [28, 86, 112],
    secondaryColor: [14, 52, 74],
    metalness: 0.08,
    roughness: 0.06,
    roughnessVariance: 0.04,
    normalStrength: 1.1,
    pattern: 'vein',
    scale: 10,
  },
};

function hash2D(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695040) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function generatePbrMaterialMaps(
  presetId: PbrPresetId,
  size = 128,
  seed = 1337,
): GeneratedPbrMaterialMaps {
  const preset = PBR_MATERIAL_PRESETS[presetId];
  const count = size * size;
  const albedoPx = new Uint8Array(count * 4);
  const mrPx = new Uint8Array(count * 4);
  const aoPx = new Uint8Array(count * 4);
  const heightPx = new Uint8Array(count * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      let t = 0.5;

      switch (preset.pattern) {
        case 'brushed': {
          const streak = tileableNoise2D(u, v, Math.max(1, Math.round(preset.scale * 0.25)), preset.scale, seed);
          const micro = hash2D(x, y, seed + 7) * 0.15;
          t = streak * 0.85 + micro;
          break;
        }
        case 'weave': {
          const cellX = Math.floor(u * preset.scale);
          const cellY = Math.floor(v * preset.scale);
          const fx = (u * preset.scale) % 1;
          const fy = (v * preset.scale) % 1;
          const alt = (cellX + cellY) % 2 === 0;
          t = alt ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
          break;
        }
        case 'brick': {
          const cols = preset.scale * 0.5;
          const rowF = v * preset.scale;
          const row = Math.floor(rowF);
          const colF = u * cols + (row % 2) * 0.5;
          const col = Math.floor(colF);
          const fx = colF - col;
          const fy = rowF - row;
          const edgeDist = Math.min(Math.min(fx, 1 - fx) * 1.4, Math.min(fy, 1 - fy));
          const bevel = Math.max(0, Math.min(1, (edgeDist - 0.07) / 0.08));
          const blockTone = (hash2D(col, row, seed + 5) - 0.5) * 0.24;
          const grain =
            tileableNoise2D(u, v, preset.scale * 4, preset.scale * 4, seed) * 0.28 +
            hash2D(x, y, seed + 31) * 0.09;
          t = 0.06 + bevel * Math.max(0.18, Math.min(0.94, 0.58 + blockTone + grain));
          break;
        }
        case 'vein': {
          const warp = tileableNoise2D(u, v, preset.scale, preset.scale, seed) * 1.4;
          const wave = Math.abs(Math.sin((u * preset.scale + warp) * Math.PI));
          t = Math.pow(wave, 0.35);
          break;
        }
        case 'grain': {
          const n = tileableNoise2D(u, v, preset.scale, preset.scale, seed);
          const fiber = tileableNoise2D(u, v, preset.scale * 4, preset.scale * 4, seed + 17) * 0.18;
          t = (0.5 + 0.5 * Math.sin((u * preset.scale + n * 2.2) * Math.PI * 2)) * 0.85 + fiber;
          break;
        }
        case 'granular': {
          const coarse = tileableNoise2D(u, v, preset.scale, preset.scale, seed);
          const fine = tileableNoise2D(u, v, preset.scale * 2, preset.scale * 2, seed + 29);
          const pebble = hash2D(x, y, seed + 61);
          t = coarse * 0.38 + fine * 0.34 + pebble * 0.28;
          break;
        }
        case 'planks': {
          const rows = preset.scale;
          const rowF = v * rows;
          const row = Math.floor(rowF);
          const fy = rowF - row;
          const seam = fy < 0.035 || fy > 0.965;
          const grain =
            tileableNoise2D(u, v, preset.scale, preset.scale * 6, seed + row * 13) * 0.55 +
            waveNoise2D(u * 4 + row * 0.37, v * 1.2, { seed: seed + 11, waves: 3 }) * 0.35;
          t = seam ? 0.08 : Math.min(1, 0.2 + grain * 0.85);
          break;
        }
        case 'tile': {
          const grid = preset.scale;
          const fx = (u * grid) % 1;
          const fy = (v * grid) % 1;
          const edge = Math.min(Math.min(fx, 1 - fx), Math.min(fy, 1 - fy));
          const grout = Math.max(0, Math.min(1, (edge - 0.04) / 0.05));
          const tone = tileableNoise2D(u, v, grid * 2, grid * 2, seed + 23) * 0.28 + 0.65;
          t = 0.08 + grout * Math.min(0.92, tone);
          break;
        }
        case 'noise':
        default: {
          const n1 = tileableNoise2D(u, v, preset.scale, preset.scale, seed);
          const n2 = tileableNoise2D(u, v, preset.scale * 2, preset.scale * 2, seed + 19);
          const n3 = tileableNoise2D(u, v, preset.scale * 4, preset.scale * 4, seed + 41);
          const grit = hash2D(x, y, seed + 97);
          const aggregate = presetId === 'asphalt' || presetId === 'concrete' || presetId === 'stone' ? 0.19 : 0.07;
          t = n1 * 0.44 + n2 * 0.28 + n3 * (0.28 - aggregate) + grit * aggregate;
          break;
        }
      }

      t = Math.max(0, Math.min(1, t));
      const r = preset.secondaryColor[0] + (preset.baseColor[0] - preset.secondaryColor[0]) * t;
      const g = preset.secondaryColor[1] + (preset.baseColor[1] - preset.secondaryColor[1]) * t;
      const b = preset.secondaryColor[2] + (preset.baseColor[2] - preset.secondaryColor[2]) * t;

      albedoPx[idx * 4] = Math.round(r);
      albedoPx[idx * 4 + 1] = Math.round(g);
      albedoPx[idx * 4 + 2] = Math.round(b);
      albedoPx[idx * 4 + 3] = 255;

      const rough = Math.max(
        0.04,
        Math.min(1, preset.roughness + (0.5 - t) * preset.roughnessVariance),
      );
      const roughByte = Math.round(rough * 255);
      const metalByte = Math.round(preset.metalness * 255);
      // glTF metallicRoughness convention: G = roughness, B = metalness
      mrPx[idx * 4] = 0;
      mrPx[idx * 4 + 1] = roughByte;
      mrPx[idx * 4 + 2] = metalByte;
      mrPx[idx * 4 + 3] = 255;

      const aoByte = Math.round((0.55 + t * 0.45) * 255);
      aoPx[idx * 4] = aoByte;
      aoPx[idx * 4 + 1] = aoByte;
      aoPx[idx * 4 + 2] = aoByte;
      aoPx[idx * 4 + 3] = 255;

      const hByte = Math.round(t * 255);
      heightPx[idx * 4] = hByte;
      heightPx[idx * 4 + 1] = hByte;
      heightPx[idx * 4 + 2] = hByte;
      heightPx[idx * 4 + 3] = 255;
    }
  }

  const albedo = new DataTexture(size, size, albedoPx, {
    colorSpace: 'srgb',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const metallicRoughness = new DataTexture(size, size, mrPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const ao = new DataTexture(size, size, aoPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: true,
  });
  const heightTex = new DataTexture(size, size, heightPx, {
    colorSpace: 'linear',
    wrapS: 'repeat',
    wrapT: 'repeat',
    generateMipmaps: false,
  });
  const normal = generateNormalMapFromHeight(heightTex, preset.normalStrength);
  heightTex.dispose();

  return {
    preset,
    albedo,
    normal,
    metallicRoughness,
    ao,
    dispose() {
      albedo.dispose();
      normal.dispose();
      metallicRoughness.dispose();
      ao.dispose();
    },
  };
}

export interface SurfaceWearOptions {
  scratches?: number; // [0..1]
  dust?: number; // [0..1]
  rust?: number; // [0..1]
  mud?: number; // [0..1]
  moss?: number; // [0..1]
  oil?: number; // [0..1]
  peelingPaint?: number; // [0..1]
  seed?: number;
}

/**
 * Applies procedural scratches, dust, rust oxidation, mud splatter, moss growth, oil grime,
 * and chipped/peeling paint overlays in-place to generated PBR maps.
 */
export function applySurfaceWearOverlay(
  maps: GeneratedPbrMaterialMaps,
  options: SurfaceWearOptions = {},
): GeneratedPbrMaterialMaps {
  const scratchStrength = Math.max(0, Math.min(1, options.scratches ?? 0.35));
  const dustStrength = Math.max(0, Math.min(1, options.dust ?? 0.25));
  const rustStrength = Math.max(0, Math.min(1, options.rust ?? 0));
  const mudStrength = Math.max(0, Math.min(1, options.mud ?? 0));
  const mossStrength = Math.max(0, Math.min(1, options.moss ?? 0));
  const oilStrength = Math.max(0, Math.min(1, options.oil ?? 0));
  const peelStrength = Math.max(0, Math.min(1, options.peelingPaint ?? 0));
  const seed = options.seed ?? 901;
  const w = maps.albedo.width;
  const h = maps.albedo.height;
  const albedoPx = maps.albedo.pixels;
  const mrPx = maps.metallicRoughness.pixels;
  const aoPx = maps.ao.pixels;

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const idx = (y * w + x) * 4;

      const dustNoise = tileableNoise2D(u, v, 6, 6, seed + 13);
      const dustMask = Math.max(0, dustNoise - 0.48) * 1.8 * dustStrength;

      // Localized micro-scuffs via sparse periodic ridges instead of global diagonal sine bands
      const scuffPatch = tileableNoise2D(u, v, 5, 5, seed + 73);
      const ridgeA = 1 - Math.abs(tileableNoise2D(u, v, 24, 6, seed + 51) * 2 - 1);
      const ridgeB = 1 - Math.abs(tileableNoise2D(u, v, 7, 28, seed + 109) * 2 - 1);
      const scratchMask =
        scuffPatch > 0.56 && (ridgeA > 0.94 || ridgeB > 0.945) ? scratchStrength : 0;

      if (dustMask > 0) {
        albedoPx[idx] = Math.min(255, Math.round(albedoPx[idx]! * (1 - dustMask) + 178 * dustMask));
        albedoPx[idx + 1] = Math.min(255, Math.round(albedoPx[idx + 1]! * (1 - dustMask) + 168 * dustMask));
        albedoPx[idx + 2] = Math.min(255, Math.round(albedoPx[idx + 2]! * (1 - dustMask) + 148 * dustMask));
        mrPx[idx + 1] = Math.min(255, Math.round(mrPx[idx + 1]! + (240 - mrPx[idx + 1]!) * dustMask));
      }

      if (rustStrength > 0) {
        const rN = tileableNoise2D(u, v, 8, 8, seed + 149);
        const rMask = Math.max(0, rN - 0.5) * 1.9 * rustStrength;
        if (rMask > 0.02) {
          albedoPx[idx] = Math.min(255, Math.round(albedoPx[idx]! * (1 - rMask) + 134 * rMask));
          albedoPx[idx + 1] = Math.min(255, Math.round(albedoPx[idx + 1]! * (1 - rMask) + 64 * rMask));
          albedoPx[idx + 2] = Math.min(255, Math.round(albedoPx[idx + 2]! * (1 - rMask) + 28 * rMask));
          mrPx[idx + 1] = Math.min(255, Math.round(mrPx[idx + 1]! + (236 - mrPx[idx + 1]!) * rMask));
          mrPx[idx + 2] = Math.max(10, Math.round(mrPx[idx + 2]! * (1 - rMask * 0.75)));
        }
      }

      if (mudStrength > 0) {
        const bottomWeight = Math.max(0, 1 - v * 1.4);
        const mN = tileableNoise2D(u, v, 10, 10, seed + 211);
        const mMask = Math.max(0, (mN * 0.7 + bottomWeight * 0.45) - 0.55) * 2.1 * mudStrength;
        if (mMask > 0.02) {
          albedoPx[idx] = Math.round(albedoPx[idx]! * (1 - mMask) + 74 * mMask);
          albedoPx[idx + 1] = Math.round(albedoPx[idx + 1]! * (1 - mMask) + 56 * mMask);
          albedoPx[idx + 2] = Math.round(albedoPx[idx + 2]! * (1 - mMask) + 38 * mMask);
          mrPx[idx + 1] = Math.round(mrPx[idx + 1]! * (1 - mMask * 0.45) + 92 * (mMask * 0.45));
        }
      }

      if (mossStrength > 0) {
        const msN = tileableNoise2D(u, v, 9, 9, seed + 263);
        const msMask = Math.max(0, msN - 0.52) * 2.0 * mossStrength;
        if (msMask > 0.02) {
          albedoPx[idx] = Math.round(albedoPx[idx]! * (1 - msMask) + 68 * msMask);
          albedoPx[idx + 1] = Math.round(albedoPx[idx + 1]! * (1 - msMask) + 114 * msMask);
          albedoPx[idx + 2] = Math.round(albedoPx[idx + 2]! * (1 - msMask) + 46 * msMask);
          mrPx[idx + 1] = Math.min(255, Math.round(mrPx[idx + 1]! + (242 - mrPx[idx + 1]!) * msMask));
        }
      }

      if (oilStrength > 0) {
        const oN = tileableNoise2D(u, v, 7, 7, seed + 317);
        const oMask = Math.max(0, oN - 0.58) * 2.2 * oilStrength;
        if (oMask > 0.02) {
          albedoPx[idx] = Math.round(albedoPx[idx]! * (1 - oMask * 0.72));
          albedoPx[idx + 1] = Math.round(albedoPx[idx + 1]! * (1 - oMask * 0.7));
          albedoPx[idx + 2] = Math.round(albedoPx[idx + 2]! * (1 - oMask * 0.65));
          mrPx[idx + 1] = Math.max(18, Math.round(mrPx[idx + 1]! * (1 - oMask * 0.75)));
        }
      }

      if (peelStrength > 0) {
        const pN = tileableNoise2D(u, v, 12, 12, seed + 389);
        if (pN > 0.72 - peelStrength * 0.25) {
          albedoPx[idx] = Math.round(albedoPx[idx]! * 0.45 + 95);
          albedoPx[idx + 1] = Math.round(albedoPx[idx + 1]! * 0.45 + 98);
          albedoPx[idx + 2] = Math.round(albedoPx[idx + 2]! * 0.45 + 104);
          mrPx[idx + 1] = Math.max(55, Math.round(mrPx[idx + 1]! * 0.55));
          mrPx[idx + 2] = Math.min(245, Math.round(mrPx[idx + 2]! + 110 * peelStrength));
        }
      }

      if (scratchMask > 0) {
        albedoPx[idx] = Math.min(255, Math.round(albedoPx[idx]! + 48 * scratchMask));
        albedoPx[idx + 1] = Math.min(255, Math.round(albedoPx[idx + 1]! + 48 * scratchMask));
        albedoPx[idx + 2] = Math.min(255, Math.round(albedoPx[idx + 2]! + 48 * scratchMask));
        mrPx[idx + 1] = Math.max(20, Math.round(mrPx[idx + 1]! * (1 - scratchMask * 0.6)));
        aoPx[idx] = Math.max(40, Math.round(aoPx[idx]! * (1 - scratchMask * 0.25)));
        aoPx[idx + 1] = aoPx[idx]!;
        aoPx[idx + 2] = aoPx[idx]!;
      }
    }
  }
  return maps;
}
