# Feature Gap Analysis

Last updated: 2026-11-30

## High-Priority Remaining Gaps

1. **WebGPU Lighting & Shadow Parity**: Add `PointLight`, `SpotLight`, `HemisphereLight`, and shadow mapping to `@aether3d/renderer-webgpu`.
2. **Skeletal Skinning & Morph Targets**: Add `Skeleton`, `Bone`, `SkinnedMesh`, and glTF animation/skin import in `@aether3d/gltf` and `@aether3d/scene`.
3. **Compressed Textures & Draco**: Add KTX2 / Basis Universal and Draco decoders behind adapter interfaces in `@aether3d/textures` and `@aether3d/loaders`.
4. **GPU Instancing Draw Path**: Wire `InstancedMesh` instance-matrix buffers into `WebGL2Renderer` and `WebGPURenderer`.
5. **WebXR**: Add `@aether3d/webxr` session and controller adapter when XR test hardware/emulation is targeted.
6. **Browser Editor UI**: Connect `@aether3d/editor` to a visual viewport/hierarchy/inspector web shell.
