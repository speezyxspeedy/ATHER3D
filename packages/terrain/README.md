# `@aether3d/terrain`

Procedural noise, heightmaps, and chunked terrain mesh generation for Aether3D:

- `Noise2D`: deterministic 2D gradient/value noise with fractional Brownian motion (`fbm`).
- `Heightmap`: 2D float height grid with bilinear height and surface-normal sampling.
- `TerrainChunk`: `Mesh`-backed terrain chunk generator with configurable dimensions, resolution/LOD segments, and deterministic disposal.
