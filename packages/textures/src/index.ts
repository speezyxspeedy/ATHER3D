export {
  DataTexture,
  FloatDataTexture,
  Texture2D,
  type Texture2DOptions,
  type TextureColorSpace,
  type TextureFilter,
  type TextureSource2D,
  type TextureUploadSource2D,
  type TexturePixelArray,
  type TextureWrap,
} from './Texture2D.js';
export { loadTexture } from './loadTexture.js';
export {
  generateCheckerTexture,
  generateNoiseTexture,
  generateNormalMapFromHeight,
  generateStoneTexture,
  generateWoodGrainTexture,
} from './ProceduralTextures.js';
export {
  PBR_MATERIAL_PRESETS,
  generatePbrMaterialMaps,
  applySurfaceWearOverlay,
  type PbrPresetId,
  type PbrMaterialPresetSpec,
  type GeneratedPbrMaterialMaps,
  type SurfaceWearOptions,
} from './PbrMaterialLibrary.js';
export {
  simplex2D,
  perlin2D,
  worley2D,
  fbmSimplex2D,
  ridgedMultifractal2D,
  domainWarpedFbm2D,
  turbulence2D,
  waveNoise2D,
  blueNoise2D,
  curlNoise2D,
  tileableNoise2D,
  tileableFbm2D,
  generateVoronoiTexture,
  generateFlowMapTexture,
  generateBlueNoiseTexture,
  type WorleySample,
  type NoiseFractalOptions,
} from './ProceduralNoise.js';
export {
  generateBoxProjectionUvs,
  computeUvMetrics,
  type UvAttributeLike,
  type UvGeometryLike,
  type UvAnalysisReport,
} from './UvEngineering.js';
export {
  bakeSurfaceMapsFromHeight,
  packOrmTexture,
  applyImperfectionLayers,
  blendSurfaceTextureLayers,
  applyBurnAndCrackWeathering,
  type BakeHeightSurfaceOptions,
  type BakedSurfaceTextureSet,
  type ImperfectionLayerOptions,
  type SurfaceBlendMode,
  type SurfaceLayerBlendOptions,
} from './TextureBaking.js';
export {
  TEXTURE_QUALITY_PROFILES,
  resizeDataTexture,
  packTextureAtlas,
  extractHeightFromNormal,
  type TextureQualityId,
  type TextureQualityProfile,
  type AtlasInputEntry,
  type AtlasRegion,
  type PackedTextureAtlas,
} from './TexturePipeline.js';
export {
  generateDecalTexture,
  type ProceduralDecalKind,
  type ProceduralDecalTextureSet,
} from './ProceduralDecals.js';
export {
  generateStylizedTexture,
  type StylizedTextureKind,
  type GeneratedStylizedTextureSet,
} from './StylizedTextures.js';
export {
  generateHandPaintedMaterialMaps,
  generateStylizedGradientRampTexture,
  generateStylizedSkyGradientTexture,
  type HandPaintedMaterialKind,
  type HandPaintedMaterialOptions,
  type HandPaintedMaterialMaps,
  type GradientRampStop,
} from './HandPaintedMaterialEngine.js';
export {
  TextureGraph,
  inspectTextureBudget,
  type TextureGraphNodeType,
  type TextureGraphNode,
  type TextureGraphEvaluation,
  type TextureInspectionReport,
} from './TextureGraph.js';
export {
  suggestAutomaticSeamEdges,
  unwrapMeshConformalAndPack,
  transferUvsByNearestSurface,
  classifyUdimTiles,
  type SeamEdge,
  type UvIslandBox,
  type UnwrapResult,
  type UnwrapOptions,
} from './UvUnwrapperPro.js';
export {
  bakeHighToLowMaps,
  bakeBatchHighToLowMaps,
  type BakeMapKind,
  type HighToLowBakeOptions,
  type BakeDiagnosticReport,
  type BakedHighToLowResult,
  type BatchBakeJob,
} from './MeshTextureBaker.js';
export {
  bakePrefilteredEnvironmentMap,
  generateStudioHdriEnvironment,
  generateOutdoorValleyHdriEnvironment,
  type ProceduralHdriOptions,
} from './EnvironmentPrefilter.js';
