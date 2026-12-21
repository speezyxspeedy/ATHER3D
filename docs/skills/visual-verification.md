# Skill: Lighting, Shadows & Visual Verification

## Lighting Setup
- Combine `AmbientLight` (low fill) + `HemisphereLight` (sky/ground bounce) + `DirectionalLight` with 4-cascade shadows (`sun.setShadow({ resolution: 2048, size: 130, cascades: 4, bias: 0.0014 })`).
- Use `SpotLight` from `@aether3d/lighting` for vehicle headlights and flashlights.

## Visual Verification Gates
1. Verify zero console errors and non-blank WebGL2/WebGPU canvas.
2. Inspect close-up vehicle/hero geometry for smooth normals, wheel-arch clearance, and clearcoat reflections.
3. Verify `corepack pnpm check` passes with 0 external runtime dependencies.
