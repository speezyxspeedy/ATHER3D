# AETHER3D — AAA VISUAL INTELLIGENCE & RENDERING ROADMAP

Status values: `NOT_IMPLEMENTED`, `RESEARCH_REQUIRED`, `PLANNED`, `IMPLEMENTING`, `EXPERIMENTAL`, `IMPLEMENTED_UNVERIFIED`, `IMPLEMENTED_AND_TESTED`, `VERIFIED`.

---

## Cycle 1 — AI Scene Intelligence & Automated Diagnostics (`PLANNED` -> next)
- Build `SceneVisualAdvisor` (`analyzeSceneQuality`, `applySafeSceneFixes`) covering all 10 scene inspection vectors: placeholder materials, missing textures/repetition, geometry/normal/tangent/winding defects, lighting rig issues, missing atmosphere/fog, transparency overdraw, un-instanced draw-call batch candidates, missing LODs, suboptimal texture settings (colorSpace/mipmaps/anisotropy), and profiler bottlenecks.
- Expose structured telemetry and CLI/KnowledgeRegistry discovery.

## Cycle 2 — Extreme Surface Detail, Weather & Environment Reflection (`PLANNED`)
- Add `heightMap` + **Parallax Occlusion Mapping (POM)** (`parallaxScale`, `parallaxSteps`) to `MeshStandardMaterial` & `WebGL2Renderer` (`TEXTURE6`).
- Add **Triplanar World-Space Mapping** (`triplanar`, `triplanarScale`) in `WebGL2Renderer` for stretch-free cliffs, terrain, and stone architecture.
- Add global **Scene Weather & Dynamic Surface State** (`weatherWetness`, `weatherSnow`, `weatherWind`, `weatherTime`, `environmentMap`, `environmentIntensity`) driving GPU procedural rain puddles (mirror roughness drops, animated ripple rings, porous darkening) and upward slope snow accumulation, backed by reusable `WeatherController` (`@aether3d/engine` / `@aether3d/scene`).
- Wire optional **Equirectangular HDR Environment Map IBL** (`TEXTURE7`) and **Refraction/Transmission** Fresnel attenuation.

## Cycle 3 — Geometry Runtime, Spatial BVH, LOD & Destruction (`PLANNED`)
- Implement runtime **`LODGroup`** hierarchical distance-switching (`@aether3d/scene`).
- Implement **`BVH` Spatial Index** (`@aether3d/scene`) accelerating mesh & triangle ray queries.
- Implement **`DestructibleObject` & Voronoi/Planar Fracture Generator** (`@aether3d/gameplay` / `@aether3d/geometry`) with crack/damage transitions and pooled bouncing debris.
- Implement reusable **`EnvironmentGenerator`** (`@aether3d/engine` / `@aether3d/prefabs`) supporting configurable urban blocks, warehouses, interiors, roads/sidewalks/streetlamps, forests, cliffs, and waterfronts.

## Cycle 4 — Cinematic Post-Processing & Renderer Profiling (`PLANNED`)
- Implement **`DepthOfFieldPass`**, **`VolumetricFogPass`**, and reprojection-based **`MotionBlurPass`** in `@aether3d/postprocessing`.
- Extend `WebGL2Renderer.info` with `culledMeshes`, `instancedDrawCalls`, `textures`, `geometries`, `customPrograms`, and `shaderSwitches` alongside `Profiler` budget checks.

## Cycle 5 — Standalone Visual Benchmark Laboratories & FPS Integration (`PLANNED`)
- Create `examples/web/world-labs.html` spanning Urban + Weather/Rain Puddles, Natural Triplanar Cliffs + Water, Destruction + POM + `LODGroup`, and live AI Scene Advisor inspector.
- Integrate dynamic Weather, POM, Triplanar cliffs, `LODGroup`, and Destructible Crates into `examples/web/fps.html` via public APIs while preserving controls/gameplay, and visually verify everything in WebGL2 Chromium.

## Cycle 6 — Future High-Complexity Research (`RESEARCH_REQUIRED`)
- Full WebGPU feature parity (`InstancedMesh`, 4-cascade shadows, WGSL POM, screen-pass composer).
- Dynamic reflection cubemap probes, Real-Time GI / Radiance Cascades / DDGI, KTX2/Basis Universal GPU block compression, Hardware Occlusion Queries / WebGPU Compute Cluster Culling.
