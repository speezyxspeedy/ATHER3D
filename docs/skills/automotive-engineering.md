# Skill: Automotive Engineering & Modeling

## Packages
- `@aether3d/geometry`: `createLatheProfileGeometry`, `evaluateCubicBezier3D`, `evaluateCatmullRom3D`, `evaluateBicubicBezierPatch`, `createBezierSurfaceGeometry`, `subdivideSurfaceGeometry`, `createExtrudedBevelGeometry`, `validateMeshGeometry`, `repairMeshGeometry`, `decimateMeshLOD`.
- `@aether3d/vehicles`: `VEHICLE_CATALOG` (11 classes: `sports`, `supercar`, `hypercar`, `sedan`, `suv`, `truck`, `muscle`, `hatchback`, `classic`, `offroad`, `race`), `createSculptedCarBodyGeometry`, `createSculptedCabinGeometry`, `createBezierHoodPanelGeometry`, `createBezierRoofPanelGeometry`, `createBrakeCaliperGeometry`, `createTireTreadPbrSet`, `createCarbonFiberPbrSet`, `buildDetailedVehicle`, `applyVehicleStateToRig`, `evaluateVehicleRigQuality`, `VehicleDynamics`.
- `@aether3d/textures`: `generatePbrMaterialMaps` (`carbon_fiber`, `steel`, `chrome`, `asphalt`, `leather`, `fabric`), `applySurfaceWearOverlay`.

## Workflow
1. Select or extend a class in `VEHICLE_CATALOG` and ensure matching parameters in `BODY_STYLE_PARAMS`.
2. Use `createSculptedCarBodyGeometry` + `createSculptedCabinGeometry` for lower hull and glasshouse, `createBezierHoodPanelGeometry` / `createBezierRoofPanelGeometry` for Class-A curved panels, and `createExtrudedBevelGeometry` (`createBrakeCaliperGeometry`) for chamfered hardware.
3. Use `createLatheProfileGeometry` with `createTireTreadPbrSet` for hollow grooved rubber tires and alloy rim lips, and `createCarbonFiberPbrSet` for aero splitters, skirts, diffusers, and rear wings.
4. Wire hinged assemblies (`leftDoorPivot`, `rightDoorPivot`, `hoodPivot`, `trunkPivot`) using `applyVehicleStateToRig` with `AutomotiveArticulationState`.
5. Validate every assembled rig with `evaluateVehicleRigQuality(rig, spec)` (checking mesh topology, UV spans, physical dimensions, articulation pivots, and LOD decimation) before committing.
