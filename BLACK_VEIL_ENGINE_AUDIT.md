# Project Black Veil — Engine Audit

Last updated: 2026-11-30

- **Rendering**: `@aether3d/renderer-webgl2` (PBR, normal maps, `MeshPhysicalMaterial` clearcoat + emissive, 4-cascade shadows, frustum culling).
- **World & Terrain**: `@aether3d/terrain` (`Noise2D`, `Heightmap`, `TerrainChunk`), `@aether3d/water` (`WaterSurface`), `@aether3d/textures` (procedural stone/wood/alien textures + Sobel normal maps).
- **Gameplay & AI**: `@aether3d/scene` (`Raycaster`, `SceneNode`), `@aether3d/ai` (`StateMachine`), `@aether3d/navigation` (`NavGrid`, `NavAgent`), `@aether3d/particles` (`ParticleEmitter`), `@aether3d/quests`, `@aether3d/survival`, `@aether3d/save`, `@aether3d/profiler`, `@aether3d/rendering` (`QUALITY_PROFILES`).
