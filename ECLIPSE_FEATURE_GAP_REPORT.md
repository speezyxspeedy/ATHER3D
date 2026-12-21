# Project Eclipse — Feature Gap Report

Last updated: 2026-11-30

## Engine Gaps & Mitigations

1. **Skeletal Skinning (`SkinnedMesh`)**: Not yet implemented in `@aether3d/scene`/`@aether3d/gltf`. Mitigation: articulated multi-node `SceneNode` character/weapon/boss hierarchies with procedural locomotion, recoil, and phase animations.
2. **GPU Instancing Draw Batching**: `InstancedMesh` exists in `@aether3d/scene`, while GPU instanced draw batching in `WebGL2Renderer` is pending. Mitigation: modular level props and batched/merged zone geometry with frustum culling.
3. **Post-processing Bloom Pass**: `PostProcessComposer` exists, while fullscreen quad execution in `WebGL2Renderer` is pending. Mitigation: `MeshPhysicalMaterial` emissive glow, dynamic `PointLight` muzzle/explosion flashes, and `ParticleEmitter` VFX.
