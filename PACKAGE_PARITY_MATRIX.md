# Package Parity Matrix

Last updated: 2026-11-30

| Domain | Three.js Equivalent | Babylon.js Equivalent | Aether3D Package |
| --- | --- | --- | --- |
| Core & Runtime | `three` (WebGLRenderer/Loop) | `@babylonjs/core` (Engine) | `@aether3d/core`, `@aether3d/engine` |
| Math | `three` (Math) | `@babylonjs/core/Maths` | `@aether3d/math` |
| Scene & Picking | `Scene`, `Object3D`, `Raycaster`, `InstancedMesh` | `Scene`, `TransformNode`, `ThinInstance` | `@aether3d/scene` |
| Geometry | `BoxGeometry`, `CapsuleGeometry`, `TorusKnotGeometry` | `MeshBuilder` | `@aether3d/geometry` |
| Materials | `MeshStandardMaterial`, `MeshPhysicalMaterial`, `ShaderMaterial` | `PBRMaterial`, `ShaderMaterial` | `@aether3d/materials` |
| Controls | `OrbitControls`, `FirstPersonControls` | `ArcRotateCamera`, `UniversalCamera` | `@aether3d/cameras` |
| Loaders | `GLTFLoader`, `OBJLoader`, `STLLoader` | `@babylonjs/loaders` | `@aether3d/gltf`, `@aether3d/loaders` |
| Exporters | `OBJExporter`, `STLExporter` | `@babylonjs/serializers` | `@aether3d/exporters`, `@aether3d/serialization` |
| Post-processing | `EffectComposer`, `UnrealBloomPass` | `PostProcessRenderPipeline` | `@aether3d/postprocessing` |
| GUI | — | `@babylonjs/gui` | `@aether3d/ui` |
| Editor & Inspector | Three.js Editor | `@babylonjs/inspector`, Babylon Editor | `@aether3d/editor`, `@aether3d/profiler` |
