# Babylon.js Parity Audit

Last updated: 2026-11-30

Classifications: `NATIVE_IMPLEMENTED`, `EXTERNAL_INTEGRATED`, `PARTIALLY_IMPLEMENTED`, `EXPERIMENTAL`, `NOT_IMPLEMENTED`, `NOT_APPLICABLE`.

| Feature | Aether3D Equivalent | Classification | Notes |
| --- | --- | --- | --- |
| `Engine`, `WebGPUEngine` | `Engine`, `WebGL2Renderer`, `WebGPURenderer` | `PARTIALLY_IMPLEMENTED` | WebGL2 stable; WebGPU experimental. |
| `Scene`, `TransformNode`, `Mesh` | `Scene`, `SceneNode`, `Mesh` | `NATIVE_IMPLEMENTED` | Canonical scene graph. |
| `Scene.pick` | `Raycaster` | `NATIVE_IMPLEMENTED` | Exact ray-triangle picking. |
| `SceneSerializer` | `serializeScene`, `deserializeScene` | `NATIVE_IMPLEMENTED` | Versioned schema + migrations. |
| `PBRMaterial` | `MeshStandardMaterial`, `MeshPhysicalMaterial` | `PARTIALLY_IMPLEMENTED` | Metallic-roughness PBR rendered on both backends; clearcoat/transmission shader paths pending. |
| `PhysicsEngine` / Plugin | `PhysicsWorld` + `PhysicsBackend` | `PARTIALLY_IMPLEMENTED` | Native sphere/AABB + replaceable adapter interface; Rapier/Havok adapter not yet bundled. |
| `ParticleSystem` | `ParticleEmitter`, `ParticleSystem` | `NATIVE_IMPLEMENTED` | CPU particles with `Mesh`-backed indexed quads. |
| `GUI` (`@babylonjs/gui`) | `@aether3d/ui` | `PARTIALLY_IMPLEMENTED` | Retained layout, buttons, labels, progress bars; canvas/GPU GUI renderer binding pending. |
| `Inspector` & `Editor` | `@aether3d/editor`, `@aether3d/profiler` | `PARTIALLY_IMPLEMENTED` | Headless session, undo/redo, isolated play mode; browser visual UI shell pending. |
| `WebXRExperienceHelper` | — | `NOT_IMPLEMENTED` | Planned for XR milestone. |
