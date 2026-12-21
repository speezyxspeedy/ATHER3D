# Architecture

## Package boundaries

- `@aether3d/math` is platform-neutral numerical code and has no renderer dependency.
- `@aether3d/core` owns events and frame scheduling primitives.
- `@aether3d/ecs` owns entities, components, queries, and system scheduling.
- `@aether3d/scene` owns scene nodes, transforms, cameras, meshes, and scene metadata.
- `@aether3d/geometry`, `@aether3d/materials`, `@aether3d/textures`, and `@aether3d/lighting` define CPU-side render inputs and resource contracts.
- `@aether3d/rendering` owns backend-neutral renderer and render-target interfaces.
- `@aether3d/renderer-webgl2` and `@aether3d/renderer-webgpu` own backend contexts, shaders, pipelines, GPU caches, and GPU disposal.
- `@aether3d/gameplay` owns browser gameplay services; `@aether3d/gltf` translates supported glTF data into engine-owned scene resources.
- `@aether3d/engine` composes runtime packages and is the public convenience entry point.
- `examples/` exercises public APIs; renderer-specific GPU resources must not leak into scene/math contracts.

Dependencies flow from backend implementations toward the rendering contracts and CPU-side inputs. Math and ECS must not depend on rendering backends or editor code.

## Runtime and resource lifecycle

The engine owns its selected renderer and frame loop. A renderer owns its context/device, GPU buffers/textures/pipelines, and render-target backing stores. CPU geometry, material, and texture objects remain caller-owned; renderers subscribe to disposal/version changes to release or refresh cached GPU resources. glTF assets own imported scenes, geometries, materials, and textures and expose idempotent disposal.

WebGPU initialization is asynchronous because adapter/device acquisition is asynchronous. Callers must await initialization before starting the engine. WebGL2 initialization remains synchronous. Until feature parity is established, WebGPU selection is explicit; `auto` continues to use the verified WebGL2 path.

## Scene, ECS, and assets

The scene node owns the canonical transform for a rendered object. ECS can link an entity to a scene node rather than duplicating transform state. The glTF importer currently creates static scene/mesh/material data and rejects unsupported features rather than approximating them.

Versioned scene serialization and editor-authoring data are not implemented yet. When introduced, serialized data must be versioned and migrated; editor-only state must remain separate from mutable runtime state.

## Platform and rendering conventions

The engine is TypeScript-first and targets browser/OffscreenCanvas APIs. WebGL2 is the current default backend. The experimental WebGPU backend supports opaque basic and Lambert materials, ambient and directional Lambert lighting, and byte RGBA base-color maps. Browser GPU availability is environment-dependent; unsupported capabilities must fail explicitly.

Transforms use column-major matrices, right-handed camera space, and world units chosen by the application. CPU colors are normalized RGB values; material and texture color-space semantics are explicit. Depth and color conversion details are backend-owned and must be documented as backend parity evolves.

## Editor and future platform layers

No visual editor, native shell, or multiplayer server is currently present. Future editor operations must act on the real scene/project model, support undo/redo, and isolate play-mode runtime state from authoring state. Native packaging and platform-specific APIs must not be claimed until they are implemented and device-tested.
