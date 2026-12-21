# `@aether3d/assets`

Asset registry, dependency-graph resolution, reference-counted caching, and bundle loading for Aether3D:

- `AssetRegistry`: registers typed `AssetDescriptor` entries with metadata, versioning, and dependency lists, validates cycles, loads dependency trees in topological order with `AbortSignal` and progress callbacks, and unloads with reference counting.
