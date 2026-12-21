# `@aether3d/particles`

CPU particle emitter and system for Aether3D:

- `ParticleEmitter`: `Mesh`-backed particle emitter that updates indexed quad `BufferGeometry` attributes directly for WebGL2 and WebGPU rendering.
- Supports `point`, `box`, `sphere`, and `cone` emission shapes, `burst()`, continuous `emissionRate`, gravity, drag, size-over-life, and deterministic `SeededRandom` simulation.
- `ParticleSystem`: coordinates multiple `ParticleEmitter` instances with `update(deltaTime)` and deterministic `dispose()`.
