# `@aether3d/utils`

General-purpose, dependency-free runtime utilities for Aether3D:

- `RingBuffer<T>`: O(1) fixed-capacity circular buffer.
- `ObjectPool<T>`: reusable object pool with reset hooks and double-release protection.
- `SeededRandom`: deterministic Mulberry32 pseudo-random number generator.
- `Deferred<T>` and `withTimeout`: typed async coordination utilities.
- `MovingAverage` and `assertCondition`: lightweight diagnostics and invariant helpers.
