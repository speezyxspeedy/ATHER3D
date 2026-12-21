import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  SphereGeometry,
  createChamferedBoxGeometry,
} from '@aether3d/geometry';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Euler } from '@aether3d/math';
import { Group, Mesh, SceneNode } from '@aether3d/scene';

export type PrefabGeometryKind = 'box' | 'sphere' | 'cylinder' | 'capsule' | 'chamfered-box';

export interface PrefabMeshSpec {
  geometry: PrefabGeometryKind;
  size?: number;
  dimensions?: readonly [number, number, number];
  radius?: number;
  height?: number;
  bevel?: number;
  color?: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  sheen?: number;
  anisotropy?: number;
  emissive?: number;
  emissiveIntensity?: number;
}

export interface PrefabDefinition {
  readonly id: string;
  readonly baseId?: string;
  readonly name?: string;
  readonly position?: readonly [number, number, number];
  readonly rotationEuler?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
  readonly layers?: number;
  readonly visible?: boolean;
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  readonly mesh?: PrefabMeshSpec;
  readonly children?: readonly { prefabId: string; name?: string; position?: readonly [number, number, number] }[];
}

export interface PrefabOverrides {
  name?: string;
  position?: readonly [number, number, number];
  rotationEuler?: readonly [number, number, number];
  scale?: readonly [number, number, number];
  color?: number;
  visible?: boolean;
}

export class PrefabRegistry {
  private readonly definitions = new Map<string, PrefabDefinition>();

  register(definition: PrefabDefinition): this {
    if (!definition.id.trim()) throw new TypeError('Prefab id cannot be empty.');
    if (this.definitions.has(definition.id)) {
      throw new Error(`Prefab "${definition.id}" is already registered.`);
    }
    this.definitions.set(definition.id, { ...definition });
    return this;
  }

  has(id: string): boolean {
    return this.definitions.has(id);
  }

  resolve(id: string, stack: string[] = []): PrefabDefinition {
    if (stack.includes(id)) {
      throw new Error(`Circular prefab inheritance detected: ${[...stack, id].join(' -> ')}`);
    }
    const def = this.definitions.get(id);
    if (!def) throw new Error(`Unknown prefab "${id}".`);
    if (!def.baseId) return def;

    const parent = this.resolve(def.baseId, [...stack, id]);
    const children = def.children ?? parent.children;
    return {
      ...parent,
      ...def,
      ...(parent.mesh || def.mesh
        ? { mesh: { ...(parent.mesh ?? { geometry: 'box' }), ...(def.mesh ?? {}) } }
        : {}),
      ...(children ? { children } : {}),
    };
  }

  instantiate(id: string, overrides: PrefabOverrides = {}, childStack: string[] = []): SceneNode {
    if (childStack.includes(id)) {
      throw new Error(`Circular nested prefab reference detected: ${[...childStack, id].join(' -> ')}`);
    }
    const resolved = this.resolve(id);

    let node: SceneNode;
    if (resolved.mesh) {
      const geometry = buildPrefabGeometry(resolved.mesh);
      const usePhysical =
        resolved.mesh.clearcoat !== undefined ||
        resolved.mesh.sheen !== undefined ||
        resolved.mesh.anisotropy !== undefined ||
        resolved.mesh.emissive !== undefined;

      const baseOpts = {
        color: overrides.color ?? resolved.mesh.color ?? 0xffffff,
        roughness: resolved.mesh.roughness ?? 0.5,
        metalness: resolved.mesh.metalness ?? 0,
      };
      const material = usePhysical
        ? new MeshPhysicalMaterial({
            ...baseOpts,
            ...(resolved.mesh.clearcoat !== undefined ? { clearcoat: resolved.mesh.clearcoat } : {}),
            ...(resolved.mesh.sheen !== undefined ? { sheen: resolved.mesh.sheen } : {}),
            ...(resolved.mesh.anisotropy !== undefined ? { anisotropy: resolved.mesh.anisotropy } : {}),
            ...(resolved.mesh.emissive !== undefined ? { emissive: resolved.mesh.emissive } : {}),
            ...(resolved.mesh.emissiveIntensity !== undefined
              ? { emissiveIntensity: resolved.mesh.emissiveIntensity }
              : {}),
          })
        : new MeshStandardMaterial(baseOpts);

      const mesh = new Mesh(geometry, material);
      mesh.castShadow = resolved.castShadow ?? true;
      mesh.receiveShadow = resolved.receiveShadow ?? true;
      node = mesh;
    } else {
      node = new Group();
    }

    node.name = overrides.name ?? resolved.name ?? resolved.id;
    node.visible = overrides.visible ?? resolved.visible ?? true;
    node.layers = resolved.layers ?? 1;

    const pos = overrides.position ?? resolved.position;
    if (pos) node.position.set(pos[0], pos[1], pos[2]);

    const rotEuler = overrides.rotationEuler ?? resolved.rotationEuler;
    if (rotEuler) node.rotation.setFromEuler(new Euler(rotEuler[0], rotEuler[1], rotEuler[2]));

    const scl = overrides.scale ?? resolved.scale;
    if (scl) node.scale.set(scl[0], scl[1], scl[2]);

    for (const childRef of resolved.children ?? []) {
      const child = this.instantiate(
        childRef.prefabId,
        {
          ...(childRef.name ? { name: childRef.name } : {}),
          ...(childRef.position ? { position: childRef.position } : {}),
        },
        [...childStack, id],
      );
      node.add(child);
    }

    node.updateWorldMatrix();
    return node;
  }
}

function buildPrefabGeometry(spec: PrefabMeshSpec): BufferGeometry {
  const size = spec.size ?? 1;
  const dims = spec.dimensions;
  const w = dims ? dims[0] : size;
  const h = dims ? dims[1] : (spec.height ?? size);
  const d = dims ? dims[2] : size;
  const r = spec.radius ?? size * 0.5;

  switch (spec.geometry) {
    case 'sphere':
      return new SphereGeometry(r, 20, 14);
    case 'cylinder':
      return new CylinderGeometry(r, r, h, 20, 1);
    case 'capsule':
      return new CapsuleGeometry(r, Math.max(0.05, h - r * 2), 6, 16);
    case 'chamfered-box':
      return createChamferedBoxGeometry(w, h, d, spec.bevel ?? Math.min(w, h, d) * 0.08);
    default:
      return new BoxGeometry(w, h, d);
  }
}

export const DEFAULT_GAME_PREFABS: readonly PrefabDefinition[] = [
  {
    id: 'tactical-crate',
    name: 'TacticalCrate',
    mesh: {
      geometry: 'chamfered-box',
      dimensions: [1.1, 0.85, 0.9],
      bevel: 0.04,
      color: 0x3b4d3e,
      roughness: 0.65,
      metalness: 0.2,
    },
  },
  {
    id: 'armored-barrier',
    name: 'ArmoredBarrier',
    mesh: {
      geometry: 'chamfered-box',
      dimensions: [2.6, 1.15, 0.52],
      bevel: 0.06,
      color: 0x626b75,
      roughness: 0.78,
      metalness: 0.12,
    },
  },
  {
    id: 'street-bollard',
    name: 'StreetBollard',
    mesh: {
      geometry: 'cylinder',
      radius: 0.12,
      height: 0.95,
      color: 0x384152,
      roughness: 0.35,
      metalness: 0.85,
      anisotropy: 0.35,
    },
  },
  {
    id: 'beacon-pylon',
    name: 'BeaconPylon',
    mesh: {
      geometry: 'capsule',
      radius: 0.18,
      height: 1.4,
      color: 0xf97316,
      roughness: 0.25,
      emissive: 0xff6b00,
      emissiveIntensity: 1.6,
    },
  },
];

/**
 * Creates a `PrefabRegistry` pre-populated with reusable chamfered props, barriers, bollards, and beacons.
 */
export function createDefaultGamePrefabRegistry(): PrefabRegistry {
  const registry = new PrefabRegistry();
  for (const def of DEFAULT_GAME_PREFABS) {
    registry.register(def);
  }
  return registry;
}
