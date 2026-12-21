# Aether3D Visual Quality, Test & GPU Compatibility Reports

Last updated: 2026-11-30

- **Visual Quality**: Verified live in desktop Chromium on `examples/web/index.html` (`/` WebGL2 + `/?renderer=webgpu` WebGPU), `examples/web/horror.html` (Shadow Hollow survival horror), and `examples/web/racing.html` (Apex Circuit 3D racing with 4-cascade shadows, procedural asphalt, tire smoke, nitro flames, and dynamic FOV).
- **GPU Compatibility**:
  - WebGL2: Verified on desktop Chromium.
  - WebGPU: Verified on desktop Chromium (`/?renderer=webgpu`); opt-in until point/spot/hemisphere lights and shadows reach parity.
- **Performance Baseline**: 41 workspace packages compile to ~1.2 MiB `dist/` total; full workspace check (`validate`, `audit:deps`, `typecheck`, `build`, 73+ tests) runs in ~15 seconds.
