# `@aether3d/prefabs`

Reusable prefab definitions, variants, overrides, and runtime instantiation for Aether3D:

- `PrefabRegistry`: registers `PrefabDefinition` templates (with `baseId` inheritance, nested `children` prefab references, transform/material/layer defaults, cycle detection, and `instantiate(id, overrides?)` producing live `SceneNode`/`Mesh` hierarchies).
