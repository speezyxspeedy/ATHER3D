# Skill: Visual Quality & Topology Auditing

- **Packages**: `@aether3d/geometry`, `@aether3d/modeling`, `@aether3d/textures`, `@aether3d/vehicles`, `@aether3d/core`
- **Primary Symbols**: `validateMeshGeometry`, `analyzeGeometryQuality`, `HalfEdgeMesh.analyzeTopology`, `computeUvMetrics`, `evaluateVehicleRigQuality`, `defaultKnowledgeBase`
- **Workflow**:
  1. Audit every procedural mesh via `analyzeGeometryQuality(geo)` (zero degenerate faces, consistent winding, manifold edges, tangents present).
  2. Audit quad modeling cages with `HalfEdgeMesh.fromEditableMesh(mesh).analyzeTopology()` verifying `isManifold`, `isClosed`, and Euler characteristic.
  3. Audit UV layout distortion and overlap via `computeUvMetrics(geo, texSize)` and automotive assemblies via `evaluateVehicleRigQuality(rig, spec)`.
