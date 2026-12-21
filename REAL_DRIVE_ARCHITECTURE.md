# PROJECT REAL DRIVE — Architecture

## Modular Package Architecture
To keep `examples/web/racing.ts` clean, testable, and reusable across Aether3D, the driving simulator systems live in a dedicated **`@aether3d/vehicles`** package (`packages/vehicles`) with zero external runtime dependencies:

1. **`VehicleCatalog.ts`** — 6 vehicle classes (`sports`, `supercar`, `sedan`, `suv`, `hatchback`, `truck`) with authentic mass, wheelbase, track width, torque curve, gear ratios, drivetrain (`FWD`/`RWD`/`AWD`), suspension spring/damper rates, tire grip, and upgrade modifiers.
2. **`VehicleDynamics.ts`** — Fixed-timestep (`1/120`s) 4-wheel vehicle physics engine:
   - Per-wheel suspension compression, damping, and weight transfer
   - Longitudinal & lateral slip, surface friction (`asphalt`, `wet_asphalt`, `gravel`, `sand`, `grass`, `snow`, `mud`)
   - ABS, Traction Control (TCS), Electronic Stability Control (ESC), handbrake, drifting, tire temperature & wear
   - Engine RPM, torque curve interpolation, automatic/manual 6-speed + Reverse gearbox, clutch, engine braking, overheating, and collision damage
3. **`VehicleBuilder.ts`** — Detailed multi-part 3D vehicle & cockpit mesh builder using `@aether3d/scene`, `@aether3d/geometry`, `@aether3d/materials` (`MeshPhysicalMaterial` clearcoat paint, rubber, chrome, glass, carbon fiber, leather), animated steering wheel, pedals, wheels/calipers, headlights, brake lights, and left/right turn indicators.
4. **`VehicleCameras.ts`** — 7-mode camera controller (`chase`, `hood`, `bumper`, `cockpit`, `wheel`, `cinematic`, `replay`) with suspension response, dynamic FOV, collision clamping, and impact shake.
5. **`WeatherAndTraffic.ts`** — Day/night sky & lighting rigs, weather state machine (`clear`, `rain`, `heavy_rain`, `fog`, `thunderstorm`, `snow`) affecting grip/visibility/particles, and lane-following Traffic AI (cars, buses, trucks) with spacing and braking.
6. **`VehicleAudio.ts`** — Multi-layered Web Audio synthesizer (RPM engine + exhaust + turbo + tire screech + rain/wind + collision + horn + indicator click).

## Integration with `examples/web/racing.ts`
`racing.ts` retains the existing circuit, checkpoints, rivals, `SaveManager`, and `Engine` loop while upgrading to `@aether3d/vehicles` for physics, 3D cars, cockpit, cameras, weather, traffic, garage customization, and multi-mode gameplay.
