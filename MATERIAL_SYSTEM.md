# Aether3D Material System

Last updated: 2026-11-30

- `MeshBasicMaterial`: Unlit color/map material.
- `MeshLambertMaterial`: Diffuse Lambertian shading.
- `MeshStandardMaterial`: GGX metallic-roughness PBR (`roughness`, `metalness`, `normalMap`, `metallicRoughnessMap`, `normalScale`).
- `MeshPhysicalMaterial`: Extends `MeshStandardMaterial` with `clearcoat`, `clearcoatRoughness`, `transmission`, `ior`, `thickness`, `emissive`, and `emissiveIntensity`.
- `MeshToonMaterial`: Multi-band cel shading (`bands`, `shadowTint`, `rimColor`, `rimPower`, `rimStrength`) for stylized anime rendering.
- `ShaderMaterial`: Custom GLSL/WGSL shader source + uniform container.
