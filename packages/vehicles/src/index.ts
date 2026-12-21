export {
  VEHICLE_CATALOG,
  DEFAULT_CUSTOMIZATION,
  computeEffectiveVehicleSpec,
  type VehicleClassId,
  type DrivetrainType,
  type PaintFinish,
  type TireCompound,
  type TorquePoint,
  type VehicleSpec,
  type VehicleCustomization,
} from './VehicleCatalog.js';
export {
  ROAD_SURFACE_PROPERTIES,
  sampleTorqueCurve,
  VehicleDynamics,
  type RoadSurfaceType,
  type SurfaceProperties,
  type VehicleControlInput,
  type WheelTelemetry,
  type VehicleDamageState,
  type VehicleSimulationState,
} from './VehicleDynamics.js';
export {
  buildDetailedVehicle,
  applyVehicleStateToRig,
  type AutomotiveArticulationState,
  type DetailedVehicleRig,
} from './VehicleBuilder.js';
export {
  CAMERA_MODE_ORDER,
  VehicleCameraController,
  type CameraMode,
  type ReplayFrame,
} from './VehicleCameras.js';
export {
  getWeatherAndSkyConfig,
  TrafficManager,
  type TimeOfDayMode,
  type WeatherMode,
  type EnvironmentLightingSpec,
  type TrafficAgent,
} from './WeatherAndTraffic.js';
export { VehicleAudioEngine } from './VehicleAudio.js';
export {
  createAsphaltPbrSet,
  createBuildingFacadePbrSet,
  createTerrainGrassPbrSet,
  createTireTreadPbrSet,
  createCarbonFiberPbrSet,
  type PbrTextureSet,
} from './PbrTextures.js';
export {
  BODY_STYLE_PARAMS,
  createSculptedCarBodyGeometry,
  createSculptedCabinGeometry,
  createBezierHoodPanelGeometry,
  createBezierRoofPanelGeometry,
  createBrakeCaliperGeometry,
  type BodyStyleParams,
} from './SculptedCarGeometry.js';
export {
  buildRichEnvironment,
  type EnvironmentAssetsHandle,
} from './EnvironmentBuilder.js';
export {
  evaluateVehicleRigQuality,
  type VehicleQualityReport,
} from './VehicleAssetEvaluator.js';
