# Aether3D Game Feature Matrix

Last updated: 2026-11-30

| System | Package(s) | Status | Notes |
| --- | --- | --- | --- |
| Core Loop & Events | `@aether3d/core`, `@aether3d/engine` | `IN_PROGRESS` | `EventEmitter`, `UpdateLoop`, `Engine` lifecycle implemented and tested. |
| Math & Spatial | `@aether3d/math`, `@aether3d/utils` | `IN_PROGRESS` | Vectors, matrices, quaternions, bounds, frustum, pools, ring buffer, PRNG. |
| ECS & Scene Graph | `@aether3d/ecs`, `@aether3d/scene`, `@aether3d/prefabs` | `IN_PROGRESS` | World/queries, scheduler, scene nodes, `PrefabRegistry` inheritance/overrides. |
| WebGL2 Renderer | `@aether3d/renderer-webgl2` | `IN_PROGRESS` | PBR, multi-light, 4-cascade shadows, render targets, frustum culling. |
| WebGPU Renderer | `@aether3d/renderer-webgpu` | `EXPERIMENTAL` | Verified live in browser for `MeshStandardMaterial` + alpha blending + `recover()`. |
| Shaders & Postprocess | `@aether3d/shaders`, `@aether3d/postprocessing` | `IN_PROGRESS` | GLSL/WGSL chunk preprocessor + composer pass graph. |
| Physics & Adapter | `@aether3d/gameplay` | `IN_PROGRESS` | Sphere/AABB solver, raycasts, and `PhysicsBackend` adapter interface. |
| Animation & Audio | `@aether3d/gameplay` | `IN_PROGRESS` | Keyframe clip player and Web Audio 3D spatial voices. |
| Terrain & Water | `@aether3d/terrain`, `@aether3d/water` | `IN_PROGRESS` | `Noise2D`, `Heightmap`, `TerrainChunk`, `WaterSurface` wave mesh. |
| Particles | `@aether3d/particles` | `IN_PROGRESS` | `ParticleEmitter`, `ParticleSystem` with `Mesh`-backed indexed quads. |
| AI & Navigation | `@aether3d/ai`, `@aether3d/navigation` | `IN_PROGRESS` | Behavior trees, FSM, utility AI, A* `NavGrid`, `NavAgent`. |
| Gameplay Systems | `@aether3d/inventory`, `@aether3d/quests`, `@aether3d/survival` | `IN_PROGRESS` | Slots/weight/equipment, quests/objectives, survival needs & crafting. |
| UI & Networking | `@aether3d/ui`, `@aether3d/networking` | `IN_PROGRESS` | Anchored HUD/widgets + WebSocket/Loopback + `StateReplicator`. |
| Assets & Save | `@aether3d/gltf`, `@aether3d/loaders`, `@aether3d/assets`, `@aether3d/serialization`, `@aether3d/save` | `IN_PROGRESS` | glTF/GLB, OBJ, STL, dependency registry, scene serialization, checksummed save slots. |
| Tools & Editor | `@aether3d/cli`, `@aether3d/editor`, `@aether3d/profiler`, `@aether3d/plugins`, `@aether3d/testing` | `IN_PROGRESS` | CLI scaffolding, undo/redo editor session, profiler, plugin manager, test fixtures. |
