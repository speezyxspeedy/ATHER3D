import {
  BoxGeometry,
  PlaneGeometry,
  createChamferedBoxGeometry,
  createJerseyBarrierGeometry,
} from '@aether3d/geometry';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Euler } from '@aether3d/math';
import { Group, Mesh } from '@aether3d/scene';
import { generatePbrMaterialMaps, type GeneratedPbrMaterialMaps } from '@aether3d/textures';
import { createStreetLampRig } from './VolumetricLights.js';

export type CityArchitecturalStyle = 'modern_skyscrapers' | 'residential_midrise' | 'industrial_district';

export interface CityBlockOptions {
  readonly blocksX?: number;
  readonly blocksZ?: number;
  readonly blockSize?: number;
  readonly streetWidth?: number;
  readonly style?: CityArchitecturalStyle;
  readonly damageRatio?: number; // [0..1]
  readonly seed?: number;
  readonly includeStreetLamps?: boolean;
}

export interface CityColliderBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly maxY: number;
}

export interface GeneratedCityDistrict {
  readonly root: Group;
  readonly colliders: readonly CityColliderBounds[];
  readonly buildingCount: number;
  readonly lampCount: number;
  dispose(): void;
}

function lcgNext(state: { v: number }): number {
  state.v = (Math.imul(state.v, 1664525) + 1013904223) >>> 0;
  return state.v / 4294967296;
}

/**
 * Generates multi-block procedural cities with asphalt road grids, sidewalks,
 * style-calibrated buildings, balconies, rooftop HVAC units, barricades, signs, and streetlamps.
 */
export function generateCityDistrict(options: CityBlockOptions = {}): GeneratedCityDistrict {
  const blocksX = Math.max(1, Math.min(6, Math.round(options.blocksX ?? 3)));
  const blocksZ = Math.max(1, Math.min(6, Math.round(options.blocksZ ?? 3)));
  const blockSize = Math.max(14, options.blockSize ?? 22);
  const streetWidth = Math.max(6, options.streetWidth ?? 8);
  const style: CityArchitecturalStyle = options.style ?? 'modern_skyscrapers';
  const damageRatio = Math.max(0, Math.min(1, options.damageRatio ?? 0));
  const rng = { v: ((options.seed ?? 411) >>> 0) || 1 };

  const root = new Group();
  root.name = `CityDistrict_${style}`;
  const colliders: CityColliderBounds[] = [];
  const geometries: BoxGeometry[] = [];
  const pbrSets: GeneratedPbrMaterialMaps[] = [];
  const materials: MeshStandardMaterial[] = [];

  const asphaltMaps = generatePbrMaterialMaps('asphalt', 256, 11);
  const concreteMaps = generatePbrMaterialMaps('concrete', 256, 23);
  const brickMaps = generatePbrMaterialMaps('brick', 256, 37);
  pbrSets.push(asphaltMaps, concreteMaps, brickMaps);

  const stride = blockSize + streetWidth;
  const totalW = blocksX * stride + streetWidth;
  const totalD = blocksZ * stride + streetWidth;

  const roadGeo = new PlaneGeometry(totalW, totalD, 8, 8);
  roadGeo.computeTangents();
  const roadMat = new MeshPhysicalMaterial({
    color: 0x262b33,
    map: asphaltMaps.albedo,
    normalMap: asphaltMaps.normal,
    metallicRoughnessMap: asphaltMaps.metallicRoughness,
    roughness: 0.48,
    metalness: 0.05,
    clearcoat: 0.35,
  });
  materials.push(roadMat);
  const roadMesh = new Mesh(roadGeo, roadMat);
  roadMesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  roadMesh.receiveShadow = true;
  root.add(roadMesh);

  const concreteMat = new MeshStandardMaterial({
    color: 0xadb4be,
    map: concreteMaps.albedo,
    normalMap: concreteMaps.normal,
    roughness: 0.82,
    metalness: 0.04,
  });
  const glassMat = new MeshPhysicalMaterial({
    color: 0x5c84ad,
    roughness: 0.08,
    metalness: 0.35,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
  });
  const brickMat = new MeshStandardMaterial({
    color: 0xa66953,
    map: brickMaps.albedo,
    normalMap: brickMaps.normal,
    roughness: 0.84,
    metalness: 0.02,
  });
  const signMat = new MeshPhysicalMaterial({
    color: 0xffb347,
    emissive: 0xff942e,
    emissiveIntensity: 1.5,
    roughness: 0.35,
  });
  materials.push(concreteMat, glassMat, brickMat, signMat);

  const sidewalkGeo = createChamferedBoxGeometry(blockSize, 0.22, blockSize, 0.06);
  sidewalkGeo.computeTangents();
  const hvacGeo = createChamferedBoxGeometry(1.8, 0.95, 1.5, 0.04);
  const barrierGeo = createJerseyBarrierGeometry({ length: 2.6, height: 0.85 });
  const signGeo = new BoxGeometry(1.8, 0.65, 0.14);
  geometries.push(sidewalkGeo, hvacGeo, barrierGeo, signGeo);

  let buildingCount = 0;
  let lampCount = 0;
  const halfSpanX = (blocksX - 1) * stride * 0.5;
  const halfSpanZ = (blocksZ - 1) * stride * 0.5;

  for (let bz = 0; bz < blocksZ; bz++) {
    for (let bx = 0; bx < blocksX; bx++) {
      const cx = bx * stride - halfSpanX;
      const cz = bz * stride - halfSpanZ;

      const pad = new Mesh(sidewalkGeo, concreteMat);
      pad.position.set(cx, 0.11, cz);
      pad.receiveShadow = true;
      root.add(pad);

      // Place 2 coherent buildings per block lot
      for (const lotIdx of [-1, 1] as const) {
        const bw = blockSize * 0.42;
        const bd = blockSize * 0.72;
        const lx = cx + lotIdx * (blockSize * 0.25);
        const lz = cz;
        const randH = lcgNext(rng);
        const floors =
          style === 'modern_skyscrapers'
            ? Math.round(6 + randH * 10)
            : style === 'residential_midrise'
              ? Math.round(2 + randH * 3)
              : Math.round(1 + randH * 2);
        const bh = Math.max(3.6, floors * 3.2 * (1 - damageRatio * 0.25 * lcgNext(rng)));

        const bodyGeo = createChamferedBoxGeometry(bw, bh, bd, 0.08);
        bodyGeo.computeTangents();
        geometries.push(bodyGeo);
        const wallMat =
          style === 'residential_midrise' ? brickMat : concreteMat;
        const bMesh = new Mesh(bodyGeo, wallMat);
        bMesh.position.set(lx, 0.22 + bh * 0.5, lz);
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        root.add(bMesh);

        // Glazed curtain-wall inset sleeve
        if (bh > 4.5) {
          const glassGeo = new BoxGeometry(bw * 0.86, bh * 0.82, bd + 0.08);
          geometries.push(glassGeo);
          const gMesh = new Mesh(glassGeo, glassMat);
          gMesh.position.set(lx, 0.22 + bh * 0.52, lz);
          root.add(gMesh);
        }

        // Rooftop HVAC unit
        const hvac = new Mesh(hvacGeo, concreteMat);
        hvac.position.set(lx - bw * 0.15, 0.22 + bh + 0.47, lz);
        hvac.castShadow = true;
        root.add(hvac);

        // Glowing shopfront sign near street edge
        const sign = new Mesh(signGeo, signMat);
        sign.position.set(lx, 2.75, lz + bd * 0.5 + 0.14);
        root.add(sign);

        colliders.push({
          minX: lx - bw * 0.5,
          maxX: lx + bw * 0.5,
          minZ: lz - bd * 0.5,
          maxZ: lz + bd * 0.5,
          maxY: 0.22 + bh,
        });
        buildingCount++;
      }

      if (damageRatio > 0.2) {
        const barrier = new Mesh(barrierGeo, concreteMat);
        barrier.position.set(cx, 0.42, cz + blockSize * 0.5 + streetWidth * 0.25);
        barrier.castShadow = true;
        root.add(barrier);
      }

      if ((options.includeStreetLamps ?? true) && lampCount < 4) {
        const lamp = createStreetLampRig({
          position: [cx + blockSize * 0.5 + 0.4, 0, cz + blockSize * 0.5 + 0.4],
          color: 0xffb35c,
          intensity: 14,
          range: 20,
        });
        root.add(lamp.root);
        lampCount++;
      }
    }
  }

  return {
    root,
    colliders,
    buildingCount,
    lampCount,
    dispose() {
      roadGeo.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const p of pbrSets) p.dispose();
    },
  };
}
