# AUTOMOTIVE VISUAL BENCHMARKS & KNOWN LIMITATIONS

## Visual Benchmarks
- `examples/web/car-benchmark.html`: Dedicated automotive benchmark testing clearcoat paint, sky-ground IBL, glasshouse cabin, hollow lathe tires with V-tread PBR maps, twill carbon fiber aero parts, open-spoke alloy rims, brake discs & beveled calipers, hinged panels, tiled asphalt & grass, architectural buildings, and branched trees under Day / Golden Hour / Nighttime lighting.

## Known Limitations
- Hinged `leftDoorPivot`, `rightDoorPivot`, `hoodPivot`, and `trunkPivot` articulate programmatically via `applyVehicleStateToRig(..., { articulation })` without integrated door-swing rigid-body collision volumes.
- Reflections use analytic sky-ground IBL rather than real-time dynamic cubemap probes.
- Interior dashboard/gauges use structured geometric meshes rather than high-resolution rendered instrument cluster textures.
- Environment note: TypeScript compilation and Node unit test execution in this container are currently blocked when child process initialization fails (`-1073741502` / `STATUS_DLL_INIT_FAILED`), so recent automotive expansions require running `pnpm check` and `node --test` on an unblocked runner before release.
