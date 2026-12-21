import { RingBuffer } from './RingBuffer.js';

export class MovingAverage {
  private readonly samples: RingBuffer<number>;
  private sum = 0;

  constructor(windowSize = 60) {
    this.samples = new RingBuffer<number>(windowSize);
  }

  get count(): number {
    return this.samples.length;
  }

  get average(): number {
    return this.samples.length === 0 ? 0 : this.sum / this.samples.length;
  }

  push(value: number): number {
    if (!Number.isFinite(value)) throw new RangeError('MovingAverage sample must be finite.');
    const evicted = this.samples.push(value);
    if (evicted !== undefined) this.sum -= evicted;
    this.sum += value;
    return this.average;
  }

  reset(): void {
    this.samples.clear();
    this.sum = 0;
  }
}

export function assertCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
