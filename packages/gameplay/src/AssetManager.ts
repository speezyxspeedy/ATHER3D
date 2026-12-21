export class AssetKey<Asset> {
  declare readonly assetType: Asset;

  constructor(readonly id: string) {
    if (!id.trim()) throw new TypeError('Asset keys require a non-empty id.');
  }
}

export type AssetLoader<Asset> = (signal: AbortSignal) => Promise<Asset>;
export type AssetDisposer<Asset> = (asset: Asset) => void;

interface AssetEntry {
  controller: AbortController;
  promise: Promise<unknown>;
  state: 'loading' | 'loaded';
  references: number;
  asset?: unknown;
  disposeAsset: (asset: unknown) => void;
}

export class AssetManager {
  private readonly entries = new Map<AssetKey<unknown>, AssetEntry>();
  private disposed = false;

  load<Asset>(
    key: AssetKey<Asset>,
    loader: AssetLoader<Asset>,
    disposeAsset: AssetDisposer<Asset> = disposeIfSupported,
  ): Promise<Asset> {
    this.assertActive();
    if (typeof loader !== 'function') throw new TypeError('Asset loader must be a function.');
    const existing = this.entries.get(key);
    if (existing) {
      existing.references++;
      return existing.promise as Promise<Asset>;
    }

    const controller = new AbortController();
    const entry: AssetEntry = {
      controller,
      promise: Promise.resolve(),
      state: 'loading',
      references: 1,
      disposeAsset: (asset) => disposeAsset(asset as Asset),
    };
    entry.promise = Promise.resolve()
      .then(() => loader(controller.signal))
      .then((asset) => {
        if (controller.signal.aborted || this.disposed || !this.entries.has(key)) {
          entry.disposeAsset(asset);
          throw makeAbortError(`Asset "${key.id}" finished loading after it was released.`);
        }
        entry.asset = asset;
        entry.state = 'loaded';
        return asset;
      })
      .catch((error: unknown) => {
        if (this.entries.get(key) === entry) this.entries.delete(key);
        throw error;
      });
    this.entries.set(key, entry);
    return entry.promise as Promise<Asset>;
  }

  get<Asset>(key: AssetKey<Asset>): Asset | undefined {
    const entry = this.entries.get(key);
    return entry?.state === 'loaded' ? entry.asset as Asset : undefined;
  }

  has(key: AssetKey<unknown>): boolean { return this.entries.has(key); }

  release(key: AssetKey<unknown>): boolean {
    const entry = this.entries.get(key);
    if (!entry) return false;
    entry.references--;
    if (entry.references > 0) return true;
    this.entries.delete(key);
    entry.controller.abort();
    if (entry.state === 'loaded') entry.disposeAsset(entry.asset);
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const errors: unknown[] = [];
    for (const [key, entry] of this.entries) {
      this.entries.delete(key);
      entry.controller.abort();
      if (entry.state === 'loaded') {
        try {
          entry.disposeAsset(entry.asset);
        } catch (error) {
          errors.push(error);
        }
      }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'One or more assets failed to dispose.');
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This asset manager has been disposed.');
  }
}

function disposeIfSupported(asset: unknown): void {
  if (typeof asset === 'object' && asset !== null && 'dispose' in asset &&
      typeof asset.dispose === 'function') asset.dispose();
}

function makeAbortError(message: string): Error {
  const error = new Error(message);
  error.name = 'AbortError';
  return error;
}
