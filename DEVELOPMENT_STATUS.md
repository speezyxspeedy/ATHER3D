# Development status

Last updated: 2026-11-30

## Phase 1 — Foundation

Implemented:

- pnpm workspace with separately buildable TypeScript packages.
- Math primitives: vectors, matrices, quaternion/Euler transforms, rays, planes, bounds, frustum, color, and interpolation.
- Hierarchical scene nodes with cycle prevention, lifecycle, local/world transforms, cameras, and ECS node links.
- ECS entity/component storage, smallest-store component queries, dependency-ordered systems, and fixed/variable updates.
- Scene-to-ECS node links that use the scene node as the single transform owner.

Validation: strict workspace type-check and production build passed; the initial foundation passed 15/15 Node tests.

## Phase 2 — Graphics (WebGL2 milestone)

Implemented:

- UV/tangent geometry support and box, plane, sphere, cylinder, cone, circle, ring, and torus primitives.
- Basic, Lambert, and GGX metallic-roughness materials with base maps, tangent-space normal maps, and opaque, alpha-test, or sorted alpha-blend modes.
- Byte and floating-point textures, browser image decoding, Radiance RGBE HDR loading, update/disposal hooks, and renderer-side GPU caching.
- Ambient, hemisphere, up to four directional, four point, and four spot lights. One directional light can cast 1–4 cascaded depth-map shadows with 3×3 PCF.
- Color/depth render targets with readback and color attachments usable as material maps in later passes. Feedback loops and cross-renderer target use are rejected.
- WebGL2 frustum culling, orbit controls, and a live example demonstrating normal maps, alpha blending, multiple lights, and four shadow cascades.

Validation: strict workspace type-check and production build passed; 24/24 Node tests passed. Browser integration decoded byte and HDR textures, rendered normal-mapped and transparent meshes with two directional lights and four shadow cascades, sampled a render-target color texture in a later pass, rejected a feedback loop and a fifth directional light, and observed zero WebGL errors. Normal mapping changed 415 pixels, alpha blending changed 275 pixels, and shadows changed 7,931 pixels relative to their disabled baselines.

Known boundaries: only WebGL2 is implemented; there is no WebGPU fallback. HDR loading accepts modern Radiance RGBE RLE and flat files, not legacy repeat-run encoding or other HDR containers. Only directional lights cast shadows; point/spot shadows, environment-image lighting, and the broader features of a complete production PBR pipeline remain unimplemented.

## Phase 3 — Gameplay runtime foundations

Implemented:

- Keyboard action bindings with pressed/released frame edges, alternate keys, axes, focus-loss cleanup, and listener disposal.
- Mouse-button actions, per-frame pointer/wheel deltas, gamepad button bindings, and deadzone-scaled analog axes polled through `InputManager.update()`.
- Typed asynchronous asset keys, in-flight load deduplication, reference-counted release, abort signals, late-result disposal, and manager cleanup.
- Validated position, scale, and quaternion keyframe clips with interpolation, looping, playback speed, and finite playback.
- Fixed-step gravity and collision resolution for sphere and axis-aligned box colliders, including restitution and friction, using a spatial-hash broadphase with a bounded large-collider fallback.
- Nearest-hit raycasts against sphere and axis-aligned box colliders.
- Web Audio decoding and gain-controlled voices with loop, rate, offset, HRTF spatial emitters, scene-node listeners, and deterministic resource cleanup.
- Added the playable Crystal Run sample with keyboard/gamepad movement, jumping, static arena collision, collectibles, a gate objective, HUD, pause, restart, and WebGL2/WebGPU rendering modes.

Validation: strict workspace type-check and production build passed; 39/39 workspace Node tests passed. Browser checks started and moved through Crystal Run, verified pause/resume freezes the timer, and rendered both WebGL2 and WebGPU routes.

Known boundaries: these are foundational systems, not a complete AAA gameplay stack. Input does not yet include remapping persistence, touch, or action contexts; there is no skeletal animation, animation blending/state machine, audio buses/effects/streaming/occlusion, particles, terrain, networking, scripting, navigation, or visual editor. Physics is a starter implementation with sphere and unrotated axis-aligned box colliders, identity-transformed parents, fixed-step gravity, and no angular dynamics, joints, or continuous collision detection.

## Phase 4 — Static glTF asset ingestion

Implemented:

- Dependency-free glTF 2.0 JSON and GLB parsing, including embedded binary chunks, data URIs, and external buffer/image fetches.
- Interleaved and sparse accessors with component normalization, index validation, triangle-list/strip/fan conversion, and generated normals when absent.
- Scene roots and node TRS/matrix transforms, multiple mesh primitives, standard metallic/roughness factors, alpha modes, base-color/normal/packed metallic-roughness images, and sampler configuration.
- Explicit asset lifecycle cleanup for imported scene instances, geometries, materials, and textures.

Validation: strict workspace type-check/build passed; 38/38 Node tests passed across the workspace, including JSON glTF, GLB, sparse accessors, image textures, external resource resolution, material factors, transforms, malformed inputs, and disposal.

Known boundaries: import is static-mesh only. Skins, animations, morph targets, material texture slots beyond base-color/normal/metallic-roughness, and required extensions are rejected rather than silently misrepresented. Browser image decoding requires the existing Web APIs.

## Phase 5 — WebGPU backend (experimental, IN_PROGRESS)

Implemented:

- Added `@aether3d/renderer-webgpu` with asynchronous adapter/device acquisition, WGSL compilation diagnostics, shared uniform/pipeline layouts, explicit device-loss reporting, and `recover()` / reinitialization support after device loss.
- Added real GPU geometry/UV/normal/tangent/uniform buffers, triangle rendering, `opaque`/`mask`/`blend` alpha modes with back-to-front transparent draw sorting and `front`/`double` face culling, 8-bit RGBA texture upload/sampling with sRGB/linear formats and sampler settings, texture version refresh/disposal, geometry cache invalidation, render targets, resize-aware depth attachments, and disposal listeners for meshes/geometries/targets.
- Added `RenderTarget2D` color sampling in WebGPU with same-renderer ownership, depth-only rejection, and active-target feedback-loop validation.
- Added `MeshLambertMaterial` and `MeshStandardMaterial` (GGX metallic-roughness PBR) shading with inverse-transpose normal transforms, tangent-space normal maps (`normalScale`), `metallicRoughnessMap`, ambient contribution, and up to four directional lights. Missing vertex normals and tangents are generated by the geometry API when indexed position/normal/uv attributes are present; unsupported visible light types and directional shadows fail explicitly.
- Integrated explicit `renderer: 'webgpu'` selection into `Engine`; callers must await initialization. `renderer: 'auto'` remains WebGL2 until parity is broader.
- Updated `examples/web/main.ts` (`/?renderer=webgpu`) to render `MeshStandardMaterial` with normal mapping and alpha-blended `double`-sided geometry on WebGPU.

Validation:

- `corepack pnpm check` — passed: strict workspace typecheck/build and 42/42 Node tests (including 6 renderer tests covering WebGPU `MeshStandardMaterial`, alpha blending/sorting, `RenderTarget2D` sampling/feedback-loop/ownership validation, lighting limits, and `recover()` after simulated device loss).
- Note: Live WebGPU browser pixel verification for the new PBR, alpha-blend, and `RenderTarget2D` sampling paths was not run in this session (Node tests exercised a mock WebGPU device/surface harness).

Known boundaries: WebGPU currently supports `MeshBasicMaterial`, `MeshLambertMaterial`, and `MeshStandardMaterial` with `opaque`/`mask`/`blend` alpha modes, optional 8-bit RGBA base-color/normal/metallic-roughness maps (or `RenderTarget2D` base-color maps) with matching float32 UVs, ambient lighting, and up to four directional lights. Visible point, spot, and hemisphere lights and directional shadow casting are rejected. Float textures, mipmap generation, environment-image lighting, multisampling, instancing, and shadows are unsupported. WebGPU is opt-in and not the automatic backend.

## Phase 6 — Modular Library Ecosystem Expansion (IN_PROGRESS)

Implemented:

- Added workspace validation and circular-dependency detection in `scripts/validate-workspace.mjs` (`corepack pnpm validate` + CI step in `.github/workflows/ci.yml`), plus `README.md` documentation across all 22 workspace packages.
- Added `@aether3d/utils` (`RingBuffer`, `ObjectPool`, `SeededRandom`, `Deferred`, `withTimeout`, `MovingAverage`, `assertCondition`).
- Added `@aether3d/shaders` (`ShaderLibrary`, `defaultShaderLibrary`, `preprocessShader` with GLSL ES 3.00 and WGSL chunks, `#include` cycle detection, and `#define` injection).
- Added `@aether3d/postprocessing` (`PostProcessComposer`, `ToneMappingPass`, `BloomPass`, `FXAAPass`, `VignettePass`) with ping-pong `RenderTarget2D` management and disposal.
- Added `@aether3d/serialization` (`SCENE_SCHEMA_VERSION`, `serializeScene`, `migrateScenePayload`, `deserializeScene`) for versioned scene graph, geometry, material, camera, and light roundtrips.
- Added `@aether3d/particles` (`ParticleEmitter`, `ParticleSystem`) with `Mesh`-backed indexed quad geometry updates and deterministic `SeededRandom` simulation.
- Added `@aether3d/testing` (`assertVectorClose`, `assertQuaternionClose`, `assertMatrixClose`, `assertGeometryValid`, `createTestScene`, `createMockRenderer`, `measureSync`).
- Added `@aether3d/plugins` (`PluginManager`) with semver compatibility checks, dependency validation, hook registration/emission, error rollback, and reverse-order teardown.
- Added `@aether3d/terrain` (`Noise2D`, `Heightmap`, `TerrainChunk`), `@aether3d/navigation` (`NavGrid` A* pathfinding, `NavAgent`), `@aether3d/profiler` (`Profiler`), `@aether3d/cli` (`createProject`, `runCli`, `listTemplates`, `runDoctor`), and `@aether3d/editor` (`EditorSession`, `EditorHistory`, undo/redo commands, isolated play mode).
- Added `@aether3d/assets` (`AssetRegistry` dependency graph, ref-counting, progress, cancellation), `@aether3d/water` (`WaterSurface` animated wave mesh), `@aether3d/ui` (`UIRoot`, `UILabel`, `UIButton`, `UIProgressBar`), and `@aether3d/networking` (`WebSocketTransport`, `LoopbackTransport`, `NetworkChannel`, `StateReplicator`).
- Added `PhysicsBackend` adapter interface in `@aether3d/gameplay`, `@aether3d/ai` (`BehaviorTree`, `StateMachine`, `UtilitySelector`), `@aether3d/loaders` (`parseObj`, `parseStl`), `scripts/audit-dependencies.mjs`, and the 5 ecosystem governance/audit documents (`LIBRARY_ECOSYSTEM.md`, `LIBRARY_AUDIT.md`, `LIBRARY_ROADMAP.md`, `DEPENDENCY_POLICY.md`, `LIBRARY_COMPATIBILITY.md`).
- Added `@aether3d/prefabs` (`PrefabRegistry`), `@aether3d/inventory` (`ItemRegistry`, `Inventory`), `@aether3d/quests` (`QuestRegistry`, `QuestTracker`), `@aether3d/save` (`SaveManager`, `MemorySaveStorage`, `LocalStorageSaveStorage`), `@aether3d/survival` (`SurvivalStats`, `CraftingStation`), and Part 24 tracking matrices (`GAME_FEATURE_MATRIX.md`, `PACKAGE_INTEGRATION_MATRIX.md`, `PLATFORM_COMPATIBILITY.md`, `PERFORMANCE_REPORT.md`, `KNOWN_ISSUES.md`).
- Added `@aether3d/modeling` (`EditableMesh` with `extrudeFace`, `insetFace`, `subdivide`), `@aether3d/visual-scripting` (`ScriptGraph`), `@aether3d/exporters` (`exportObj`, `exportBinaryStl`), the reference survival game integration test (`tests/survival-game.test.mjs`), `TEST_REPORT.md`, and `KNOWN_LIMITATIONS.md`.
- Added Three.js & Babylon.js parity tracking documents (`THREEJS_FEATURE_INVENTORY.md`, `BABYLON_FEATURE_INVENTORY.md`, `AETHER3D_FEATURE_COVERAGE.md`, `PACKAGE_PARITY_MATRIX.md`, `FEATURE_GAP_ANALYSIS.md`) and implemented `CapsuleGeometry`, `TorusKnotGeometry`, `Raycaster`, `InstancedMesh`, `MeshPhysicalMaterial`, `ShaderMaterial`, and `FirstPersonControls`.
- Completed QA verification & readiness reports (`FULL_LIBRARY_VERIFICATION.md`, `THREEJS_PARITY_AUDIT.md`, `BABYLON_PARITY_AUDIT.md`, `PACKAGE_COVERAGE_REPORT.md`, `AETHER3D_GAME_DEVELOPMENT_READINESS.md`), built the playable **Shadow Hollow** 3D survival horror game (`examples/web/horror.html`), and added the Phase 6 AA system stress test (`tests/aa-benchmark.test.mjs`).

## Next concrete tasks

1. Run live WebGPU browser verification for `MeshStandardMaterial`, alpha blending, and `RenderTarget2D` sampling, and add automated Playwright/browser conformance tests comparing WebGL2 and WebGPU canonical scenes.
2. Add PointLight, SpotLight, HemisphereLight, and directional shadow map support to WebGPU.
3. Expand filtered texture support with mipmap generation and float texture capabilities.
4. Enable `auto` WebGPU selection with WebGL2 fallback only after parity and browser conformance are verified.
5. Continue glTF animation/skin/morph import and versioned scene serialization as separate milestones.

## Repository/environment notes

- The initial inspection found no `.git` directory, so no Git status/history or local commit is available. No Git metadata was created.
- There is no configured lint script or CI workflow in the current workspace.
- WebGPU was verified in the available browser; broader browser/device and WebGPU fallback coverage remains unverified.
