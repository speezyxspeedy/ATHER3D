# Skill: PBR Texturing & Surface Baking

- **Packages**: `@aether3d/textures`
- **Primary Symbols**: `PBR_MATERIAL_PRESETS`, `generatePbrMaterialMaps`, `bakeSurfaceMapsFromHeight`, `packOrmTexture`, `applySurfaceWearOverlay`, `applyImperfectionLayers`
- **Workflow**:
  1. Generate calibrated base maps via `generatePbrMaterialMaps(presetId, size, seed)`.
  2. Bake AO, curvature, cavity, and packed ORM from heightfields using `bakeSurfaceMapsFromHeight`.
  3. Apply curvature-driven edge wear, rust pockets, water stains, scratches, and roughness smudges via `applyImperfectionLayers` + `applySurfaceWearOverlay`.
  4. Verify linear color space on `normal` and `metallicRoughness` maps (`colorSpace: 'linear'`) and `srgb` on `albedo`.
