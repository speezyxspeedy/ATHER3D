# Aether3D Shader System

Last updated: 2026-11-30

- `@aether3d/shaders` provides `ShaderLibrary`, `defaultShaderLibrary`, and `preprocessShader` supporting GLSL ES 3.00 and WGSL.
- Built-in chunks: `color_space`, `tone_mapping`, `pbr_ggx`, `normal_mapping`, `fog`, `depth`, and `fullscreen_vertex`.
- Supports `#include <chunk>` expansion with cycle detection and `#define` / `const` injection.
