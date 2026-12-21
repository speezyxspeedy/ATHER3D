# Skill: UV Engineering

- **Packages**: `@aether3d/textures`, `@aether3d/geometry`
- **Primary Symbols**: `generateBoxProjectionUvs`, `computeUvMetrics`, `UVAnalysisReport`
- **Workflow**:
  1. Generate clean UV coordinates via `generateBoxProjectionUvs(geometry, { packAtlas: true })` (0% island overlap across 3x2 cells) or `{ scale }` for tiling world textures.
  2. Inspect quality via `computeUvMetrics(geometry, textureSize)` checking `islandCount`, `coverageAreaRatio`, `overlapRatio`, `averageTexelDensity`, and `stretchRatioMax`.
  3. Always recompute tangents (`geometry.computeTangents()`) after updating UVs on indexed meshes.
