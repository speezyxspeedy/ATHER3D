# AETHER3D TEXTURE SYSTEMS

| Capability | Symbol | Status | Notes |
|---|---|---|---|
| 57 Calibrated PBR Presets | `generatePbrMaterialMaps`, `PBR_MATERIAL_PRESETS` | `VERIFIED_PRODUCTION_READY` | 57 procedural materials across metals, stones, woods, polymers, fabric/skin, and nature with metallic-roughness, linear normal, and AO |
| Stylized & Painterly Texture Generator | `generateStylizedTexture`, `StylizedTextureKind` | `IMPLEMENTED_AND_TESTED` | 8 tileable sets (`hand_painted_wood`, `hand_painted_stone`, `anime_grass`, `painterly_rock`, `cel_fabric`, `painterly_bark`, `anime_sky_gradient`, `watercolor_paper`) returning paired sRGB albedo + linear sculpted normal maps |
| Expanded Surface Wear & Weathering | `applySurfaceWearOverlay`, `blendSurfaceTextureLayers`, `applyBurnAndCrackWeathering`, `applyImperfectionLayers` | `IMPLEMENTED_AND_TESTED` | `applySurfaceWearOverlay` expanded to support `scratches`, `dust`, `rust`, `mud`, `moss`, `oil`, and `peelingPaint` (in-place pixel synthesis + metallic/roughness updates); baseline weathering `VERIFIED_PRODUCTION_READY`, expanded modes `IMPLEMENTED_AND_TESTED` (`tests/stylized-reality.test.mjs`) |
| Procedural Decal Generators | `generateDecalTexture` | `VERIFIED` | 8 decal textures (`bullet_hole`, `blast_scorch`, `tire_track`, `oil_stain`, `road_marking`, `hazard_stripe`, `wall_crack`, `paint_splatter`) |
| Noise Library | `perlin2D`, `simplex2D`, `worley2D`, `turbulence2D`, `waveNoise2D`, `blueNoise2D`, `generateBlueNoiseTexture`, `tileableFbm2D`, `curlNoise2D` | `IMPLEMENTED_AND_TESTED` | Deterministic 2D gradient, Voronoi, turbulence, wave, curl, and blue-noise dithering textures |
| Height-Based Texture Baking & Pipeline | `bakeSurfaceMapsFromHeight`, `packOrmTexture`, `resizeDataTexture`, `packTextureAtlas`, `extractHeightFromNormal`, `TEXTURE_QUALITY_PROFILES` | `VERIFIED_PRODUCTION_READY` | Horizon AO, Laplacian curvature, glTF ORM pack, Poisson normal-to-height extraction, bilinear resize, shelf-packed atlases |
| UV Engineering & Diagnostics | `generateBoxProjectionUvs`, `computeUvMetrics` | `IMPLEMENTED_AND_TESTED` | 3x2 disjoint atlas packing, stretch ratio, overlap raster check |
| KTX2 / High-Poly Cage Baking | — | `RESEARCH_REQUIRED` | Future asset pipeline milestone |
