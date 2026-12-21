# Three.js Parity Audit

Last updated: 2026-11-30

Classifications: `NATIVE_IMPLEMENTED`, `EXTERNAL_INTEGRATED`, `PARTIALLY_IMPLEMENTED`, `EXPERIMENTAL`, `NOT_IMPLEMENTED`, `NOT_APPLICABLE`.

| Feature | Aether3D Equivalent | Classification | Notes |
| --- | --- | --- | --- |
| `WebGLRenderer` | `WebGL2Renderer` | `NATIVE_IMPLEMENTED` | PBR, multi-light, 4-cascade shadows, render targets, culling. |
| `WebGPURenderer` | `WebGPURenderer` | `EXPERIMENTAL` | Basic/Lambert/PBR, alpha blend, RT sampling, `recover()`; missing point/spot/shadows. |
| `Scene`, `Object3D`, `Group`, `Mesh` | `Scene`, `SceneNode`, `Group`, `Mesh` | `NATIVE_IMPLEMENTED` | Full hierarchy & transform propagation. |
| `InstancedMesh` | `InstancedMesh` (`@aether3d/scene`) | `PARTIALLY_IMPLEMENTED` | CPU matrix/color storage implemented; GPU instanced draw batching in renderers is pending. |
| `SkinnedMesh` / `Skeleton` / `Bone` | — | `NOT_IMPLEMENTED` | Planned for Phase 7. |
| `Raycaster` | `Raycaster` (`@aether3d/scene`) | `NATIVE_IMPLEMENTED` | `setFromCamera`, world-space triangle intersection. |
| `PerspectiveCamera`, `OrthographicCamera` | `PerspectiveCamera`, `OrthographicCamera` | `NATIVE_IMPLEMENTED` | Full projection/view matrices. |
| `OrbitControls`, `FirstPersonControls` | `OrbitControls`, `FirstPersonControls` | `NATIVE_IMPLEMENTED` | Pointer, wheel, keyboard/look controls. |
| `Box`, `Sphere`, `Plane`, `Cylinder`, `Cone`, `Circle`, `Ring`, `Torus`, `Capsule`, `TorusKnot` | `@aether3d/geometry` | `NATIVE_IMPLEMENTED` | Indexed geometries with normals, UVs, tangents, bounds. |
| `MeshBasic/Lambert/Standard/Physical/ShaderMaterial` | `@aether3d/materials` | `PARTIALLY_IMPLEMENTED` | Basic/Lambert/Standard rendered; Physical/ShaderMaterial data models exist, dedicated renderer shaders pending. |
| `GLTFLoader` (static), `OBJLoader`, `STLLoader`, `HDRLoader` | `@aether3d/gltf`, `@aether3d/loaders`, `@aether3d/textures` | `PARTIALLY_IMPLEMENTED` | Static glTF/GLB, OBJ, STL, RGBE HDR implemented; Draco/KTX2/FBX/EXR not implemented. |
| `OBJExporter`, `STLExporter` | `@aether3d/exporters` | `NATIVE_IMPLEMENTED` | Roundtrips with `@aether3d/loaders`. |
| `EffectComposer` & Passes | `PostProcessComposer` (`@aether3d/postprocessing`) | `PARTIALLY_IMPLEMENTED` | Graph, targets, and WGSL/GLSL shaders exist; full-screen quad draw integration in backends pending. |
