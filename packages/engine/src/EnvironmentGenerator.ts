import {
  BoxGeometry,
  CylinderGeometry,
  PlaneGeometry,
  createBoulderGeometry,
  createChamferedBoxGeometry,
  createJerseyBarrierGeometry,
  createOrganicFoliageClusterGeometry,
  createOrganicTrunkGeometry,
} from '@aether3d/geometry';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Euler, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { Group, InstancedMesh, LODGroup, Mesh, Scene } from '@aether3d/scene';
import {
  DataTexture,
  blendSurfaceTextureLayers,
  generatePbrMaterialMaps,
  type GeneratedPbrMaterialMaps,
} from '@aether3d/textures';

class LcgRandom {
  private state: number;
  constructor(seed: number) {
    this.state = (seed >>> 0) || 1;
  }
  next(): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return this.state / 4294967296;
  }
}

export type EnvironmentBiomePreset = 'urban_district' | 'industrial_yard' | 'natural_highlands';

export interface ProceduralEnvironmentOptions {
  readonly preset: EnvironmentBiomePreset;
  readonly seed?: number;
  readonly radius?: number;
  readonly density?: number; // [0.4..1.5]
  readonly includeStreetProps?: boolean;
  readonly includeFoliage?: boolean;
}

export interface ProceduralEnvironmentHandle {
  readonly root: Group;
  readonly lodGroups: readonly LODGroup[];
  readonly colliderBoxes: readonly { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }[];
  dispose(): void;
}

function createProceduralCurtainFacade(seed: number): {
  albedo: DataTexture;
  normal: DataTexture;
  mr: DataTexture;
} {
  const size = 256;
  const rng = new LcgRandom(seed);
  const alb = new Uint8Array(size * size * 4);
  const mr = new Uint8Array(size * size * 4);
  const hgt = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const gy = (y % 32) / 32;
    for (let x = 0; x < size; x++) {
      const gx = (x % 32) / 32;
      const idx = (y * size + x) * 4;
      const mullion = gx < 0.14 || gx > 0.86 || gy < 0.18 || gy > 0.86;
      const cellLit = ((Math.floor(x / 32) * 37 + Math.floor(y / 32) * 19 + seed) % 7) === 0;
      const grain = (rng.next() - 0.5) * 10;

      let r = 82;
      let g = 92;
      let b = 104;
      let rough = 215;
      let metal = 24;
      let h = 210;

      if (!mullion) {
        if (cellLit) {
          r = 228;
          g = 198;
          b = 140;
          rough = 55;
          metal = 40;
          h = 120;
        } else {
          r = 46;
          g = 68;
          b = 92;
          rough = 34;
          metal = 95;
          h = 110;
        }
      }

      alb[idx] = Math.max(0, Math.min(255, Math.round(r + grain)));
      alb[idx + 1] = Math.max(0, Math.min(255, Math.round(g + grain)));
      alb[idx + 2] = Math.max(0, Math.min(255, Math.round(b + grain)));
      alb[idx + 3] = 255;

      mr[idx] = 255;
      mr[idx + 1] = rough;
      mr[idx + 2] = metal;
      mr[idx + 3] = 255;

      hgt[idx] = h;
      hgt[idx + 1] = h;
      hgt[idx + 2] = h;
      hgt[idx + 3] = 255;
    }
  }

  const albedo = new DataTexture(size, size, alb, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true, anisotropy: 8 });
  const metallicRoughness = new DataTexture(size, size, mr, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
  const heightTex = new DataTexture(size, size, hgt, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });

  // Central difference normal from spandrel/pane height
  const normPx = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      const dx = (hgt[(y * size + xp) * 4]! - hgt[(y * size + xm) * 4]!) / 255;
      const dy = (hgt[(yp * size + x) * 4]! - hgt[(ym * size + x) * 4]!) / 255;
      const len = Math.hypot(-dx * 2, -dy * 2, 1) || 1;
      const i4 = (y * size + x) * 4;
      normPx[i4] = Math.round(((-dx * 2) / len * 0.5 + 0.5) * 255);
      normPx[i4 + 1] = Math.round(((-dy * 2) / len * 0.5 + 0.5) * 255);
      normPx[i4 + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      normPx[i4 + 3] = 255;
    }
  }
  heightTex.dispose();

  return {
    albedo,
    normal: new DataTexture(size, size, normPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true }),
    mr: metallicRoughness,
  };
}

/**
 * Reusable procedural world environment builder generating coherent cities, industrial complexes,
 * or triplanar rocky highlands with LODGroups, GPU-instanced trees/clutter, and collision volumes.
 */
export function generateProceduralEnvironment(
  scene: Scene,
  options: ProceduralEnvironmentOptions,
): ProceduralEnvironmentHandle {
  const rng = new LcgRandom(options.seed ?? 2026);
  const radius = Math.max(30, options.radius ?? 75);
  const density = Math.max(0.4, Math.min(1.5, options.density ?? 1.0));
  const includeStreetProps = options.includeStreetProps ?? true;
  const includeFoliage = options.includeFoliage ?? true;

  const root = new Group();
  root.name = `Env_${options.preset}`;
  const lodGroups: LODGroup[] = [];
  const colliderBoxes: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }> = [];
  const mapBundles: GeneratedPbrMaterialMaps[] = [];
  const disposableGeo: Array<{ dispose(): void }> = [];
  const disposableMat: Array<{ dispose(): void }> = [];
  const disposableTex: Array<{ dispose(): void }> = [];

  const trackGeo = <T extends { dispose(): void }>(g: T): T => { disposableGeo.push(g); return g; };
  const trackMat = <T extends { dispose(): void }>(m: T): T => { disposableMat.push(m); return m; };
  const trackMaps = (id: Parameters<typeof generatePbrMaterialMaps>[0], size: number, s: number): GeneratedPbrMaterialMaps => {
    const b = generatePbrMaterialMaps(id, size, s);
    mapBundles.push(b);
    return b;
  };

  const asphaltMaps = trackMaps('asphalt', 256, 101);
  const concreteMaps = trackMaps('concrete', 256, 102);
  const brickMaps = trackMaps('brick', 256, 103);
  const graniteMaps = trackMaps('granite', 256, 104);
  const mossMaps = trackMaps('moss', 256, 105);
  const mossyRock = blendSurfaceTextureLayers(graniteMaps, mossMaps, { mode: 'moss', amount: 0.42, seed: 106 });
  mapBundles.push(mossyRock);
  const microDetail = trackMaps('gravel', 128, 107);
  const facade = createProceduralCurtainFacade(options.seed ?? 2026);
  disposableTex.push(facade.albedo, facade.normal, facade.mr);

  const groundMat = trackMat(
    new MeshStandardMaterial({
      color: options.preset === 'natural_highlands' ? 0x768566 : 0x8e969f,
      map: options.preset === 'natural_highlands' ? mossyRock.albedo : asphaltMaps.albedo,
      normalMap: options.preset === 'natural_highlands' ? mossyRock.normal : asphaltMaps.normal,
      detailNormalMap: microDetail.normal,
      detailNormalScale: 12,
      detailNormalStrength: 0.65,
      metallicRoughnessMap: options.preset === 'natural_highlands' ? mossyRock.metallicRoughness : asphaltMaps.metallicRoughness,
      aoMap: options.preset === 'natural_highlands' ? mossyRock.ao : asphaltMaps.ao,
      triplanar: options.preset === 'natural_highlands',
      triplanarScale: 0.16,
      roughness: 0.86,
      metalness: 0.04,
      specularIntensity: 0.9,
    }),
  );

  const groundGeo = trackGeo(new PlaneGeometry(radius * 3.2, radius * 3.2, 24, 24));
  const gUv = groundGeo.getAttribute('uv');
  if (gUv) {
    for (let i = 0; i < gUv.array.length; i++) gUv.array[i] = (gUv.array[i] ?? 0) * 18;
    groundGeo.setAttribute('uv', gUv);
  }
  groundGeo.computeTangents();
  const groundMesh = new Mesh(groundGeo, groundMat);
  groundMesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  groundMesh.receiveShadow = true;
  root.add(groundMesh);

  if (options.preset === 'urban_district' || options.preset === 'industrial_yard') {
    const roadMat = trackMat(
      new MeshStandardMaterial({
        color: 0x5d6570,
        map: asphaltMaps.albedo,
        normalMap: asphaltMaps.normal,
        detailNormalMap: microDetail.normal,
        detailNormalScale: 14,
        detailNormalStrength: 0.72,
        metallicRoughnessMap: asphaltMaps.metallicRoughness,
        roughness: 0.72,
        metalness: 0.06,
      }),
    );
    const curbMat = trackMat(
      new MeshStandardMaterial({
        color: 0xc2c8cf,
        map: concreteMaps.albedo,
        normalMap: concreteMaps.normal,
        detailNormalMap: microDetail.normal,
        detailNormalScale: 8,
        detailNormalStrength: 0.5,
        metallicRoughnessMap: concreteMaps.metallicRoughness,
        roughness: 0.86,
      }),
    );
    const roadA = new Mesh(trackGeo(new BoxGeometry(11, 0.06, radius * 2.4)), roadMat);
    roadA.position.set(0, 0.03, 0);
    roadA.receiveShadow = true;
    const roadB = new Mesh(trackGeo(new BoxGeometry(radius * 2.4, 0.06, 11)), roadMat);
    roadB.position.set(0, 0.035, 0);
    roadB.receiveShadow = true;
    root.add(roadA, roadB);

    const towerMat = trackMat(
      new MeshStandardMaterial({
        color: 0xd4dde7,
        map: facade.albedo,
        normalMap: facade.normal,
        metallicRoughnessMap: facade.mr,
        roughness: 0.7,
        metalness: 0.38,
      }),
    );
    const brickMat = trackMat(
      new MeshStandardMaterial({
        color: 0xc4aba0,
        map: brickMaps.albedo,
        normalMap: brickMaps.normal,
        metallicRoughnessMap: brickMaps.metallicRoughness,
        roughness: 0.84,
      }),
    );
    const accentMetalMat = trackMat(
      new MeshPhysicalMaterial({
        color: 0x3b4858,
        roughness: 0.34,
        metalness: 0.82,
        clearcoat: 0.25,
      }),
    );
    const lampGlowMat = trackMat(
      new MeshPhysicalMaterial({
        color: 0xfff3d4,
        emissive: 0xffd28a,
        emissiveIntensity: 1.9,
        roughness: 0.15,
      }),
    );

    const lowTowerGeo = trackGeo(new BoxGeometry(1, 1, 1));
    const buildingCount = Math.round((options.preset === 'urban_district' ? 16 : 10) * density);

    for (let i = 0; i < buildingCount; i++) {
      const quadAngle = ((i + 0.5) / buildingCount) * Math.PI * 2 + (rng.next() - 0.5) * 0.22;
      const dist = radius * (0.48 + rng.next() * 0.42);
      const bx = Math.cos(quadAngle) * dist;
      const bz = Math.sin(quadAngle) * dist;
      // Keep intersection roads open
      if (Math.abs(bx) < 11.5 || Math.abs(bz) < 11.5) continue;

      const bw = 7.5 + rng.next() * 6.5;
      const bd = 7.5 + rng.next() * 6.5;
      const bh = options.preset === 'urban_district' ? 14 + rng.next() * 24 : 7.5 + rng.next() * 6.5;

      const lodGroup = new LODGroup();
      lodGroup.position.set(bx, 0, bz);

      // Detailed LOD0 building with podium, main setback tower, rooftop HVAC
      const hiRoot = new Group();
      const podium = new Mesh(trackGeo(createChamferedBoxGeometry(bw * 1.12, 3.6, bd * 1.12, 0.14, 0.25, 0.25)), brickMat);
      podium.position.set(0, 1.8, 0);
      podium.castShadow = true;
      podium.receiveShadow = true;

      const mainGeo = trackGeo(createChamferedBoxGeometry(bw, bh, bd, 0.12, 0.12, 0.12));
      const mainBody = new Mesh(mainGeo, towerMat);
      mainBody.position.set(0, 3.6 + bh * 0.5, 0);
      mainBody.castShadow = true;
      mainBody.receiveShadow = true;

      const crown = new Mesh(trackGeo(createChamferedBoxGeometry(bw * 0.68, 2.4, bd * 0.68, 0.08, 0.2, 0.2)), curbMat);
      crown.position.set(0, 3.6 + bh + 1.2, 0);
      crown.castShadow = true;

      const antenna = new Mesh(trackGeo(new CylinderGeometry(0.08, 0.18, 4.8, 6)), accentMetalMat);
      antenna.position.set(bw * 0.18, 3.6 + bh + 4.4, -bd * 0.16);
      hiRoot.add(podium, mainBody, crown, antenna);

      // Simplified distant LOD1 proxy box
      const loProxy = new Mesh(lowTowerGeo, towerMat);
      loProxy.scale.set(bw, bh + 3.6, bd);
      loProxy.position.set(0, (bh + 3.6) * 0.5, 0);
      loProxy.castShadow = true;

      lodGroup.addLevel(hiRoot, 0);
      lodGroup.addLevel(loProxy, 72);
      root.add(lodGroup);
      lodGroups.push(lodGroup);

      colliderBoxes.push({
        minX: bx - bw * 0.56,
        maxX: bx + bw * 0.56,
        minZ: bz - bd * 0.56,
        maxZ: bz + bd * 0.56,
        maxY: bh + 3.6,
      });
    }

    if (includeStreetProps) {
      const poleGeo = trackGeo(new CylinderGeometry(0.09, 0.13, 5.4, 8));
      const armGeo = trackGeo(new BoxGeometry(1.4, 0.1, 0.14));
      const bulbGeo = trackGeo(new BoxGeometry(0.55, 0.1, 0.24));
      const barrierGeo = trackGeo(createJerseyBarrierGeometry({ length: 2.8, height: 1.05 }));

      for (let z = -Math.floor(radius * 0.75); z <= Math.floor(radius * 0.75); z += 18) {
        if (Math.abs(z) < 8) continue;
        for (const side of [-1, 1]) {
          const lx = side * 6.4;
          const pole = new Mesh(poleGeo, accentMetalMat);
          pole.position.set(lx, 2.7, z);
          pole.castShadow = true;
          const arm = new Mesh(armGeo, accentMetalMat);
          arm.position.set(lx - side * 0.6, 5.35, z);
          const bulb = new Mesh(bulbGeo, lampGlowMat);
          bulb.position.set(lx - side * 1.15, 5.26, z);
          root.add(pole, arm, bulb);
        }
      }

      for (let i = 0; i < 6; i++) {
        const jMesh = new Mesh(barrierGeo, curbMat);
        const px = (i % 2 === 0 ? -1 : 1) * (8 + (i % 3) * 2.5);
        const pz = (i - 2.5) * 9;
        jMesh.position.set(px, 0.52, pz);
        jMesh.setRotationFromEuler(new Euler(0, (i % 2) * 0.25, 0));
        jMesh.castShadow = true;
        jMesh.receiveShadow = true;
        root.add(jMesh);
      }
    }
  }

  // Natural cliffs/boulders with Triplanar stone + GPU-instanced forest trees
  const boulderMat = trackMat(
    new MeshStandardMaterial({
      color: 0x9aa3ab,
      map: mossyRock.albedo,
      normalMap: mossyRock.normal,
      detailNormalMap: microDetail.normal,
      detailNormalScale: 8,
      detailNormalStrength: 0.68,
      metallicRoughnessMap: mossyRock.metallicRoughness,
      aoMap: mossyRock.ao,
      triplanar: true,
      triplanarScale: 0.34,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );

  const rockCount = Math.round((options.preset === 'natural_highlands' ? 28 : 10) * density);
  for (let i = 0; i < rockCount; i++) {
    const ang = rng.next() * Math.PI * 2;
    const d = 14 + rng.next() * (radius * 0.85 - 14);
    const rx = Math.cos(ang) * d;
    const rz = Math.sin(ang) * d;
    if (options.preset !== 'natural_highlands' && (Math.abs(rx) < 9 || Math.abs(rz) < 9)) continue;

    const scale = options.preset === 'natural_highlands' ? 1.8 + rng.next() * 3.8 : 0.9 + rng.next() * 1.4;
    const hiGeo = trackGeo(createBoulderGeometry({ radius: scale, subdivisions: 2, seed: 400 + i }));
    const loGeo = trackGeo(createBoulderGeometry({ radius: scale, subdivisions: 1, seed: 400 + i }));
    const lod = new LODGroup();
    lod.position.set(rx, scale * 0.35, rz);
    const hiM = new Mesh(hiGeo, boulderMat);
    hiM.castShadow = true;
    hiM.receiveShadow = true;
    const loM = new Mesh(loGeo, boulderMat);
    loM.castShadow = true;
    loM.receiveShadow = true;
    lod.addLevel(hiM, 0);
    lod.addLevel(loM, 42);
    root.add(lod);
    lodGroups.push(lod);
    colliderBoxes.push({ minX: rx - scale * 0.8, maxX: rx + scale * 0.8, minZ: rz - scale * 0.8, maxZ: rz + scale * 0.8, maxY: scale * 1.2 });
  }

  if (includeFoliage) {
    const treeCount = Math.round((options.preset === 'natural_highlands' ? 42 : 16) * density);
    const barkMaps = trackMaps('bark', 128, 303);
    const trunkMat = trackMat(
      new MeshStandardMaterial({
        color: 0x8f745a,
        map: barkMaps.albedo,
        normalMap: barkMaps.normal,
        roughness: 0.92,
      }),
    );
    const canopyMat = trackMat(
      new MeshPhysicalMaterial({
        color: 0x679c4c,
        roughness: 0.66,
        subsurface: 0.65,
        subsurfaceColor: 0x9cd856,
        sheen: 0.25,
        sheenColor: 0xcbe89c,
      }),
    );

    const trunkGeo = trackGeo(createOrganicTrunkGeometry({ height: 3.4, baseRadius: 0.28, topRadius: 0.14 }));
    const canopyGeo = trackGeo(createOrganicFoliageClusterGeometry({ radius: 1.9, seed: 77 }));
    const trunkInst = new InstancedMesh(trunkGeo, trunkMat, treeCount);
    const canopyInst = new InstancedMesh(canopyGeo, canopyMat, treeCount);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    const m = new Matrix4();
    const pos = new Vector3();
    const q = new Quaternion();
    const scl = new Vector3();
    let placed = 0;

    for (let attempt = 0; attempt < treeCount * 3 && placed < treeCount; attempt++) {
      const ang = rng.next() * Math.PI * 2;
      const dist = 12 + rng.next() * (radius * 0.85 - 12);
      const tx = Math.cos(ang) * dist;
      const tz = Math.sin(ang) * dist;
      if (options.preset !== 'natural_highlands' && (Math.abs(tx) < 10.5 || Math.abs(tz) < 10.5)) continue;

      const s = 0.78 + rng.next() * 0.62;
      q.setFromAxisAngle(new Vector3(0, 1, 0), rng.next() * Math.PI * 2);
      scl.set(s, s, s);
      pos.set(tx, 1.7 * s, tz);
      m.compose(pos, q, scl);
      trunkInst.setMatrixAt(placed, m);

      pos.set(tx, 3.6 * s, tz);
      m.compose(pos, q, scl);
      canopyInst.setMatrixAt(placed, m);
      placed++;
    }
    trunkInst.count = placed;
    canopyInst.count = placed;
    trunkInst.markInstancesDirty();
    canopyInst.markInstancesDirty();
    root.add(trunkInst, canopyInst);
  }

  scene.add(root);
  return {
    root,
    lodGroups,
    colliderBoxes,
    dispose() {
      scene.remove(root);
      for (const b of mapBundles) b.dispose();
      for (const t of disposableTex) t.dispose();
      for (const g of disposableGeo) g.dispose();
      for (const m of disposableMat) m.dispose();
    },
  };
}
