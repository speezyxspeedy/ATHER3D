import { Color, clamp } from '@aether3d/math';
import type { GeneratedPbrMaterialMaps } from '@aether3d/textures';
import {
  MeshPhysicalMaterial,
  MeshToonMaterial,
  type Material,
  type ToonStyleMode,
} from './Material.js';

export type MaterialLayerBlendRule = 'height' | 'slope' | 'curvature' | 'uniform';

export interface MaterialLayerDefinition {
  readonly id: string;
  readonly label: string;
  readonly colorHex: number;
  readonly roughness: number;
  readonly metalness: number;
  readonly weight: number; // [0..1]
  readonly blendRule: MaterialLayerBlendRule;
  readonly contrast?: number;
}

export interface MaterialInstanceOverrides {
  colorHex?: number;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  outlineWidth?: number;
  bands?: number;
  toonStyle?: ToonStyleMode;
}

export interface CalibrationPreviewRigSpec {
  readonly exposure: number;
  readonly neutralGreyHex: number;
  readonly chromeRoughness: number;
  readonly dielectricRoughness: number;
  readonly keyLightIntensity: number;
  readonly rimLightIntensity: number;
}

export const DEFAULT_CALIBRATION_PREVIEW_SPEC: CalibrationPreviewRigSpec = {
  exposure: 1.0,
  neutralGreyHex: 0x808080,
  chromeRoughness: 0.05,
  dielectricRoughness: 0.42,
  keyLightIntensity: 2.8,
  rimLightIntensity: 1.6,
};

/**
 * Stackable artist-friendly material composer blending PBR or stylized layers
 * cleanly without manual GLSL shader authoring.
 */
export class LayeredMaterialComposer {
  readonly layers: MaterialLayerDefinition[] = [];
  baseColorHex = 0x9aa2ad;
  baseRoughness = 0.58;
  baseMetalness = 0.08;
  clearcoat = 0;

  constructor(options?: { baseColorHex?: number; baseRoughness?: number; baseMetalness?: number; clearcoat?: number }) {
    if (options?.baseColorHex !== undefined) this.baseColorHex = options.baseColorHex;
    if (options?.baseRoughness !== undefined) this.baseRoughness = clamp(options.baseRoughness, 0, 1);
    if (options?.baseMetalness !== undefined) this.baseMetalness = clamp(options.baseMetalness, 0, 1);
    if (options?.clearcoat !== undefined) this.clearcoat = clamp(options.clearcoat, 0, 1);
  }

  addLayer(layer: MaterialLayerDefinition): this {
    this.layers.push({ ...layer, weight: clamp(layer.weight, 0, 1) });
    return this;
  }

  removeLayer(id: string): boolean {
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx === -1) return false;
    this.layers.splice(idx, 1);
    return true;
  }

  evaluateSummary(): { color: Color; roughness: number; metalness: number } {
    const out = new Color().setHex(this.baseColorHex);
    const layerColor = new Color();
    let rough = this.baseRoughness;
    let metal = this.baseMetalness;

    for (const l of this.layers) {
      const w = clamp(l.weight, 0, 1);
      layerColor.setHex(l.colorHex);
      out.lerp(layerColor, w);
      rough = rough * (1 - w) + clamp(l.roughness, 0, 1) * w;
      metal = metal * (1 - w) + clamp(l.metalness, 0, 1) * w;
    }
    return { color: out, roughness: clamp(rough, 0, 1), metalness: clamp(metal, 0, 1) };
  }

  buildPhysicalMaterial(maps?: GeneratedPbrMaterialMaps): MeshPhysicalMaterial {
    const summary = this.evaluateSummary();
    return new MeshPhysicalMaterial({
      color: summary.color,
      roughness: summary.roughness,
      metalness: summary.metalness,
      clearcoat: this.clearcoat,
      ...(maps
        ? {
            map: maps.albedo,
            normalMap: maps.normal,
            metallicRoughnessMap: maps.metallicRoughness,
            aoMap: maps.ao,
          }
        : {}),
    });
  }

  buildToonMaterial(bands = 3, outlineWidth = 1.4): MeshToonMaterial {
    const summary = this.evaluateSummary();
    return new MeshToonMaterial({
      color: summary.color,
      toonStyle: summary.metalness > 0.55 ? 'metal' : 'painterly',
      bands,
      outlineWidth,
    });
  }
}

interface ManagedPresetRecord {
  readonly id: string;
  base: MaterialInstanceOverrides;
  readonly instances: Array<{
    material: Material;
    overrides: MaterialInstanceOverrides;
  }>;
}

/**
 * Manages parent material presets and derived MaterialInstances with override tracking
 * and safe live propagation of un-overridden parent property updates.
 */
export class MaterialInstanceManager {
  private readonly presets = new Map<string, ManagedPresetRecord>();

  definePreset(id: string, base: MaterialInstanceOverrides): this {
    if (!id.trim()) throw new TypeError('Preset id cannot be empty.');
    this.presets.set(id, { id, base: { ...base }, instances: [] });
    return this;
  }

  createInstance(presetId: string, overrides: MaterialInstanceOverrides = {}): MeshPhysicalMaterial | MeshToonMaterial {
    const rec = this.presets.get(presetId);
    if (!rec) throw new Error(`Unknown material preset "${presetId}".`);
    const merged: MaterialInstanceOverrides = { ...rec.base, ...overrides };
    const mat: MeshPhysicalMaterial | MeshToonMaterial =
      merged.toonStyle !== undefined || merged.bands !== undefined || merged.outlineWidth !== undefined
        ? new MeshToonMaterial({
            color: merged.colorHex ?? 0xffffff,
            opacity: merged.opacity ?? 1,
            toonStyle: merged.toonStyle ?? 'cel',
            bands: merged.bands ?? 3,
            outlineWidth: merged.outlineWidth ?? 1.2,
          })
        : new MeshPhysicalMaterial({
            color: merged.colorHex ?? 0xffffff,
            roughness: merged.roughness ?? 0.5,
            metalness: merged.metalness ?? 0,
            opacity: merged.opacity ?? 1,
          });
    rec.instances.push({ material: mat, overrides: { ...overrides } });
    return mat;
  }

  updatePreset(presetId: string, patch: Partial<MaterialInstanceOverrides>): number {
    const rec = this.presets.get(presetId);
    if (!rec) throw new Error(`Unknown material preset "${presetId}".`);
    rec.base = { ...rec.base, ...patch };
    let updated = 0;

    for (const entry of rec.instances) {
      if (entry.material.disposed) continue;
      if (patch.colorHex !== undefined && entry.overrides.colorHex === undefined) {
        entry.material.color.setHex(patch.colorHex);
      }
      if (patch.opacity !== undefined && entry.overrides.opacity === undefined) {
        entry.material.opacity = patch.opacity;
      }
      if (entry.material instanceof MeshToonMaterial) {
        if (patch.bands !== undefined && entry.overrides.bands === undefined) {
          entry.material.bands = patch.bands;
        }
        if (patch.outlineWidth !== undefined && entry.overrides.outlineWidth === undefined) {
          entry.material.outlineWidth = patch.outlineWidth;
        }
        if (patch.toonStyle !== undefined && entry.overrides.toonStyle === undefined) {
          entry.material.toonStyle = patch.toonStyle;
        }
      }
      updated++;
    }
    return updated;
  }
}
