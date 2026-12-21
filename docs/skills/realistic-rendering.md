# Skill: Realistic PBR Rendering

- **Packages**: `@aether3d/engine`, `@aether3d/materials`, `@aether3d/lighting`, `@aether3d/renderer-webgl2`
- **Primary Symbols**: `WebGL2Renderer`, `MeshPhysicalMaterial`, `REALISTIC_MATERIAL_RECIPES`, `createRealisticPbrMaterial`, `blendLayeredMaterialSpecs`, `HemisphereLight`, `DirectionalLight`
- **Workflow**:
  1. Configure `HemisphereLight` for sky-ground ambient IBL plus 4-cascade shadowed `DirectionalLight` (`2048x2048`).
  2. Call `geometry.computeTangents()` on indexed meshes before enabling tangent-space normal maps.
  3. Use `createRealisticPbrMaterial` presets (`automotive_clearcoat`, `brushed_titanium`, `subsurface_skin`, `anisotropic_silk`, `architectural_glass`) and keep visible `PointLight` instances `<= 4`.
