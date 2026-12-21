import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  LODGroup,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  SceneNode,
  Vector3,
  createBoulderGeometry,
  createFlutedBarrelGeometry,
  createHescoBastionGeometry,
  createJerseyBarrierGeometry,
  createOrganicFoliageClusterGeometry,
  createOrganicTrunkGeometry,
} from '@aether3d/engine';
import {
  createBarricadeTrussGeometry,
  createDetailedDoorFrameAssemblyGeometry,
  createElectricalControlPanelGeometry,
  createIndustrialValveUnitGeometry,
  createModularBuildingWallGeometry,
  createPerforatedGrilleGeometry,
  createPipeRunWithFlangesGeometry,
  createRivetedSeamStripGeometry,
  createStaircaseGeometry,
  createStratifiedRockGeometry,
} from '@aether3d/modeling';
import { NavGrid } from '@aether3d/navigation';
import { Heightmap, Noise2D, TerrainChunk } from '@aether3d/terrain';
import {
  BIOME_GRASS_PRESETS,
  createGrassField,
  updateGrassFieldWind,
  type GrassFieldInstanceData,
} from '@aether3d/vegetation';
import {
  DEFAULT_CUSTOMIZATION,
  buildDetailedVehicle,
  computeEffectiveVehicleSpec,
  type DetailedVehicleRig,
} from '@aether3d/vehicles';
import {
  createBeveledBox,
  createTiledBox,
  createTiledPlane,
  preparePbrGeometry,
  type TacticalMaterialPalette,
} from './materials.js';

export interface SolidCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export interface ExplosiveBarrel {
  id: number;
  mesh: Mesh;
  x: number;
  y: number;
  z: number;
  hp: number;
  exploded: boolean;
}

export interface TacticalArena {
  navGrid: NavGrid;
  colliders: SolidCollider[];
  worldRaycastMeshes: Mesh[];
  destructibleCrates: Mesh[];
  barrels: ExplosiveBarrel[];
  lodGroups: LODGroup[];
  spawnPoints: Vector3[];
  sniperPerches: Vector3[];
  groundHeightAt(x: number, z: number, footY: number): number;
  resolveHorizontal(pos: Vector3, footY: number, radius: number): void;
  findNearestWalkable(worldPos: Vector3): Vector3;
  update(elapsed: number, focusPos?: Vector3): void;
  dispose(): void;
}

function buildGrassSoilRegionsGeometry(regions: ReadonlyArray<readonly [number, number, number, number, number]>): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const [minX, maxX, minZ, maxZ, y] of regions) {
    const base = positions.length / 3;
    positions.push(
      minX, y, maxZ,
      maxX, y, maxZ,
      maxX, y, minZ,
      minX, y, minZ,
    );
    for (let i = 0; i < 4; i++) normals.push(0, 1, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function buildTacticalArena(
  scene: Scene,
  mats: TacticalMaterialPalette,
): TacticalArena {
  const disposables: Array<{ dispose(): void }> = [];
  const trackGeo = <T extends { dispose(): void }>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const colliders: SolidCollider[] = [];
  const worldRaycastMeshes: Mesh[] = [];
  const destructibleCrates: Mesh[] = [];
  const barrels: ExplosiveBarrel[] = [];
  const lodGroups: LODGroup[] = [];

  // 48x48 NavGrid covering x/z in [-28, 28] (~1.16m cells)
  const gridCells = 48;
  const gridOrigin = -28;
  const cellSize = 56 / gridCells;
  const navGrid = new NavGrid(gridCells, gridCells, {
    cellSize,
    originX: gridOrigin,
    originZ: gridOrigin,
  });

  const blockNavRect = (minX: number, maxX: number, minZ: number, maxZ: number, pad = 0.45): void => {
    const [gx0, gz0] = navGrid.worldToGrid(minX - pad, minZ - pad);
    const [gx1, gz1] = navGrid.worldToGrid(maxX + pad, maxZ + pad);
    for (let gz = gz0; gz <= gz1; gz++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        if (navGrid.inBounds(gx, gz)) {
          navGrid.setWalkable(gx, gz, false);
        }
      }
    }
  };

  const addSolidBox = (
    x: number,
    yCenter: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: MeshStandardMaterial,
    opts?: { rotY?: number; blockNav?: boolean; tileScale?: number; bevel?: number; raycast?: boolean },
  ): Mesh => {
    const scale = opts?.tileScale ?? 0.5;
    const bevel = opts?.bevel ?? Math.min(w, h, d) * 0.04;
    const geo = trackGeo(createBeveledBox(w, h, d, bevel, scale, scale));
    const mesh = new Mesh(geo, mat);
    mesh.position.set(x, yCenter, z);
    if (opts?.rotY) mesh.setRotationFromEuler(new Euler(0, opts.rotY, 0));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (opts?.raycast ?? true) {
      worldRaycastMeshes.push(mesh);
    }

    const rotY = Math.abs(opts?.rotY ?? 0);
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const effW = w * cos + d * sin;
    const effD = w * sin + d * cos;
    const box: SolidCollider = {
      minX: x - effW * 0.5,
      maxX: x + effW * 0.5,
      minY: yCenter - h * 0.5,
      maxY: yCenter + h * 0.5,
      minZ: z - effD * 0.5,
      maxZ: z + effD * 0.5,
    };
    colliders.push(box);
    if (opts?.blockNav ?? true) {
      blockNavRect(box.minX, box.maxX, box.minZ, box.maxZ);
    }
    return mesh;
  };

  // Courtyard Paved Apron (y = 0)
  const floorGeo = trackGeo(createTiledPlane(140, 140, 24, 24, 42, 42));
  const floorMesh = new Mesh(floorGeo, mats.asphalt);
  floorMesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);
  worldRaycastMeshes.push(floorMesh);

  // Central Beveled Concrete Tactical Helipad + Painted "H" Emblem + Road Markings
  const padMesh = new Mesh(trackGeo(createBeveledBox(18.4, 0.06, 18.4, 0.025, 5, 5)), mats.concrete);
  padMesh.position.set(0, 0.015, 0);
  padMesh.receiveShadow = true;
  scene.add(padMesh);
  worldRaycastMeshes.push(padMesh);

  const stripeA = new Mesh(trackGeo(createBeveledBox(14.8, 0.05, 0.36, 0.01, 4, 1)), mats.hazardYellow);
  stripeA.position.set(0, 0.026, 8.85);
  const stripeB = new Mesh(trackGeo(createBeveledBox(14.8, 0.05, 0.36, 0.01, 4, 1)), mats.hazardYellow);
  stripeB.position.set(0, 0.026, -8.85);
  const hBarL = new Mesh(trackGeo(createTiledBox(0.55, 0.05, 5.2)), mats.heliMarking);
  hBarL.position.set(-1.6, 0.024, 0);
  const hBarR = new Mesh(trackGeo(createTiledBox(0.55, 0.05, 5.2)), mats.heliMarking);
  hBarR.position.set(1.6, 0.024, 0);
  const hCross = new Mesh(trackGeo(createTiledBox(3.7, 0.05, 0.6)), mats.heliMarking);
  hCross.position.set(0, 0.024, 0);
  scene.add(stripeA, stripeB, hBarL, hBarR, hCross);

  // Weathered Courtyard Oil Stains & Specular Wet Rainwater Puddles
  const decalGeo = trackGeo(createTiledPlane(3.2, 2.8, 1, 1, 1, 1));
  for (const [dx, dz, rot, scl, wet] of [
    [9.1, 4.9, 0.4, 1.35, false],
    [-9.5, -5.2, 1.1, 0.95, false],
    [10.2, -9.8, -0.5, 0.9, false],
    [-2.5, 6.4, 0.2, 0.75, true],
    [3.8, -4.6, 1.4, 1.5, true],
    [-7.8, 13.8, -0.3, 1.65, true],
  ] as const) {
    const decal = new Mesh(decalGeo, wet ? mats.wetPuddle : mats.oilDecal);
    decal.position.set(dx, wet ? 0.036 : 0.032, dz);
    decal.setRotationFromEuler(new Euler(-Math.PI / 2, rot, 0));
    decal.scale.set(scl, scl, 1);
    decal.receiveShadow = true;
    scene.add(decal);
  }

  // Perimeter Concrete Compound Walls ([-30, +30]) with Beveled Coping & Brick Buttress Pillars
  const wallExtent = 30;
  const wallH = 4.6;
  addSolidBox(0, wallH * 0.5, -wallExtent, wallExtent * 2 + 2, wallH, 1.4, mats.concrete, { blockNav: false, tileScale: 0.55, bevel: 0.06 });
  addSolidBox(0, wallH * 0.5, wallExtent, wallExtent * 2 + 2, wallH, 1.4, mats.concrete, { blockNav: false, tileScale: 0.55, bevel: 0.06 });
  addSolidBox(-wallExtent, wallH * 0.5, 0, 1.4, wallH, wallExtent * 2, mats.concrete, { blockNav: false, tileScale: 0.55, bevel: 0.06 });
  addSolidBox(wallExtent, wallH * 0.5, 0, 1.4, wallH, wallExtent * 2, mats.concrete, { blockNav: false, tileScale: 0.55, bevel: 0.06 });

  // Chamfered Concrete Wall Coping Caps
  const capNS = trackGeo(createBeveledBox(wallExtent * 2 + 2.4, 0.34, 1.75, 0.06, 12, 1));
  const capEW = trackGeo(createBeveledBox(1.75, 0.34, wallExtent * 2 + 2.4, 0.06, 1, 12));
  for (const s of [-wallExtent, wallExtent]) {
    const cNS = new Mesh(capNS, mats.brick);
    cNS.position.set(0, wallH + 0.14, s);
    cNS.castShadow = true;
    cNS.receiveShadow = true;
    const cEW = new Mesh(capEW, mats.brick);
    cEW.position.set(s, wallH + 0.14, 0);
    cEW.castShadow = true;
    cEW.receiveShadow = true;
    scene.add(cNS, cEW);
  }

  const buttressGeo = trackGeo(createBeveledBox(1.9, wallH + 0.7, 1.9, 0.08, 1, 2));
  const buttressCapGeo = trackGeo(createBeveledBox(2.15, 0.24, 2.15, 0.05));
  for (let i = -24; i <= 24; i += 12) {
    for (const side of [-wallExtent + 0.5, wallExtent - 0.5]) {
      const p1 = new Mesh(buttressGeo, mats.brick);
      p1.position.set(i, (wallH + 0.7) * 0.5, side);
      p1.castShadow = true;
      p1.receiveShadow = true;
      const c1 = new Mesh(buttressCapGeo, mats.concrete);
      c1.position.set(i, wallH + 0.78, side);
      const p2 = new Mesh(buttressGeo, mats.brick);
      p2.position.set(side, (wallH + 0.7) * 0.5, i);
      p2.castShadow = true;
      p2.receiveShadow = true;
      const c2 = new Mesh(buttressCapGeo, mats.concrete);
      c2.position.set(side, wallH + 0.78, i);
      scene.add(p1, c1, p2, c2);
    }
  }

  // Compound Corner Security Floodlight Towers (visual towers paired with FPS lights)
  const mastGeo = trackGeo(new CylinderGeometry(0.14, 0.22, 9.5, 10));
  const lampHeadGeo = trackGeo(createBeveledBox(1.3, 0.42, 0.52, 0.06));
  const lampLensGeo = trackGeo(createBeveledBox(1.1, 0.24, 0.08, 0.02));
  for (const [mx, mz, yaw] of [
    [-26.5, -26.5, Math.PI * 0.25],
    [26.5, 26.5, -Math.PI * 0.75],
    [-26.5, 26.5, Math.PI * 0.75],
  ] as const) {
    const mast = new Mesh(mastGeo, mats.gunmetal);
    mast.position.set(mx, 4.75, mz);
    mast.castShadow = true;
    const headPivot = new SceneNode();
    headPivot.position.set(mx, 9.3, mz);
    headPivot.setRotationFromEuler(new Euler(-0.42, yaw, 0));
    const housing = new Mesh(lampHeadGeo, mats.polymer);
    const diffuser = new Mesh(lampLensGeo, mats.windowGlow);
    diffuser.position.set(0, -0.02, 0.26);
    headPivot.add(housing, diffuser);
    scene.add(mast, headPivot);
  }

  // Corrugated Military Shipping Containers (Beveled Frame + Corrugated Ribs + Cam-Lock Cargo Doors + ISO Blocks)
  const addShippingContainer = (
    x: number,
    z: number,
    lengthAlongZ: boolean,
    mat: MeshStandardMaterial,
  ): void => {
    const w = lengthAlongZ ? 2.5 : 6.4;
    const d = lengthAlongZ ? 6.4 : 2.5;
    const h = 2.75;
    addSolidBox(x, h * 0.5, z, w, h, d, mat, { tileScale: 0.75, bevel: 0.045 });

    // Raised corrugated ribs along both long faces
    const ribGeo = trackGeo(
      createBeveledBox(lengthAlongZ ? w + 0.1 : 0.14, h * 0.88, lengthAlongZ ? 0.14 : d + 0.1, 0.025),
    );
    for (let o = -2.7; o <= 2.71; o += 0.55) {
      const rib = new Mesh(ribGeo, mat);
      rib.position.set(lengthAlongZ ? x : x + o, h * 0.5, lengthAlongZ ? z + o : z);
      rib.castShadow = true;
      rib.receiveShadow = true;
      scene.add(rib);
    }

    // End cargo doors + stainless cam-lock rods
    const lockBarGeo = trackGeo(new CylinderGeometry(0.026, 0.026, h * 0.82, 8));
    for (const dir of [-1, 1] as const) {
      for (const offset of [-0.45, -0.18, 0.18, 0.45]) {
        const bar = new Mesh(lockBarGeo, mats.gunTitanium);
        bar.position.set(
          lengthAlongZ ? x + offset : x + dir * (w * 0.5 + 0.03),
          h * 0.5,
          lengthAlongZ ? z + dir * (d * 0.5 + 0.03) : z + offset,
        );
        scene.add(bar);
      }
    }

    // Yellow hazard ISO corner castings (top + bottom)
    const capGeo = trackGeo(createBeveledBox(0.24, 0.24, 0.24, 0.03));
    for (const cx of [-w * 0.48, w * 0.48]) {
      for (const cz of [-d * 0.48, d * 0.48]) {
        const topCap = new Mesh(capGeo, mats.hazardYellow);
        topCap.position.set(x + cx, h - 0.1, z + cz);
        scene.add(topCap);
      }
    }
  };

  addShippingContainer(-11.5, -5.0, true, mats.steelOlive);
  addShippingContainer(12.2, -9.5, true, mats.steelSlate);
  addShippingContainer(0.5, -18.5, false, mats.steelOlive);
  addShippingContainer(13.5, 11.5, false, mats.steelSlate);

  // Elevated Tactical Steel Catwalk + Walkable Ramp on West Flank (x in [-18.2, -13.8])
  const deckY = 2.8;
  const rampVisualLen = Math.hypot(8.0, deckY);
  const rampMesh = new Mesh(trackGeo(createBeveledBox(4.0, 0.24, rampVisualLen, 0.03, 2, 4)), mats.steelWalkway);
  rampMesh.position.set(-16.0, deckY * 0.5 - 0.12, 2.0);
  rampMesh.setRotationFromEuler(new Euler(Math.atan2(deckY, 8.0), 0, 0));
  rampMesh.castShadow = true;
  rampMesh.receiveShadow = true;
  scene.add(rampMesh);
  worldRaycastMeshes.push(rampMesh);

  const deckMesh = new Mesh(trackGeo(createBeveledBox(4.4, 0.26, 13.0, 0.035, 2, 6)), mats.steelWalkway);
  deckMesh.position.set(-16.0, deckY - 0.13, -8.5);
  deckMesh.castShadow = true;
  deckMesh.receiveShadow = true;
  scene.add(deckMesh);
  worldRaycastMeshes.push(deckMesh);

  // Longitudinal I-beam side stringers & cross-braces
  const stringerGeo = trackGeo(createBeveledBox(0.22, 0.36, 13.0, 0.02));
  const stringerE = new Mesh(stringerGeo, mats.gunmetal);
  stringerE.position.set(-13.85, deckY - 0.18, -8.5);
  const stringerW = new Mesh(stringerGeo, mats.gunmetal);
  stringerW.position.set(-18.15, deckY - 0.18, -8.5);
  scene.add(stringerE, stringerW);

  const braceGeo = trackGeo(createBeveledBox(3.8, 0.14, 0.14, 0.02));
  for (const pz of [-2.4, -8.5, -14.5]) {
    addSolidBox(-14.1, deckY * 0.5, pz, 0.35, deckY, 0.35, mats.steelWalkway, { bevel: 0.03 });
    addSolidBox(-17.9, deckY * 0.5, pz, 0.35, deckY, 0.35, mats.steelWalkway, { bevel: 0.03 });
    const crossA = new Mesh(braceGeo, mats.gunmetal);
    crossA.position.set(-16.0, deckY * 0.52, pz);
    crossA.setRotationFromEuler(new Euler(0, 0, 0.42));
    const crossB = new Mesh(braceGeo, mats.gunmetal);
    crossB.position.set(-16.0, deckY * 0.52, pz);
    crossB.setRotationFromEuler(new Euler(0, 0, -0.42));
    scene.add(crossA, crossB);
  }
  // Yellow safety guardrail + intermediate mid-rail + kickplate along eastern firing edge
  const railBar = new Mesh(trackGeo(createBeveledBox(0.1, 0.08, 12.8, 0.015)), mats.hazardYellow);
  railBar.position.set(-13.88, deckY + 0.92, -8.5);
  const midRail = new Mesh(trackGeo(createBeveledBox(0.06, 0.05, 12.8, 0.01)), mats.steelWalkway);
  midRail.position.set(-13.88, deckY + 0.48, -8.5);
  const kickPlate = new Mesh(trackGeo(createBeveledBox(0.08, 0.14, 12.8, 0.01)), mats.hazardYellow);
  kickPlate.position.set(-13.86, deckY + 0.07, -8.5);
  scene.add(railBar, midRail, kickPlate);
  for (let rz = -14.5; rz <= -2.5; rz += 3.0) {
    const post = new Mesh(trackGeo(createBeveledBox(0.1, 0.96, 0.1, 0.015)), mats.steelWalkway);
    post.position.set(-13.88, deckY + 0.48, rz);
    scene.add(post);
  }

  // Reinforced Extruded Concrete Jersey Barriers (Waist-high flared tactical cover)
  const jerseyGeo = trackGeo(
    createJerseyBarrierGeometry({
      length: 3.6,
      height: 1.12,
      baseWidth: 0.68,
      topWidth: 0.22,
      bevel: 0.04,
      uvScale: 0.7,
    }),
  );
  const addJerseyBarrier = (x: number, z: number, rotY = 0): void => {
    const barrier = new Mesh(jerseyGeo, mats.concrete);
    barrier.position.set(x, 0.56, z);
    barrier.setRotationFromEuler(new Euler(0, rotY, 0));
    barrier.castShadow = true;
    barrier.receiveShadow = true;
    scene.add(barrier);
    worldRaycastMeshes.push(barrier);

    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    const effW = 3.6 * cos + 0.68 * sin;
    const effD = 3.6 * sin + 0.68 * cos;
    const box: SolidCollider = {
      minX: x - effW * 0.5,
      maxX: x + effW * 0.5,
      minY: 0,
      maxY: 1.12,
      minZ: z - effD * 0.5,
      maxZ: z + effD * 0.5,
    };
    colliders.push(box);
    blockNavRect(box.minX, box.maxX, box.minZ, box.maxZ);
  };
  addJerseyBarrier(-5.5, 9.5, 0.12);
  addJerseyBarrier(4.8, 10.2, -0.18);
  addJerseyBarrier(0.0, 2.2, 0.0);
  addJerseyBarrier(-4.2, -9.8, 0.3);
  addJerseyBarrier(5.8, -11.5, -0.25);

  // Military Earth-Filled HESCO Bastion Gun Emplacements (@aether3d/geometry)
  const hescoGeo = trackGeo(
    createHescoBastionGeometry({
      width: 2.8,
      height: 1.28,
      depth: 1.12,
      cells: 3,
      uvScale: 0.85,
    }),
  );
  for (const [hx, hz, ry] of [
    [-9.6, 8.8, 0.36],
    [9.8, -2.8, -0.28],
  ] as const) {
    const hesco = new Mesh(hescoGeo, mats.hescoFabric);
    hesco.position.set(hx, 0.64, hz);
    hesco.setRotationFromEuler(new Euler(0, ry, 0));
    hesco.castShadow = true;
    hesco.receiveShadow = true;
    scene.add(hesco);
    worldRaycastMeshes.push(hesco);
    const cos = Math.abs(Math.cos(ry));
    const sin = Math.abs(Math.sin(ry));
    const ew = 2.8 * cos + 1.12 * sin;
    const ed = 2.8 * sin + 1.12 * cos;
    colliders.push({ minX: hx - ew * 0.5, maxX: hx + ew * 0.5, minY: 0, maxY: 1.32, minZ: hz - ed * 0.5, maxZ: hz + ed * 0.5 });
    blockNavRect(hx - ew * 0.5, hx + ew * 0.5, hz - ed * 0.5, hz + ed * 0.5);
  }

  // GPU-Instanced Woven Burlap Sandbag Barricade Tiers Flanking Forward Jersey Cover
  const sandbagGeo = trackGeo(createBeveledBox(0.68, 0.2, 0.36, 0.065, 1, 1));
  const bagMatrices: Array<[number, number, number, number]> = [];
  for (const [cx, cz, ry] of [
    [-5.5, 9.95, 0.12],
    [4.8, 10.65, -0.18],
    [0.0, 2.65, 0.0],
  ] as const) {
    const cos = Math.cos(ry);
    const sin = Math.sin(ry);
    for (let row = 0; row < 2; row++) {
      const cols = 4 - row;
      for (let col = 0; col < cols; col++) {
        const localX = (col - (cols - 1) * 0.5) * 0.66;
        bagMatrices.push([
          cx + localX * cos,
          0.11 + row * 0.19,
          cz - localX * sin,
          ry + ((col % 2) - 0.5) * 0.06,
        ]);
      }
    }
  }
  const instSandbags = new InstancedMesh(sandbagGeo, mats.sandbagFabric, bagMatrices.length);
  instSandbags.castShadow = true;
  instSandbags.receiveShadow = true;
  {
    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const s = new Vector3(1, 1, 1);
    const up = new Vector3(0, 1, 0);
    bagMatrices.forEach(([bx, by, bz, rot], idx) => {
      p.set(bx, by, bz);
      q.setFromAxisAngle(up, rot);
      m.compose(p, q, s);
      instSandbags.setMatrixAt(idx, m);
      const tone = 0.86 + (idx % 3) * 0.07;
      instSandbags.setColorAt(idx, new Color(tone, tone * 0.98, tone * 0.92));
    });
  }
  scene.add(instSandbags);

  // Compound Guard Boom Gate (South-West Entry Lane)
  const gateBase = new Mesh(trackGeo(createBeveledBox(0.55, 1.05, 0.55, 0.05)), mats.hazardYellow);
  gateBase.position.set(-10.8, 0.52, 16.5);
  gateBase.castShadow = true;
  gateBase.receiveShadow = true;
  const gatePolePivot = new SceneNode();
  gatePolePivot.position.set(-10.8, 0.92, 16.5);
  gatePolePivot.setRotationFromEuler(new Euler(0, 0.08, 0.16));
  for (let seg = 0; seg < 6; seg++) {
    const beamSeg = new Mesh(
      trackGeo(createBeveledBox(0.68, 0.09, 0.06, 0.015)),
      seg % 2 === 0 ? mats.barrierStripeRed : mats.heliMarking,
    );
    beamSeg.position.set(0.42 + seg * 0.68, 0, 0);
    gatePolePivot.add(beamSeg);
  }
  scene.add(gateBase, gatePolePivot);

  // Modular Windowed Guard Checkpoint Shelter + Armored Truss Barricades (@aether3d/modeling)
  const checkpointWallGeo = trackGeo(
    createModularBuildingWallGeometry({
      width: 3.6,
      height: 2.9,
      thickness: 0.34,
      hasWindow: true,
      windowWidth: 1.55,
      windowHeight: 1.05,
      windowSillHeight: 1.05,
    }),
  );
  const checkpointWall = new Mesh(checkpointWallGeo, mats.concrete);
  checkpointWall.position.set(-14.8, 0, 16.5);
  checkpointWall.setRotationFromEuler(new Euler(0, Math.PI * 0.5, 0));
  checkpointWall.castShadow = true;
  checkpointWall.receiveShadow = true;
  scene.add(checkpointWall);
  worldRaycastMeshes.push(checkpointWall);
  colliders.push({ minX: -15.05, maxX: -14.55, minY: 0, maxY: 2.9, minZ: 14.7, maxZ: 18.3 });
  blockNavRect(-15.05, -14.55, 14.7, 18.3);

  const trussGeo = trackGeo(createBarricadeTrussGeometry({ width: 2.6, height: 1.15, depth: 0.58 }));
  for (const [tx, tz, ry] of [
    [-7.8, 15.2, 0.25],
    [16.2, -13.2, -0.32],
  ] as const) {
    const truss = new Mesh(trussGeo, mats.steelSlate);
    truss.position.set(tx, 0, tz);
    truss.setRotationFromEuler(new Euler(0, ry, 0));
    truss.castShadow = true;
    truss.receiveShadow = true;
    scene.add(truss);
    worldRaycastMeshes.push(truss);
    colliders.push({ minX: tx - 1.3, maxX: tx + 1.3, minY: 0, maxY: 1.15, minZ: tz - 0.5, maxZ: tz + 0.5 });
    blockNavRect(tx - 1.3, tx + 1.3, tz - 0.5, tz + 0.5);
  }

  // Framed Timber Military Supply Crates (beveled body + structural corner frame ribs)
  const addFramedCrate = (
    x: number,
    yCenter: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotY = 0,
    destructible = false,
  ): Mesh => {
    const body = addSolidBox(x, yCenter, z, w, h, d, mats.woodCrate, { rotY, tileScale: 0.9, bevel: 0.03 });
    if (destructible) {
      destructibleCrates.push(body);
    } else {
      const frameNode = new SceneNode();
      frameNode.position.set(x, yCenter, z);
      frameNode.setRotationFromEuler(new Euler(0, rotY, 0));
      const topBand = new Mesh(trackGeo(createBeveledBox(w + 0.04, 0.12, d + 0.04, 0.02)), mats.steelOlive);
      topBand.position.set(0, h * 0.42, 0);
      const botBand = new Mesh(trackGeo(createBeveledBox(w + 0.04, 0.12, d + 0.04, 0.02)), mats.steelOlive);
      botBand.position.set(0, -h * 0.42, 0);
      frameNode.add(topBand, botBand);
      scene.add(frameNode);
    }
    return body;
  };

  const addCrateStack = (x: number, z: number): void => {
    addFramedCrate(x, 0.65, z, 1.4, 1.3, 1.4, 0, false);
    addFramedCrate(x + 1.5, 0.6, z + 0.25, 1.35, 1.2, 1.35, 0.18, false);
    addFramedCrate(x + 0.6, 1.82, z + 0.1, 1.25, 1.1, 1.25, -0.22, true);
  };
  addCrateStack(-6.2, -1.8);
  addCrateStack(5.5, -1.5);
  addCrateStack(19.5, -1.2);
  addCrateStack(-19.5, 11.5);

  // Detailed Forward Command Bunker (NE Corner): Masonry + Coping + Glazed Observation Windows + Blast Door + HVAC + Mast
  addSolidBox(19.5, 2.0, -19.5, 6.2, 4.0, 5.2, mats.brick, { tileScale: 0.55, bevel: 0.07 });
  const roofCap = new Mesh(trackGeo(createBeveledBox(6.85, 0.34, 5.85, 0.06, 2, 2)), mats.concrete);
  roofCap.position.set(19.5, 4.12, -19.5);
  roofCap.castShadow = true;
  roofCap.receiveShadow = true;

  // Bunker glazed observation slit & warm lit interior backing on courtyard-facing South & West facades
  const windowBackS = new Mesh(trackGeo(createTiledBox(3.4, 0.72, 0.06)), mats.windowGlow);
  windowBackS.position.set(19.5, 2.85, -16.92);
  const windowGlassS = new Mesh(trackGeo(createTiledBox(3.6, 0.78, 0.08)), mats.bunkerGlass);
  windowGlassS.position.set(19.5, 2.85, -16.86);
  const windowSillS = new Mesh(trackGeo(createBeveledBox(3.9, 0.14, 0.24, 0.03)), mats.concrete);
  windowSillS.position.set(19.5, 2.42, -16.82);

  const windowBackW = new Mesh(trackGeo(createTiledBox(0.06, 0.72, 2.8)), mats.windowGlow);
  windowBackW.position.set(16.42, 2.85, -19.5);
  const windowGlassW = new Mesh(trackGeo(createTiledBox(0.08, 0.78, 3.0)), mats.bunkerGlass);
  windowGlassW.position.set(16.36, 2.85, -19.5);

  // Armored detailed blast doorframe + Industrial Control Panel + Manifold Piping on Bunker (@aether3d/modeling)
  const blastDoor = new Mesh(trackGeo(createDetailedDoorFrameAssemblyGeometry(1.32, 2.15)), mats.gunmetal);
  blastDoor.setRotationFromEuler(new Euler(0, -Math.PI * 0.5, 0));
  blastDoor.position.set(16.38, 0.02, -17.9);
  const doorHandle = new Mesh(trackGeo(createBeveledBox(0.08, 0.22, 0.28, 0.015)), mats.hazardYellow);
  doorHandle.position.set(16.26, 1.12, -17.5);
  const electricalPanel = new Mesh(trackGeo(createElectricalControlPanelGeometry(0.75, 1.25, 0.32)), mats.steelOlive);
  electricalPanel.position.set(17.5, 1.35, -16.72);
  electricalPanel.castShadow = true;
  const valveUnit = new Mesh(trackGeo(createIndustrialValveUnitGeometry()), mats.gunTitanium);
  valveUnit.position.set(20.6, 0.65, -16.52);
  valveUnit.castShadow = true;
  const bunkerPipeRun = new Mesh(
    trackGeo(createPipeRunWithFlangesGeometry([new Vector3(17.85, 1.9, -16.65), new Vector3(19.2, 1.9, -16.65), new Vector3(20.6, 0.85, -16.52)], 0.055)),
    mats.gunmetal,
  );
  const bunkerRivetTrim = new Mesh(trackGeo(createRivetedSeamStripGeometry(5.6, 0.2, 10)), mats.steelSlate);
  bunkerRivetTrim.position.set(19.5, 3.88, -16.82);
  scene.add(electricalPanel, valveUnit, bunkerPipeRun, bunkerRivetTrim);
  const doorCanopy = new Mesh(trackGeo(createBeveledBox(1.15, 0.1, 1.8, 0.025)), mats.steelSlate);
  doorCanopy.position.set(15.9, 2.38, -17.9);
  doorCanopy.setRotationFromEuler(new Euler(0, 0, 0.16));
  const cctvPod = new Mesh(trackGeo(createBeveledBox(0.24, 0.16, 0.36, 0.04)), mats.polymer);
  cctvPod.position.set(16.15, 3.62, -16.95);
  cctvPod.setRotationFromEuler(new Euler(0.24, -0.65, 0));

  // Exterior steel ladder rails & rungs climbing bunker South-East wall
  const ladderRailGeo = trackGeo(new CylinderGeometry(0.026, 0.026, 4.1, 6));
  const ladderRungGeo = trackGeo(new CylinderGeometry(0.018, 0.018, 0.48, 6));
  const railL = new Mesh(ladderRailGeo, mats.gunmetal);
  railL.position.set(22.1, 2.05, -16.8);
  const railR = new Mesh(ladderRailGeo, mats.gunmetal);
  railR.position.set(22.58, 2.05, -16.8);
  scene.add(doorCanopy, cctvPod, railL, railR);
  for (let ly = 0.45; ly <= 3.95; ly += 0.38) {
    const rung = new Mesh(ladderRungGeo, mats.gunTitanium);
    rung.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
    rung.position.set(22.34, ly, -16.8);
    scene.add(rung);
  }

  // Rooftop HVAC chiller unit + comms lattice antenna mast + pulsing beacon
  const hvacUnit = new Mesh(trackGeo(createBeveledBox(1.85, 0.9, 1.5, 0.06)), mats.steelSlate);
  hvacUnit.position.set(18.3, 4.72, -20.2);
  hvacUnit.castShadow = true;
  const hvacGrill = new Mesh(trackGeo(createPerforatedGrilleGeometry(1.5, 0.62, 5)), mats.gunmetal);
  hvacGrill.position.set(18.3, 4.72, -19.42);
  const commsPole = new Mesh(trackGeo(new CylinderGeometry(0.06, 0.11, 4.4, 8)), mats.gunmetal);
  commsPole.position.set(21.4, 6.3, -18.2);
  const beaconBulb = new Mesh(trackGeo(createBeveledBox(0.16, 0.22, 0.16, 0.04)), mats.reticleGlow);
  beaconBulb.position.set(21.4, 8.58, -18.2);
  const bunkerStairGeo = trackGeo(
    createStaircaseGeometry({ width: 1.45, height: 3.95, depth: 4.1, steps: 14, includeStringers: true, uvScale: 0.7 }),
  );
  const bunkerStairs = new Mesh(bunkerStairGeo, mats.concrete);
  bunkerStairs.position.set(23.5, 0, -19.5);
  bunkerStairs.castShadow = true;
  bunkerStairs.receiveShadow = true;
  worldRaycastMeshes.push(bunkerStairs);
  colliders.push({ minX: 22.7, maxX: 24.3, minY: 0, maxY: 4.0, minZ: -21.6, maxZ: -17.4 });
  blockNavRect(22.7, 24.3, -21.6, -17.4);
  scene.add(
    roofCap,
    windowBackS,
    windowGlassS,
    windowSillS,
    windowBackW,
    windowGlassW,
    blastDoor,
    doorHandle,
    hvacUnit,
    hvacGrill,
    commsPole,
    beaconBulb,
    bunkerStairs,
  );

  // Genuine Hero Armored Tactical SUV Cover using @aether3d/vehicles
  const suvSpec = computeEffectiveVehicleSpec({
    ...DEFAULT_CUSTOMIZATION,
    vehicleId: 'suv',
    paintHex: 0x3b483d,
    paintFinish: 'matte',
  });
  const tacticalSuv: DetailedVehicleRig = buildDetailedVehicle(
    suvSpec,
    {
      ...DEFAULT_CUSTOMIZATION,
      vehicleId: 'suv',
      paintHex: 0x3b483d,
      paintFinish: 'matte',
      rimStyle: 'offroad_6',
    },
    false,
  );
  tacticalSuv.root.position.set(9.4, 0.04, 5.2);
  tacticalSuv.root.setRotationFromEuler(new Euler(0, -0.45, 0));
  scene.add(tacticalSuv.root);
  tacticalSuv.root.traverse((n) => {
    if (n instanceof Mesh) worldRaycastMeshes.push(n);
  });
  colliders.push({
    minX: 7.4,
    maxX: 11.4,
    minY: 0,
    maxY: 1.9,
    minZ: 2.5,
    maxZ: 7.9,
  });
  blockNavRect(7.3, 11.5, 2.4, 8.0, 0.5);

  // Explosive Crimson Fluted 55-Gallon Hazard Fuel Drums (rolled chimes & rolling hoops)
  const drumGeo = trackGeo(
    createFlutedBarrelGeometry({
      radius: 0.42,
      height: 1.18,
      segments: 20,
      ribDepth: 0.022,
    }),
  );
  const barrelPositions: Array<[number, number, number]> = [
    [-8.8, 0.59, -4.5],
    [9.8, 0.59, -8.0],
    [1.8, 0.59, -15.6],
    [-3.2, 0.59, 0.8],
    [11.2, 0.59, 10.0],
    [-16.0, 2.8 + 0.59, -6.5],
  ];
  barrelPositions.forEach(([bx, by, bz], idx) => {
    const drum = new Mesh(drumGeo, mats.hazardBarrel);
    drum.position.set(bx, by, bz);
    drum.castShadow = true;
    drum.receiveShadow = true;
    scene.add(drum);
    barrels.push({ id: idx, mesh: drum, x: bx, y: by, z: bz, hp: 55, exploded: false });
    if (by < 1.5) {
      colliders.push({
        minX: bx - 0.48,
        maxX: bx + 0.48,
        minY: 0,
        maxY: 1.22,
        minZ: bz - 0.48,
        maxZ: bz + 0.48,
      });
    }
  });

  // GPU-Instanced Geological Sculpted Boulders & Stratified Cliff Outcrops Framing Perimeter Edges
  const boulderGeo = trackGeo(createBoulderGeometry({ radius: 1.25, subdivisions: 2, seed: 47, jaggedness: 0.36 }));
  const stratifiedGeo = trackGeo(
    createStratifiedRockGeometry({ radiusX: 1.5, radiusY: 1.0, radiusZ: 1.25, subdivisions: 2, seed: 83, ridgeStrength: 0.26, uvScale: 0.6 }),
  );
  const boulderPlacements: Array<[number, number, number, number, number]> = [
    [-25.5, 0.42, -25.2, 1.35, 0.4],
    [25.2, 0.4, 24.8, 1.45, 1.1],
    [-26.0, 0.38, 19.5, 1.15, 2.2],
    [25.6, 0.42, -6.5, 1.2, 0.8],
    [-33.5, 0.65, -24.0, 2.1, 0.3],
    [-35.0, 0.7, 14.0, 2.3, 1.7],
    [34.5, 0.65, -18.0, 2.2, 2.6],
    [34.2, 0.68, 22.0, 2.05, 0.9],
    [-14.0, 0.62, -35.5, 2.15, 1.4],
    [18.0, 0.72, -35.0, 2.4, 2.9],
    [-19.0, 0.64, 35.0, 1.95, 0.5],
    [14.5, 0.68, 35.5, 2.25, 2.1],
  ];
  const instBoulders = new InstancedMesh(boulderGeo, mats.boulderStone, boulderPlacements.length);
  instBoulders.castShadow = true;
  instBoulders.receiveShadow = true;
  const iMat = new Matrix4();
  const iQuat = new Quaternion();
  const iPos = new Vector3();
  const iScl = new Vector3();
  const yAxis = new Vector3(0, 1, 0);
  boulderPlacements.forEach(([bx, by, bz, scl, rot], idx) => {
    iPos.set(bx, by, bz);
    iQuat.setFromAxisAngle(yAxis, rot);
    iScl.set(scl * 1.12, scl * 0.86, scl);
    iMat.compose(iPos, iQuat, iScl);
    instBoulders.setMatrixAt(idx, iMat);
    const shade = 0.78 + (idx % 4) * 0.08;
    instBoulders.setColorAt(idx, new Color(shade, shade * 0.99, shade * 0.97));
  });
  scene.add(instBoulders);

  const instStratified = new InstancedMesh(stratifiedGeo, mats.boulderStone, 4);
  instStratified.castShadow = true;
  instStratified.receiveShadow = true;
  [
    [-33.5, 0.72, -6.0, 1.85, 0.3],
    [34.5, 0.78, 8.0, 2.0, 1.9],
    [-8.0, 0.68, -35.8, 1.9, 2.7],
    [10.0, 0.7, 35.8, 1.75, 0.8],
  ].forEach(([sx, sy, sz, scl, rot], idx) => {
    iPos.set(sx!, sy!, sz!);
    iQuat.setFromAxisAngle(yAxis, rot!);
    iScl.set(scl!, scl! * 0.92, scl!);
    iMat.compose(iPos, iQuat, iScl);
    instStratified.setMatrixAt(idx, iMat);
    const tone = 0.76 + (idx % 3) * 0.08;
    instStratified.setColorAt(idx, new Color(tone * 0.96, tone, tone * 0.94));
  });
  scene.add(instStratified);

  // GPU-Instanced Organic Compound Perimeter Trees (Branched Root-Flared Trunks + Layered Foliage Canopies)
  const treeCoords: Array<[number, number, number, number]> = [
    [-36, -34, 1.15, 0.2],
    [-22, -37, 1.0, 1.4],
    [4, -38, 1.25, 2.5],
    [28, -36, 1.08, 0.7],
    [38, -22, 1.18, 1.9],
    [39, 4, 1.05, 2.8],
    [37, 26, 1.22, 0.4],
    [20, 38, 1.1, 1.6],
    [-6, 39, 1.28, 2.2],
    [-31, 36, 1.06, 0.9],
    [-39, 18, 1.16, 1.3],
    [-38, -10, 1.2, 2.7],
  ];
  const trunkGeo = trackGeo(createOrganicTrunkGeometry({ height: 4.1, baseRadius: 0.34, topRadius: 0.13, curveOffset: 0.28 }));
  const canopyGeo = trackGeo(createOrganicFoliageClusterGeometry({ radius: 2.35, lobes: 5, seed: 23.4 }));
  const instTrunks = new InstancedMesh(trunkGeo, mats.treeBark, treeCoords.length);
  const instCanopies = new InstancedMesh(canopyGeo, mats.foliageLeaf, treeCoords.length);
  instTrunks.castShadow = true;
  instTrunks.receiveShadow = true;
  instCanopies.castShadow = true;
  instCanopies.receiveShadow = true;

  treeCoords.forEach(([tx, tz, scl, rot], idx) => {
    iPos.set(tx, 0, tz);
    iQuat.setFromAxisAngle(yAxis, rot);
    iScl.set(scl, scl, scl);
    iMat.compose(iPos, iQuat, iScl);
    instTrunks.setMatrixAt(idx, iMat);

    iPos.set(tx + Math.cos(rot) * 0.14 * scl, 4.15 * scl, tz + Math.sin(rot) * 0.14 * scl);
    iQuat.setFromAxisAngle(yAxis, rot + 0.6);
    iScl.set(scl * 1.05, scl * 0.96, scl * 1.05);
    iMat.compose(iPos, iQuat, iScl);
    instCanopies.setMatrixAt(idx, iMat);
    const leafMix = 0.85 + (idx % 4) * 0.07;
    instCanopies.setColorAt(idx, new Color(leafMix * 0.92, leafMix, leafMix * 0.84));
  });
  scene.add(instTrunks, instCanopies);

  // GPU-Instanced Wind-Animated Perimeter Grass Field (@aether3d/vegetation)
  const grassStripGeo = trackGeo(
    buildGrassSoilRegionsGeometry([
      [-42, 42, -41, -32.2, 0.02],
      [-42, 42, 32.2, 41, 0.02],
      [-41, -32.2, -32.2, 32.2, 0.02],
      [32.2, 41, -32.2, 32.2, 0.02],
      [-28.2, -19.5, 22.0, 26.5, 0.02],
      [20.5, 28.2, 21.5, 26.5, 0.02],
    ]),
  );
  const grassField: GrassFieldInstanceData = createGrassField(grassStripGeo, {
    preset: 'meadow',
    material: mats.grassFoliage,
    density: 0.72,
    maxInstances: 960,
    minScale: 0.85,
    maxScale: 1.55,
    seed: 9021,
  });
  grassField.mesh.receiveShadow = true;
  grassField.mesh.castShadow = false;
  scene.add(grassField.mesh);

  // Multi-Tier Architectural Urban Skyline Beyond Compound Perimeter with Distance LODGroup
  const skylineGroup = new SceneNode();
  scene.add(skylineGroup);
  const lowTowerProxyGeo = trackGeo(new BoxGeometry(1, 1, 1));
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + 0.14;
    const dist = 54 + (i % 3) * 14;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const sh = 20 + (i % 5) * 9;
    const sw = 8.5 + (i % 3) * 3.5;

    const lodGroup = new LODGroup();
    lodGroup.position.set(sx, 0, sz);

    const hiDetail = new Group();
    const tower = new Mesh(
      trackGeo(createBeveledBox(sw, sh, sw, 0.18, 0.11, 0.08)),
      mats.skylineTower,
    );
    tower.position.set(0, sh * 0.5, 0);
    tower.castShadow = true;
    tower.receiveShadow = true;

    const upperTierH = 5.5 + (i % 3) * 2.5;
    const upperTier = new Mesh(
      trackGeo(createBeveledBox(sw * 0.74, upperTierH, sw * 0.74, 0.14, 0.11, 0.08)),
      mats.skylineTower,
    );
    upperTier.position.set(0, sh + upperTierH * 0.5, 0);

    const roofBox = new Mesh(trackGeo(createBeveledBox(sw * 0.38, 2.2, sw * 0.38, 0.08)), mats.gunmetal);
    roofBox.position.set(0, sh + upperTierH + 1.1, 0);

    const windowBand = new Mesh(trackGeo(createTiledBox(sw + 0.12, 0.45, sw + 0.12)), mats.windowGlow);
    windowBand.position.set(0, sh * 0.76, 0);
    hiDetail.add(tower, upperTier, roofBox, windowBand);

    const loProxy = new Mesh(lowTowerProxyGeo, mats.skylineTower);
    loProxy.scale.set(sw, sh + upperTierH, sw);
    loProxy.position.set(0, (sh + upperTierH) * 0.5, 0);

    lodGroup.addLevel(hiDetail, 0);
    lodGroup.addLevel(loProxy, 82);
    skylineGroup.add(lodGroup);
    lodGroups.push(lodGroup);
  }

  // Surrounding 280x280m Valley Mountain Terrain (@aether3d/terrain) for Horizon Depth
  const valleyCols = 57;
  const valleyRows = 57;
  const valleyWidth = 280;
  const valleyDepth = 280;
  const valleyNoise = new Noise2D(7079);
  const valleyMap = new Heightmap(valleyCols, valleyRows);
  for (let rz = 0; rz < valleyRows; rz++) {
    const vz = (rz / (valleyRows - 1) - 0.5) * valleyDepth;
    for (let cx = 0; cx < valleyCols; cx++) {
      const ux = (cx / (valleyCols - 1) - 0.5) * valleyWidth;
      const dist = Math.hypot(ux, vz);
      const blend = Math.max(0, Math.min(1, (dist - 36) / 68));
      const smooth = blend * blend * (3 - 2 * blend);
      const ridge =
        (valleyNoise.fbm(cx * 0.08, rz * 0.08, { octaves: 4 }) + 0.55) * 16 +
        Math.abs(valleyNoise.fbm(cx * 0.14 + 9, rz * 0.14 + 5, { octaves: 3 })) * 10;
      valleyMap.data[rz * valleyCols + cx] = -0.06 + smooth * ridge;
    }
  }
  const valleyTerrain = new TerrainChunk(valleyMap, {
    width: valleyWidth,
    depth: valleyDepth,
    material: mats.terrainHill,
  });
  preparePbrGeometry(valleyTerrain.geometry, 24, 24);
  trackGeo(valleyTerrain.geometry);
  valleyTerrain.receiveShadow = true;
  scene.add(valleyTerrain);

  // Tactical Spawn Anchors (around north/east/west perimeter + elevated catwalk perch)
  const spawnPoints = [
    new Vector3(-21, 0, -22),
    new Vector3(-8, 0, -24),
    new Vector3(7, 0, -24),
    new Vector3(22, 0, -14),
    new Vector3(22, 0, 2),
    new Vector3(-23, 0, 2),
    new Vector3(17, 0, 20),
    new Vector3(-21, 0, 20),
  ];

  const sniperPerches = [
    new Vector3(-16.0, deckY, -12.5),
    new Vector3(-16.0, deckY, -4.5),
  ];

  const groundHeightAt = (x: number, z: number, footY: number): number => {
    let best = 0;
    if (x >= -18.2 && x <= -13.8) {
      if (z >= -2.0 && z <= 6.0) {
        const t = Math.max(0, Math.min(1, (6.0 - z) / 8.0));
        const rampY = t * deckY;
        if (footY >= rampY - 0.75) {
          best = Math.max(best, rampY);
        }
      } else if (z >= -15.0 && z < -2.0 && footY >= deckY - 0.85) {
        best = Math.max(best, deckY);
      }
    }
    return best;
  };

  const resolveHorizontal = (pos: Vector3, footY: number, radius: number): void => {
    pos.x = Math.max(-28.4, Math.min(28.4, pos.x));
    pos.z = Math.max(-28.4, Math.min(28.4, pos.z));

    for (const c of colliders) {
      if (footY >= c.maxY - 0.15 || footY + 1.75 <= c.minY) continue;
      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 1e-5) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          const penX = Math.min(pos.x - c.minX, c.maxX - pos.x);
          const penZ = Math.min(pos.z - c.minZ, c.maxZ - pos.z);
          if (penX < penZ) {
            pos.x = pos.x - c.minX < c.maxX - pos.x ? c.minX - radius : c.maxX + radius;
          } else {
            pos.z = pos.z - c.minZ < c.maxZ - pos.z ? c.minZ - radius : c.maxZ + radius;
          }
        }
      }
    }
  };

  const findNearestWalkable = (worldPos: Vector3): Vector3 => {
    const [gx, gz] = navGrid.worldToGrid(worldPos.x, worldPos.z);
    if (navGrid.isWalkable(gx, gz)) return navGrid.gridToWorld(gx, gz, 0);
    for (let r = 1; r <= 5; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (navGrid.isWalkable(gx + dx, gz + dz)) {
            return navGrid.gridToWorld(gx + dx, gz + dz, 0);
          }
        }
      }
    }
    return new Vector3(0, 0, 12);
  };

  const windCfg = BIOME_GRASS_PRESETS.meadow.wind;

  return {
    navGrid,
    colliders,
    worldRaycastMeshes,
    destructibleCrates,
    barrels,
    lodGroups,
    spawnPoints,
    sniperPerches,
    groundHeightAt,
    resolveHorizontal,
    findNearestWalkable,
    update(elapsed: number, focusPos?: Vector3) {
      const obstacles = focusPos
        ? [{ x: focusPos.x, y: focusPos.y, z: focusPos.z, radius: 0.9 }]
        : [];
      updateGrassFieldWind(grassField, elapsed, windCfg, obstacles);
      mats.reticleGlow.emissiveIntensity = 2.6 + Math.sin(elapsed * 4.5) * 0.9;
    },
    dispose() {
      tacticalSuv.dispose();
      instSandbags.geometry.dispose();
      grassField.mesh.geometry.dispose();
      instBoulders.geometry.dispose();
      instStratified.geometry.dispose();
      instTrunks.geometry.dispose();
      instCanopies.geometry.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
