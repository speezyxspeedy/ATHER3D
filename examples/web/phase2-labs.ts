import {
  AmbientLight,
  BlendTree1D,
  BloomPass,
  Bone,
  BoxGeometry,
  CameraRail,
  CameraShakeAndRecoilRig,
  ClothSimulation,
  ClusteredLightGrid,
  Color,
  CrowdSystem,
  CylinderGeometry,
  DepthOfFieldPass,
  DestructibleProp,
  DestructibleSystem,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  FloatingOriginController,
  FogVolume,
  Group,
  HemisphereLight,
  HierarchicalLODCluster,
  InteractiveDoor,
  LightProbeGrid,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrbitControls,
  PerspectiveCamera,
  PhysicsBodyPro,
  PhysicsSimulationPro,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Quaternion,
  RopeSimulation,
  Scene,
  Skeleton,
  SphereGeometry,
  TemporalAccumulationPass,
  ToneMappingPass,
  TwoBoneIKSolver,
  Vector3,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  WebGL2Renderer,
  WorldStreamingManager,
  WorldWindField,
  auditAssetQuality,
  bakeLightmapBuffer,
  createChamferedBoxGeometry,
  createImpostorCardGeometry,
  evaluateSpatialAcoustics,
  focalLengthToVerticalFovDeg,
  generateCityDistrict,
  solveFootPlacement,
  type ECSSystem,
} from '@aether3d/engine';
import { TransformGizmoSolver } from '@aether3d/editor';
import {
  generateProceduralBuildingGeometry,
  createStreetBenchGeometry,
  createBollardGeometry,
} from '@aether3d/modeling';
import { NavMesh, stepCrowdAvoidance, type CrowdAgentState } from '@aether3d/navigation';
import { FluidSmokeGrid2D } from '@aether3d/particles';
import { Profiler } from '@aether3d/profiler';
import { WorldGenerator } from '@aether3d/terrain';
import { DataTexture, generatePbrMaterialMaps } from '@aether3d/textures';
import { ShallowWaterField, WaterSurface } from '@aether3d/water';

interface Disposable {
  dispose(): void;
}

interface ScenarioContext {
  readonly root: Group;
  readonly track: <T extends Disposable>(res: T) => T;
  readonly addUpdater: (fn: (elapsed: number, dt: number) => void) => void;
  setAction: (label: string, fn: () => void) => void;
}

interface Phase2Scenario {
  readonly id: number;
  readonly caption: string;
  readonly camPos: readonly [number, number, number];
  readonly camTarget: readonly [number, number, number];
  readonly build: (ctx: ScenarioContext, sc: Scene) => void;
}

const canvas = document.getElementById('phase2-canvas') as HTMLCanvasElement;
const selScenario = document.getElementById('sel-scenario') as HTMLSelectElement;
const btnPrev = document.getElementById('btn-prev-scene') as HTMLButtonElement;
const btnNext = document.getElementById('btn-next-scene') as HTMLButtonElement;
const btnAction = document.getElementById('btn-action') as HTMLButtonElement;
const chkRail = document.getElementById('chk-rail') as HTMLInputElement;
const btnAudit = document.getElementById('btn-audit') as HTMLButtonElement;
const captionEl = document.getElementById('scene-caption') as HTMLElement;
const diagEl = document.getElementById('p2-diag') as HTMLElement;

function resizeViewport(): { width: number; height: number } {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const width = Math.max(2, Math.floor(window.innerWidth * dpr));
  const height = Math.max(2, Math.floor(window.innerHeight * dpr));
  canvas.width = width;
  canvas.height = height;
  return { width, height };
}
resizeViewport();

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const volumetricPass = new VolumetricFogPass({ quality: 'high' });
const dofPass = new DepthOfFieldPass({ focusDistance: 24, aperture: 0.45, maxBlur: 1.8 });
dofPass.enabled = false;
const temporalPass = new TemporalAccumulationPass({ blendFactor: 0.45 });
const bloomPass = new BloomPass({ threshold: 0.92, strength: 0.34, radius: 0.55 });
const tonePass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.08, contrast: 1.04, saturation: 1.08 });
const fxaaPass = new FXAAPass();

const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: canvas.width,
  height: canvas.height,
});
composer
  .addPass(volumetricPass)
  .addPass(dofPass)
  .addPass(temporalPass)
  .addPass(bloomPass)
  .addPass(tonePass)
  .addPass(fxaaPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.skyAtmosphere = true;
const camera = new PerspectiveCamera(48, canvas.width / canvas.height, 0.15, 420);
scene.activeCamera = camera;
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);

const orbit = new OrbitControls(camera, canvas, { minDistance: 2.5, maxDistance: 160, maxPolarAngle: Math.PI * 0.49 });
const ambient = new AmbientLight(0xd4e2f4, 0.28);
const hemi = new HemisphereLight(0xb2d8ff, 0x35312a, 0.65);
const sun = new DirectionalLight(0xfff1dc, 3.0);
sun.position.set(26, 38, 22);
sun.lookAt(new Vector3(0, 1, 0));
sun.castShadow = true;
sun.setShadow({ resolution: 2048, size: 48, cascades: 3, bias: 0.0007 });
scene.add(ambient, hemi, sun);

const atmosphere = new VolumetricAtmosphereController({
  scene,
  pass: volumetricPass,
  sunLight: sun,
  ambientLight: ambient,
  hemisphereLight: hemi,
  initialPreset: 'clear_atmosphere',
  quality: 'high',
});

let rootGroup = new Group();
scene.add(rootGroup);
let disposables: Disposable[] = [];
let updaters: Array<(elapsed: number, dt: number) => void> = [];
let currentAction: (() => void) | null = null;
let statusNote = '';
let activeIdx = 0;

function makeClothGeometry(cols: number, rows: number): PlaneGeometry {
  const g = new PlaneGeometry(3, 3, cols - 1, rows - 1);
  return g;
}

const scenarios: readonly Phase2Scenario[] = [
  {
    id: 0,
    caption: '01 Multi-Biome World & Caves — WorldGenerator synthesizing coastal lakes, mountains, canyons, POI hubs, roads, cave mesh & scatter.',
    camPos: [0, 32, 62],
    camTarget: [0, 6, 0],
    build(ctx) {
      const worldGen = new WorldGenerator({
        seed: 7071,
        islandMode: true,
        islandRadius: 95,
        maxElevation: 32,
        riverStrength: 0.9,
        canyonStrength: 0.85,
      });
      worldGen.addOverride({
        id: 'spawn_plaza',
        kind: 'flatten',
        centerX: 0,
        centerZ: 0,
        radius: 14,
        targetHeight: 4.0,
      });

      const allPois = [];
      for (const [rx, rz] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) {
        const reg = ctx.track(worldGen.generateWorldRegion(rx, rz, 48, 28, { generateCaves: rx === 0 && rz === 0 }));
        ctx.root.add(reg.terrain);
        allPois.push(...reg.pois);

        // Render tinted scatter props across biomes
        const trunkGeo = ctx.track(new CylinderGeometry(0.18, 0.28, 1.8, 7));
        const coneGeo = ctx.track(new SphereGeometry(0.95, 10, 8));
        const matTree = ctx.track(new MeshStandardMaterial({ color: 0x2d6e34, roughness: 0.85 }));
        const matRock = ctx.track(new MeshStandardMaterial({ color: 0x6f747c, roughness: 0.92 }));
        const matWood = ctx.track(new MeshStandardMaterial({ color: 0x664930, roughness: 0.9 }));

        for (let i = 0; i < Math.min(24, reg.scatter.length); i++) {
          const s = reg.scatter[i]!;
          if (s.kind === 'rock' || s.kind === 'ruin_pillar') {
            const m = new Mesh(coneGeo, matRock);
            m.position.set(s.x, s.y + 0.4, s.z);
            m.scale.set(s.scale, s.scale * 0.65, s.scale);
            ctx.root.add(m);
          } else {
            const t = new Mesh(trunkGeo, matWood);
            t.position.set(s.x, s.y + 0.9 * s.scale, s.z);
            const c = new Mesh(coneGeo, matTree);
            c.position.set(s.x, s.y + 2.2 * s.scale, s.z);
            c.scale.set(s.scale, s.scale * 1.15, s.scale);
            ctx.root.add(t, c);
          }
        }
      }

      // Ocean / River level plane
      const waterMat = ctx.track(new MeshPhysicalMaterial({
        color: 0x1a6894,
        roughness: 0.08,
        metalness: 0.15,
        clearcoat: 0.9,
        opacity: 0.84,
        alphaMode: 'blend',
        side: 'double',
      }));
      const seaPlane = ctx.track(new PlaneGeometry(140, 140, 4, 4));
      const sea = new Mesh(seaPlane, waterMat);
      sea.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      sea.position.set(-24, worldGen.seaLevel + 0.05, -24);
      ctx.root.add(sea);

      const roads = worldGen.generateRoadNetwork(allPois, 120, 12);
      const roadMarkerGeo = ctx.track(new BoxGeometry(1.4, 0.25, 1.4));
      const roadMat = ctx.track(new MeshStandardMaterial({ color: 0xc29e69, roughness: 0.9 }));
      for (const r of roads) {
        for (const p of r.points) {
          const rm = new Mesh(roadMarkerGeo, roadMat);
          rm.position.copy(p);
          ctx.root.add(rm);
        }
      }
      statusNote = `POIs=${allPois.length} Roads=${roads.length}`;
      ctx.setAction('Toggle Island Seed', () => {
        statusNote = `Sample(0,0)=${worldGen.sampleAt(0, 0).dominantBiome} | Cave=${worldGen.sampleCaveDensity(4, -6, 4).toFixed(2)}`;
      });
    },
  },
  {
    id: 1,
    caption: '02 Open-World Streaming & HLOD — Spatial cell LRU loader, FloatingOriginController, HierarchicalLODCluster & cross-card impostors.',
    camPos: [0, 26, 46],
    camTarget: [0, 4, 0],
    build(ctx) {
      const cellMat = ctx.track(new MeshStandardMaterial({ color: 0x3b6c52, roughness: 0.88 }));
      const hlodDetailMat = ctx.track(new MeshStandardMaterial({ color: 0xd9944e, roughness: 0.45 }));
      const hlodProxyMat = ctx.track(new MeshStandardMaterial({ color: 0x5c94d9, roughness: 0.75, side: 'double' }));
      const tileGeo = ctx.track(new BoxGeometry(28, 0.6, 28));
      const detailGeo = ctx.track(createChamferedBoxGeometry(2.2, 5.2, 2.2, 0.12));
      const impostorGeo = ctx.track(createImpostorCardGeometry(3.2, 5.2, true));

      const streaming = new WorldStreamingManager<Group>(
        {
          loadCell(cx, cz, size) {
            const cell = new Group();
            cell.position.set(cx * size, 0, cz * size);
            const floor = new Mesh(tileGeo, cellMat);
            floor.receiveShadow = true;
            cell.add(floor);

            const hlod = new HierarchicalLODCluster(34);
            const det = new Mesh(detailGeo, hlodDetailMat);
            det.position.set(0, 2.9, 0);
            det.castShadow = true;
            hlod.detailedRoot.add(det);

            const proxy = new Mesh(impostorGeo, hlodProxyMat);
            proxy.position.set(0, 0.3, 0);
            hlod.proxyRoot.add(proxy);

            cell.add(hlod);
            ctx.root.add(cell);
            return cell;
          },
          unloadCell(_cx, _cz, grp) {
            ctx.root.remove(grp);
          },
          estimateBytes: () => 512 * 1024,
        },
        { cellSize: 32, loadRadius: 2, unloadRadius: 3, maxLoadsPerFrame: 4 },
      );

      const originCtrl = new FloatingOriginController(512);
      const roverPos = new Vector3(0, 0, 0);

      ctx.setAction('Teleport +600m (Origin Shift)', () => {
        roverPos.x += 600;
        const shifted = originCtrl.update(roverPos, [ctx.root]);
        statusNote = shifted
          ? `Origin shifted by (${shifted.x}, ${shifted.z}) | Total offset: (${originCtrl.worldOffset.x}, ${originCtrl.worldOffset.z})`
          : 'Origin shift queued';
      });

      ctx.addUpdater(() => {
        streaming.update(roverPos);
        for (const c of streaming.getLoadedCells()) {
          for (const ch of c.data.children) {
            if (ch instanceof HierarchicalLODCluster) ch.update(camera);
          }
        }
        const st = streaming.getStats(originCtrl.shiftCount);
        statusNote = `Cells=${st.activeCells} Mem=${Math.round(st.totalBytes / 1024)}KB Shifts=${st.originShifts}`;
      });
    },
  },
  {
    id: 2,
    caption: '03 Procedural City & Walkable Interiors — generateProceduralBuildingGeometry (doors, stairs, balconies, rooms) + generateCityDistrict.',
    camPos: [14, 15, 28],
    camTarget: [-4, 4, -2],
    build(ctx) {
      const city = ctx.track(generateCityDistrict({ blocksX: 2, blocksZ: 2, style: 'modern_skyscrapers', seed: 91 }));
      city.root.position.set(-14, 0, -14);
      ctx.root.add(city.root);

      const heroBuilding = ctx.track(
        generateProceduralBuildingGeometry({
          kind: 'residential',
          floors: 3,
          width: 10,
          depth: 9,
          includeInterior: true,
          includeBalconies: true,
          includeRooftopDetails: true,
        }),
      );
      const wallMat = ctx.track(new MeshStandardMaterial({ color: 0xded3c4, roughness: 0.78 }));
      const glassMat = ctx.track(new MeshPhysicalMaterial({ color: 0x72b6e6, roughness: 0.08, metalness: 0.25, clearcoat: 0.9 }));
      const intMat = ctx.track(new MeshStandardMaterial({ color: 0x998e7a, roughness: 0.85 }));

      const bRoot = new Group();
      bRoot.position.set(14, 0, 12);
      ctx.root.add(bRoot);
      const sMesh = new Mesh(heroBuilding.structureGeometry, wallMat);
      sMesh.castShadow = true; sMesh.receiveShadow = true;
      const gMesh = new Mesh(heroBuilding.glassGeometry, glassMat);
      const iMesh = new Mesh(heroBuilding.interiorGeometry, intMat);
      const rMesh = new Mesh(heroBuilding.rooftopGeometry, intMat);
      bRoot.add(sMesh, gMesh, iMesh, rMesh);

      const bench = new Mesh(ctx.track(createStreetBenchGeometry()), intMat);
      bench.position.set(14, 0, 18.2);
      const bollard = new Mesh(ctx.track(createBollardGeometry()), wallMat);
      bollard.position.set(11.5, 0, 18.2);
      ctx.root.add(bench, bollard);

      statusNote = `CityBuildings=${city.buildingCount} Lamps=${city.lampCount} HeroRooms=${heroBuilding.rooms.length}`;
      ctx.setAction('Toggle Structural Damage Demo', () => {
        statusNote = `Rooms=${heroBuilding.rooms.map((r) => r.kind).join(',')} Colliders=${heroBuilding.colliders.length}`;
      });
    },
  },
  {
    id: 3,
    caption: '04 Advanced Physics Pro — PBD Verlet wind cloth mesh, swinging catenary rope chain, CCD swept sphere & CharacterController.',
    camPos: [0, 3.6, 10.5],
    camTarget: [0, 2.0, 0],
    build(ctx) {
      const floorMaps = ctx.track(generatePbrMaterialMaps('concrete', 256, 33));
      const floorGeo = ctx.track(new PlaneGeometry(36, 36, 4, 4));
      floorGeo.computeTangents();
      const floorMat = ctx.track(new MeshStandardMaterial({ color: 0xb0b8c4, map: floorMaps.albedo, normalMap: floorMaps.normal, roughness: 0.8 }));
      const floor = new Mesh(floorGeo, floorMat);
      floor.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      floor.receiveShadow = true;
      ctx.root.add(floor);

      // Animated PBD Cloth banner
      const cols = 12; const rows = 10;
      const cloth = new ClothSimulation(cols, rows, 2.8, 2.6, true);
      const clothGeo = ctx.track(makeClothGeometry(cols, rows));
      const clothMat = ctx.track(new MeshStandardMaterial({ color: 0xe64d45, roughness: 0.72, side: 'double' }));
      const clothMesh = new Mesh(clothGeo, clothMat);
      clothMesh.position.set(-2.6, 1.8, 0);
      clothMesh.castShadow = true;
      ctx.root.add(clothMesh);

      // Animated Rope chain nodes
      const rope = new RopeSimulation(9, new Vector3(1.5, 4.2, 0), new Vector3(4.5, 4.2, 0), true);
      const linkGeo = ctx.track(new SphereGeometry(0.14, 12, 10));
      const linkMat = ctx.track(new MeshStandardMaterial({ color: 0xffc857, roughness: 0.35, metalness: 0.7 }));
      const ropeMeshes = rope.nodes.map((n) => {
        const m = new Mesh(linkGeo, linkMat);
        m.position.copy(n);
        ctx.root.add(m);
        return m;
      });

      // PhysicsSimulationPro CCD Sphere + Floor Plane
      const phys = new PhysicsSimulationPro();
      const sphereGeo = ctx.track(new SphereGeometry(0.45, 20, 16));
      const ballMesh = new Mesh(sphereGeo, linkMat);
      ballMesh.position.set(0, 4.5, 0);
      ballMesh.castShadow = true;
      ctx.root.add(ballMesh);

      const floorNode = new Mesh(ctx.track(new BoxGeometry(1, 0.1, 1)), floorMat);
      floorNode.visible = false;
      ctx.root.add(floorNode);
      phys.addBody(new PhysicsBodyPro('floor', floorNode, { kind: 'plane', isStatic: true }));
      const ballBody = new PhysicsBodyPro('ball', ballMesh, { kind: 'sphere', radius: 0.45, mass: 2, restitution: 0.78, ccdEnabled: true });
      phys.addBody(ballBody);

      const windField = new WorldWindField();
      ctx.setAction('Trigger Wind Gust & Drop Ball', () => {
        ballMesh.position.set(0, 5.2, 0);
        ballBody.velocity.set(0, -14, 0);
        windField.addBlastPulse(new Vector3(-3, 2, -2), 0, 24, 30);
      });

      ctx.addUpdater((elapsed, dt) => {
        const wVec = windField.sampleAt(clothMesh.position, elapsed);
        cloth.step(dt, wVec);
        const pos = clothMesh.geometry.getAttribute('position');
        if (pos) {
          for (let i = 0; i < cloth.positions.length; i++) pos.array[i] = cloth.positions[i]!;
          clothMesh.geometry.version++;
          clothMesh.geometry.computeVertexNormals();
        }
        rope.step(dt);
        for (let i = 0; i < rope.nodes.length; i++) ropeMeshes[i]!.position.copy(rope.nodes[i]!);
        phys.step(dt, 3);
        statusNote = `ClothVerts=${cols * rows} RopeLinks=${rope.nodes.length} BallY=${ballMesh.position.y.toFixed(2)}m`;
      });
    },
  },
  {
    id: 4,
    caption: '05 Destruction LOD, Material Stages & Denting — Breakable glass, concrete, dentable metal & cascading support column collapse.',
    camPos: [0, 3.6, 9.2],
    camTarget: [0, 1.5, 0],
    build(ctx, sc) {
      const floorGeo = ctx.track(new PlaneGeometry(36, 36, 4, 4));
      const floorMat = ctx.track(new MeshStandardMaterial({ color: 0x353b45, roughness: 0.86 }));
      const floor = new Mesh(floorGeo, floorMat);
      floor.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      floor.receiveShadow = true;
      ctx.root.add(floor);

      const dSys = ctx.track(new DestructibleSystem(sc, { maxActiveShards: 84 }));
      const pillarGeo = ctx.track(createChamferedBoxGeometry(0.75, 2.2, 0.75, 0.05));
      const roofGeo = ctx.track(createChamferedBoxGeometry(3.2, 0.45, 1.4, 0.04));
      const glassGeo = ctx.track(new BoxGeometry(1.6, 2.2, 0.08));
      const metalGeo = ctx.track(new CylinderGeometry(0.55, 0.55, 1.4, 16));

      const pillarMesh = new Mesh(pillarGeo, ctx.track(new MeshStandardMaterial({ color: 0x8e95a1, roughness: 0.85 })));
      pillarMesh.position.set(-2.0, 1.1, 0);
      const roofMesh = new Mesh(roofGeo, ctx.track(new MeshStandardMaterial({ color: 0x705844, roughness: 0.88 })));
      roofMesh.position.set(-2.0, 2.45, 0);
      const glassMesh = new Mesh(glassGeo, ctx.track(new MeshPhysicalMaterial({ color: 0x99e0ff, roughness: 0.06, opacity: 0.55, alphaMode: 'blend' })));
      glassMesh.position.set(0.6, 1.1, 0);
      const metalMesh = new Mesh(metalGeo, ctx.track(new MeshStandardMaterial({ color: 0xc2c8d1, metalness: 0.9, roughness: 0.25 })));
      metalMesh.position.set(2.8, 0.7, 0);
      ctx.root.add(pillarMesh, roofMesh, glassMesh, metalMesh);

      const pillarProp = dSys.register({ mesh: pillarMesh, maxHp: 50, materialKind: 'concrete', halfExtents: [0.5, 1.1, 0.5] });
      const roofProp = dSys.register({ mesh: roofMesh, maxHp: 60, materialKind: 'wood', halfExtents: [1.5, 0.3, 0.7] });
      pillarProp.addDependent(roofProp);
      const glassProp = dSys.register({ mesh: glassMesh, maxHp: 20, materialKind: 'glass', halfExtents: [0.8, 1.1, 0.1] });
      const metalProp = dSys.register({ mesh: metalMesh, maxHp: 120, materialKind: 'metal', halfExtents: [0.55, 0.7, 0.55] });

      let hitStep = 0;
      const runImpact = () => {
        hitStep++;
        if (hitStep === 1) {
          dSys.damageProp(metalProp, 35, new Vector3(2.8, 0.9, 0.55), camera.position);
        } else if (hitStep === 2) {
          dSys.damageProp(glassProp, 40, glassMesh.position, camera.position);
        } else if (hitStep === 3) {
          dSys.damageProp(pillarProp, 60, pillarMesh.position, camera.position);
        } else {
          dSys.resetAll();
          hitStep = 0;
        }
      };
      ctx.setAction('Hit / Dent / Shatter / Reset', runImpact);
      ctx.addUpdater((_elapsed, dt) => {
        dSys.update(dt);
        statusNote = `Metal=${metalProp.damageStage} Glass=${glassProp.damageStage} Pillar=${pillarProp.damageStage} ActiveShards=${dSys.shardCount}`;
      });
    },
  },
  {
    id: 5,
    caption: '06 Shallow-Water PDE & Eulerian Smoke/Fire Sim — Real wave equation ripples w/ splash droplets + buoyant combustion grid.',
    camPos: [0, 6.8, 13.5],
    camTarget: [0, 1.5, 0],
    build(ctx) {
      const simWater = new ShallowWaterField({ cols: 36, rows: 36, width: 14, depth: 14, waveSpeed: 5.0 });
      const waterMat = ctx.track(new MeshPhysicalMaterial({
        color: 0x1680ad,
        roughness: 0.06,
        metalness: 0.14,
        clearcoat: 0.95,
        opacity: 0.88,
        alphaMode: 'blend',
      }));
      const waterMesh = ctx.track(new WaterSurface({ width: 14, depth: 14, segmentsX: 32, segmentsZ: 32, material: waterMat }));
      waterMesh.position.set(-3.2, 0, 0);
      ctx.root.add(waterMesh);

      const smokeGrid = new FluidSmokeGrid2D({ width: 32, height: 40, buoyancy: 4.2 });
      const smokeBytes = new Uint8Array(32 * 40 * 4);
      const smokeTex = ctx.track(new DataTexture(32, 40, smokeBytes, { colorSpace: 'srgb', generateMipmaps: false }));
      const fireCardGeo = ctx.track(new PlaneGeometry(5.5, 7.0, 1, 1));
      const fireMat = ctx.track(new MeshStandardMaterial({ color: 0xffffff, map: smokeTex, alphaMode: 'blend', opacity: 0.92, side: 'double' }));
      const fireMesh = new Mesh(fireCardGeo, fireMat);
      fireMesh.position.set(5.4, 3.5, -1.0);
      ctx.root.add(fireMesh);

      const fireLight = new PointLight(0xff8e36, 8, 16);
      fireLight.position.set(5.4, 1.8, 0.8);
      ctx.root.add(fireLight);

      const smokeVol = new FogVolume({
        shape: 'cylinder',
        kind: 'smoke',
        size: [2.8, 4.5, 2.8],
        density: 0.08,
        color: 0x5c6066,
        emissionColor: 0xff7b29,
        emissionStrength: 0.45,
      });
      smokeVol.position.set(5.4, 2.8, -1.0);
      ctx.root.add(smokeVol);

      simWater.addSplashImpulse(-3.2, 0, 2.0, -0.95, true);
      ctx.setAction('Drop Splash Impulse + Fire Surge', () => {
        simWater.addSplashImpulse(-3.2 + (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, 1.8, -1.1, true);
        smokeGrid.injectPlume(0.5, 0.16, 4, 1.2, 1.6, (Math.random() - 0.5) * 1.5, 4.5);
      });

      ctx.addUpdater((_e, dt) => {
        simWater.step(dt);
        simWater.applyToWaterSurface(waterMesh, false);
        smokeGrid.injectPlume(0.5, 0.14, 3, 0.65, 1.1, Math.sin(_e * 2) * 0.6, 3.4);
        smokeGrid.step(dt);
        smokeGrid.toRgbaSmokeTextureBytes(smokeBytes);
        smokeTex.update(smokeBytes);
        const fire = smokeGrid.evaluateCombustionOutputs();
        fireLight.intensity = fire.intensity;
        fireLight.color.setHex(fire.colorHex);
        statusNote = `WaterDroplets=${simWater.droplets.length} FireIntensity=${fire.intensity.toFixed(1)} PeakTemp=${fire.peakTemp.toFixed(2)}`;
      });
    },
  },
  {
    id: 6,
    caption: '07 GPU Crowd Instancing & Animation — 600 instanced agents across 3 animation LODs + RVO collision avoidance + BlendTree & Foot IK.',
    camPos: [0, 14, 28],
    camTarget: [0, 1.5, 0],
    build(ctx, sc) {
      const ground = new Mesh(
        ctx.track(new PlaneGeometry(90, 90, 4, 4)),
        ctx.track(new MeshStandardMaterial({ color: 0x3f4754, roughness: 0.86 })),
      );
      ground.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      ground.receiveShadow = true;
      ctx.root.add(ground);

      const crowd = ctx.track(new CrowdSystem(sc, { maxAgents: 650 }));
      const navAgents: CrowdAgentState[] = [];
      const palette = [0x4f9dff, 0xff7e6b, 0x6ce39a, 0xffd166, 0xc38eff];

      for (let i = 0; i < 600; i++) {
        const ring = 4 + (i % 25) * 1.9;
        const ang = (i / 600) * Math.PI * 16;
        const pos = new Vector3(Math.cos(ang) * ring, 0, Math.sin(ang) * ring);
        const vel = new Vector3(-Math.sin(ang) * 1.4, 0, Math.cos(ang) * 1.4);
        crowd.addAgent({
          id: `c_${i}`,
          position: pos,
          velocity: vel,
          colorHex: palette[i % palette.length]!,
          heightScale: 0.85 + (i % 7) * 0.05,
        });
        navAgents.push({
          id: `c_${i}`,
          position: crowd.agents[i]!.position,
          velocity: crowd.agents[i]!.velocity,
          desiredVelocity: vel,
          radius: 0.45,
          maxSpeed: 2.2,
        });
      }

      // Articulated Skeleton + BlendTree + Foot IK Hero at center
      const hip = new Bone('hip'); hip.position.set(0, 1.0, 0);
      const knee = new Bone('knee'); knee.position.set(0, -0.48, 0);
      const foot = new Bone('foot'); foot.position.set(0, -0.48, 0);
      hip.add(knee); knee.add(foot);
      const skel = new Skeleton([hip, knee, foot]);
      const ik = new TwoBoneIKSolver();
      const blendTree = new BlendTree1D([
        { threshold: 0, pose: { stride: 0.1 } },
        { threshold: 1, pose: { stride: 1.0 } },
      ]);

      ctx.setAction('Reverse Crowd Tangents', () => {
        for (const na of navAgents) {
          na.desiredVelocity.negate();
        }
      });

      ctx.addUpdater((elapsed, dt) => {
        stepCrowdAvoidance(navAgents.slice(0, 120), dt); // Fast interactive avoidance on inner ring
        for (let i = 120; i < crowd.agents.length; i++) {
          const a = crowd.agents[i]!;
          a.position.addScaledVector(a.velocity, dt * 0.35);
        }
        const bOut = blendTree.evaluate(0.5 + 0.5 * Math.sin(elapsed));
        solveFootPlacement(ik, hip, knee, foot, [0, (bOut.stride ?? 0) * 0.25], () => 0.15 * Math.max(0, Math.sin(elapsed * 3)));
        skel.update();
        const t = crowd.update(dt, camera.position);
        statusNote = `Agents=${t.totalAgents} Rendered=${t.renderedInstances} LOD0=${t.tier0FullCount} LOD1=${t.tier1ReducedCount} LOD2=${t.tier2BillboardCount}`;
      });
    },
  },
  {
    id: 7,
    caption: '08 NavMesh Funnel Pathing & Off-Mesh Links — Cost-weighted triangle NavMesh corridor smoothing & dynamic obstacle carving.',
    camPos: [0, 22, 22],
    camTarget: [0, 0, 0],
    build(ctx) {
      const ground = new Mesh(
        ctx.track(new PlaneGeometry(36, 36, 4, 4)),
        ctx.track(new MeshStandardMaterial({ color: 0x26313d, roughness: 0.9 })),
      );
      ground.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      ctx.root.add(ground);

      const navMesh = NavMesh.fromGrid(
        14,
        14,
        2.0,
        () => 0,
        (wx, wz) => (Math.abs(wx) < 2.5 && Math.abs(wz) < 6 ? 'hazard' : Math.abs(wz) < 2.2 ? 'road' : 'walkable'),
        -14,
        -14,
      );

      let obstacleActive = true;
      navMesh.addObstacle({ id: 'center_block', centerX: 0, centerZ: 0, radius: 3.6, active: true });

      const pillarMat = ctx.track(new MeshStandardMaterial({ color: 0xd94848, roughness: 0.5 }));
      const pillarMesh = new Mesh(ctx.track(new CylinderGeometry(3.4, 3.4, 1.5, 24)), pillarMat);
      pillarMesh.position.set(0, 0.75, 0);
      ctx.root.add(pillarMesh);

      const markerGroup = new Group();
      ctx.root.add(markerGroup);
      const wpGeo = ctx.track(new SphereGeometry(0.32, 12, 10));
      const wpMat = ctx.track(new MeshStandardMaterial({ color: 0x62f29c, roughness: 0.35 }));

      const rebuildPathMarkers = () => {
        while (markerGroup.children.length > 0) {
          markerGroup.remove(markerGroup.children[0]!);
        }
        const path = navMesh.findPath(new Vector3(-11, 0, -11), new Vector3(11, 0, 11)) ?? [];
        for (const p of path) {
          const m = new Mesh(wpGeo, wpMat);
          m.position.set(p.x, 0.35, p.z);
          markerGroup.add(m);
        }
        statusNote = `NavPolys=${navMesh.polygons.length} FunnelWaypoints=${path.length} Obstacle=${obstacleActive ? 'BLOCKED' : 'OPEN'}`;
      };
      rebuildPathMarkers();

      ctx.setAction('Toggle Dynamic Nav Obstacle', () => {
        obstacleActive = !obstacleActive;
        pillarMesh.visible = obstacleActive;
        navMesh.addObstacle({ id: 'center_block', centerX: 0, centerZ: 0, radius: 3.6, active: obstacleActive });
        rebuildPathMarkers();
      });
    },
  },
  {
    id: 8,
    caption: '09 SH L2 Light Probes, Raycast Lightmaps & Clustered Light Grid — Indirect bounce probe sampling, UV bake & light assignment.',
    camPos: [0, 8, 15],
    camTarget: [0, 2.5, 0],
    build(ctx, sc) {
      const boxGeo = ctx.track(createChamferedBoxGeometry(3.2, 3.2, 3.2, 0.1));
      const lmBuffer = bakeLightmapBuffer(boxGeo, 64, 64, [sun]);
      const lmTex = ctx.track(new DataTexture(lmBuffer.width, lmBuffer.height, lmBuffer.rgbaBytes, { colorSpace: 'srgb' }));
      const cubeMesh = new Mesh(boxGeo, ctx.track(new MeshStandardMaterial({ color: 0xffffff, map: lmTex, roughness: 0.65 })));
      cubeMesh.position.set(0, 1.8, 0);
      ctx.root.add(cubeMesh);

      const warmPt = new PointLight(0xff9b42, 8, 14); warmPt.position.set(-4, 3.2, 2);
      const coolPt = new PointLight(0x4cb8ff, 8, 14); coolPt.position.set(4, 3.2, -2);
      ctx.root.add(warmPt, coolPt);

      const probeGrid = new LightProbeGrid(new Vector3(-6, 1, -4), 4.0, 4, 2, 3);
      probeGrid.bakeFromScene(sc, 14);

      const probeGeo = ctx.track(new SphereGeometry(0.42, 18, 14));
      const probeMeshes: Array<{ mesh: Mesh; mat: MeshStandardMaterial; pos: Vector3 }> = [];
      const nUp = new Vector3(0, 1, 0);
      for (let z = 0; z < 3; z++) {
        for (let y = 0; y < 2; y++) {
          for (let x = 0; x < 4; x++) {
            const pos = new Vector3(-6 + x * 4, 1 + y * 4, -4 + z * 4);
            const col = probeGrid.sampleIrradiance(pos, nUp);
            const mat = ctx.track(new MeshStandardMaterial({ color: col, roughness: 0.4 }));
            const m = new Mesh(probeGeo, mat);
            m.position.copy(pos);
            ctx.root.add(m);
            probeMeshes.push({ mesh: m, mat, pos });
          }
        }
      }

      const clusterGrid = new ClusteredLightGrid(8, 6, 8, 0.2, 80);
      const assigned = clusterGrid.assignLights(
        [
          { id: 0, viewX: -3, viewY: 1, viewZ: 12, radius: 7 },
          { id: 1, viewX: 3, viewY: 1, viewZ: 14, radius: 7 },
        ],
        Math.tan((camera.fov * Math.PI) / 360),
        camera.aspect,
      );

      statusNote = `Probes=${probeGrid.probes.length} BakedLM=${(lmBuffer.coverageFraction * 100).toFixed(0)}% ClusterSlots=${assigned}`;
      ctx.setAction('Re-Bake Probe Grid', () => {
        probeGrid.bakeFromScene(sc, 14);
        for (const p of probeMeshes) {
          probeGrid.sampleIrradiance(p.pos, nUp, p.mat.color);
        }
      });
    },
  },
  {
    id: 9,
    caption: '10 Cinematic Camera Rail, Editor Transform Gizmo & Asset QA — Catmull-Rom dolly, snapped transform gizmo, acoustics & auditAssetQuality.',
    camPos: [0, 5.5, 13],
    camTarget: [0, 1.8, 0],
    build(ctx, sc) {
      dofPass.enabled = true;
      const maps = ctx.track(generatePbrMaterialMaps('steel', 256, 88));
      const boxGeo = ctx.track(createChamferedBoxGeometry(2.0, 2.0, 2.0, 0.12));
      boxGeo.computeTangents();
      const targetMesh = new Mesh(
        boxGeo,
        ctx.track(new MeshPhysicalMaterial({ color: 0xe2c06b, map: maps.albedo, normalMap: maps.normal, metalness: 0.85, roughness: 0.24 })),
      );
      targetMesh.name = 'EditorTargetCrate';
      targetMesh.position.set(0, 1.6, 0);
      targetMesh.castShadow = true;
      ctx.root.add(targetMesh);

      const floor = new Mesh(
        ctx.track(new PlaneGeometry(28, 28, 4, 4)),
        ctx.track(new MeshStandardMaterial({ color: 0x353c48, roughness: 0.85 })),
      );
      floor.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      ctx.root.add(floor);

      const door = new InteractiveDoor('HangarDoor', targetMesh, 90);
      const gizmo = new TransformGizmoSolver();
      gizmo.translateSnap = 0.5;
      gizmo.rotateSnapDeg = 15;

      const shakeRig = new CameraShakeAndRecoilRig();
      const rail = new CameraRail(
        [new Vector3(-8, 4.5, 9), new Vector3(-2, 3.2, 6.5), new Vector3(5, 4.8, 7.5), new Vector3(8, 3.0, 10)],
        [new Vector3(0, 1.6, 0), new Vector3(0, 1.6, 0)],
      );

      ctx.setAction('Snap Gizmo + Recoil Pulse', () => {
        gizmo.applyTranslationDrag(targetMesh, 'x', new Vector3(targetMesh.position.x > 1.5 ? -2 : 0.5, 0, 0));
        door.toggle();
        shakeRig.addTrauma(0.6);
        shakeRig.addWeaponRecoil(0.06, 0.02);
        const qa = auditAssetQuality(sc);
        const acoustic = evaluateSpatialAcoustics(camera.position, targetMesh.position, [{ minX: -2, maxX: 2, minY: 0, maxY: 4, minZ: 2, maxZ: 3 }]);
        statusNote = `QA=${qa.grade}(${qa.healthScore}) AcousticGain=${acoustic.gainMultiplier.toFixed(2)} LPF=${Math.round(acoustic.lowpassHz)}Hz`;
      });

      ctx.addUpdater((elapsed, dt) => {
        door.update(dt);
        const kick = shakeRig.step(dt);
        if (chkRail.checked) {
          const t = 0.5 + 0.5 * Math.sin(elapsed * 0.45);
          rail.evaluatePosition(t, camera.position);
          camera.position.y += kick.posJitterY;
          camera.lookAt(targetMesh.position);
          camera.fov = focalLengthToVerticalFovDeg(35 + Math.sin(elapsed) * 6);
          camera.updateProjectionMatrix();
        }
      });
    },
  },
];

function clearScenario(): void {
  scene.remove(rootGroup);
  for (const d of disposables) d.dispose();
  disposables = [];
  updaters = [];
  currentAction = null;
  dofPass.enabled = false;
  camera.fov = 48;
  camera.updateProjectionMatrix();
  rootGroup = new Group();
  scene.add(rootGroup);
}

function loadScenario(index: number): void {
  activeIdx = ((index % scenarios.length) + scenarios.length) % scenarios.length;
  selScenario.value = String(activeIdx);
  clearScenario();
  statusNote = '';
  const def = scenarios[activeIdx]!;
  const ctx: ScenarioContext = {
    root: rootGroup,
    track<T extends Disposable>(res: T): T {
      disposables.push(res);
      return res;
    },
    addUpdater(fn) {
      updaters.push(fn);
    },
    setAction(label, fn) {
      btnAction.textContent = label;
      currentAction = fn;
    },
  };
  def.build(ctx, scene);
  camera.position.set(def.camPos[0], def.camPos[1], def.camPos[2]);
  orbit.target.set(def.camTarget[0], def.camTarget[1], def.camTarget[2]);
  orbit.update();
  captionEl.textContent = def.caption;
}

selScenario.addEventListener('change', () => loadScenario(Number(selScenario.value)));
btnPrev.addEventListener('click', () => loadScenario(activeIdx - 1));
btnNext.addEventListener('click', () => loadScenario(activeIdx + 1));
btnAction.addEventListener('click', () => currentAction?.());
btnAudit.addEventListener('click', () => {
  const rep = auditAssetQuality(scene);
  statusNote = `AssetQA: ${rep.grade} (${rep.healthScore}/100) Meshes=${rep.totalMeshes} Tris=${rep.totalTriangles} Issues=${rep.findings.length}`;
});
window.addEventListener('resize', () => {
  const { width, height } = resizeViewport();
  engine.resize(width, height);
});

loadScenario(0);

const profiler = new Profiler(60);
const glr = engine.getRenderer() as WebGL2Renderer | null;
let elapsed = 0;
let fpsAcc = 0;
let fpsFrames = 0;
let fps = 60;

const loop: ECSSystem = {
  id: 'Phase2LabsLoop',
  update(_w, dt) {
    profiler.beginFrame();
    elapsed += dt;
    fpsAcc += dt;
    fpsFrames++;
    if (fpsAcc >= 0.4) {
      fps = Math.round(fpsFrames / fpsAcc);
      fpsAcc = 0;
      fpsFrames = 0;
    }
    atmosphere.update(dt);
    for (const u of updaters) u(elapsed, dt);
    profiler.endFrame();
    const snap = profiler.getSnapshot();
    diagEl.textContent =
      `Scene ${activeIdx + 1}/10 | FPS: ${fps} (${snap.avgFrameMs.toFixed(2)}ms) | ` +
      `Draws: ${glr?.info.drawCalls ?? 0} | Tris: ${glr?.info.triangles ?? 0} | ` +
      (statusNote ? statusNote : 'Ready');
  },
};
engine.systems.add(loop);
engine.start();

(window as unknown as Record<string, unknown>).__AETHER_PHASE2__ = {
  setScenario: (i: number) => loadScenario(i),
  triggerAction: () => currentAction?.(),
  auditScene: () => auditAssetQuality(scene),
  getStats: () => ({
    scenario: activeIdx,
    fps,
    drawCalls: glr?.info.drawCalls ?? 0,
    triangles: glr?.info.triangles ?? 0,
    statusNote,
  }),
};
