# Aether3D roadmap

Statuses describe verified repository behavior, not intent. Phase exit gates are not complete until their acceptance criteria pass.

## Phase 0 — Repository foundation

- Dependencies: workspace/package manager and existing source tree.
- **IN_PROGRESS** — Maintain the pnpm workspace, strict TypeScript builds, tests, and governance documents.
- **PLANNED** — Add repeatable CI, lint/format checks, Git metadata, and clean-checkout installation verification.
- Acceptance: clean install, typecheck, tests, build, browser example, and CI all pass.

## Phase 1 — Core and math

- Dependencies: Phase 0 package/build foundation.
- **IN_PROGRESS** — Math primitives, events, engine lifecycle, and fixed/variable update scheduling exist.
- **PLANNED** — Complete clock/pause/resume behavior, diagnostics/logging, deterministic ownership, and numerical edge-case coverage.
- Acceptance: core/math packages build independently; lifecycle, timing, and numerical boundary tests pass.

## Phase 2 — Scene graph and ECS

- Dependencies: Phase 1 math and event lifecycle.
- **IN_PROGRESS** — Hierarchical nodes, transforms, cameras, ECS storage/systems, and canonical scene-node links exist.
- **PLANNED** — Add versioned scene serialization/migrations, prefabs, stable identity, tags/layers integration, and reload tests.
- Acceptance: create, mutate, serialize, reload, and traverse a nontrivial scene while preserving supported references and transforms.

## Phase 3 — WebGL2 rendering foundation

- Dependencies: Phase 1 math, Phase 2 scene/camera, and Phase 4 CPU geometry/material contracts.
- **IN_PROGRESS** — WebGL2 context, shaders, buffers, textures, materials, render targets, sorting/culling, and GPU disposal are implemented.
- **PLANNED** — Add context-loss recovery and automated rendered-frame/resource-leak regression coverage.
- Acceptance: browser tests verify rendered frames, resize, errors, resource cleanup, and context recovery.

## Phase 4 — Geometry, cameras, textures, and materials

- Dependencies: Phase 1 math and Phase 3 renderer-facing interfaces.
- **IN_PROGRESS** — Procedural primitives, UVs, normals/tangents, bounds, cameras/controls, textures, and baseline material models exist.
- **PLANNED** — Expand production texture/color management, shader variants/custom materials, and geometry coverage.
- Acceptance: examples render correctly; numerical, lifecycle, and material regressions pass.

## Phase 5 — Lighting, shadows, PBR, and WebGPU

- Dependencies: renderer contract, scene/camera matrices, geometry/material/texture packages, and a WebGPU-capable browser for visual checks.
- **IN_PROGRESS** — WebGL2 supports baseline lighting, GGX metallic-roughness shading, and cascaded directional shadows. WebGPU supports `MeshBasicMaterial`, `MeshLambertMaterial`, and `MeshStandardMaterial` (GGX metallic-roughness, normal maps, metallic-roughness maps), `opaque`/`mask`/`blend` alpha modes, `front`/`double` culling, `RenderTarget2D` sampling with ownership/feedback-loop checks, device-loss recovery (`recover()`), ambient plus up to four directional lights, and byte RGBA maps.
- **PLANNED** — Add WebGPU point/spot/hemisphere lights, shadows, mipmap/float textures, and live browser backend conformance tests.
- **PLANNED** — Select WebGPU automatically with explicit WebGL2 fallback only after feature parity is verified.
- Acceptance: canonical scenes render on both backends and documented differences/capabilities are tested.

## Phase 6 — Assets and serialization

- Dependencies: scene, geometry, material, texture, and asset-lifecycle packages.
- **IN_PROGRESS** — Static glTF/GLB parsing, hierarchy, standard material textures, external-resource loading, and deterministic disposal.
- **PLANNED** — Add glTF animation/skin/morph support, dependency tracking, versioned scene/project serialization, and migrations.
- Acceptance: representative real assets load, display, save/reload, and release all owned resources.

## Phase 7 — Animation and skinning

- Dependencies: scene-node transforms, gameplay animation timing, and static glTF importer.
- **IN_PROGRESS** — Transform keyframe clips, interpolation, looping, and playback.
- **PLANNED** — Add glTF animation channels, skeletons, skin weights, blend shapes, blending/actions, and events.
- Acceptance: an animated imported model plays and blends in an example with timing and disposal tests.

## Phase 8 — Physics and gameplay

- Dependencies: math, fixed-step core loop, ECS, and scene-node lifecycle.
- **IN_PROGRESS** — Fixed-step sphere/AABB collision, spatial hash, raycasts, input actions, and asset cache; a playable Crystal Run sample exercises keyboard/gamepad movement, jumping, collision, pickups, pause, and a win condition.
- **PLANNED** — Review/replace starter physics with a vetted adapter; add character control, angular dynamics, joints, touch, contexts, and persistence.
- Acceptance: an interactive physics/gameplay example passes collision, lifecycle, and input behavior tests.

## Phase 9 — Audio, particles, and postprocessing

- Dependencies: browser audio lifecycle, renderer resource contracts, and gameplay update loop.
- **IN_PROGRESS** — Web Audio decode, voices, spatial emitters, and listener updates.
- **PLANNED** — Add audio buses/effects/streaming, CPU/GPU particles, and a postprocessing graph.
- Acceptance: audio/effects examples exercise resource ownership and browser lifecycle.

## Phase 10 — Terrain and navigation

- Dependencies: geometry, materials, scene, and spatial query primitives.
- **PLANNED** — Add noise/heightmap terrain, chunk LOD, terrain materials, sky/fog/water, A*, and navigation agents.
- Acceptance: terrain/navigation examples work with documented scale and performance limits.

## Phase 11 — Visual editor

- Dependencies: scene/project serialization, runtime, picking, and asset APIs.
- **PLANNED** — Add project model, runtime-connected viewport, hierarchy, inspector, gizmos, picking, assets, save/load, undo/redo, and play isolation.
- Acceptance: users can author, save, reopen, and play a scene using actual runtime objects.

## Phase 12 — Networking, scripting, and plugins

- Dependencies: stable lifecycle, serialization, and versioned public APIs.
- **PLANNED** — Add typed script lifecycle, compatibility-versioned plugin API, transport abstraction, replication, and a test-server sample.
- Acceptance: a documented plugin works and a multiplayer sample connects to an explicitly provisioned test server.

## Phase 13 — Cross-platform and optimization

- Dependencies: stable WebGL2/WebGPU runtime, browser matrix, and profiling instrumentation.
- **PLANNED** — Add mobile input/render profiles, desktop packaging, recovery, instancing/batching/LOD, profiling, benchmarks, compatibility, and security audits.
- Acceptance: repeatable platform matrix and benchmarks exist; no known critical defects remain.

## Phase 14 — Release readiness

- Dependencies: all applicable implementation phases and platform validation.
- **PLANNED** — Review stable API/semver, getting-started/API docs, ten maintained examples, CI matrix, package export tests, migration and release checklists.
- Acceptance: clean-install release checks pass and every limitation is explicit.

## Current task

Continue the WebGPU backend with broader materials and automated/browser coverage. Keep the experimental capability boundaries explicit; do not describe the engine as production-complete until all required exit gates pass.
