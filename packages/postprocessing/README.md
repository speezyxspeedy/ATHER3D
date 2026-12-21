# `@aether3d/postprocessing`

Post-processing pass graph and built-in passes for Aether3D:

- `PostProcessComposer`: ping-pong `RenderTarget2D` management, resize handling, pass ordering, and deterministic disposal.
- `ToneMappingPass`: Reinhard and ACES Filmic tone mapping with exposure control.
- `BloomPass`: threshold, strength, radius, and mip-level bloom configuration and shader generation.
- `FXAAPass` and `VignettePass`: screen-space anti-aliasing and vignette passes.
