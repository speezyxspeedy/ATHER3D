export class SeededRandom {
  private state: number;

  constructor(seed = 0x9e3779b9) {
    if (!Number.isFinite(seed)) throw new RangeError('SeededRandom seed must be finite.');
    this.state = seed >>> 0;
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    if (max < min) throw new RangeError('SeededRandom range max must be >= min.');
    return min + this.next() * (max - min);
  }

  int(minInclusive: number, maxExclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive) || maxExclusive <= minInclusive) {
      throw new RangeError('SeededRandom int requires integers with maxExclusive > minInclusive.');
    }
    return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('Cannot pick from an empty array.');
    return items[this.int(0, items.length)]!;
  }
}
