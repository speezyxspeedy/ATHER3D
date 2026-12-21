# AETHER3D VOLUMETRIC RENDERING ROADMAP

Status values: `NOT_IMPLEMENTED`, `RESEARCH_REQUIRED`, `PLANNED`, `IMPLEMENTING`, `EXPERIMENTAL`, `IMPLEMENTED_UNVERIFIED`, `IMPLEMENTED_AND_TESTED`, `VERIFIED`.

## Phase V1 — Core Volumetric Foundation (`IMPLEMENTED_AND_TESTED`)
- `FogVolume` scene nodes (`global`, `box`, `sphere`, `cylinder`; `fog`, `mist`, `smoke`, `dust`, `steam`, `cloud`, `haze`), `12` `VOLUMETRIC_PRESETS` (incl. `golden_sunset`, `cinematic_storm`), `AtmosphericScatteringSettings`, and `VolumetricLightingSceneSettings` in `@aether3d/scene`.
- Dual GLSL/WGSL `VOLUMETRIC_SHADER_CHUNKS` (`volumetric_phase`, `volumetric_noise`, `volumetric_atmosphere`) in `@aether3d/shaders`.

## Phase V2 — CSM Shadowed Raymarch, Multi-Scatter, Sky & Engine Controllers (`IMPLEMENTED_AND_TESTED`)
- `ScreenPassOptions.shadowTarget` + `Renderer.getActiveShadowState()` wired into `WebGL2Renderer` (`TEXTURE3` `uShadowMap`) and `ScreenPassRunner`.
- `VolumetricFogPass` (`@aether3d/postprocessing`): 3D world-space raymarch, per-step CSM visibility, Point/Spot scatter cones, 2-octave multi-scatter, cool height-gradient shadow tint, atmospheric depth desaturation, frustum-ahead volume culling, temporal reprojection, 5-tap bilateral upsample, and `5` quality presets (`low..cinematic`).
- `VolumetricAtmosphereController` + volumetric light rigs (`createStreetLampRig`, `createVehicleLightRig`, `createWarningBeaconRig`) + `WeatherController.lightningLight` slot culling fix in `@aether3d/engine`.
- 14-scenario `examples/web/volumetric-labs.html` & live `examples/web/fps.html` volumetric integration.
- *Pending*: Live WebGL2 Chromium visual re-verification of v2 fixes & `fps.html`.

## Phase V3 — Next-Gen Volumetrics (`RESEARCH_REQUIRED`)
- True 3D WebGPU froxel grid (`compute` shader light assignment & temporal voxel accumulation).
- Shadowed Point/Spot volumetric cubemap sampling and dynamic cloud shadow map projection.
