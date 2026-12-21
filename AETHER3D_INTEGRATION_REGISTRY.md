# AETHER3D EXTERNAL INTEGRATION REGISTRY

Per `DEPENDENCY_POLICY.md`, Aether3D maintains **zero third-party runtime dependencies** (`typescript`, `vite`, and `@webgpu/types` remain dev-only).

| External Technology | Usage Category | License | Status | Notes |
|---|---|---|---|---|
| `Three.js` / `Babylon.js` API Ergonomics | API Compatibility Layer (`@aether3d/engine` `UnifiedStudio.ts`) | Native Aether3D MIT implementation | `IMPLEMENTED_UNVERIFIED` | Preserves native WebGL2/WebGPU engine; exposes ergonomic `AetherStudio`, `MeshBuilder`, `AnimationMixer`, `ArcRotateCamera` without importing external runtime code |
| `@webgpu/types` | TypeScript Compile Declarations (`devDependencies`) | BSD-3-Clause | `IMPLEMENTED_AND_TESTED` | Zero emitted JS bytes |
| `Basis Universal / KTX2` | GPU Compressed Textures | Apache-2.0 (planned optional adapter) | `NOT_IMPLEMENTED` | Target P3 asset pipeline adapter behind clean loader abstraction |
