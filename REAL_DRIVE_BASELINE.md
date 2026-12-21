# PROJECT REAL DRIVE — Phase 0 Baseline Audit

## Inspected Files
- [examples/web/racing.html](file:///C:/Users/speedy/Desktop/llibrary/examples/web/racing.html) (56 lines)
- [examples/web/racing.css](file:///C:/Users/speedy/Desktop/llibrary/examples/web/racing.css) (121 lines)
- [examples/web/racing.ts](file:///C:/Users/speedy/Desktop/llibrary/examples/web/racing.ts) (669 lines)

## Current Working Systems (Preserved)
- **Rendering**: `@aether3d/engine` (`Engine({ renderer: 'auto', antialias: true })`), golden-hour `AmbientLight` + `HemisphereLight` + `DirectionalLight` (4-cascade shadows, 2048 resolution).
- **Environment**: 49×49 procedural `Heightmap` + `TerrainChunk` surrounding hills, 24-waypoint oval circuit with `DataTexture` asphalt and alternating red/white curbs, Start/Finish arch, 6 alpha-blended checkpoint beacons.
- **Vehicles**: 1 player car + 2 AI rivals built via `createCar()` (`BoxGeometry` chassis/cabin/spoiler/tailBar + 4 `CylinderGeometry` wheels + 1 `SpotLight` headlight).
- **Gameplay**: 3-lap circuit race, checkpoint progression, nitro boost, handbrake drift, AI waypoint following, pause/resume/reset/finish overlays.
- **Effects & Audio**: `@aether3d/particles` `ParticleEmitter` for tire smoke and nitro flame; procedural Web Audio sawtooth oscillator synth.
- **Persistence**: `@aether3d/save` (`LocalStorageSaveStorage('aether3d:racing:')`) saving `bestLapMs`.

## Current Limitations
1. Single primitive car model (4 boxes + 4 cylinders) with no interior, cockpit, mirrors, turn indicators, or multi-class roster.
2. Arcade 2D velocity physics (`dt`-dependent Euler integration) with no 4-wheel suspension, weight transfer, drivetrain (`FWD`/`RWD`/`AWD`), ABS/TCS/ESC, torque curve, or manual/automatic gearbox.
3. Single chase camera; no hood, bumper, cockpit, wheel, cinematic, or replay cameras.
4. Fixed golden-hour clear weather; no day/night cycle, rain/fog/snow, puddles, or surface-dependent grip.
5. No vehicle damage model, traffic AI, garage/customization, or multiple game modes.
