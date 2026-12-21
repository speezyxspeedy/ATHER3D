# Repository Integration Matrix

| Repository | Feature / Subsystem | Target Aether3D Package(s) | Status | Verification |
|---|---|---|---|---|
| `cortiz2894/stylized-components` | Voronoi F1/SmoothF1 Water & Ripple Ring Buffer | `@aether3d/shaders`, `@aether3d/water` | `TESTED` | `packages/water/tests/water.test.mjs`, `packages/shaders/tests/shaders.test.mjs` |
| `cortiz2894/stylized-components` | 2D Ping-Pong Wave Equation Solver | `@aether3d/water` | `TESTED` | `packages/water/tests/water.test.mjs` |
| `cortiz2894/stylized-components` | Area-Weighted Surface Scattering & Instanced Grass + Wind + Trampling | `@aether3d/vegetation`, `@aether3d/shaders` | `TESTED` | `packages/vegetation/tests/vegetation.test.mjs` |
| `cortiz2894/stylized-components` | Anisotropic Kuwahara, Volumetric Light Mask, Watercolor Wash, Sky Gradient | `@aether3d/shaders` | `INTEGRATED` | `packages/shaders/tests/shaders.test.mjs` |
| Native Aether3D | Node-Based Shader Graph (GLSL ES 3.00 + WGSL Compiler) | `@aether3d/shader-graph` | `TESTED` | `packages/shader-graph/tests/shader-graph.test.mjs` |
| Native Aether3D | Real-Time Visual Research Showcase (`shader-lab.html`) | `examples/web` | `INTEGRATED` | Typecheck + Vite live browser verification |
