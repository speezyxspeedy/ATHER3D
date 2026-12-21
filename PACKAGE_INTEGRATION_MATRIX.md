# Aether3D Package Integration Matrix

Last updated: 2026-11-30

| Integration | Verified By | Status |
| --- | --- | --- |
| Core + ECS + Scene | `tests/ecs.test.mjs`, `tests/scene-geometry.test.mjs` | `DONE` |
| Geometry + Materials + Rendering (WebGL2 & WebGPU) | `tests/renderer.test.mjs`, live browser check (`/`, `/?renderer=webgpu`) | `IN_PROGRESS` |
| Shaders + Postprocessing + Rendering | `tests/shaders-postprocessing.test.mjs` | `DONE` |
| Scene + Serialization + Editor | `tests/serialization-particles.test.mjs`, `tests/ecosystem.test.mjs` | `DONE` |
| Prefabs + Geometry + Materials + Scene | `tests/game-systems.test.mjs` | `DONE` |
| Inventory + Crafting + Quests + Save | `tests/game-systems.test.mjs` | `DONE` |
| Physics + PhysicsBackend Adapter + Scene | `tests/gameplay.test.mjs`, `tests/advanced-ecosystem.test.mjs` | `DONE` |
| Loaders (glTF/GLB/OBJ/STL) + Geometry + Scene | `tests/gltf.test.mjs`, `tests/advanced-ecosystem.test.mjs` | `DONE` |
| Terrain + Water + Particles + Scene | `tests/ecosystem.test.mjs`, `tests/ecosystem-part2.test.mjs`, `tests/serialization-particles.test.mjs` | `DONE` |
| Networking + Math (Lerp/Slerp) | `tests/ecosystem-part2.test.mjs` | `DONE` |
