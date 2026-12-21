# Project Eclipse — Test Report

Last updated: 2026-11-30

- **TypeScript & Build (`corepack pnpm --filter @aether3d/example-web typecheck && corepack pnpm --filter @aether3d/example-web build`)**: **PASSED** (0 errors).
- **Live Browser Verification (`http://127.0.0.1:5173/eclipse.html` on desktop Chromium)**: **PASSED** (0 console errors):
  - Main menu rendered and launched campaign.
  - HUD displayed `LVL 1`, `THE FALLEN DISTRICT`, `MISSION 1: BREACH THE RUINS`, `CREDITS: 150 · SP: 1`, and live `Profiler` telemetry.
  - `Digit2` switched to `[2] M4 BREACHER SHOTGUN` (`8 / 48`); `KeyF` fired (`7 / 48`).
  - `KeyK` opened `#skill-modal`, upgraded `Vitality Core` (`Rank 1`, `SP: 0`), and closed cleanly.
  - `Escape` opened `#pause-overlay`, and `Save Campaign` saved to `LocalStorageSaveStorage` (`"Campaign saved."`).
