# Aether3D Known Issues & Boundaries

Last updated: 2026-11-30

1. **WebGPU feature gaps**: `WebGPURenderer` does not yet support `PointLight`, `SpotLight`, `HemisphereLight`, directional shadow maps, mipmap generation, or float textures; `renderer: 'auto'` remains on WebGL2 until parity is reached.
2. **Example status banner**: `examples/web/main.ts` displays `"WebGPU ready · Lambert shading..."` even though it now renders `MeshStandardMaterial` and alpha blending on WebGPU.
3. **Physics solver scope**: The built-in native physics solver supports sphere and unrotated AABB colliders under identity-transformed parents; full 3D rigid-body/joint simulation requires plugging a backend (e.g., Rapier) into `PhysicsBackend`.
4. **No `.git` metadata**: The workspace is not currently initialized as a Git repository.
5. **Mobile & native shells**: Mobile touch controls and desktop/mobile packaging remain unverified.
