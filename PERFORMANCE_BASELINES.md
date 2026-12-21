# Performance Baselines

- **Total Compiled Footprint**: `1584.3 KiB` across all 44 `packages/*/dist` directories (`scripts/audit-dependencies.mjs`).
- **Node Unit Test Suite**: 76 root tests run in ~4.9s; specialized graphics/vehicle suites run in ~0.3–1.4s each.
- **Physics Timestep**: `@aether3d/vehicles` runs at a deterministic 120 Hz (`1/120`s) fixed timestep with sub-step accumulator.
- **Quality Profiles**: `@aether3d/rendering` `QUALITY_PROFILES` (`low`, `medium`, `high`, `ultra`) scale shadow resolution, pixel ratio, and post-processing budgets.
