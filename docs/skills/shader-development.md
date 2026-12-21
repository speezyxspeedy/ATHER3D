# Skill: Shader Development & Shader Graph

- **Packages**: `@aether3d/shaders`, `@aether3d/shader-graph`, `@aether3d/materials`
- **Primary Symbols**: `ShaderLibrary`, `preprocessShader`, `ShaderGraph`, `BUILTIN_SHADER_CHUNKS`, `createAnimeToonGraph`, `createAnimeHairGraph`, `createSubsurfaceSkinGraph`, `createStylizedWaterGraph`
- **Workflow**:
  1. Compose portable GLSL ES 3.00 and WGSL shaders using `#include <pbr_ggx>`, `<pbr_anisotropy>`, `<pbr_subsurface>`, `<stylized_toon_cel>`, `<anime_hair_specular>`, or `<triplanar_weights>`.
  2. Assemble node graphs procedurally via `ShaderGraph.addNode` / `.connect` and compile cleanly via `graph.compile('glsl' | 'wgsl')`.
  3. Always call `ShaderGraph.validate()` or `preprocessShader` in unit tests to catch cycles and missing chunks early.
