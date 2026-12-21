# GAME ARCHITECTURE — Project Real Drive

- **Simulation Layer (`@aether3d/vehicles`)**:
  - `VehicleCatalog` + `computeEffectiveVehicleSpec` -> `VehicleDynamics` (120 Hz fixed-step) -> `VehicleBuilder` (`SculptedCarGeometry` + `MeshPhysicalMaterial` clearcoat)
  - `VehicleCameraController` (7 modes + dynamic FOV + replay buffer)
  - `WeatherAndTraffic` (`getWeatherAndSkyConfig`, `TrafficManager`)
  - `EnvironmentBuilder` + `PbrTextures` (`createAsphaltPbrSet`, `createBuildingFacadePbrSet`, `createTerrainGrassPbrSet`)
  - `VehicleAudioEngine` (Web Audio RPM + exhaust + tire screech + rain + horn + collision)
- **Game Loop (`examples/web/racing.ts`)**:
  - `Engine` ECS system (`real-drive-loop`), `InputManager`, `ParticleEmitter` (smoke/nitro/weather), `SaveManager`, Minimap renderer, Pit Repair, Countdown, and Garage UI.
