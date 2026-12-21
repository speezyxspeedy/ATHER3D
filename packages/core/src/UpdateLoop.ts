export interface UpdateCallbacks {
  update(deltaSeconds: number, elapsedSeconds: number): void;
  fixedUpdate?(fixedDeltaSeconds: number): void;
}

export interface UpdateLoopOptions {
  fixedDeltaSeconds?: number;
  maxFrameDeltaSeconds?: number;
  maxFixedSteps?: number;
}

export class UpdateLoop {
  readonly fixedDeltaSeconds: number;
  readonly maxFrameDeltaSeconds: number;
  readonly maxFixedSteps: number;
  elapsedSeconds = 0;
  private accumulator = 0;

  constructor(private readonly callbacks: UpdateCallbacks, options: UpdateLoopOptions = {}) {
    this.fixedDeltaSeconds = options.fixedDeltaSeconds ?? 1 / 60;
    this.maxFrameDeltaSeconds = options.maxFrameDeltaSeconds ?? 0.25;
    this.maxFixedSteps = options.maxFixedSteps ?? 5;
    if (!(this.fixedDeltaSeconds > 0) || !(this.maxFrameDeltaSeconds > 0) ||
        !Number.isInteger(this.maxFixedSteps) || this.maxFixedSteps < 1) {
      throw new RangeError('UpdateLoop requires positive step durations and at least one fixed step per frame.');
    }
  }

  advance(frameDeltaSeconds: number): number {
    if (!Number.isFinite(frameDeltaSeconds) || frameDeltaSeconds < 0) {
      throw new RangeError('Frame delta must be a finite non-negative number.');
    }
    const delta = Math.min(frameDeltaSeconds, this.maxFrameDeltaSeconds);
    this.elapsedSeconds += delta;
    this.accumulator += delta;
    let steps = 0;
    while (this.accumulator >= this.fixedDeltaSeconds && steps < this.maxFixedSteps) {
      this.callbacks.fixedUpdate?.(this.fixedDeltaSeconds);
      this.accumulator -= this.fixedDeltaSeconds;
      steps++;
    }
    if (steps === this.maxFixedSteps && this.accumulator >= this.fixedDeltaSeconds) {
      this.accumulator %= this.fixedDeltaSeconds;
    }
    this.callbacks.update(delta, this.elapsedSeconds);
    return steps;
  }

  reset(): void {
    this.elapsedSeconds = 0;
    this.accumulator = 0;
  }
}
