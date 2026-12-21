export class Color {
  constructor(public r = 1, public g = 1, public b = 1) {}
  static hex(value: number | string): Color { return new Color().setHex(value); }
  setRGB(r: number, g: number, b: number): this {
    if (![r, g, b].every(Number.isFinite)) throw new TypeError('Color channels must be finite numbers.');
    this.r = r; this.g = g; this.b = b; return this;
  }
  setHex(hex: number | string): this {
    let value: number;
    if (typeof hex === 'string') {
      const normalized = hex.startsWith('#') ? hex.slice(1) : hex;
      if (!/^[\da-fA-F]{3}$|^[\da-fA-F]{6}$/.test(normalized)) {
        throw new TypeError(`Invalid hexadecimal color: ${hex}`);
      }
      const expanded = normalized.length === 3
        ? normalized.split('').map((digit) => digit + digit).join('')
        : normalized;
      value = Number.parseInt(expanded, 16);
    } else {
      value = hex;
    }
    if (!Number.isInteger(value) || value < 0 || value > 0xffffff) {
      throw new RangeError('Color hex value must be an integer from 0 to 0xffffff.');
    }
    return this.setRGB(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
  }
  copy(value: Color): this { return this.setRGB(value.r, value.g, value.b); }
  clone(): Color { return new Color(this.r, this.g, this.b); }
  getHex(): number {
    const r = Math.max(0, Math.min(255, Math.round(this.r * 255)));
    const g = Math.max(0, Math.min(255, Math.round(this.g * 255)));
    const b = Math.max(0, Math.min(255, Math.round(this.b * 255)));
    return (r << 16) | (g << 8) | b;
  }
  lerp(target: Color, alpha: number): this {
    return this.setRGB(
      this.r + (target.r - this.r) * alpha,
      this.g + (target.g - this.g) * alpha,
      this.b + (target.b - this.b) * alpha,
    );
  }
  toArray(target: number[] = []): number[] { target.push(this.r, this.g, this.b); return target; }
}
