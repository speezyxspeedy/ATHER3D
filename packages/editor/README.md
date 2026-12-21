# `@aether3d/editor`

Runtime-connected visual editor core for Aether3D:

- `EditorHistory`: reversible undo/redo command stack (`AddNodeCommand`, `RemoveNodeCommand`, `SetTransformCommand`).
- `EditorSession`: manages authoring `Scene`, node selection, inspector property/transform updates, serialized save/load (`@aether3d/serialization`), frame profiling (`@aether3d/profiler`), and isolated `play()`/`pause()`/`stop()` runtime scenes.
