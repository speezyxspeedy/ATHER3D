# Aether3D Graphics Roadmap

Last updated: 2026-11-30

- **DONE**: WebGL2 PBR (`MeshStandardMaterial`, `MeshPhysicalMaterial` clearcoat + emissive), `MeshToonMaterial` (multi-band cel shading + rim lighting), 4-cascade directional shadows, procedural textures + Sobel normal-map generation, `QualityProfile` presets, `VisualContextAdvisor`.
- **EXPERIMENTAL**: WebGPU backend (`MeshBasicMaterial`, `MeshLambertMaterial`, `MeshStandardMaterial`, `opaque`/`mask`/`blend`, `RenderTarget2D` sampling, `recover()`).
- **PLANNED**: WebGPU Point/Spot/Hemisphere lights & shadows, GPU instancing draw path for `InstancedMesh`, KTX2/Draco compressed asset loaders, fullscreen postprocessing quad execution in backends, and skeletal skinning.
