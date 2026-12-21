# GAME UPGRADE ROADMAP

- **P0 (Stability & Validation)**: Validate all 6 `createSculptedCarBodyGeometry()` vehicle classes with `validateMeshGeometry()`; preserve all existing controls, menus, and save data.
- **P1 (Core Driving & HUD)**: Add live Minimap (`#minimap`), 3-2-1-GO countdown, and Quality Preset (`Low`/`Medium`/`High`/`Ultra`) scaling pixel ratio and shadow resolution.
- **P2 (Gameplay Loop & Pit Repair)**: Add Career Credits rewards on race/drift completion and interactive Infield Service Pit repair when entering the pit zone `(0, -12)`.
- **P3 (Verification)**: Run `corepack pnpm check`, `@aether3d/vehicles` unit tests, and update `GAME_TEST_RESULTS.md` & `CHANGELOG.md`.
