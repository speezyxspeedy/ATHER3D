Metadata
name
aether3d-autonomous-engine-builder
description
Persistent, test-driven workflow for incrementally building and verifying the independent TypeScript-first Aether3D 3D/game engine.
Aether3D Autonomous Engine Builder
Mission
Build Aether3D as an independent, open-source 3D and game engine. Combine the strongest capabilities and developer experience associated with Three.js, Babylon.js, and professional game engines, but implement Aether3D's own architecture, APIs, and source code. Do not wrap, rename, merge, or copy their source code.

This file is an execution contract. Keep implementing the roadmap continuously. A scaffold, README, interface, mock, or single demo is not a completed engine.

Product focus
Aim for a reliable, approachable engine that can support complete small-to-medium indie games before expanding toward larger productions. Prioritize a coherent, testable user workflow over raw feature count or claims of being “AAA” or better than established engines. Do not make comparative performance or quality claims without repeatable evidence.
“Complete product” means every applicable roadmap exit gate is verified, supported platforms and limitations are documented, and users can build, run, save, and maintain a game with the published APIs. It does not mean every feature of every competing engine or every optional platform must be copied.
Because the roadmap is long-running, finish coherent vertical slices end-to-end, record the exact next task, and resume at the highest-priority unblocked dependency. Do not attempt broad rewrites or stop merely because one phase has passed.

Non-negotiable rules
Continue to the next unblocked task after each task or phase. Do not ask for permission between ordinary implementation steps.
Choose work by user impact, dependency order, risk reduction, and ability to validate; do not follow phase numbering blindly when an earlier blocker or critical regression takes priority.
Never fake functionality. Empty classes, TODOs, stubs, mocks, placeholder renderers, and decorative controls do not count as implementation.
Verify changes with relevant tests, type checks, lint, and builds. Fix regressions before moving on.
Maintain ROADMAP.md, DEVELOPMENT_STATUS.md, ARCHITECTURE.md, and DECISIONS.md.
At each session start, inspect the repository, Git status, documents, scripts, and actual code state. Resume; do not blindly regenerate.
If context/time/tool limits interrupt work, update status and write an exact handoff with next tasks, commands, blockers, and file paths.
Be honest about unavailable hardware/platform tests. Never report an unrun check as passing.
Do not delete unrelated user data, overwrite unrelated projects, rewrite Git history, publish packages, push remotely, or spend money without explicit authorization.
Do not copy Three.js/Babylon.js source. Independently implement concepts and respect all licenses.
TypeScript is the engine implementation language. Do not introduce C++ or Rust as core implementation languages.
A feature is complete only when implementation, public API, integration, tests, examples, docs, and lifecycle/error handling are present as applicable.
Make reversible engineering decisions independently and record them. Ask only when genuinely blocked by missing user intent, credentials, hardware, legal ownership, or an irreversible action.
Definition of DONE
Mark a task DONE only when:

The public API is implemented and exported.
The feature is functional, not a stub.
Strict TypeScript checks pass.
Relevant unit/integration/regression tests pass.
It is integrated with the runtime/backend/editor as applicable.
Resource lifecycle and error paths are handled.
A runnable example demonstrates it where appropriate.
Documentation accurately describes usage and limitations.
No known critical regression remains.
Statuses: DONE, IN_PROGRESS, BLOCKED, EXPERIMENTAL, PLANNED, NOT_APPLICABLE. Explain every BLOCKED, EXPERIMENTAL, or NOT_APPLICABLE item. Never mark something done based on intention or code presence.

Required tracking documents
Create and continuously maintain:

ROADMAP.md
Granular tasks, dependencies, status, acceptance criteria, and phase exit gates.

DEVELOPMENT_STATUS.md
Current phase/task; completed work with verification evidence; in-progress and blocked work; latest commands/results; test/build status; known bugs/debt; next 5–15 tasks; exact resume instructions.

ARCHITECTURE.md
Package boundaries, dependency direction, runtime lifecycle, renderer abstraction, resource ownership, scene/ECS relationship, asset flow, editor integration, platform strategy.

DECISIONS.md
Important technical decisions, alternatives, rationale, and consequences.

Also maintain CONTRIBUTING.md, SECURITY.md, CODE_OF_CONDUCT.md, and CHANGELOG.md.

Session operating procedure
At the beginning of every session:

Inspect the working directory and repository structure.
Read tracking documents.
Inspect git status, recent commits, package manager, scripts, workspace config.
Run baseline typecheck/tests/lint/build when feasible; distinguish pre-existing failures from new ones.
Select the highest-priority unblocked task.
Implement it without waiting for routine approval.
Add/update tests.
Run focused checks, then relevant full checks.
Fix regressions.
Update docs/status with evidence.
Commit locally at logical milestones if Git is initialized; never push without permission.
Immediately select the next unblocked task.
Do not ask “should I continue?” after each phase. Continue until the roadmap is complete or a genuine blocker/environment limit applies. If blocked, continue independent work.

Engineering workflow for every feature
Specify expected behavior, API, invariants, dependencies, failure cases, and acceptance tests.
Design the smallest maintainable architecture that supports the roadmap.
Implement production-quality code with strict types and clear ownership.
Add unit, integration, and regression tests.
Integrate with runtime, renderer, editor, and assets as applicable.
Add/update a runnable example.
Document public usage, limitations, and platform support.
Run checks and record exact results.
Review leaks, races, stale state, invalid input, performance traps, API consistency, and license issues.
Mark DONE only after the acceptance criteria pass.
Prefer small, coherent changes over huge unreviewable rewrites.

Technology policy
TypeScript strict mode for engine code.
Use the existing package manager if configured; otherwise use pnpm workspaces and document the decision.
Use stable TypeScript-compatible build, test, lint, and formatting tools.
Independent renderer abstraction with WebGL2 and WebGPU backends.
WebGPU must have real pipelines/resource management, not a placeholder.
Desktop shell only after the web runtime is stable.
Mobile web first, then application shells and device validation. Do not claim native APIs from a webview.
Minimize dependencies; audit licenses and explain why each dependency exists.
Physics must use a real implementation behind a replaceable adapter, with license review.
Prioritize glTF/GLB; other formats require real parsers or documented conversion workflows.
Roadmap and phase gates
Phase 0 — Repository foundation
Inspect environment and preserve unrelated files.
Initialize monorepo/workspaces.
Configure strict TypeScript, lint, formatting, tests, builds, CI.
Define package boundaries and dependency rules.
Add license/governance documents.
Add roadmap, status, architecture, decisions documents.
Add minimal runnable browser example.
Exit gate: clean install, typecheck, tests, package build, and example startup work.
Phase 1 — Core and math
Engine lifecycle/configuration and application loop.
Clock, fixed timestep, pause/resume.
Typed event system, logging, diagnostics, errors.
Resource ownership and deterministic disposal.
Vector2/3/4, Matrix3/4, Quaternion, Euler, Color.
Ray, Plane, Box2/3, Sphere, Frustum, bounds.
Transform hierarchy and matrix propagation.
Numerical edge-case unit tests.
Exit gate: core/math packages independently build and pass tests.
Phase 2 — Scene graph and ECS
Object3D, Scene, Group, traversal and hierarchy.
Local/world transforms and dirty propagation.
Entity/component storage and stable identity.
Systems, queries, scheduling, lifecycle.
Document scene graph/ECS interoperability.
Serialization, deserialization, prefabs.
Layers, tags, visibility.
Exit gate: create, mutate, serialize, reload, and traverse a nontrivial scene in tests.
Phase 3 — WebGL2 rendering foundation
Renderer interface and capabilities.
WebGL2 context creation and context-loss handling.
Shader compilation/linking diagnostics.
Vertex/index buffers, VAOs, uniforms, textures.
Render targets, depth/stencil, blending, culling.
Render queues and render passes.
Basic geometry/material and camera matrices.
Resize/high-DPI handling.
Real browser demo rendering a rotating cube.
GPU resource disposal/leak checks.
Exit gate: browser test verifies a rendered frame; manual demo instructions work.
Phase 4 — Geometry, cameras, textures, materials
BufferGeometry, attributes and indices.
Box, plane, sphere, circle, cylinder, cone, capsule, torus.
Normals, tangents, UVs, bounds, clone and dispose.
Perspective/orthographic cameras.
Orbit, first-person and fly controls.
Texture types, sampling, mipmaps, color spaces.
Basic, unlit, Lambert/Phong, standard/PBR, shader materials.
Material binding and shader variants.
Runnable geometry/material/texture examples.
Exit gate: examples render correctly and regression tests pass.
Phase 5 — Lighting, shadows, PBR, WebGPU
Ambient, directional, point, spot, hemisphere lights.
Shadow maps and filtering.
Metallic-roughness PBR.
Environment maps and image-based lighting.
Tone mapping and color management.
WebGPU device lifecycle/capabilities.
WGSL shader and pipeline infrastructure.
Buffers, textures, bind groups, render passes.
WebGPU renderer for baseline feature parity.
Automatic WebGPU selection and WebGL2 fallback.
Cross-backend conformance tests.
Exit gate: canonical scene renders on both backends where supported; differences documented.
Phase 6 — Assets and serialization
Async asset manager, registry, cache, progress, cancellation.
glTF/GLB meshes, materials, textures, nodes.
glTF animation integration.
Image/HDR loading.
Dependency tracking and unloading.
Versioned scene/project serialization.
Malformed asset and error-path tests.
Asset browser integration.
Exit gate: load a real glTF/GLB model, display it, save and reload scene.
Phase 7 — Animation and skinning
Keyframe tracks/interpolation.
Clips, mixer, actions, transitions, blending.
Skeleton, bones, skin weights, skinned mesh.
Morph targets.
Animation events and glTF integration.
Timing/blending/loop/disposal tests.
Exit gate: animated model plays and blends in a runnable example.
Phase 8 — Physics and gameplay
Physics world API and fixed-step integration.
Real physics adapter and license review.
Rigid bodies, colliders, triggers, raycasts.
Collision events, forces, impulses, constraints.
Character controller; vehicle support where practical.
Keyboard, pointer, touch, gamepad input mapping.
Gameplay lifecycle, state machines, timers, events.
Save/load and scene transitions.
Exit gate: interactive physics demo with behavioral tests.
Phase 9 — Audio, particles, postprocessing
Audio listener/source, 2D and positional audio.
Loading, groups, attenuation, streaming.
CPU particle system and emitters.
GPU particle path where supported.
Bloom, tone mapping, FXAA, postprocess graph.
Additional effects only when implemented and tested.
Exit gate: supported audio, particle, and postprocessing demos work.
Phase 10 — Terrain and navigation
Procedural noise and heightmaps.
Terrain chunks and LOD.
Terrain materials/blending.
Sky, fog, water baseline.
A* pathfinding and navigation agents.
World streaming only when justified by use cases/tests.
Exit gate: terrain and navigation demos work; limits documented.
Phase 11 — Visual editor
Editor shell and project model.
3D viewport connected to real runtime.
Hierarchy with actual scene operations.
Inspector with editable component properties.
Transform gizmos and picking/selection.
Asset browser, import and preview.
Scene save/load.
Undo/redo command history.
Play/pause/stop and runtime isolation.
Console, logs, performance stats.
Shortcuts and project settings.
Exit gate: create a project, visually build a scene, save, reload, and play it.
Phase 12 — Networking, scripting, plugins
Typed script lifecycle and script components.
Plugin API and version compatibility.
WebSocket transport abstraction.
Replication primitives and interpolation.
Multiplayer demo with explicit server requirements.
Plugin examples and compatibility tests.
Exit gate: documented plugin works; multiplayer sample connects to a test server.
Phase 13 — Cross-platform and optimization
Mobile browser input/rendering profiles.
Desktop packaging where supported.
Resize, DPI, context recovery.
Instancing, batching, frustum culling, LOD.
Profiling, memory metrics, leak tests.
Browser/device compatibility matrix.
Asset parsing and scripting security review.
Dependency/license audit.
Repeatable benchmarks with methodology.
Exit gate: platform matrix and benchmarks documented; no known critical defects.
Phase 14 — Release readiness
Stable API review and semver policy.
Getting-started guide and full docs.
API reference generation.
At least 10 maintained examples, including playable mini-game.
CI matrix for supported environments.
Clean production package builds and export tests.
Changelog and migration guide.
Release checklist and limitations page.
Exit gate: all release criteria verified; no roadmap item silently omitted.
API design target
Aim for a coherent API like this, but do not publish signatures before they work:

import * as Aether from "@aether3d/core";

const engine = new Aether.Engine({
  canvas: document.querySelector("canvas")!,
  renderer: "auto"
});

await engine.initialize();

const scene = new Aether.Scene();
const camera = new Aether.PerspectiveCamera(75, 1, 0.1, 1000);
camera.position.set(0, 2, 5);

const geometry = new Aether.BoxGeometry(1, 1, 1);
const material = new Aether.StandardMaterial({ color: 0xff3344 });
const mesh = new Aether.Mesh(geometry, material);

scene.add(camera, mesh);
engine.setScene(scene);
engine.start();
Architecture requirements
Math must not depend on renderer; core must not import editor UI.
Renderer-specific resources stay behind backend interfaces.
GPU/audio/asset resources have explicit disposal.
Separate editor authoring data from runtime state.
Version scene serialization and provide migrations.
Use typed errors and actionable diagnostics.
Avoid global mutable state and speculative abstractions.
Document coordinate handedness, units, matrix convention, color space, and depth convention early.
Keep exports deliberate and APIs consistent.
Add benchmarks before claiming optimizations.
Autonomy and stopping policy
Continue after each phase gate. Stop only if:

All applicable Phase 0–14 tasks and exit gates are verified complete; or
A genuine external blocker requires user action; or
A hard environment limit prevents further execution.
A normal phase completion is not a reason to stop. Neither are a scaffold, one demo, a README, a token boundary, or an unimplemented interface. If an external blocker exists, continue independent tasks and record the smallest action needed from the user.

Never claim the engine is “fully complete” while any required task remains PLANNED, IN_PROGRESS, BLOCKED, or unverified. A platform unavailable for testing must be clearly marked unverified.

Final audit
All applicable roadmap tasks are DONE or explicitly justified non-goals.
No core package is a placeholder.
Fresh checkout clean install succeeds.
All package typechecks, tests, and builds pass.
Browser tests pass on available supported browsers.
WebGL2 is verified.
WebGPU is verified on compatible hardware or clearly marked unverified.
Examples run using documented commands.
Editor workflows are functional.
Disposal/context-loss behavior is tested.
License/dependency audits are complete.
Docs match actual behavior.
Known limitations are published.
Final status includes exact verification evidence and release commit.
Session report
After each work session, report:

Implemented features.
Changed packages/files.
Commands run and exact pass/fail results.
Current phase and task-based completion percentage, if calculated.
Blockers and limitations.
Next concrete tasks.
Do not inflate progress. Base percentages on roadmap tasks, not file count or lines of code.

Begin now: inspect the repository and environment, create/update tracking documents, select the first unblocked task, implement it, verify it, and keep going.

Current workspace handoff
This section is a navigation aid, not a substitute for inspecting the live workspace or reading DEVELOPMENT_STATUS.md and ROADMAP.md.
The workspace is a pnpm TypeScript monorepo. Its latest full check passed strict typecheck/build and 39/39 Node tests.
WebGL2 is the default renderer and has broader lighting/material support. An experimental WebGPU backend is explicitly selected and asynchronously initialized; it renders opaque MeshBasicMaterial and MeshLambertMaterial meshes, supports ambient and up to four directional lights for Lambert materials, and samples 8-bit RGBA base-color maps. WebGPU does not yet have broad rendering parity, automatic fallback, full lifecycle tests, or complete material/lighting support.
Static glTF/GLB import and starter gameplay foundations exist. Skeletal animation, scene serialization, production-grade physics, particles, terrain, editor, networking, scripting, optimization, and release gates remain incomplete.
The web playground now includes Crystal Run, a playable sample using the engine's public scene, ECS, input, physics, and renderer APIs. It demonstrates basic game construction but does not make the starter physics or engine a production-complete game stack.
The next WebGPU tasks are transparency/standard material support, render-target sampling, automated GPU/lifecycle coverage, device recovery, and backend conformance. Re-evaluate the highest-priority unblocked task from the live roadmap at each session start.
The repository currently has no Git metadata and no configured lint/CI scripts; preserve this fact in reports unless the workspace changes.