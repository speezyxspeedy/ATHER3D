export type SignalListener<T> = (payload: T) => void;

/**
 * Strongly typed lightweight signal channel for decoupled gameplay scripts and events.
 */
export class Signal<T = void> {
  private readonly listeners = new Set<SignalListener<T>>();

  connect(listener: SignalListener<T>): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  once(listener: SignalListener<T>): () => void {
    const unsub = this.connect((payload) => {
      unsub();
      listener(payload);
    });
    return unsub;
  }

  emit(payload: T): void {
    for (const fn of [...this.listeners]) fn(payload);
  }

  clear(): void {
    this.listeners.clear();
  }
}

export interface ScheduledTimer {
  readonly id: number;
  remainingSeconds: number;
  readonly intervalSeconds: number;
  readonly repeat: boolean;
  readonly callback: () => void;
  cancelled: boolean;
}

/**
 * Frame-stepped deterministic timer scheduler supporting one-shot and repeating delays.
 */
export class TimerManager {
  private readonly timers: ScheduledTimer[] = [];
  private nextId = 1;

  setTimeout(delaySeconds: number, callback: () => void): number {
    const id = this.nextId++;
    this.timers.push({
      id,
      remainingSeconds: Math.max(0, delaySeconds),
      intervalSeconds: 0,
      repeat: false,
      callback,
      cancelled: false,
    });
    return id;
  }

  setInterval(intervalSeconds: number, callback: () => void): number {
    const id = this.nextId++;
    const safe = Math.max(0.001, intervalSeconds);
    this.timers.push({
      id,
      remainingSeconds: safe,
      intervalSeconds: safe,
      repeat: true,
      callback,
      cancelled: false,
    });
    return id;
  }

  cancel(id: number): boolean {
    const t = this.timers.find((item) => item.id === id);
    if (!t) return false;
    t.cancelled = true;
    return true;
  }

  step(dt: number): void {
    const safeDt = Math.max(0, dt);
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]!;
      if (t.cancelled) {
        this.timers.splice(i, 1);
        continue;
      }
      t.remainingSeconds -= safeDt;
      if (t.remainingSeconds <= 0) {
        t.callback();
        if (t.repeat && !t.cancelled) {
          t.remainingSeconds += t.intervalSeconds;
        } else {
          this.timers.splice(i, 1);
        }
      }
    }
  }
}

export type CoroutineYield = number | null | undefined | { readonly waitForSeconds: number };
export type CoroutineFactory = () => Generator<CoroutineYield, void, number>;

interface ActiveCoroutine {
  readonly id: number;
  readonly iter: Generator<CoroutineYield, void, number>;
  waitSeconds: number;
}

/**
 * Unity-style frame-stepped generator coroutine runner for linear cutscenes, waves, and AI behaviors.
 */
export class CoroutineRunner {
  private readonly active: ActiveCoroutine[] = [];
  private nextId = 1;

  start(factory: CoroutineFactory): number {
    const id = this.nextId++;
    this.active.push({ id, iter: factory(), waitSeconds: 0 });
    return id;
  }

  stop(id: number): boolean {
    const idx = this.active.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    this.active.splice(idx, 1);
    return true;
  }

  step(dt: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i]!;
      c.waitSeconds -= dt;
      if (c.waitSeconds > 0) continue;
      const next = c.iter.next(dt);
      if (next.done) {
        this.active.splice(i, 1);
      } else if (typeof next.value === 'number') {
        c.waitSeconds = Math.max(0, next.value);
      } else if (next.value && typeof next.value === 'object' && 'waitForSeconds' in next.value) {
        c.waitSeconds = Math.max(0, next.value.waitForSeconds);
      } else {
        c.waitSeconds = 0;
      }
    }
  }

  get activeCount(): number {
    return this.active.length;
  }
}

export interface ScriptBehavior {
  onStart?(): void;
  onUpdate?(dt: number): void;
  onDestroy?(): void;
}

export class ScriptComponentHost {
  private readonly scripts = new Map<string, { behavior: ScriptBehavior; started: boolean }>();

  attach(id: string, behavior: ScriptBehavior): void {
    this.scripts.set(id, { behavior, started: false });
  }

  reload(id: string, nextBehavior: ScriptBehavior): void {
    const old = this.scripts.get(id);
    old?.behavior.onDestroy?.();
    this.scripts.set(id, { behavior: nextBehavior, started: false });
  }

  update(dt: number): void {
    for (const entry of this.scripts.values()) {
      if (!entry.started) {
        entry.started = true;
        entry.behavior.onStart?.();
      }
      entry.behavior.onUpdate?.(dt);
    }
  }
}
