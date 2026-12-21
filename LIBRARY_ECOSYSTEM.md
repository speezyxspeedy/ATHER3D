# Aether3D Library Ecosystem

Last updated: 2026-11-30

Aether3D is organized as a modular pnpm TypeScript monorepo (`ESM`, `NodeNext`, `strict: true`). All runtime packages are dependency-free with respect to third-party runtime libraries; optional external engines (e.g., physics or compression) integrate behind explicit adapter interfaces.

## Package Categories

### Foundation
- `@aether3d/utils` — `RingBuffer`, `ObjectPool`, `SeededRandom`, `Deferred`, `withTimeout`, `MovingAverage`, `assertCondition`.
- `@aether3d/math` — Vectors, matrices, quaternions, Euler, rays, planes, bounds, frustum, color, interpolation.
- `@aether3d/core` — `EventEmitter`, `UpdateLoop`.
- `@aether3d/ecs` — `World` entity/component storage, queries, `SystemScheduler`.
- `@aether3d/scene` — `SceneNode`, `Group`, `Scene`, `Mesh`, `Camera`, `SceneNodeComponent`.

### Graphics & Rendering
- `@aether3d/textures` — `Texture2D`, `DataTexture`, `FloatDataTexture`, `loadTexture` (browser image + Radiance RGBE HDR).
- `@aether3d/materials` — `Material`, `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshStandardMaterial`.
- `@aether3d/shaders` — `ShaderLibrary`, `defaultShaderLibrary`, `preprocessShader` (GLSL ES 3.00 & WGSL chunks).
- `@aether3d/geometry` — `BufferGeometry`, `BufferAttribute`, normals, tangents, bounds, primitives.
- `@aether3d/lighting` — `AmbientLight`, `DirectionalLight`, `PointLight`, `SpotLight`, `HemisphereLight`.
- `@aether3d/cameras` — `OrbitControls`.
- `@aether3d/rendering` — `Renderer` contract, `RendererCapabilities`, `RenderTarget2D`.
- `@aether3d/postprocessing` — `PostProcessComposer`, `ToneMappingPass`, `BloomPass`, `FXAAPass`, `VignettePass`.
- `@aether3d/renderer-webgl2` — `WebGL2Renderer` (PBR, multi-light, cascaded shadows, render targets).
- `@aether3d/renderer-webgpu` — `WebGPURenderer` (experimental: basic/Lambert/PBR, alpha modes, render-target sampling, `recover()`).

### Gameplay, Simulation & World
- `@aether3d/gameplay` — `InputManager`, `AssetManager`, `AnimationClip`/`AnimationPlayer`, `PhysicsWorld` (with `PhysicsBackend` adapter), `AudioSystem`.
- `@aether3d/particles` — `ParticleEmitter`, `ParticleSystem`.
- `@aether3d/terrain` — `Noise2D`, `Heightmap`, `TerrainChunk`.
- `@aether3d/water` — `WaterSurface` animated wave mesh.
- `@aether3d/navigation` — `NavGrid` A* pathfinding, `NavAgent`.
- `@aether3d/ui` — `UIRoot`, `UILabel`, `UIButton`, `UIProgressBar`.
- `@aether3d/networking` — `WebSocketTransport`, `LoopbackTransport`, `NetworkChannel`, `StateReplicator`.

### Assets & Content
- `@aether3d/gltf` — Static glTF 2.0 JSON and GLB loader (`GltfLoader`, `GltfAsset`).
- `@aether3d/assets` — `AssetRegistry` with dependency-graph resolution, ref-counting, cancellation, and progress.
- `@aether3d/serialization` — `serializeScene`, `migrateScenePayload`, `deserializeScene`.

### Tooling, Quality & Umbrella
- `@aether3d/testing` — Math/geometry assertions, `createTestScene`, `createMockRenderer`, `measureSync`.
- `@aether3d/plugins` — `PluginManager` with semver checks, dependency ordering, and hook lifecycle.
- `@aether3d/profiler` — `Profiler` frame and CPU scope timing.
- `@aether3d/cli` — `aether` CLI (`create`, `list-templates`, `doctor`, `info`).
- `@aether3d/editor` — `EditorSession`, `EditorHistory`, undo/redo commands, isolated play/stop runtime.
- `@aether3d/engine` — Umbrella package (`Engine` + selected stable ecosystem re-exports).
