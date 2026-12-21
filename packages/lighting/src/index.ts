export {
  Light,
  AmbientLight,
  DirectionalLight,
  type DirectionalShadowSettings,
} from '@aether3d/scene';
export { PointLight, SpotLight, HemisphereLight } from './Light.js';
export {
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
} from './LightingAuthoring.js';
