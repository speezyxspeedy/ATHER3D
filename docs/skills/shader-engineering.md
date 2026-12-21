# Skill: Shader Engineering & Shader Graph

## Packages
- `@aether3d/shaders`: `BUILTIN_SHADER_CHUNKS`, `preprocessShader(source, { language, library })`.
- `@aether3d/shader-graph`: `ShaderGraph`, `createStylizedWaterGraph()`, `createAnimeToonGraph()`, `createProceduralStoneGraph()`.

## Available Chunks (GLSL ES 3.00 & WGSL)
- Noise: `noise_hash`, `noise_value_fbm`, `noise_perlin_2d`, `noise_simplex_2d`, `noise_voronoi`, `noise_curl_2d`, `noise_domain_warp`
- Stylized: `stylized_toon_cel`, `stylized_fresnel_rim`, `stylized_outline`, `kuwahara_anisotropic`, `watercolor_paper`, `volumetric_light_mask`
- Surfaces & Environment: `procedural_stone`, `procedural_wood`, `procedural_metal`, `procedural_ice_crystal`, `water_voronoi_cel`, `foliage_wind`, `sky_dome_gradient`

## Acceptance Criteria
- Every custom shader graph must pass `graph.validate()` (acyclic DAG with `surface_output`) and compile cleanly for both `'glsl'` and `'wgsl'`.
