# Aether3D Known Limitations

Last updated: 2026-11-30

1. **Blender / Unity Parity**: Aether3D provides foundational modeling (`@aether3d/modeling`), visual scripting (`@aether3d/visual-scripting`), headless editor session (`@aether3d/editor`), and gameplay packages, but does not yet include a full browser Studio viewport UI, sculpting/UV-unwrapping UI, skeletal weight painting, or full Blender/Unity parity.
2. **WebGPU Backend (`EXPERIMENTAL`)**: Supports `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshStandardMaterial`, `opaque`/`mask`/`blend` alpha modes, `front`/`double` culling, `RenderTarget2D` sampling, and `recover()`. Does not yet support `PointLight`, `SpotLight`, `HemisphereLight`, shadows, mipmaps, or float textures.
3. **Physics**: Native solver supports sphere and unrotated AABB colliders under identity-transformed parents; full 3D rigid-body/joint simulation requires plugging an external engine (e.g. Rapier) into `PhysicsBackend`.
4. **Asset Formats**: glTF 2.0 (static), GLB (static), OBJ, ASCII/Binary STL, PNG/JPEG/WebP (via browser), and Radiance RGBE HDR are implemented. FBX, USD/USDZ, EXR, KTX2, and glTF skeletal skinning/morph targets remain unimplemented.
5. **Platforms**: Desktop Chromium (WebGL2 + WebGPU) and Node.js >= 22 are verified; mobile browsers and native desktop shells remain unverified.
