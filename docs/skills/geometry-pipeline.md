# Skill: Geometry Validation, Repair & LOD

## Package
- `@aether3d/geometry`: `validateMeshGeometry`, `repairMeshGeometry`, `decimateMeshLOD`, `BufferGeometry`, `BufferAttribute`.

## Workflow
1. After generating or importing a `BufferGeometry`, run `validateMeshGeometry(geo)`.
2. If degenerate triangles, missing UVs, or missing normals are reported, call `repairMeshGeometry(geo)`.
3. For distant props/vehicles/buildings, generate LOD1/LOD2 meshes via `decimateMeshLOD(geo, 0.45)`.

## Common Mistakes
- `PlaneGeometry` lies in the XY plane (`normal = +Z`). Rotate `-Math.PI / 2` around X for horizontal XZ ground planes.
- Always pass a `Matrix4` world transform to `@aether3d/vegetation` `scatterPointsOnGeometry()` when scattering on rotated planes.
