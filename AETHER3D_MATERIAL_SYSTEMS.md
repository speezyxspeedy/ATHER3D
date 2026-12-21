# AETHER3D MATERIAL SYSTEMS

| Capability | Symbol | Status | Notes |
|---|---|---|---|
| Physically Based Material | `MeshStandardMaterial`, `MeshPhysicalMaterial` | `VERIFIED_PRODUCTION_READY` | Supports clearcoat, transmission, IOR, sheen, anisotropy, subsurface, iridescence, `detailNormalMap` (`detailNormalScale`, `detailNormalStrength`), and `specularIntensity` |
| Color-Space Validation | `MeshStandardMaterial` setters | `IMPLEMENTED_AND_TESTED` | Enforces `linear` color space for `normalMap`, `detailNormalMap`, and `metallicRoughnessMap` |
| 70-Entry Universal Material Catalog | `UNIVERSAL_MATERIAL_CATALOG`, `createUniversalMaterial` | `VERIFIED_PRODUCTION_READY` | 70 real-world presets across metals, stone/concrete, wood, glass, polymers, character (`skin`, `hair_anisotropic`, `silk`, `denim`), and natural materials with `wetness`/`wear` modulation |
| AAA Realistic Recipes | `REALISTIC_MATERIAL_RECIPES`, `createRealisticPbrMaterial` | `IMPLEMENTED_AND_TESTED` | Clearcoat, brushed titanium, subsurface skin, silk, glass, architectural glass |
| Stylized & Anime Profiles | `STYLIZED_ART_PROFILES`, `createStylizedToonMaterial`, `MeshToonMaterial` | `VERIFIED_PRODUCTION_READY` | 8 profiles (`genshin_character`, `genshin_hair`, `genshin_environment`, `anime_cloth`, `stylized_foliage`, `anime_eye_gloss`, `painterly_stone`, `cel_metal`) |
| Layered Surface Blending | `blendLayeredMaterialSpecs`, `blendSurfaceTextureLayers` | `VERIFIED_PRODUCTION_READY` | Scalar material blending plus height-competition PBR texture layer blending |
| Runtime Renderer Support | `WebGL2Renderer` | `VERIFIED_PRODUCTION_READY` | WebGL2 executes GGX + clearcoat + sheen + anisotropy + subsurface + iridescence + RNM `detailNormalMap` + `specularIntensity` + `MeshToonMaterial` + custom `ShaderMaterial` |
