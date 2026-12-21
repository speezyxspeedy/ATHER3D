# GAME AUDIT — Aether3D × Project Real Drive

## Inspected Targets
- `examples/web/racing.html`, `examples/web/racing.css`, `examples/web/racing.ts`
- `packages/vehicles/src/*` (`VehicleCatalog.ts`, `VehicleDynamics.ts`, `VehicleBuilder.ts`, `VehicleCameras.ts`, `WeatherAndTraffic.ts`, `VehicleAudio.ts`, `PbrTextures.ts`, `SculptedCarGeometry.ts`, `EnvironmentBuilder.ts`)
- `@aether3d/textures`, `@aether3d/geometry`, `@aether3d/particles`, `@aether3d/save`, `@aether3d/terrain`, `@aether3d/engine`

## Audit Findings
- **Working Systems**: 120 Hz fixed-step 4-wheel physics, 6 vehicle classes, sculpted lofted car body + cockpit, 7 cameras, PBR asphalt/facade/terrain textures, multi-tier towers, organic trees, guardrails, streetlamps, traffic AI, layered Web Audio, 5 game modes, garage customization, `SaveManager` persistence.
- **Remaining Gaps Identified**:
  1. No live **Minimap / Radar** on the HUD showing track layout, rivals, traffic, and next checkpoint.
  2. No **3-2-1-GO Race Countdown** sequence before race start.
  3. No **Infield Pit Repair** interaction for the vehicle damage system (`bodyHealth`, `engineHealth`, headlights, punctured tire).
  4. No **Credits / Rewards** progression or **Quality Preset (`Low`/`Medium`/`High`/`Ultra`)** selector in the UI.
  5. `createSculptedCarBodyGeometry()` had not yet been asserted against `@aether3d/geometry`'s `validateMeshGeometry()`.
