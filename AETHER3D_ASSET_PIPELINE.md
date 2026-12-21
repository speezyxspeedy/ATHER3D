# AETHER3D ASSET PIPELINE

## Authoring -> Validation -> Optimization -> Export

1. **Creation**: Author procedural parametric meshes via `@aether3d/geometry` (`createBezierSurfaceGeometry`, `createLatheProfileGeometry`, `createExtrudedBevelGeometry`), polyhedral cages via `@aether3d/modeling` (`EditableMesh`), or 11-class vehicles via `@aether3d/vehicles`.
2. **UV & Baking**: Generate atlas-packed box UVs (`generateBoxProjectionUvs`), bake heightfield AO/Curvature/Cavity/ORM (`bakeSurfaceMapsFromHeight`), and layer physical surface wear (`applyImperfectionLayers`).
3. **Validation Gate**: Run `analyzeGeometryQuality(geo)`, `HalfEdgeMesh.analyzeTopology()`, `computeUvMetrics(geo)`, and `evaluateVehicleRigQuality(rig, spec)` before shipping assets.
4. **Import / Export**:
   - **glTF 2.0 Importer (`@aether3d/gltf`)**: Geometry, PBR materials, plus opt-in animations (`loadAnimations`) and skeletal skins (`loadSkins`).
   - **Exporters (`@aether3d/exporters`)**: Wavefront OBJ (`exportObj`) and Binary STL (`exportBinaryStl`).
   - **Pending (`NOT_IMPLEMENTED`)**: Binary `.glb` serializer and KTX2 / Basis Universal texture compressor.
