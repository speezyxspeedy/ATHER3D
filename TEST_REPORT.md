# Aether3D Test Report

Last updated: 2026-11-30

## Automated Verification Suites

- **Workspace Validation (`node scripts/validate-workspace.mjs`)**: Verifies all package manifests, ESM exports, TypeScript project references, `README.md` files, and zero circular dependencies.
- **Dependency & License Audit (`node scripts/audit-dependencies.mjs`)**: Verifies permissive licenses across all workspace packages, zero unapproved external runtime dependencies, and reports compiled `dist/` footprint.
- **Strict Typecheck & Build (`corepack pnpm typecheck && corepack pnpm build`)**: Compiles all workspace packages and `examples/web` with `strict: true`, `noUncheckedIndexedAccess: true`, and `exactOptionalPropertyTypes: true`.
- **Node Test Suites (`node --test tests/*.test.mjs`)**: Covers math, ECS, scene/geometry, WebGL2/WebGPU renderer (mocked device harness), glTF/GLB, OBJ/STL loaders & exporters, modeling, visual scripting, shaders/postprocessing, serialization, particles, terrain, water, navigation, AI, UI, networking, CLI, editor, profiler, plugins, prefabs, inventory, quests, save, survival, and end-to-end survival game integration.
- **Live Browser Conformance**: Verified `examples/web` on desktop Chromium for both `/` (WebGL2) and `/?renderer=webgpu` (WebGPU) with zero console errors.
