# Stylized Components Source Inventory & Aether3D Integration Plan

**Source Repository**: `https://github.com/cortiz2894/stylized-components`  
**Author**: Christian Ortiz (Cortiz) (`cortiz2894@gmail.com`)  
**License**: MIT License (Copyright (c) 2026 Christian Ortiz (Cortiz))  
**Original Stack**: Next.js 16, React 19, Three.js `^0.182.0`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `postprocessing`, `leva`

> **Aether3D Policy Compliance**:
> Aether3D has **zero external runtime dependencies**. Nothing from `three`, `react`, `@react-three/fiber`, `postprocessing`, or `leva` is imported or bundled. Every shader algorithm, mathematical model, scattering routine, and post-processing technique below is studied, adapted, and re-implemented natively for Aether3D's TypeScript + WebGL2 + WebGPU architecture with MIT attribution preserved.

---

## Component & Shader Inventory

| Source Directory | Key Files | Core Algorithms & Techniques | Aether3D Target Module |
|---|---|---|---|
| `src/components/waterFloor/` | `shaders/fragment.ts`, `shaders/vertex.ts`, `stores/rippleStore.ts`, `components/SeabedFloor/*`, `components/WaterDepthIntersection/*`, `components/WaterSparkles/*`, `components/WaterWaveSimulation/shaders/wave.ts` | Voronoi F1 & SmoothF1 (`smin`) cell-edge foam/caustics; 2-octave fBm UV distortion; 8-slot ring-buffer `rippleStore` concentric ring SDF; ping-pong 2D wave equation (`h_next = 2*h_cur - h_prev + c^2 * laplacian`) with absorbing border; depth intersection foam; sun sparkle highlights | `@aether3d/shaders` (Voronoi/Water GLSL+WGSL chunks) & `@aether3d/water` (`StylizedWaterConfig`, `WaterRippleSystem`, `WaveSimulation2D`, `SeabedCausticsConfig`) |
| `src/components/grassField/` | `utils/scatter.ts`, `shaders/grassBlade.ts`, `shaders/flower.ts`, `shaders/groundMask.ts`, `presets.ts`, `uniforms.ts`, `debug/*` | Area-weighted cumulative-area triangle sampling + deterministic `seededLcg`; quadratic height-masked wind sway + turbulence + lean; 24-sphere rock trampling & splay; low-frequency fBm lush/dry patch mask & dirt mask; multi-tap soft blade shadow coordinates; debug wind/scatter/mask modes | `@aether3d/vegetation` (`SurfaceScatterer`, `GrassFieldBuilder`, `GrassWindConfig`, `TramplingZone`, `FlowerScatterConfig`, biome presets) & `@aether3d/shaders` |
| `src/components/kuwahara/` | `glsl/structureTensor.ts`, `glsl/anisotropicKuwahara.ts`, `AnisotropicKuwaharaPass.ts` | 2-pass painterly filter: Pass 1 structure tensor `(Jxx, Jyy, |Jxy|)` for local edge flow orientation & anisotropy `(λ1 - λ2)/(λ1 + λ2)`; Pass 2 8-sector directional kernel with variance comparison + 6 debug visualization modes (`TENSOR`, `ORIENTATION`, `ANISOTROPY`, `SECTOR`, `VARIANCE`, `ISOTROPIC`) | `@aether3d/shaders` (`kuwahara_tensor`, `kuwahara_anisotropic` GLSL+WGSL chunks) & `@aether3d/postprocessing` |
| `src/components/volumetricLight/` | `glsl/volumetricLight.ts`, `VolumetricLightPass.ts` | 2-pass screen-space god rays / crepuscular shafts: Pass 1 sky-depth (`VL_SKY = 0.99999`) + luminance emitter mask; Pass 2 radial march toward projected sun UV | `@aether3d/shaders` (`volumetric_light_mask`, `volumetric_light_rays` chunks) & `@aether3d/postprocessing` |
| `src/components/watercolor/` | `textures/noise2d.ts`, `textures/paperTexture.ts`, `textures/grainTexture.ts`, `WatercolorFilter.tsx` | Tileable lattice 2D value noise (`makeNoise2D` with wrapping `period`), procedural paper & pigment grain textures, edge darkening | `@aether3d/textures` & `@aether3d/shaders` (`watercolor_paper` chunk) |
| `src/components/outline/` | `OutlineFilter.tsx` | Depth/normal edge detection & inverted-hull stylized outline controls | `@aether3d/shaders` (`stylized_outline` chunk) |
| `src/components/skyDome/` | `constants/index.ts`, `SkyDome.tsx` | Time-of-day sky presets (`sunrise`, `day`, `sunset`, `night`) with horizon gradient, sun/moon disc, stars, clouds, aurora, and directional/ambient light rigs | `@aether3d/shaders` (`sky_dome_gradient` chunk) & `examples/web/shader-lab` |
