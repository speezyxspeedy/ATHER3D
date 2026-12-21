# Skill: VFX Development

- **Packages**: `@aether3d/particles`, `@aether3d/water`, `@aether3d/lighting`
- **Primary Symbols**: `ParticleEmitter`, `ParticleSystem`, `WaterRippleSystem`
- **Workflow**:
  1. Pool reusable `ParticleEmitter` instances with `loop: false`, orient `emitter.lookAt(camera.position)`, and trigger bursts via `emitter.burst(count)` for localized impacts, sparks, blood mist, or explosions.
  2. Limit simultaneous active `PointLight` flashes (`visible = true`) to `<= 4` per scene in `WebGL2Renderer`.
  3. Pair kinetic surface impacts on water with `WaterRippleSystem`.
