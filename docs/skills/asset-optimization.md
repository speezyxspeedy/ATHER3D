# Skill: Asset Optimization & Export

- **Packages**: `@aether3d/geometry`, `@aether3d/modeling`, `@aether3d/exporters`, `@aether3d/gltf`
- **Primary Symbols**: `decimateMeshLOD`, `repairMeshGeometry`, `EditableMesh.weldVertices`, `exportObj`, `exportBinaryStl`, `GltfLoader`
- **Workflow**:
  1. Weld duplicate spatial vertices (`weldVertices`) and strip zero-area triangles (`repairMeshGeometry`).
  2. Generate progressive runtime LODs using `decimateMeshLOD(geometry, ratio)` while validating repaired LOD output.
  3. Export interchange assets cleanly using `exportObj` or `exportBinaryStl`, and parse animated skeletons with `GltfLoader.parse(..., { loadAnimations: true, loadSkins: true })`.
