import { EventEmitter } from '@aether3d/core';

export type PluginHookHandler = (...args: unknown[]) => unknown;

export interface PluginContext {
  readonly hostVersion: string;
  readonly config: Readonly<Record<string, unknown>>;
  registerHook(hookName: string, handler: PluginHookHandler): () => void;
  emitHook(hookName: string, ...args: unknown[]): unknown[];
}

export interface AetherPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  readonly minEngineVersion?: string;
  readonly dependencies?: readonly string[];
  setup(context: PluginContext): void;
  teardown?(context: PluginContext): void;
}

interface RegisteredPlugin {
  plugin: AetherPlugin;
  context: PluginContext;
  hookRemovers: Array<() => void>;
}

interface PluginEvents {
  registered: [id: string];
  unregistered: [id: string];
}

export class PluginManager {
  readonly events = new EventEmitter<PluginEvents>();
  private readonly plugins = new Map<string, RegisteredPlugin>();
  private readonly hooks = new Map<string, Set<PluginHookHandler>>();
  private readonly registrationOrder: string[] = [];
  private disposed = false;

  constructor(readonly hostVersion = '0.1.0') {
    parseSemver(hostVersion);
  }

  has(pluginId: string): boolean {
    return this.plugins.has(pluginId);
  }

  list(): readonly AetherPlugin[] {
    return this.registrationOrder
      .map((id) => this.plugins.get(id)?.plugin)
      .filter((p): p is AetherPlugin => p !== undefined);
  }

  register(plugin: AetherPlugin, config: Record<string, unknown> = {}): this {
    this.assertActive();
    if (!plugin.id.trim()) throw new Error('Plugin id cannot be empty.');
    if (this.plugins.has(plugin.id)) {
      throw new Error(`Plugin "${plugin.id}" is already registered.`);
    }
    parseSemver(plugin.version);
    if (plugin.minEngineVersion && compareSemver(this.hostVersion, plugin.minEngineVersion) < 0) {
      throw new Error(
        `Plugin "${plugin.id}" requires engine >= ${plugin.minEngineVersion}, but host is ${this.hostVersion}.`,
      );
    }
    for (const dep of plugin.dependencies ?? []) {
      if (!this.plugins.has(dep)) {
        throw new Error(`Plugin "${plugin.id}" requires missing dependency "${dep}".`);
      }
    }

    const hookRemovers: Array<() => void> = [];
    const context: PluginContext = {
      hostVersion: this.hostVersion,
      config: Object.freeze({ ...config }),
      registerHook: (hookName, handler) => {
        let set = this.hooks.get(hookName);
        if (!set) {
          set = new Set();
          this.hooks.set(hookName, set);
        }
        set.add(handler);
        const remove = (): void => {
          set?.delete(handler);
          if (set && set.size === 0) this.hooks.delete(hookName);
        };
        hookRemovers.push(remove);
        return remove;
      },
      emitHook: (hookName, ...args) => this.emitHook(hookName, ...args),
    };

    try {
      plugin.setup(context);
    } catch (error) {
      for (const remove of hookRemovers) remove();
      throw error;
    }

    this.plugins.set(plugin.id, { plugin, context, hookRemovers });
    this.registrationOrder.push(plugin.id);
    this.events.emit('registered', plugin.id);
    return this;
  }

  unregister(pluginId: string): boolean {
    this.assertActive();
    const entry = this.plugins.get(pluginId);
    if (!entry) return false;

    for (const other of this.plugins.values()) {
      if (other.plugin.id !== pluginId && other.plugin.dependencies?.includes(pluginId)) {
        throw new Error(
          `Cannot unregister plugin "${pluginId}" because "${other.plugin.id}" depends on it.`,
        );
      }
    }

    try {
      entry.plugin.teardown?.(entry.context);
    } finally {
      for (const remove of entry.hookRemovers) remove();
      this.plugins.delete(pluginId);
      const idx = this.registrationOrder.indexOf(pluginId);
      if (idx !== -1) this.registrationOrder.splice(idx, 1);
      this.events.emit('unregistered', pluginId);
    }
    return true;
  }

  emitHook(hookName: string, ...args: unknown[]): unknown[] {
    const handlers = this.hooks.get(hookName);
    if (!handlers) return [];
    const results: unknown[] = [];
    for (const handler of [...handlers]) {
      results.push(handler(...args));
    }
    return results;
  }

  dispose(): void {
    if (this.disposed) return;
    for (let i = this.registrationOrder.length - 1; i >= 0; i--) {
      const id = this.registrationOrder[i]!;
      const entry = this.plugins.get(id);
      if (!entry) continue;
      try {
        entry.plugin.teardown?.(entry.context);
      } finally {
        for (const remove of entry.hookRemovers) remove();
        this.plugins.delete(id);
      }
    }
    this.registrationOrder.length = 0;
    this.hooks.clear();
    this.disposed = true;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This PluginManager has been disposed.');
  }
}

function parseSemver(version: string): [number, number, number] {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new TypeError(`Invalid semver version "${version}".`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareSemver(a: string, b: string): number {
  const [a0, a1, a2] = parseSemver(a);
  const [b0, b1, b2] = parseSemver(b);
  if (a0 !== b0) return a0 - b0;
  if (a1 !== b1) return a1 - b1;
  return a2 - b2;
}
