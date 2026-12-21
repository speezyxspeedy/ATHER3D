# Aether3D Capability Inventory (44 Packages)

| Domain | Packages | Verified Capabilities |
|---|---|---|
| Core & Math | `math`, `utils`, `core`, `ecs` | Vectors, Quaternions, Matrices, Bounds, RingBuffer, ObjectPool, SeededRandom, ECS World/Systems |
| Geometry & Modeling | `geometry`, `modeling`, `gltf`, `loaders`, `exporters` | `BufferGeometry`, 10 primitives, `EditableMesh`, glTF/GLB importer, OBJ/STL/HDR loaders |
| Shaders & Materials | `shaders`, `shader-graph`, `materials`, `textures` | GLSL+WGSL chunks (PBR GGX, noise, Voronoi, toon, Kuwahara, water, foliage), DAG ShaderGraph, Basic/Lambert/Standard/Physical/Toon/Shader materials |
| Rendering | `scene`, `cameras`, `lighting`, `rendering`, `postprocessing`, `renderer-webgl2`, `renderer-webgpu`, `particles` | 4-cascade shadows, WebGL2 & experimental WebGPU backends, RenderTarget2D, PostProcessComposer, ParticleEmitter |
| World & Sim | `terrain`, `water`, `vegetation`, `vehicles`, `navigation`, `ai`, `survival` | Heightmaps, WaveSimulation2D, WaterRippleSystem, Instanced grass + trampling, 120 Hz vehicle dynamics |
| Tooling & Gameplay | `engine`, `gameplay`, `inventory`, `quests`, `save`, `networking`, `ui`, `plugins`, `profiler`, `testing`, `editor`, `cli`, `visual-scripting`, `prefabs`, `assets`, `serialization` | SaveManager, ScriptGraph, PluginManager, Serialization roundtrip, Testing harness |
