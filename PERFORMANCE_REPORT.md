# Aether3D Performance Report

Last updated: 2026-11-30

## Methodology

- Package bundle sizes are measured directly from compiled TypeScript `dist/` output via `scripts/audit-dependencies.mjs`.
- Runtime CPU timings are measured via Node `performance.now()` and `@aether3d/testing` (`measureSync`).
- No cross-engine speed claims are made without equivalent side-by-side benchmarks.

## Measured Workspace Baseline

- **Total compiled `dist/` footprint**: ~1.0 MiB across all workspace packages (`scripts/audit-dependencies.mjs`).
- **Full workspace test suite**: 64+ Node tests complete in under 2 seconds (`node --test tests/*.test.mjs`).
- **Automated monitoring**: `corepack pnpm audit:deps` tracks total `dist/` size and external dependency count on every check run.
