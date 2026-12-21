export { Engine, type EngineOptions, type FrameScheduler, type RendererSelection } from './Engine.js';
export {
  analyzeSceneQuality,
  applySafeSceneFixes,
  type DiagnosticSeverity,
  type SceneDiagnosticCategory,
  type SceneDiagnosticIssue,
  type SceneQualityMetrics,
  type SceneQualityGrade,
  type SceneQualityReport,
  type AnalyzeSceneOptions,
  type AutoFixResult,
} from './SceneVisualAdvisor.js';
export {
  WeatherController,
  resolveWeatherPreset,
  type WeatherCondition,
  type TimeOfDayPreset,
  type WeatherPresetSpec,
  type WeatherControllerOptions,
} from './WeatherController.js';
export {
  VolumetricAtmosphereController,
  type VolumetricAtmosphereControllerOptions,
  type ExplosionVolumeOptions,
  type ParticlePlumeOptions,
  type VolumetricPlumeHandle,
} from './VolumetricController.js';
export {
  createStreetLampRig,
  createVehicleLightRig,
  createWarningBeaconRig,
  type StreetLampRigOptions,
  type StreetLampRigHandle,
  type VehicleLightRigOptions,
  type VehicleLightRigHandle,
  type WarningBeaconRigHandle,
} from './VolumetricLights.js';
export {
  createFractureShards,
  DestructibleProp,
  DestructibleSystem,
  type DestructibleMaterialKind,
  type DamageStage,
  type FractureShardOptions,
  type DestructiblePropOptions,
} from './DestructibleSystem.js';
export {
  generateCityDistrict,
  type CityArchitecturalStyle,
  type CityBlockOptions,
  type CityColliderBounds,
  type GeneratedCityDistrict,
} from './CityGenerator.js';
export {
  WorldWindField,
  SurfaceDisplacementGrid,
  InteractiveDoor,
  FootprintAndTrackSpawner,
  type WindBlastWave,
} from './EnvironmentInteraction.js';
export {
  CrowdSystem,
  type CrowdAgentSpec,
  type CrowdTelemetry,
} from './CrowdSystem.js';
export {
  auditAssetQuality,
  type AssetDefectFinding,
  type AssetQualityReport,
} from './AssetQualityAuditor.js';
export {
  generateProceduralEnvironment,
  type EnvironmentBiomePreset,
  type ProceduralEnvironmentOptions,
  type ProceduralEnvironmentHandle,
} from './EnvironmentGenerator.js';
export * from '@aether3d/cameras';
export { WebGL2Renderer, type WebGLSurface } from '@aether3d/renderer-webgl2';
export { WebGPURenderer, type WebGPURendererOptions, type WebGPUSurface } from '@aether3d/renderer-webgpu';
export {
  RenderGraph,
  RenderTarget2D,
  type RenderGraphContext,
  type RenderGraphExecutionReport,
  type RenderGraphPassDefinition,
  type RenderGraphPassReport,
  type RenderGraphTargetSpec,
  type RenderTarget2DOptions,
  type RenderTargetFormat,
  type Renderer,
  type RendererBackend,
  type RendererCapabilities,
  type RendererShadowState,
  type SceneRenderPipeline,
  type ScreenPassOptions,
  type ScreenPassUniformValue,
  type TypedScreenPassUniform,
  evaluateRenderingResearchSupport,
  ClusteredLightGrid,
  buildMeshletClusters,
  selectAdaptiveQualityProfile,
  type TechniqueSupportState,
  type RenderingTechniqueStatus,
  type ClusteredLightInput,
  type MeshletCluster,
  type PlatformTargetKind,
} from '@aether3d/rendering';
export * from '@aether3d/postprocessing';
export {
  HemisphereLight,
  PointLight,
  SpotLight,
  LightGroupRegistry,
  sampleLightingVolumes,
  LightProbeGrid,
  validateLightmapUvs,
  bakeLightmapBuffer,
  analyzeSceneExposure,
  type LightGroup,
  type LightingVolume,
  type SphericalHarmonicsL2,
  type LightmapUvReport,
  type BakedLightmapBuffer,
  type SceneExposureReport,
} from '@aether3d/lighting';
export * from '@aether3d/math';
export * from '@aether3d/geometry';
export * from '@aether3d/gameplay';
export * from '@aether3d/gltf';
export * from '@aether3d/scene';
export * from '@aether3d/textures';
export * from '@aether3d/ecs';
export * from '@aether3d/core';
export {
  STYLIZED_ART_PROFILES,
  STYLIZED_SCENE_PRESETS,
  REALISTIC_MATERIAL_RECIPES,
  UNIVERSAL_MATERIAL_CATALOG,
  createStylizedToonMaterial,
  createRealisticPbrMaterial,
  createUniversalMaterial,
  blendLayeredMaterialSpecs,
  convertPbrToToonMaterial,
  type StylizedProfileId,
  type StylizedArtProfile,
  type StylizedScenePresetId,
  type StylizedScenePresetSpec,
  type RealisticRecipeId,
  type UniversalMaterialId,
  type UniversalMaterialSpec,
  type UniversalMaterialOptions,
  type LayeredSurfaceInput,
  DEFAULT_CALIBRATION_PREVIEW_SPEC,
  LayeredMaterialComposer,
  MaterialInstanceManager,
  type MaterialLayerBlendRule,
  type MaterialLayerDefinition,
  type MaterialInstanceOverrides,
  type CalibrationPreviewRigSpec,
  VISUAL_STYLE_LIBRARY,
  listVisualStyles,
  getVisualStyle,
  shiftColorHsl,
  createMaterialFromVisualStyle,
  createMaterialVariation,
  applyVisualStyleToToonMaterial,
  type VisualStyleId,
  type MaterialRenderMode,
  type VisualStylePalette,
  type VisualStylePostTuning,
  type VisualStyleDefinition,
  type StyleMaterialRequest,
} from '@aether3d/materials';
export {
  Clock,
  StandardMaterial,
  PBRMaterial,
  ToonMaterial,
  TransformNode,
  Color3,
  Matrix,
  HemisphericLight,
  FreeCamera,
  UniversalCamera,
  ArcRotateCamera,
  FollowCamera,
  AetherStudio,
  toKeyframedClip,
  toAnimationGroup,
  type BabylonStandardMaterialOptions,
  type BabylonPBRMaterialOptions,
  type AetherStudioOptions,
  type AetherPostProcessingOptions,
} from './UnifiedStudio.js';
export {
  evaluateWorldComposition,
  generateWorldArtDirectionPlan,
  applyVisualStyleToScene,
  evaluateStylizedWorldQuality,
  type CompositionLayerSummary,
  type WorldCompositionReport,
  type CompositionEvaluationOptions,
  type WorldArtDirectionIntent,
  type WorldArtDirectionPlan,
  type StylizedWorldQualityReport,
} from './StylizedWorldComposition.js';
