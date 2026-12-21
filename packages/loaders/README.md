# `@aether3d/loaders`

Dependency-free 3D mesh format loaders for Aether3D:

- `parseObj(source)`: parses Wavefront `.obj` text (`v`, `vt`, `vn`, `f` with fan triangulation and negative indices) into `BufferGeometry` / `Mesh`.
- `parseStl(input)`: parses ASCII and Binary `.stl` meshes into `BufferGeometry` / `Mesh`.
