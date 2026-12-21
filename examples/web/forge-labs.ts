import {
  BloomPass,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  ClothSimulation,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  NurbsSurface,
  OrbitControls,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Scene,
  ToneMappingPass,
  Vector3,
  WebGL2Renderer,
  analyzeGeometryQuality,
  computeVertexCacheAcmr,
  createBoulderGeometry,
  createCadSketchSolidGeometry,
  createChamferedBoxGeometry,
  createSweepGeometry,
  generateGeometryLodLevels,
  measureGeometryDimensions,
  optimizeVertexCacheIndices,
  type ECSSystem,
} from '@aether3d/engine';
import {
  EditableMesh,
  FORGE_API_REGISTRY,
  GeometryGraph,
  LatticeCage3D,
  ModelAssembly,
  ModifierStack,
  SculptMesh,
  applyAnalyticDeformer,
  bisectMeshPlane,
  booleanDifference,
  buildWeightedNormalGeometry,
  createCableCatenaryGeometry,
  createCharacterBaseMannequinGeometry,
  createDetailedDoorFrameAssemblyGeometry,
  createElectricalControlPanelGeometry,
  createFirearmAttachmentPodGeometry,
  createHingeAssemblyGeometry,
  createIndustrialValveUnitGeometry,
  createModernChairGeometry,
  createModularBuildingWallGeometry,
  createProceduralTreeAssemblyGeometry,
  createRivetedSeamStripGeometry,
  createSciFiBulkheadModuleGeometry,
  createSculptedCreatureShellGeometry,
  createSpringCoilGeometry,
  createSpurGearGeometry,
  createStratifiedRockGeometry,
  createStylizedAnimeHeadAndHairGeometry,
  createThreadedScrewGeometry,
  detectMeshPoles,
  generateProceduralBuildingGeometry,
  loopCutQuadRing,
  runAssetForgePipeline,
  voxelRemeshSurface,
} from '@aether3d/modeling';
import { EditorHistory, ModelingWorkspaceSession } from '@aether3d/editor';
import { exportMeshWithDiagnostics } from '@aether3d/exporters';
import { parsePly } from '@aether3d/loaders';
import { bakeHighToLowMaps, generatePbrMaterialMaps, unwrapMeshConformalAndPack } from '@aether3d/textures';
import { DEFAULT_CUSTOMIZATION, buildDetailedVehicle, computeEffectiveVehicleSpec } from '@aether3d/vehicles';

interface Disposable {
  dispose(): void;
}

interface ForgeContext {
  readonly root: Group;
  readonly track: <T extends Disposable>(res: T) => T;
  readonly addUpdater: (fn: (elapsed: number, dt: number) => void) => void;
  setAction: (label: string, fn: () => void) => void;
  setExportTarget: (mesh: Mesh) => void;
}

interface ForgeScenario {
  readonly id: number;
  readonly caption: string;
  readonly camPos: readonly [number, number, number];
  readonly camTarget: readonly [number, number, number];
  readonly build: (ctx: ForgeContext) => void;
}

const canvas = document.getElementById('forge-canvas') as HTMLCanvasElement;
const selScene = document.getElementById('sel-scene') as HTMLSelectElement;
const btnPrev = document.getElementById('btn-prev') as HTMLButtonElement;
const btnNext = document.getElementById('btn-next') as HTMLButtonElement;
const btnOp = document.getElementById('btn-op') as HTMLButtonElement;
const selMode = document.getElementById('sel-mode') as HTMLSelectElement;
const btnExportPly = document.getElementById('btn-export-ply') as HTMLButtonElement;
const captionEl = document.getElementById('forge-caption') as HTMLElement;
const diagEl = document.getElementById('forge-diag') as HTMLElement;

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

const bloomPass = new BloomPass({ threshold: 0.94, strength: 0.28, radius: 0.45 });
const tonePass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.06, contrast: 1.04, saturation: 1.06 });
const fxaaPass = new FXAAPass();

const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: canvas.width,
  height: canvas.height,
});
composer.addPass(bloomPass).addPass(tonePass).addPass(fxaaPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.skyAtmosphere = true;

const camera = new PerspectiveCamera(46, canvas.width / canvas.height, 0.08, 400);
camera.position.set(0, 3.5, 8);
scene.activeCamera = camera;
scene.add(camera);
const orbit = new OrbitControls(camera, canvas, {
  minDistance: 2.0,
  maxDistance: 120,
  maxPolarAngle: Math.PI * 0.49,
});
engine.setScene(scene);
engine.setCamera(camera);

const sun = new DirectionalLight(0xfff0da, 3.0);
sun.position.set(16, 28, 18);
sun.castShadow = true;
scene.add(sun);
scene.add(new HemisphereLight(0x88b4e6, 0x2f2820, 0.55));
const rimLight = new PointLight(0x7ac4ff, 14, 24);
rimLight.position.set(-4, 5, -5);
scene.add(rimLight);

const studioFloorMat = new MeshStandardMaterial({ color: 0x262e3a, roughness: 0.86, metalness: 0.08 });
const studioFloor = new Mesh(new PlaneGeometry(60, 60, 4, 4), studioFloorMat);
studioFloor.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
studioFloor.receiveShadow = true;
scene.add(studioFloor);

const workspace = new ModelingWorkspaceSession();
const history = new EditorHistory();
const activeRoot = new Group();
scene.add(activeRoot);

let trackedDisposables: Disposable[] = [];
let sceneUpdaters: Array<(elapsed: number, dt: number) => void> = [];
let currentActionFn: () => void = () => {};
let exportTargetMesh: Mesh | null = null;
let statusNote = '';

function addStudioPlinth(root: Group, track: <T extends Disposable>(r: T) => T, w = 4.2, d = 4.2): void {
  const plinth = new Mesh(
    track(createChamferedBoxGeometry(w, 0.14, d, 0.03)),
    track(new MeshStandardMaterial({ color: 0x333c4b, roughness: 0.52, metalness: 0.45 })),
  );
  plinth.position.set(0, -0.07, 0);
  plinth.receiveShadow = true;
  root.add(plinth);
}

const SCENARIOS: ForgeScenario[] = [
  {
    id: 0,
    caption: '01 Automotive Body & NURBS Surface — Multi-part @aether3d/vehicles chassis + rational NurbsSurface aero wing.',
    camPos: [4.2, 2.2, 5.2],
    camTarget: [0, 0.85, 0],
    build(ctx) {
      const carSpec = computeEffectiveVehicleSpec({
        ...DEFAULT_CUSTOMIZATION,
        vehicleId: 'supercar',
        paintHex: 0xc92834,
        paintFinish: 'metallic',
      });
      const rig = buildDetailedVehicle(
        carSpec,
        { ...DEFAULT_CUSTOMIZATION, vehicleId: 'supercar', paintHex: 0xc92834, rimStyle: 'mesh_10' },
        true,
      );
      ctx.root.add(rig.root);
      rig.root.traverse((n) => {
        if (n instanceof Mesh) ctx.setExportTarget(n);
      });

      // Custom rational NURBS contoured aero canopy beside the coupe
      const nurbs = new NurbsSurface(
        [
          [{ x: -0.9, y: 0.1, z: -0.5, weight: 1 }, { x: 0, y: 0.45, z: -0.5, weight: 1.8 }, { x: 0.9, y: 0.1, z: -0.5, weight: 1 }],
          [{ x: -0.95, y: 0.25, z: 0, weight: 1 }, { x: 0, y: 0.72, z: 0, weight: 2.0 }, { x: 0.95, y: 0.25, z: 0, weight: 1 }],
          [{ x: -0.85, y: 0.08, z: 0.5, weight: 1 }, { x: 0, y: 0.36, z: 0.5, weight: 1.5 }, { x: 0.85, y: 0.08, z: 0.5, weight: 1 }],
        ],
        2,
        2,
      );
      const wingGeo = ctx.track(nurbs.toBufferGeometry(18, 18));
      const wing = new Mesh(
        wingGeo,
        ctx.track(new MeshPhysicalMaterial({ color: 0xd03040, roughness: 0.18, metalness: 0.75, clearcoat: 1 })),
      );
      wing.position.set(2.8, 0.45, 0);
      ctx.root.add(wing);
      statusNote = `Coupe Parts & NURBS Wing Verts=${wingGeo.getAttribute('position')!.count}`;
    },
  },
  {
    id: 1,
    caption: '02 Mechanical Gear, Spring & Valve Assembly — Involute gear train meshing + swept coil spring + valve unit.',
    camPos: [2.2, 2.0, 3.2],
    camTarget: [0, 0.7, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 3.6, 2.6);
      const brass = ctx.track(new MeshPhysicalMaterial({ color: 0xd8a84a, roughness: 0.26, metalness: 0.92 }));
      const steel = ctx.track(new MeshPhysicalMaterial({ color: 0x8ea0b5, roughness: 0.3, metalness: 0.88 }));

      const gearA = new Mesh(ctx.track(createSpurGearGeometry(0.55, 18, 0.12)), brass);
      gearA.position.set(-0.48, 0.75, 0);
      const gearB = new Mesh(ctx.track(createSpurGearGeometry(0.38, 12, 0.12)), steel);
      gearB.position.set(0.45, 0.75, 0);
      const spring = new Mesh(ctx.track(createSpringCoilGeometry(0.16, 0.8, 6, 0.024)), steel);
      spring.position.set(1.2, 0.05, 0);
      const valve = new Mesh(ctx.track(createIndustrialValveUnitGeometry()), brass);
      valve.position.set(-1.15, 0.55, 0.2);
      const hinge = new Mesh(ctx.track(createHingeAssemblyGeometry(0.32, 0.14)), steel);
      hinge.position.set(0, 0.25, 0.85);
      ctx.root.add(gearA, gearB, spring, valve, hinge);
      ctx.setExportTarget(gearA);

      ctx.addUpdater((elapsed) => {
        gearA.setRotationFromEuler(new Euler(0, 0, elapsed * 0.85));
        gearB.setRotationFromEuler(new Euler(0, 0, -elapsed * 0.85 * 1.5 + 0.18));
      });
      statusNote = `Meshing Gears + Valve + Helical Spring`;
    },
  },
  {
    id: 2,
    caption: '03 Hard-Surface Equipment & Sockets — ModelAssembly socket attachment of firearm pod, electrical cabinet & screws.',
    camPos: [2.4, 1.8, 3.2],
    camTarget: [0, 0.85, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 4.2, 2.8);
      const assembly = new ModelAssembly();
      assembly.addSocket('pod_mount', new Vector3(0, 1.38, 0.22));
      assembly.addSocket('bolt_a', new Vector3(-0.35, 1.38, 0.25), new Euler(Math.PI / 2, 0, 0));
      assembly.addPart({ id: 'panel', geometry: createElectricalControlPanelGeometry(0.95, 1.45, 0.42), position: new Vector3(-0.9, 0.75, 0) });
      assembly.addPart({ id: 'pod', geometry: createFirearmAttachmentPodGeometry(), socketName: 'pod_mount' });
      assembly.addPart({ id: 'screw', geometry: createThreadedScrewGeometry(0.025, 0.14, 0.015), socketName: 'bolt_a' });
      const mergedGeo = ctx.track(assembly.buildMergedGeometry());
      const mat = ctx.track(new MeshPhysicalMaterial({ color: 0x627082, roughness: 0.34, metalness: 0.78 }));
      const mesh = new Mesh(mergedGeo, mat);
      ctx.root.add(mesh);
      const extraPanel = new Mesh(ctx.track(createElectricalControlPanelGeometry(0.85, 1.35, 0.38)), mat);
      extraPanel.position.set(1.05, 0.7, 0);
      ctx.root.add(extraPanel);
      ctx.setExportTarget(mesh);
      const dims = measureGeometryDimensions(mergedGeo, 'm');
      statusNote = `ModelAssembly Bounds=${dims.width}x${dims.height}x${dims.depth}m Sockets=${assembly.sockets.size}`;
      assembly.dispose();
    },
  },
  {
    id: 3,
    caption: '04 Realistic Industrial Building — Multi-floor warehouse shell + detailed framed door assembly + flanged pipes.',
    camPos: [9, 6.5, 12],
    camTarget: [0, 3, 0],
    build(ctx) {
      const bld = ctx.track(
        generateProceduralBuildingGeometry({
          kind: 'industrial',
          width: 7.5,
          depth: 6.2,
          floors: 2,
          floorHeight: 3.1,
          includeInterior: true,
          includeRooftopDetails: true,
          seed: 44,
        }),
      );
      const concrete = ctx.track(new MeshStandardMaterial({ color: 0x878d96, roughness: 0.85 }));
      const glass = ctx.track(new MeshPhysicalMaterial({ color: 0x99d0ff, roughness: 0.08, transmission: 0.55, alphaMode: 'blend', opacity: 0.72 }));
      const mainM = new Mesh(bld.structureGeometry, concrete);
      const glassM = new Mesh(bld.glassGeometry, glass);
      const roofM = new Mesh(bld.rooftopGeometry, concrete);
      const door = new Mesh(ctx.track(createDetailedDoorFrameAssemblyGeometry(1.4, 2.3)), ctx.track(new MeshStandardMaterial({ color: 0x3b4452, metalness: 0.65, roughness: 0.42 })));
      door.position.set(0, 0, 3.25);
      ctx.root.add(mainM, glassM, roofM, door);
      ctx.setExportTarget(mainM);
      statusNote = `Industrial Building Rooms=${bld.rooms.length} Colliders=${bld.colliders.length}`;
    },
  },
  {
    id: 4,
    caption: '05 Character Base Mesh — Articulated anatomical mannequin proportions + quad pole topology report.',
    camPos: [0.4, 1.3, 2.8],
    camTarget: [0, 0.95, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 2.2, 2.2);
      const geo = ctx.track(createCharacterBaseMannequinGeometry(1.78));
      const mesh = new Mesh(geo, ctx.track(new MeshStandardMaterial({ color: 0xc9b4a6, roughness: 0.65 })));
      ctx.root.add(mesh);
      ctx.setExportTarget(mesh);
      const poles = detectMeshPoles(EditableMesh.fromBufferGeometry(geo, 1e-4));
      statusNote = `CharVerts=${poles.totalVertices} RegQuadVal4=${poles.regularQuadValence4Count} Score=${poles.quadTopologyScore}`;
    },
  },
  {
    id: 5,
    caption: '06 Stylized Anime Character — Tapered Bezier ribbon hair locks, quad contour head & 7-mode MeshToonMaterial.',
    camPos: [0, 0.15, 0.75],
    camTarget: [0, 0.02, 0],
    build(ctx) {
      const { headGeometry, hairGeometry, eyeGeometry } = createStylizedAnimeHeadAndHairGeometry();
      ctx.track(headGeometry); ctx.track(hairGeometry); ctx.track(eyeGeometry);
      const skinMat = ctx.track(new MeshToonMaterial({ color: 0xfad7c4, toonStyle: 'skin', bands: 3, outlineWidth: 1.5, outlineColor: 0x452b29 }));
      const hairMat = ctx.track(new MeshToonMaterial({ color: 0x3f6fe8, toonStyle: 'hair', bands: 4, hairHighlightShift: 0.22, outlineWidth: 1.6 }));
      const eyeMat = ctx.track(new MeshToonMaterial({ color: 0x2e8cf8, toonStyle: 'eye', bands: 3, outlineWidth: 0 }));

      const head = new Mesh(headGeometry, skinMat);
      const hair = new Mesh(hairGeometry, hairMat);
      const eyes = new Mesh(eyeGeometry, eyeMat);
      ctx.root.add(head, hair, eyes);
      ctx.setExportTarget(head);
      ctx.addUpdater((elapsed) => {
        ctx.root.setRotationFromEuler(new Euler(0, Math.sin(elapsed * 0.7) * 0.4, 0));
      });
      statusNote = `Anime Quad Head + Ribbon Hair + Dual Iris Catchlight Mesh`;
    },
  },
  {
    id: 6,
    caption: '07 Sculpted Organic Creature — Live SculptMesh symmetry brushes (Draw, Clay, Crease, Inflate, Smooth) + layers.',
    camPos: [1.8, 1.4, 2.8],
    camTarget: [0, 0.25, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 3.2, 3.2);
      const base = EditableMesh.fromBufferGeometry(ctx.track(createSculptedCreatureShellGeometry()), 1e-4);
      const sculpt = new SculptMesh(base);
      sculpt.symmetryX = true;
      sculpt.addLayer('horns', 1.0);
      sculpt.applyBrushStroke({ kind: 'inflate', hitPosition: new Vector3(0.45, 0.4, 0.5), hitNormal: new Vector3(0.4, 0.9, 0.2), radius: 0.55, strength: 0.55 });
      sculpt.applyBrushStroke({ kind: 'crease', hitPosition: new Vector3(0.25, 0.35, -0.35), hitNormal: new Vector3(0, 1, 0), radius: 0.6, strength: 0.42 });

      const mat = ctx.track(new MeshStandardMaterial({ color: 0x62805e, roughness: 0.62, metalness: 0.08 }));
      let mesh = new Mesh(ctx.track(buildWeightedNormalGeometry(sculpt.toEditableMesh(), 45)), mat);
      mesh.position.set(0, 0.45, 0);
      ctx.root.add(mesh);
      ctx.setExportTarget(mesh);

      ctx.setAction('Stamp Symmetry Sculpt Stroke', () => {
        sculpt.applyBrushStroke({ kind: 'draw', hitPosition: new Vector3(0.35, 0.48, 0.1), hitNormal: new Vector3(0, 1, 0), radius: 0.5, strength: 0.45 });
        const nextGeo = ctx.track(buildWeightedNormalGeometry(sculpt.toEditableMesh(), 45));
        mesh.geometry = nextGeo;
        ctx.setExportTarget(mesh);
        statusNote = `Sculpt Layer="${Array.from(sculpt.layers.keys()).join(',')}" Verts=${sculpt.vertices.length}`;
      });
      statusNote = `Symmetry X SculptMesh Verts=${sculpt.vertices.length} Layers=${sculpt.layers.size}`;
    },
  },
  {
    id: 7,
    caption: '08 Procedural Forest — Multi-seed branching trunk sweeps + canopy clusters + catenary vines.',
    camPos: [5.5, 4.2, 8.5],
    camTarget: [0, 2.2, 0],
    build(ctx) {
      const mat = ctx.track(new MeshStandardMaterial({ color: 0x5c7c4a, roughness: 0.85 }));
      const vineMat = ctx.track(new MeshStandardMaterial({ color: 0x3b4d2a, roughness: 0.9 }));
      for (let i = -1; i <= 1; i++) {
        const treeGeo = ctx.track(createProceduralTreeAssemblyGeometry(i + 4));
        const t = new Mesh(treeGeo, mat);
        t.position.set(i * 3.4, 0, Math.abs(i) * -1.4);
        ctx.root.add(t);
        if (i === 0) ctx.setExportTarget(t);
      }
      const vine = new Mesh(ctx.track(createCableCatenaryGeometry(new Vector3(-3.4, 3.2, -1.4), new Vector3(0, 3.4, 0), 0.75, 0.04)), vineMat);
      ctx.root.add(vine);
      statusNote = `3 Multi-Branch Trees + Catenary Vine Sweep`;
    },
  },
  {
    id: 8,
    caption: '09 Stratified Rocks & Cliffs — Procedural jagged boulders + stratified cliff shelf geometry.',
    camPos: [3.2, 2.4, 4.4],
    camTarget: [0, 0.8, 0],
    build(ctx) {
      const stoneMaps = ctx.track(generatePbrMaterialMaps('concrete', 128, 77));
      const rockMat = ctx.track(new MeshStandardMaterial({ color: 0x8a8780, map: stoneMaps.albedo, normalMap: stoneMaps.normal, roughness: 0.92 }));
      const cliff = new Mesh(ctx.track(createStratifiedRockGeometry({ radiusX: 1.5, radiusY: 1.0, radiusZ: 1.1, ridgeStrength: 0.35, seed: 31 })), rockMat);
      cliff.position.set(-1.1, 0.9, 0);
      const boulder = new Mesh(ctx.track(createBoulderGeometry({ radius: 0.85, subdivisions: 2, seed: 12 })), rockMat);
      boulder.position.set(1.5, 0.7, 0.3);
      ctx.root.add(cliff, boulder);
      ctx.setExportTarget(cliff);
      statusNote = `Stratified Rock + Voronoi Boulder Geometry`;
    },
  },
  {
    id: 9,
    caption: '10 Architectural Facade & CAD Solid — Filleted CAD extrusion profile + modular facade wall + stairs.',
    camPos: [3.4, 2.8, 4.8],
    camTarget: [0, 1.3, 0],
    build(ctx) {
      const mat = ctx.track(new MeshStandardMaterial({ color: 0xaab4c0, roughness: 0.65, metalness: 0.15 }));
      const wall = new Mesh(ctx.track(createModularBuildingWallGeometry({ width: 3.4, height: 2.8, thickness: 0.3, hasWindow: true })), mat);
      wall.position.set(-0.6, 0, -0.5);
      const cadTrim = new Mesh(
        ctx.track(createCadSketchSolidGeometry({
          points2d: [[-1000, -400], [1000, -400], [1200, 400], [-1200, 400]],
          unit: 'mm',
          thickness: 140,
          filletRadius: 180,
          bevelSize: 22,
        })),
        ctx.track(new MeshPhysicalMaterial({ color: 0x4b749f, roughness: 0.3, metalness: 0.7 })),
      );
      cadTrim.position.set(1.5, 0.15, 0.9);
      ctx.root.add(wall, cadTrim);
      ctx.setExportTarget(cadTrim);
      const dims = measureGeometryDimensions(cadTrim.geometry, 'mm');
      statusNote = `CAD Bracket=${dims.width}x${dims.height}x${dims.depth}mm + Modular Facade`;
    },
  },
  {
    id: 10,
    caption: '11 Procedural Sci-Fi Structure — Chamfered bulkhead bay with louvered grille, riveted trim & conduits.',
    camPos: [2.2, 2.0, 4.2],
    camTarget: [0, 1.4, 0],
    build(ctx) {
      const bulkhead = new Mesh(
        ctx.track(createSciFiBulkheadModuleGeometry(3.4, 3.0)),
        ctx.track(new MeshPhysicalMaterial({ color: 0x4e5c70, roughness: 0.32, metalness: 0.85, clearcoat: 0.35 })),
      );
      bulkhead.position.set(0, 1.5, 0);
      ctx.root.add(bulkhead);
      ctx.setExportTarget(bulkhead);
      statusNote = `Sci-Fi Bulkhead Module Tris=${Math.floor((bulkhead.geometry.index?.length ?? 0) / 3)}`;
    },
  },
  {
    id: 11,
    caption: '12 Detailed Furniture & Swept Frame — Ergonomic chair with tubular Bishop sweep frame & CAD desk top.',
    camPos: [1.8, 1.4, 2.2],
    camTarget: [0, 0.6, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 3.2, 2.4);
      const chair = new Mesh(
        ctx.track(createModernChairGeometry()),
        ctx.track(new MeshPhysicalMaterial({ color: 0x465878, roughness: 0.42, sheen: 0.5 })),
      );
      chair.position.set(-0.6, 0, 0.15);
      const desk = new Mesh(
        ctx.track(createCadSketchSolidGeometry({ points2d: [[-0.8, -0.45], [0.8, -0.45], [0.8, 0.45], [-0.8, 0.45]], thickness: 0.06, filletRadius: 0.1, bevelSize: 0.012 })),
        ctx.track(new MeshStandardMaterial({ color: 0x7c5b40, roughness: 0.58 })),
      );
      desk.position.set(0.6, 0.74, -0.1);
      ctx.root.add(chair, desk);
      ctx.setExportTarget(chair);
      statusNote = `Swept Chair Frame + Filleted Studio Desk Top`;
    },
  },
  {
    id: 12,
    caption: '13 Cloth Simulation & FFD Lattice — Live wind-driven ClothSimulation + LatticeCage3D FFD deformed pillar.',
    camPos: [0.5, 2.0, 5.2],
    camTarget: [0, 1.2, 0],
    build(ctx) {
      const cloth = new ClothSimulation(14, 14, 2.4, 2.4, true);
      const cGeo = ctx.track(new BufferGeometry());
      cGeo.setAttribute('position', new BufferAttribute(cloth.positions, 3));
      const cIdx: number[] = [];
      for (let y = 0; y < cloth.rows - 1; y++) {
        for (let x = 0; x < cloth.cols - 1; x++) {
          const a = y * cloth.cols + x, b = a + 1, c = a + cloth.cols, d = c + 1;
          cIdx.push(a, c, b, b, c, d);
        }
      }
      cGeo.setIndex(cIdx);
      cGeo.computeVertexNormals();
      const banner = new Mesh(cGeo, ctx.track(new MeshPhysicalMaterial({ color: 0xd94848, roughness: 0.75, sheen: 0.8 })));
      banner.position.set(-1.3, 0.5, 0);

      // FFD LatticeCage3D tapering a subdivided cage
      const box = EditableMesh.createBox(0.9, 1.8, 0.9).subdivide();
      const lattice = new LatticeCage3D(new Vector3(-0.5, -1.0, -0.5), new Vector3(0.5, 1.0, 0.5), 2, 3, 2);
      lattice.getPoint(1, 2, 1).set(1.0, 1.3, 0.8);
      lattice.getPoint(0, 2, 0).set(-1.0, 1.3, -0.8);
      lattice.deformMesh(box);
      const latMesh = new Mesh(ctx.track(buildWeightedNormalGeometry(box, 40)), ctx.track(new MeshStandardMaterial({ color: 0x5ca4e6, roughness: 0.45 })));
      latMesh.position.set(1.5, 1.2, 0);
      ctx.root.add(banner, latMesh);
      ctx.setExportTarget(latMesh);

      ctx.addUpdater((elapsed, dt) => {
        cloth.step(dt, new Vector3(4.5 + Math.sin(elapsed * 2) * 3.5, 0, 2.5 + Math.cos(elapsed * 1.4) * 2.0), -9.81, 4);
        cGeo.version++;
        cGeo.computeVertexNormals();
      });
      statusNote = `PBD Cloth (${cloth.cols}x${cloth.rows}) + 3D FFD LatticeCage`;
    },
  },
  {
    id: 13,
    caption: '14 High-to-Low Raycast Normal/AO Bake — High-poly Catmull-Clark/Displaced shell baked via cage rays onto 12-tri cube.',
    camPos: [0, 1.6, 3.6],
    camTarget: [0, 0.8, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 3.8, 2.2);
      const hpEdit = EditableMesh.createBox(1.2, 1.2, 1.2).bevelAllEdges(0.14).subdivideCatmullClark(1);
      const hpGeo = ctx.track(hpEdit.toBufferGeometry({ flatShaded: false, computeTangents: true }));
      const lowEdit = EditableMesh.createBox(1.2, 1.2, 1.2);
      const lpRaw = ctx.track(lowEdit.toBufferGeometry({ flatShaded: true, computeTangents: true }));
      const unwrapped = unwrapMeshConformalAndPack(lpRaw, { angleThresholdDeg: 40, textureSize: 64 });
      const lpBakedGeo = ctx.track(new BufferGeometry());
      lpBakedGeo.setAttribute('position', new BufferAttribute(unwrapped.positions, 3));
      lpBakedGeo.setAttribute('normal', new BufferAttribute(unwrapped.normals, 3));
      lpBakedGeo.setAttribute('uv', new BufferAttribute(unwrapped.uvs, 2));
      lpBakedGeo.setIndex(unwrapped.indices);
      lpBakedGeo.computeTangents();

      const baked = ctx.track(bakeHighToLowMaps(hpGeo, lpBakedGeo, { size: 64, aoRays: 4, paddingPixels: 4 }));
      const hiMesh = new Mesh(hpGeo, ctx.track(new MeshStandardMaterial({ color: 0x8ea0b5, roughness: 0.35, metalness: 0.7 })));
      hiMesh.position.set(-1.1, 0.75, 0);
      const lowMesh = new Mesh(
        lpBakedGeo,
        ctx.track(new MeshStandardMaterial({
          color: 0xffffff,
          ...(baked.maps.diffuse ? { map: baked.maps.diffuse } : {}),
          ...(baked.maps.tangentNormal ? { normalMap: baked.maps.tangentNormal } : {}),
          ...(baked.maps.ao ? { aoMap: baked.maps.ao } : {}),
          roughness: 0.38,
        })),
      );
      lowMesh.position.set(1.1, 0.75, 0);
      ctx.root.add(hiMesh, lowMesh);
      ctx.setExportTarget(lowMesh);
      statusNote = `Bake Cov=${(baked.diagnostics.coverageRatio * 100).toFixed(1)}% Hits=${baked.diagnostics.rayHitCount} Skews=${baked.diagnostics.skewedTexelCount}`;
    },
  },
  {
    id: 14,
    caption: '15 Boolean & Remeshing Stress Test — BSP CSG Boolean Difference cutout + Surface-Nets Voxel Remesh clone.',
    camPos: [0, 2.0, 4.4],
    camTarget: [0, 0.8, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 4.2, 2.2);
      const block = EditableMesh.createBox(1.5, 1.5, 1.5);
      const cutter = EditableMesh.createBox(0.85, 2.0, 0.85);
      for (const v of cutter.vertices) v.set(v.x + 0.35, v.y + 0.25, v.z + 0.35);
      const diffEdit = booleanDifference(block, cutter);
      const diffMesh = new Mesh(ctx.track(diffEdit.toBufferGeometry({ flatShaded: true })), ctx.track(new MeshStandardMaterial({ color: 0xdf8246, roughness: 0.4, metalness: 0.35 })));
      diffMesh.position.set(-1.15, 0.85, 0);

      const remeshed = voxelRemeshSurface(diffEdit, 12, 2);
      const remeshM = new Mesh(ctx.track(buildWeightedNormalGeometry(remeshed, 45)), ctx.track(new MeshStandardMaterial({ color: 0x5cb8e6, roughness: 0.42 })));
      remeshM.position.set(1.15, 0.85, 0);
      ctx.root.add(diffMesh, remeshM);
      ctx.setExportTarget(diffMesh);
      statusNote = `CSG Polys=${diffEdit.faces.length} VoxelRemeshVerts=${remeshed.vertices.length}`;
    },
  },
  {
    id: 15,
    caption: '16 High-Poly Editing & QEM LOD — Loop Cut, Plane Bisect, Garland-Heckbert QEM LOD0 vs LOD2 comparison.',
    camPos: [0, 1.8, 4.2],
    camTarget: [0, 0.8, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 4.2, 2.2);
      const edit = EditableMesh.createBox(1.3, 1.3, 1.3);
      loopCutQuadRing(edit, 0, 1, 0.5);
      bisectMeshPlane(edit, new Vector3(0, 0.2, 0), new Vector3(0.4, 1, 0.2), { capFill: true, discardSide: 'positive' });
      const refined = edit.subdivideCatmullClark(2);
      const pipeOut = ctx.track(runAssetForgePipeline({ editableBase: refined, lodRatios: [1.0, 0.35], quantize: false }));

      const hiM = new Mesh(pipeOut.highPolyGeometry, ctx.track(new MeshStandardMaterial({ color: 0x8ad190, roughness: 0.45 })));
      hiM.position.set(-1.15, 0.85, 0);
      const loM = new Mesh(pipeOut.lodLevels[1]!.geometry, ctx.track(new MeshStandardMaterial({ color: 0xd9a84e, roughness: 0.5 })));
      loM.position.set(1.15, 0.85, 0);
      ctx.root.add(hiM, loM);
      ctx.setExportTarget(hiM);

      ctx.setAction('Toggle Edit Slice Undo/Redo', () => {
        workspace.executeEdit(history, edit, 'Bisect Twist', () => {
          bisectMeshPlane(edit, new Vector3(0, -0.1, 0), new Vector3(0, 1, 0), { capFill: false });
        });
        statusNote = `History CanUndo=${history.canUndo} ACMR ${pipeOut.acmrBefore} -> ${pipeOut.acmrAfter}`;
      });
      statusNote = `LOD0=${pipeOut.lodLevels[0]!.triangleCount}t -> LOD1=${pipeOut.lodLevels[1]!.triangleCount}t QEM`;
    },
  },
  {
    id: 16,
    caption: '17 Large Procedural GeometryGraph — Typed Geometry Nodes DAG arraying beveled beams + ModifierStack.',
    camPos: [4.5, 4.0, 7.5],
    camTarget: [2, 1.0, 0],
    build(ctx) {
      const gg = new GeometryGraph()
        .addNode({ id: 'post', kind: 'primitive_box', params: { width: 0.38, height: 2.2, depth: 0.38 } })
        .addNode({ id: 'chamfer', kind: 'bevel', inputs: ['post'], params: { width: 0.05 } })
        .addNode({ id: 'row', kind: 'array_linear', inputs: ['chamfer'], params: { count: 8, dx: 0.9, dy: 0, dz: 0 } })
        .addNode({ id: 'out', kind: 'output', inputs: ['row'], params: {} });

      const meshData = gg.evaluate();
      const geo = ctx.track(meshData.toBufferGeometry({ flatShaded: true }));
      const acmr0 = computeVertexCacheAcmr(geo, 32);
      optimizeVertexCacheIndices(geo, 32);
      const acmr1 = computeVertexCacheAcmr(geo, 32);

      const m = new Mesh(geo, ctx.track(new MeshStandardMaterial({ color: 0x7392b8, roughness: 0.38, metalness: 0.65 })));
      m.position.set(-1.5, 1.1, 0);
      ctx.root.add(m);
      ctx.setExportTarget(m);

      // ModifierStack companion demonstrating non-destructive Mirror+Solidify
      const modStack = new ModifierStack(EditableMesh.createBox(0.7, 0.7, 0.7));
      modStack.addModifier('b1', 'bevel', { width: 0.08 }).addModifier('s1', 'subdivision', { levels: 1 });
      const modMesh = new Mesh(ctx.track(modStack.toBufferGeometry()), ctx.track(new MeshStandardMaterial({ color: 0xe68b4f, roughness: 0.35 })));
      modMesh.position.set(-3.0, 1.1, 0);
      ctx.root.add(modMesh);
      statusNote = `GeometryGraph=${meshData.faces.length}f ACMR=${acmr0.toFixed(2)}->${acmr1.toFixed(2)}`;
    },
  },
  {
    id: 17,
    caption: '18 UV Conformal Unwrap & PLY Lab — Automatic seam unwrap + PCA shelf pack + PLY ASCII roundtrip.',
    camPos: [0, 1.7, 3.6],
    camTarget: [0, 0.85, 0],
    build(ctx) {
      addStudioPlinth(ctx.root, ctx.track, 3.6, 2.2);
      const rawGeo = ctx.track(createCadSketchSolidGeometry({
        points2d: [[-0.5, -0.5], [0.5, -0.5], [0.65, 0.2], [0, 0.6], [-0.65, 0.2]],
        thickness: 0.5,
        filletRadius: 0.08,
        bevelSize: 0.03,
      }));
      const unwrap = unwrapMeshConformalAndPack(rawGeo, { angleThresholdDeg: 35, allowRotation: true, textureSize: 256 });
      const uGeo = ctx.track(new BufferGeometry());
      uGeo.setAttribute('position', new BufferAttribute(unwrap.positions, 3));
      uGeo.setAttribute('normal', new BufferAttribute(unwrap.normals, 3));
      uGeo.setAttribute('uv', new BufferAttribute(unwrap.uvs, 2));
      uGeo.setIndex(unwrap.indices);
      uGeo.computeTangents();

      const plyText = exportMeshWithDiagnostics(uGeo, 'ply_ascii');
      const roundtrip = parsePly(plyText.payload);
      ctx.track(roundtrip.mesh.geometry);
      const meshA = new Mesh(uGeo, ctx.track(new MeshStandardMaterial({ color: 0x5ab4f2, roughness: 0.4 })));
      meshA.position.set(-0.9, 0.85, 0);
      roundtrip.mesh.material = ctx.track(new MeshStandardMaterial({ color: 0x76e08f, roughness: 0.45 }));
      roundtrip.mesh.position.set(0.9, 0.85, 0);
      ctx.root.add(meshA, roundtrip.mesh);
      ctx.setExportTarget(meshA);
      statusNote = `Islands=${unwrap.islands.length} Cov=${(unwrap.metrics.coverageAreaRatio * 100).toFixed(1)}% UDIM=${unwrap.udimTiles.join(',')} PLY=${roundtrip.diagnostics.triangleCount}t`;
    },
  },
];

let currentIndex = 0;

function loadScenario(idx: number): void {
  const safe = ((idx % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
  currentIndex = safe;
  selScene.value = String(safe);

  for (const r of trackedDisposables) {
    try { r.dispose(); } catch { /* ignore */ }
  }
  trackedDisposables = [];
  sceneUpdaters = [];
  while (activeRoot.children.length > 0) activeRoot.remove(activeRoot.children[0]!);
  activeRoot.rotation.set(0, 0, 0, 1);

  const spec = SCENARIOS[safe]!;
  camera.position.set(spec.camPos[0], spec.camPos[1], spec.camPos[2]);
  orbit.target.set(spec.camTarget[0], spec.camTarget[1], spec.camTarget[2]);
  orbit.update();
  captionEl.textContent = spec.caption;
  btnOp.textContent = 'Execute Modeling Op';
  currentActionFn = () => {
    if (exportTargetMesh) {
      const qa = analyzeGeometryQuality(exportTargetMesh.geometry);
      statusNote = `QA Verts=${qa.vertexCount} Tris=${qa.triangleCount} Manifold=${qa.manifold} Tangents=${qa.hasTangents}`;
    }
  };

  spec.build({
    root: activeRoot,
    track<T extends Disposable>(r: T): T {
      trackedDisposables.push(r);
      return r;
    },
    addUpdater(fn) { sceneUpdaters.push(fn); },
    setAction(label, fn) {
      btnOp.textContent = label;
      currentActionFn = fn;
    },
    setExportTarget(mesh) {
      exportTargetMesh = mesh;
    },
  });
}

selScene.addEventListener('change', () => loadScenario(Number(selScene.value)));
btnPrev.addEventListener('click', () => loadScenario(currentIndex - 1));
btnNext.addEventListener('click', () => loadScenario(currentIndex + 1));
btnOp.addEventListener('click', () => currentActionFn());
selMode.addEventListener('change', () => {
  workspace.viewShading = selMode.value === 'wireframe' ? 'wireframe' : 'material';
  if (exportTargetMesh) {
    const qa = analyzeGeometryQuality(exportTargetMesh.geometry);
    statusNote = `Mode=${workspace.viewShading} Verts=${qa.vertexCount} Tris=${qa.triangleCount} Manifold=${qa.manifold}`;
  }
});
btnExportPly.addEventListener('click', () => {
  if (!exportTargetMesh) return;
  const out = exportMeshWithDiagnostics(exportTargetMesh, 'ply_ascii');
  statusNote = `Exported ${out.diagnostics.format} (${out.diagnostics.vertexCount}v/${out.diagnostics.triangleCount}t, attrs=${out.diagnostics.preservedAttributes.join('+')})`;
});

window.addEventListener('resize', () => {
  const { width, height } = resizeViewport();
  engine.resize(width, height);
});

let simElapsed = 0;
const updaterSystem: ECSSystem = {
  id: 'ForgeLabLoop',
  update(_world, dt) {
    simElapsed += dt;
    orbit.update();
    for (const fn of sceneUpdaters) fn(simElapsed, dt);
    const info = (engine.getRenderer() as WebGL2Renderer | null)?.info;
    diagEl.textContent = `${statusNote} | Draws=${info?.drawCalls ?? 0} Tris=${info?.triangles ?? 0} | Registry=${FORGE_API_REGISTRY.length} schemas`;
  },
};
engine.systems.add(updaterSystem);
loadScenario(0);
engine.start();

(window as unknown as Record<string, unknown>).__AETHER_FORGE__ = {
  loadScenario,
  scenarioCount: SCENARIOS.length,
  registry: FORGE_API_REGISTRY,
  workspace,
  history,
  getStats: () => ({
    currentIndex,
    statusNote,
    telemetry: exportTargetMesh ? analyzeGeometryQuality(exportTargetMesh.geometry) : null,
  }),
};
