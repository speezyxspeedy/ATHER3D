# Universal Realism Engineering Roadmap

## P0 — Essential Foundation
- [x] Zero-dependency workspace validation, strict TypeScript (`ES2022` / `NodeNext`), WebGL2 & WebGPU dual backends
- [x] Dual GLSL ES 3.00 / WGSL shader library (`@aether3d/shaders`) & DAG node compiler (`@aether3d/shader-graph`)
- [ ] Universal PBR Material Library (`@aether3d/textures` — metals, stone, concrete, brick, marble, fabric, leather, wood, ice, sand, soil, snow)
- [ ] Geometry validation, repair, and spatial-grid LOD decimation (`@aether3d/geometry`)

## P1 — High-Quality Creation
- [x] Procedural terrain, stylized & wave-equation water (`@aether3d/water`), area-weighted instanced vegetation (`@aether3d/vegetation`)
- [x] Fixed-timestep 4-wheel vehicle physics, sculpted automotive geometry, and multi-camera rig (`@aether3d/vehicles`)
- [ ] Agent-readable 3D engineering skill guides (`docs/skills/`)

## P2 — Advanced Capabilities & Verification
- [x] Visual Shader Lab (`examples/web/shader-lab.html`) & Project Real Drive (`examples/web/racing.html`)
- [ ] Automated visual & geometry regression tests across all new P0 modules
