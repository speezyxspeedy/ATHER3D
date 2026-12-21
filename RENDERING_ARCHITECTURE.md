# Aether3D Rendering Architecture

Last updated: 2026-11-30

- **Backend Abstraction**: `@aether3d/rendering` defines `Renderer`, `RendererCapabilities`, `RenderTarget2D`, `QUALITY_PROFILES`, and `adviseVisualContext`.
- **WebGL2 Backend (`@aether3d/renderer-webgl2`)**: Forward PBR + Toon + Physical clearcoat/emissive renderer, ambient/hemisphere/directional/point/spot lights, 4-cascade 3×3 PCF directional shadows, frustum culling, transparent back-to-front sorting, and deterministic disposal.
- **WebGPU Backend (`@aether3d/renderer-webgpu`)**: Experimental forward WGSL renderer with `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshStandardMaterial`, alpha blending, `RenderTarget2D` sampling, and `recover()`.
