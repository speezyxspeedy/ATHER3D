# AETHER3D MASTER ROADMAP

Status taxonomy: `VERIFIED_PRODUCTION_READY`, `IMPLEMENTED_AND_TESTED`, `IMPLEMENTED_UNVERIFIED`, `PARTIALLY_IMPLEMENTED`, `EXPERIMENTAL`, `EXTERNAL_INTEGRATION`, `NOT_IMPLEMENTED`, `BLOCKED`.

## P0 — Foundation & Quality Correction
- Core Math (`@aether3d/math`), Scene Graph (`@aether3d/scene`), Core Knowledge Index (`@aether3d/core`): `IMPLEMENTED_AND_TESTED`
- Parametric Surface Modeling (`SurfaceModeling.ts`), Mesh Diagnostics & Quality Auditing (`MeshDiagnostics.ts`): `IMPLEMENTED_AND_TESTED`
- Half-Edge Topology (`HalfEdgeMesh`), Modeling Operations (`EditableMesh` bevel/bridge/weld/Catmull-Clark): `IMPLEMENTED_AND_TESTED` (`5/5` modeling tests)
- UV Projection & UV Distortion/Overlap Metrics (`UvEngineering.ts`): `IMPLEMENTED_AND_TESTED`
- Procedural Noise, Texture Baking, Weathering Overlays (`rust`, `mud`, `moss`, `oil`, `peelingPaint`), Stylized Painterly Textures (`@aether3d/textures`): `IMPLEMENTED_AND_TESTED`

## P1 — Production Asset Capabilities
- Hard-Surface & Architectural Asset Kits (`HardSurfaceOps.ts`, `AssetKits.ts`): `IMPLEMENTED_AND_TESTED`
- Automotive 11-Class Modeling, Bezier Panels, Articulation Hinges & Rig Evaluation (`@aether3d/vehicles`): `VERIFIED_PRODUCTION_READY`
- Multi-Layer & Physical Material Authoring (`MeshPhysicalMaterial` + `MaterialAuthoring.ts`) & Hybrid/Toon (`MeshToonMaterial` 7 modes, `STYLIZED_SCENE_PRESETS`, `convertPbrToToonMaterial`): `IMPLEMENTED_AND_TESTED`
- Prefab Inheritance (`PrefabRegistry`) & Scene Serialization: `IMPLEMENTED_AND_TESTED`
- High-Poly to Low-Poly Cage Raycast Baker & Volumetric Boolean CSG: `NOT_IMPLEMENTED`

## P2 — Advanced Graphics, Volumetrics & Stylized Pipelines
- WebGL2 PBR GGX + Anisotropy + Sheen + Iridescence + Clearcoat + POM + Triplanar + Weathering + 4-Cascade Vogel PCF Shadows + Hardware Instancing: `VERIFIED_PRODUCTION_READY`
- Depth-Preserving HDR (`RGBA16F`) `PostProcessComposer` (`SSAO`, `Bloom`, `VolumetricLightShaft`, `DepthOfField`, `MotionBlur`, `ColorGrading`, `ToneMapping`, `Vignette`, `ChromaticAberration`, `FXAA`, `Sharpen`): `IMPLEMENTED_AND_TESTED` (baseline passes verified; new passes unit-tested)
- Cinematic Volumetric Fog, Shadow-Mapped Rays & Rayleigh/Mie/Cloud Sky (`VolumetricFogPass`, `FogVolume`, 12 `VOLUMETRIC_PRESETS`, `VolumetricAtmosphereController`, streetlamp/vehicle/beacon rigs): `IMPLEMENTED_AND_TESTED` (v1 partial Chromium + v2 unit tests green; full v2 Chromium pending)
- Project Reality Stylized/Anime & Hybrid Rendering (`MeshToonMaterial` 7 modes + `normalMap` + `emissive`, native `outlineProgram`, `ScreenSpaceReflectionPass`, `OutlineEdgePass`, `KuwaharaPainterlyPass`, `stylized-labs.html`): `IMPLEMENTED_AND_TESTED` (unit tests `6/6`, pending live Chromium)
- GLSL/WGSL Preprocessor & `ShaderGraph`: `IMPLEMENTED_AND_TESTED`
- Skeletal Animation, Two-Bone IK, CCD IK, Morph Targets, SpringBones (`@aether3d/gameplay`): `IMPLEMENTED_AND_TESTED`
- WebGPURenderer Feature Parity & GPU Skinning: `PARTIALLY_IMPLEMENTED`

## P3 — High-End Ecosystem & Benchmarks
- Live Benchmark Laboratories:
  - `examples/web/fps.html`, `examples/web/aaa-benchmark.html`, `examples/web/graphics-lab.html`, `examples/web/world-labs.html`: `VERIFIED_PRODUCTION_READY` (note: `fps.html` volumetric v2 addition awaits live browser re-check)
  - `examples/web/volumetric-labs.html` (14 scenes) & `examples/web/stylized-labs.html` (10 scenes): `IMPLEMENTED_AND_TESTED`
- Industry glTF 2.0 / `.glb` Scene & Material Exporter (`exportGlb`, `exportGltfJson`): `IMPLEMENTED_AND_TESTED`
- CLI Project Templates (`empty`, `basic-3d`, `physics-game`, `fps-arena`, `automotive-showcase`): `IMPLEMENTED_AND_TESTED`
- AI Engineering Skills + `AetherKnowledgeBase`: `IMPLEMENTED_AND_TESTED`
- KTX2/Basis Universal Compression: `NOT_IMPLEMENTED`

## Phase 2 — World Simulation, Creation Workflows, Crowds & Gameplay Ecosystem
- Procedural Multi-Biome World Generator (`WorldGenerator` 9 biomes, ridge mountains, terrace canyons, meander rivers, 3D caves, `WorldOverrideRegion`, POIs, road splines): `IMPLEMENTED_AND_TESTED`
- Open-World Streaming, Floating Origin Precision & HLOD (`WorldStreamingManager` w/ LRU byte budget, `FloatingOriginController`, `HierarchicalLODCluster`, `createImpostorCardGeometry`): `IMPLEMENTED_AND_TESTED`
- Procedural Architecture & Multi-Block City Districts (`generateProceduralBuildingGeometry` w/ interior rooms/stairwells/balconies/rooftops/damage, `generateCityDistrict`, street furniture): `IMPLEMENTED_AND_TESTED`
- Physics Pro, Soft-Body & Material Destruction (`PhysicsSimulationPro` w/ CCD `sweepSphereAABB`, joints, triggers, `CharacterController`, `ClothSimulation`, `RopeSimulation`, upgraded `DestructibleSystem` w/ material kinds, denting, dependency collapse, destruction LOD): `IMPLEMENTED_AND_TESTED`
- PDE Fluid & Water Simulations (`ShallowWaterField` w/ obstacle masks & droplets, `FluidSmokeGrid2D` w/ thermal buoyancy, vorticity & blackbody combustion outputs, `WorldWindField`, `SurfaceDisplacementGrid`, `InteractiveDoor`, `FootprintAndTrackSpawner`): `IMPLEMENTED_AND_TESTED`
- Animation Pro & High-Density Crowds (`AnimationEventDispatcher`, `BlendTree1D`/`2D`, `retargetPoseByBoneName`, `computeMotionWarpPosition`, `MotionMatchingDatabase` prototype, `FacialAndGazeController`, `solveFootPlacement`, `CrowdSystem` 1,200+ instanced agents w/ 3 LOD tiers): `IMPLEMENTED_AND_TESTED`
- NavMesh Funnel Navigation & RVO Avoidance (`NavMesh` w/ area weights, dynamic obstacles, off-mesh links, funnel smoothing, `stepCrowdAvoidance`): `IMPLEMENTED_AND_TESTED`
- Cinematic Cameras, Lighting Authoring & Rendering Research (`CameraRail`, `CameraBlender`, `CameraShakeAndRecoilRig`, `resolveCameraCollision`, `LightGroupRegistry`, `LightProbeGrid` SH L2, `bakeLightmapBuffer`, `ClusteredLightGrid`, `buildMeshletClusters`, `TemporalAccumulationPass`, `OITCompositePass`, `ShaderDiagnostics`, `TextureGraph`, `LayeredMaterialComposer`, `MaterialInstanceManager`): `IMPLEMENTED_AND_TESTED`
- Editor Workspace, Prefab Variants, Multiplayer, Audio Pro, UI Pro, Gameplay & Visual QA (`SelectionManager`, `TransformGizmoSolver`, `SetMaterialColorCommand`, `PrefabInstanceTracker`, `ClientPredictionBuffer`, `LagCompensationHistory`, `InterestManagementGrid`, `evaluateSpatialAcoustics`, `GameUIPro`, `GameplayFramework`, `ScriptingRuntime`, `auditAssetQuality`, `compareRgbaFrames`): `IMPLEMENTED_AND_TESTED`
- Phase 2 Verification Showcase & FPS Integration (`examples/web/phase2-labs.html` 10 scenes + `examples/web/fps.ts` Phase 2 destruction/wind/footprint/QA hooks): `IMPLEMENTED_AND_TESTED` (compiled & Node-tested; live WebGL2 Chromium verification pending quota reset)

## Project Forge — 3D Modeling, Mesh Engineering, UV Unwrapping & Baking Expansion
- Expanded `BufferGeometry` Core, `WingedEdgeMesh`, `EditableMeshHistory`, `MeshTriangleBVH`, QEM Simplification (`simplifyMeshQem`), LOD Pyramids, Vertex Cache Optimization & Quantization: `IMPLEMENTED_AND_TESTED`
- Full Topological `EditableMesh` Operations (`extrudeEdge/Vertex`, `splitEdge`, `loopCutQuadRing`, `bevelEdge/Vertex`, `dissolveEdge/Faces`, `fillBoundaryLoop`, `bisectMeshPlane`, `separateConnectedComponents`, `mirrorEditableMesh`, `applyProportionalTransform`): `IMPLEMENTED_AND_TESTED`
- Loop & Crease Catmull-Clark Subdivision, Taubin Smoothing, Weighted Normals, BSP CSG Booleans (`booleanUnion`/`Difference`/`Intersection`) & Solid Repair: `IMPLEMENTED_AND_TESTED`
- `SculptMesh` (11 brushes, dyntopo, symmetry, masks, face sets, layers), Surface-Nets `voxelRemeshSurface`, `shrinkwrapToTarget`, `LatticeCage3D`, NURBS/Sweeps/Lofts & CAD Sketch Solids: `IMPLEMENTED_AND_TESTED`
- Conformal UV Unwrap + PCA Shelf/UDIM Packing (`unwrapMeshConformalAndPack`) & 3D Cage Raycast High-to-Low Baking (`bakeHighToLowMaps` w/ SSAA & dilation): `IMPLEMENTED_AND_TESTED`
- Non-Destructive `ModifierStack`, `GeometryGraph`, Category Forge Generators (`ModelAssembly`), `ModelingWorkspaceSession`, `parsePly`/`parseFbxAscii`/`exportPly*` & 18-Scene `examples/web/forge-labs.html` + `fps` upgrades: `IMPLEMENTED_AND_TESTED` (live browser check pending)

## Stylized World Studio — Art Direction, Hand-Painted Worlds & Stylized Ecosystems (2026-12-05)
- Extended `MeshToonMaterial` (`subsurface`, `distanceTint*`, `painterlyBrushStrength`, `warmKeyBias`) + `WebGL2Renderer` `aColor` vertex color multiplication + 4 GLSL/WGSL stylized chunks: `IMPLEMENTED_AND_TESTED`
- 13-Profile `VISUAL_STYLE_LIBRARY` (`hand_painted_fantasy`..`photorealistic_pbr`), `createMaterialFromVisualStyle`, `createMaterialVariation` & `generateHandPaintedMaterialMaps` (12 brushwork suites w/ normal/roughness/AO + LUT/sky ramps): `IMPLEMENTED_AND_TESTED`
- `generateStylizedTerrain` (valley/highlands/forest/coastal/hybrid, spline trails/rivers/ponds, `applyStylizedErosion`, `sculptBrush`, splats, LODs): `IMPLEMENTED_AND_TESTED`
- `createStylizedNatureLayer` (sakura cherry blossoms, pines, broadleaves, shrubs, flowers, reeds, lilies, boulders, ferns, logs + 4 seasons + wind sway) & `createStylizedInstancedVfx` (`cherry_petals`, `drifting_leaves`, `fireflies`, `wind_trails`, `waterfall_mist`): `IMPLEMENTED_AND_TESTED`
- `createStylizedLakeMesh`, `createRiverSplineGeometry`, `createStylizedWaterfall` Voronoi caustics/foam shaders & Japanese Architecture (`createToriiGateAssembly`, `createJapanesePagodaAssembly`, `createArchedWoodenBridgeAssembly`, `createStoneLanternAssembly`, QEM LODs): `IMPLEMENTED_AND_TESTED`
- `StylizedWorldAuthoringSession` (undo/redo sculpt/place), `buildStylizedShotAnchors`, `evaluateWorldComposition`, `generateWorldArtDirectionPlan`, `evaluateStylizedWorldQuality`, 5-Benchmark `examples/web/stylized-world-studio.html` (Japanese Valley hero slice) & `tests/stylized-world-studio.test.mjs` (`8/8`): `IMPLEMENTED_AND_TESTED` (live Chromium verification pending)

## P4 — Further Research
- Dynamic Reflection Cubemaps, Hardware Ray Tracing / Mesh Shaders, Realtime Hardware DDGI: `RESEARCH_REQUIRED` (feasibility evaluated natively via `evaluateRenderingResearchSupport`)
