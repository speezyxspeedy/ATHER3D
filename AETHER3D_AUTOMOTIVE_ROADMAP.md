# AETHER3D AUTOMOTIVE ROADMAP

- **P0**: Surface modeling (`SurfaceModeling.ts`: cubic Bezier, Catmull-Rom, Lathe, bicubic Bezier patches, surface subdivision, beveled extrusion), Mesh validation/repair/LOD (`MeshDiagnostics.ts`), PBR Material Library + wear overlay (`PbrMaterialLibrary.ts`), WebGL2 Sky-Ground IBL + Clearcoat reflections. **[IMPLEMENTED]**
- **P1**: Uniform 11-class body & glasshouse station catalog (`sports`, `supercar`, `hypercar`, `sedan`, `suv`, `truck`, `muscle`, `hatchback`, `classic`, `offroad`, `race`), bicubic Bezier hood & roof panels, beveled caliper extrusions, hollow lathe tires with directional V-tread PBR maps, 2x2 twill carbon fiber aero maps, hinged doors/hood/trunk, engine bay + 4-corner wishbone/coilover assemblies, `evaluateVehicleRigQuality()`, AI Automotive Skill (`docs/skills/automotive-engineering.md`). **[IMPLEMENTED — BUILD/TEST PENDING]**
- **P2**: Fixed-timestep 120 Hz 4-wheel dynamics, 7-mode camera controller, weather/traffic simulation, `car-benchmark.html` visual benchmark. **[IMPLEMENTED]**
- **P3**: Real-time dynamic environment cubemap probes, NURBS surface importer, glTF automotive export preset. **[PLANNED]**
