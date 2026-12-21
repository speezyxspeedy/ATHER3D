/**
 * Aether3D — Complete Unified 3D Graphics, Modeling, Physics & Game Engine Library.
 *
 * Re-exports every isomorphic runtime subsystem across all 43 Aether3D library packages
 * (plus package namespaces and library metadata). For Node CLI utilities, import `aether3d/cli`.
 */

import * as ai from '../packages/ai/dist/index.js';
import * as assets from '../packages/assets/dist/index.js';
import * as cameras from '../packages/cameras/dist/index.js';
import * as core from '../packages/core/dist/index.js';
import * as ecs from '../packages/ecs/dist/index.js';
import * as editor from '../packages/editor/dist/index.js';
import * as engine from '../packages/engine/dist/index.js';
import * as exporters from '../packages/exporters/dist/index.js';
import * as gameplay from '../packages/gameplay/dist/index.js';
import * as geometry from '../packages/geometry/dist/index.js';
import * as gltf from '../packages/gltf/dist/index.js';
import * as inventory from '../packages/inventory/dist/index.js';
import * as lighting from '../packages/lighting/dist/index.js';
import * as loaders from '../packages/loaders/dist/index.js';
import * as materials from '../packages/materials/dist/index.js';
import * as math from '../packages/math/dist/index.js';
import * as modeling from '../packages/modeling/dist/index.js';
import * as navigation from '../packages/navigation/dist/index.js';
import * as networking from '../packages/networking/dist/index.js';
import * as particles from '../packages/particles/dist/index.js';
import * as plugins from '../packages/plugins/dist/index.js';
import * as postprocessing from '../packages/postprocessing/dist/index.js';
import * as prefabs from '../packages/prefabs/dist/index.js';
import * as profiler from '../packages/profiler/dist/index.js';
import * as quests from '../packages/quests/dist/index.js';
import * as rendererWebgl2 from '../packages/renderer-webgl2/dist/index.js';
import * as rendererWebgpu from '../packages/renderer-webgpu/dist/index.js';
import * as rendering from '../packages/rendering/dist/index.js';
import * as save from '../packages/save/dist/index.js';
import * as scene from '../packages/scene/dist/index.js';
import * as serialization from '../packages/serialization/dist/index.js';
import * as shaderGraph from '../packages/shader-graph/dist/index.js';
import * as shaders from '../packages/shaders/dist/index.js';
import * as survival from '../packages/survival/dist/index.js';
import * as terrain from '../packages/terrain/dist/index.js';
import * as testing from '../packages/testing/dist/index.js';
import * as textures from '../packages/textures/dist/index.js';
import * as ui from '../packages/ui/dist/index.js';
import * as utils from '../packages/utils/dist/index.js';
import * as vegetation from '../packages/vegetation/dist/index.js';
import * as vehicles from '../packages/vehicles/dist/index.js';
import * as visualScripting from '../packages/visual-scripting/dist/index.js';
import * as water from '../packages/water/dist/index.js';

export * from '../packages/ai/dist/index.js';
export * from '../packages/assets/dist/index.js';
export * from '../packages/cameras/dist/index.js';
export * from '../packages/core/dist/index.js';
export * from '../packages/ecs/dist/index.js';
export * from '../packages/editor/dist/index.js';
export * from '../packages/engine/dist/index.js';
export * from '../packages/exporters/dist/index.js';
export * from '../packages/gameplay/dist/index.js';
export * from '../packages/geometry/dist/index.js';
export * from '../packages/gltf/dist/index.js';
export * from '../packages/inventory/dist/index.js';
export * from '../packages/lighting/dist/index.js';
export * from '../packages/loaders/dist/index.js';
export * from '../packages/materials/dist/index.js';
export * from '../packages/math/dist/index.js';
export * from '../packages/modeling/dist/index.js';
export * from '../packages/navigation/dist/index.js';
export {
  LoopbackTransport,
  NetworkChannel,
  StateReplicator,
  WebSocketTransport,
  createLoopbackTransports,
  ClientPredictionBuffer,
  LagCompensationHistory,
  InterestManagementGrid,
  BandwidthProfiler,
  type NetworkPacket,
  type NetworkTransport,
  type TransformSnapshot as NetworkTransformSnapshot,
  type TransportEvents,
  type TransportState,
  type PredictedInputFrame,
  type AuthoritativeStateAck,
  type ApplyInputFn,
  type HistorySample,
} from '../packages/networking/dist/index.js';
export type { TransformSnapshot as EditorTransformSnapshot } from '../packages/editor/dist/index.js';
export * from '../packages/particles/dist/index.js';
export * from '../packages/plugins/dist/index.js';
export * from '../packages/postprocessing/dist/index.js';
export * from '../packages/prefabs/dist/index.js';
export * from '../packages/profiler/dist/index.js';
export * from '../packages/quests/dist/index.js';
export * from '../packages/renderer-webgl2/dist/index.js';
export * from '../packages/renderer-webgpu/dist/index.js';
export * from '../packages/rendering/dist/index.js';
export * from '../packages/save/dist/index.js';
export * from '../packages/scene/dist/index.js';
export * from '../packages/serialization/dist/index.js';
export * from '../packages/shader-graph/dist/index.js';
export * from '../packages/shaders/dist/index.js';
export * from '../packages/survival/dist/index.js';
export * from '../packages/terrain/dist/index.js';
export * from '../packages/testing/dist/index.js';
export * from '../packages/textures/dist/index.js';
export * from '../packages/ui/dist/index.js';
export * from '../packages/utils/dist/index.js';
export * from '../packages/vegetation/dist/index.js';
export * from '../packages/vehicles/dist/index.js';
export * from '../packages/visual-scripting/dist/index.js';
export * from '../packages/water/dist/index.js';

export {
  ai,
  assets,
  cameras,
  core,
  ecs,
  editor,
  engine,
  exporters,
  gameplay,
  geometry,
  gltf,
  inventory,
  lighting,
  loaders,
  materials,
  math,
  modeling,
  navigation,
  networking,
  particles,
  plugins,
  postprocessing,
  prefabs,
  profiler,
  quests,
  rendererWebgl2,
  rendererWebgpu,
  rendering,
  save,
  scene,
  serialization,
  shaderGraph,
  shaders,
  survival,
  terrain,
  testing,
  textures,
  ui,
  utils,
  vegetation,
  vehicles,
  visualScripting,
  water,
};

export const AETHER3D_LIBRARY_VERSION = '0.1.0';

export const AETHER3D_RUNTIME_PACKAGES = [
  'ai',
  'assets',
  'cameras',
  'core',
  'ecs',
  'editor',
  'engine',
  'exporters',
  'gameplay',
  'geometry',
  'gltf',
  'inventory',
  'lighting',
  'loaders',
  'materials',
  'math',
  'modeling',
  'navigation',
  'networking',
  'particles',
  'plugins',
  'postprocessing',
  'prefabs',
  'profiler',
  'quests',
  'renderer-webgl2',
  'renderer-webgpu',
  'rendering',
  'save',
  'scene',
  'serialization',
  'shader-graph',
  'shaders',
  'survival',
  'terrain',
  'testing',
  'textures',
  'ui',
  'utils',
  'vegetation',
  'vehicles',
  'visual-scripting',
  'water',
] as const;

export const AETHER3D_ALL_PACKAGES = [
  ...AETHER3D_RUNTIME_PACKAGES,
  'cli',
] as const;
