# AETHER3D VISUAL VALIDATION LOG

Records exact live browser verification runs alongside honest pending items. Do not extrapolate unverified screenshots or frame rates.

## Verified Live Chromium Sessions
1. **`world-labs.html?v=2` (`1280x800` WebGL2)**:
   - Status: **VERIFIED**
   - Evidence: `0` console/WebGL errors, `Shards: 20`, `Decals: 2`, `SceneVisualAdvisor` score `84/100 PRODUCTION`, topbar bounds cleanly inside viewport (`right=1257.20 <= 1280`).
2. **`volumetric-labs.html?v=1` (`1280x800` WebGL2)**:
   - Status: **PARTIALLY VERIFIED (v1)**
   - Evidence: Scenarios `0, 1, 3, 4, 7, 8, 10, 11` and preset/quality toggles executed with `0` WebGL shader errors and clean layout (`right=1257.20`).
   - Failures caught in v1 (fixed in v2 source): Scenario `2` (`Storm & Lightning`) threw a `RangeError` from inactive `lightningLight` occupying a 5th `PointLight` slot alongside 4 hazard beacons; Scenarios `0` & `3` had suboptimal camera framing.
3. **`fps.html?v=expanded` & `graphics-lab.html?v=2` (Baseline prior to Volumetric v2 integration)**:
   - Status: **VERIFIED (Baseline)**
   - Evidence: `0` console/WebGL errors in headless Chromium.

## Pending Live Browser Verification (Blocked on Quota)
- Browser subagent verification attempt on v2 (`Volumetric 14-Lab WebGL2 Verifier`, `Model: "flash"`) returned `RESOURCE_EXHAUSTED (code 429)`.
- Items compiled and unit-tested (`IMPLEMENTED_AND_TESTED`) awaiting user confirmation/retry of live WebGL2 Chromium verification:
  - `volumetric-labs.html?v=2` (all 14 scenarios, Scenario 2 lightning fix, Scenario 0/3 camera framing)
  - `fps.html` (updated volumetric + Phase 2 destruction/wind/footprint/QA + Forge tactical rifle pod & compound props integration)
  - `stylized-labs.html` (all 10 stylized/anime/SSR/Kuwahara/outline/hybrid scenarios + preset switching)
  - `stylized-world-studio.html` (Benchmarks A–E led by Stylized Japanese Valley, 13 Visual Styles, World Authoring brushes, Composition HUD)
  - `phase2-labs.html` (all 10 Phase 2 procedural world, architecture, physics/cloth/fluid, crowd LOD, NavMesh funnel, probes, and camera/editor scenes)
  - `forge-labs.html` (all 18 Project Forge modeling, CAD/NURBS, CSG Boolean, sculpt, voxel remesh, conformal UV, high-to-low baking & PLY workbench scenes)
