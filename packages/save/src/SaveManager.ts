import { EventEmitter } from '@aether3d/core';

export interface SaveStorageBackend {
  write(slot: string, payload: string): Promise<void>;
  read(slot: string): Promise<string | null>;
  remove(slot: string): Promise<boolean>;
  listSlots(): Promise<string[]>;
}

export class MemorySaveStorage implements SaveStorageBackend {
  private readonly entries = new Map<string, string>();

  async write(slot: string, payload: string): Promise<void> {
    this.entries.set(slot, payload);
  }

  async read(slot: string): Promise<string | null> {
    return this.entries.get(slot) ?? null;
  }

  async remove(slot: string): Promise<boolean> {
    return this.entries.delete(slot);
  }

  async listSlots(): Promise<string[]> {
    return [...this.entries.keys()];
  }
}

export class LocalStorageSaveStorage implements SaveStorageBackend {
  constructor(private readonly prefix = 'aether3d:save:') {}

  async write(slot: string, payload: string): Promise<void> {
    if (typeof localStorage === 'undefined') throw new Error('localStorage is unavailable.');
    localStorage.setItem(this.prefix + slot, payload);
  }

  async read(slot: string): Promise<string | null> {
    if (typeof localStorage === 'undefined') throw new Error('localStorage is unavailable.');
    return localStorage.getItem(this.prefix + slot);
  }

  async remove(slot: string): Promise<boolean> {
    if (typeof localStorage === 'undefined') throw new Error('localStorage is unavailable.');
    const key = this.prefix + slot;
    if (localStorage.getItem(key) === null) return false;
    localStorage.removeItem(key);
    return true;
  }

  async listSlots(): Promise<string[]> {
    if (typeof localStorage === 'undefined') throw new Error('localStorage is unavailable.');
    const slots: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(this.prefix)) {
        slots.push(key.slice(this.prefix.length));
      }
    }
    return slots;
  }
}

export interface SaveEnvelope<TData> {
  version: number;
  timestamp: string;
  checksum: string;
  metadata?: Record<string, unknown>;
  data: TData;
}

export interface SaveManagerOptions<TData> {
  schemaVersion?: number;
  autosaveSlot?: string;
  migrate?: (data: unknown, fromVersion: number) => TData;
}

interface SaveEvents<TData> {
  saved: [slot: string, envelope: SaveEnvelope<TData>];
  loaded: [slot: string, envelope: SaveEnvelope<TData>];
  deleted: [slot: string];
}

export class SaveManager<TData = unknown> {
  readonly events = new EventEmitter<SaveEvents<TData>>();
  readonly schemaVersion: number;
  readonly autosaveSlot: string;
  private readonly migrateFn: ((data: unknown, fromVersion: number) => TData) | undefined;

  constructor(
    private readonly storage: SaveStorageBackend = new MemorySaveStorage(),
    options: SaveManagerOptions<TData> = {},
  ) {
    this.schemaVersion = options.schemaVersion ?? 1;
    this.autosaveSlot = options.autosaveSlot ?? 'autosave';
    this.migrateFn = options.migrate;
    if (!Number.isInteger(this.schemaVersion) || this.schemaVersion < 1) {
      throw new RangeError('SaveManager schemaVersion must be a positive integer.');
    }
  }

  async save(
    slot: string,
    data: TData,
    metadata?: Record<string, unknown>,
  ): Promise<SaveEnvelope<TData>> {
    if (!slot.trim()) throw new TypeError('Save slot name cannot be empty.');
    const serializedData = JSON.stringify(data);
    const envelope: SaveEnvelope<TData> = {
      version: this.schemaVersion,
      timestamp: new Date().toISOString(),
      checksum: fnv1a32(serializedData),
      ...(metadata ? { metadata: { ...metadata } } : {}),
      data,
    };
    await this.storage.write(slot, JSON.stringify(envelope));
    this.events.emit('saved', slot, envelope);
    return envelope;
  }

  async autosave(data: TData, metadata?: Record<string, unknown>): Promise<SaveEnvelope<TData>> {
    return this.save(this.autosaveSlot, data, metadata);
  }

  async load(slot: string): Promise<SaveEnvelope<TData> | null> {
    const raw = await this.storage.read(slot);
    if (raw === null) return null;

    let parsed: SaveEnvelope<unknown>;
    try {
      parsed = JSON.parse(raw) as SaveEnvelope<unknown>;
    } catch {
      throw new Error(`Save slot "${slot}" contains corrupted JSON.`);
    }

    if (!parsed || typeof parsed !== 'object' || typeof parsed.version !== 'number') {
      throw new Error(`Save slot "${slot}" has an invalid envelope.`);
    }

    const expectedChecksum = fnv1a32(JSON.stringify(parsed.data));
    if (parsed.checksum !== expectedChecksum) {
      throw new Error(`Save slot "${slot}" failed integrity checksum verification.`);
    }

    if (parsed.version > this.schemaVersion) {
      throw new Error(
        `Save slot "${slot}" has future version ${parsed.version} (max supported ${this.schemaVersion}).`,
      );
    }

    let data = parsed.data as TData;
    if (parsed.version < this.schemaVersion) {
      if (!this.migrateFn) {
        throw new Error(`Save slot "${slot}" version ${parsed.version} requires a migration handler.`);
      }
      data = this.migrateFn(parsed.data, parsed.version);
    }

    const result: SaveEnvelope<TData> = {
      version: this.schemaVersion,
      timestamp: parsed.timestamp,
      checksum: parsed.checksum,
      ...(parsed.metadata ? { metadata: parsed.metadata } : {}),
      data,
    };
    this.events.emit('loaded', slot, result);
    return result;
  }

  async deleteSave(slot: string): Promise<boolean> {
    const removed = await this.storage.remove(slot);
    if (removed) this.events.emit('deleted', slot);
    return removed;
  }

  async listSlots(): Promise<string[]> {
    return this.storage.listSlots();
  }
}

function fnv1a32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
