export { SceneNode, Group } from './SceneNode.js';
export { Scene } from './Scene.js';
export {
  FogVolume,
  VOLUMETRIC_PRESETS,
  createDefaultAtmosphereSettings,
  createDefaultVolumetricSettings,
  type FogVolumeShape,
  type FogVolumeKind,
  type FogVolumeOptions,
  type VolumetricPresetId,
  type VolumetricPresetSpec,
  type AtmosphericScatteringSettings,
  type VolumetricLightingSceneSettings,
} from './Volumetric.js';
export { Camera, PerspectiveCamera, OrthographicCamera, orientCamera } from './Camera.js';
export { Mesh } from './Mesh.js';
export { InstancedMesh } from './InstancedMesh.js';
export {
  SkinnedMesh,
  MAX_GPU_BONES,
  MAX_GPU_MORPH_TARGETS,
  type MatrixLike,
  type BoneLike,
} from './SkinnedMesh.js';
export {
  ReflectionProbe,
  findBestReflectionProbe,
  type ReflectionProbeOptions,
} from './ReflectionProbe.js';
export { Raycaster, type RaycastIntersection } from './Raycaster.js';
export { LODGroup, type LODLevel } from './LODGroup.js';
export { BVHTree, type SpatialEntry } from './SpatialIndex.js';
export {
  SurfaceDecalSystem,
  type SurfaceDecalSystemOptions,
  type SpawnSurfaceDecalOptions,
} from './DecalSystem.js';
export { Light, AmbientLight, DirectionalLight, type DirectionalShadowSettings } from './Light.js';
export {
  Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  MeshPhysicalMaterial,
  MeshToonMaterial,
  ShaderMaterial,
  type MaterialOptions,
  type MaterialSide,
  type MaterialAlphaMode,
  type StandardMaterialOptions,
  type PhysicalMaterialOptions,
  type ToonMaterialOptions,
  type ToonStyleMode,
  type ShaderMaterialOptions,
  type ShaderUniformValue,
} from '@aether3d/materials';
export { SceneNodeComponent, attachSceneNode } from './SceneNodeComponent.js';
export {
  FloatingOriginController,
  WorldStreamingManager,
  HierarchicalLODCluster,
  createImpostorCardGeometry,
  type StreamingCellFactory,
  type StreamingCellEntry,
  type WorldStreamingStats,
  type WorldStreamingOptions,
} from './WorldStreaming.js';
