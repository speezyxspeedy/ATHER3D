# AETHER3D — PERFORMANCE BASELINE

Recorded against clean build at start of expansion (`C:\Users\speedy\Desktop\llibrary`), measured honestly without extrapolation.

---

## 1. Automated Build, Audit & Test Suite Baseline
- **Workspace Validation** (`scripts/validate-workspace.mjs`): `44 packages, 0 circular dependencies, 0 errors`.
- **Dependency Audit** (`scripts/audit-dependencies.mjs`): `44 packages, 0 external runtime dependencies, 2632.0 KiB total dist/`.
- **Test Suites** (`corepack pnpm check` + `@aether3d/modeling test`):
  - Root Node test suite (`tests/*.test.mjs`): `88/88 passed` in `~2910–5322 ms`.
  - `@aether3d/modeling` suite (`packages/modeling/tests/*.test.mjs`): `5/5 passed` in `~319–625 ms`.

## 2. Live WebGL2 Chromium Telemetry Baseline (`examples/web/`)
Measured in headless Chromium at `1280x800` backing resolution against Vite dev server (`http://127.0.0.1:5173`):

- **Tactical FPS Benchmark (`fps.html?v=expanded`, `High` Quality Preset)**:
  - FPS observed during live yard engagement: **`26–28 FPS`** (headless software-composited WebGL2 with `2048` 4-cascade shadows, `SSAOPass`, `BloomPass`, `VolumetricLightShaftPass`, `ColorGradingPass`, `ToneMappingPass`, `VignettePass`, `FXAAPass`, `SharpenPass`).
  - Console / Page / WebGL errors: **`0`**.
- **Graphics & Texture Lab (`graphics-lab.html?v=2`)**:
  - Tab 1 (`Materials`): `14–17 FPS`, `89 draw calls`.
  - Tab 2 (`Textures & Weathering`): `13–22 FPS`, `65 draw calls`.
  - Tab 3 (`Shader & VFX Runtime`): `11–22 FPS`, `55–56 draw calls`.
  - Tab 4 (`Stylized & Water`): `19–21 FPS`, `70–71 draw calls`.
  - Max texture size capability reported: `16384`. Console / Page / WebGL errors: **`0`**.

## 3. Identified Performance Bottlenecks in Renderer / Scene
1. **No Culled/Batched Profiling Telemetry**: `WebGL2Renderer.info` reports only `{ drawCalls, triangles }`, hiding culled mesh count, instanced batch count, uploaded textures/geometries, and active shader programs.
2. **Linear Raycast / Picking Traversal**: `Raycaster.intersectObject` iterates every descendant mesh and every triangle linearly without a BVH spatial index.
3. **No Distance `LODGroup` Culling/Switching**: Distant high-triangle meshes submit full geometry rather than selecting simplified LOD meshes automatically.
