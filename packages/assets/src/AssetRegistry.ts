import { EventEmitter } from '@aether3d/core';

export type AssetLoaderFn<T = unknown> = (
  descriptor: AssetDescriptor,
  context: { signal: AbortSignal; dependencies: ReadonlyMap<string, unknown> },
) => Promise<T>;

export type AssetDisposerFn<T = unknown> = (asset: T, descriptor: AssetDescriptor) => void;

export interface AssetDescriptor {
  readonly id: string;
  readonly uri: string;
  readonly type: string;
  readonly version?: number;
  readonly dependencies?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface AssetProgress {
  readonly loaded: number;
  readonly total: number;
  readonly currentId: string;
}

interface CacheEntry {
  descriptor: AssetDescriptor;
  value: unknown;
  refCount: number;
  disposer: AssetDisposerFn | undefined;
}

interface RegistryEvents {
  loaded: [id: string];
  unloaded: [id: string];
}

export class AssetRegistry {
  readonly events = new EventEmitter<RegistryEvents>();
  private readonly descriptors = new Map<string, AssetDescriptor>();
  private readonly loaders = new Map<string, { load: AssetLoaderFn; dispose?: AssetDisposerFn }>();
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private disposed = false;

  registerType<T>(
    type: string,
    load: AssetLoaderFn<T>,
    dispose?: AssetDisposerFn<T>,
  ): this {
    this.assertActive();
    if (!type.trim()) throw new TypeError('Asset type cannot be empty.');
    this.loaders.set(type, {
      load: load as AssetLoaderFn,
      ...(dispose ? { dispose: dispose as AssetDisposerFn } : {}),
    });
    return this;
  }

  register(descriptor: AssetDescriptor): this {
    this.assertActive();
    if (!descriptor.id.trim()) throw new TypeError('Asset id cannot be empty.');
    if (this.descriptors.has(descriptor.id)) {
      throw new Error(`Asset "${descriptor.id}" is already registered.`);
    }
    this.descriptors.set(descriptor.id, {
      ...descriptor,
      version: descriptor.version ?? 1,
      dependencies: [...(descriptor.dependencies ?? [])],
    });
    return this;
  }

  getDescriptor(id: string): AssetDescriptor | undefined {
    return this.descriptors.get(id);
  }

  isLoaded(id: string): boolean {
    return this.cache.has(id);
  }

  getRefCount(id: string): number {
    return this.cache.get(id)?.refCount ?? 0;
  }

  resolveLoadOrder(rootId: string): string[] {
    const order: string[] = [];
    const visiting = new Set<string>();
    const visited = new Set<string>();

    const visit = (id: string, stack: string[]): void => {
      if (visited.has(id)) return;
      if (visiting.has(id)) {
        throw new Error(`Circular asset dependency detected: ${[...stack, id].join(' -> ')}`);
      }
      const desc = this.descriptors.get(id);
      if (!desc) throw new Error(`Unknown asset "${id}".`);
      visiting.add(id);
      for (const depId of desc.dependencies ?? []) {
        visit(depId, [...stack, id]);
      }
      visiting.delete(id);
      visited.add(id);
      order.push(id);
    };

    visit(rootId, []);
    return order;
  }

  async load<T = unknown>(
    id: string,
    options: { signal?: AbortSignal; onProgress?: (progress: AssetProgress) => void } = {},
  ): Promise<T> {
    this.assertActive();
    if (options.signal?.aborted) throw new Error(`Asset load "${id}" was aborted.`);

    const order = this.resolveLoadOrder(id);
    const total = order.length;
    let loadedCount = 0;

    for (const currentId of order) {
      if (options.signal?.aborted) throw new Error(`Asset load "${id}" was aborted.`);
      await this.loadSingle(currentId, options.signal);
      loadedCount++;
      options.onProgress?.({ loaded: loadedCount, total, currentId });
    }

    const entry = this.cache.get(id)!;
    return entry.value as T;
  }

  release(id: string): void {
    const entry = this.cache.get(id);
    if (!entry) return;
    entry.refCount--;
    if (entry.refCount <= 0) {
      this.cache.delete(id);
      entry.disposer?.(entry.value, entry.descriptor);
      this.events.emit('unloaded', id);
      for (const depId of entry.descriptor.dependencies ?? []) {
        this.release(depId);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const [id, entry] of this.cache) {
      entry.disposer?.(entry.value, entry.descriptor);
      this.events.emit('unloaded', id);
    }
    this.cache.clear();
    this.inFlight.clear();
    this.descriptors.clear();
    this.loaders.clear();
  }

  private async loadSingle(id: string, signal?: AbortSignal): Promise<unknown> {
    const cached = this.cache.get(id);
    if (cached) {
      cached.refCount++;
      return cached.value;
    }
    const existingFlight = this.inFlight.get(id);
    if (existingFlight) {
      const value = await existingFlight;
      const entry = this.cache.get(id);
      if (entry) entry.refCount++;
      return value;
    }

    const descriptor = this.descriptors.get(id)!;
    const handler = this.loaders.get(descriptor.type);
    if (!handler) throw new Error(`No loader registered for asset type "${descriptor.type}".`);

    const deps = new Map<string, unknown>();
    for (const depId of descriptor.dependencies ?? []) {
      deps.set(depId, this.cache.get(depId)?.value);
    }

    const controller = new AbortController();
    const onAbort = (): void => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });

    const promise = handler
      .load(descriptor, { signal: controller.signal, dependencies: deps })
      .then((value) => {
        if (this.disposed || controller.signal.aborted) {
          handler.dispose?.(value, descriptor);
          throw new Error(`Asset load "${id}" was aborted.`);
        }
        this.cache.set(id, {
          descriptor,
          value,
          refCount: 1,
          disposer: handler.dispose,
        });
        this.events.emit('loaded', id);
        return value;
      })
      .finally(() => {
        signal?.removeEventListener('abort', onAbort);
        this.inFlight.delete(id);
      });

    this.inFlight.set(id, promise);
    return promise;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This AssetRegistry has been disposed.');
  }
}
