# AETHER3D PERFORMANCE REPORT

## 1. Automated Static & Dist Budget Metrics (Verified)
- **Workspace Packages**: `44` packages, `0` circular dependencies (`scripts/validate-workspace.mjs`).
- **External Runtime Dependencies**: `0` (`scripts/audit-dependencies.mjs`).
- **Total Compiled Bundle Size (`dist/`)**: `4878.9 KiB` across all 44 packages (`0` circular deps, `0` external runtime deps).

## 2. Stylized World Studio CPU Benchmarks (Measured in Node.js)
- **Hand-Painted Material Texture Suite (`generateHandPaintedMaterialMaps`, 256x256 albedo/normal/roughness/AO)**: `133.41 ms`.
- **Stylized Japanese Valley Terrain (`generateStylizedTerrain`, 88x88 w/ river/pond carver, shrine spline, erosion, splat vertex colors)**: `86.38 ms`.
- **Japanese Architecture Assembly (`Torii` + `3-Tier Pagoda` + `Arched Bridge`)**: `45.35 ms`.
- **Seasonal Nature Scatter (`createStylizedNatureLayer`, instanced sakura, pines, broadleaves, shrubs, flowers, reeds, lilies, rocks, ferns, logs)**: `20.77 ms`.
- **Per-Frame Foliage Wind + 180-Petal Stylized VFX Simulation**: `0.232 ms/frame` avg (measured over `120` frames).

## 2. Project Forge Geometry, UV & Baking Benchmarks (Measured in Node.js)
- **QEM 3-Tier LOD Pyramid (`generateGeometryLodLevels`, 24x16 sphere `768` tris, `tests/project-forge-mesh-ops.test.mjs`)**: `68.99 ms` full decimation + repair (`2925 B` memory savings under `quantizeGeometryAttributes`).
- **Conformal UV Unwrap + Shelf Pack (`unwrapMeshConformalAndPack`, `tests/project-forge-assets-io.test.mjs`)**: `8.07 ms`.
- **High-to-Low 3D Cage Raycast Baker (`bakeHighToLowMaps` 48x48 `2x` SSAA + 4 AO rays + dilation)**: `257.51 ms` (`4377` cage ray hits).

## 2. Phase 2 CPU Simulation & Open-World Benchmarks (Measured in Node.js)
- **`CrowdSystem(1200 agents)` Distance-LOD Update (`tests/phase2-systems-qa.test.mjs`)**: `5.87 ms` avg per step (`940` rendered instances across LOD0/1/2 tiers + `260` distance-culled).
- **`WorldGenerator.generateWorldRegion(96m, 32res + 3D caves)` (`tests/phase2-world-sim.test.mjs`)**: `84.67 ms` full deterministic generation (`33x33` samples, biome vertex colors, cave mesh, scatter & POIs).
- **World Streaming Budget Control (`WorldStreamingManager`)**: Enforces configurable `maxLoadsPerFrame`, `unloadRadius`, and `maxResidentBytes` LRU eviction (`1 MB+` caps).
- **Destruction LOD (`DestructibleSystem` Phase 2)**: Skips shard spawning beyond `lodDistanceCutoff` and reduces burst counts at `> 0.5 * lodDistanceCutoff`.

## 2. Volumetric & Stylized Scaling Budgets (Implemented & Verified by Compilation/Unit Tests)
- **WebGL2 Dynamic Light Caps**: Maximum `4` directional (1 shadow-casting w/ up to `4` cascades `<= 2048px`), `4` visible `PointLight` slots (zero-intensity lights hidden cleanly in `WeatherController` so inactive lights never starve active beacons/lamps), `4` visible `SpotLight` slots.
- **Volumetric Raymarch Quality Presets (`VOLUMETRIC_QUALITY_PRESETS`)**:
  - `low`: `0.40x` resolution scale, `10` march steps
  - `medium`: `0.50x` resolution scale, `18` march steps
  - `high`: `0.55x` resolution scale, `24` march steps
  - `ultra`: `0.75x` resolution scale, `36` march steps
  - `cinematic`: `1.00x` resolution scale, `52` march steps
- **Pass Optimizations**: Temporal jitter/reprojection, distance-LOD volumetric noise, frustum-ahead culling of `FogVolume`s, and 5-tap depth-aware bilateral upsample cleanly in `VolumetricPass.ts`.
- **Inverted-Hull Outlines**: Submitted only when `material instanceof MeshToonMaterial && material.outlineWidth > 0 && material.alphaMode !== 'blend'`.

## 3. Live Chromium Benchmarks (Previously Measured vs Pending Re-Run)
- **Verified Live Chromium (`world-labs.html?v=2`, `1280x800`)**: `0` console/WebGL errors, `Shards: 20`, `Decals: 2`, `84/100 PRODUCTION` score, topbar right edge `1257.20 <= 1280`.
- **Verified Live Chromium (`fps.html?v=expanded` baseline, `High`)**: `26–28 FPS` software-composited WebGL2, `0` errors.
- **Verified Live Chromium (`volumetric-labs.html?v=1`)**: Scenarios 0, 1, 3, 4, 7, 8, 10, 11 ran with `0` WebGL shader errors (`right = 1257.20`); Scenario 2 hit a 5th-PointLight `RangeError` (fixed in source in v2).
- **Pending Live Browser Benchmark (`IMPLEMENTED_AND_TESTED`, live GPU re-check blocked)**: Live frame-time & FPS telemetry for `volumetric-labs.html` v2 (14 scenes), updated `fps.html` (volumetrics + Phase 2 + Forge rifle/arena assets), `stylized-labs.html` (10 scenes), `phase2-labs.html` (10 scenes), and `forge-labs.html` (18 scenes) awaits live browser access after `browser` subagent `RESOURCE_EXHAUSTED (429)` on `Model: "flash"`.
