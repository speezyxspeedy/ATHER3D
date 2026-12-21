import {
  BufferGeometry,
  analyzeGeometryQuality,
  computeVertexCacheAcmr,
  generateGeometryLodLevels,
  optimizeVertexCacheIndices,
  quantizeGeometryAttributes,
  type GeneratedLodLevel,
  type GeometryQualityReport,
} from '@aether3d/geometry';
import { EditableMesh } from './EditableMesh.js';
import { HalfEdgeMesh, type TopologyReport } from './HalfEdgeMesh.js';
import { ModifierStack, type ModifierType } from './ModifierStack.js';
import {
  createElectricalControlPanelGeometry,
  createFirearmAttachmentPodGeometry,
  createIndustrialValveUnitGeometry,
  createSciFiBulkheadModuleGeometry,
} from './ProceduralForgeAssets.js';
import { validateSolidAndRepair, type SolidRepairReport } from './BooleanAndRepair.js';

export type ForgeMaturityState =
  | 'NOT_IMPLEMENTED'
  | 'RESEARCH_REQUIRED'
  | 'PLANNED'
  | 'IMPLEMENTING'
  | 'EXPERIMENTAL'
  | 'IMPLEMENTED_UNVERIFIED'
  | 'IMPLEMENTED_AND_TESTED'
  | 'VERIFIED';

export interface ForgeCapabilitySchema {
  readonly id: string;
  readonly category: 'mesh_core' | 'modeling_ops' | 'subdivision' | 'hardsurface' | 'sculpt_retopo' | 'modifiers' | 'uv_bake' | 'optimization' | 'io';
  readonly packageName: string;
  readonly symbols: readonly string[];
  readonly status: ForgeMaturityState;
  readonly description: string;
}

export const FORGE_API_REGISTRY: readonly ForgeCapabilitySchema[] = [
  {
    id: 'forge-mesh-core',
    category: 'mesh_core',
    packageName: '@aether3d/geometry, @aether3d/modeling',
    symbols: ['BufferGeometry', 'HalfEdgeMesh', 'WingedEdgeMesh', 'EditableMesh', 'EditableMeshHistory', 'GeometryCache', 'MeshTriangleBVH'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Custom channels, multiple UV/color attributes, bitangents, half-edge & winged-edge topology, editing history, dirty GPU sync & triangle BVH.',
  },
  {
    id: 'forge-modeling-ops',
    category: 'modeling_ops',
    packageName: '@aether3d/modeling',
    symbols: ['extrudeEdge', 'extrudeVertex', 'splitEdge', 'loopCutQuadRing', 'bevelEdge', 'bevelVertex', 'dissolveEdge', 'dissolveFaces', 'fillBoundaryLoop', 'bisectMeshPlane', 'joinEditableMeshes', 'separateConnectedComponents', 'mirrorEditableMesh', 'applyProportionalTransform'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Topological polygon/edge/vertex edits, quad loop cuts, grid fills, plane bisects, dissolve, mirror & proportional transform.',
  },
  {
    id: 'forge-booleans-and-repair',
    category: 'modeling_ops',
    packageName: '@aether3d/modeling',
    symbols: ['booleanSolidOp', 'booleanUnion', 'booleanDifference', 'booleanIntersection', 'validateSolidAndRepair'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: '3D BSP solid CSG Boolean operations, coplanar/straddling face splitting, seam welding & self-intersection / hole repair.',
  },
  {
    id: 'forge-subdivision-and-normals',
    category: 'subdivision',
    packageName: '@aether3d/modeling',
    symbols: ['subdivideLoopTriangles', 'subdivideCreaseAwareCatmullClark', 'smoothLaplacian', 'smoothTaubin', 'detectSharpEdges', 'buildWeightedNormalGeometry', 'analyzeSurfaceContinuity'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Loop, Catmull-Clark, crease-weighted subdivision, volume-preserving Taubin smoothing & weighted hard-edge normals.',
  },
  {
    id: 'forge-modifier-stack-and-graph',
    category: 'modifiers',
    packageName: '@aether3d/modeling',
    symbols: ['ModifierStack', 'GeometryGraph'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Non-destructive modifier stack (Mirror, Array, Bevel, Subdiv, Solidify, WeightedNormals, Smooth, Decimate, Weld, Displace, Twist/Bend, Boolean) & DAG Geometry Nodes.',
  },
  {
    id: 'forge-sculpt-and-retopo',
    category: 'sculpt_retopo',
    packageName: '@aether3d/modeling',
    symbols: ['SculptMesh', 'voxelRemeshSurface', 'shrinkwrapToTarget', 'detectMeshPoles', 'LatticeCage3D', 'applyAnalyticDeformer', 'applyBlendShapesGeometry'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: '11 sculpt brushes, dyntopo stroke splitting, masks, face sets, layers, surface-nets voxel remesher, BVH shrinkwrap, poles & FFD lattice.',
  },
  {
    id: 'forge-uv-and-baking',
    category: 'uv_bake',
    packageName: '@aether3d/textures',
    symbols: ['suggestAutomaticSeamEdges', 'unwrapMeshConformalAndPack', 'transferUvsByNearestSurface', 'classifyUdimTiles', 'bakeHighToLowMaps', 'bakeBatchHighToLowMaps'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Automatic seam finder, conformal relaxation unwrap, PCA shelf packing w/ UDIM, and high-to-low cage raycast baker w/ SSAA & dilation.',
  },
  {
    id: 'forge-optimization-and-lods',
    category: 'optimization',
    packageName: '@aether3d/geometry',
    symbols: ['simplifyMeshQem', 'generateGeometryLodLevels', 'optimizeVertexCacheIndices', 'computeVertexCacheAcmr', 'quantizeGeometryAttributes', 'buildCollisionProxyMesh'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Quadric-error QEM decimation, auto screen-error LOD pyramids, FIFO vertex-cache optimizer, attribute quantization & collision proxy.',
  },
  {
    id: 'forge-cad-and-curves',
    category: 'hardsurface',
    packageName: '@aether3d/geometry, @aether3d/modeling',
    symbols: ['NurbsCurve', 'NurbsSurface', 'createSweepGeometry', 'createLoftGeometry', 'createCadSketchSolidGeometry', 'measureGeometryDimensions', 'ModelAssembly'],
    status: 'IMPLEMENTED_AND_TESTED',
    description: 'Rational NURBS evaluation, parallel-transport sweeps, lofts, filleted CAD sketch extruders & socketed multi-part assemblies.',
  },
  {
    id: 'forge-adaptive-subdiv-and-nanite-research',
    category: 'optimization',
    packageName: '@aether3d/rendering, @aether3d/geometry',
    symbols: ['buildMeshletClusters', 'generateGeometryLodLevels'],
    status: 'RESEARCH_REQUIRED',
    description: 'Hardware mesh-shader Nanite virtualized clusters remain unsupported in browser WebGL2; Aether3D provides QEM LODs + CPU meshlet bounds.',
  },
];

export interface ForgeAssetPipelineSpec {
  readonly preset?: 'electrical_panel' | 'industrial_valve' | 'firearm_pod' | 'scifi_bulkhead' | 'custom_editable';
  readonly editableBase?: EditableMesh;
  readonly modifiers?: ReadonlyArray<{ id: string; type: ModifierType; params: Record<string, unknown> }>;
  readonly lodRatios?: readonly number[];
  readonly optimizeCache?: boolean;
  readonly quantize?: boolean;
  readonly metadataTag?: string;
}

export interface ForgeAssetPipelineOutput {
  readonly highPolyGeometry: BufferGeometry;
  readonly optimizedRuntimeGeometry: BufferGeometry;
  readonly lodLevels: readonly GeneratedLodLevel[];
  readonly topologyReport: TopologyReport;
  readonly repairReport: SolidRepairReport;
  readonly qualityReport: GeometryQualityReport;
  readonly acmrBefore: number;
  readonly acmrAfter: number;
  readonly rawBytes: number;
  readonly quantizedBytes: number;
  dispose(): void;
}

/**
 * End-to-end AI-ready asset creation workflow taking a generator preset or EditableMesh
 * through non-destructive modifiers, solid validation/repair, weighted normals,
 * vertex-cache optimization, QEM LOD generation, and attribute quantization.
 */
export function runAssetForgePipeline(spec: ForgeAssetPipelineSpec): ForgeAssetPipelineOutput {
  let editable: EditableMesh;
  let highPolyGeometry: BufferGeometry;

  if (spec.editableBase) {
    editable = spec.editableBase;
    const stack = new ModifierStack(editable);
    for (const m of spec.modifiers ?? []) {
      stack.addModifier(m.id, m.type, m.params);
    }
    const evaluated = stack.evaluate();
    const repairReport = validateSolidAndRepair(evaluated, { fillHoles: false, fixWinding: true });
    const topologyReport = HalfEdgeMesh.fromEditableMesh(evaluated).analyzeTopology();
    highPolyGeometry = stack.toBufferGeometry();
    return finalizePipelineOutput(highPolyGeometry, topologyReport, repairReport, spec);
  }

  switch (spec.preset) {
    case 'industrial_valve':
      highPolyGeometry = createIndustrialValveUnitGeometry();
      break;
    case 'firearm_pod':
      highPolyGeometry = createFirearmAttachmentPodGeometry();
      break;
    case 'scifi_bulkhead':
      highPolyGeometry = createSciFiBulkheadModuleGeometry();
      break;
    case 'electrical_panel':
    default:
      highPolyGeometry = createElectricalControlPanelGeometry();
      break;
  }

  const proxyEdit = EditableMesh.fromBufferGeometry(highPolyGeometry, 1e-4);
  const repairReport = validateSolidAndRepair(proxyEdit, { fillHoles: false, fixWinding: false });
  const topologyReport = HalfEdgeMesh.fromEditableMesh(proxyEdit).analyzeTopology();
  return finalizePipelineOutput(highPolyGeometry, topologyReport, repairReport, spec);
}

function finalizePipelineOutput(
  highPolyGeometry: BufferGeometry,
  topologyReport: TopologyReport,
  repairReport: SolidRepairReport,
  spec: ForgeAssetPipelineSpec,
): ForgeAssetPipelineOutput {
  if (spec.metadataTag) highPolyGeometry.metadata.forgeTag = spec.metadataTag;
  const acmrBefore = Number(computeVertexCacheAcmr(highPolyGeometry, 32).toFixed(3));
  const working = highPolyGeometry.clone();
  if (spec.optimizeCache ?? true) {
    optimizeVertexCacheIndices(working, 32);
  }
  const acmrAfter = Number(computeVertexCacheAcmr(working, 32).toFixed(3));
  const lodLevels = generateGeometryLodLevels(working, spec.lodRatios ?? [1.0, 0.55, 0.28]);
  const qStats = quantizeGeometryAttributes(working);
  const optimizedRuntimeGeometry = spec.quantize ? qStats.quantized : working;
  if (spec.quantize) working.dispose();
  else qStats.quantized.dispose();

  const qualityReport = analyzeGeometryQuality(highPolyGeometry);

  return {
    highPolyGeometry,
    optimizedRuntimeGeometry,
    lodLevels,
    topologyReport,
    repairReport,
    qualityReport,
    acmrBefore,
    acmrAfter,
    rawBytes: qStats.rawBytes,
    quantizedBytes: qStats.quantizedBytes,
    dispose() {
      highPolyGeometry.dispose();
      optimizedRuntimeGeometry.dispose();
      for (const l of lodLevels) l.geometry.dispose();
    },
  };
}
