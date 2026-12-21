# AUTOMOTIVE ASSET PIPELINE

1. **Generate or Import**: Procedural (`SculptedCarGeometry`, `createLatheProfileGeometry`) or glTF/GLB (`@aether3d/gltf`).
2. **Validate & Repair**: `validateMeshGeometry()` -> `repairMeshGeometry()` -> `evaluateVehicleRigQuality()`.
3. **LOD Generation**: `decimateMeshLOD(geometry, ratio)`.
4. **PBR Surface Maps**: `generatePbrMaterialMaps()` (`albedo`, `normal`, `metallicRoughness`, `ao`).
