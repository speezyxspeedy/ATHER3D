import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import {
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Material,
  type MaterialAlphaMode,
} from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { Group, Mesh, SceneNode, SkinnedMesh } from '@aether3d/scene';
import { DataTexture, loadTexture, type Texture2DOptions } from '@aether3d/textures';

const SUPPORTED_GLTF_EXTENSIONS = new Set([
  'KHR_materials_clearcoat',
  'KHR_materials_sheen',
  'KHR_materials_transmission',
  'KHR_materials_ior',
  'KHR_materials_iridescence',
  'KHR_materials_emissive_strength',
  'KHR_materials_unlit',
]);

interface GltfBuffer {
  byteLength: number;
  uri?: string;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfSparseAccessor {
  count: number;
  indices: { bufferView: number; byteOffset?: number; componentType: number };
  values: { bufferView: number; byteOffset?: number };
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
  sparse?: GltfSparseAccessor;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  targets?: Array<Record<string, number>>;
}

interface GltfMesh {
  name?: string;
  primitives: GltfPrimitive[];
  weights?: number[];
}

interface GltfNode {
  name?: string;
  children?: number[];
  mesh?: number;
  skin?: number;
  weights?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}

interface GltfSceneDefinition {
  name?: string;
  nodes?: number[];
}

interface GltfImage {
  uri?: string;
  bufferView?: number;
  mimeType?: string;
}

interface GltfSampler {
  magFilter?: number;
  minFilter?: number;
  wrapS?: number;
  wrapT?: number;
}

interface GltfTexture {
  source?: number;
  sampler?: number;
  extensions?: Record<string, unknown>;
}

interface GltfTextureInfo {
  index: number;
  texCoord?: number;
  scale?: number;
  strength?: number;
  extensions?: Record<string, unknown>;
}

interface GltfMaterialDefinition {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: number[];
    baseColorTexture?: GltfTextureInfo;
    metallicFactor?: number;
    roughnessFactor?: number;
    metallicRoughnessTexture?: GltfTextureInfo;
  };
  normalTexture?: GltfTextureInfo;
  occlusionTexture?: GltfTextureInfo;
  emissiveTexture?: GltfTextureInfo;
  emissiveFactor?: number[];
  alphaMode?: 'OPAQUE' | 'MASK' | 'BLEND';
  alphaCutoff?: number;
  doubleSided?: boolean;
  extensions?: Record<string, unknown>;
}

interface GltfSkinDefinition {
  name?: string;
  inverseBindMatrices?: number;
  skeleton?: number;
  joints: number[];
}

interface GltfAnimationSampler {
  input: number;
  interpolation?: 'LINEAR' | 'STEP' | 'CUBICSPLINE';
  output: number;
}

interface GltfAnimationChannel {
  sampler: number;
  target: {
    node?: number;
    path: 'translation' | 'rotation' | 'scale' | 'weights';
  };
}

interface GltfAnimationDefinition {
  name?: string;
  samplers: GltfAnimationSampler[];
  channels: GltfAnimationChannel[];
}

interface GltfDocument {
  asset?: { version?: string };
  buffers?: GltfBuffer[];
  bufferViews?: GltfBufferView[];
  accessors?: GltfAccessor[];
  meshes?: GltfMesh[];
  nodes?: GltfNode[];
  scenes?: GltfSceneDefinition[];
  scene?: number;
  images?: GltfImage[];
  samplers?: GltfSampler[];
  textures?: GltfTexture[];
  materials?: GltfMaterialDefinition[];
  skins?: GltfSkinDefinition[];
  animations?: GltfAnimationDefinition[];
  extensionsRequired?: string[];
}

interface ParsedContainer {
  json: Uint8Array;
  binaryChunk?: ArrayBuffer;
}

interface ImageResource {
  blob: Blob;
}

export interface GltfLoadOptions {
  baseUrl?: string | URL;
  fetch?: typeof globalThis.fetch;
  loadAnimations?: boolean;
  loadSkins?: boolean;
}

export interface GltfParsedChannel {
  targetNodeIndex: number;
  targetNode: SceneNode | null;
  path: 'translation' | 'rotation' | 'scale' | 'weights';
  interpolation: 'LINEAR' | 'STEP' | 'CUBICSPLINE';
  times: Float32Array;
  values: Float32Array;
}

export interface GltfParsedAnimation {
  name: string;
  duration: number;
  channels: GltfParsedChannel[];
}

export interface GltfParsedSkin {
  name: string;
  joints: number[];
  skeleton?: number;
  inverseBindMatrices: Matrix4[];
}

export class GltfAsset {
  private disposed = false;

  constructor(
    readonly scene: Group,
    readonly scenes: readonly Group[],
    readonly meshes: readonly Mesh[],
    readonly geometries: readonly BufferGeometry[],
    readonly materials: readonly Material[],
    readonly textures: readonly DataTexture[],
    readonly animations: readonly GltfParsedAnimation[] = [],
    readonly skins: readonly GltfParsedSkin[] = [],
    readonly nodesByIndex: ReadonlyMap<number, SceneNode> = new Map(),
  ) {}

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const errors: unknown[] = [];
    for (const scene of this.scenes) {
      try { scene.dispose(); } catch (error) { errors.push(error); }
    }
    for (const geometry of this.geometries) {
      try { geometry.dispose(); } catch (error) { errors.push(error); }
    }
    for (const material of this.materials) {
      try { material.dispose(); } catch (error) { errors.push(error); }
    }
    for (const texture of this.textures) {
      try { texture.dispose(); } catch (error) { errors.push(error); }
    }
    if (errors.length > 0) throw new AggregateError(errors, 'One or more glTF resources failed to dispose.');
  }

  get isDisposed(): boolean { return this.disposed; }
}

export class GltfLoader {
  async load(source: string | URL, options: GltfLoadOptions = {}): Promise<GltfAsset> {
    const resourceUrl = resolveSourceUrl(source, options.baseUrl);
    const fetcher = options.fetch ?? globalThis.fetch;
    if (typeof fetcher !== 'function') throw new Error('Loading glTF assets requires the Fetch API.');
    const response = await fetcher(resourceUrl);
    if (!response.ok) {
      throw new Error(`glTF request failed (${response.status} ${response.statusText}) for "${resourceUrl}".`);
    }
    const data = await response.arrayBuffer();
    return this.parse(data, {
      baseUrl: options.baseUrl ?? new URL('.', resourceUrl),
      fetch: fetcher,
    });
  }

  async parse(data: ArrayBuffer | Uint8Array, options: GltfLoadOptions = {}): Promise<GltfAsset> {
    const container = parseContainer(data);
    const jsonText = new TextDecoder().decode(container.json).replace(/\0+$/g, '').trim();
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(jsonText);
    } catch (error) {
      throw new Error('glTF JSON chunk is invalid.', { cause: error });
    }
    const document = validateDocument(parsedJson);
    if (document.animations?.length && !options.loadAnimations) {
      throw new Error('glTF animations are not supported by this static asset loader.');
    }
    if (document.nodes?.some((node) => node.skin !== undefined) && !options.loadSkins) {
      throw new Error('glTF skins are not supported by this static asset loader.');
    }
    const fetcher = options.fetch ?? globalThis.fetch;
    const buffers = await loadBuffers(document, container.binaryChunk, options.baseUrl, fetcher);
    const geometries: BufferGeometry[] = [];
    const materials: Material[] = [];
    const textures: DataTexture[] = [];
    const meshInstances: Mesh[] = [];
    const nodesByIndex = new Map<number, SceneNode>();

    try {
      const loadedMaterials = await loadMaterials(document, buffers, options.baseUrl, fetcher, textures);
      materials.push(...loadedMaterials);
      const defaultMaterial = new MeshStandardMaterial();
      materials.push(defaultMaterial);
      const meshDefinitions = loadMeshDefinitions(
        document,
        buffers,
        loadedMaterials,
        defaultMaterial,
        geometries,
        Boolean(options.loadSkins),
      );
      const parsedSkins = options.loadSkins
        ? loadSkins(document, buffers)
        : [];
      const sceneDefinitions = document.scenes ?? [{ nodes: rootsFor(document.nodes ?? []) }];
      if (sceneDefinitions.length === 0) throw new Error('glTF must define at least one scene.');
      const scenes = sceneDefinitions.map((definition, sceneIndex) =>
        buildScene(
          document,
          definition,
          sceneIndex,
          meshDefinitions,
          meshInstances,
          Boolean(options.loadSkins),
          parsedSkins,
          nodesByIndex,
        ),
      );
      const activeSceneIndex = document.scene ?? 0;
      if (!Number.isInteger(activeSceneIndex) || activeSceneIndex < 0 || activeSceneIndex >= scenes.length) {
        throw new RangeError(`glTF default scene index ${activeSceneIndex} is invalid.`);
      }
      const parsedAnimations = options.loadAnimations
        ? loadAnimations(document, buffers, nodesByIndex)
        : [];
      return new GltfAsset(
        scenes[activeSceneIndex]!,
        scenes,
        meshInstances,
        geometries,
        materials,
        textures,
        parsedAnimations,
        parsedSkins,
        nodesByIndex,
      );
    } catch (error) {
      for (const scene of meshInstances) {
        try { scene.dispose(); } catch { /* Preserve the import error while releasing partial instances. */ }
      }
      for (const geometry of geometries) {
        try { geometry.dispose(); } catch { /* Preserve the import error while releasing partial geometry. */ }
      }
      for (const material of materials) {
        try { material.dispose(); } catch { /* Preserve the import error while releasing partial materials. */ }
      }
      for (const texture of textures) {
        try { texture.dispose(); } catch { /* Preserve the import error while releasing partial textures. */ }
      }
      throw error;
    }
  }
}

function parseContainer(data: ArrayBuffer | Uint8Array): ParsedContainer {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  if (bytes.length >= 4 && new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true) === 0x46546c67) {
    if (bytes.length < 12) throw new Error('GLB header is truncated.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint32(4, true);
    const declaredLength = view.getUint32(8, true);
    if (version !== 2) throw new Error(`Unsupported GLB version ${version}; expected version 2.`);
    if (declaredLength !== bytes.length) throw new Error('GLB declared length does not match the input length.');
    let offset = 12;
    let json: Uint8Array | undefined;
    let binaryChunk: ArrayBuffer | undefined;
    while (offset < declaredLength) {
      if (offset + 8 > declaredLength) throw new Error('GLB chunk header is truncated.');
      const chunkLength = view.getUint32(offset, true);
      const chunkType = view.getUint32(offset + 4, true);
      offset += 8;
      if (chunkLength % 4 !== 0 || offset + chunkLength > declaredLength) {
        throw new Error('GLB chunk length is invalid or truncated.');
      }
      const chunk = bytes.subarray(offset, offset + chunkLength);
      if (chunkType === 0x4e4f534a) {
        if (json) throw new Error('GLB contains multiple JSON chunks.');
        json = chunk;
      } else if (chunkType === 0x004e4942) {
        if (binaryChunk) throw new Error('GLB contains multiple binary chunks.');
        binaryChunk = chunk.slice().buffer;
      }
      offset += chunkLength;
    }
    if (!json) throw new Error('GLB does not contain a JSON chunk.');
    return binaryChunk === undefined ? { json } : { json, binaryChunk };
  }
  return { json: bytes };
}

function validateDocument(value: unknown): GltfDocument {
  if (!isRecord(value)) throw new TypeError('glTF JSON root must be an object.');
  const asset = value.asset;
  if (!isRecord(asset) || typeof asset.version !== 'string' || !asset.version.startsWith('2.')) {
    throw new Error('Only glTF 2.x assets are supported.');
  }
  const requiredExtensions = value.extensionsRequired;
  if (
    requiredExtensions !== undefined &&
    (!Array.isArray(requiredExtensions) ||
      requiredExtensions.some((ext) => typeof ext !== 'string' || !SUPPORTED_GLTF_EXTENSIONS.has(ext)))
  ) {
    throw new Error('This glTF asset requires unsupported extensions.');
  }
  for (const key of ['buffers', 'bufferViews', 'accessors', 'meshes', 'nodes', 'scenes',
    'images', 'samplers', 'textures', 'materials', 'skins', 'animations'] as const) {
    if (value[key] !== undefined && !Array.isArray(value[key])) {
      throw new TypeError(`glTF "${key}" must be an array.`);
    }
  }
  return value as unknown as GltfDocument;
}

async function loadBuffers(
  document: GltfDocument,
  binaryChunk: ArrayBuffer | undefined,
  baseUrl: string | URL | undefined,
  fetcher: typeof globalThis.fetch,
): Promise<ArrayBuffer[]> {
  const definitions = document.buffers ?? [];
  const result: ArrayBuffer[] = [];
  for (let index = 0; index < definitions.length; index++) {
    const definition = definitions[index]!;
    if (!Number.isSafeInteger(definition.byteLength) || definition.byteLength < 0) {
      throw new RangeError(`glTF buffer ${index} has an invalid byteLength.`);
    }
    let buffer: ArrayBuffer;
    if (definition.uri) {
      if (definition.uri.startsWith('data:')) {
        buffer = decodeDataUri(definition.uri);
      } else {
        if (!baseUrl) throw new Error(`glTF buffer ${index} requires a base URL to resolve "${definition.uri}".`);
        const url = new URL(definition.uri, baseUrl);
        const response = await fetcher(url);
        if (!response.ok) {
          throw new Error(`glTF buffer request failed (${response.status}) for "${url}".`);
        }
        buffer = await response.arrayBuffer();
      }
    } else if (index === 0 && binaryChunk) {
      buffer = binaryChunk;
    } else {
      throw new Error(`glTF buffer ${index} has no URI or GLB binary chunk.`);
    }
    if (buffer.byteLength < definition.byteLength) {
      throw new Error(`glTF buffer ${index} is shorter than its declared byteLength.`);
    }
    result.push(buffer.slice(0, definition.byteLength));
  }
  return result;
}

function loadMeshDefinitions(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  materials: readonly Material[],
  defaultMaterial: Material,
  geometries: BufferGeometry[],
  loadSkinsFlag: boolean,
): Array<Array<{ geometry: BufferGeometry; material: Material; name: string; hasMorphs: boolean }>> {
  return (document.meshes ?? []).map((mesh, meshIndex) => {
    if (!Array.isArray(mesh.primitives) || mesh.primitives.length === 0) {
      throw new Error(`glTF mesh ${meshIndex} must contain at least one primitive.`);
    }
    return mesh.primitives.map((primitive, primitiveIndex) => {
      const geometry = loadPrimitiveGeometry(document, buffers, primitive, loadSkinsFlag);
      const hasMorphs = Boolean(primitive.targets?.length);
      geometries.push(geometry);
      const materialIndex = primitive.material;
      if (materialIndex !== undefined && (!Number.isInteger(materialIndex) ||
          materialIndex < 0 || materialIndex >= materials.length)) {
        throw new RangeError(`glTF mesh ${meshIndex} primitive ${primitiveIndex} has an invalid material index.`);
      }
      const material = materialIndex === undefined ? defaultMaterial : materials[materialIndex]!;
      return {
        geometry,
        material,
        name: `${mesh.name ?? `mesh-${meshIndex}`}-primitive-${primitiveIndex}`,
        hasMorphs,
      };
    });
  });
}

function loadPrimitiveGeometry(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  primitive: GltfPrimitive,
  loadSkinsFlag: boolean,
): BufferGeometry {
  if (!isRecord(primitive.attributes)) throw new TypeError('glTF mesh primitive attributes must be an object.');
  const positionIndex = primitive.attributes.POSITION;
  if (!Number.isInteger(positionIndex)) throw new Error('glTF mesh primitive requires a POSITION accessor.');
  const position = readFloatAccessor(document, buffers, positionIndex as number, 3);
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(position, 3));
  const attributes: Array<[string, string, number[]]> = [
    ['NORMAL', 'normal', [3]],
    ['TANGENT', 'tangent', [4]],
    ['TEXCOORD_0', 'uv', [2]],
    ['COLOR_0', 'color', [3, 4]],
  ];
  if (loadSkinsFlag) {
    attributes.push(['JOINTS_0', 'skinIndex', [4]], ['WEIGHTS_0', 'skinWeight', [4]]);
  }
  for (const [sourceName, targetName, itemSizes] of attributes) {
    const accessorIndex = primitive.attributes[sourceName];
    if (accessorIndex === undefined) continue;
    const accessor = getAccessor(document, accessorIndex);
    const itemSize = componentsForType(accessor.type);
    if (!itemSizes.includes(itemSize)) {
      throw new Error(`glTF attribute ${sourceName} has an unsupported component count.`);
    }
    const values = readFloatAccessor(document, buffers, accessorIndex, itemSize);
    if (values.length !== position.length / 3 * itemSize) {
      throw new Error(`glTF attribute ${sourceName} does not match the POSITION vertex count.`);
    }
    geometry.setAttribute(targetName, new BufferAttribute(values, itemSize));
  }
  if (primitive.targets?.length) {
    const maxMorphs = Math.min(4, primitive.targets.length);
    for (let t = 0; t < maxMorphs; t++) {
      const targetAttrs = primitive.targets[t];
      if (!isRecord(targetAttrs)) continue;
      const posDeltaIdx = targetAttrs.POSITION;
      if (typeof posDeltaIdx === 'number' && Number.isInteger(posDeltaIdx)) {
        const deltas = readFloatAccessor(document, buffers, posDeltaIdx, 3);
        if (deltas.length === position.length) {
          geometry.setAttribute(`morphPosition${t}`, new BufferAttribute(deltas, 3));
        }
      }
    }
  }

  const mode = primitive.mode ?? 4;
  if (mode !== 4 && mode !== 5 && mode !== 6) {
    throw new Error(`glTF primitive mode ${mode} is not a triangle-list, triangle-strip, or triangle-fan mode.`);
  }
  const indices = primitive.indices === undefined
    ? undefined
    : readIndexAccessor(document, buffers, primitive.indices);
  const vertexCount = position.length / 3;
  const triangles = triangulate(indices, vertexCount, mode);
  if (triangles) geometry.setIndex(triangles);
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  return geometry;
}

function readFloatAccessor(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  accessorIndex: number,
  expectedComponents: number,
): Float32Array {
  const accessor = getAccessor(document, accessorIndex);
  const components = componentsForType(accessor.type);
  if (components !== expectedComponents) {
    throw new Error(`glTF accessor ${accessorIndex} must have ${expectedComponents} components.`);
  }
  const values = readAccessorValues(document, buffers, accessor, accessorIndex);
  return Float32Array.from(values);
}

function readIndexAccessor(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  accessorIndex: number,
): Uint16Array | Uint32Array {
  const accessor = getAccessor(document, accessorIndex);
  if (accessor.type !== 'SCALAR' || accessor.normalized ||
      ![5121, 5123, 5125].includes(accessor.componentType)) {
    throw new Error(`glTF index accessor ${accessorIndex} must use unsigned scalar indices.`);
  }
  const values = readAccessorValues(document, buffers, accessor, accessorIndex);
  let maximum = 0;
  for (const value of values) {
    if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) {
      throw new RangeError(`glTF index accessor ${accessorIndex} contains an invalid index.`);
    }
    maximum = Math.max(maximum, value);
  }
  return maximum <= 0xffff ? Uint16Array.from(values) : Uint32Array.from(values);
}

function readAccessorValues(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  accessor: GltfAccessor,
  accessorIndex: number,
): Float64Array {
  if (!Number.isSafeInteger(accessor.count) || accessor.count < 1) {
    throw new RangeError(`glTF accessor ${accessorIndex} has an invalid count.`);
  }
  const components = componentsForType(accessor.type);
  const elementCount = accessor.count * components;
  if (!Number.isSafeInteger(elementCount) || elementCount > 100_000_000) {
    throw new RangeError(`glTF accessor ${accessorIndex} exceeds the supported element limit.`);
  }
  const values = new Float64Array(elementCount);
  if (accessor.normalized && accessor.componentType === 5126) {
    throw new Error(`glTF accessor ${accessorIndex} cannot normalize floating-point values.`);
  }
  if (accessor.bufferView !== undefined) {
    const view = getBufferView(document, buffers, accessor.bufferView);
    const componentSize = byteSizeForComponent(accessor.componentType);
    const elementSize = components * componentSize;
    const offset = accessor.byteOffset ?? 0;
    const stride = view.byteStride ?? elementSize;
    if (!Number.isSafeInteger(offset) || offset < 0 ||
        (view.dataView.byteOffset + offset) % componentSize !== 0 ||
        stride < elementSize || stride % componentSize !== 0) {
      throw new RangeError(`glTF accessor ${accessorIndex} has invalid byte alignment or stride.`);
    }
    readInto(values, view.dataView, offset, accessor.count, components, accessor.componentType,
      Boolean(accessor.normalized), stride, accessorIndex);
  }
  if (accessor.sparse) applySparseAccessor(document, buffers, accessor, values, accessorIndex);
  return values;
}

function applySparseAccessor(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  accessor: GltfAccessor,
  values: Float64Array,
  accessorIndex: number,
): void {
  const sparse = accessor.sparse!;
  if (!Number.isSafeInteger(sparse.count) || sparse.count < 1 || sparse.count > accessor.count) {
    throw new RangeError(`glTF accessor ${accessorIndex} has an invalid sparse count.`);
  }
  if (![5121, 5123, 5125].includes(sparse.indices.componentType)) {
    throw new Error(`glTF sparse accessor ${accessorIndex} uses an invalid index component type.`);
  }
  const components = componentsForType(accessor.type);
  const indexView = getBufferView(document, buffers, sparse.indices.bufferView);
  const valueView = getBufferView(document, buffers, sparse.values.bufferView);
  const indexSize = byteSizeForComponent(sparse.indices.componentType);
  const indices = new Float64Array(sparse.count);
  readInto(indices, indexView.dataView, sparse.indices.byteOffset ?? 0, sparse.count, 1,
    sparse.indices.componentType, false, indexSize, accessorIndex);
  const componentSize = byteSizeForComponent(accessor.componentType);
  const elementSize = components * componentSize;
  const sparseValues = new Float64Array(sparse.count * components);
  readInto(sparseValues, valueView.dataView, sparse.values.byteOffset ?? 0, sparse.count,
    components, accessor.componentType, Boolean(accessor.normalized), elementSize, accessorIndex);
  let previousIndex = -1;
  for (let sparseIndex = 0; sparseIndex < sparse.count; sparseIndex++) {
    const destinationIndex = indices[sparseIndex]!;
    if (!Number.isSafeInteger(destinationIndex) || destinationIndex <= previousIndex ||
        destinationIndex < 0 || destinationIndex >= accessor.count) {
      throw new RangeError(`glTF sparse accessor ${accessorIndex} contains an out-of-range index.`);
    }
    previousIndex = destinationIndex;
    for (let component = 0; component < components; component++) {
      values[destinationIndex * components + component] = sparseValues[sparseIndex * components + component]!;
    }
  }
}

function readInto(
  destination: Float64Array,
  view: DataView,
  byteOffset: number,
  count: number,
  components: number,
  componentType: number,
  normalized: boolean,
  stride: number,
  accessorIndex: number,
): void {
  const componentSize = byteSizeForComponent(componentType);
  const elementSize = components * componentSize;
  const finalByte = byteOffset + (count - 1) * stride + elementSize;
  if (!Number.isSafeInteger(byteOffset) || byteOffset < 0 ||
      (view.byteOffset + byteOffset) % componentSize !== 0 || stride % componentSize !== 0 ||
      !Number.isSafeInteger(finalByte) || finalByte > view.byteLength) {
    throw new RangeError(`glTF accessor ${accessorIndex} reads outside its bufferView.`);
  }
  for (let element = 0; element < count; element++) {
    for (let component = 0; component < components; component++) {
      const offset = byteOffset + element * stride + component * componentSize;
      const raw = readComponent(view, offset, componentType);
      const value = normalized
        ? normalizeComponent(raw, componentType)
        : raw;
      if (!Number.isFinite(value)) throw new RangeError(`glTF accessor ${accessorIndex} contains a non-finite value.`);
      destination[element * components + component] = value;
    }
  }
}

function readComponent(view: DataView, offset: number, componentType: number): number {
  switch (componentType) {
    case 5120: return view.getInt8(offset);
    case 5121: return view.getUint8(offset);
    case 5122: return view.getInt16(offset, true);
    case 5123: return view.getUint16(offset, true);
    case 5125: return view.getUint32(offset, true);
    case 5126: return view.getFloat32(offset, true);
    default: throw new Error(`Unsupported glTF accessor component type ${componentType}.`);
  }
}

function normalizeComponent(value: number, componentType: number): number {
  switch (componentType) {
    case 5120: return Math.max(value / 127, -1);
    case 5121: return value / 255;
    case 5122: return Math.max(value / 32767, -1);
    case 5123: return value / 65535;
    case 5125: return value / 0xffffffff;
    default: throw new Error('Floating-point glTF accessors cannot be normalized.');
  }
}

function getBufferView(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  index: number,
): { dataView: DataView; byteStride?: number } {
  const views = document.bufferViews ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= views.length) {
    throw new RangeError(`glTF bufferView index ${index} is invalid.`);
  }
  const definition = views[index]!;
  const buffer = buffers[definition.buffer];
  if (!buffer) throw new RangeError(`glTF bufferView ${index} refers to an invalid buffer.`);
  const offset = definition.byteOffset ?? 0;
  if (!Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(definition.byteLength) || definition.byteLength < 0 ||
      offset + definition.byteLength > buffer.byteLength) {
    throw new RangeError(`glTF bufferView ${index} exceeds its buffer.`);
  }
  if (definition.byteStride !== undefined &&
      (!Number.isInteger(definition.byteStride) || definition.byteStride < 4 || definition.byteStride > 252)) {
    throw new RangeError(`glTF bufferView ${index} has an invalid byteStride.`);
  }
  const dataView = new DataView(buffer, offset, definition.byteLength);
  return definition.byteStride === undefined ? { dataView } : { dataView, byteStride: definition.byteStride };
}

function getAccessor(document: GltfDocument, index: number): GltfAccessor {
  const accessors = document.accessors ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= accessors.length) {
    throw new RangeError(`glTF accessor index ${index} is invalid.`);
  }
  const accessor = accessors[index]!;
  byteSizeForComponent(accessor.componentType);
  componentsForType(accessor.type);
  return accessor;
}

function byteSizeForComponent(componentType: number): number {
  switch (componentType) {
    case 5120:
    case 5121: return 1;
    case 5122:
    case 5123: return 2;
    case 5125:
    case 5126: return 4;
    default: throw new Error(`Unsupported glTF accessor component type ${componentType}.`);
  }
}

function componentsForType(type: string): number {
  switch (type) {
    case 'SCALAR': return 1;
    case 'VEC2': return 2;
    case 'VEC3': return 3;
    case 'VEC4': return 4;
    case 'MAT2': return 4;
    case 'MAT3': return 9;
    case 'MAT4': return 16;
    default: throw new Error(`Unsupported glTF accessor type "${type}".`);
  }
}

function triangulate(
  indices: Uint16Array | Uint32Array | undefined,
  vertexCount: number,
  mode: number,
): Uint16Array | Uint32Array | undefined {
  const source = indices ?? Uint32Array.from({ length: vertexCount }, (_, index) => index);
  if (source.length < 3) throw new Error('glTF triangle primitives require at least three indices.');
  for (const index of source) {
    if (index >= vertexCount) throw new RangeError('glTF primitive index exceeds its POSITION vertex count.');
  }
  if (mode === 4) {
    if (source.length % 3 !== 0) throw new Error('glTF triangle-list index count must be divisible by three.');
    return indices;
  }
  const output: number[] = [];
  if (mode === 5) {
    for (let index = 2; index < source.length; index++) {
      if (index % 2 === 0) output.push(source[index - 2]!, source[index - 1]!, source[index]!);
      else output.push(source[index - 1]!, source[index - 2]!, source[index]!);
    }
  } else {
    for (let index = 2; index < source.length; index++) {
      output.push(source[0]!, source[index - 1]!, source[index]!);
    }
  }
  const maxIndex = output.reduce((maximum, index) => Math.max(maximum, index), 0);
  const result = maxIndex <= 0xffff ? Uint16Array.from(output) : Uint32Array.from(output);
  return indices || mode !== 4 ? result : undefined;
}

async function loadMaterials(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  baseUrl: string | URL | undefined,
  fetcher: typeof globalThis.fetch,
  loadedTextures: DataTexture[],
): Promise<Material[]> {
  const definitions = document.materials ?? [];
  const textures = new Map<string, DataTexture>();
  const result: Material[] = [];
  for (let materialIndex = 0; materialIndex < definitions.length; materialIndex++) {
    const definition = definitions[materialIndex]!;
    const extRecord = definition.extensions ?? {};
    for (const extName of Object.keys(extRecord)) {
      if (!SUPPORTED_GLTF_EXTENSIONS.has(extName)) {
        throw new Error(`glTF material ${materialIndex} uses unsupported material extensions.`);
      }
    }
    const pbr = definition.pbrMetallicRoughness ?? {};
    if (definition.emissiveTexture) {
      throw new Error(`glTF material ${materialIndex} uses an emissiveTexture slot not supported by this renderer.`);
    }
    const baseColor = pbr.baseColorFactor ?? [1, 1, 1, 1];
    if (baseColor.length !== 4 || baseColor.some((channel) =>
      !Number.isFinite(channel) || channel < 0 || channel > 1)) {
      throw new RangeError(`glTF material ${materialIndex} has an invalid baseColorFactor.`);
    }
    const alphaMode = toAlphaMode(definition.alphaMode);
    const map = pbr.baseColorTexture
      ? await getMaterialTexture(document, buffers, pbr.baseColorTexture, 'srgb', baseUrl, fetcher, textures, loadedTextures)
      : null;
    const normalMap = definition.normalTexture
      ? await getMaterialTexture(document, buffers, definition.normalTexture, 'linear', baseUrl, fetcher, textures, loadedTextures)
      : null;
    const metallicRoughnessMap = pbr.metallicRoughnessTexture
      ? await getMaterialTexture(document, buffers, pbr.metallicRoughnessTexture, 'linear', baseUrl, fetcher, textures, loadedTextures)
      : null;
    const aoMap = definition.occlusionTexture
      ? await getMaterialTexture(document, buffers, definition.occlusionTexture, 'linear', baseUrl, fetcher, textures, loadedTextures)
      : null;
    const aoMapIntensity = definition.occlusionTexture?.strength ?? 1;
    const normalScale = definition.normalTexture?.scale ?? 1;
    const roughness = pbr.roughnessFactor ?? 1;
    const metalness = pbr.metallicFactor ?? 1;
    const color = new Color(baseColor[0]!, baseColor[1]!, baseColor[2]!);
    const opacity = alphaMode === 'opaque' ? 1 : baseColor[3]!;
    const side = definition.doubleSided ? 'double' : 'front';
    const alphaTest = definition.alphaCutoff ?? 0.5;

    if (extRecord.KHR_materials_unlit !== undefined) {
      result.push(new MeshBasicMaterial({
        color,
        opacity,
        map,
        side,
        alphaMode,
        alphaTest,
      }));
      continue;
    }

    const ef = definition.emissiveFactor;
    const hasEmissive = Array.isArray(ef) && ef.some((v) => v > 0);
    const clearcoatExt = isRecord(extRecord.KHR_materials_clearcoat) ? extRecord.KHR_materials_clearcoat : undefined;
    const sheenExt = isRecord(extRecord.KHR_materials_sheen) ? extRecord.KHR_materials_sheen : undefined;
    const transmissionExt = isRecord(extRecord.KHR_materials_transmission) ? extRecord.KHR_materials_transmission : undefined;
    const iorExt = isRecord(extRecord.KHR_materials_ior) ? extRecord.KHR_materials_ior : undefined;
    const iridescenceExt = isRecord(extRecord.KHR_materials_iridescence) ? extRecord.KHR_materials_iridescence : undefined;
    const emissiveStrExt = isRecord(extRecord.KHR_materials_emissive_strength) ? extRecord.KHR_materials_emissive_strength : undefined;

    if (hasEmissive || clearcoatExt || sheenExt || transmissionExt || iorExt || iridescenceExt || emissiveStrExt) {
      const clamp01 = (v: unknown, defVal: number) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : defVal;
      const clearcoat = clamp01(clearcoatExt?.clearcoatFactor, 0);
      const clearcoatRoughness = clamp01(clearcoatExt?.clearcoatRoughnessFactor, 0);
      const transmission = clamp01(transmissionExt?.transmissionFactor, 0);
      const ior = typeof iorExt?.ior === 'number' && Number.isFinite(iorExt.ior)
        ? Math.max(1.0, Math.min(2.5, iorExt.ior))
        : 1.5;
      const iridescence = clamp01(iridescenceExt?.iridescenceFactor, 0);
      const sheenRoughness = clamp01(sheenExt?.sheenRoughnessFactor, 0.45);
      const sheenArr = Array.isArray(sheenExt?.sheenColorFactor) ? sheenExt.sheenColorFactor : undefined;
      const sheenColor = sheenArr && sheenArr.length >= 3
        ? new Color(Number(sheenArr[0]) || 0, Number(sheenArr[1]) || 0, Number(sheenArr[2]) || 0)
        : new Color(1, 1, 1);
      const sheen = sheenExt
        ? (sheenArr && sheenArr.length >= 3 ? Math.max(0, Math.min(1, Math.max(Number(sheenArr[0]) || 0, Number(sheenArr[1]) || 0, Number(sheenArr[2]) || 0))) : 0.5)
        : 0;
      const emissive = hasEmissive
        ? new Color(ef![0] ?? 0, ef![1] ?? 0, ef![2] ?? 0)
        : new Color(0, 0, 0);
      const emissiveIntensity = typeof emissiveStrExt?.emissiveStrength === 'number' && Number.isFinite(emissiveStrExt.emissiveStrength) && emissiveStrExt.emissiveStrength >= 0
        ? emissiveStrExt.emissiveStrength
        : 1;

      result.push(new MeshPhysicalMaterial({
        color,
        opacity,
        map,
        normalMap,
        metallicRoughnessMap,
        aoMap,
        aoMapIntensity,
        normalScale: [normalScale, normalScale],
        roughness,
        metalness,
        side,
        alphaMode,
        alphaTest,
        emissive,
        emissiveIntensity,
        clearcoat,
        clearcoatRoughness,
        transmission,
        ior,
        sheen,
        sheenRoughness,
        sheenColor,
        iridescence,
      }));
    } else {
      result.push(new MeshStandardMaterial({
        color,
        opacity,
        map,
        normalMap,
        metallicRoughnessMap,
        aoMap,
        aoMapIntensity,
        normalScale: [normalScale, normalScale],
        roughness,
        metalness,
        side,
        alphaMode,
        alphaTest,
      }));
    }
  }
  return result;
}

async function getMaterialTexture(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  info: GltfTextureInfo,
  colorSpace: 'linear' | 'srgb',
  baseUrl: string | URL | undefined,
  fetcher: typeof globalThis.fetch,
  textureCache: Map<string, DataTexture>,
  loadedTextures: DataTexture[],
): Promise<DataTexture> {
  if (info.extensions && Object.keys(info.extensions).length > 0) {
    throw new Error('glTF texture-info extensions are not supported.');
  }
  if (info.texCoord !== undefined && info.texCoord !== 0) {
    throw new Error('Only glTF TEXCOORD_0 texture coordinates are supported.');
  }
  const cacheKey = `${info.index}:${colorSpace}`;
  const cached = textureCache.get(cacheKey);
  if (cached) return cached;
  const textureDefinitions = document.textures ?? [];
  if (!Number.isInteger(info.index) || info.index < 0 || info.index >= textureDefinitions.length) {
    throw new RangeError(`glTF texture index ${info.index} is invalid.`);
  }
  const texture = textureDefinitions[info.index]!;
  if (texture.extensions && Object.keys(texture.extensions).length > 0) {
    throw new Error(`glTF texture ${info.index} uses unsupported texture extensions.`);
  }
  if (texture.source === undefined) throw new Error(`glTF texture ${info.index} has no image source.`);
  const sampler = texture.sampler === undefined ? undefined : getSampler(document, texture.sampler);
  const image = await loadImageResource(document, buffers, texture.source, baseUrl, fetcher);
  const sampling = textureOptions(sampler, colorSpace);
  const decoded = await loadTexture(image.blob, sampling);
  if (!(decoded instanceof DataTexture)) {
    throw new TypeError('glTF material textures must decode to standard 8-bit image textures.');
  }
  const loaded = decoded;
  textureCache.set(cacheKey, loaded);
  loadedTextures.push(loaded);
  return loaded;
}

function getSampler(document: GltfDocument, index: number): GltfSampler {
  const samplers = document.samplers ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= samplers.length) {
    throw new RangeError(`glTF sampler index ${index} is invalid.`);
  }
  return samplers[index]!;
}

function textureOptions(sampler: GltfSampler | undefined, colorSpace: 'linear' | 'srgb'): Texture2DOptions {
  const wrapS = toWrap(sampler?.wrapS);
  const wrapT = toWrap(sampler?.wrapT);
  const minFilter = sampler?.minFilter;
  const magFilter = sampler?.magFilter;
  const min = minFilter === undefined ? 'linear'
    : minFilter === 9728 || minFilter === 9984 || minFilter === 9986 ? 'nearest'
    : minFilter === 9729 || minFilter === 9985 || minFilter === 9987 ? 'linear'
    : null;
  const mag = magFilter === undefined || magFilter === 9729 ? 'linear'
    : magFilter === 9728 ? 'nearest'
    : null;
  if (!min || !mag) throw new Error('glTF sampler uses an unsupported texture filter.');
  return {
    colorSpace,
    wrapS,
    wrapT,
    minFilter: min,
    magFilter: mag,
    generateMipmaps: minFilter !== undefined && minFilter >= 9984 && minFilter <= 9987,
  };
}

function toWrap(value: number | undefined): 'clamp' | 'repeat' | 'mirror' {
  switch (value ?? 10497) {
    case 33071: return 'clamp';
    case 33648: return 'mirror';
    case 10497: return 'repeat';
    default: throw new Error(`Unsupported glTF texture wrapping mode ${value}.`);
  }
}

async function loadImageResource(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  index: number,
  baseUrl: string | URL | undefined,
  fetcher: typeof globalThis.fetch,
): Promise<ImageResource> {
  const images = document.images ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= images.length) {
    throw new RangeError(`glTF image index ${index} is invalid.`);
  }
  const image = images[index]!;
  if (image.uri !== undefined && image.bufferView !== undefined) {
    throw new Error(`glTF image ${index} must use either uri or bufferView, not both.`);
  }
  if (image.uri?.startsWith('data:')) {
    return { blob: new Blob([decodeDataUri(image.uri)], { type: image.mimeType ?? mimeTypeFromDataUri(image.uri) }) };
  }
  if (image.uri) {
    if (!baseUrl) throw new Error(`glTF image ${index} requires a base URL to resolve "${image.uri}".`);
    const url = new URL(image.uri, baseUrl);
    const response = await fetcher(url);
    if (!response.ok) throw new Error(`glTF image request failed (${response.status}) for "${url}".`);
    return { blob: await response.blob() };
  }
  if (image.bufferView === undefined || !image.mimeType) {
    throw new Error(`glTF image ${index} requires a URI or a bufferView with mimeType.`);
  }
  const view = getBufferView(document, buffers, image.bufferView);
  const bytes = view.dataView.buffer.slice(
    view.dataView.byteOffset,
    view.dataView.byteOffset + view.dataView.byteLength,
  ) as ArrayBuffer;
  return { blob: new Blob([bytes], { type: image.mimeType }) };
}

function buildScene(
  document: GltfDocument,
  definition: GltfSceneDefinition,
  sceneIndex: number,
  meshes: Array<Array<{ geometry: BufferGeometry; material: Material; name: string; hasMorphs: boolean }>>,
  meshInstances: Mesh[],
  loadSkinsFlag: boolean,
  parsedSkins: readonly GltfParsedSkin[],
  nodesByIndex: Map<number, SceneNode>,
): Group {
  const nodes = document.nodes ?? [];
  const root = new Group();
  root.name = definition.name ?? `scene-${sceneIndex}`;
  const buildNode = (nodeIndex: number, path: Set<number>): Group => {
    if (!Number.isInteger(nodeIndex) || nodeIndex < 0 || nodeIndex >= nodes.length) {
      throw new RangeError(`glTF node index ${nodeIndex} is invalid.`);
    }
    if (path.has(nodeIndex)) throw new Error(`glTF node hierarchy contains a cycle at node ${nodeIndex}.`);
    const definition = nodes[nodeIndex]!;
    if (definition.skin !== undefined && !loadSkinsFlag) {
      throw new Error(`glTF node ${nodeIndex} is skinned; skeletal deformation is not supported by this loader yet.`);
    }
    const node = new Group();
    node.name = definition.name ?? `node-${nodeIndex}`;
    nodesByIndex.set(nodeIndex, node);
    applyNodeTransform(node, definition);
    if (definition.mesh !== undefined) {
      const primitives = meshes[definition.mesh];
      if (!primitives) throw new RangeError(`glTF node ${nodeIndex} refers to an invalid mesh.`);
      const skinDef = definition.skin !== undefined && loadSkinsFlag ? parsedSkins[definition.skin] : undefined;
      const meshWeights = definition.weights ?? document.meshes?.[definition.mesh]?.weights;
      for (const primitive of primitives) {
        let mesh: Mesh;
        if (skinDef) {
          const skinned = new SkinnedMesh(primitive.geometry, primitive.material, Math.max(1, Math.min(64, skinDef.joints.length)));
          if (skinDef.inverseBindMatrices.length > 0) {
            skinned.setInverseBindMatrices(skinDef.inverseBindMatrices);
          }
          if (meshWeights?.length) {
            for (let wIdx = 0; wIdx < Math.min(4, meshWeights.length); wIdx++) {
              skinned.setMorphWeight(wIdx, meshWeights[wIdx]!);
            }
          }
          mesh = skinned;
        } else if (primitive.hasMorphs || meshWeights?.length) {
          const morphed = new SkinnedMesh(primitive.geometry, primitive.material, 1);
          if (meshWeights?.length) {
            for (let wIdx = 0; wIdx < Math.min(4, meshWeights.length); wIdx++) {
              morphed.setMorphWeight(wIdx, meshWeights[wIdx]!);
            }
          }
          mesh = morphed;
        } else {
          mesh = new Mesh(primitive.geometry, primitive.material);
        }
        mesh.name = primitive.name;
        node.add(mesh);
        meshInstances.push(mesh);
      }
    }
    const nextPath = new Set(path).add(nodeIndex);
    for (const child of definition.children ?? []) node.add(buildNode(child, nextPath));
    return node;
  };
  for (const nodeIndex of definition.nodes ?? []) root.add(buildNode(nodeIndex, new Set()));
  return root;
}

function applyNodeTransform(node: SceneNode, definition: GltfNode): void {
  if (definition.matrix !== undefined) {
    if (definition.translation !== undefined || definition.rotation !== undefined || definition.scale !== undefined) {
      throw new Error('glTF nodes cannot define both matrix and TRS transforms.');
    }
    if (definition.matrix.length !== 16 || !definition.matrix.every(Number.isFinite)) {
      throw new RangeError('glTF node matrix must contain sixteen finite values.');
    }
    const matrix = new Matrix4();
    matrix.elements.set(definition.matrix);
    const transform = matrix.decompose();
    node.position.copy(transform.position);
    node.rotation.copy(transform.rotation).normalize();
    node.scale.copy(transform.scale);
    return;
  }
  const translation = definition.translation ?? [0, 0, 0];
  const rotation = definition.rotation ?? [0, 0, 0, 1];
  const scale = definition.scale ?? [1, 1, 1];
  if (translation.length !== 3 || !translation.every(Number.isFinite) ||
      scale.length !== 3 || !scale.every(Number.isFinite) ||
      rotation.length !== 4 || !rotation.every(Number.isFinite)) {
    throw new RangeError('glTF node TRS values must have valid lengths and finite components.');
  }
  const quaternion = new Quaternion(rotation[0]!, rotation[1]!, rotation[2]!, rotation[3]!);
  if (quaternion.dot(quaternion) <= 1e-12) throw new RangeError('glTF node rotation quaternion cannot be zero.');
  node.position.set(translation[0]!, translation[1]!, translation[2]!);
  node.rotation.copy(quaternion).normalize();
  node.scale.set(scale[0]!, scale[1]!, scale[2]!);
}

function rootsFor(nodes: readonly GltfNode[]): number[] {
  const children = new Set<number>();
  for (const node of nodes) for (const child of node.children ?? []) children.add(child);
  return nodes.map((_, index) => index).filter((index) => !children.has(index));
}

function toAlphaMode(value: GltfMaterialDefinition['alphaMode']): MaterialAlphaMode {
  switch (value ?? 'OPAQUE') {
    case 'OPAQUE': return 'opaque';
    case 'MASK': return 'mask';
    case 'BLEND': return 'blend';
    default: throw new Error(`Unsupported glTF alpha mode "${value}".`);
  }
}

function decodeDataUri(uri: string): ArrayBuffer {
  const comma = uri.indexOf(',');
  if (comma < 0) throw new Error('Malformed glTF data URI.');
  const metadata = uri.slice(0, comma);
  const payload = uri.slice(comma + 1);
  let bytes: Uint8Array;
  if (/;base64(?:;|$)/i.test(metadata)) {
    const binary = atob(payload);
    bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(payload));
  }
  const result = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(result).set(bytes);
  return result;
}

function mimeTypeFromDataUri(uri: string): string {
  const comma = uri.indexOf(',');
  return comma > 5 ? uri.slice(5, comma).split(';')[0]! : 'application/octet-stream';
}

function resolveSourceUrl(source: string | URL, baseUrl: string | URL | undefined): URL {
  if (source instanceof URL) return source;
  if (baseUrl) return new URL(source, baseUrl);
  if (typeof location !== 'undefined') return new URL(source, location.href);
  try {
    return new URL(source);
  } catch (error) {
    throw new Error('Relative glTF source URLs require a baseUrl outside a browser.', { cause: error });
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function loadAnimations(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
  nodesByIndex: ReadonlyMap<number, SceneNode>,
): GltfParsedAnimation[] {
  return (document.animations ?? []).map((anim, animIdx) => {
    const channels: GltfParsedChannel[] = [];
    let duration = 0;

    for (const ch of anim.channels ?? []) {
      const sampler = anim.samplers?.[ch.sampler];
      if (!sampler || ch.target.node === undefined) continue;
      const inputAccessor = getAccessor(document, sampler.input);
      const outputAccessor = getAccessor(document, sampler.output);
      const times = Float32Array.from(readAccessorValues(document, buffers, inputAccessor, sampler.input));
      const values = Float32Array.from(readAccessorValues(document, buffers, outputAccessor, sampler.output));
      const lastTime = times[times.length - 1] ?? 0;
      duration = Math.max(duration, lastTime);

      channels.push({
        targetNodeIndex: ch.target.node,
        targetNode: nodesByIndex.get(ch.target.node) ?? null,
        path: ch.target.path,
        interpolation: sampler.interpolation ?? 'LINEAR',
        times,
        values,
      });
    }

    return {
      name: anim.name ?? `animation-${animIdx}`,
      duration,
      channels,
    };
  });
}

function loadSkins(
  document: GltfDocument,
  buffers: readonly ArrayBuffer[],
): GltfParsedSkin[] {
  return (document.skins ?? []).map((skin, idx) => {
    const inverseBindMatrices: Matrix4[] = [];
    if (skin.inverseBindMatrices !== undefined) {
      const acc = getAccessor(document, skin.inverseBindMatrices);
      const flat = readAccessorValues(document, buffers, acc, skin.inverseBindMatrices);
      for (let i = 0; i + 16 <= flat.length; i += 16) {
        const m = new Matrix4();
        m.elements.set(flat.subarray(i, i + 16));
        inverseBindMatrices.push(m);
      }
    }
    return {
      name: skin.name ?? `skin-${idx}`,
      joints: [...skin.joints],
      ...(skin.skeleton !== undefined ? { skeleton: skin.skeleton } : {}),
      inverseBindMatrices,
    };
  });
}
