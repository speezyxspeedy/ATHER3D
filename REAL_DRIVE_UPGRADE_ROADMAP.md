# PROJECT REAL DRIVE — Upgrade Roadmap

1. **Phase A — `@aether3d/vehicles` Core Physics & Catalog**:
   - Implement `VehicleCatalog.ts` (6 classes + performance/visual customization specs).
   - Implement `VehicleDynamics.ts` (120 Hz fixed-timestep 4-wheel suspension, drivetrain, ABS/TCS/ESC, torque curve, manual/auto gearbox, tire temp/wear, damage).
   - Write comprehensive Node unit tests (`packages/vehicles/tests/vehicles.test.mjs`).
2. **Phase B — Detailed 3D Vehicles, Cockpit & Cameras**:
   - Implement `VehicleBuilder.ts` with multi-part body, clearcoat paint, chrome/rubber/glass/carbon materials, calipers, lights, indicators, and cockpit interior (steering wheel, pedals, dashboard, seats).
   - Implement `VehicleCameras.ts` (7 camera modes + dynamic FOV + suspension/impact shake).
3. **Phase C — Weather, Environment, Traffic AI & Audio**:
   - Implement `WeatherAndTraffic.ts` (day/night + 6 weather presets + surface grip + traffic AI).
   - Implement `VehicleAudio.ts` (layered RPM engine, turbo, tire screech, rain, collision, horn, indicators).
4. **Phase D — `examples/web/racing.*` Full Upgrade**:
   - Expand `racing.html` / `racing.css` / `racing.ts` with Garage & Customization modal, 5 game modes (`Circuit Race`, `Free Roam`, `Time Trial`, `Drift Challenge`, `Drag Sprint`), live telemetry HUD (RPM tach, gear, ABS/TCS/ESC, tire temp, damage, weather, camera mode), expanded city/highway/forest/pit props, and `SaveManager` progression.
5. **Phase E — Build, Test & Verification**:
   - Run `corepack pnpm install --offline && corepack pnpm build && corepack pnpm check` + `@aether3d/vehicles` tests.
   - Document results in `REAL_DRIVE_TEST_REPORT.md` & `REAL_DRIVE_FINAL_AUDIT.md`.
