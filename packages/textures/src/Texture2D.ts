export type TextureColorSpace = 'linear' | 'srgb';
export type TextureFilter = 'nearest' | 'linear';
export type TextureWrap = 'clamp' | 'repeat' | 'mirror';

export interface TextureSource2D {
  readonly sourceType: 'pixels' | 'render-target';
  readonly width: number;
  readonly height: number;
  readonly disposed: boolean;
}

export type TexturePixelArray = Uint8Array | Float32Array;

export interface TextureUploadSource2D extends TextureSource2D {
  readonly sourceType: 'pixels';
  readonly dataType: 'uint8' | 'float32';
  readonly colorSpace: TextureColorSpace;
  readonly minFilter: TextureFilter;
  readonly magFilter: TextureFilter;
  readonly wrapS: TextureWrap;
  readonly wrapT: TextureWrap;
  readonly generateMipmaps: boolean;
  readonly anisotropy: number;
  readonly mipLevels?: readonly TexturePixelArray[] | undefined;
  readonly version: number;
  readonly pixels: TexturePixelArray;
  onDispose(listener: () => void): () => void;
}

export interface Texture2DOptions {
  colorSpace?: TextureColorSpace;
  minFilter?: TextureFilter;
  magFilter?: TextureFilter;
  wrapS?: TextureWrap;
  wrapT?: TextureWrap;
  generateMipmaps?: boolean;
  anisotropy?: number;
  mipLevels?: readonly TexturePixelArray[] | undefined;
}

export class Texture2D<T extends TexturePixelArray = Uint8Array> implements TextureUploadSource2D {
  readonly sourceType = 'pixels' as const;
  private pixelsValue: TexturePixelArray;
  private mipLevelsValue: readonly TexturePixelArray[] | undefined;
  private versionValue = 0;
  private readonly disposeListeners = new Set<() => void>();
  disposed = false;
  readonly dataType: 'uint8' | 'float32';
  readonly colorSpace: TextureColorSpace;
  readonly minFilter: TextureFilter;
  readonly magFilter: TextureFilter;
  readonly wrapS: TextureWrap;
  readonly wrapT: TextureWrap;
  readonly generateMipmaps: boolean;
  readonly anisotropy: number;

  constructor(
    readonly width: number,
    readonly height: number,
    pixels: T,
    options: Texture2DOptions = {},
  ) {
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
      throw new RangeError('Texture dimensions must be positive integers.');
    }
    this.validatePixels(pixels);
    this.pixelsValue = pixels.slice();
    this.dataType = pixels instanceof Float32Array ? 'float32' : 'uint8';
    this.colorSpace = options.colorSpace ?? 'srgb';
    this.minFilter = options.minFilter ?? 'linear';
    this.magFilter = options.magFilter ?? 'linear';
    this.wrapS = options.wrapS ?? 'clamp';
    this.wrapT = options.wrapT ?? 'clamp';
    this.generateMipmaps = options.generateMipmaps ?? false;
    this.anisotropy = options.anisotropy ?? (this.generateMipmaps && this.minFilter === 'linear' ? 8 : 1);
    this.mipLevelsValue = options.mipLevels ? options.mipLevels.map((lvl) => lvl.slice()) : undefined;
    this.assertOptions();
  }

  get mipLevels(): readonly TexturePixelArray[] | undefined {
    this.assertActive();
    return this.mipLevelsValue;
  }

  get pixels(): T {
    this.assertActive();
    return this.pixelsValue as T;
  }

  get version(): number { return this.versionValue; }

  update(pixels: T): this {
    this.assertActive();
    this.validatePixels(pixels, this.dataType);
    this.pixelsValue = pixels.slice();
    this.versionValue++;
    return this;
  }

  markNeedsUpdate(): this {
    this.assertActive();
    this.versionValue++;
    return this;
  }

  onDispose(listener: () => void): () => void {
    this.assertActive();
    this.disposeListeners.add(listener);
    return () => this.disposeListeners.delete(listener);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.versionValue++;
    for (const listener of [...this.disposeListeners]) listener();
    this.disposeListeners.clear();
    this.pixelsValue = new Uint8Array();
  }

  private validatePixels(pixels: TexturePixelArray, expectedType?: 'uint8' | 'float32'): void {
    if (!(pixels instanceof Uint8Array) && !(pixels instanceof Float32Array)) {
      throw new TypeError('Texture pixel data must be Uint8Array or Float32Array.');
    }
    if (pixels.length !== this.width * this.height * 4) {
      const unit = pixels instanceof Uint8Array ? 'bytes' : 'elements';
      throw new RangeError(`RGBA texture data must contain exactly ${this.width * this.height * 4} ${unit}.`);
    }
    if (expectedType && (pixels instanceof Float32Array) !== (expectedType === 'float32')) {
      throw new TypeError('Updated texture data must use the same element type as the original data.');
    }
    if (pixels instanceof Float32Array) {
      for (const value of pixels) {
        if (!Number.isFinite(value)) throw new RangeError('Float texture data must contain only finite values.');
      }
    }
  }

  private assertOptions(): void {
    if (!['linear', 'srgb'].includes(this.colorSpace) ||
        !['nearest', 'linear'].includes(this.minFilter) ||
        !['nearest', 'linear'].includes(this.magFilter) ||
        !['clamp', 'repeat', 'mirror'].includes(this.wrapS) ||
        !['clamp', 'repeat', 'mirror'].includes(this.wrapT) ||
        typeof this.generateMipmaps !== 'boolean' ||
        !Number.isFinite(this.anisotropy) ||
        this.anisotropy < 1 ||
        this.anisotropy > 16) {
      throw new TypeError('Invalid texture sampling options.');
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This texture has been disposed.');
  }
}

export class DataTexture extends Texture2D<Uint8Array> {
  constructor(width: number, height: number, pixels: Uint8Array, options: Texture2DOptions = {}) {
    if (!(pixels instanceof Uint8Array)) throw new TypeError('DataTexture requires Uint8Array pixel data.');
    super(width, height, pixels, options);
  }
}

export class FloatDataTexture extends Texture2D<Float32Array> {
  constructor(width: number, height: number, pixels: Float32Array, options: Texture2DOptions = {}) {
    if (options.colorSpace !== undefined && options.colorSpace !== 'linear') {
      throw new TypeError('Floating-point textures must use linear color space.');
    }
    super(width, height, pixels, { ...options, colorSpace: 'linear' });
  }
}
