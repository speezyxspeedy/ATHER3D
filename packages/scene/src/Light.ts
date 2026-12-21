import { Color, Vector3 } from '@aether3d/math';
import { SceneNode } from './SceneNode.js';

export abstract class Light extends SceneNode {
  readonly color: Color;
  private intensityValue: number;

  constructor(color: Color | number | string = 0xffffff, intensity = 1) {
    super();
    this.color = color instanceof Color ? color.clone() : new Color().setHex(color);
    this.intensityValue = validateNonNegative(intensity, 'Light intensity');
  }

  get intensity(): number { return this.intensityValue; }
  set intensity(value: number) { this.intensityValue = validateNonNegative(value, 'Light intensity'); }
}

export class AmbientLight extends Light {}

export class DirectionalLight extends Light {
  readonly localDirection = new Vector3(0, 0, -1);
  castShadow = false;
  private shadowSettings: Readonly<DirectionalShadowSettings> = Object.freeze({
    resolution: 1024,
    size: 16,
    cascades: 1,
    near: 0.1,
    far: 100,
    bias: 0.0015,
  });

  get shadow(): Readonly<DirectionalShadowSettings> { return this.shadowSettings; }

  setShadow(settings: Partial<DirectionalShadowSettings>): this {
    const next = { ...this.shadowSettings, ...settings };
    if (!Number.isInteger(next.resolution) || next.resolution < 16 ||
        !Number.isFinite(next.size) || next.size <= 0 ||
        !Number.isInteger(next.cascades) || next.cascades < 1 || next.cascades > 4 ||
        !Number.isFinite(next.near) || next.near <= 0 ||
        !Number.isFinite(next.far) || next.far <= next.near ||
        !Number.isFinite(next.bias) || next.bias < 0) {
      throw new RangeError('Directional shadow resolution, camera bounds, and bias are invalid.');
    }
    this.shadowSettings = Object.freeze(next);
    return this;
  }
}

export interface DirectionalShadowSettings {
  resolution: number;
  size: number;
  cascades: number;
  near: number;
  far: number;
  bias: number;
}

function validateNonNegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be finite and non-negative.`);
  return value;
}
