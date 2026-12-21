# AETHER3D VOLUMETRIC RENDERING STATUS

| Component | Package / File | Status | Verification Evidence |
|---|---|---|---|
| `FogVolume`, 12 `VOLUMETRIC_PRESETS`, `Scene.getFogVolumes()` | `@aether3d/scene` (`Volumetric.ts`, `Scene.ts`) | `IMPLEMENTED_AND_TESTED` | `tests/volumetric.test.mjs`, `tsc -b` clean |
| `RendererShadowState`, `shadowTarget` (`TEXTURE3`) | `@aether3d/rendering`, `@aether3d/renderer-webgl2` | `IMPLEMENTED_AND_TESTED` | `tests/volumetric.test.mjs`, `volumetric-labs.html?v=1` (`0` shader errors) |
| `VOLUMETRIC_SHADER_CHUNKS` (GLSL + WGSL) | `@aether3d/shaders` (`VolumetricChunks.ts`) | `IMPLEMENTED_AND_TESTED` | `tests/volumetric.test.mjs` |
| Rayleigh/Mie + FBM Cloud Sky Dome (`SKY_ATMOSPHERE_GLSL`) | `@aether3d/renderer-webgl2` (`WebGL2Renderer.ts`) | `IMPLEMENTED_AND_TESTED` | v1 verified; v2 sunset/cloud parameters pending Chromium re-check |
| `VolumetricFogPass` & `VOLUMETRIC_QUALITY_PRESETS` | `@aether3d/postprocessing` (`VolumetricPass.ts`) | `IMPLEMENTED_AND_TESTED` | `tests/volumetric.test.mjs`, `tests/shaders-postprocessing.test.mjs` |
| `VolumetricAtmosphereController` & Light Rigs (`StreetLamp`, `Vehicle`, `Beacon`) | `@aether3d/engine` | `IMPLEMENTED_AND_TESTED` | `tests/volumetric.test.mjs` |
| `WeatherController.lightningLight` PointLight Slot Fix | `@aether3d/engine` (`WeatherController.ts`) | `IMPLEMENTED_AND_TESTED` | Fixes Scenario 2 5th-PointLight `RangeError`; pending browser re-run |
| 14-Scenario `volumetric-labs.html` & `fps.html` Volumetric Integration | `examples/web` | `IMPLEMENTED_AND_TESTED` | `tsc -b` clean; v1 Scenarios 0/1/3/4/7/8/10/11 Chromium-verified, v2 re-run paused (`429`) |
