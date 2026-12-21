# AUTOMOTIVE ARCHITECTURE

- **Parametric Geometry (`@aether3d/geometry`)**: `SurfaceModeling.ts` (`evaluateCubicBezier3D`, `evaluateCatmullRom3D`, `createLatheProfileGeometry`, `evaluateBicubicBezierPatch`, `createBezierSurfaceGeometry`, `subdivideSurfaceGeometry`, `createExtrudedBevelGeometry`) + `MeshDiagnostics.ts` (`validateMeshGeometry`, `repairMeshGeometry`, `decimateMeshLOD`).
- **Procedural PBR Materials & Wear (`@aether3d/textures`, `@aether3d/vehicles`)**: `PbrMaterialLibrary.ts` (`generatePbrMaterialMaps`, `applySurfaceWearOverlay`) and `PbrTextures.ts` (`createAsphaltPbrSet`, `createBuildingFacadePbrSet`, `createTerrainGrassPbrSet`, `createTireTreadPbrSet`, `createCarbonFiberPbrSet`).
- **Automotive Assembly & Evaluation (`@aether3d/vehicles`)**:
  - `VehicleCatalog.ts`: 11 vehicle classes (`sports`, `supercar`, `hypercar`, `sedan`, `suv`, `truck`, `muscle`, `hatchback`, `classic`, `offroad`, `race`) with calibrated dimensions, drivetrains, suspension, gearing, and torque curves.
  - `SculptedCarGeometry.ts`: `BODY_STYLE_PARAMS`, `createSculptedCarBodyGeometry`, `createSculptedCabinGeometry`, `createBezierHoodPanelGeometry`, `createBezierRoofPanelGeometry`, `createBrakeCaliperGeometry`.
  - `VehicleBuilder.ts`: `buildDetailedVehicle`, `applyVehicleStateToRig`, `AutomotiveArticulationState` (hinged `leftDoorPivot`, `rightDoorPivot`, `hoodPivot`, `trunkPivot`, engine block & radiator core under the hood bay, 4-corner wishbone/coilover suspension struts, textured rubber tires & twill carbon aero trim).
  - `VehicleAssetEvaluator.ts`: `evaluateVehicleRigQuality` verifying mesh topology, UV coverage spans, physical automotive scale bounds (`lengthM` 3.0–6.5m, `widthM` 1.5–2.5m), articulated/cockpit completeness, and `decimateMeshLOD` validity.
- **Rendering (`@aether3d/renderer-webgl2`)**: PBR GGX + analytic sky-ground IBL + clearcoat Fresnel reflection + 4-cascade shadows + ACES Filmic tone mapping.
