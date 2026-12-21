import { UpdateLoop } from '@aether3d/core';
import { World } from './World.js';

export interface ECSSystem {
  readonly id: string;
  readonly dependencies?: readonly string[];
  readonly priority?: number;
  fixedUpdate?(world: World, fixedDeltaSeconds: number): void;
  update?(world: World, deltaSeconds: number, elapsedSeconds: number): void;
}

export class SystemScheduler {
  private readonly systems = new Map<string, ECSSystem>();
  private orderedSystems: ECSSystem[] | undefined;
  private readonly loop: UpdateLoop;

  constructor(
    private readonly world: World,
    options: { fixedDeltaSeconds?: number; maxFrameDeltaSeconds?: number; maxFixedSteps?: number } = {},
  ) {
    this.loop = new UpdateLoop({
      fixedUpdate: (delta) => {
        for (const system of this.getOrderedSystems()) system.fixedUpdate?.(this.world, delta);
      },
      update: (delta, elapsed) => {
        for (const system of this.getOrderedSystems()) system.update?.(this.world, delta, elapsed);
      },
    }, options);
  }

  add(system: ECSSystem): this {
    if (!system.id.trim()) throw new TypeError('A system requires a non-empty id.');
    if (this.systems.has(system.id)) throw new Error(`System "${system.id}" is already registered.`);
    this.systems.set(system.id, system);
    this.orderedSystems = undefined;
    return this;
  }

  remove(id: string): boolean {
    const removed = this.systems.delete(id);
    if (removed) this.orderedSystems = undefined;
    return removed;
  }

  advance(deltaSeconds: number): number { return this.loop.advance(deltaSeconds); }

  private getOrderedSystems(): ECSSystem[] {
    if (this.orderedSystems) return this.orderedSystems;
    const incoming = new Map<string, number>();
    const outgoing = new Map<string, string[]>();
    for (const [id, system] of this.systems) {
      incoming.set(id, 0);
      outgoing.set(id, []);
    }
    for (const [id, system] of this.systems) {
      for (const dependency of system.dependencies ?? []) {
        if (!this.systems.has(dependency)) {
          throw new Error(`System "${id}" depends on unregistered system "${dependency}".`);
        }
        incoming.set(id, incoming.get(id)! + 1);
        outgoing.get(dependency)!.push(id);
      }
    }
    const ready = [...this.systems.values()]
      .filter((system) => incoming.get(system.id) === 0)
      .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
    const ordered: ECSSystem[] = [];
    while (ready.length > 0) {
      const system = ready.shift()!;
      ordered.push(system);
      for (const dependent of outgoing.get(system.id)!) {
        const remaining = incoming.get(dependent)! - 1;
        incoming.set(dependent, remaining);
        if (remaining === 0) {
          ready.push(this.systems.get(dependent)!);
          ready.sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        }
      }
    }
    if (ordered.length !== this.systems.size) throw new Error('System dependencies contain a cycle.');
    this.orderedSystems = ordered;
    return ordered;
  }
}
