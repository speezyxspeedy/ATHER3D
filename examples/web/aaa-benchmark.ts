import {
  AetherStudio,
  ArcRotateCamera,
  Bone,
  BoxGeometry,
  CylinderGeometry,
  Euler,
  LookAtConstraint,
  Mesh,
  MeshBuilder,
  MeshStandardMaterial,
  PBRMaterial,
  ProceduralLocomotionSolver,
  Quaternion,
  Skeleton,
  SphereGeometry,
  SpringBoneChain,
  SpringBoneSystem,
  TwoBoneIKSolver,
  Vector3,
  analyzeGeometryQuality,
  createBezierSurfaceGeometry,
  createExtrudedBevelGeometry,
  createLatheProfileGeometry,
  createRealisticPbrMaterial,
  createStylizedToonMaterial,
  defaultKnowledgeBase,
  subdivideSurfaceGeometry,
} from '@aether3d/engine';
import {
  applyImperfectionLayers,
  bakeSurfaceMapsFromHeight,
  computeUvMetrics,
  generateBoxProjectionUvs,
  generatePbrMaterialMaps,
} from '@aether3d/textures';
import {
  DEFAULT_CUSTOMIZATION,
  VEHICLE_CATALOG,
  buildDetailedVehicle,
  evaluateVehicleRigQuality,
} from '@aether3d/vehicles';
import { Heightmap, Noise2D, TerrainChunk } from '@aether3d/terrain';
import { WaterSurface } from '@aether3d/water';

const canvas = document.getElementById('studio-canvas') as HTMLCanvasElement;
const diagEl = document.getElementById('diag-report')!;
const kbSearchEl = document.getElementById('kb-search') as HTMLInputElement;
const kbResultsEl = document.getElementById('kb-results')!;

const studio = new AetherStudio({
  renderer: 'webgl2',
  antialias: true,
  backgroundColor: 0x89aecf,
  skyColor: 0xb6d6ff,
  groundColor: 0x3b4248,
  sunIntensity: 2.35,
});
await studio.initialize(canvas);
studio.enablePostProcessing({
  hdr: true,
  ssao: true,
  ssaoIntensity: 0.5,
  bloom: true,
  bloomStrength: 0.34,
  exposure: 1.08,
  fxaa: true,
  sharpen: 0.18,
});

const arcCam = new ArcRotateCamera(studio.camera, {
  alpha: Math.PI * 0.28,
  beta: Math.PI * 0.36,
  radius: 17.5,
  target: new Vector3(0, 1.2, 0),
}).attachControl(canvas);

// Base Studio Platform Floor
const studioMaps = applyImperfectionLayers(generatePbrMaterialMaps('concrete', 128, 12), {
  edgeWear: 0.2,
  rust: 0.05,
  waterStains: 0.2,
});
const floorGeo = MeshBuilder.CreateGround({ width: 52, depth: 36, subdivisions: 8 });
const floorUv = floorGeo.getAttribute('uv');
if (floorUv) {
  for (let i = 0; i < floorUv.array.length; i++) floorUv.array[i] = (floorUv.array[i] ?? 0) * 14;
}
floorGeo.computeTangents();
const floorMat = new PBRMaterial({
  color: 0xd0d6de,
  map: studioMaps.albedo,
  normalMap: studioMaps.normal,
  metallicRoughnessMap: studioMaps.metallicRoughness,
  roughness: 0.78,
  metalness: 0.08,
});
const floorMesh = new Mesh(floorGeo, floorMat);
floorMesh.receiveShadow = true;
studio.add(floorMesh);

// ---------------------------------------------------------------------------
// A. Automotive Benchmark Zone (Center Left: x = -5.5, z = 0)
// ---------------------------------------------------------------------------
const carSpec = VEHICLE_CATALOG.supercar;
const carCustom = {
  ...DEFAULT_CUSTOMIZATION,
  vehicleId: carSpec.id,
  paintHex: 0xd92638,
  paintFinish: 'metallic' as const,
  rimStyle: 'mesh_10' as const,
  spoilerTier: 2 as const,
};
const carRig = buildDetailedVehicle(carSpec, carCustom, false);
carRig.root.position.set(-5.5, 0.02, 0);
carRig.hoodPivot.setRotationFromEuler(new Euler(-0.48, 0, 0)); // Showcase engine bay + Bezier hood!
carRig.leftDoorPivot.setRotationFromEuler(new Euler(0, 0.58, 0));
studio.add(carRig.root);
const carQuality = evaluateVehicleRigQuality(carRig, carSpec);

// ---------------------------------------------------------------------------
// B. Hard-Surface Mechanical Benchmark Zone (Center: x = 0.5, z = -3.5)
// ---------------------------------------------------------------------------
const flangeGeo = createLatheProfileGeometry(
  [
    { radius: 0.42, y: -0.14 },
    { radius: 0.48, y: -0.18 },
    { radius: 0.92, y: -0.18 },
    { radius: 0.98, y: -0.12 },
    { radius: 0.98, y: 0.12 },
    { radius: 0.92, y: 0.18 },
    { radius: 0.48, y: 0.18 },
    { radius: 0.42, y: 0.14 },
    { radius: 0.42, y: -0.14 },
  ],
  32,
);
flangeGeo.computeTangents();
const wornSteel = applyImperfectionLayers(generatePbrMaterialMaps('steel', 128, 303), {
  edgeWear: 0.72,
  rust: 0.28,
  fingerprints: 0.35,
});
const wornSteelMat = new PBRMaterial({
  color: 0xffffff,
  map: wornSteel.albedo,
  normalMap: wornSteel.normal,
  metallicRoughnessMap: wornSteel.metallicRoughness,
  metalness: 0.92,
  roughness: 0.28,
  clearcoat: 0.25,
});
const flangeMesh = new Mesh(flangeGeo, wornSteelMat);
flangeMesh.position.set(0.5, 1.35, -3.5);
flangeMesh.setRotationFromEuler(new Euler(Math.PI * 0.35, 0.3, 0));
flangeMesh.castShadow = true;

const bracketGeo = createExtrudedBevelGeometry(
  [
    { x: -0.9, y: -0.45 },
    { x: 0.9, y: -0.45 },
    { x: 1.05, y: 0.0 },
    { x: 0.65, y: 0.55 },
    { x: -0.65, y: 0.55 },
    { x: -1.05, y: 0.0 },
  ],
  0.22,
  0.04,
);
bracketGeo.computeTangents();
const bracketMesh = new Mesh(bracketGeo, createRealisticPbrMaterial('brushed_titanium'));
bracketMesh.position.set(0.5, 0.48, -3.5);
bracketMesh.castShadow = true;

// Bezier Patch Canopy Arch beside Hard-Surface Display
const archGrid = Array.from({ length: 4 }, (_, i) =>
  Array.from({ length: 4 }, (_, j) => {
    const x = (i - 1.5) * 0.9;
    const z = (j - 1.5) * 0.9;
    const y = (1 - Math.abs(i - 1.5) * 0.45) * 0.8 + (j === 1 || j === 2 ? 0.25 : 0);
    return new Vector3(x, y, z);
  }),
);
const smoothArchGeo = subdivideSurfaceGeometry(createBezierSurfaceGeometry(archGrid, 12, 12), 1, 0.2);
const archMesh = new Mesh(smoothArchGeo, createRealisticPbrMaterial('automotive_clearcoat', { color: 0x0ea5e9 }));
archMesh.position.set(0.5, 2.25, -3.5);
archMesh.castShadow = true;
studio.add(flangeMesh, bracketMesh, archMesh);

const hardSurfaceDiag = analyzeGeometryQuality(flangeGeo);
const archUvMetrics = computeUvMetrics(
  {
    index: smoothArchGeo.index,
    getAttribute: (name) => smoothArchGeo.getAttribute(name),
  },
  512,
);

// ---------------------------------------------------------------------------
// C. Stylized / Anime Character Showcase (x = 5.5, z = 0)
// ---------------------------------------------------------------------------
const animeRoot = new Bone('animeRoot');
animeRoot.position.set(5.5, 0, 0);
const pelvis = new Bone('pelvis');
pelvis.position.set(0, 0.96, 0);
animeRoot.add(pelvis);
const chest = new Bone('chest');
chest.position.set(0, 0.42, 0);
pelvis.add(chest);
const head = new Bone('head');
head.position.set(0, 0.4, 0);
chest.add(head);
const scarf0 = new Bone('scarf0');
scarf0.position.set(0, 0.14, -0.14);
const scarf1 = new Bone('scarf1');
scarf1.position.set(0, -0.24, -0.05);
const scarf2 = new Bone('scarf2');
scarf2.position.set(0, -0.24, -0.04);
chest.add(scarf0);
scarf0.add(scarf1);
scarf1.add(scarf2);

const hipL = new Bone('hipL'); hipL.position.set(-0.12, -0.05, 0);
const kneeL = new Bone('kneeL'); kneeL.position.set(0, -0.43, 0);
const footL = new Bone('footL'); footL.position.set(0, -0.43, 0);
pelvis.add(hipL); hipL.add(kneeL); kneeL.add(footL);

const hipR = new Bone('hipR'); hipR.position.set(0.12, -0.05, 0);
const kneeR = new Bone('kneeR'); kneeR.position.set(0, -0.43, 0);
const footR = new Bone('footR'); footR.position.set(0, -0.43, 0);
pelvis.add(hipR); hipR.add(kneeR); kneeR.add(footR);

const animeBones = [animeRoot, pelvis, chest, head, scarf0, scarf1, scarf2, hipL, kneeL, footL, hipR, kneeR, footR];
animeBones.forEach((b) => b.captureRestPose());
const animeSkel = new Skeleton(animeBones);

const skinToon = createStylizedToonMaterial('genshin_character');
const hairToon = createStylizedToonMaterial('genshin_hair');
const clothToon = createStylizedToonMaterial('anime_cloth', { color: 0x3b82f6 });

const torsoMesh = new Mesh(MeshBuilder.CreateBox({ width: 0.34, height: 0.42, depth: 0.2 }), clothToon);
torsoMesh.position.set(0, 0.08, 0); torsoMesh.castShadow = true;
chest.add(torsoMesh);

const headMesh = new Mesh(new SphereGeometry(0.14, 18, 14), skinToon);
headMesh.position.set(0, 0.08, 0); headMesh.castShadow = true;
const hairCrown = new Mesh(new SphereGeometry(0.155, 16, 12), hairToon);
hairCrown.position.set(0, 0.13, -0.02);
head.add(headMesh, hairCrown);

for (const b of [hipL, kneeL, hipR, kneeR]) {
  const leg = new Mesh(MeshBuilder.CreateCapsule({ radius: 0.065, height: 0.4 }), clothToon);
  leg.position.set(0, -0.21, 0);
  leg.castShadow = true;
  b.add(leg);
}
for (const s of [scarf0, scarf1, scarf2]) {
  const ribbon = new Mesh(new BoxGeometry(0.24, 0.24, 0.02), createStylizedToonMaterial('anime_cloth', { color: 0xf43f5e, side: 'double' }));
  ribbon.position.set(0, -0.11, 0);
  s.add(ribbon);
}
studio.add(animeRoot);

const animeIk = new TwoBoneIKSolver();
const animeGait = new ProceduralLocomotionSolver();
const animeLook = new LookAtConstraint(0.9, 6.0, Math.PI * 0.4);
const animeSpring = new SpringBoneSystem().addChain(new SpringBoneChain([scarf0, scarf1, scarf2], 0.28, 0.22, -4.0));

// ---------------------------------------------------------------------------
// D. PBR & Texture Baking Showcase Spheres (x = -1..+3, z = 4.2)
// ---------------------------------------------------------------------------
const bakedHeight = new Float32Array(64 * 64);
for (let y = 0; y < 64; y++) {
  for (let x = 0; x < 64; x++) {
    bakedHeight[y * 64 + x] = 0.5 + 0.35 * Math.sin(x * 0.4) * Math.cos(y * 0.4);
  }
}
const bakedMaps = bakeSurfaceMapsFromHeight(bakedHeight, 64, { aoRadius: 3, metalness: 0.8 });

const pbrGalleryMats = [
  createRealisticPbrMaterial('automotive_clearcoat', { color: 0xe11d48 }),
  createRealisticPbrMaterial('brushed_titanium', { normalMap: wornSteel.normal, metallicRoughnessMap: bakedMaps.orm }),
  createRealisticPbrMaterial('subsurface_skin'),
  createRealisticPbrMaterial('anisotropic_silk', { color: 0x6366f1 }),
  createRealisticPbrMaterial('architectural_glass'),
];
pbrGalleryMats.forEach((mat, i) => {
  const sGeo = new SphereGeometry(0.45, 24, 18);
  const sUv = generateBoxProjectionUvs(sGeo, { scale: 1 });
  const uvAttr = sGeo.getAttribute('uv');
  if (uvAttr) uvAttr.array.set(sUv);
  sGeo.computeTangents();
  const sphere = new Mesh(sGeo, mat);
  sphere.position.set(-2.0 + i * 1.35, 0.65, 4.4);
  sphere.castShadow = true;
  studio.add(sphere);
});

// ---------------------------------------------------------------------------
// E. Environment Zone (Terrain Chunk + Stylized Cel Water Pond at x = 8.5, z = -4.5)
// ---------------------------------------------------------------------------
const terrainNoise = new Noise2D(4242);
const hmap = Heightmap.fromNoise(16, 16, terrainNoise, { octaves: 4, scale: 0.16, amplitude: 1.4 });
const terrain = new TerrainChunk(hmap, {
  width: 9,
  depth: 9,
  material: new MeshStandardMaterial({ color: 0x5d8b4f, roughness: 0.88 }),
});
terrain.position.set(10.5, -0.1, -4.5);
terrain.receiveShadow = true;

const water = new WaterSurface({
  width: 7.5,
  depth: 7.5,
  segmentsX: 20,
  segmentsZ: 20,
  color: 0x2299cc,
  opacity: 0.82,
});
water.position.set(10.5, 0.18, 4.5);
studio.add(terrain, water);

// Camera Presets & Lighting Controls
const VIEW_PRESETS: Record<string, { alpha: number; beta: number; radius: number; target: Vector3 }> = {
  all: { alpha: Math.PI * 0.28, beta: Math.PI * 0.36, radius: 17.5, target: new Vector3(0.5, 1.2, 0) },
  automotive: { alpha: Math.PI * 0.26, beta: Math.PI * 0.39, radius: 6.2, target: new Vector3(-5.5, 0.75, 0) },
  hardsurface: { alpha: Math.PI * 0.22, beta: Math.PI * 0.38, radius: 4.5, target: new Vector3(0.5, 1.2, -3.5) },
  stylized: { alpha: Math.PI * 0.12, beta: Math.PI * 0.42, radius: 3.4, target: new Vector3(5.5, 1.05, 0) },
  materials: { alpha: Math.PI * 0.02, beta: Math.PI * 0.42, radius: 6.2, target: new Vector3(0.7, 0.7, 4.4) },
  environment: { alpha: Math.PI * 0.32, beta: Math.PI * 0.36, radius: 11.5, target: new Vector3(10.5, 0.5, 0) },
};

document.getElementById('view-buttons')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-view]');
  if (!btn?.dataset.view) return;
  document.querySelectorAll('#view-buttons .pill').forEach((p) => p.classList.toggle('active', p === btn));
  const v = VIEW_PRESETS[btn.dataset.view];
  if (v) {
    arcCam.target.copy(v.target);
    arcCam.spinTo(v.alpha, v.beta, v.radius);
  }
});

document.getElementById('light-buttons')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-light]');
  if (!btn?.dataset.light) return;
  document.querySelectorAll('#light-buttons .pill').forEach((p) => p.classList.toggle('active', p === btn));
  const l = btn.dataset.light;
  if (l === 'day') {
    studio.scene.backgroundColor = 0x89aecf;
    studio.sunLight.color.setHex(0xfff2dc);
    studio.sunLight.intensity = 2.35;
    studio.hemisphereLight.color.setHex(0xb6d6ff);
  } else if (l === 'golden') {
    studio.scene.backgroundColor = 0xdf9e6e;
    studio.sunLight.color.setHex(0xffb86c);
    studio.sunLight.intensity = 2.6;
    studio.hemisphereLight.color.setHex(0xffd2a6);
  } else {
    studio.scene.backgroundColor = 0x0f192d;
    studio.sunLight.color.setHex(0x88b4ff);
    studio.sunLight.intensity = 1.25;
    studio.hemisphereLight.color.setHex(0x4f74b8);
  }
});

// Display Live Diagnostics Report
diagEl.textContent = [
  `Automotive (${carQuality.vehicleName}): ${carQuality.passed ? 'PASS' : 'FAIL'} | ${carQuality.meshCount} meshes | ${carQuality.totalTriangles} tris | LOD ${carQuality.lodTriangleCount} tris`,
  `Hard-Surface Flange: ${hardSurfaceDiag.manifold ? 'MANIFOLD' : 'OPEN'} | ${hardSurfaceDiag.triangleCount} tris | Tangents: ${hardSurfaceDiag.hasTangents}`,
  `Bezier Arch UVs: islands=${archUvMetrics.islandCount} | stretchMax=${archUvMetrics.stretchRatioMax} | density=${archUvMetrics.averageTexelDensity}px/m`,
  `Knowledge Entries: ${defaultKnowledgeBase.entries.length} AI skills indexed`,
].join('\n');

const updateKbSearch = (): void => {
  const matches = defaultKnowledgeBase.search(kbSearchEl.value || 'pbr modeling');
  kbResultsEl.textContent = matches
    .slice(0, 3)
    .map((m) => `• ${m.title} (${m.packageName}) [${m.status}]`)
    .join('\n');
};
kbSearchEl.addEventListener('input', updateKbSearch);
updateKbSearch();

function resize(): void {
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  studio.resize(Math.max(1, window.innerWidth * pr), Math.max(1, window.innerHeight * pr));
}
window.addEventListener('resize', resize);
resize();

let elapsed = 0;
studio.onUpdate('aaa-benchmark-tick', (dt) => {
  elapsed += dt;
  arcCam.update(dt);
  water.update(elapsed);

  flangeMesh.setRotationFromEuler(new Euler(Math.PI * 0.35, elapsed * 0.45, 0));

  const gait = animeGait.update(dt, 1.4, 1.2, 0.16);
  pelvis.position.set(gait.pelvisSwayX, 0.96 + gait.pelvisBobY, 0);
  animeRoot.updateWorldMatrix(true);

  const footTargetL = new Vector3(-0.12, 0.08 + gait.leftFootOffset.y, gait.leftFootOffset.z).applyMatrix4(animeRoot.worldMatrix);
  const footTargetR = new Vector3(0.12, 0.08 + gait.rightFootOffset.y, gait.rightFootOffset.z).applyMatrix4(animeRoot.worldMatrix);
  const poleL = new Vector3(-0.14, 0.5, 0.9).applyMatrix4(animeRoot.worldMatrix);
  const poleR = new Vector3(0.14, 0.5, 0.9).applyMatrix4(animeRoot.worldMatrix);

  animeIk.solve(hipL, kneeL, footL, footTargetL, poleL, new Vector3(0, -1, 0), new Vector3(-1, 0, 0));
  animeIk.solve(hipR, kneeR, footR, footTargetR, poleR, new Vector3(0, -1, 0), new Vector3(-1, 0, 0));
  animeLook.update(head, studio.camera.position, dt);
  animeSpring.update(dt, new Vector3(Math.sin(elapsed * 2) * 0.5, 0, -1.2));
  animeSkel.update();
});

studio.start();
