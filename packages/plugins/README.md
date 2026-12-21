# `@aether3d/plugins`

Plugin registry, semver compatibility checks, dependency validation, and hook lifecycle for Aether3D:

- `PluginManager`: registers/unregisters `AetherPlugin` modules, validates host version compatibility and plugin dependencies, isolates setup/hook errors, and disposes plugins in reverse registration order.
- Security boundary: plugins execute in the same JavaScript realm; only load trusted plugins.
