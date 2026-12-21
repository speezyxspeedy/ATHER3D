import {
  AmbientLight,
  BVHTree,
  BloomPass,
  BoxGeometry,
  ColorGradingPass,
  DepthOfFieldPass,
  DestructibleProp,
  DestructibleSystem,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MotionBlurPass,
  OrbitControls,
  PerspectiveCamera,
  PlaneGeometry,
  PostProcessComposer,
  Raycaster,
  SSAOPass,
  Scene,
  SharpenPass,
  SphereGeometry,
  SurfaceDecalSystem,
  ToneMappingPass,
  Vector3,
  VignettePass,
  VolumetricFogPass,
  VolumetricLightShaftPass,
  WeatherController,
  WebGL2Renderer,
  analyzeSceneQuality,
  applySafeSceneFixes,
  createChamferedBoxGeometry,
  createUniversalMaterial,
  generateProceduralEnvironment,
  type ECSSystem,
  type ProceduralEnvironmentHandle,
  type TimeOfDayPreset,
  type WeatherCondition,
} from '@aether3d/engine';
import { Profiler } from '@aether3d/profiler';
import { WaterSurface } from '@aether3d/water';
import {
  FloatDataTexture,
  extractHeightFromNormal,
  generateDecalTexture,
  generatePbrMaterialMaps,
  type ProceduralDecalKind,
} from '@aether3d/textures';

type WorldTab = 'urban' | 'highlands' | 'destruction' | 'advisor';

const canvas = document.getElementById('world-lab-canvas') as HTMLCanvasElement;
const diagEl = document.getElementById('world-diag') as HTMLElement;
const selWeather = document.getElementById('sel-weather') as HTMLSelectElement;
const selTime = document.getElementById('sel-time') as HTMLSelectElement;
const rngPom = document.getElementById('rng-pom') as HTMLInputElement;
const valPom = document.getElementById('val-pom') as HTMLElement;
const chkVolFog = document.getElementById('chk-volfog') as HTMLInputElement;
const chkDof = document.getElementById('chk-dof') as HTMLInputElement;
const chkMotion = document.getElementById('chk-motion') as HTMLInputElement;
const btnShatter = document.getElementById('btn-shatter') as HTMLButtonElement;
const btnDecal = document.getElementById('btn-decal') as HTMLButtonElement;
const btnAutoFix = document.getElementById('btn-autofix') as HTMLButtonElement;
const advisorDrawer = document.getElementById('advisor-drawer') as HTMLElement;
const advisorScore = document.getElementById('advisor-score') as HTMLElement;
const advisorLog = document.getElementById('advisor-log') as HTMLElement;

function resizeCanvas(): void {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  canvas.width = Math.max(2, Math.floor(window.innerWidth * dpr));
  canvas.height = Math.max(2, Math.floor(window.innerHeight * dpr));
}
resizeCanvas();

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const ssaoPass = new SSAOPass({ radius: 11, intensity: 0.48 });
const volFogPass = new VolumetricFogPass({ density: 0.006, baseHeight: 3.0, heightFalloff: 0.14, sunScatterStrength: 0.4 });
const bloomPass = new BloomPass({ threshold: 0.92, strength: 0.34, radius: 0.55 });
const shaftsPass = new VolumetricLightShaftPass({ density: 0.65, weight: 0.036, decay: 0.93, exposure: 0.36, threshold: 0.78 });
const dofPass = new DepthOfFieldPass({ focusDistance: 12, aperture: 0.52, maxBlur: 3.4 });
dofPass.enabled = false;
const motionPass = new MotionBlurPass({ strength: 0.55, maxVelocity: 0.03 });
motionPass.enabled = false;
const gradePass = new ColorGradingPass({ temperature: 0.03, tint: 0, lift: 0, gamma: 1.02, gain: 1.03, filmGrain: 0.006 });
const tonePass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.06, contrast: 1.06, saturation: 1.05 });
const vignettePass = new VignettePass({ offset: 1.06, darkness: 0.22 });
const fxaaPass = new FXAAPass();
const sharpenPass = new SharpenPass({ amount: 0.32 });

const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: canvas.width,
  height: canvas.height,
});
composer
  .addPass(ssaoPass)
  .addPass(volFogPass)
  .addPass(bloomPass)
  .addPass(shaftsPass)
  .addPass(dofPass)
  .addPass(motionPass)
  .addPass(gradePass)
  .addPass(tonePass)
  .addPass(vignettePass)
  .addPass(fxaaPass)
  .addPass(sharpenPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.skyAtmosphere = true;

// Synthesize compact equirectangular FloatDataTexture HDR sky/sun environment map for glossy IBL reflections
function createProceduralHdrEnv(w = 64, h = 32): FloatDataTexture {
  const px = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1);
    const theta = (v - 0.5) * Math.PI;
    const ny = Math.sin(theta);
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1);
      const phi = (u - 0.5) * Math.PI * 2;
      const nx = Math.cos(theta) * Math.cos(phi);
      const nz = Math.cos(theta) * Math.sin(phi);
      const idx = (y * w + x) * 4;
      const up = Math.max(0, ny);
      const sunDot = Math.max(0, nx * 0.45 + ny * 0.72 + nz * 0.52);
      const sunDisk = Math.pow(sunDot, 28) * 5.2;
      const r = up > 0 ? 0.45 + (1 - up) * 0.5 + sunDisk * 1.0 : 0.14;
      const g = up > 0 ? 0.65 + (1 - up) * 0.35 + sunDisk * 0.88 : 0.16;
      const b = up > 0 ? 1.05 + sunDisk * 0.68 : 0.2;
      px[idx] = r;
      px[idx + 1] = g;
      px[idx + 2] = b;
      px[idx + 3] = 1;
    }
  }
  return new FloatDataTexture(w, h, px, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'clamp' });
}

const hdrEnvMap = createProceduralHdrEnv();
scene.environmentMap = hdrEnvMap;
scene.environmentIntensity = 0.9;

const camera = new PerspectiveCamera(50, canvas.width / canvas.height, 0.08, 320);
camera.position.set(16, 8.5, 22);
scene.activeCamera = camera;
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);

const orbit = new OrbitControls(camera, canvas, { minDistance: 4, maxDistance: 95, maxPolarAngle: Math.PI * 0.48 });
orbit.target.set(0, 2.2, 0);
orbit.update();

const ambientLight = new AmbientLight(0xd9e8fa, 0.22);
const hemiLight = new HemisphereLight(0xb2d8ff, 0x323029, 0.58);
const sunLight = new DirectionalLight(0xfff1d6, 3.0);
sunLight.castShadow = true;
sunLight.setShadow({ resolution: 2048, size: 75, cascades: 4, bias: 0.0009 });
scene.add(ambientLight, hemiLight, sunLight);

const weather = new WeatherController({
  scene,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  maxParticles: 480,
  precipitationRadius: 28,
  initialTime: 'day',
  initialCondition: 'clear',
});
weather.setTransitionSpeed(3.2);

// =========================================================================
// TAB 1: Urban District + Weather/Puddles Stage
// =========================================================================
const urbanEnv: ProceduralEnvironmentHandle = generateProceduralEnvironment(scene, {
  preset: 'urban_district',
  seed: 2026,
  radius: 64,
  density: 1.0,
  includeStreetProps: true,
  includeFoliage: true,
});

// =========================================================================
// TAB 2: Triplanar Highlands + Ocean Water + HDRI Reflection Showcase
// =========================================================================
const highlandsEnv: ProceduralEnvironmentHandle = generateProceduralEnvironment(scene, {
  preset: 'natural_highlands',
  seed: 4096,
  radius: 62,
  density: 1.15,
  includeStreetProps: false,
  includeFoliage: true,
});
highlandsEnv.root.visible = false;

const highlandsExtra = new Group();
const oceanMat = createUniversalMaterial('water', {
  color: 0x186b86,
  opacity: 0.84,
  alphaMode: 'blend',
  transmission: 0.65,
  ior: 1.333,
});
const oceanWater = new WaterSurface({
  width: 140,
  depth: 140,
  segmentsX: 48,
  segmentsZ: 48,
  color: 0x186b86,
  opacity: 0.84,
  material: oceanMat,
});
oceanWater.position.set(0, -0.35, -18);

const iblChromeMat = createUniversalMaterial('chrome', { roughness: 0.05 });
const iblGlassMat = createUniversalMaterial('clear_glass', { transmission: 0.92, ior: 1.54, roughness: 0.04 });
const iblSphereGeo = new SphereGeometry(1.3, 32, 24);
const iblChromeMesh = new Mesh(iblSphereGeo, iblChromeMat);
iblChromeMesh.position.set(-2.5, 2.2, 4);
iblChromeMesh.castShadow = true;
const iblGlassMesh = new Mesh(iblSphereGeo, iblGlassMat);
iblGlassMesh.position.set(2.5, 2.2, 4);
iblGlassMesh.castShadow = true;
highlandsExtra.add(oceanWater, iblChromeMesh, iblGlassMesh);
highlandsExtra.visible = false;
scene.add(highlandsExtra);

// =========================================================================
// TAB 3: Destruction Physics, Brick POM & Procedural Decal Sheet
// =========================================================================
const destructionGroup = new Group();
destructionGroup.visible = false;
scene.add(destructionGroup);

const asphaltMaps = generatePbrMaterialMaps('asphalt', 256, 801);
const microStone = generatePbrMaterialMaps('gravel', 128, 802);
const destGroundGeo = new PlaneGeometry(46, 46, 16, 16);
destGroundGeo.computeTangents();
const destGroundMat = new MeshStandardMaterial({
  color: 0x828b94,
  map: asphaltMaps.albedo,
  normalMap: asphaltMaps.normal,
  detailNormalMap: microStone.normal,
  detailNormalScale: 12,
  detailNormalStrength: 0.68,
  metallicRoughnessMap: asphaltMaps.metallicRoughness,
  aoMap: asphaltMaps.ao,
  roughness: 0.78,
});
const destGround = new Mesh(destGroundGeo, destGroundMat);
destGround.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
destGround.receiveShadow = true;
destructionGroup.add(destGround);

// Side-by-side POM Relief Masonry vs Flat Brick Wall
const brickMaps = generatePbrMaterialMaps('brick', 256, 811);
const brickHeightMap = extractHeightFromNormal(brickMaps.normal, 14);
const pomBrickMat = new MeshStandardMaterial({
  color: 0xe6d4c8,
  map: brickMaps.albedo,
  normalMap: brickMaps.normal,
  heightMap: brickHeightMap,
  parallaxScale: 0.04,
  parallaxSteps: 12,
  metallicRoughnessMap: brickMaps.metallicRoughness,
  aoMap: brickMaps.ao,
  roughness: 0.85,
});
const flatBrickMat = new MeshStandardMaterial({
  color: 0xe6d4c8,
  map: brickMaps.albedo,
  normalMap: brickMaps.normal,
  metallicRoughnessMap: brickMaps.metallicRoughness,
  aoMap: brickMaps.ao,
  roughness: 0.85,
});

const wallSlabGeo = new BoxGeometry(3.4, 2.8, 0.35);
wallSlabGeo.computeTangents();
const pomWall = new Mesh(wallSlabGeo, pomBrickMat);
pomWall.position.set(-2.3, 1.4, -3.5);
pomWall.castShadow = true;
pomWall.receiveShadow = true;
const flatWall = new Mesh(wallSlabGeo, flatBrickMat);
flatWall.position.set(2.3, 1.4, -3.5);
flatWall.castShadow = true;
flatWall.receiveShadow = true;
destructionGroup.add(pomWall, flatWall);

// Procedural Decal Showcase Plates
const decalKinds: readonly ProceduralDecalKind[] = [
  'bullet_hole',
  'scorch',
  'crack',
  'oil_stain',
  'tire_track',
  'warning_stripe',
  'rust_patch',
];
const decalSets = decalKinds.map((k) => ({ kind: k, set: generateDecalTexture(k, 128, 900) }));
const decalPreviewGeo = new PlaneGeometry(1.15, 1.15);
decalPreviewGeo.computeTangents();
const decalMaterials = decalSets.map((entry, idx) => {
  const mat = new MeshStandardMaterial({
    color: 0xffffff,
    map: entry.set.map,
    normalMap: entry.set.normal,
    alphaMode: 'blend',
    roughness: 0.55,
  });
  const plate = new Mesh(decalPreviewGeo, mat);
  plate.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  plate.position.set((idx - 3) * 1.45, 0.02, 5.2);
  destructionGroup.add(plate);
  return mat;
});

const woodMaps = generatePbrMaterialMaps('oak', 256, 822);
const scorchedCrateMat = new MeshStandardMaterial({
  color: 0x6b5642,
  map: woodMaps.albedo,
  normalMap: woodMaps.normal,
  roughness: 0.92,
});
const crateIntactMat = new MeshStandardMaterial({
  color: 0xb7966e,
  map: woodMaps.albedo,
  normalMap: woodMaps.normal,
  detailNormalMap: microStone.normal,
  detailNormalScale: 8,
  detailNormalStrength: 0.45,
  metallicRoughnessMap: woodMaps.metallicRoughness,
  aoMap: woodMaps.ao,
  roughness: 0.84,
});

const destructibles = new DestructibleSystem(scene, { maxActiveShards: 120 });
const crateProps: DestructibleProp[] = [];
const crateGeo = createChamferedBoxGeometry(1.3, 1.3, 1.3, 0.04, 1, 1);
for (let i = 0; i < 5; i++) {
  const cm = new Mesh(crateGeo, crateIntactMat);
  cm.position.set((i - 2) * 2.1, 0.65, 1.4);
  cm.castShadow = true;
  cm.receiveShadow = true;
  destructionGroup.add(cm);
  crateProps.push(
    destructibles.register({
      mesh: cm,
      maxHp: 50,
      damagedMaterial: scorchedCrateMat,
      shardMaterial: crateIntactMat,
      halfExtents: [0.65, 0.65, 0.65],
      floorY: 0.06,
    }),
  );
}

const decalSystem = new SurfaceDecalSystem(scene, { maxDecals: 32, defaultOffset: 0.014 });
const raycaster = new Raycaster();

let activeTab: WorldTab = 'urban';
let shatterCursor = 0;

function runAdvisorDiagnostics(): void {
  const report = analyzeSceneQuality(scene);
  const bvhStart = performance.now();
  const bvh = BVHTree.fromScene(scene);
  raycaster.setFromCamera(0, 0, camera);
  const bvhCandidates = bvh.queryRay(raycaster.ray);
  const bvhMs = (performance.now() - bvhStart).toFixed(2);
  const info = (engine.getRenderer() as WebGL2Renderer | null)?.info;
  const budget = profiler.evaluateFrameBudget(33.3);

  advisorScore.textContent = `${report.score}/100 (${report.grade})`;
  const issueLines =
    report.issues.length > 0
      ? report.issues.map((i) => `[${i.severity.toUpperCase()}] ${i.message}\n  -> ${i.recommendation}`).join('\n')
      : 'No issues detected — AAA scene invariants clean.';

  advisorLog.textContent =
    `Meshes: ${report.metrics.meshCount} | Instanced: ${report.metrics.instancedMeshCount} (${report.metrics.instancedInstanceTotal} instances)\n` +
    `DrawCalls: ${info?.drawCalls ?? 0} | Culled: ${info?.culledMeshes ?? 0} | Tris: ${Math.round(info?.triangles ?? 0)}\n` +
    `Textures: ${report.metrics.uniqueTextureCount} (${(report.metrics.estimatedTextureBytes / 1048576).toFixed(2)} MiB)\n` +
    `BVH Indexed: ${bvh.size} meshes | Ray Candidates: ${bvhCandidates.length} (${bvhMs} ms)\n` +
    `Frame Budget (${budget.targetFrameMs}ms): ${budget.avgFrameMs.toFixed(2)}ms (${budget.utilizationPercent}%)\n\n` +
    issueLines;
}

function setTab(tab: WorldTab): void {
  activeTab = tab;
  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });

  urbanEnv.root.visible = tab === 'urban' || tab === 'advisor';
  highlandsEnv.root.visible = tab === 'highlands';
  highlandsExtra.visible = tab === 'highlands';
  destructionGroup.visible = tab === 'destruction';
  advisorDrawer.classList.toggle('hidden', tab !== 'advisor');

  if (tab === 'urban' || tab === 'advisor') {
    camera.position.set(16, 8.5, 22);
    orbit.target.set(0, 2.2, 0);
  } else if (tab === 'highlands') {
    camera.position.set(18, 9.2, 24);
    orbit.target.set(0, 1.8, -6);
  } else {
    camera.position.set(0, 4.4, 11.5);
    orbit.target.set(0, 1.1, 0);
  }
  orbit.update();
  if (tab === 'advisor') runAdvisorDiagnostics();
}

document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const t = btn.dataset.tab as WorldTab | undefined;
    if (t) setTab(t);
  });
});

selWeather.addEventListener('change', () => {
  weather.setWeather(selWeather.value as WeatherCondition, selTime.value as TimeOfDayPreset);
  volFogPass.density = selWeather.value === 'fog' ? 0.02 : selWeather.value === 'clear' ? 0.004 : 0.011;
});
selTime.addEventListener('change', () => {
  weather.setWeather(selWeather.value as WeatherCondition, selTime.value as TimeOfDayPreset);
});

rngPom.addEventListener('input', () => {
  const s = Number(rngPom.value);
  pomBrickMat.parallaxScale = s;
  valPom.textContent = s.toFixed(3);
});

chkVolFog.addEventListener('change', () => { volFogPass.enabled = chkVolFog.checked; });
chkDof.addEventListener('change', () => { dofPass.enabled = chkDof.checked; });
chkMotion.addEventListener('change', () => { motionPass.enabled = chkMotion.checked; });

btnShatter.addEventListener('click', () => {
  if (activeTab !== 'destruction') setTab('destruction');
  let target = crateProps.find((p) => !p.shattered);
  if (!target) {
    destructibles.resetAll();
    target = crateProps[0]!;
  }
  const idx = shatterCursor % crateProps.length;
  shatterCursor++;
  const chosen = crateProps[idx]?.shattered ? target : crateProps[idx]!;
  destructibles.damageProp(chosen, 60, camera.position);
});

let decalKindIdx = 0;
btnDecal.addEventListener('click', () => {
  if (activeTab !== 'destruction') setTab('destruction');
  const dMat = decalMaterials[decalKindIdx % decalMaterials.length]!;
  decalKindIdx++;
  decalSystem.spawnDecal({
    geometry: decalPreviewGeo,
    material: dMat,
    point: new Vector3((Math.random() - 0.5) * 6, 0.01, (Math.random() - 0.5) * 3.5),
    normal: new Vector3(0, 1, 0),
    scale: 0.72,
    offset: 0.016,
    rollRadians: Math.random() * Math.PI * 2,
  });
});

btnAutoFix.addEventListener('click', () => {
  applySafeSceneFixes(scene);
  setTab('advisor');
  runAdvisorDiagnostics();
});

window.addEventListener('resize', () => {
  resizeCanvas();
  camera.aspect = canvas.width / canvas.height;
  camera.updateProjectionMatrix();
  composer.setSize(canvas.width, canvas.height);
});

const profiler = new Profiler(30);
let elapsed = 0;
let advisorTick = 0;

const worldSystem: ECSSystem = {
  id: 'WorldLabsLoop',
  update(_world, dt) {
    profiler.beginFrame();
    elapsed += dt;
    weather.update(dt, orbit.target);
    destructibles.update(dt);
    if (activeTab === 'highlands') {
      oceanWater.update(elapsed);
    }

    const r = engine.getRenderer() as WebGL2Renderer | null;
    if (r) {
      profiler.recordResourceMetrics({
        drawCalls: r.info.drawCalls,
        triangles: Math.round(r.info.triangles),
        culledMeshes: r.info.culledMeshes,
        instancedDrawCalls: r.info.instancedDrawCalls,
        textures: r.info.textures,
        geometries: r.info.geometries,
      });
    }
    profiler.endFrame();

    const snap = profiler.getSnapshot();
    const activeLods =
      activeTab === 'highlands'
        ? highlandsEnv.lodGroups.map((l) => l.activeLevelIndex)
        : urbanEnv.lodGroups.map((l) => l.activeLevelIndex);
    const w = weather.state;
    diagEl.textContent =
      `Tab: ${activeTab.toUpperCase()} | FPS: ${Math.round(snap.fps)} | DrawCalls: ${r?.info.drawCalls ?? 0} ` +
      `(Inst: ${r?.info.instancedDrawCalls ?? 0}, Culled: ${r?.info.culledMeshes ?? 0}) | Tris: ${Math.round(r?.info.triangles ?? 0)} | ` +
      `Weather: ${w.condition}/${w.time} (Wet:${w.wetness.toFixed(2)}, Snow:${w.snow.toFixed(2)}) | ` +
      `LODs: ${activeLods.length} | Shards: ${destructibles.shardCount} | Decals: ${decalSystem.count}`;

    advisorTick += dt;
    if (activeTab === 'advisor' && advisorTick > 0.75) {
      advisorTick = 0;
      runAdvisorDiagnostics();
    }
  },
};

engine.systems.add(worldSystem);
setTab('urban');
engine.start();

(window as unknown as Record<string, unknown>).__AETHER_WORLD__ = {
  setTab,
  setWeather: (c: WeatherCondition, t: TimeOfDayPreset = 'day') => weather.setWeather(c, t, true),
  shatterNext: () => btnShatter.click(),
  getStats: () => ({
    tab: activeTab,
    weather: weather.state,
    shards: destructibles.shardCount,
    decals: decalSystem.count,
    lodCount: urbanEnv.lodGroups.length + highlandsEnv.lodGroups.length,
    info: (engine.getRenderer() as WebGL2Renderer | null)?.info,
  }),
};
