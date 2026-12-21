# Aether3D Open-Source Graphics Repository Catalog

## 1. `cortiz2894/stylized-components`
- **URL**: `https://github.com/cortiz2894/stylized-components`
- **Commit Hash**: `1cece0a296b29299d1380c34feb5c158b2f04500`
- **License**: MIT License (Copyright (c) 2026 Christian Ortiz (Cortiz))
- **Categories**: `STYLIZED_RENDERING`, `ANIME_RENDERING`, `WATER`, `VEGETATION`, `POST_PROCESSING`, `SHADER_SYSTEMS`, `VFX`
- **Language / Framework**: TypeScript, Next.js 16.1.1, React 19.2.3, Three.js `^0.182.0`, `@react-three/fiber` `^9.5.0`, `@react-three/drei`, `postprocessing`, `leva`
- **Dependencies & Supply-Chain Notes**: Zero runtime dependencies imported into Aether3D (`DEPENDENCY_POLICY.md` preserved). Source repo is MIT-licensed and inspected offline in scratch storage.
- **TypeScript / WebGL2 / WebGPU Compatibility**: Original GLSL uses Three.js `onBeforeCompile` hooks and `ShaderMaterial`; algorithms are clean mathematical GLSL/TypeScript and map directly to Aether3D's native GLSL ES 3.00 + WGSL chunk pipeline.
- **Reusable Algorithms & Shaders**:
  - `waterFloor`: Voronoi F1 & SmoothF1 (`smin`) cell-edge foam, 2-octave fBm UV distortion, 8-slot `rippleStore` concentric ring SDF, 2D ping-pong wave equation (`WaterWaveSimulation`).
  - `grassField`: Area-weighted cumulative-area triangle sampling (`scatter.ts`) + deterministic `seededLcg`, quadratic height-masked wind sway, 24-sphere rock trampling & splay.
  - `kuwahara`: 2-pass anisotropic Kuwahara painterly filter (structure tensor + 8-sector directional variance kernel + 6 debug modes).
  - `volumetricLight`: 2-pass screen-space god rays (`VL_SKY = 0.99999` depth mask + radial march).
  - `watercolor`: Tileable lattice 2D noise (`makeNoise2D`) and pigment edge darkening.
- **Adaptation Status**: `TESTED` (adapted natively into `@aether3d/shaders`, `@aether3d/water`, `@aether3d/vegetation`, `@aether3d/shader-graph`, and `examples/web/shader-lab.html`).
