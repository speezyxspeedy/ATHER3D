# Skill: PBR Materials & Texture Pipeline

## Packages
- `@aether3d/textures`: `generatePbrMaterialMaps(presetId, size, seed)` (18 presets: `steel`, `aluminum`, `chrome`, `rust`, `copper`, `carbon_fiber`, `concrete`, `brick`, `marble`, `asphalt`, `wood`, `stone`, `fabric`, `leather`, `ice`, `sand`, `soil`, `snow`).
- `@aether3d/materials`: `MeshStandardMaterial`, `MeshPhysicalMaterial`, `MeshToonMaterial`.

## Recipe
```ts
import { generatePbrMaterialMaps } from '@aether3d/textures';
import { MeshStandardMaterial } from '@aether3d/materials';

const maps = generatePbrMaterialMaps('steel', 256, 42);
const mat = new MeshStandardMaterial({
  color: 0xffffff,
  map: maps.albedo,
  normalMap: maps.normal,
  metallicRoughnessMap: maps.metallicRoughness,
  metalness: maps.preset.metalness,
  roughness: maps.preset.roughness,
});
```

## Common Mistakes
- `MeshStandardMaterial` does **not** have `emissive` or `roughnessMap`; use `MeshPhysicalMaterial` for `emissive` / `clearcoat` and `metallicRoughnessMap` (glTF G=roughness, B=metalness).
- Always call `maps.dispose()` on teardown.
