# `@aether3d/shaders`

Reusable GLSL ES 3.00 and WGSL shader chunk library and `#include` / `#define` preprocessor for Aether3D:

- `ShaderLibrary` & `defaultShaderLibrary`: built-in chunks for `color_space`, `tone_mapping`, `pbr_ggx`, `normal_mapping`, `fog`, `depth`, and `fullscreen_vertex`.
- `preprocessShader`: deterministic `#include <chunk>` expansion with cycle detection, missing-chunk diagnostics, and `#define` injection.
