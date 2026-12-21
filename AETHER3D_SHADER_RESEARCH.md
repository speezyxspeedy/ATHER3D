# AETHER3D SHADER RESEARCH

All core shader algorithms live in `@aether3d/shaders` with mirrored **GLSL ES 3.00** and **WGSL** implementations resolved via `preprocessShader` `#include <chunk>`.

## Implemented Chunk Families
- **Base Lighting**: `pbr_ggx`, `normal_mapping`, `color_space`, `tone_mapping`, `fog`, `depth`, `fullscreen_vertex`
- **Extended PBR (`IMPLEMENTED_UNVERIFIED`)**: `pbr_anisotropy` (elliptical GGX), `pbr_subsurface` (wrap diffuse + back-scatter), `triplanar_weights`, `gtao_horizon`
- **Procedural Noise**: `noise_hash`, `noise_value_fbm`, `noise_ridged`, `noise_voronoi` (Voronoi F1 & edge distance)
- **Stylized / Anime**: `stylized_toon_cel`, `stylized_fresnel_rim`, `stylized_outline`, `anime_hair_specular` (Kajiya-Kay dual band), `kuwahara_anisotropic`, `watercolor_paper`, `volumetric_light_mask`
- **World Effects**: `procedural_stone`, `procedural_wood`, `procedural_metal`, `procedural_ice_crystal`, `water_voronoi_cel`

## Node Graph Compiler
`ShaderGraph` compiles directed acyclic graphs to GLSL/WGSL for procedural water, toon shading, stone, anime hair (`createAnimeHairGraph`), and subsurface skin (`createSubsurfaceSkinGraph`).
