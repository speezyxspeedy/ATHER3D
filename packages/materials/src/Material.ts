import { Color } from '@aether3d/math';
import { Texture2D, type TextureSource2D, type TextureUploadSource2D } from '@aether3d/textures';

export type { TextureSource2D, TextureUploadSource2D };

export type MaterialSide = 'front' | 'double';
export type MaterialAlphaMode = 'opaque' | 'mask' | 'blend';

export interface MaterialOptions {
  color?: Color | number | string;
  map?: TextureSource2D | null;
  side?: MaterialSide;
  alphaMode?: MaterialAlphaMode;
  opacity?: number;
  alphaTest?: number;
}

export interface StandardMaterialOptions extends MaterialOptions {
  roughness?: number;
  metalness?: number;
  normalMap?: Texture2D | null;
  metallicRoughnessMap?: Texture2D | null;
  aoMap?: Texture2D | null;
  aoMapIntensity?: number;
  normalScale?: readonly [number, number];
  detailNormalMap?: Texture2D | null;
  detailNormalScale?: number;
  detailNormalStrength?: number;
  specularIntensity?: number;
  heightMap?: Texture2D | null;
  parallaxScale?: number;
  parallaxSteps?: number;
  triplanar?: boolean;
  triplanarScale?: number;
  wetness?: number;
}

export abstract class Material {
  readonly color: Color;
  private mapValue: TextureSource2D | null = null;
  private sideValue: MaterialSide = 'front';
  private alphaModeValue: MaterialAlphaMode = 'opaque';
  private opacityValue = 1;
  private alphaTestValue = 0.5;
  disposed = false;

  protected constructor(options: MaterialOptions | Color | number | string = {}) {
    const config = normalizeOptions(options);
    this.color = config.color instanceof Color ? config.color.clone() : new Color().setHex(config.color ?? 0xffffff);
    this.map = config.map ?? null;
    this.side = config.side ?? 'front';
    this.alphaMode = config.alphaMode ?? 'opaque';
    this.opacity = config.opacity ?? 1;
    this.alphaTest = config.alphaTest ?? 0.5;
  }

  get map(): TextureSource2D | null { return this.mapValue; }
  set map(value: TextureSource2D | null) {
    this.assertActive();
    if (value?.disposed) throw new Error('Cannot assign a disposed texture source to a material.');
    this.mapValue = value;
  }

  get side(): MaterialSide { return this.sideValue; }
  set side(value: MaterialSide) {
    this.assertActive();
    if (value !== 'front' && value !== 'double') throw new TypeError('Material side must be "front" or "double".');
    this.sideValue = value;
  }

  get alphaMode(): MaterialAlphaMode { return this.alphaModeValue; }
  set alphaMode(value: MaterialAlphaMode) {
    this.assertActive();
    if (!['opaque', 'mask', 'blend'].includes(value)) throw new TypeError('Invalid material alpha mode.');
    this.alphaModeValue = value;
  }

  get opacity(): number { return this.opacityValue; }
  set opacity(value: number) {
    this.assertActive();
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError('Material opacity must be between 0 and 1.');
    }
    this.opacityValue = value;
  }

  get alphaTest(): number { return this.alphaTestValue; }
  set alphaTest(value: number) {
    this.assertActive();
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError('Material alpha test must be between 0 and 1.');
    }
    this.alphaTestValue = value;
  }

  setMap(map: TextureSource2D | null): this {
    this.map = map;
    return this;
  }

  dispose(): void {
    this.disposed = true;
  }

  protected assertActive(): void {
    if (this.disposed) throw new Error('This material has been disposed.');
  }
}

export class MeshBasicMaterial extends Material {
  constructor(options: MaterialOptions | Color | number | string = {}) { super(options); }
}

export class MeshLambertMaterial extends Material {
  constructor(options: MaterialOptions | Color | number | string = {}) { super(options); }
}

export class MeshStandardMaterial extends Material {
  readonly roughness: number;
  readonly metalness: number;
  private normalMapValue: Texture2D | null = null;
  private metallicRoughnessMapValue: Texture2D | null = null;
  private aoMapValue: Texture2D | null = null;
  private detailNormalMapValue: Texture2D | null = null;
  private heightMapValue: Texture2D | null = null;
  aoMapIntensity: number;
  readonly normalScale: readonly [number, number];
  detailNormalScale: number;
  detailNormalStrength: number;
  specularIntensity: number;
  parallaxScale: number;
  parallaxSteps: number;
  triplanar: boolean;
  triplanarScale: number;
  wetness: number;

  constructor(options: StandardMaterialOptions | Color | number | string = {}) {
    super(options);
    const config = normalizeOptions(options) as StandardMaterialOptions;
    this.roughness = config.roughness ?? 0.5;
    this.metalness = config.metalness ?? 0;
    this.normalMap = config.normalMap ?? null;
    this.metallicRoughnessMap = config.metallicRoughnessMap ?? null;
    this.aoMap = config.aoMap ?? null;
    this.detailNormalMap = config.detailNormalMap ?? null;
    this.heightMap = config.heightMap ?? null;
    this.aoMapIntensity = config.aoMapIntensity ?? 1;
    const normalScale = config.normalScale ?? [1, 1];
    this.normalScale = Object.freeze([normalScale[0], normalScale[1]] as const);
    this.detailNormalScale = config.detailNormalScale ?? 6;
    this.detailNormalStrength = config.detailNormalStrength ?? 0.6;
    this.specularIntensity = config.specularIntensity ?? 1;
    this.parallaxScale = config.parallaxScale ?? 0.035;
    this.parallaxSteps = config.parallaxSteps ?? 10;
    this.triplanar = config.triplanar ?? false;
    this.triplanarScale = config.triplanarScale ?? 0.25;
    this.wetness = config.wetness ?? 0;
    if (!Number.isFinite(this.normalScale[0]) || !Number.isFinite(this.normalScale[1])) {
      throw new RangeError('Normal-map scale values must be finite.');
    }
    if (!Number.isFinite(this.roughness) || this.roughness < 0 || this.roughness > 1) {
      throw new RangeError('Material roughness must be between 0 and 1.');
    }
    if (!Number.isFinite(this.metalness) || this.metalness < 0 || this.metalness > 1) {
      throw new RangeError('Material metalness must be between 0 and 1.');
    }
    if (!Number.isFinite(this.aoMapIntensity) || this.aoMapIntensity < 0 || this.aoMapIntensity > 1) {
      throw new RangeError('Material aoMapIntensity must be between 0 and 1.');
    }
    if (!Number.isFinite(this.detailNormalScale) || this.detailNormalScale <= 0) {
      throw new RangeError('Material detailNormalScale must be positive.');
    }
    if (!Number.isFinite(this.detailNormalStrength) || this.detailNormalStrength < 0 || this.detailNormalStrength > 2) {
      throw new RangeError('Material detailNormalStrength must be between 0 and 2.');
    }
    if (!Number.isFinite(this.specularIntensity) || this.specularIntensity < 0 || this.specularIntensity > 2) {
      throw new RangeError('Material specularIntensity must be between 0 and 2.');
    }
    if (!Number.isFinite(this.parallaxScale) || this.parallaxScale < 0 || this.parallaxScale > 0.25) {
      throw new RangeError('Material parallaxScale must be between 0 and 0.25.');
    }
    if (!Number.isInteger(this.parallaxSteps) || this.parallaxSteps < 2 || this.parallaxSteps > 24) {
      throw new RangeError('Material parallaxSteps must be an integer between 2 and 24.');
    }
    if (!Number.isFinite(this.triplanarScale) || this.triplanarScale <= 0) {
      throw new RangeError('Material triplanarScale must be positive.');
    }
    if (!Number.isFinite(this.wetness) || this.wetness < 0 || this.wetness > 1) {
      throw new RangeError('Material wetness must be between 0 and 1.');
    }
  }

  get normalMap(): Texture2D | null { return this.normalMapValue; }
  set normalMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed normal map to a material.');
    if (map && map.colorSpace !== 'linear') throw new TypeError('Normal maps must use linear color space.');
    this.normalMapValue = map;
  }

  setNormalMap(map: Texture2D | null): this {
    this.normalMap = map;
    return this;
  }

  get metallicRoughnessMap(): Texture2D | null { return this.metallicRoughnessMapValue; }
  set metallicRoughnessMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed metallic-roughness map to a material.');
    if (map && map.colorSpace !== 'linear') {
      throw new TypeError('Metallic-roughness maps must use linear color space.');
    }
    this.metallicRoughnessMapValue = map;
  }

  setMetallicRoughnessMap(map: Texture2D | null): this {
    this.metallicRoughnessMap = map;
    return this;
  }

  get aoMap(): Texture2D | null { return this.aoMapValue; }
  set aoMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed ambient-occlusion map to a material.');
    if (map && map.colorSpace !== 'linear') {
      throw new TypeError('Ambient-occlusion maps must use linear color space.');
    }
    this.aoMapValue = map;
  }

  setAoMap(map: Texture2D | null): this {
    this.aoMap = map;
    return this;
  }

  get detailNormalMap(): Texture2D | null { return this.detailNormalMapValue; }
  set detailNormalMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed detail normal map to a material.');
    if (map && map.colorSpace !== 'linear') {
      throw new TypeError('Detail normal maps must use linear color space.');
    }
    this.detailNormalMapValue = map;
  }

  setDetailNormalMap(map: Texture2D | null): this {
    this.detailNormalMap = map;
    return this;
  }

  get heightMap(): Texture2D | null { return this.heightMapValue; }
  set heightMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed height map to a material.');
    if (map && map.colorSpace !== 'linear') {
      throw new TypeError('Height maps must use linear color space.');
    }
    this.heightMapValue = map;
  }

  setHeightMap(map: Texture2D | null): this {
    this.heightMap = map;
    return this;
  }
}

export interface PhysicalMaterialOptions extends StandardMaterialOptions {
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  emissive?: Color | number | string;
  emissiveIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: Color | number | string;
  anisotropy?: number;
  subsurface?: number;
  subsurfaceColor?: Color | number | string;
  iridescence?: number;
}

export class MeshPhysicalMaterial extends MeshStandardMaterial {
  clearcoat: number;
  clearcoatRoughness: number;
  transmission: number;
  ior: number;
  thickness: number;
  readonly emissive: Color;
  emissiveIntensity: number;
  sheen: number;
  sheenRoughness: number;
  readonly sheenColor: Color;
  anisotropy: number;
  subsurface: number;
  readonly subsurfaceColor: Color;
  iridescence: number;

  constructor(options: PhysicalMaterialOptions | Color | number | string = {}) {
    super(options);
    const config = normalizeOptions(options) as PhysicalMaterialOptions;
    this.clearcoat = config.clearcoat ?? 0;
    this.clearcoatRoughness = config.clearcoatRoughness ?? 0;
    this.transmission = config.transmission ?? 0;
    this.ior = config.ior ?? 1.5;
    this.thickness = config.thickness ?? 0;
    this.emissive =
      config.emissive instanceof Color
        ? config.emissive.clone()
        : new Color().setHex(config.emissive ?? 0x000000);
    this.emissiveIntensity = config.emissiveIntensity ?? 1;
    this.sheen = config.sheen ?? 0;
    this.sheenRoughness = config.sheenRoughness ?? 0.45;
    this.sheenColor =
      config.sheenColor instanceof Color
        ? config.sheenColor.clone()
        : new Color().setHex(config.sheenColor ?? 0xffffff);
    this.anisotropy = config.anisotropy ?? 0;
    this.subsurface = config.subsurface ?? 0;
    this.subsurfaceColor =
      config.subsurfaceColor instanceof Color
        ? config.subsurfaceColor.clone()
        : new Color().setHex(config.subsurfaceColor ?? 0xff7a66);
    this.iridescence = config.iridescence ?? 0;

    if (!Number.isFinite(this.clearcoat) || this.clearcoat < 0 || this.clearcoat > 1) {
      throw new RangeError('MeshPhysicalMaterial clearcoat must be between 0 and 1.');
    }
    if (!Number.isFinite(this.clearcoatRoughness) || this.clearcoatRoughness < 0 || this.clearcoatRoughness > 1) {
      throw new RangeError('MeshPhysicalMaterial clearcoatRoughness must be between 0 and 1.');
    }
    if (!Number.isFinite(this.transmission) || this.transmission < 0 || this.transmission > 1) {
      throw new RangeError('MeshPhysicalMaterial transmission must be between 0 and 1.');
    }
    if (!Number.isFinite(this.ior) || this.ior < 1 || this.ior > 2.5) {
      throw new RangeError('MeshPhysicalMaterial ior must be between 1.0 and 2.5.');
    }
    if (!Number.isFinite(this.thickness) || this.thickness < 0) {
      throw new RangeError('MeshPhysicalMaterial thickness must be non-negative.');
    }
    if (!Number.isFinite(this.emissiveIntensity) || this.emissiveIntensity < 0) {
      throw new RangeError('MeshPhysicalMaterial emissiveIntensity must be non-negative.');
    }
    if (!Number.isFinite(this.sheen) || this.sheen < 0 || this.sheen > 1) {
      throw new RangeError('MeshPhysicalMaterial sheen must be between 0 and 1.');
    }
    if (!Number.isFinite(this.sheenRoughness) || this.sheenRoughness < 0 || this.sheenRoughness > 1) {
      throw new RangeError('MeshPhysicalMaterial sheenRoughness must be between 0 and 1.');
    }
    if (!Number.isFinite(this.anisotropy) || this.anisotropy < -1 || this.anisotropy > 1) {
      throw new RangeError('MeshPhysicalMaterial anisotropy must be between -1 and 1.');
    }
    if (!Number.isFinite(this.subsurface) || this.subsurface < 0 || this.subsurface > 1) {
      throw new RangeError('MeshPhysicalMaterial subsurface must be between 0 and 1.');
    }
    if (!Number.isFinite(this.iridescence) || this.iridescence < 0 || this.iridescence > 1) {
      throw new RangeError('MeshPhysicalMaterial iridescence must be between 0 and 1.');
    }
  }
}

export type ToonStyleMode = 'cel' | 'hair' | 'skin' | 'eye' | 'cloth' | 'metal' | 'painterly';

export interface ToonMaterialOptions extends MaterialOptions {
  toonStyle?: ToonStyleMode;
  bands?: number;
  rampSoftness?: number;
  shadowThreshold?: number;
  rimColor?: Color | number | string;
  rimPower?: number;
  rimStrength?: number;
  rimThreshold?: number;
  shadowTint?: Color | number | string;
  specularColor?: Color | number | string;
  specularSize?: number;
  specularSoftness?: number;
  hairHighlightShift?: number;
  outlineWidth?: number;
  outlineColor?: Color | number | string;
  normalMap?: Texture2D | null;
  normalScale?: readonly [number, number];
  emissive?: Color | number | string;
  emissiveIntensity?: number;
  subsurface?: number;
  subsurfaceColor?: Color | number | string;
  distanceTintColor?: Color | number | string;
  distanceTintStrength?: number;
  distanceTintRange?: readonly [number, number];
  painterlyBrushStrength?: number;
  warmKeyBias?: number;
}

export class MeshToonMaterial extends Material {
  toonStyle: ToonStyleMode;
  bands: number;
  rampSoftness: number;
  shadowThreshold: number;
  readonly rimColor: Color;
  rimPower: number;
  rimStrength: number;
  rimThreshold: number;
  readonly shadowTint: Color;
  readonly specularColor: Color;
  specularSize: number;
  specularSoftness: number;
  hairHighlightShift: number;
  outlineWidth: number;
  readonly outlineColor: Color;
  private normalMapValue: Texture2D | null = null;
  readonly normalScale: readonly [number, number];
  readonly emissive: Color;
  emissiveIntensity: number;
  subsurface: number;
  readonly subsurfaceColor: Color;
  readonly distanceTintColor: Color;
  distanceTintStrength: number;
  distanceTintRange: readonly [number, number];
  painterlyBrushStrength: number;
  warmKeyBias: number;

  constructor(options: ToonMaterialOptions | Color | number | string = {}) {
    super(options);
    const config = normalizeOptions(options) as ToonMaterialOptions;
    this.toonStyle = config.toonStyle ?? 'cel';
    this.bands = config.bands ?? 3;
    this.rampSoftness = clampRange(config.rampSoftness ?? 0.06, 0, 1);
    this.shadowThreshold = clampRange(config.shadowThreshold ?? 0.5, 0.05, 0.95);
    this.rimColor =
      config.rimColor instanceof Color
        ? config.rimColor.clone()
        : new Color().setHex(config.rimColor ?? 0xffffff);
    this.rimPower = config.rimPower ?? 3;
    this.rimStrength = config.rimStrength ?? 0.35;
    this.rimThreshold = clampRange(config.rimThreshold ?? 0.42, 0, 0.95);
    this.shadowTint =
      config.shadowTint instanceof Color
        ? config.shadowTint.clone()
        : new Color().setHex(config.shadowTint ?? 0x4b5878);
    this.specularColor =
      config.specularColor instanceof Color
        ? config.specularColor.clone()
        : new Color().setHex(config.specularColor ?? 0xffffff);
    this.specularSize = clampRange(config.specularSize ?? 0.2, 0, 1);
    this.specularSoftness = clampRange(config.specularSoftness ?? 0.05, 0, 1);
    this.hairHighlightShift = clampRange(config.hairHighlightShift ?? 0.14, -0.5, 0.5);
    this.outlineWidth = Math.max(0, Math.min(10, config.outlineWidth ?? 0));
    this.outlineColor =
      config.outlineColor instanceof Color
        ? config.outlineColor.clone()
        : new Color().setHex(config.outlineColor ?? 0x1e1824);
    this.normalMap = config.normalMap ?? null;
    const ns = config.normalScale ?? [1, 1];
    this.normalScale = Object.freeze([ns[0], ns[1]] as const);
    this.emissive =
      config.emissive instanceof Color
        ? config.emissive.clone()
        : new Color().setHex(config.emissive ?? 0x000000);
    this.emissiveIntensity = config.emissiveIntensity ?? 1;
    this.subsurface = clampRange(config.subsurface ?? 0, 0, 1);
    this.subsurfaceColor =
      config.subsurfaceColor instanceof Color
        ? config.subsurfaceColor.clone()
        : new Color().setHex(config.subsurfaceColor ?? 0xffb4a2);
    this.distanceTintColor =
      config.distanceTintColor instanceof Color
        ? config.distanceTintColor.clone()
        : new Color().setHex(config.distanceTintColor ?? 0x9ac0e0);
    this.distanceTintStrength = clampRange(config.distanceTintStrength ?? 0, 0, 1);
    const dr = config.distanceTintRange ?? [35, 190];
    this.distanceTintRange = Object.freeze([
      Math.max(1, dr[0]),
      Math.max(dr[0] + 5, dr[1]),
    ] as const);
    this.painterlyBrushStrength = clampRange(
      config.painterlyBrushStrength ?? (this.toonStyle === 'painterly' ? 0.18 : 0),
      0,
      1,
    );
    this.warmKeyBias = clampRange(config.warmKeyBias ?? 0.1, -1, 1);

    if (!Number.isFinite(this.normalScale[0]) || !Number.isFinite(this.normalScale[1])) {
      throw new RangeError('Normal-map scale values must be finite.');
    }
    if (!Number.isFinite(this.emissiveIntensity) || this.emissiveIntensity < 0) {
      throw new RangeError('MeshToonMaterial emissiveIntensity must be non-negative.');
    }
    if (!Number.isInteger(this.bands) || this.bands < 2 || this.bands > 8) {
      throw new RangeError('MeshToonMaterial bands must be an integer between 2 and 8.');
    }
    if (!Number.isFinite(this.rimPower) || this.rimPower <= 0) {
      throw new RangeError('MeshToonMaterial rimPower must be positive.');
    }
    if (!Number.isFinite(this.rimStrength) || this.rimStrength < 0 || this.rimStrength > 2) {
      throw new RangeError('MeshToonMaterial rimStrength must be between 0 and 2.');
    }
  }

  get normalMap(): Texture2D | null { return this.normalMapValue; }
  set normalMap(map: Texture2D | null) {
    this.assertActive();
    if (map?.disposed) throw new Error('Cannot assign a disposed normal map to a material.');
    if (map && map.colorSpace !== 'linear') throw new TypeError('Normal maps must use linear color space.');
    this.normalMapValue = map;
  }

  setNormalMap(map: Texture2D | null): this {
    this.normalMap = map;
    return this;
  }
}

export type ShaderUniformValue = number | readonly number[] | Texture2D | null;

export interface ShaderMaterialOptions extends MaterialOptions {
  vertexShader?: string;
  fragmentShader?: string;
  wgslShader?: string;
  uniforms?: Record<string, { value: ShaderUniformValue }>;
}

export class ShaderMaterial extends Material {
  vertexShader: string;
  fragmentShader: string;
  wgslShader: string;
  readonly uniforms: Record<string, { value: ShaderUniformValue }>;

  constructor(options: ShaderMaterialOptions = {}) {
    super(options);
    this.vertexShader = options.vertexShader ?? '';
    this.fragmentShader = options.fragmentShader ?? '';
    this.wgslShader = options.wgslShader ?? '';
    this.uniforms = {};
    if (options.uniforms) {
      for (const [key, entry] of Object.entries(options.uniforms)) {
        this.uniforms[key] = { value: entry.value };
      }
    }
  }
}

function clampRange(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function normalizeOptions(options: MaterialOptions | Color | number | string): MaterialOptions {
  if (options instanceof Color || typeof options === 'number' || typeof options === 'string') {
    return { color: options };
  }
  return options;
}
