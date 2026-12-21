# Project Eclipse — Aether3D Engine Audit

Last updated: 2026-11-30

## Audited Packages Used by Project Eclipse

- `@aether3d/engine`: `Engine`, `Scene`, `SceneNode`, `PerspectiveCamera`, `AmbientLight`, `HemisphereLight`, `DirectionalLight` (4-cascade shadows), `PointLight`, `SpotLight`, `Mesh`, `Raycaster`, `InputManager`, `PhysicsWorld`, `RigidBody`, `BoxCollider`, `SphereCollider`, `BoxGeometry`, `SphereGeometry`, `CapsuleGeometry`, `CylinderGeometry`, `MeshStandardMaterial`, `MeshPhysicalMaterial` (clearcoat + emissive).
- `@aether3d/textures`: Procedural `generateStoneTexture`, `generateNoiseTexture`, `generateNormalMapFromHeight`.
- `@aether3d/terrain`: `Noise2D`, `Heightmap`, `TerrainChunk`.
- `@aether3d/particles`: `ParticleEmitter` (muzzle flash, sparks, explosions, weather ash/spores).
- `@aether3d/ai`: `StateMachine` (enemy & boss AI phases).
- `@aether3d/navigation`: `NavGrid`, `NavAgent`.
- `@aether3d/inventory`: `ItemRegistry`, `Inventory`.
- `@aether3d/quests`: `QuestRegistry`, `QuestTracker`.
- `@aether3d/survival`: `SurvivalStats`.
- `@aether3d/save`: `SaveManager`, `LocalStorageSaveStorage`.
- `@aether3d/rendering`: `QUALITY_PROFILES` (`low`, `medium`, `high`, `ultra`).
- `@aether3d/profiler`: `Profiler` (live FPS & frame-time measurement).
