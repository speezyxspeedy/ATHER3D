# Visual Quality Standards

1. **No Untextured Flat Placeholders**: Every hero asset and environment surface must use PBR albedo + normal + metallicRoughness maps or sculpted geometry.
2. **Valid Normals & Winding**: Every mesh must pass `validateMeshGeometry()` with zero NaN vertices, zero degenerate triangles, and consistent outward normals.
3. **Physical Material Discipline**: Dielectrics use `metalness <= 0.1` with physically plausible roughness; bare metals use `metalness >= 0.85`; clearcoat car paint uses `MeshPhysicalMaterial` (`clearcoat: 1.0`).
4. **Separate Stylized vs PBR Pipelines**: Cel/toon rendering uses `MeshToonMaterial` + stylized chunks without compromising PBR energy conservation.
