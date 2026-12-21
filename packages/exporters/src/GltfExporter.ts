import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import {
  Material,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
} from '@aether3d/materials';
import { Group, MAX_GPU_MORPH_TARGETS, Mesh, Scene, SceneNode, SkinnedMesh } from '@aether3d/scene';

export interface GltfExportOptions {
  generator?: string;
  includeNormals?: boolean;
  includeUvs?: boolean;
  includeTangents?: boolean;
  includeEmissive?: boolean;
}

interface ExportChunk {
  byteOffset: number;
  byteLength: number;
  data: Uint8Array;
}

interface GltfDocumentJson {
  asset: { version: '2.0'; generator: string };
  extensionsUsed?: string[];
  scene: number;
  scenes: Array<{ name?: string; nodes: number[] }>;
  nodes: Array<{
    name?: string;
    children?: number[];
    mesh?: number;
    weights?: number[];
    translation?: [number, number, number];
    rotation?: [number, number, number, number];
    scale?: [number, number, number];
  }>;
  meshes: Array<{
    name?: string;
    weights?: number[];
    primitives: Array<{
      attributes: Record<string, number>;
      indices?: number;
      material?: number;
      mode: number;
      targets?: Array<Record<string, number>>;
    }>;
  }>;
  materials: Array<{
    name?: string;
    pbrMetallicRoughness: {
      baseColorFactor: [number, number, number, number];
      metallicFactor: number;
      roughnessFactor: number;
    };
    doubleSided?: boolean;
    alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
    alphaCutoff?: number;
    emissiveFactor?: [number, number, number];
    extensions?: Record<string, Record<string, unknown>>;
  }>;
  accessors: Array<{
    bufferView: number;
    byteOffset?: number;
    componentType: number;
    count: number;
    type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4';
    min?: number[];
    max?: number[];
  }>;
  bufferViews: Array<{
    buffer: number;
    byteOffset: number;
    byteLength: number;
    target?: number;
  }>;
  buffers: Array<{ byteLength: number; uri?: string }>;
}

const GLTF_COMPONENT_UNSIGNED_SHORT = 5123;
const GLTF_COMPONENT_UNSIGNED_INT = 5125;
const GLTF_COMPONENT_FLOAT = 5126;
const GLTF_TARGET_ARRAY_BUFFER = 34962;
const GLTF_TARGET_ELEMENT_ARRAY_BUFFER = 34963;

function encodeBase64(bytes: Uint8Array): string {
  const maybeBuffer = (globalThis as { Buffer?: { from(b: Uint8Array): { toString(enc: string): string } } }).Buffer;
  if (maybeBuffer) {
    return maybeBuffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function toAlignedBytes(source: Float32Array | Uint16Array | Uint32Array): Uint8Array {
  const raw = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  const alignedLen = (raw.byteLength + 3) & ~3;
  if (alignedLen === raw.byteLength) return raw.slice();
  const padded = new Uint8Array(alignedLen);
  padded.set(raw);
  return padded;
}

function buildGltfDocumentAndBinary(
  target: BufferGeometry | SceneNode,
  options: GltfExportOptions,
): { document: GltfDocumentJson; binary: Uint8Array } {
  const chunks: ExportChunk[] = [];
  let totalBinaryBytes = 0;

  const bufferViews: GltfDocumentJson['bufferViews'] = [];
  const accessors: GltfDocumentJson['accessors'] = [];
  const materials: GltfDocumentJson['materials'] = [];
  const meshes: GltfDocumentJson['meshes'] = [];
  const nodes: GltfDocumentJson['nodes'] = [];

  const materialMap = new Map<Material, number>();
  const meshMap = new Map<string, number>();
  const extensionsUsedSet = new Set<string>();

  const appendChunk = (
    typed: Float32Array | Uint16Array | Uint32Array,
    targetType: number,
  ): { bufferView: number; byteLength: number } => {
    const data = toAlignedBytes(typed);
    const byteOffset = totalBinaryBytes;
    const byteLength = typed.byteLength;
    chunks.push({ byteOffset, byteLength: data.byteLength, data });
    totalBinaryBytes += data.byteLength;
    const bufferView = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength,
      target: targetType,
    });
    return { bufferView, byteLength };
  };

  const registerFloatAttribute = (
    attr: BufferAttribute,
    expectedSize: 2 | 3 | 4,
    includeMinMax = false,
  ): number => {
    const count = attr.count;
    const src = attr.array;
    const packed = new Float32Array(count * expectedSize);
    const min = includeMinMax ? [Infinity, Infinity, Infinity] : undefined;
    const max = includeMinMax ? [-Infinity, -Infinity, -Infinity] : undefined;

    for (let i = 0; i < count; i++) {
      for (let c = 0; c < expectedSize; c++) {
        const val = src[i * attr.itemSize + c] ?? 0;
        if (!Number.isFinite(val)) {
          throw new RangeError('Cannot export non-finite vertex attribute values to glTF.');
        }
        packed[i * expectedSize + c] = val;
        if (min && max && c < 3) {
          if (val < min[c]!) min[c] = val;
          if (val > max[c]!) max[c] = val;
        }
      }
    }

    const { bufferView } = appendChunk(packed, GLTF_TARGET_ARRAY_BUFFER);
    const accessorIndex = accessors.length;
    accessors.push({
      bufferView,
      componentType: GLTF_COMPONENT_FLOAT,
      count,
      type: expectedSize === 2 ? 'VEC2' : expectedSize === 3 ? 'VEC3' : 'VEC4',
      ...(min && max ? { min, max } : {}),
    });
    return accessorIndex;
  };

  const registerMaterial = (material: Material | null): number | undefined => {
    if (!material) return undefined;
    const existing = materialMap.get(material);
    if (existing !== undefined) return existing;

    const index = materials.length;
    materialMap.set(material, index);

    const std = material instanceof MeshStandardMaterial ? material : null;
    const isBasic = material instanceof MeshBasicMaterial;
    const alphaMode =
      material.alphaMode === 'mask'
        ? 'MASK'
        : material.alphaMode === 'blend'
          ? 'BLEND'
          : 'OPAQUE';

    const matName = 'name' in material && typeof (material as { name?: unknown }).name === 'string'
      ? (material as { name: string }).name
      : undefined;
    const def: GltfDocumentJson['materials'][number] = {
      ...(matName ? { name: matName } : {}),
      pbrMetallicRoughness: {
        baseColorFactor: [material.color.r, material.color.g, material.color.b, material.opacity],
        metallicFactor: isBasic ? 0 : (std?.metalness ?? 0),
        roughnessFactor: isBasic ? 1 : (std?.roughness ?? 0.5),
      },
      ...(material.side === 'double' ? { doubleSided: true } : {}),
      ...(alphaMode !== 'OPAQUE' ? { alphaMode } : {}),
      ...(alphaMode === 'MASK' ? { alphaCutoff: material.alphaTest } : {}),
    };

    const phys = material instanceof MeshPhysicalMaterial ? material : null;
    const matExtensions: Record<string, Record<string, unknown>> = {};
    if (isBasic) {
      extensionsUsedSet.add('KHR_materials_unlit');
      matExtensions.KHR_materials_unlit = {};
    }
    if (phys) {
      if (phys.clearcoat > 0) {
        extensionsUsedSet.add('KHR_materials_clearcoat');
        matExtensions.KHR_materials_clearcoat = {
          clearcoatFactor: phys.clearcoat,
          clearcoatRoughnessFactor: phys.clearcoatRoughness,
        };
      }
      if (phys.sheen > 0) {
        extensionsUsedSet.add('KHR_materials_sheen');
        matExtensions.KHR_materials_sheen = {
          sheenColorFactor: [
            phys.sheenColor.r * phys.sheen,
            phys.sheenColor.g * phys.sheen,
            phys.sheenColor.b * phys.sheen,
          ],
          sheenRoughnessFactor: phys.sheenRoughness,
        };
      }
      if (phys.transmission > 0) {
        extensionsUsedSet.add('KHR_materials_transmission');
        matExtensions.KHR_materials_transmission = {
          transmissionFactor: phys.transmission,
        };
      }
      if (Math.abs(phys.ior - 1.5) > 1e-4) {
        extensionsUsedSet.add('KHR_materials_ior');
        matExtensions.KHR_materials_ior = {
          ior: phys.ior,
        };
      }
      if (phys.iridescence > 0) {
        extensionsUsedSet.add('KHR_materials_iridescence');
        matExtensions.KHR_materials_iridescence = {
          iridescenceFactor: phys.iridescence,
        };
      }
      const hasEmissive = phys.emissive.r > 0 || phys.emissive.g > 0 || phys.emissive.b > 0;
      if (hasEmissive && options.includeEmissive !== false) {
        def.emissiveFactor = [phys.emissive.r, phys.emissive.g, phys.emissive.b];
        if (Math.abs(phys.emissiveIntensity - 1) > 1e-4) {
          extensionsUsedSet.add('KHR_materials_emissive_strength');
          matExtensions.KHR_materials_emissive_strength = {
            emissiveStrength: phys.emissiveIntensity,
          };
        }
      }
    } else if (options.includeEmissive && std && 'emissive' in std) {
      const emissive = (std as { emissive?: { r: number; g: number; b: number } }).emissive;
      if (emissive && (emissive.r > 0 || emissive.g > 0 || emissive.b > 0)) {
        def.emissiveFactor = [emissive.r, emissive.g, emissive.b];
      }
    }
    if (Object.keys(matExtensions).length > 0) {
      def.extensions = matExtensions;
    }

    materials.push(def);
    return index;
  };

  const geometryKeyMap = new Map<BufferGeometry, number>();
  const registerMesh = (geometry: BufferGeometry, material: Material | null, name?: string): number => {
    let geoIndex = geometryKeyMap.get(geometry);
    const matIndex = registerMaterial(material);
    const cacheKey = `${geoIndex ?? 'new'}:${matIndex ?? 'none'}`;
    if (geoIndex !== undefined && meshMap.has(cacheKey)) {
      return meshMap.get(cacheKey)!;
    }

    const pos = geometry.getAttribute('position');
    if (!pos || pos.itemSize < 3 || pos.count === 0) {
      throw new Error('Cannot export glTF mesh without a non-empty position attribute.');
    }

    const attributes: Record<string, number> = {
      POSITION: registerFloatAttribute(pos, 3, true),
    };

    const normal = options.includeNormals !== false ? geometry.getAttribute('normal') : undefined;
    if (normal && normal.itemSize >= 3 && normal.count === pos.count) {
      attributes.NORMAL = registerFloatAttribute(normal, 3, false);
    }

    const uv = options.includeUvs !== false ? geometry.getAttribute('uv') : undefined;
    if (uv && uv.itemSize >= 2 && uv.count === pos.count) {
      attributes.TEXCOORD_0 = registerFloatAttribute(uv, 2, false);
    }

    const tangent = options.includeTangents !== false ? geometry.getAttribute('tangent') : undefined;
    if (tangent && tangent.itemSize >= 4 && tangent.count === pos.count) {
      attributes.TANGENT = registerFloatAttribute(tangent, 4, false);
    }

    let indicesAccessor: number | undefined;
    if (geometry.index && geometry.index.length >= 3) {
      let maxIdx = 0;
      for (let i = 0; i < geometry.index.length; i++) {
        const val = geometry.index[i]!;
        if (val > maxIdx) maxIdx = val;
      }
      const useUint32 = maxIdx > 0xffff;
      const idxTyped = useUint32 ? Uint32Array.from(geometry.index) : Uint16Array.from(geometry.index);
      const { bufferView } = appendChunk(idxTyped, GLTF_TARGET_ELEMENT_ARRAY_BUFFER);
      indicesAccessor = accessors.length;
      accessors.push({
        bufferView,
        componentType: useUint32 ? GLTF_COMPONENT_UNSIGNED_INT : GLTF_COMPONENT_UNSIGNED_SHORT,
        count: idxTyped.length,
        type: 'SCALAR',
      });
    }

    const targets: Array<Record<string, number>> = [];
    for (let m = 0; m < MAX_GPU_MORPH_TARGETS; m++) {
      const morphAttr = geometry.getAttribute(`morphPosition${m}`);
      if (morphAttr && morphAttr.itemSize >= 3 && morphAttr.count === pos.count) {
        targets.push({ POSITION: registerFloatAttribute(morphAttr, 3, true) });
      } else {
        break;
      }
    }

    const meshIndex = meshes.length;
    geoIndex = meshIndex;
    geometryKeyMap.set(geometry, geoIndex);
    meshMap.set(cacheKey, meshIndex);
    meshes.push({
      ...(name ? { name } : {}),
      primitives: [
        {
          attributes,
          ...(indicesAccessor !== undefined ? { indices: indicesAccessor } : {}),
          ...(matIndex !== undefined ? { material: matIndex } : {}),
          ...(targets.length > 0 ? { targets } : {}),
          mode: 4,
        },
      ],
    });
    return meshIndex;
  };

  const rootIndices: number[] = [];

  if (target instanceof BufferGeometry) {
    const meshIndex = registerMesh(target, new MeshStandardMaterial({ color: 0xffffff }), 'AetherMesh');
    nodes.push({ name: 'AetherMesh', mesh: meshIndex });
    rootIndices.push(0);
  } else {
    const visitNode = (node: SceneNode): number => {
      const nodeIndex = nodes.length;
      const entry: GltfDocumentJson['nodes'][number] = {
        ...(node.name ? { name: node.name } : {}),
      };

      const p = node.position;
      if (p.x !== 0 || p.y !== 0 || p.z !== 0) {
        entry.translation = [p.x, p.y, p.z];
      }
      const r = node.rotation;
      const qLen = Math.hypot(r.x, r.y, r.z, r.w) || 1;
      const qx = r.x / qLen;
      const qy = r.y / qLen;
      const qz = r.z / qLen;
      const qw = r.w / qLen;
      if (Math.abs(qx) > 1e-6 || Math.abs(qy) > 1e-6 || Math.abs(qz) > 1e-6 || Math.abs(qw - 1) > 1e-6) {
        entry.rotation = [qx, qy, qz, qw];
      }
      const s = node.scale;
      if (s.x !== 1 || s.y !== 1 || s.z !== 1) {
        entry.scale = [s.x, s.y, s.z];
      }

      if (node instanceof Mesh) {
        entry.mesh = registerMesh(node.geometry, node.material, node.name || undefined);
        if (node instanceof SkinnedMesh && node.morphTargetCount > 0) {
          entry.weights = Array.from(node.morphTargetWeights.subarray(0, node.morphTargetCount));
        }
      }

      nodes.push(entry);

      if (node.children.length > 0) {
        const childIndices: number[] = [];
        for (const child of node.children) {
          childIndices.push(visitNode(child));
        }
        entry.children = childIndices;
      }
      return nodeIndex;
    };

    if (target instanceof Scene || (target instanceof Group && target.children.length > 0 && !target.name)) {
      for (const child of target.children) {
        rootIndices.push(visitNode(child));
      }
      if (rootIndices.length === 0) {
        rootIndices.push(visitNode(target));
      }
    } else {
      rootIndices.push(visitNode(target));
    }
  }

  const binary = new Uint8Array(totalBinaryBytes);
  for (const chunk of chunks) {
    binary.set(chunk.data, chunk.byteOffset);
  }

  const document: GltfDocumentJson = {
    asset: {
      version: '2.0',
      generator: options.generator ?? 'Aether3D GLTF Exporter',
    },
    ...(extensionsUsedSet.size > 0 ? { extensionsUsed: [...extensionsUsedSet] } : {}),
    scene: 0,
    scenes: [{ nodes: rootIndices }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binary.byteLength }],
  };

  return { document, binary };
}

/**
 * Exports a `BufferGeometry`, `Mesh`, `Group`, or full `Scene` to a self-contained
 * glTF 2.0 JSON document with embedded Base64 binary buffer.
 */
export function exportGltfJson(
  target: BufferGeometry | SceneNode,
  options: GltfExportOptions = {},
): string {
  const { document, binary } = buildGltfDocumentAndBinary(target, options);
  if (binary.byteLength > 0) {
    document.buffers[0]!.uri = `data:application/octet-stream;base64,${encodeBase64(binary)}`;
  }
  return JSON.stringify(document, null, 2);
}

/**
 * Exports a `BufferGeometry`, `Mesh`, `Group`, or `Scene` to a standard GLB v2 binary
 * (`Uint8Array`) aligned to 4-byte chunk boundaries, round-trip compatible with `@aether3d/gltf`.
 */
export function exportGlb(
  target: BufferGeometry | SceneNode,
  options: GltfExportOptions = {},
): Uint8Array {
  const { document, binary } = buildGltfDocumentAndBinary(target, options);
  const rawJson = new TextEncoder().encode(JSON.stringify(document));
  const paddedJsonLen = (rawJson.byteLength + 3) & ~3;
  const jsonChunk = new Uint8Array(paddedJsonLen);
  jsonChunk.fill(0x20);
  jsonChunk.set(rawJson);

  const paddedBinLen = (binary.byteLength + 3) & ~3;
  const hasBin = paddedBinLen > 0;
  const totalLen = 12 + 8 + paddedJsonLen + (hasBin ? 8 + paddedBinLen : 0);

  const glb = new Uint8Array(totalLen);
  const view = new DataView(glb.buffer);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  let offset = 12;
  view.setUint32(offset, paddedJsonLen, true);
  view.setUint32(offset + 4, 0x4e4f534a, true); // 'JSON'
  glb.set(jsonChunk, offset + 8);
  offset += 8 + paddedJsonLen;

  if (hasBin) {
    view.setUint32(offset, paddedBinLen, true);
    view.setUint32(offset + 4, 0x004e4942, true); // 'BIN\0'
    glb.set(binary, offset + 8);
  }

  return glb;
}
