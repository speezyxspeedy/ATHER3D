# Aether3D Platform Compatibility

Last updated: 2026-11-30

| Platform | Runtime / Backend | Verification Status | Notes |
| --- | --- | --- | --- |
| Windows Desktop (Node.js >= 22) | Headless / ESM | Verified (`67/67` Node tests pass after build) | Used for unit, integration, CLI, serialization, and mock-GPU tests. |
| Desktop Chromium | WebGL2 (`/`) | Verified live (`0` console errors) | Full lighting, normal maps, alpha blending, and 4-cascade shadows. |
| Desktop Chromium | WebGPU (`/?renderer=webgpu`) | Verified live (`0` console errors) | `MeshStandardMaterial` + alpha blending verified; opt-in backend. |
| Mobile Browsers | WebGL2 / WebGPU | Unverified | Touch input and mobile render profiles are planned. |
| Native Desktop Shell | Planned | Unverified | Deferred until web runtime and editor workflows are complete. |
