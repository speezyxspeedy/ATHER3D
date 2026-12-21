# Aether3D Game Development Readiness Report

Last updated: 2026-11-30

Statuses: `NOT_READY`, `PROTOTYPE_READY`, `INDIE_READY`, `ADVANCED_INDIE_READY`, `AA_FOUNDATION_READY`, `AA_PRODUCTION_READY`.

## 1. Basic 3D Prototypes — `INDIE_READY`
- **Verified**: WebGL2 PBR/lighting/shadows, geometry primitives, cameras, input, physics, audio, and live browser demos (`/` and `/game.html`).
- **Evidence**: 72+ passing Node tests, live Chromium WebGL2 & WebGPU verification.

## 2. Indie Games (3D Platformers, FPS/TPS, Survival Horror, Racing) — `INDIE_READY`
- **Verified**: Playable **Crystal Run** (`/game.html`) and **Shadow Hollow** (`/horror.html`) survival horror game using public Aether3D APIs (main menu, third-person camera, sprint/jump, flashlight, relic interaction, inventory, health/stamina, stalking AI with A* navigation, physics collisions, shadows, particles, Web Audio, pause/save/load via `LocalStorageSaveStorage`).
- **Remaining work**: GPU instancing draw path for `InstancedMesh` and skeletal animation (`SkinnedMesh`).

## 3. Advanced Indie Games — `ADVANCED_INDIE_READY`
- **Verified**: `@aether3d/prefabs`, `@aether3d/inventory`, `@aether3d/quests`, `@aether3d/survival`, `@aether3d/save`, `@aether3d/terrain`, `@aether3d/water`, `@aether3d/particles`, `@aether3d/ai`, `@aether3d/navigation`, `@aether3d/modeling`, `@aether3d/visual-scripting`.
- **Remaining work**: Full skeletal animation/skinning/morph targets, WebGPU point/spot/shadow parity, and browser visual editor UI shell.

## 4. AA-Style Games — `AA_FOUNDATION_READY`
- **Verified**: Modular 41-package architecture, `PhysicsBackend` adapter for Rapier/Jolt integration, `Profiler`, `AssetRegistry` dependency graph, `NavGrid` + `StateMachine`, large terrain + instanced props + water + particles stress test (`tests/aa-benchmark.test.mjs`).
- **Blocking gaps for `AA_PRODUCTION_READY`**:
  - GPU instancing & batching in `WebGL2Renderer` / `WebGPURenderer`
  - Skeletal animation, blending state machines, and IK
  - External Rapier/Jolt physics backend adapter implementation
  - KTX2/Basis Universal & Draco compressed asset loaders
  - Full visual editor viewport & inspector UI

## 5. Multiplayer Games — `PROTOTYPE_READY`
- **Verified**: `WebSocketTransport`, `LoopbackTransport`, `NetworkChannel`, and `StateReplicator` (snapshot interpolation) in `@aether3d/networking`.
- **Blocking gaps**: Authoritative dedicated server runtime, client prediction/reconciliation, and lobby/matchmaking integration.

## 6. Open-World Games — `AA_FOUNDATION_READY`
- **Verified**: `Noise2D`, `Heightmap`, `TerrainChunk`, `WaterSurface`, `AssetRegistry`, `NavGrid`.
- **Blocking gaps**: Distance-based chunk streaming scheduler, terrain LOD stitching, foliage GPU instancing, and world origin-rebasing.
