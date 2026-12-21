import { MovingAverage } from '@aether3d/utils';

export interface ScopeStats {
  readonly name: string;
  calls: number;
  totalMs: number;
  maxMs: number;
  lastMs: number;
}

export interface ResourceMetrics {
  readonly drawCalls: number;
  readonly triangles: number;
  readonly culledMeshes?: number;
  readonly instancedDrawCalls?: number;
  readonly textures?: number;
  readonly geometries?: number;
  readonly estimatedTextureBytes?: number;
}

export interface FrameBudgetReport {
  readonly targetFrameMs: number;
  readonly avgFrameMs: number;
  readonly utilizationPercent: number;
  readonly withinBudget: boolean;
  readonly bottleneckScope: string | null;
  readonly resources: ResourceMetrics | null;
}

export interface FrameSnapshot {
  readonly frameCount: number;
  readonly lastFrameMs: number;
  readonly avgFrameMs: number;
  readonly minFrameMs: number;
  readonly maxFrameMs: number;
  readonly fps: number;
  readonly scopes: readonly ScopeStats[];
  readonly resources: ResourceMetrics | null;
}

export class Profiler {
  private readonly frameAverage: MovingAverage;
  private readonly scopes = new Map<string, ScopeStats>();
  private readonly activeStack: Array<{ name: string; startMs: number }> = [];
  private frameStartMs: number | null = null;
  private frameCount = 0;
  private lastFrameMs = 0;
  private minFrameMs = Infinity;
  private maxFrameMs = 0;
  private latestResources: ResourceMetrics | null = null;
  enabled = true;

  constructor(windowSize = 60) {
    this.frameAverage = new MovingAverage(windowSize);
  }

  beginFrame(nowMs = performance.now()): void {
    if (!this.enabled) return;
    if (this.frameStartMs !== null) {
      throw new Error('Profiler.beginFrame() called before previous frame ended.');
    }
    this.frameStartMs = nowMs;
  }

  endFrame(nowMs = performance.now()): number {
    if (!this.enabled) return 0;
    if (this.frameStartMs === null) {
      throw new Error('Profiler.endFrame() called without an active frame.');
    }
    if (this.activeStack.length > 0) {
      throw new Error(`Profiler frame ended with unclosed scope "${this.activeStack[this.activeStack.length - 1]!.name}".`);
    }
    const elapsed = Math.max(0, nowMs - this.frameStartMs);
    this.frameStartMs = null;
    this.frameCount++;
    this.lastFrameMs = elapsed;
    this.minFrameMs = Math.min(this.minFrameMs, elapsed);
    this.maxFrameMs = Math.max(this.maxFrameMs, elapsed);
    this.frameAverage.push(elapsed);
    return elapsed;
  }

  beginScope(name: string, nowMs = performance.now()): void {
    if (!this.enabled) return;
    if (!name.trim()) throw new Error('Profiler scope name cannot be empty.');
    this.activeStack.push({ name, startMs: nowMs });
  }

  endScope(name?: string, nowMs = performance.now()): number {
    if (!this.enabled) return 0;
    const entry = this.activeStack.pop();
    if (!entry) throw new Error('Profiler.endScope() called with no active scope.');
    if (name !== undefined && entry.name !== name) {
      throw new Error(`Profiler scope mismatch: expected "${entry.name}", got "${name}".`);
    }
    const elapsed = Math.max(0, nowMs - entry.startMs);
    let stats = this.scopes.get(entry.name);
    if (!stats) {
      stats = { name: entry.name, calls: 0, totalMs: 0, maxMs: 0, lastMs: 0 };
      this.scopes.set(entry.name, stats);
    }
    stats.calls++;
    stats.totalMs += elapsed;
    stats.lastMs = elapsed;
    stats.maxMs = Math.max(stats.maxMs, elapsed);
    return elapsed;
  }

  measure<T>(name: string, fn: () => T): T {
    this.beginScope(name);
    try {
      return fn();
    } finally {
      this.endScope(name);
    }
  }

  recordResourceMetrics(metrics: ResourceMetrics): void {
    this.latestResources = { ...metrics };
  }

  evaluateFrameBudget(targetFrameMs = 16.67): FrameBudgetReport {
    const snap = this.getSnapshot();
    let bottleneckScope: string | null = null;
    let maxScopeAvg = -1;
    for (const s of snap.scopes) {
      const avg = s.calls > 0 ? s.totalMs / s.calls : 0;
      if (avg > maxScopeAvg) {
        maxScopeAvg = avg;
        bottleneckScope = s.name;
      }
    }
    const util = targetFrameMs > 0 ? (snap.avgFrameMs / targetFrameMs) * 100 : 0;
    return {
      targetFrameMs,
      avgFrameMs: snap.avgFrameMs,
      utilizationPercent: Number(util.toFixed(1)),
      withinBudget: snap.avgFrameMs <= targetFrameMs,
      bottleneckScope,
      resources: snap.resources,
    };
  }

  getSnapshot(): FrameSnapshot {
    const avgFrameMs = this.frameAverage.average;
    return {
      frameCount: this.frameCount,
      lastFrameMs: this.lastFrameMs,
      avgFrameMs,
      minFrameMs: this.frameCount === 0 ? 0 : this.minFrameMs,
      maxFrameMs: this.maxFrameMs,
      fps: avgFrameMs > 0 ? 1000 / avgFrameMs : 0,
      scopes: [...this.scopes.values()].map((s) => ({ ...s })),
      resources: this.latestResources,
    };
  }

  reset(): void {
    this.frameAverage.reset();
    this.scopes.clear();
    this.activeStack.length = 0;
    this.frameStartMs = null;
    this.frameCount = 0;
    this.lastFrameMs = 0;
    this.minFrameMs = Infinity;
    this.maxFrameMs = 0;
    this.latestResources = null;
  }
}
