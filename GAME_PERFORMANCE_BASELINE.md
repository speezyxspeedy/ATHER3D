# GAME PERFORMANCE BASELINE

- **Physics Step**: Fixed `1/120`s (`8.33ms` simulation step) with `0.05s` frame delta clamp.
- **Quality Presets**:
  - `low`: pixelRatio `1.0`, shadow resolution `512`
  - `medium`: pixelRatio `1.25`, shadow resolution `1024`
  - `high`: pixelRatio `min(dpr, 1.75)`, shadow resolution `2048`
  - `ultra`: pixelRatio `min(dpr, 2.0)`, shadow resolution `2048`
- **PBR Texture Budget**: 3 procedural 256×256 PBR sets (Asphalt, Facade, Terrain) shared across road segments, buildings, and terrain.
