export {
  WaterSurface,
  type WaterSurfaceOptions,
  type WaveOctave,
} from './WaterSurface.js';
export {
  MAX_WATER_RIPPLES,
  DEFAULT_WATER_RIPPLE_CONFIG,
  WaterRippleSystem,
  defaultWaterRippleSystem,
  type WaterRippleEvent,
  type WaterRippleConfig,
  type PackedRippleUniforms,
} from './WaterRippleSystem.js';
export {
  STYLIZED_WATER_PRESETS,
  createStylizedWaterConfig,
  WaveSimulation2D,
  type StylizedWaterPresetName,
  type StylizedWaterConfig,
  type WaveSimulation2DOptions,
} from './StylizedWaterSurface.js';
export {
  ShallowWaterField,
  type ShallowWaterOptions,
  type WaterDroplet,
} from './ShallowWaterSim.js';
export {
  createStylizedWaterShaderMaterial,
  createStylizedLakeMesh,
  createRiverSplineGeometry,
  createStylizedWaterfall,
  type StylizedWaterShaderOptions,
  type StylizedLakeOrRiverMesh,
  type StylizedWaterfallOptions,
  type StylizedWaterfallHandle,
} from './StylizedWaterSystem.js';
