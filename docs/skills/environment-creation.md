# Skill: Environment Creation

- **Packages**: `@aether3d/terrain`, `@aether3d/water`, `@aether3d/vegetation`, `@aether3d/textures`, `@aether3d/lighting`
- **Primary Symbols**: `Heightmap`, `Noise2D`, `TerrainChunk`, `WaterSurface`, `WaveSimulation2D`, `createGrassField`, `updateGrassFieldWind`
- **Workflow**:
  1. Generate heightfield chunks with `Heightmap.fromNoise` + `TerrainChunk`.
  2. Layer stylized or ocean `WaterSurface` meshes with `WaterRippleSystem`.
  3. Populate foliage using `scatterPointsOnGeometry` and `createGrassField` with wind and obstacle trampling.
  4. Configure outdoor sky-ground `HemisphereLight` + 4-cascade `DirectionalLight`.
