# Skill: Procedural Texturing & Noise

- **Packages**: `@aether3d/textures`, `@aether3d/shaders`
- **Primary Symbols**: `simplex2D`, `worley2D`, `fbmSimplex2D`, `ridgedMultifractal2D`, `domainWarpedFbm2D`, `curlNoise2D`, `generateVoronoiTexture`, `generateFlowMapTexture`, `NOISE_SHADER_CHUNKS`
- **Workflow**:
  1. Combine `simplex2D` / `fbmSimplex2D` for macro mineral or bark variation and `ridgedMultifractal2D` for rocky crests.
  2. Use `worley2D` (`f1`, `f2`, `edge`) for cellular cracks, scales, tile seams, and foam edges.
  3. Use `domainWarpedFbm2D` for organic swirls (marble, lava, nebula) and `curlNoise2D` / `generateFlowMapTexture` for divergence-free directional flow.
