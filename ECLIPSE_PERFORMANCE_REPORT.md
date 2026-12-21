# Project Eclipse — Performance Report

Last updated: 2026-11-30

- **Measured CPU Update Cost (`@aether3d/profiler` live in Chromium)**: **0.3 ms** average CPU frame update time (`#perf-text` reported `0.3 ms` during active gameplay).
- **Graphics Presets**: `QUALITY_PROFILES` (`low`, `medium`, `high`, `ultra`) dynamically configure shadow map resolution (512–2048px) and cascade count (1–4).
- **Test Environment**: Windows Desktop Chromium (WebGL2 backend), 824×674+ viewport.
