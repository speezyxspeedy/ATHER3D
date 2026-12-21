# Aether3D Library Audit

Last updated: 2026-11-30

## Summary

- **Workspace packages**: 31 packages (+ `examples/web`), validated by `scripts/validate-workspace.mjs`.
- **Circular dependencies**: 0.
- **TypeScript**: Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`), `NodeNext` ESM modules, `tsc -b` composite builds.
- **Runtime third-party dependencies**: 0 (all runtime packages are self-contained; devDependencies are `typescript`, `vite`, and `@webgpu/types`).

## Findings & Status

| Area | Status | Notes |
| --- | --- | --- |
| Foundation (`math`, `utils`, `core`, `ecs`, `scene`) | `IN_PROGRESS` | Core math, events, ECS, scene graph, and utilities are implemented and tested; advanced spatial trees (BVH/octree) are planned. |
| WebGL2 Rendering (`renderer-webgl2`) | `IN_PROGRESS` | PBR, lighting, 4-cascade shadows, render targets, and frustum culling work; automated context-loss recovery tests are planned. |
| WebGPU Rendering (`renderer-webgpu`) | `EXPERIMENTAL` | Verified live in browser (`/?renderer=webgpu`) for `MeshStandardMaterial` + alpha blending; point/spot/hemisphere lights, shadows, and mipmaps are not yet implemented. |
| Post-processing (`postprocessing`, `shaders`) | `IN_PROGRESS` | Shader chunk library and composer graph exist; full WebGL2/WebGPU fullscreen pass execution binding is next. |
| Physics (`gameplay`) | `IN_PROGRESS` | Starter sphere/AABB physics works; `PhysicsBackend` adapter allows swapping in Rapier/Jolt without coupling core APIs. |
| Asset Loaders (`gltf`, `assets`) | `IN_PROGRESS` | Static glTF/GLB and `AssetRegistry` work; OBJ/STL/KTX2/Draco and glTF skeletal animation are planned. |
| Tooling (`cli`, `editor`, `profiler`, `testing`, `plugins`) | `IN_PROGRESS` | Headless/programmatic cores and CLI scaffolding work; browser visual editor shell is planned. |

## External Library Evaluation (Candidates)

| Candidate | License | Purpose | Recommendation |
| --- | --- | --- | --- |
| `@dimforge/rapier3d-compat` | Apache-2.0 | Rigid-body physics, joints, CCD | Integrate behind `PhysicsBackend` adapter when full 3D rigid-body/joints are needed. |
| `meshoptimizer` | MIT | Mesh vertex cache / simplification | Strong candidate for `@aether3d/geometry` optimization adapter. |
| `ktx-parse` / Basis Universal | Apache-2.0 | KTX2 GPU compressed textures | Candidate for `@aether3d/textures` compressed texture loader. |
| `typedoc` | Apache-2.0 | API reference generation | Candidate devDependency for Phase 14 docs generation. |
