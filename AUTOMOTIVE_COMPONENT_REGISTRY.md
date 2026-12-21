# AUTOMOTIVE COMPONENT REGISTRY

| Component | Generator / Symbol | Status |
|---|---|---|
| 11-Class Calibrated Catalog | `VEHICLE_CATALOG`, `computeEffectiveVehicleSpec` | `IMPLEMENTED` |
| Sculpted Lower Body (11 Classes) | `createSculptedCarBodyGeometry`, `BODY_STYLE_PARAMS` | `IMPLEMENTED` |
| Reflective Glasshouse Cabin | `createSculptedCabinGeometry` | `IMPLEMENTED` |
| Curved Bicubic Bezier Hood & Roof Panels | `createBezierHoodPanelGeometry`, `createBezierRoofPanelGeometry` | `IMPLEMENTED` |
| Chamfered Multi-Piston Brake Caliper | `createBrakeCaliperGeometry` + `createExtrudedBevelGeometry` | `IMPLEMENTED` |
| Hinged Doors, Hood & Trunk + Engine Bay + Suspension Struts | `buildDetailedVehicle`, `applyVehicleStateToRig` (`AutomotiveArticulationState`) | `IMPLEMENTED` |
| Tire V-Tread & 2x2 Twill Carbon Fiber PBR Sets + Surface Wear Overlay | `createTireTreadPbrSet`, `createCarbonFiberPbrSet`, `applySurfaceWearOverlay` | `IMPLEMENTED` |
| Hollow Lathe Tire + Open-Spoke Rim + Brake Disc + Cockpit + Lights | `VehicleBuilder` + `createLatheProfileGeometry` | `IMPLEMENTED` |
| Scale, UV Coverage, Topology & LOD Evaluator | `evaluateVehicleRigQuality` + `decimateMeshLOD` | `IMPLEMENTED` |
