import type { TextureSource2D } from '@aether3d/textures';

export type RenderTargetFormat = 'rgba8' | 'rgba16f';

export interface RenderTarget2DOptions {
  colorBuffer?: boolean;
  depthBuffer?: boolean;
  format?: RenderTargetFormat;
  samples?: number;
}

export class RenderTarget2D implements TextureSource2D {
  readonly sourceType = 'render-target' as const;
  readonly colorBuffer: boolean;
  readonly depthBuffer: boolean;
  readonly format: RenderTargetFormat;
  readonly samples: number;
  disposed = false;
  private readonly disposeListeners = new Set<() => void>();

  constructor(
    readonly width: number,
    readonly height: number,
    options: RenderTarget2DOptions = {},
  ) {
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
      throw new RangeError('Render target dimensions must be positive integers.');
    }
    this.colorBuffer = options.colorBuffer ?? true;
    this.depthBuffer = options.depthBuffer ?? true;
    this.format = options.format ?? 'rgba8';
    const reqSamples = options.samples ?? 1;
    if (!Number.isInteger(reqSamples) || reqSamples < 1 || reqSamples > 16) {
      throw new RangeError('Render target samples must be an integer between 1 and 16.');
    }
    this.samples = reqSamples;
    if (typeof this.colorBuffer !== 'boolean' || typeof this.depthBuffer !== 'boolean') {
      throw new TypeError('Render target attachment options must be booleans.');
    }
    if (this.format !== 'rgba8' && this.format !== 'rgba16f') {
      throw new TypeError('Render target format must be "rgba8" or "rgba16f".');
    }
    if (!this.colorBuffer && !this.depthBuffer) throw new RangeError('A render target must have at least one attachment.');
  }

  onDispose(listener: () => void): () => void {
    if (this.disposed) throw new Error('This render target has been disposed.');
    this.disposeListeners.add(listener);
    return () => this.disposeListeners.delete(listener);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const listener of [...this.disposeListeners]) listener();
    this.disposeListeners.clear();
  }
}
