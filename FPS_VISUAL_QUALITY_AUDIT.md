# AETHER3D × VANGUARD ZERO (`fps.html`) — Phase 1 Visual Quality Audit

This audit records verified visual, geometric, material, texture, and renderer bottlenecks found in the existing `examples/web/fps.html` tactical FPS codebase (`fps.ts`, `fps/materials.ts`, `fps/rifle.ts`, `fps/character.ts`, `fps/arena.ts`) and core Aether3D engine modules (`packages/renderer-webgl2/src/WebGL2Renderer.ts`).

---

## 1. Materials & Procedural Texture Gaps (`examples/web/fps/materials.ts`)

- **Low Texture Resolution**: Metallic detail maps (`chromeMaps`, `copperMaps`) use `64x64`, while structural maps (`steelMaps`, `carbonMaps`, `concreteMaps`, `asphaltMaps`, `brickMaps`, `woodMaps`, `fabricMaps`, `leatherMaps`) use `128x128`. At first-person viewmodel proximity (`near = 0.04`) and across the `130x130` courtyard, texel stair-stepping and repetitive micro-patterns remain visible.
- **Unused Height/AO/Curvature Baking**: Only `generatePbrMaterialMaps` + `applySurfaceWearOverlay` are used. The project does not yet leverage `@aether3d/textures`'s `bakeSurfaceMapsFromHeight`, `applyImperfectionLayers` (curvature edge wear, rust, water streaks, oil blotches, fingerprint roughness variation), or `generateVoronoiTexture` (cracked masonry/concrete variation).
- **Incomplete Map Binding & Flat Scalar Surfaces**: Materials such as `polymer`, `hazardYellow`, `uniformOlive`, `uniformBreacher`, `uniformHeavy`, `uniformMarksman`, `helmetArmor`, and `brass` omit `metallicRoughnessMap` (or base `map` on `polymer`), resulting in uniform roughness across creases and exposed edges.
- **Missing Material Roles for Arena Upgrade**: No foliage bark/leaf materials, weathered boulder stone material, glazed compound glass material, illuminated building window trim material, or weathered courtyard paint/oil decal materials.

---

## 2. First-Person Weapon & Viewmodel Gaps (`examples/web/fps/rifle.ts`)

- **Primitive Box Assembly**: While `stock` and `grip` use `createExtrudedBevelGeometry` and `barrel`/`scopeTube` use `createLatheProfileGeometry`, key close-up parts remain plain boxes/cylinders:
  - `upperReceiver` & `lowerReceiver` (`createTiledBox`), missing flared magazine well, ejection port bevel cutout, shell deflector slant, forward assist cylindrical plunger, and fire selector switch.
  - `topRail` is a smooth flat box instead of slotted Picatinny rail teeth (`1913` lugs).
  - `handguard` is an un-slotted `createTiledBox`, lacking M-LOK ventilation cutouts, front gas-block sling swivel/sight tower, and heat-shroud chamfers.
  - `foregrip`, `peqBody`, and `magUpper`/`magLower` lack ergonomic taper, baseplate pull loop, or molded ribbing.
  - Holographic optic (`wallL`, `wallR`, `hoodTop`, `baseMount`) uses slab boxes without beveled hood flares or side brightness buttons; DMR scope lacks elevation/windage turrets and magnification throw lever.
  - First-person arms (`rightSleeve`, `leftSleeve`) and gloves (`rightGlove`, `leftGlove`, `triggerFinger`) are single tubes and boxes without multi-knuckle hard-shell armor pads, thumb wrap, wrist tactical watch/cuff fold, or forearm contours.
  - Flash suppressor / muzzle crown lacks slotted compensator prongs or suppressor baffle rings.

---

## 3. Enemy Soldier Character Gaps (`examples/web/fps/character.ts`)

- **Box & Sphere Silhouette**:
  - `pelvisMesh`, `chestMesh` (`BoxGeometry`), `vestMesh`, `packMesh`, `visorMesh`, `faceShield`, knee `pad`, and `bootL`/`bootR` are axis-aligned box primitives (`createTiledBox`).
  - `helmetMesh` is a sphere (`SphereGeometry`), missing combat high-cut shell profile, front brim flare, NVG mount bracket, side ARC rails, and headset ear cups.
  - Armor lacks contoured front/back ballistic ceramic plates (`createExtrudedBevelGeometry`), MOLLE chest mag pouches, shoulder pauldrons, articulated collar guard, and combat boot tread/toe-cap bevels.
  - Enemy weapon (`eReceiver`, `eMag`, `eOptic`, `eBarrel`) lacks handguard, stock, scope rings, and muzzle flash-hider geometry.
- **Animation & Hitbox Integrity to Preserve**:
  - Must retain exact bone hierarchy (`rootBone`, `pelvis`, `spine`, `chest`, `neck`, `head`, arms, legs), `MorphTargetController` (`breathe`), `ProceduralLocomotionSolver`, `TwoBoneIKSolver`, `LookAtConstraint`, and `hitboxMeshes` (`head` / `torso` / `limb`) mappings so gameplay damage and IK keep working seamlessly.

---

## 4. Arena Architecture, Props & Natural Environment Gaps (`examples/web/fps/arena.ts`)

- **Jersey Barriers (`addJerseyBarrier`)**: Currently single flat `3.6 x 1.12 x 0.68` rectangular concrete boxes instead of authentic flared/tapered trapezoidal concrete Jersey barrier profiles with lift slots.
- **Command Bunker & Compound Walls**: The NE forward bunker (`brick`) is a bare rectangular block with a flat slab roof — missing recessed armored blast door, armored window apertures with translucent tinted glass, corner buttress chamfers, rooftop HVAC louver unit (`createLouverVentGeometry`-style slats), and comms antenna tower. Compound walls lack chamfered coping stones and security razor/frame beams.
- **Timber Crates & Oil Drums**: Crates (`addCrateStack`) are plain cubes without recessed side panels or diagonal timber framing battens; explosive barrels (`drumGeo`) are plain cylinders without rolled structural chime hoops or bung hardware.
- **Catwalk Structure**: Lacks side I-beam stringers, diagonal cross-bracing under struts, and ladder rungs/kickplates.
- **Skyline**: 18 distant towers are dual-box silhouettes without setback upper tiers, rooftop mechanical penthouses, or emissive facade strips.
- **Missing Organic Landscape & Decals**: Zero rocks/boulders, zero branched foliage/trees around perimeter embankments, and zero instanced wind-animated grass clumps (`@aether3d/vegetation` `createGrassField` cannot currently draw via `InstancedMesh` in WebGL2).

---

## 5. Core Aether3D Engine & Renderer Bottlenecks Found

1. **No GPU `InstancedMesh` Support in `WebGL2Renderer` (`packages/renderer-webgl2/src/WebGL2Renderer.ts`)**:
   - `@aether3d/scene` provides `InstancedMesh` and `@aether3d/vegetation` provides `createGrassField`, plus `capabilities.instancing` reports `true`, yet `WebGL2Renderer.drawMesh()` only executes single-instance `gl.drawElements` / `gl.drawArrays` without uploading `instanceMatrix` / `instanceColor` buffers or calling `drawElementsInstanced` / `drawArraysInstanced`.
   - Fix needed in Aether3D first: Upgrade `WebGL2Renderer` vertex shader, VAO setup, and render loop to genuinely render `InstancedMesh` via hardware instancing (`aInstanceMatrix` `vec4`x4 + `aInstanceColor` `vec4` attributes with `vertexAttribDivisor`, supporting both opaque/cutout main pass and shadow depth pass).
2. **Missing `aoMap` Channel & Exponential Atmospheric Distance Fog in `WebGL2Renderer`**:
   - Adding optional `aoMap` binding/sampling (`uHasAoMap`, `uAoMap`, `uAoMapIntensity`) and atmospheric exponential-squared fog uniforms (`uFogColor`, `uFogDensity` synced from `Scene.fog`) directly strengthens depth separation and crevice realism for both `fps.html` and future Aether3D scenes.
3. **Reusable Procedural Environmental Geometry Helpers Missing in `@aether3d/geometry`**:
   - Jersey barrier extruded profile, multi-faceted sculpted rock/boulder geometry (`createBoulderGeometry`), and multi-tier organic branched tree canopy/trunk generators belong in reusable Aether3D packages rather than duplicated inline helpers.

---

## Execution Order (Phases 2–8)

1. Implement real hardware `InstancedMesh` + `aoMap` + scene fog support in `@aether3d/renderer-webgl2` (and depth shadow instancing).
2. Add reusable procedural prop/organic geometry generators to `@aether3d/geometry`.
3. Upgrade `fps/materials.ts` (256px heightfield-baked PBR maps, AO + curvature wear + imperfection layers + Voronoi + foliage/glass/decal materials).
4. Overhaul `fps/rifle.ts` (multi-part Picatinny teeth, slotted M-LOK handguard, bevel-flared receiver & magwell, tactical turret LPVO, articulated gloved fingers/knuckles).
5. Overhaul `fps/character.ts` (sculpted plate carriers, MOLLE pouches, contoured combat helmet + earpro + NVG mount, pauldrons, articulated boots, detailed enemy weapon).
6. Overhaul `fps/arena.ts` & `fps.ts` (extruded concrete Jersey barriers, detailed multi-part crates/drums/bunker/skyline, instanced perimeter trees & `createGrassField` grass, perimeter boulders, courtyard decals, fog + rim lighting).
7. Sync Aether3D documentation (`AETHER3D_RENDERING_SYSTEMS.md`, `AETHER3D_KNOWN_LIMITATIONS.md`, `AETHER3D_BENCHMARK_RESULTS.md`, `docs/skills/*`, `CHANGELOG.md`) and run verification/checks where host environment permits.
