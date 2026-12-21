# AETHER3D ARCHITECTURE & ENGINEERING DECISIONS

## ADR-001 — Zero External Runtime Dependencies & Self-Contained Algorithms
- **Decision**: Maintain strict zero-dependency policy in all runtime packages (`scripts/audit-dependencies.mjs`). Adapt published graphics algorithms cleanly in native TypeScript, GLSL ES 3.00, and WGSL.
- **Reason**: Preserves bundle control, deterministic testing without browser/bundler hacks, and full ownership over WebGL2/WebGPU shader pipelines.

## ADR-002 — Reusable Engine Subsystems Outside Domain Packages (`vehicles`, `fps`)
- **Decision**: New systems (`SceneVisualAdvisor`, `WeatherController`, `EnvironmentGenerator`, `LODGroup`, `MeshBVH`, `DestructibleObject`, POM/Triplanar/Wetness shaders, `DepthOfFieldPass`, `VolumetricFogPass`, `MotionBlurPass`) must reside cleanly in `@aether3d/*` core libraries and never inside `examples/web/fps*` or `@aether3d/vehicles`.
- **Reason**: Enables any game (RPG, racing, architectural viz, stylized adventure, tactical shooter) and AI coding agent to compose capabilities cleanly.

## ADR-003 — WebGL2 Texture Unit Assignment Budget
- **Decision**: Reserve WebGL2 sampler slots deterministically:
  - `TEXTURE0`: `uBaseMap`
  - `TEXTURE1`: `uShadowMap`
  - `TEXTURE2`: `uNormalMap`
  - `TEXTURE3`: `uMetallicRoughnessMap`
  - `TEXTURE4`: `uAoMap`
  - `TEXTURE5`: `uDetailNormalMap`
  - `TEXTURE6`: `uHeightMap` (for Parallax Occlusion Mapping — Cycle 2)
  - `TEXTURE7`: `uEnvironmentMap` (equirectangular HDR reflection IBL — Cycle 2)
  - `TEXTURE8+`: Custom `ShaderMaterial` user samplers
- **Reason**: Guaranteed within WebGL2 minimum `MAX_TEXTURE_IMAGE_UNITS` (`16`) on all hardware without sampler collision.

## ADR-004 — Honest Status Classification & Verification Gate
- **Decision**: Features only transition to `VERIFIED` after unit tests, workspace validation, live Chromium WebGL2 visual rendering in a benchmark lab or `fps.html`, and zero console/WebGL errors.
