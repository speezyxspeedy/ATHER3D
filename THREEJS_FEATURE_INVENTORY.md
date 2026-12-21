# Three.js Feature Inventory & Aether3D Mapping

Last updated: 2026-11-30

Statuses: `DONE`, `IN_PROGRESS`, `EXPERIMENTAL`, `PLANNED`, `BLOCKED`, `NOT_APPLICABLE`.

| ID | Feature | Category | Aether3D Package | Approach | Status |
| --- | --- | --- | --- | --- | --- |
| `THREE-RENDER-001` | `WebGLRenderer` | Core/Rendering | `@aether3d/renderer-webgl2` | Native WebGL2 backend | `IN_PROGRESS` |
| `THREE-RENDER-002` | `WebGPURenderer` | Core/Rendering | `@aether3d/renderer-webgpu` | Native WebGPU backend | `EXPERIMENTAL` |
| `THREE-CORE-001` | `Scene`, `Object3D`, `Group`, `Mesh` | Core | `@aether3d/scene` | Native `SceneNode` hierarchy | `DONE` |
| `THREE-CORE-002` | `InstancedMesh` | Core | `@aether3d/scene` | Native `InstancedMesh` | `IN_PROGRESS` |
| `THREE-CORE-003` | `Raycaster` | Core | `@aether3d/scene` | Native `Raycaster` | `DONE` |
| `THREE-CORE-004` | `LOD` / `SkinnedMesh` / `Bone` | Core | `@aether3d/scene` | Native implementation | `PLANNED` |
| `THREE-MATH-001` | `Vector2/3/4`, `Matrix3/4`, `Quaternion`, `Euler`, `Color` | Math | `@aether3d/math` | Native math library | `DONE` |
| `THREE-MATH-002` | `Plane`, `Ray`, `Sphere`, `Box3`, `Frustum` | Math | `@aether3d/math` | Native spatial math | `DONE` |
| `THREE-GEO-001` | `Box`, `Plane`, `Sphere`, `Cylinder`, `Cone`, `Circle`, `Ring`, `Torus` | Geometry | `@aether3d/geometry` | Native procedural generators | `DONE` |
| `THREE-GEO-002` | `CapsuleGeometry`, `TorusKnotGeometry` | Geometry | `@aether3d/geometry` | Native procedural generators | `DONE` |
| `THREE-MAT-001` | `MeshBasicMaterial`, `MeshLambertMaterial`, `MeshStandardMaterial` | Materials | `@aether3d/materials` | Native material system | `DONE` |
| `THREE-MAT-002` | `MeshPhysicalMaterial`, `ShaderMaterial` | Materials | `@aether3d/materials` | Native material classes | `IN_PROGRESS` |
| `THREE-TEX-001` | `Texture`, `DataTexture`, `FloatDataTexture`, `HDRLoader` | Textures | `@aether3d/textures` | Native texture & RGBE HDR | `IN_PROGRESS` |
| `THREE-LOADER-001` | `GLTFLoader` (JSON/GLB) | Loaders | `@aether3d/gltf` | Native static glTF 2.0 parser | `IN_PROGRESS` |
| `THREE-LOADER-002` | `OBJLoader`, `STLLoader` | Loaders | `@aether3d/loaders` | Native OBJ & ASCII/Binary STL | `DONE` |
| `THREE-LOADER-003` | `DRACOLoader`, `KTX2Loader`, `FBXLoader`, `EXRLoader` | Loaders | `@aether3d/loaders` | External adapters / parsers | `PLANNED` |
| `THREE-EXPORTER-001` | `OBJExporter`, `STLExporter` | Exporters | `@aether3d/exporters` | Native exporters | `DONE` |
| `THREE-POST-001` | `EffectComposer`, `UnrealBloomPass`, `FXAA`, ToneMapping | Post-processing | `@aether3d/postprocessing` | Native composer + passes | `IN_PROGRESS` |
| `THREE-CTRL-001` | `OrbitControls`, `FirstPersonControls` | Controls | `@aether3d/cameras` | Native camera controllers | `DONE` |
