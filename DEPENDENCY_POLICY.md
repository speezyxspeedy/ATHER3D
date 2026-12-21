# Aether3D Dependency Policy

Last updated: 2026-11-30

## Core Principles

1. **Zero unvetted runtime dependencies**: Core and graphics packages must remain dependency-free unless an external library solves a specialized domain problem (e.g., WASM physics, Basis/Draco compression) behind an adapter interface.
2. **Permissive licenses only**: Approved licenses are `MIT`, `ISC`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`, `0BSD`, and `CC0-1.0`. Copyleft or proprietary licenses (`GPL`, `AGPL`, `SSPL`, proprietary) are prohibited in runtime packages.
3. **No circular workspace dependencies**: Enforced automatically by `scripts/validate-workspace.mjs`.
4. **Adapter isolation**: External libraries must be wrapped behind Aether3D adapter interfaces (`PhysicsBackend`, `Renderer`, `NetworkTransport`, `AssetLoaderFn`) so no public scene/core API leaks third-party types.
5. **Type-only declarations**: Platform declaration packages (such as `@webgpu/types`, BSD-3-Clause) may be used as `devDependencies` when they emit zero runtime code.
