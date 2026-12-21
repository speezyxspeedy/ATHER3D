# AETHER3D VISUAL BENCHMARK RESULTS

## Benchmark Scenes (`examples/web/`)

1. **Graphics & Texture Laboratory (`graphics-lab.html`)** — `VERIFIED_PRODUCTION_READY`:
   - **Browser & WebGL2 Check**: Verified live in Chromium (`http://127.0.0.1:5173/graphics-lab.html`) across all 4 laboratory tabs (`Materials Lab`, `Textures & Weathering`, `Shader & VFX Runtime`, `Stylized & Water`), live Wetness/Wear/RNM sliders, decal stamping (`SurfaceDecalSystem`), and post-processing toggles with **`0` console/page/WebGL errors**.
   - **Live Telemetry Verified**: `Universal: 70 | PBR Presets: 57 | Shaders: 6 | Atlas: 512x512 (38%) | BlueNoise: 64px | Resized: 128px | HeightExtract: 128px | KB Matches: 3`. All 6 `SPECIAL_EFFECT_SHADERS` (`dissolve`, `hologram`, `energy_shield`, `force_field`, `heat_haze`, `rim_xray`) compiled cleanly into `ShaderMaterial` WebGL2 programs and animated live.

2. **Tactical FPS Benchmark Game (`fps.html` — VANGUARD ZERO)** — `VERIFIED_PRODUCTION_READY`:
   - **Browser & WebGL2 Check**: Verified live in Chromium (`http://127.0.0.1:5173/fps.html?v=expanded`) across tactical briefing menu, `#btn-deploy`, shooting (`ammo 30/180 -> 27/180`), movement, reload (`30/177`), and live combat (`0` console/page/WebGL errors).
   - **New Systems Validated Live**: `detailNormalMap` micro-grain on gunmetal, asphalt, concrete, boulders, and HESCO geotextile; `blendSurfaceTextureLayers` rust/moss weathering on shipping containers & boulders; `createUniversalMaterial('clear_glass', ...)` on bunker windows; `SurfaceDecalSystem` pooled craters & blast scorches; depth-preserving `VolumetricLightShaftPass` + `ColorGradingPass` inside `PostProcessComposer`; skyline curtain-wall UVs & atmospheric haze.

3. **AAA Unified Benchmark (`aaa-benchmark.html`)** — `VERIFIED_PRODUCTION_READY`:
   - **Browser & WebGL2 Check**: Verified live in Chromium (`http://127.0.0.1:5173/aaa-benchmark.html?sharp=1`) at `1600x1000` backing resolution (`50/50` requests, **`0` console errors, `0` page errors**).
   - **Live Diagnostics Report Observed**:
     - `Automotive (Valkyrie X9 Hyper): PASS | 96 meshes | 4724 tris | LOD 177 tris`
     - `Hard-Surface Flange: MANIFOLD | 512 tris | Tangents: true`
     - `Bezier Arch UVs: islands=1 | stretchMax=1.24 | density=188.58px/m`
     - `Knowledge Entries: 14+ AI skills indexed`
   - Verified HDR `AetherStudio.enablePostProcessing()`, atmospheric sky dome, clearcoat/metal/glass/SSS material spheres, and camera/lighting preset switching (`Studio Day`, `Golden Hour`, `Neon Dusk`).

4. **Workspace Build & Automated Test Suite (`corepack pnpm check`)**:
   - Verified workspace integrity (`validate-workspace.mjs` — 44 packages, 0 circular deps, 0 stale `.js`/`.d.ts` files inside `packages/*/src`), zero external runtime dependency audit (`audit-dependencies.mjs`), full strict TypeScript build (`tsc -b`), and all automated tests (`88/88` root tests + `5/5` `@aether3d/modeling` tests).
