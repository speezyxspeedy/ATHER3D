# Skill: Organic Modeling

- **Packages**: `@aether3d/modeling`, `@aether3d/geometry`
- **Primary Symbols**: `EditableMesh.subdivideCatmullClark`, `EditableMesh.bridgeFaces`, `createBezierSurfaceGeometry`, `subdivideSurfaceGeometry`
- **Workflow**:
  1. Author coarse quad topology cages or 4x4 bicubic Bezier control grids.
  2. Connect anatomical segments via `bridgeFaces(faceA, faceB)`.
  3. Apply smooth `subdivideCatmullClark(2)` for C2 curvature continuity.
  4. Validate smoothness and manifold consistency with `analyzeGeometryQuality(geo)`.
