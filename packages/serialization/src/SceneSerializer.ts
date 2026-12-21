import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import {
  AmbientLight,
  DirectionalLight,
  HemisphereLight,
  PointLight,
  SpotLight,
} from '@aether3d/lighting';
import {
  Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  type MaterialAlphaMode,
  type MaterialSide,
} from '@aether3d/materials';
import {
  Group,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  Scene,
  SceneNode,
} from '@aether3d/scene';

export const SCENE_SCHEMA_VERSION = 1;

export interface SerializedBufferAttribute {
  itemSize: number;
  normalized: boolean;
  arrayType: 'Float32Array' | 'Uint16Array' | 'Uint32Array' | 'Uint8Array';
  data: number[];
}

export interface SerializedGeometry {
  attributes: Record<string, SerializedBufferAttribute>;
  index: { arrayType: 'Uint16Array' | 'Uint32Array'; data: number[] } | null;
}

export interface SerializedMaterial {
  type:
    | 'MeshBasicMaterial'
    | 'MeshLambertMaterial'
    | 'MeshStandardMaterial'
    | 'MeshPhysicalMaterial'
    | 'MeshToonMaterial';
  color: [number, number, number];
  side: MaterialSide;
  alphaMode: MaterialAlphaMode;
  opacity: number;
  alphaTest: number;
  roughness?: number;
  metalness?: number;
  normalScale?: [number, number];
  aoMapIntensity?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  transmission?: number;
  ior?: number;
  thickness?: number;
  emissive?: [number, number, number];
  emissiveIntensity?: number;
  sheen?: number;
  sheenRoughness?: number;
  sheenColor?: [number, number, number];
  anisotropy?: number;
  subsurface?: number;
  subsurfaceColor?: [number, number, number];
  iridescence?: number;
  bands?: number;
  rimColor?: [number, number, number];
  rimPower?: number;
  rimStrength?: number;
  shadowTint?: [number, number, number];
}

export interface SerializedNode {
  type:
    | 'Scene'
    | 'Group'
    | 'SceneNode'
    | 'Mesh'
    | 'PerspectiveCamera'
    | 'OrthographicCamera'
    | 'AmbientLight'
    | 'DirectionalLight'
    | 'PointLight'
    | 'SpotLight'
    | 'HemisphereLight';
  name: string;
  visible: boolean;
  layers: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  scale: [number, number, number];
  geometryIndex?: number;
  materialIndex?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  fov?: number;
  aspect?: number;
  near?: number;
  far?: number;
  left?: number;
  right?: number;
  top?: number;
  bottom?: number;
  color?: [number, number, number];
  groundColor?: [number, number, number];
  intensity?: number;
  range?: number;
  angle?: number;
  penumbra?: number;
  isActiveCamera?: boolean;
  children: SerializedNode[];
}

export interface SerializedScene {
  version: number;
  backgroundColor: number | null;
  fogColor?: number | null;
  fogDensity?: number;
  geometries: SerializedGeometry[];
  materials: SerializedMaterial[];
  root: SerializedNode;
}

export function serializeScene(scene: Scene): SerializedScene {
  const geometries: SerializedGeometry[] = [];
  const geometryMap = new Map<BufferGeometry, number>();
  const materials: SerializedMaterial[] = [];
  const materialMap = new Map<Material, number>();

  const registerGeometry = (geometry: BufferGeometry): number => {
    const existing = geometryMap.get(geometry);
    if (existing !== undefined) return existing;
    const attributes: Record<string, SerializedBufferAttribute> = {};
    for (const [name, attr] of geometry.attributes) {
      attributes[name] = {
        itemSize: attr.itemSize,
        normalized: attr.normalized,
        arrayType: typedArrayName(attr.array),
        data: Array.from(attr.array),
      };
    }
    const serialized: SerializedGeometry = {
      attributes,
      index: geometry.index
        ? {
            arrayType: geometry.index instanceof Uint16Array ? 'Uint16Array' : 'Uint32Array',
            data: Array.from(geometry.index),
          }
        : null,
    };
    const index = geometries.length;
    geometries.push(serialized);
    geometryMap.set(geometry, index);
    return index;
  };

  const registerMaterial = (material: Material): number => {
    const existing = materialMap.get(material);
    if (existing !== undefined) return existing;
    const base: SerializedMaterial = {
      type:
        material instanceof MeshPhysicalMaterial
          ? 'MeshPhysicalMaterial'
          : material instanceof MeshStandardMaterial
            ? 'MeshStandardMaterial'
            : material instanceof MeshToonMaterial
              ? 'MeshToonMaterial'
              : material instanceof MeshBasicMaterial
                ? 'MeshBasicMaterial'
                : 'MeshLambertMaterial',
      color: [material.color.r, material.color.g, material.color.b],
      side: material.side,
      alphaMode: material.alphaMode,
      opacity: material.opacity,
      alphaTest: material.alphaTest,
    };
    if (material instanceof MeshStandardMaterial) {
      base.roughness = material.roughness;
      base.metalness = material.metalness;
      base.normalScale = [material.normalScale[0], material.normalScale[1]];
      base.aoMapIntensity = material.aoMapIntensity;
    }
    if (material instanceof MeshPhysicalMaterial) {
      base.clearcoat = material.clearcoat;
      base.clearcoatRoughness = material.clearcoatRoughness;
      base.transmission = material.transmission;
      base.ior = material.ior;
      base.thickness = material.thickness;
      base.emissive = [material.emissive.r, material.emissive.g, material.emissive.b];
      base.emissiveIntensity = material.emissiveIntensity;
      base.sheen = material.sheen;
      base.sheenRoughness = material.sheenRoughness;
      base.sheenColor = [material.sheenColor.r, material.sheenColor.g, material.sheenColor.b];
      base.anisotropy = material.anisotropy;
      base.subsurface = material.subsurface;
      base.subsurfaceColor = [material.subsurfaceColor.r, material.subsurfaceColor.g, material.subsurfaceColor.b];
      base.iridescence = material.iridescence;
    } else if (material instanceof MeshToonMaterial) {
      base.bands = material.bands;
      base.rimColor = [material.rimColor.r, material.rimColor.g, material.rimColor.b];
      base.rimPower = material.rimPower;
      base.rimStrength = material.rimStrength;
      base.shadowTint = [material.shadowTint.r, material.shadowTint.g, material.shadowTint.b];
    }
    const index = materials.length;
    materials.push(base);
    materialMap.set(material, index);
    return index;
  };

  const serializeNode = (node: SceneNode): SerializedNode => {
    const base: SerializedNode = {
      type: classifyNode(node),
      name: node.name,
      visible: node.visible,
      layers: node.layers,
      position: [node.position.x, node.position.y, node.position.z],
      rotation: [node.rotation.x, node.rotation.y, node.rotation.z, node.rotation.w],
      scale: [node.scale.x, node.scale.y, node.scale.z],
      children: node.children.map(serializeNode),
    };

    if (node instanceof Mesh) {
      base.geometryIndex = registerGeometry(node.geometry);
      base.materialIndex = registerMaterial(node.material);
      base.castShadow = node.castShadow;
      base.receiveShadow = node.receiveShadow;
    } else if (node instanceof PerspectiveCamera) {
      base.fov = node.fov;
      base.aspect = node.aspect;
      base.near = node.near;
      base.far = node.far;
      if (scene.activeCamera === node) base.isActiveCamera = true;
    } else if (node instanceof OrthographicCamera) {
      base.left = node.left;
      base.right = node.right;
      base.top = node.top;
      base.bottom = node.bottom;
      base.near = node.near;
      base.far = node.far;
      if (scene.activeCamera === node) base.isActiveCamera = true;
    } else if (node instanceof HemisphereLight) {
      base.color = [node.color.r, node.color.g, node.color.b];
      base.groundColor = [node.groundColor.r, node.groundColor.g, node.groundColor.b];
      base.intensity = node.intensity;
    } else if (node instanceof SpotLight) {
      base.color = [node.color.r, node.color.g, node.color.b];
      base.intensity = node.intensity;
      base.range = node.range;
      base.angle = node.angle;
      base.penumbra = node.penumbra;
    } else if (node instanceof PointLight) {
      base.color = [node.color.r, node.color.g, node.color.b];
      base.intensity = node.intensity;
      base.range = node.range;
    } else if (node instanceof DirectionalLight) {
      base.color = [node.color.r, node.color.g, node.color.b];
      base.intensity = node.intensity;
      base.castShadow = node.castShadow;
    } else if (node instanceof AmbientLight) {
      base.color = [node.color.r, node.color.g, node.color.b];
      base.intensity = node.intensity;
    }

    return base;
  };

  return {
    version: SCENE_SCHEMA_VERSION,
    backgroundColor: scene.backgroundColor,
    fogColor: scene.fogColor,
    fogDensity: scene.fogDensity,
    geometries,
    materials,
    root: serializeNode(scene),
  };
}

export function migrateScenePayload(payload: unknown): SerializedScene {
  if (!payload || typeof payload !== 'object') {
    throw new TypeError('Serialized scene payload must be an object.');
  }
  const candidate = payload as Record<string, unknown>;
  const version = candidate.version === undefined ? 0 : candidate.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    throw new RangeError('Serialized scene version must be a non-negative integer.');
  }
  if (version > SCENE_SCHEMA_VERSION) {
    throw new Error(`Unsupported scene schema version ${version}; max supported is ${SCENE_SCHEMA_VERSION}.`);
  }
  if (!candidate.root || typeof candidate.root !== 'object') {
    throw new Error('Serialized scene payload is missing its root node.');
  }
  return {
    version: SCENE_SCHEMA_VERSION,
    backgroundColor:
      typeof candidate.backgroundColor === 'number' || candidate.backgroundColor === null
        ? candidate.backgroundColor
        : 0x10141d,
    ...(typeof candidate.fogColor === 'number' || candidate.fogColor === null
      ? { fogColor: candidate.fogColor }
      : {}),
    ...(typeof candidate.fogDensity === 'number' ? { fogDensity: candidate.fogDensity } : {}),
    geometries: Array.isArray(candidate.geometries) ? (candidate.geometries as SerializedGeometry[]) : [],
    materials: Array.isArray(candidate.materials) ? (candidate.materials as SerializedMaterial[]) : [],
    root: candidate.root as SerializedNode,
  };
}

export function deserializeScene(input: SerializedScene | string): Scene {
  const parsed = typeof input === 'string' ? (JSON.parse(input) as unknown) : input;
  const payload = migrateScenePayload(parsed);

  const geometries = payload.geometries.map((entry) => {
    const geometry = new BufferGeometry();
    for (const [name, attr] of Object.entries(entry.attributes)) {
      const array = createTypedArray(attr.arrayType, attr.data);
      geometry.setAttribute(name, new BufferAttribute(array, attr.itemSize, attr.normalized));
    }
    if (entry.index) {
      const indexArray = entry.index.arrayType === 'Uint16Array'
        ? new Uint16Array(entry.index.data)
        : new Uint32Array(entry.index.data);
      geometry.setIndex(indexArray);
    }
    return geometry;
  });

  const materials = payload.materials.map((entry) => {
    const common = {
      side: entry.side,
      alphaMode: entry.alphaMode,
      opacity: entry.opacity,
      alphaTest: entry.alphaTest,
    };
    let material: Material;
    if (entry.type === 'MeshPhysicalMaterial') {
      const phys = new MeshPhysicalMaterial({
        ...common,
        roughness: entry.roughness ?? 0.5,
        metalness: entry.metalness ?? 0,
        normalScale: entry.normalScale ?? [1, 1],
        aoMapIntensity: entry.aoMapIntensity ?? 1,
        clearcoat: entry.clearcoat ?? 0,
        clearcoatRoughness: entry.clearcoatRoughness ?? 0,
        transmission: entry.transmission ?? 0,
        ior: entry.ior ?? 1.5,
        thickness: entry.thickness ?? 0,
        emissiveIntensity: entry.emissiveIntensity ?? 1,
        sheen: entry.sheen ?? 0,
        sheenRoughness: entry.sheenRoughness ?? 0.45,
        anisotropy: entry.anisotropy ?? 0,
        subsurface: entry.subsurface ?? 0,
        iridescence: entry.iridescence ?? 0,
      });
      if (entry.emissive) phys.emissive.setRGB(entry.emissive[0], entry.emissive[1], entry.emissive[2]);
      if (entry.sheenColor) phys.sheenColor.setRGB(entry.sheenColor[0], entry.sheenColor[1], entry.sheenColor[2]);
      if (entry.subsurfaceColor) phys.subsurfaceColor.setRGB(entry.subsurfaceColor[0], entry.subsurfaceColor[1], entry.subsurfaceColor[2]);
      material = phys;
    } else if (entry.type === 'MeshStandardMaterial') {
      material = new MeshStandardMaterial({
        ...common,
        roughness: entry.roughness ?? 0.5,
        metalness: entry.metalness ?? 0,
        normalScale: entry.normalScale ?? [1, 1],
        aoMapIntensity: entry.aoMapIntensity ?? 1,
      });
    } else if (entry.type === 'MeshToonMaterial') {
      const toon = new MeshToonMaterial({
        ...common,
        bands: entry.bands ?? 3,
        rimPower: entry.rimPower ?? 3,
        rimStrength: entry.rimStrength ?? 0.35,
      });
      if (entry.rimColor) toon.rimColor.setRGB(entry.rimColor[0], entry.rimColor[1], entry.rimColor[2]);
      if (entry.shadowTint) toon.shadowTint.setRGB(entry.shadowTint[0], entry.shadowTint[1], entry.shadowTint[2]);
      material = toon;
    } else if (entry.type === 'MeshBasicMaterial') {
      material = new MeshBasicMaterial(common);
    } else {
      material = new MeshLambertMaterial(common);
    }
    material.color.setRGB(entry.color[0], entry.color[1], entry.color[2]);
    return material;
  });

  const scene = new Scene();
  scene.backgroundColor = payload.backgroundColor;
  if (payload.fogColor !== undefined) scene.fogColor = payload.fogColor;
  if (payload.fogDensity !== undefined) scene.fogDensity = payload.fogDensity;

  const hydrateNode = (data: SerializedNode, target?: Scene): SceneNode => {
    let node: SceneNode;
    if (target) {
      node = target;
    } else {
      switch (data.type) {
        case 'Group':
          node = new Group();
          break;
        case 'SceneNode':
          node = new SceneNode();
          break;
        case 'Mesh': {
          const geometry = geometries[data.geometryIndex ?? -1];
          const material = materials[data.materialIndex ?? -1];
          if (!geometry || !material) {
            throw new Error('Serialized Mesh references an invalid geometry or material index.');
          }
          const mesh = new Mesh(geometry, material);
          mesh.castShadow = data.castShadow ?? false;
          mesh.receiveShadow = data.receiveShadow ?? false;
          node = mesh;
          break;
        }
        case 'PerspectiveCamera': {
          const cam = new PerspectiveCamera(data.fov ?? 60, data.aspect ?? 1, data.near ?? 0.1, data.far ?? 1000);
          if (data.isActiveCamera) scene.activeCamera = cam;
          node = cam;
          break;
        }
        case 'OrthographicCamera': {
          const cam = new OrthographicCamera(
            data.left ?? -1,
            data.right ?? 1,
            data.top ?? 1,
            data.bottom ?? -1,
            data.near ?? 0.1,
            data.far ?? 1000,
          );
          if (data.isActiveCamera) scene.activeCamera = cam;
          node = cam;
          break;
        }
        case 'AmbientLight': {
          const light = new AmbientLight(0xffffff, data.intensity ?? 1);
          if (data.color) light.color.setRGB(data.color[0], data.color[1], data.color[2]);
          node = light;
          break;
        }
        case 'DirectionalLight': {
          const light = new DirectionalLight(0xffffff, data.intensity ?? 1);
          if (data.color) light.color.setRGB(data.color[0], data.color[1], data.color[2]);
          light.castShadow = data.castShadow ?? false;
          node = light;
          break;
        }
        case 'PointLight': {
          const light = new PointLight(0xffffff, data.intensity ?? 1, data.range ?? 0);
          if (data.color) light.color.setRGB(data.color[0], data.color[1], data.color[2]);
          node = light;
          break;
        }
        case 'SpotLight': {
          const light = new SpotLight(
            0xffffff,
            data.intensity ?? 1,
            data.range ?? 0,
            data.angle ?? Math.PI / 6,
            data.penumbra ?? 0.1,
          );
          if (data.color) light.color.setRGB(data.color[0], data.color[1], data.color[2]);
          node = light;
          break;
        }
        case 'HemisphereLight': {
          const light = new HemisphereLight(0xffffff, 0x444444, data.intensity ?? 1);
          if (data.color) light.color.setRGB(data.color[0], data.color[1], data.color[2]);
          if (data.groundColor) light.groundColor.setRGB(data.groundColor[0], data.groundColor[1], data.groundColor[2]);
          node = light;
          break;
        }
        default:
          throw new Error(`Unsupported serialized node type "${String(data.type)}".`);
      }
    }

    node.name = data.name;
    node.visible = data.visible;
    node.layers = data.layers;
    node.position.set(data.position[0], data.position[1], data.position[2]);
    node.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2], data.rotation[3]);
    node.scale.set(data.scale[0], data.scale[1], data.scale[2]);
    for (const childData of data.children) {
      node.add(hydrateNode(childData));
    }
    return node;
  };

  hydrateNode(payload.root, scene);
  scene.updateWorldMatrix();
  return scene;
}

function classifyNode(node: SceneNode): SerializedNode['type'] {
  if (node instanceof Scene) return 'Scene';
  if (node instanceof Mesh) return 'Mesh';
  if (node instanceof PerspectiveCamera) return 'PerspectiveCamera';
  if (node instanceof OrthographicCamera) return 'OrthographicCamera';
  if (node instanceof HemisphereLight) return 'HemisphereLight';
  if (node instanceof SpotLight) return 'SpotLight';
  if (node instanceof PointLight) return 'PointLight';
  if (node instanceof DirectionalLight) return 'DirectionalLight';
  if (node instanceof AmbientLight) return 'AmbientLight';
  if (node instanceof Group) return 'Group';
  return 'SceneNode';
}

function typedArrayName(array: ArrayLike<number>): SerializedBufferAttribute['arrayType'] {
  if (array instanceof Uint16Array) return 'Uint16Array';
  if (array instanceof Uint32Array) return 'Uint32Array';
  if (array instanceof Uint8Array) return 'Uint8Array';
  return 'Float32Array';
}

function createTypedArray(
  arrayType: SerializedBufferAttribute['arrayType'],
  data: number[],
): Float32Array | Uint16Array | Uint32Array | Uint8Array {
  switch (arrayType) {
    case 'Uint16Array':
      return new Uint16Array(data);
    case 'Uint32Array':
      return new Uint32Array(data);
    case 'Uint8Array':
      return new Uint8Array(data);
    default:
      return new Float32Array(data);
  }
}
