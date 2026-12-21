# Aether3D Library Roadmap

Last updated: 2026-11-30

Statuses: `PLANNED`, `IN_PROGRESS`, `EXPERIMENTAL`, `BLOCKED`, `DONE`, `NOT_APPLICABLE`.

## Active Priorities

1. **Adapter Boundaries (`IN_PROGRESS`)**: Introduce `PhysicsBackend` adapter in `@aether3d/gameplay` so native physics and future Rapier/Jolt backends share one contract.
2. **Automated Dependency & License Auditing (`IN_PROGRESS`)**: Add `scripts/audit-dependencies.mjs` to check licenses, duplicate dependencies, and compiled `dist/` sizes across all packages.
3. **AI & Additional Loaders (`IN_PROGRESS`)**: Add `@aether3d/ai` (Behavior Trees, FSM, Utility AI) and `@aether3d/loaders` (OBJ & STL parsers) with zero external runtime dependencies.
4. **WebGPU Feature Parity (`EXPERIMENTAL`)**: Add PointLight/SpotLight/HemisphereLight, shadow maps, mipmaps, and float textures before enabling `auto` backend selection.
5. **Spatial Acceleration & Mesh Optimization (`PLANNED`)**: Add BVH/Octree spatial structures in `@aether3d/math` or `@aether3d/geometry`.
6. **Visual Editor UI Shell (`PLANNED`)**: Connect `@aether3d/editor` to a browser viewport UI with gizmos, hierarchy, and inspector panels.
