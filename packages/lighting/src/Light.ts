import { Color, Vector3 } from '@aether3d/math';
import { Light } from '@aether3d/scene';

export class PointLight extends Light {
  private rangeValue: number;

  constructor(color: Color | number | string = 0xffffff, intensity = 1, range = 0) {
    super(color, intensity);
    this.rangeValue = validateNonNegative(range, 'Point-light range');
  }

  get range(): number { return this.rangeValue; }
  set range(value: number) { this.rangeValue = validateNonNegative(value, 'Point-light range'); }
}

export class SpotLight extends PointLight {
  readonly localDirection = new Vector3(0, 0, -1);
  private angleValue: number;
  private penumbraValue: number;

  constructor(
    color: Color | number | string = 0xffffff,
    intensity = 1,
    range = 0,
    angle = Math.PI / 3,
    penumbra = 0.15,
  ) {
    super(color, intensity, range);
    this.angleValue = validateAngle(angle);
    this.penumbraValue = validatePenumbra(penumbra);
  }

  get angle(): number { return this.angleValue; }
  set angle(value: number) { this.angleValue = validateAngle(value); }
  get penumbra(): number { return this.penumbraValue; }
  set penumbra(value: number) { this.penumbraValue = validatePenumbra(value); }
}

export class HemisphereLight extends Light {
  readonly groundColor: Color;

  constructor(
    skyColor: Color | number | string = 0xffffff,
    groundColor: Color | number | string = 0x444444,
    intensity = 1,
  ) {
    super(skyColor, intensity);
    this.groundColor = groundColor instanceof Color ? groundColor.clone() : new Color().setHex(groundColor);
  }
}

function validateNonNegative(value: number, name: string): number {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be finite and non-negative.`);
  return value;
}

function validateAngle(value: number): number {
  if (!Number.isFinite(value) || value <= 0 || value > Math.PI / 2) {
    throw new RangeError('Spot-light angle must be greater than zero and at most PI / 2.');
  }
  return value;
}

function validatePenumbra(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError('Spot-light penumbra must be between zero and one.');
  }
  return value;
}
