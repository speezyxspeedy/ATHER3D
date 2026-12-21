export interface ObjectPoolOptions<T extends object> {
  create: () => T;
  reset?: (item: T) => void;
  initialSize?: number;
  maxSize?: number;
}

export class ObjectPool<T extends object> {
  private readonly available: T[] = [];
  private readonly active = new Set<T>();
  private readonly createFn: () => T;
  private readonly resetFn: ((item: T) => void) | undefined;
  private readonly maxSize: number;

  constructor(options: ObjectPoolOptions<T>) {
    this.createFn = options.create;
    this.resetFn = options.reset;
    this.maxSize = options.maxSize ?? Infinity;
    if (this.maxSize < 0) throw new RangeError('ObjectPool maxSize cannot be negative.');
    const initialSize = options.initialSize ?? 0;
    if (!Number.isInteger(initialSize) || initialSize < 0) {
      throw new RangeError('ObjectPool initialSize must be a non-negative integer.');
    }
    this.preallocate(initialSize);
  }

  get availableCount(): number {
    return this.available.length;
  }

  get activeCount(): number {
    return this.active.size;
  }

  preallocate(count: number): void {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError('Preallocate count must be a non-negative integer.');
    }
    for (let i = 0; i < count && this.available.length < this.maxSize; i++) {
      this.available.push(this.createFn());
    }
  }

  acquire(): T {
    const item = this.available.pop() ?? this.createFn();
    this.active.add(item);
    return item;
  }

  release(item: T): void {
    if (!this.active.delete(item)) {
      throw new Error('Cannot release an item that is not currently active in this ObjectPool.');
    }
    this.resetFn?.(item);
    if (this.available.length < this.maxSize) {
      this.available.push(item);
    }
  }

  clear(): void {
    this.available.length = 0;
    this.active.clear();
  }
}
