# Skill: Hard-Surface Modeling

- **Packages**: `@aether3d/modeling`, `@aether3d/geometry`
- **Primary Symbols**: `EditableMesh`, `HalfEdgeMesh`, `createPanelGridWithSeams`, `createHexFastenerGeometry`, `createLouverVentGeometry`, `createMechanicalFlangeGeometry`, `createChamferedBracketGeometry`, `createExtrudedBevelGeometry`
- **Workflow**:
  1. Start with a base cage (`EditableMesh.createBox`) or precision contour (`createExtrudedBevelGeometry` / `createLatheProfileGeometry`).
  2. Insert panel recesses (`insetFace` / `bevelFace`), chamfer sharp mechanical corners (`bevelAllEdges(width)`), and weld duplicates (`weldVertices`).
  3. Verify closed manifold invariants via `HalfEdgeMesh.fromEditableMesh(mesh).analyzeTopology()`.
  4. Export with planar UVs and tangents (`mesh.toBufferGeometry({ flatShaded: true, computeTangents: true })`).
