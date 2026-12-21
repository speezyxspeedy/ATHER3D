# Skill: Anime & Stylized Rendering

- **Packages**: `@aether3d/materials`, `@aether3d/shaders`, `@aether3d/shader-graph`, `@aether3d/water`
- **Primary Symbols**: `MeshToonMaterial`, `STYLIZED_ART_PROFILES`, `createStylizedToonMaterial`, `STYLIZED_SHADER_CHUNKS`, `STYLIZED_WATER_PRESETS`, `createAnimeToonGraph`, `createAnimeHairGraph`
- **Workflow**:
  1. Select art-directed lighting profiles from `STYLIZED_ART_PROFILES` (`genshin_character`, `genshin_hair`, `genshin_environment`, `anime_cloth`, `stylized_foliage`) rather than flat unshaded colors.
  2. Pair warm directional key light with cool tinted `shadowTint` and tuned Fresnel rim highlights (`rimPower`, `rimStrength`).
  3. Combine stylized water presets (`STYLIZED_WATER_PRESETS`) with soft shore Voronoi foam shaders.
