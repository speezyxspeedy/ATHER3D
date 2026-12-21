import type { Renderer } from './Renderer.js';
import type { RenderTarget2D, RenderTarget2DOptions } from './RenderTarget2D.js';

export interface RenderGraphTargetSpec extends RenderTarget2DOptions {
  readonly id: string;
  readonly widthScale?: number;
  readonly heightScale?: number;
  readonly width?: number;
  readonly height?: number;
}

export interface RenderGraphContext {
  readonly renderer: Renderer;
  readonly width: number;
  readonly height: number;
  readonly deltaTime: number;
  getTarget(id: string): RenderTarget2D | null;
}

export interface RenderGraphPassDefinition {
  readonly id: string;
  readonly reads?: readonly string[];
  readonly writes?: readonly string[];
  readonly enabled?: boolean;
  execute(context: RenderGraphContext): void;
}

export interface RenderGraphPassReport {
  readonly id: string;
  readonly durationMs: number;
  readonly reads: readonly string[];
  readonly writes: readonly string[];
}

export interface RenderGraphExecutionReport {
  readonly order: readonly string[];
  readonly allocatedTargets: number;
  readonly totalDurationMs: number;
  readonly passes: readonly RenderGraphPassReport[];
}

/**
 * Declarative DAG render-graph scheduler resolving resource read/write dependencies,
 * topological pass ordering, transient RenderTarget2D pooling, and per-pass timing.
 */
export class RenderGraph {
  private readonly targetSpecs = new Map<string, RenderGraphTargetSpec>();
  private readonly passList: RenderGraphPassDefinition[] = [];
  private readonly pool = new Map<string, RenderTarget2D>();
  private sortedOrder: RenderGraphPassDefinition[] | null = null;
  private disposed = false;

  addTarget(spec: RenderGraphTargetSpec): this {
    this.assertActive();
    if (!spec.id.trim()) throw new Error('RenderGraph target id cannot be empty.');
    this.targetSpecs.set(spec.id, spec);
    return this;
  }

  addPass(pass: RenderGraphPassDefinition): this {
    this.assertActive();
    if (!pass.id.trim()) throw new Error('RenderGraph pass id cannot be empty.');
    if (this.passList.some((p) => p.id === pass.id)) {
      throw new Error(`Duplicate RenderGraph pass id "${pass.id}".`);
    }
    this.passList.push(pass);
    this.sortedOrder = null;
    return this;
  }

  compile(): readonly string[] {
    this.assertActive();
    const sorted = this.topologicalSort();
    this.sortedOrder = sorted;
    return sorted.map((p) => p.id);
  }

  execute(
    renderer: Renderer,
    width: number,
    height: number,
    deltaTime = 1 / 60,
  ): RenderGraphExecutionReport {
    this.assertActive();
    const order = this.sortedOrder ?? this.topologicalSort();
    this.sortedOrder = order;

    const resolvedTargets = new Map<string, RenderTarget2D>();
    for (const [id, spec] of this.targetSpecs) {
      const w = Math.max(1, Math.round(spec.width ?? width * (spec.widthScale ?? 1)));
      const h = Math.max(1, Math.round(spec.height ?? height * (spec.heightScale ?? 1)));
      const existing = this.pool.get(id);
      if (
        existing &&
        !existing.disposed &&
        existing.width === w &&
        existing.height === h &&
        existing.format === (spec.format ?? 'rgba8') &&
        existing.samples === (spec.samples ?? 1)
      ) {
        resolvedTargets.set(id, existing);
      } else {
        existing?.dispose();
        const created = renderer.createRenderTarget(w, h, {
          ...(spec.colorBuffer !== undefined ? { colorBuffer: spec.colorBuffer } : {}),
          ...(spec.depthBuffer !== undefined ? { depthBuffer: spec.depthBuffer } : {}),
          ...(spec.format !== undefined ? { format: spec.format } : {}),
          ...(spec.samples !== undefined ? { samples: spec.samples } : {}),
        });
        this.pool.set(id, created);
        resolvedTargets.set(id, created);
      }
    }

    const ctx: RenderGraphContext = {
      renderer,
      width,
      height,
      deltaTime,
      getTarget(id: string): RenderTarget2D | null {
        return resolvedTargets.get(id) ?? null;
      },
    };

    const startAll = performance.now();
    const passReports: RenderGraphPassReport[] = [];
    for (const pass of order) {
      if (pass.enabled === false) continue;
      const t0 = performance.now();
      pass.execute(ctx);
      const t1 = performance.now();
      passReports.push({
        id: pass.id,
        durationMs: Number((t1 - t0).toFixed(4)),
        reads: [...(pass.reads ?? [])],
        writes: [...(pass.writes ?? [])],
      });
    }

    return {
      order: order.map((p) => p.id),
      allocatedTargets: resolvedTargets.size,
      totalDurationMs: Number((performance.now() - startAll).toFixed(4)),
      passes: passReports,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const rt of this.pool.values()) {
      if (!rt.disposed) rt.dispose();
    }
    this.pool.clear();
    this.targetSpecs.clear();
    this.passList.length = 0;
    this.sortedOrder = null;
  }

  private topologicalSort(): RenderGraphPassDefinition[] {
    const writers = new Map<string, string[]>();
    for (const pass of this.passList) {
      for (const res of pass.writes ?? []) {
        const list = writers.get(res) ?? [];
        list.push(pass.id);
        writers.set(res, list);
      }
    }

    const inDegree = new Map<string, number>();
    const edges = new Map<string, Set<string>>();
    for (const pass of this.passList) {
      inDegree.set(pass.id, 0);
      edges.set(pass.id, new Set());
    }

    for (const pass of this.passList) {
      for (const res of pass.reads ?? []) {
        const producers = writers.get(res) ?? [];
        for (const producerId of producers) {
          if (producerId === pass.id) continue;
          const set = edges.get(producerId)!;
          if (!set.has(pass.id)) {
            set.add(pass.id);
            inDegree.set(pass.id, (inDegree.get(pass.id) ?? 0) + 1);
          }
        }
      }
    }

    const queue = this.passList.filter((p) => (inDegree.get(p.id) ?? 0) === 0);
    const ordered: RenderGraphPassDefinition[] = [];
    const byId = new Map(this.passList.map((p) => [p.id, p]));

    while (queue.length > 0) {
      const current = queue.shift()!;
      ordered.push(current);
      for (const nextId of edges.get(current.id)!) {
        const deg = (inDegree.get(nextId) ?? 1) - 1;
        inDegree.set(nextId, deg);
        if (deg === 0) queue.push(byId.get(nextId)!);
      }
    }

    if (ordered.length !== this.passList.length) {
      throw new Error('RenderGraph cycle detected among pass resource dependencies.');
    }
    return ordered;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('RenderGraph has been disposed.');
  }
}
