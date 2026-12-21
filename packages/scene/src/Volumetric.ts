import { Color, Vector3 } from '@aether3d/math';
import { SceneNode } from './SceneNode.js';

export type FogVolumeShape = 'global' | 'box' | 'sphere' | 'cylinder';
export type FogVolumeKind = 'fog' | 'mist' | 'smoke' | 'dust' | 'steam' | 'cloud' | 'haze';

export type VolumetricPresetId =
  | 'clear_atmosphere'
  | 'morning_mist'
  | 'golden_sunset'
  | 'heavy_urban_fog'
  | 'industrial_smoke'
  | 'dusty_environment'
  | 'rainy_atmosphere'
  | 'night_fog'
  | 'forest_mist'
  | 'mountain_fog'
  | 'cinematic_atmosphere'
  | 'cinematic_storm';

export interface AtmosphericScatteringSettings {
  enabled: boolean;
  rayleighScale: number;
  mieScale: number;
  mieAnisotropy: number;
  turbidity: number;
  horizonHazeHeight: number;
  horizonHazeDensity: number;
  absorptionTint: [number, number, number];
  coolShadowTint: [number, number, number];
  aerialDesaturation: number;
  multiScatterStrength: number;
  aerialPerspectiveDistance: number;
  sunDiskIntensity: number;
  cloudCoverage: number;
  cloudDensity: number;
  cloudAltitude: number;
  cloudShadowStrength: number;
  cloudSpeed: [number, number];
}

export interface VolumetricLightingSceneSettings {
  enabled: boolean;
  /** When true, forward shaders omit fallback distance fog so VolumetricFogPass owns atmospheric scattering without double-fogging. */
  disableForwardFog: boolean;
  density: number;
  baseHeight: number;
  heightFalloff: number;
  layerDensity: number;
  layerHeight: number;
  anisotropy: number;
  noiseScale: number;
  noiseIntensity: number;
  windVelocity: [number, number, number];
  sunScatterStrength: number;
  pointLightScatterStrength: number;
  spotLightScatterStrength: number;
  volumetricShadows: boolean;
  absorptionCoefficient: number;
  nearClearDistance: number;
  maxDistance: number;
}

export interface FogVolumeOptions {
  shape?: FogVolumeShape;
  kind?: FogVolumeKind;
  size?: Vector3 | readonly [number, number, number];
  density?: number;
  color?: Color | number | string;
  emissionColor?: Color | number | string;
  emissionStrength?: number;
  scatteringAlbedo?: number;
  anisotropy?: number;
  baseHeight?: number;
  heightFalloff?: number;
  edgeFalloff?: number;
  noiseScale?: number;
  noiseIntensity?: number;
  noiseSpeed?: Vector3 | readonly [number, number, number];
  fadeDistance?: number;
  seed?: number;
  enabled?: boolean;
}

/**
 * Scene-graph volumetric medium node supporting global, box, sphere, and cylinder
 * regions for localized fog banks, ground mist, smoke plumes, dust, steam, and clouds.
 */
export class FogVolume extends SceneNode {
  shape: FogVolumeShape;
  kind: FogVolumeKind;
  readonly size: Vector3;
  density: number;
  readonly color: Color;
  readonly emissionColor: Color;
  emissionStrength: number;
  scatteringAlbedo: number;
  anisotropy: number;
  baseHeight: number;
  heightFalloff: number;
  edgeFalloff: number;
  noiseScale: number;
  noiseIntensity: number;
  readonly noiseSpeed: Vector3;
  fadeDistance: number;
  seed: number;
  enabled: boolean;

  constructor(options: FogVolumeOptions = {}) {
    super();
    this.shape = options.shape ?? 'box';
    this.kind = options.kind ?? 'fog';
    if (options.size instanceof Vector3) {
      this.size = options.size.clone();
    } else if (options.size) {
      this.size = new Vector3(options.size[0], options.size[1], options.size[2]);
    } else {
      this.size = new Vector3(8, 3, 8);
    }
    this.density = validateNonNegative(options.density ?? 0.04, 'FogVolume density');
    this.color = options.color instanceof Color
      ? options.color.clone()
      : new Color().setHex(options.color ?? 0xc8d8eb);
    this.emissionColor = options.emissionColor instanceof Color
      ? options.emissionColor.clone()
      : new Color().setHex(options.emissionColor ?? 0x000000);
    this.emissionStrength = validateNonNegative(options.emissionStrength ?? 0, 'FogVolume emissionStrength');
    this.scatteringAlbedo = clampUnit(options.scatteringAlbedo ?? 0.88);
    this.anisotropy = Math.max(-0.9, Math.min(0.95, options.anisotropy ?? 0.62));
    this.baseHeight = options.baseHeight ?? 0;
    this.heightFalloff = validateNonNegative(options.heightFalloff ?? 0.25, 'FogVolume heightFalloff');
    this.edgeFalloff = Math.max(0.05, Math.min(1.0, options.edgeFalloff ?? 0.35));
    this.noiseScale = Math.max(0.005, options.noiseScale ?? 0.16);
    this.noiseIntensity = clampUnit(options.noiseIntensity ?? 0.55);
    if (options.noiseSpeed instanceof Vector3) {
      this.noiseSpeed = options.noiseSpeed.clone();
    } else if (options.noiseSpeed) {
      this.noiseSpeed = new Vector3(options.noiseSpeed[0], options.noiseSpeed[1], options.noiseSpeed[2]);
    } else {
      this.noiseSpeed = new Vector3(0.45, 0.18, 0.25);
    }
    this.fadeDistance = validateNonNegative(options.fadeDistance ?? 0, 'FogVolume fadeDistance');
    this.seed = options.seed ?? 1.0;
    this.enabled = options.enabled ?? true;
  }

  setDensity(density: number): this {
    this.density = validateNonNegative(density, 'FogVolume density');
    return this;
  }

  setColor(color: Color | number | string): this {
    if (color instanceof Color) this.color.copy(color);
    else this.color.setHex(color);
    return this;
  }

  setNoise(scale: number, intensity: number, speed?: readonly [number, number, number]): this {
    this.noiseScale = Math.max(0.005, scale);
    this.noiseIntensity = clampUnit(intensity);
    if (speed) this.noiseSpeed.set(speed[0], speed[1], speed[2]);
    return this;
  }

  cloneVolume(): FogVolume {
    const cloned = new FogVolume({
      shape: this.shape,
      kind: this.kind,
      size: this.size,
      density: this.density,
      color: this.color,
      emissionColor: this.emissionColor,
      emissionStrength: this.emissionStrength,
      scatteringAlbedo: this.scatteringAlbedo,
      anisotropy: this.anisotropy,
      baseHeight: this.baseHeight,
      heightFalloff: this.heightFalloff,
      edgeFalloff: this.edgeFalloff,
      noiseScale: this.noiseScale,
      noiseIntensity: this.noiseIntensity,
      noiseSpeed: this.noiseSpeed,
      fadeDistance: this.fadeDistance,
      seed: this.seed,
      enabled: this.enabled,
    });
    cloned.position.copy(this.position);
    cloned.rotation.copy(this.rotation);
    cloned.scale.copy(this.scale);
    return cloned;
  }
}

export function createDefaultAtmosphereSettings(): AtmosphericScatteringSettings {
  return {
    enabled: true,
    rayleighScale: 1.0,
    mieScale: 1.0,
    mieAnisotropy: 0.76,
    turbidity: 2.1,
    horizonHazeHeight: 14,
    horizonHazeDensity: 0.28,
    absorptionTint: [0.16, 0.28, 0.48],
    coolShadowTint: [0.18, 0.28, 0.46],
    aerialDesaturation: 0.36,
    multiScatterStrength: 0.42,
    aerialPerspectiveDistance: 240,
    sunDiskIntensity: 1.8,
    cloudCoverage: 0.38,
    cloudDensity: 0.55,
    cloudAltitude: 140,
    cloudShadowStrength: 0.28,
    cloudSpeed: [0.65, 0.22],
  };
}

export function createDefaultVolumetricSettings(): VolumetricLightingSceneSettings {
  return {
    enabled: true,
    disableForwardFog: false,
    density: 0,
    baseHeight: 2.0,
    heightFalloff: 0.16,
    layerDensity: 0,
    layerHeight: 1.4,
    anisotropy: 0.64,
    noiseScale: 0.08,
    noiseIntensity: 0.35,
    windVelocity: [0.85, 0.12, 0.35],
    sunScatterStrength: 0.95,
    pointLightScatterStrength: 1.0,
    spotLightScatterStrength: 1.25,
    volumetricShadows: true,
    absorptionCoefficient: 0.14,
    nearClearDistance: 0.45,
    maxDistance: 165,
  };
}

export interface VolumetricPresetSpec {
  readonly id: VolumetricPresetId;
  readonly label: string;
  readonly fogHex: number;
  readonly skyHex: number;
  readonly sunHex: number;
  readonly sunIntensity: number;
  readonly sunDir: readonly [number, number, number];
  readonly ambientHex: number;
  readonly ambientIntensity: number;
  readonly hemiSkyHex: number;
  readonly hemiGroundHex: number;
  readonly density: number;
  readonly baseHeight: number;
  readonly heightFalloff: number;
  readonly layerDensity: number;
  readonly layerHeight: number;
  readonly anisotropy: number;
  readonly noiseScale: number;
  readonly noiseIntensity: number;
  readonly windVelocity: readonly [number, number, number];
  readonly sunScatterStrength: number;
  readonly pointLightScatterStrength: number;
  readonly spotLightScatterStrength: number;
  readonly absorptionCoefficient: number;
  readonly rayleighScale: number;
  readonly mieScale: number;
  readonly turbidity: number;
  readonly cloudCoverage: number;
  readonly cloudDensity: number;
  readonly cloudShadowStrength: number;
}

export const VOLUMETRIC_PRESETS: Record<VolumetricPresetId, VolumetricPresetSpec> = {
  clear_atmosphere: {
    id: 'clear_atmosphere',
    label: 'Clear Atmosphere',
    fogHex: 0xa4c6e6,
    skyHex: 0x7cb0e3,
    sunHex: 0xfff2d8,
    sunIntensity: 3.1,
    sunDir: [24, 42, 22],
    ambientHex: 0xd6e8fb,
    ambientIntensity: 0.22,
    hemiSkyHex: 0x9ecaff,
    hemiGroundHex: 0x353129,
    density: 0.0028,
    baseHeight: 2.0,
    heightFalloff: 0.12,
    layerDensity: 0.0,
    layerHeight: 1.2,
    anisotropy: 0.68,
    noiseScale: 0.05,
    noiseIntensity: 0.18,
    windVelocity: [0.5, 0.05, 0.2],
    sunScatterStrength: 0.72,
    pointLightScatterStrength: 0.65,
    spotLightScatterStrength: 0.9,
    absorptionCoefficient: 0.1,
    rayleighScale: 1.05,
    mieScale: 0.65,
    turbidity: 1.5,
    cloudCoverage: 0.26,
    cloudDensity: 0.35,
    cloudShadowStrength: 0.18,
  },
  morning_mist: {
    id: 'morning_mist',
    label: 'Morning Mist',
    fogHex: 0xe6c8b0,
    skyHex: 0xd19a7e,
    sunHex: 0xffba78,
    sunIntensity: 2.65,
    sunDir: [34, 11, -18],
    ambientHex: 0xf2cfc0,
    ambientIntensity: 0.26,
    hemiSkyHex: 0xffcca6,
    hemiGroundHex: 0x382e29,
    density: 0.011,
    baseHeight: 1.6,
    heightFalloff: 0.24,
    layerDensity: 0.032,
    layerHeight: 1.9,
    anisotropy: 0.76,
    noiseScale: 0.09,
    noiseIntensity: 0.52,
    windVelocity: [0.7, 0.08, 0.35],
    sunScatterStrength: 1.45,
    pointLightScatterStrength: 1.05,
    spotLightScatterStrength: 1.35,
    absorptionCoefficient: 0.14,
    rayleighScale: 1.25,
    mieScale: 1.45,
    turbidity: 3.1,
    cloudCoverage: 0.35,
    cloudDensity: 0.45,
    cloudShadowStrength: 0.24,
  },
  heavy_urban_fog: {
    id: 'heavy_urban_fog',
    label: 'Heavy Urban Fog',
    fogHex: 0x9aa9b8,
    skyHex: 0x8292a2,
    sunHex: 0xdbe3eb,
    sunIntensity: 1.85,
    sunDir: [18, 28, 16],
    ambientHex: 0xaab9c7,
    ambientIntensity: 0.34,
    hemiSkyHex: 0x9cb0c2,
    hemiGroundHex: 0x31343a,
    density: 0.026,
    baseHeight: 5.5,
    heightFalloff: 0.09,
    layerDensity: 0.022,
    layerHeight: 2.2,
    anisotropy: 0.62,
    noiseScale: 0.075,
    noiseIntensity: 0.42,
    windVelocity: [0.6, 0.04, 0.25],
    sunScatterStrength: 1.15,
    pointLightScatterStrength: 1.45,
    spotLightScatterStrength: 1.65,
    absorptionCoefficient: 0.22,
    rayleighScale: 0.65,
    mieScale: 1.6,
    turbidity: 4.5,
    cloudCoverage: 0.72,
    cloudDensity: 0.78,
    cloudShadowStrength: 0.36,
  },
  industrial_smoke: {
    id: 'industrial_smoke',
    label: 'Industrial Smoke',
    fogHex: 0x7b786c,
    skyHex: 0x5c5b52,
    sunHex: 0xffc688,
    sunIntensity: 2.15,
    sunDir: [-24, 18, 20],
    ambientHex: 0x948c7a,
    ambientIntensity: 0.3,
    hemiSkyHex: 0x8d8777,
    hemiGroundHex: 0x26231e,
    density: 0.02,
    baseHeight: 4.2,
    heightFalloff: 0.14,
    layerDensity: 0.036,
    layerHeight: 2.6,
    anisotropy: 0.56,
    noiseScale: 0.14,
    noiseIntensity: 0.68,
    windVelocity: [1.35, 0.28, 0.55],
    sunScatterStrength: 1.25,
    pointLightScatterStrength: 1.55,
    spotLightScatterStrength: 1.85,
    absorptionCoefficient: 0.32,
    rayleighScale: 0.55,
    mieScale: 1.8,
    turbidity: 5.2,
    cloudCoverage: 0.68,
    cloudDensity: 0.85,
    cloudShadowStrength: 0.42,
  },
  dusty_environment: {
    id: 'dusty_environment',
    label: 'Dusty Environment',
    fogHex: 0xc9a97c,
    skyHex: 0xb79060,
    sunHex: 0xffd592,
    sunIntensity: 2.85,
    sunDir: [-28, 22, -16],
    ambientHex: 0xd9b88c,
    ambientIntensity: 0.28,
    hemiSkyHex: 0xd8b484,
    hemiGroundHex: 0x453521,
    density: 0.015,
    baseHeight: 3.4,
    heightFalloff: 0.16,
    layerDensity: 0.024,
    layerHeight: 1.8,
    anisotropy: 0.72,
    noiseScale: 0.11,
    noiseIntensity: 0.58,
    windVelocity: [2.1, 0.12, -0.75],
    sunScatterStrength: 1.4,
    pointLightScatterStrength: 1.2,
    spotLightScatterStrength: 1.5,
    absorptionCoefficient: 0.2,
    rayleighScale: 0.7,
    mieScale: 1.9,
    turbidity: 4.8,
    cloudCoverage: 0.28,
    cloudDensity: 0.35,
    cloudShadowStrength: 0.2,
  },
  rainy_atmosphere: {
    id: 'rainy_atmosphere',
    label: 'Rainy Atmosphere',
    fogHex: 0x62778d,
    skyHex: 0x495c70,
    sunHex: 0xbdd0e4,
    sunIntensity: 1.45,
    sunDir: [16, 32, 18],
    ambientHex: 0x7b93ab,
    ambientIntensity: 0.32,
    hemiSkyHex: 0x7892ad,
    hemiGroundHex: 0x1e252e,
    density: 0.016,
    baseHeight: 4.5,
    heightFalloff: 0.1,
    layerDensity: 0.015,
    layerHeight: 1.6,
    anisotropy: 0.66,
    noiseScale: 0.095,
    noiseIntensity: 0.48,
    windVelocity: [1.8, -0.1, 0.85],
    sunScatterStrength: 0.9,
    pointLightScatterStrength: 1.35,
    spotLightScatterStrength: 1.7,
    absorptionCoefficient: 0.24,
    rayleighScale: 0.75,
    mieScale: 1.4,
    turbidity: 3.6,
    cloudCoverage: 0.86,
    cloudDensity: 0.9,
    cloudShadowStrength: 0.48,
  },
  night_fog: {
    id: 'night_fog',
    label: 'Night Fog',
    fogHex: 0x13203b,
    skyHex: 0x0a1326,
    sunHex: 0x86adff,
    sunIntensity: 0.92,
    sunDir: [-18, 30, -16],
    ambientHex: 0x2a406e,
    ambientIntensity: 0.28,
    hemiSkyHex: 0x35548f,
    hemiGroundHex: 0x0a0f18,
    density: 0.022,
    baseHeight: 4.0,
    heightFalloff: 0.13,
    layerDensity: 0.028,
    layerHeight: 1.8,
    anisotropy: 0.6,
    noiseScale: 0.09,
    noiseIntensity: 0.48,
    windVelocity: [0.55, 0.04, 0.22],
    sunScatterStrength: 0.75,
    pointLightScatterStrength: 1.95,
    spotLightScatterStrength: 2.35,
    absorptionCoefficient: 0.18,
    rayleighScale: 0.55,
    mieScale: 1.25,
    turbidity: 2.6,
    cloudCoverage: 0.44,
    cloudDensity: 0.55,
    cloudShadowStrength: 0.22,
  },
  forest_mist: {
    id: 'forest_mist',
    label: 'Forest Mist',
    fogHex: 0x8db29d,
    skyHex: 0x7da497,
    sunHex: 0xffe4aa,
    sunIntensity: 2.75,
    sunDir: [26, 20, -14],
    ambientHex: 0x8bb09e,
    ambientIntensity: 0.26,
    hemiSkyHex: 0x9ec7b5,
    hemiGroundHex: 0x222c1d,
    density: 0.013,
    baseHeight: 2.2,
    heightFalloff: 0.22,
    layerDensity: 0.03,
    layerHeight: 1.7,
    anisotropy: 0.78,
    noiseScale: 0.12,
    noiseIntensity: 0.62,
    windVelocity: [0.42, 0.06, 0.3],
    sunScatterStrength: 1.55,
    pointLightScatterStrength: 1.1,
    spotLightScatterStrength: 1.4,
    absorptionCoefficient: 0.15,
    rayleighScale: 0.95,
    mieScale: 1.5,
    turbidity: 2.9,
    cloudCoverage: 0.42,
    cloudDensity: 0.52,
    cloudShadowStrength: 0.32,
  },
  mountain_fog: {
    id: 'mountain_fog',
    label: 'Mountain Fog',
    fogHex: 0xb7cbe0,
    skyHex: 0x6ea0db,
    sunHex: 0xfff0d0,
    sunIntensity: 3.15,
    sunDir: [28, 34, -22],
    ambientHex: 0xb6cee6,
    ambientIntensity: 0.25,
    hemiSkyHex: 0x9ec4f0,
    hemiGroundHex: 0x2c343d,
    density: 0.0085,
    baseHeight: 4.5,
    heightFalloff: 0.11,
    layerDensity: 0.025,
    layerHeight: 2.4,
    anisotropy: 0.7,
    noiseScale: 0.055,
    noiseIntensity: 0.56,
    windVelocity: [1.4, 0.06, 0.45],
    sunScatterStrength: 1.2,
    pointLightScatterStrength: 0.95,
    spotLightScatterStrength: 1.15,
    absorptionCoefficient: 0.11,
    rayleighScale: 1.35,
    mieScale: 1.1,
    turbidity: 1.9,
    cloudCoverage: 0.52,
    cloudDensity: 0.62,
    cloudShadowStrength: 0.34,
  },
  cinematic_atmosphere: {
    id: 'cinematic_atmosphere',
    label: 'Cinematic Atmosphere',
    fogHex: 0xd0a988,
    skyHex: 0x8ca4c4,
    sunHex: 0xffc67d,
    sunIntensity: 3.05,
    sunDir: [-28, 16, -22],
    ambientHex: 0xc2cfe3,
    ambientIntensity: 0.22,
    hemiSkyHex: 0xd6bfa8,
    hemiGroundHex: 0x282321,
    density: 0.0095,
    baseHeight: 2.6,
    heightFalloff: 0.17,
    layerDensity: 0.018,
    layerHeight: 1.5,
    anisotropy: 0.79,
    noiseScale: 0.085,
    noiseIntensity: 0.46,
    windVelocity: [0.9, 0.1, 0.4],
    sunScatterStrength: 1.65,
    pointLightScatterStrength: 1.3,
    spotLightScatterStrength: 1.75,
    absorptionCoefficient: 0.14,
    rayleighScale: 1.2,
    mieScale: 1.55,
    turbidity: 2.8,
    cloudCoverage: 0.46,
    cloudDensity: 0.6,
    cloudShadowStrength: 0.36,
  },
  golden_sunset: {
    id: 'golden_sunset',
    label: 'Golden Sunset',
    fogHex: 0xd99b72,
    skyHex: 0x9b7088,
    sunHex: 0xff9b4a,
    sunIntensity: 3.15,
    sunDir: [-42, 7.5, -28],
    ambientHex: 0x8e9bb8,
    ambientIntensity: 0.24,
    hemiSkyHex: 0xd9a189,
    hemiGroundHex: 0x242836,
    density: 0.0105,
    baseHeight: 2.8,
    heightFalloff: 0.14,
    layerDensity: 0.022,
    layerHeight: 1.8,
    anisotropy: 0.82,
    noiseScale: 0.08,
    noiseIntensity: 0.44,
    windVelocity: [0.85, 0.08, 0.35],
    sunScatterStrength: 1.85,
    pointLightScatterStrength: 1.35,
    spotLightScatterStrength: 1.75,
    absorptionCoefficient: 0.14,
    rayleighScale: 1.38,
    mieScale: 1.85,
    turbidity: 3.8,
    cloudCoverage: 0.54,
    cloudDensity: 0.58,
    cloudShadowStrength: 0.38,
  },
  cinematic_storm: {
    id: 'cinematic_storm',
    label: 'Cinematic Storm',
    fogHex: 0x4b5c70,
    skyHex: 0x283647,
    sunHex: 0xaec6e6,
    sunIntensity: 1.25,
    sunDir: [18, 22, -24],
    ambientHex: 0x5c728f,
    ambientIntensity: 0.3,
    hemiSkyHex: 0x627894,
    hemiGroundHex: 0x161b24,
    density: 0.021,
    baseHeight: 4.8,
    heightFalloff: 0.11,
    layerDensity: 0.024,
    layerHeight: 2.0,
    anisotropy: 0.66,
    noiseScale: 0.11,
    noiseIntensity: 0.62,
    windVelocity: [2.4, -0.15, 1.1],
    sunScatterStrength: 1.1,
    pointLightScatterStrength: 1.75,
    spotLightScatterStrength: 2.15,
    absorptionCoefficient: 0.24,
    rayleighScale: 0.75,
    mieScale: 1.65,
    turbidity: 4.6,
    cloudCoverage: 0.9,
    cloudDensity: 0.92,
    cloudShadowStrength: 0.52,
  },
};

function validateNonNegative(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be finite and non-negative.`);
  }
  return value;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}
