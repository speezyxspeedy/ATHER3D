# Babylon.js Feature Inventory & Aether3D Mapping

Last updated: 2026-11-30

Statuses: `DONE`, `IN_PROGRESS`, `EXPERIMENTAL`, `PLANNED`, `BLOCKED`, `NOT_APPLICABLE`.

| ID | Feature | Category | Aether3D Package | Approach | Status |
| --- | --- | --- | --- | --- | --- |
| `BABYLON-CORE-001` | `Engine`, `WebGPUEngine` | Core | `@aether3d/engine`, `@aether3d/renderer-webgl2`, `@aether3d/renderer-webgpu` | Native engine & backends | `IN_PROGRESS` |
| `BABYLON-CORE-002` | `Scene`, `TransformNode`, `Mesh`, `ThinInstance` | Core | `@aether3d/scene` | Native `SceneNode`, `Mesh`, `InstancedMesh` | `IN_PROGRESS` |
| `BABYLON-CORE-003` | `Scene.pick` | Core | `@aether3d/scene` | Native `Raycaster` | `DONE` |
| `BABYLON-CORE-004` | `SceneSerializer` | Serialization | `@aether3d/serialization` | Native versioned serializer | `DONE` |
| `BABYLON-CAM-001` | `ArcRotateCamera`, `UniversalCamera` / `FirstPerson` | Cameras | `@aether3d/cameras` | `OrbitControls`, `FirstPersonControls` | `DONE` |
| `BABYLON-MAT-001` | `StandardMaterial`, `PBRMaterial`, `ShaderMaterial` | Materials | `@aether3d/materials` | `MeshStandardMaterial`, `MeshPhysicalMaterial`, `ShaderMaterial` | `IN_PROGRESS` |
| `BABYLON-PHYS-001` | Physics Engine & Plugin Interface | Physics | `@aether3d/gameplay` | `PhysicsWorld` + `PhysicsBackend` adapter | `IN_PROGRESS` |
| `BABYLON-PART-001` | `ParticleSystem` | Particles | `@aether3d/particles` | Native `ParticleEmitter` & `ParticleSystem` | `DONE` |
| `BABYLON-ANIM-001` | `AnimationGroup` / Keyframe clips | Animation | `@aether3d/gameplay` | `AnimationClip`, `AnimationPlayer` | `IN_PROGRESS` |
| `BABYLON-GUI-001` | 2D GUI (`TextBlock`, `Button`, `StackPanel`) | GUI | `@aether3d/ui` | `UIRoot`, `UILabel`, `UIButton`, `UIProgressBar` | `IN_PROGRESS` |
| `BABYLON-INSP-001` | Inspector & Editor | Tooling | `@aether3d/editor`, `@aether3d/profiler` | `EditorSession`, `EditorHistory`, `Profiler` | `IN_PROGRESS` |
| `BABYLON-XR-001` | `WebXRExperienceHelper` | WebXR | `@aether3d/webxr` | Native WebXR adapter | `PLANNED` |
