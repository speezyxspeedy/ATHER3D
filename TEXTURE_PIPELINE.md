# Aether3D Texture Pipeline

Last updated: 2026-11-30

- **CPU/GPU Texture Types**: `Texture2D`, `DataTexture` (8-bit RGBA), `FloatDataTexture` (32-bit float RGBA), and Radiance RGBE `HDR` loading.
- **Procedural Generators (`@aether3d/textures`)**: `generateCheckerTexture`, `generateNoiseTexture`, `generateWoodGrainTexture`, `generateStoneTexture`, and `generateNormalMapFromHeight` (Sobel tangent-space normal map).
- **Planned**: KTX2 / Basis Universal compressed textures and WebGPU mipmap generation.
