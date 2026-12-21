# AETHER3D STYLIZED, ANIME & HYBRID PBR RENDERING

## Implemented Systems
- **7-Mode `MeshToonMaterial` & `WebGL2Renderer` (`uMaterialModel == 3`)**:
  - Modes (`ToonStyleMode`): `cel`, `hair`, `skin`, `eye`, `cloth`, `metal`, `painterly`.
  - Controls: `bands`, `rampSoftness`, `shadowThreshold`, `shadowTint`, `specularColor`, `specularSize`, `specularSoftness`, `hairHighlightShift`, `rimColor`, `rimPower`, `rimStrength`, `rimThreshold`, `outlineWidth`, `outlineColor`, `normalMap`, `normalScale`, `emissive`, `emissiveIntensity`.
  - Shader features: Kajiya-Kay dual angel-ring anisotropic hair highlights (`evalAnimeHairCel`), curved-iris dual eye catchlights & lower-arc glow (`evalAnimeEyeGloss`), smoothstepped cel bands, warm terminator cheek scatter in `skin` mode, tangent-space `normalMap` support, and HDR `uEmissive` output for bloom integration. Status: `IMPLEMENTED_AND_TESTED` (`tests/stylized-reality.test.mjs`, pending live Chromium).
- **Native Inverted-Hull Outlines (`WebGL2Renderer.outlineProgram`)**:
  - Distance-compensated vertex-normal extrusion rendered with front-face culling (`gl.FRONT`) for opaque non-blended `MeshToonMaterial` with `outlineWidth > 0`, including `InstancedMesh` support. Status: `IMPLEMENTED_AND_TESTED` (pending live Chromium).
- **Screen-Space Post-Processing (`@aether3d/postprocessing`)**:
  - `OutlineEdgePass` (`readsDepth = true`): World-normal + depth crease edge detector with distance attenuation.
  - `KuwaharaPainterlyPass`: 4-quadrant variance-guided brush-stroke filter + watercolor pigment wash.
  - `ScreenSpaceReflectionPass` (`readsDepth = true`): Depth-derivative world normal reconstruction + binary-refined raymarch for reflective puddles, stylized lagoons, and hybrid PBR roads.
  - Status: `IMPLEMENTED_AND_TESTED` (GLSL full, WGSL passthrough stub, pending live Chromium).
- **Art-Direction Authoring & Conversion (`@aether3d/materials`)**:
  - `8` `STYLIZED_ART_PROFILES` (`genshin_character`, `genshin_hair`, `genshin_environment`, `anime_cloth`, `stylized_foliage`, `anime_eye_gloss`, `painterly_stone`, `cel_metal`).
  - `10` `STYLIZED_SCENE_PRESETS` (`anime_character`, `anime_environment`, `cel_shaded_action`, `hand_painted_fantasy`, `stylized_low_poly`, `comic_book`, `outline_focused`, `painterly_environment`, `semi_realistic_anime`, `hybrid_pbr_toon`).
  - `convertPbrToToonMaterial(source, overrides)` preserving color, maps, opacity, alphaMode, side, and auto-selecting `'metal'` vs `'cel'`.
- **Procedural Painterly Textures (`@aether3d/textures`)**:
  - `generateStylizedTexture` producing paired tileable sRGB albedo + linear sculpted normal maps across 8 kinds (`hand_painted_wood`, `hand_painted_stone`, `anime_grass`, `painterly_rock`, `cel_fabric`, `painterly_bark`, `anime_sky_gradient`, `watercolor_paper`).
- **Validation Showcase (`examples/web/stylized-labs.html`)**:
  - 10 interactive scenarios spanning character busts, hair/eye closeups, cel combat arcs, outline comparisons, hand-painted materials, stylized forest, anime clouds/shrine monoliths, stylized coastline water + SSR, dusk cel city, and hybrid PBR/Toon side-by-side validation. Status: `IMPLEMENTED_AND_TESTED` (`tsc -b` + unit suite clean; Chromium run pending).

## Stylized World Studio Ecosystem Expansion (2026-12-05)
- **Stylized Shader Chunks & `MeshToonMaterial` + Vertex Colors (`@aether3d/shaders`, `@aether3d/materials`, `@aether3d/renderer-webgl2`)**:
  - Added GLSL & WGSL chunks `stylized_distance_tint` (`evalDistanceColorBlend`), `stylized_sss_wrap` (`evalStylizedSubsurface`), `stylized_gradient_ramp` (`evalStylizedGradientRamp`), and `stylized_painterly_brush` (`evalPainterlyBrushMod`).
  - Extended `MeshToonMaterial` with `subsurface`, `subsurfaceColor`, `distanceTintColor`, `distanceTintStrength`, `distanceTintRange`, `painterlyBrushStrength`, and `warmKeyBias`; wired `aColor` (location `9`, `uHasVertexColor`) vertex colors and new uniforms across `WebGL2Renderer` forward & instanced shading.
- **13-Profile Visual Style Library & Runtime Variations (`@aether3d/materials`)**:
  - Added `VISUAL_STYLE_LIBRARY` (`listVisualStyles`, `getVisualStyle`, `shiftColorHsl`, `createMaterialFromVisualStyle`, `createMaterialVariation`, `applyVisualStyleToToonMaterial`) covering all 13 curated profiles (`hand_painted_fantasy`, `anime_inspired_3d`, `cel_shaded_cartoon`, `painterly_environment`, `stylized_japanese_landscape`, `stylized_nature`, `low_poly_diorama`, `storybook_fantasy`, `soft_pastel`, `dark_fantasy`, `stylized_scifi`, `hybrid_realistic_stylized`, `photorealistic_pbr`) with original palettes and zero third-party IP copying.
- **Hand-Painted Brushwork Engine (`@aether3d/textures`)**:
  - Added `generateHandPaintedMaterialMaps` across 12 kinds (`japanese_plaster`, `vermilion_lacquer`, `mossy_shrine_stone`, `cypress_timber`, `shingle_roof`, `sakura_bark`, `stylized_soil_path`, `painted_cliff_slate`, `stylized_foliage_leaf`, `cherry_blossom_cluster`, `shoji_screen`, `terracotta_tile`) synthesizing sRGB brushwork albedo + linear normal, roughness, and cavity AO maps w/ curvature edge highlighting, plus `generateStylizedGradientRampTexture` and `generateStylizedSkyGradientTexture`.
- **Procedural Stylized Terrain, Seasonal Flora & Animated Water (`@aether3d/terrain`, `@aether3d/vegetation`, `@aether3d/water`)**:
  - Added `generateStylizedTerrain` (5 presets incl. `japanese_valley`, spline shrine paths & rivers, lake basins, waterfall cliff lips, `applyStylizedErosion`, `sculptBrush`, vertex-color splat blending, 3-tier LODs).
  - Added `createStylizedNatureLayer` (cherry blossoms, Japanese pines, broadleaves, shrubs, flowers, reeds, lotus lily pads, moss boulders, ferns, logs) w/ 4 seasonal palettes (`spring_sakura`, `summer_lush`, `autumn_maple`, `winter_frost`) and wind sway updates.
  - Added `createStylizedLakeMesh`, `createRiverSplineGeometry`, and `createStylizedWaterfall` GPU `ShaderMaterial` pipelines with animated Voronoi caustics, flow UVs, shoreline foam, and plunging foam crests.
- **Japanese Architecture, Stylized VFX, Camera Rails, Composition Intelligence & World Authoring (`@aether3d/modeling`, `@aether3d/particles`, `@aether3d/cameras`, `@aether3d/editor`, `@aether3d/engine`)**:
  - Added `createToriiGateAssembly`, `createJapanesePagodaAssembly`, `createArchedWoodenBridgeAssembly`, `createStoneLanternAssembly`, `createStylizedCottageAssembly`, and `createStylizedLodChain`.
  - Added `createStylizedInstancedVfx` (`cherry_petals`, `drifting_leaves`, `fireflies`, `wind_trails`, `magic_sparkles`), `createStylizedParticleEmitterPreset`, `buildStylizedShotAnchors`, `createValleyCinematicTourRail`, `StylizedWorldAuthoringSession` (`TerrainSculptCommand`, `PlaceWorldAssetCommand` w/ `EditorHistory` undo/redo), `evaluateWorldComposition`, `generateWorldArtDirectionPlan`, `applyVisualStyleToScene`, and `evaluateStylizedWorldQuality`.
  - Built 5-benchmark `examples/web/stylized-world-studio.html` (`japanese_valley` hero slice + Benchmarks B–E) + `tests/stylized-world-studio.test.mjs` (`8/8` passing; live WebGL2 Chromium verification pending).

## Known Limitations
- WGSL templates for `ScreenSpaceReflectionPass`, `OutlineEdgePass`, and `KuwaharaPainterlyPass` currently compile as passthrough shaders (full implementation is GLSL / WebGL2).
- `ScreenSpaceReflectionPass` traces screen-space depth only (no cubemap probe fallback on screen-edge misses).
- Dedicated face SDF threshold shadow maps for flat anime face lighting remain future work.
