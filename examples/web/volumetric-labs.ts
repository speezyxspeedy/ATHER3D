import {
  AmbientLight,
  BloomPass,
  BoxGeometry,
  CylinderGeometry,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  OrbitControls,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Quaternion,
  Scene,
  SphereGeometry,
  SpotLight,
  ToneMappingPass,
  Vector3,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  WeatherController,
  WebGL2Renderer,
  createStreetLampRig,
  createVehicleLightRig,
  createWarningBeaconRig,
  generatePbrMaterialMaps,
  generateProceduralEnvironment,
  lerp,
  type ECSSystem,
  type VolumetricPresetId,
  type VolumetricQualityPreset,
  type WarningBeaconRigHandle,
} from '@aether3d/engine';
import { Profiler } from '@aether3d/profiler';

interface ScenarioSpec {
  readonly id: number;
  readonly name: string;
  readonly preset: VolumetricPresetId;
  readonly sunElev: number;
  readonly sunAzim: number;
  readonly camPos: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly caption: string;
}

const SCENARIOS: readonly ScenarioSpec[] = [
  {
    id: 0,
    name: '01 · Directional Sunlight & God Rays',
    preset: 'cinematic_atmosphere',
    sunElev: 16,
    sunAzim: -135,
    camPos: [5.2, 4.1, 19.5],
    target: [0, 3.6, -4],
    caption: 'Backlit low-elevation sun casting real 3D CSM shadowed god rays through open colonnade aisle and roof slats.',
  },
  {
    id: 1,
    name: '02 · Spotlights in Dense Smoke',
    preset: 'industrial_smoke',
    sunElev: 8,
    sunAzim: 110,
    camPos: [14, 5.2, 16],
    target: [0, 2.8, 0],
    caption: 'Dual high-intensity spotlights projecting physical volumetric cones through swirling 3D FBM smoke volumes.',
  },
  {
    id: 2,
    name: '03 · Point Lights in Atmospheric Fog',
    preset: 'night_fog',
    sunElev: 4,
    sunAzim: 160,
    camPos: [15, 5.5, 17],
    target: [0, 2.2, 0],
    caption: 'Four vivid omnidirectional street/hazard PointLights scattering anisotropically inside thick nocturnal fog.',
  },
  {
    id: 3,
    name: '04 · Building Window Volumetric Shadows',
    preset: 'morning_mist',
    sunElev: 22,
    sunAzim: -158,
    camPos: [8.5, 3.8, 10.5],
    target: [-1, 2.5, -2],
    caption: 'Low morning sun piercing tall window openings, sculpting diagonal 3D light shafts across shadowed hall mist.',
  },
  {
    id: 4,
    name: '05 · Urban Skyscraper Aerial Fog',
    preset: 'heavy_urban_fog',
    sunElev: 26,
    sunAzim: 45,
    camPos: [18, 10.5, 26],
    target: [0, 5.5, -8],
    caption: 'Procedural multi-block urban skyline demonstrating Rayleigh/Mie depth separation between near towers and horizon.',
  },
  {
    id: 5,
    name: '06 · Ground-Level Morning Mist',
    preset: 'morning_mist',
    sunElev: 11,
    sunAzim: -95,
    camPos: [16, 4.5, 19],
    target: [0, 1.5, 0],
    caption: 'Layered courtyard ground mist hugging low terrain contour with golden sunrise scatter.',
  },
  {
    id: 6,
    name: '07 · Industrial Warehouse Smoke',
    preset: 'industrial_smoke',
    sunElev: 18,
    sunAzim: 52,
    camPos: [14, 6.2, 18],
    target: [0, 3.2, -1],
    caption: 'Factory chimneys emitting drifting noise-modulated steam & smoke banks intersected by overhead bay floodlights.',
  },
  {
    id: 7,
    name: '08 · Forest Volumetric Sunbeams',
    preset: 'forest_mist',
    sunElev: 17,
    sunAzim: -128,
    camPos: [0, 3.4, 18],
    target: [0, 3.6, -4],
    caption: 'Instanced timber trunks & canopy filtering golden morning sunlight into crisp forest god-ray corridors.',
  },
  {
    id: 8,
    name: '09 · Night Street Lights in Fog',
    preset: 'night_fog',
    sunElev: 4,
    sunAzim: 155,
    camPos: [10, 4.0, 22],
    target: [0, 2.5, 0],
    caption: 'Sodium streetlamps and cool wet-asphalt bounce lighting glowing inside dense wet urban night fog.',
  },
  {
    id: 9,
    name: '10 · Dynamic Weather & Fog Transitions',
    preset: 'rainy_atmosphere',
    sunElev: 24,
    sunAzim: 60,
    camPos: [16, 7.0, 21],
    target: [0, 2.5, 0],
    caption: 'Continuous weather/fog/cloud cycle combining falling precipitation, glossy rain puddles, and dynamic turbidity.',
  },
  {
    id: 10,
    name: '11 · Moving Objects Carving Shadow Shafts',
    preset: 'cinematic_atmosphere',
    sunElev: 15,
    sunAzim: -130,
    camPos: [0, 4.2, 18],
    target: [0, 3.2, 0],
    caption: 'Rotating turbine blades and oscillating monoliths dynamically slicing live CSM shadow rays through lit haze.',
  },
  {
    id: 11,
    name: '12 · Overlapping Smoke, Dust & Steam Volumes',
    preset: 'dusty_environment',
    sunElev: 22,
    sunAzim: -65,
    camPos: [15, 5.2, 18],
    target: [0, 2.4, 0],
    caption: 'Three intersecting local FogVolumes (warm dust box, cool steam cylinder, glowing fire/smoke blast sphere) plus Point/Spot beams.',
  },
  {
    id: 12,
    name: '13 · Warm Sunset Multi-Layer Depth',
    preset: 'golden_sunset',
    sunElev: 7,
    sunAzim: -115,
    camPos: [18, 8.5, 25],
    target: [0, 4.2, -10],
    caption: 'Low 7° golden sunset illuminating stepped architectural towers with cool blue-grey shadow fill and Rayleigh horizon glow.',
  },
  {
    id: 13,
    name: '14 · Vehicle Headlights & Taillights in Fog',
    preset: 'night_fog',
    sunElev: 4,
    sunAzim: 145,
    camPos: [12, 3.8, 20],
    target: [0, 1.8, 0],
    caption: 'Patrol vehicle cutting bright dual volumetric headlight cones and glowing crimson taillight halo through damp urban night mist.',
  },
];

const canvas = document.getElementById('vol-canvas') as HTMLCanvasElement;
const selScenario = document.getElementById('sel-scenario') as HTMLSelectElement;
const btnPrevScene = document.getElementById('btn-prev-scene') as HTMLButtonElement;
const btnNextScene = document.getElementById('btn-next-scene') as HTMLButtonElement;
const selPreset = document.getElementById('sel-preset') as HTMLSelectElement;
const selQuality = document.getElementById('sel-quality') as HTMLSelectElement;
const rngSunElev = document.getElementById('rng-sun-elev') as HTMLInputElement;
const valSunElev = document.getElementById('val-sun-elev') as HTMLSpanElement;
const rngDensity = document.getElementById('rng-density') as HTMLInputElement;
const valDensity = document.getElementById('val-density') as HTMLSpanElement;
const rngAniso = document.getElementById('rng-aniso') as HTMLInputElement;
const valAniso = document.getElementById('val-aniso') as HTMLSpanElement;
const chkShadows = document.getElementById('chk-shadows') as HTMLInputElement;
const chkTemporal = document.getElementById('chk-temporal') as HTMLInputElement;
const chkClouds = document.getElementById('chk-clouds') as HTMLInputElement;
const btnBlast = document.getElementById('btn-blast') as HTMLButtonElement;
const captionEl = document.getElementById('scene-caption') as HTMLParagraphElement;
const diagEl = document.getElementById('vol-diag') as HTMLElement;

function resizeCanvas(): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
  canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
}
resizeCanvas();

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const renderer = engine.getRenderer() as WebGL2Renderer;
const volPass = new VolumetricFogPass({
  quality: 'high',
  density: 0.012,
  baseHeight: 2.6,
  heightFalloff: 0.16,
  anisotropy: 0.76,
  volumetricShadows: true,
  temporalReprojection: true,
  cloudShadows: true,
});
const bloomPass = new BloomPass({ threshold: 0.92, strength: 0.38, radius: 0.55 });
const tonePass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.08, contrast: 1.06, saturation: 1.06 });
const fxaaPass = new FXAAPass();

const composer = new PostProcessComposer(renderer, {
  width: canvas.width,
  height: canvas.height,
  hdr: true,
});
composer.addPass(volPass).addPass(bloomPass).addPass(tonePass).addPass(fxaaPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.skyAtmosphere = true;

const camera = new PerspectiveCamera(54, canvas.width / canvas.height, 0.2, 320);
scene.add(camera);
scene.activeCamera = camera;
engine.setScene(scene);
engine.setCamera(camera);

const orbit = new OrbitControls(camera, canvas);

const ambientLight = new AmbientLight(0x9fb8db, 0.22);
const hemiLight = new HemisphereLight(0xb2d4ff, 0x262930, 0.52);
const sunLight = new DirectionalLight(0xffe1b8, 2.95);
sunLight.castShadow = true;
sunLight.setShadow({ resolution: 2048, size: 58, cascades: 3, bias: 0.0012 });
scene.add(ambientLight, hemiLight, sunLight);

const volCtrl = new VolumetricAtmosphereController({
  scene,
  pass: volPass,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  initialPreset: 'cinematic_atmosphere',
  quality: 'high',
});

const weather = new WeatherController({
  scene,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  maxParticles: 320,
  precipitationRadius: 24,
  initialCondition: 'clear',
});

// Shared PBR materials for all 12 architectural/environmental props
const stoneMaps = generatePbrMaterialMaps('concrete', 256, 301);
const brickMaps = generatePbrMaterialMaps('brick', 256, 401);
const metalMaps = generatePbrMaterialMaps('steel', 256, 501);
const asphaltMaps = generatePbrMaterialMaps('asphalt', 256, 601);
const barkMaps = generatePbrMaterialMaps('oak', 256, 701);

const stoneMat = new MeshStandardMaterial({
  color: 0xcbd2da,
  map: stoneMaps.albedo,
  normalMap: stoneMaps.normal,
  metallicRoughnessMap: stoneMaps.metallicRoughness,
  aoMap: stoneMaps.ao,
  roughness: 0.78,
});
const brickMat = new MeshStandardMaterial({
  color: 0xc29c88,
  map: brickMaps.albedo,
  normalMap: brickMaps.normal,
  metallicRoughnessMap: brickMaps.metallicRoughness,
  aoMap: brickMaps.ao,
  roughness: 0.85,
});
const darkMetalMat = new MeshStandardMaterial({
  color: 0x626b78,
  map: metalMaps.albedo,
  normalMap: metalMaps.normal,
  metallicRoughnessMap: metalMaps.metallicRoughness,
  roughness: 0.36,
  metalness: 0.85,
});
const floorMat = new MeshStandardMaterial({
  color: 0x3a414b,
  map: asphaltMaps.albedo,
  normalMap: asphaltMaps.normal,
  metallicRoughnessMap: asphaltMaps.metallicRoughness,
  roughness: 0.62,
});
const barkMat = new MeshStandardMaterial({
  color: 0x69533f,
  map: barkMaps.albedo,
  normalMap: barkMaps.normal,
  roughness: 0.9,
});
const canopyMat = new MeshStandardMaterial({
  color: 0x35593c,
  roughness: 0.85,
});

const scenarioRoot = new Group();
scene.add(scenarioRoot);

// Ground slab shared across laboratories
const groundGeo = new PlaneGeometry(120, 120);
groundGeo.computeTangents();
const groundMesh = new Mesh(groundGeo, floorMat);
groundMesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// Dynamic scene entities updated per frame
let movingNodes: Mesh[] = [];
let activeBeacons: WarningBeaconRigHandle[] = [];
let activeVehicle: Group | null = null;
let activeLights: (PointLight | SpotLight)[] = [];
let activeEnvHandle: ReturnType<typeof generateProceduralEnvironment> | null = null;
let currentScenarioIdx = 0;

function clearScenarioObjects(): void {
  while (scenarioRoot.children.length > 0) {
    scenarioRoot.remove(scenarioRoot.children[0]!);
  }
  for (const l of activeLights) {
    scene.remove(l);
  }
  activeLights = [];
  movingNodes = [];
  activeBeacons = [];
  activeVehicle = null;
  if (activeEnvHandle) {
    activeEnvHandle.dispose();
    activeEnvHandle = null;
  }
  volCtrl.clearVolumes();
}

function addBox(w: number, h: number, d: number, x: number, y: number, z: number, mat: MeshStandardMaterial): Mesh {
  const g = new BoxGeometry(w, h, d);
  g.computeTangents();
  const m = new Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  scenarioRoot.add(m);
  return m;
}

function addPillarColonnade(): void {
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue; // Open central vista for clear god rays from camera
    addBox(1.2, 8.5, 1.2, i * 3.4, 4.25, -4, stoneMat);
    addBox(1.2, 8.5, 1.2, i * 3.4, 4.25, -10, stoneMat);
  }
  // Roof beams creating bright sun slats through fog
  for (let z = -11; z <= -3; z += 2.2) {
    addBox(24, 0.7, 1.1, 0, 8.6, z, stoneMat);
  }
  addBox(1.6, 8.5, 10, -12, 4.25, -7, stoneMat);
  addBox(1.6, 8.5, 10, 12, 4.25, -7, stoneMat);
}

function loadScenario(idx: number): void {
  currentScenarioIdx = ((idx % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
  const spec = SCENARIOS[currentScenarioIdx]!;
  selScenario.value = String(currentScenarioIdx);
  captionEl.textContent = spec.caption;

  clearScenarioObjects();
  weather.setWeather('clear', 'day', true);
  volCtrl.applyPreset(spec.preset, true);
  volCtrl.setTimeOfDay(spec.sunElev, spec.sunAzim);
  selPreset.value = spec.preset;
  rngSunElev.value = String(spec.sunElev);
  valSunElev.textContent = `${spec.sunElev}°`;

  if (spec.id === 0) {
    // 01: Colonnade god rays + ground mist pocket
    addPillarColonnade();
    volCtrl.createGroundMist([0, 0.8, -5], 16, 2.2, 0.045);
  } else if (spec.id === 1) {
    // 02: Dual spotlights shooting bright beams through dense swirl smoke
    for (let x = -8; x <= 8; x += 4) addBox(1.3, 4.2, 1.3, x, 2.1, -6, darkMetalMat);
    addBox(2.2, 1.8, 2.2, 0, 0.9, 0, brickMat);
    const s1 = new SpotLight(0xffb45c, 22, 34, Math.PI * 0.2, 0.45);
    s1.position.set(-10, 8.5, -2);
    s1.lookAt(new Vector3(4, 0.5, 2));
    const s2 = new SpotLight(0x5ed2ff, 22, 34, Math.PI * 0.2, 0.45);
    s2.position.set(10, 8.5, -2);
    s2.lookAt(new Vector3(-4, 0.5, 2));
    scene.add(s1, s2);
    activeLights.push(s1, s2);
    volCtrl.createSmokeVolume([0, 2.8, 0], 9.5, 0.085, 0x808792);
  } else if (spec.id === 2) {
    // 03: Point lights in atmospheric fog
    const colors = [0xff8c42, 0x45d3ff, 0xff4ea8, 0x7eff7a];
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.5;
      const px = Math.cos(ang) * 7.5;
      const pz = Math.sin(ang) * 7.5;
      addBox(0.45, 4.5, 0.45, px, 2.25, pz, darkMetalMat);
      const pt = new PointLight(colors[i]!, 14, 20);
      pt.position.set(px, 4.6, pz);
      scene.add(pt);
      activeLights.push(pt);
    }
    addBox(3, 2.6, 3, 0, 1.3, 0, brickMat);
    volCtrl.createGroundMist([0, 1.5, 0], 18, 4.2, 0.042);
  } else if (spec.id === 3) {
    // 04: Sunlit temple window wall casting diagonal shafts into open hall (no blocking back wall!)
    for (let x = -10; x <= 10; x += 5) {
      addBox(2.0, 9.0, 1.6, x, 4.5, -2, brickMat); // window mullions
    }
    addBox(24, 1.6, 2.0, 0, 8.6, -2, brickMat); // upper lintel
    addBox(24, 1.1, 2.0, 0, 0.55, -2, brickMat); // low sill
    addBox(2.0, 1.8, 2.0, -2.5, 0.9, 3.2, darkMetalMat);
    addBox(2.0, 1.8, 2.0, 2.5, 0.9, 3.2, darkMetalMat);
    volCtrl.createGroundMist([0, 1.8, 2], 14, 3.8, 0.056);
  } else if (spec.id === 4) {
    // 05: Urban skyscraper fog
    activeEnvHandle = generateProceduralEnvironment(scene, {
      preset: 'urban_district',
      radius: 54,
      density: 0.72,
      seed: 109,
    });
  } else if (spec.id === 5) {
    // 06: Ground-level morning mist
    for (let i = -2; i <= 2; i++) {
      addBox(2.4, 3.8 + Math.abs(i) * 1.4, 2.4, i * 6.5, 2.2, -7, brickMat);
    }
    volCtrl.createGroundMist([0, 0.9, 0], 26, 2.6, 0.075);
  } else if (spec.id === 6) {
    // 07: Industrial warehouse smoke + overhead bay spots
    addBox(24, 1.0, 18, 0, 9.5, 0, darkMetalMat);
    addBox(1.5, 9.5, 18, -11.5, 4.75, 0, brickMat);
    addBox(1.5, 9.5, 18, 11.5, 4.75, 0, brickMat);
    addBox(24, 9.5, 1.5, 0, 4.75, -9, brickMat);
    const sBay1 = new SpotLight(0xffcb78, 18, 28, Math.PI * 0.25, 0.5);
    sBay1.position.set(-5, 8.6, -2);
    sBay1.lookAt(new Vector3(-3, 0, 1));
    const sBay2 = new SpotLight(0x88c9ff, 18, 28, Math.PI * 0.25, 0.5);
    sBay2.position.set(5, 8.6, 2);
    sBay2.lookAt(new Vector3(3, 0, -1));
    scene.add(sBay1, sBay2);
    activeLights.push(sBay1, sBay2);
    volCtrl.createSmokeVolume([-4, 3.0, -2], 6.0, 0.085, 0x6f757e);
    volCtrl.createSmokeVolume([4, 2.6, 2], 5.5, 0.075, 0x5c6066);
  } else if (spec.id === 7) {
    // 08: Forest volumetric atmosphere
    const trunkGeo = new CylinderGeometry(0.28, 0.42, 9.5, 10);
    trunkGeo.computeTangents();
    const crownGeo = new SphereGeometry(2.3, 12, 10);
    crownGeo.computeTangents();
    const treeCount = 26;
    const trunks = new InstancedMesh(trunkGeo, barkMat, treeCount);
    const crowns = new InstancedMesh(crownGeo, canopyMat, treeCount);
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = true;
    const m = new Matrix4();
    const q = new Quaternion();
    const sc = new Vector3(1, 1, 1);
    for (let i = 0; i < treeCount; i++) {
      const col = i % 6;
      const row = Math.floor(i / 6);
      const px = (col - 2.5) * 4.8 + Math.sin(i * 3.1) * 1.4;
      const pz = (row - 2) * 5.2 + Math.cos(i * 2.7) * 1.3 - 3;
      const s = 0.85 + ((i * 37) % 10) * 0.03;
      sc.set(s, s, s);
      m.compose(new Vector3(px, 4.75 * s, pz), q, sc);
      trunks.setMatrixAt(i, m);
      m.compose(new Vector3(px, 8.4 * s, pz), q, sc);
      crowns.setMatrixAt(i, m);
    }
    scenarioRoot.add(trunks, crowns);
    volCtrl.createGroundMist([0, 1.3, -2], 22, 3.2, 0.055);
  } else if (spec.id === 8) {
    // 09: Night street lamps + warning beacon in wet fog
    scene.weatherWetness = 0.72;
    addBox(6, 12, 6, -9, 6, -2, brickMat);
    addBox(6, 10, 6, 9, 5, -2, brickMat);
    for (let z = -10; z <= 6; z += 8) {
      const leftSide = z % 16 === 0;
      const lamp = createStreetLampRig({
        position: [leftSide ? -5.0 : 5.0, 0, z],
        yaw: leftSide ? Math.PI * 0.5 : -Math.PI * 0.5,
        color: 0xffaa55,
        intensity: 19,
        range: 24,
      });
      scenarioRoot.add(lamp.root);
    }
    const hazard = createWarningBeaconRig([0, 2.2, -5], 0xff5a1f, 12, 16);
    addBox(1.4, 2.0, 1.4, 0, 1.0, -5, darkMetalMat);
    scenarioRoot.add(hazard.root);
    activeBeacons.push(hazard);
    volCtrl.createGroundMist([0, 1.6, 0], 18, 4.0, 0.044);
  } else if (spec.id === 9) {
    // 10: Dynamic weather & fog transitions
    addPillarColonnade();
    weather.setWeather('rain', 'day', false);
    volCtrl.syncWithWeather('rain', 'day', false);
    scene.volumetricLighting.density = 0.015;
    volCtrl.createGroundMist([0, 1.2, -3], 22, 2.8, 0.036);
  } else if (spec.id === 10) {
    // 11: Moving objects inside volumetric light
    addBox(24, 0.8, 12, 0, 8.8, -5, stoneMat);
    addBox(24, 9.0, 1.2, 0, 4.5, -11, stoneMat);
    for (let k = -2; k <= 2; k++) {
      const blade = addBox(1.5, 6.8, 0.6, k * 3.8, 4.2, -3.5, darkMetalMat);
      movingNodes.push(blade);
    }
    volCtrl.createGroundMist([0, 2.0, -3], 18, 4.5, 0.048);
  } else if (spec.id === 11) {
    // 12: Multiple overlapping FogVolumes
    addBox(2.2, 2.2, 2.2, -4.5, 1.1, 0, brickMat);
    addBox(2.2, 2.2, 2.2, 4.5, 1.1, 0, darkMetalMat);
    volCtrl.createDustVolume([-4.0, 2.2, 0], [5.5, 2.8, 5.5], 0.068);
    volCtrl.addFogVolume({
      shape: 'cylinder',
      kind: 'steam',
      size: [5.5, 3.4, 5.5],
      density: 0.075,
      color: 0x7fd4ff,
      noiseScale: 0.2,
      noiseIntensity: 0.7,
      noiseSpeed: [0.3, 0.85, -0.2],
    }).position.set(3.5, 2.2, 0);
    volCtrl.triggerExplosionVolume(new Vector3(0, 1.4, -1.5), {
      baseRadius: 3.2,
      maxRadius: 6.8,
      durationSeconds: 18,
      smokeDensity: 0.11,
    });
    const ptGlow = new PointLight(0xff8e42, 16, 22);
    ptGlow.position.set(0, 2.8, 1.5);
    scene.add(ptGlow);
    activeLights.push(ptGlow);
  } else if (spec.id === 12) {
    // 13: Warm sunset atmosphere & multi-layer architectural towers
    for (let layer = 0; layer < 3; layer++) {
      const zPos = -layer * 14 - 4;
      for (let x = -14; x <= 14; x += 7) {
        if (layer === 0 && x === 0) continue;
        const h = 7 + layer * 4.5 + Math.abs(x) * 0.25;
        addBox(3.4, h, 3.4, x, h * 0.5, zPos, layer % 2 === 0 ? brickMat : stoneMat);
      }
    }
    volCtrl.createGroundMist([0, 1.3, -10], 28, 3.2, 0.048);
  } else if (spec.id === 13) {
    // 14: Moving patrol vehicle with volumetric headlights + brake tail glow in night fog
    scene.weatherWetness = 0.65;
    addBox(6, 10, 6, -9.5, 5, -4, brickMat);
    addBox(6, 11, 6, 9.5, 5.5, 4, brickMat);
    const l1 = createStreetLampRig({ position: [-5.5, 0, -6], yaw: Math.PI * 0.5, intensity: 16, range: 22 });
    scenarioRoot.add(l1.root);

    const chassis = new Group();
    const bodyGeo = new BoxGeometry(1.9, 0.95, 4.1);
    bodyGeo.computeTangents();
    const bodyMesh = new Mesh(bodyGeo, darkMetalMat);
    bodyMesh.position.set(0, 0.72, 0);
    bodyMesh.castShadow = true;
    const cabinGeo = new BoxGeometry(1.65, 0.65, 2.1);
    cabinGeo.computeTangents();
    const cabinMesh = new Mesh(cabinGeo, stoneMat);
    cabinMesh.position.set(0, 1.45, -0.2);
    cabinMesh.castShadow = true;
    const lightRig = createVehicleLightRig({ headlightIntensity: 28, headlightRange: 38 });
    chassis.add(bodyMesh, cabinMesh, lightRig.root);
    scenarioRoot.add(chassis);
    activeVehicle = chassis;

    volCtrl.createGroundMist([0, 1.4, 0], 24, 3.8, 0.055);
  }

  rngDensity.value = scene.volumetricLighting.density.toFixed(3);
  valDensity.textContent = scene.volumetricLighting.density.toFixed(3);
  rngAniso.value = scene.volumetricLighting.anisotropy.toFixed(2);
  valAniso.textContent = scene.volumetricLighting.anisotropy.toFixed(2);

  camera.position.set(spec.camPos[0], spec.camPos[1], spec.camPos[2]);
  orbit.target.set(spec.target[0], spec.target[1], spec.target[2]);
  orbit.update();
}

selScenario.addEventListener('change', () => loadScenario(Number(selScenario.value)));
btnPrevScene.addEventListener('click', () => loadScenario(currentScenarioIdx - 1));
btnNextScene.addEventListener('click', () => loadScenario(currentScenarioIdx + 1));
selPreset.addEventListener('change', () => {
  const pid = selPreset.value as VolumetricPresetId;
  volCtrl.applyPreset(pid, false);
  rngDensity.value = scene.volumetricLighting.density.toFixed(3);
  valDensity.textContent = scene.volumetricLighting.density.toFixed(3);
});
selQuality.addEventListener('change', () => {
  volCtrl.setQuality(selQuality.value as VolumetricQualityPreset);
});
rngSunElev.addEventListener('input', () => {
  const elev = Number(rngSunElev.value);
  valSunElev.textContent = `${elev}°`;
  volCtrl.setTimeOfDay(elev, SCENARIOS[currentScenarioIdx]!.sunAzim);
});
rngDensity.addEventListener('input', () => {
  const d = Number(rngDensity.value);
  valDensity.textContent = d.toFixed(3);
  scene.volumetricLighting.density = d;
  volPass.density = d;
});
rngAniso.addEventListener('input', () => {
  const g = Number(rngAniso.value);
  valAniso.textContent = g.toFixed(2);
  scene.volumetricLighting.anisotropy = g;
  volPass.anisotropy = g;
});
chkShadows.addEventListener('change', () => {
  volPass.volumetricShadows = chkShadows.checked;
});
chkTemporal.addEventListener('change', () => {
  volPass.temporalReprojection = chkTemporal.checked;
});
chkClouds.addEventListener('change', () => {
  volPass.cloudShadows = chkClouds.checked;
});
btnBlast.addEventListener('click', () => {
  volCtrl.triggerExplosionVolume(new Vector3((Math.random() - 0.5) * 6, 1.4, (Math.random() - 0.5) * 4), {
    baseRadius: 2.2,
    maxRadius: 7.5,
    durationSeconds: 7.5,
    smokeDensity: 0.14,
  });
});

window.addEventListener('resize', () => {
  resizeCanvas();
  camera.aspect = canvas.width / canvas.height;
  camera.updateProjectionMatrix();
  composer.setSize(canvas.width, canvas.height);
});

const profiler = new Profiler(30);
let timeElapsed = 0;
let fpsSmooth = 60;

const volLoop: ECSSystem = {
  id: 'VolumetricLabsLoop',
  update(_world, dt) {
    if (dt > 0.0005) {
      fpsSmooth = lerp(fpsSmooth, 1 / dt, 0.1);
    }
    profiler.beginFrame();
    timeElapsed += dt;
    volCtrl.update(dt);

    for (const beacon of activeBeacons) {
      beacon.update(timeElapsed);
    }
    if (activeVehicle) {
      const zTravel = ((timeElapsed * 5.2) % 30) - 15;
      activeVehicle.position.set(0, 0, zTravel);
    }

    if (currentScenarioIdx === 9) {
      weather.update(dt, orbit.target);
      // Scenario 10 cycles clear/rain/fog automatically every ~6s
      const phase = Math.floor(timeElapsed / 6) % 3;
      const cond = phase === 0 ? 'rain' : phase === 1 ? 'fog' : 'clear';
      if (weather.state.condition !== cond) {
        weather.setWeather(cond, cond === 'fog' ? 'dawn' : 'day', false);
        volCtrl.syncWithWeather(cond, cond === 'fog' ? 'dawn' : 'day', false);
      }
    }

    if (currentScenarioIdx === 10 && movingNodes.length > 0) {
      // Moving shutter blades casting live dynamic volumetric shadow shafts
      movingNodes.forEach((node, idx) => {
        node.position.x = Math.sin(timeElapsed * 1.15 + idx * 0.9) * 8.5;
        node.setRotationFromEuler(new Euler(0, timeElapsed * 0.8 + idx, 0));
      });
    }

    orbit.update();
    profiler.recordResourceMetrics({
      drawCalls: renderer.info.drawCalls,
      triangles: Math.round(renderer.info.triangles),
      culledMeshes: renderer.info.culledMeshes,
      instancedDrawCalls: renderer.info.instancedDrawCalls,
      textures: renderer.info.textures,
      geometries: renderer.info.geometries,
    });
    profiler.endFrame();

    const tel = volPass.getTelemetry();
    const stats = volCtrl.getStats();
    diagEl.textContent =
      `Scene ${currentScenarioIdx + 1}/${SCENARIOS.length} | Preset: ${stats.preset} | Quality: ${tel.quality.toUpperCase()} (${tel.steps} steps @ ${tel.raymarchWidth}x${tel.raymarchHeight}) | ` +
      `FPS: ${Math.round(fpsSmooth)} | Volumes: ${tel.activeVolumes} | PtLights: ${tel.activePointLights} | SpotLights: ${tel.activeSpotLights} | ` +
      `Shadows: ${tel.shadowsEnabled ? 'ON' : 'OFF'} | Temporal: ${tel.temporalEnabled ? 'ON' : 'OFF'} | VolCPU: ${tel.lastCpuMs.toFixed(2)}ms | DrawCalls: ${renderer.info.drawCalls}`;
  },
};

engine.systems.add(volLoop);
loadScenario(0);
engine.start();

(window as unknown as Record<string, unknown>).__AETHER_VOLUMETRIC__ = {
  selectScenario: (idx: number) => loadScenario(idx),
  setPreset: (id: VolumetricPresetId) => {
    volCtrl.applyPreset(id, true);
    selPreset.value = id;
  },
  setQuality: (q: VolumetricQualityPreset) => {
    volCtrl.setQuality(q);
    selQuality.value = q;
  },
  triggerExplosion: () => btnBlast.click(),
  getStats: () => ({
    scenarioIndex: currentScenarioIdx,
    scenarioName: SCENARIOS[currentScenarioIdx]?.name,
    ...volCtrl.getStats(),
    rendererInfo: renderer.info,
  }),
};
