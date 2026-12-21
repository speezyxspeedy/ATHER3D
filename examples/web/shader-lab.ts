import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Engine,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Scene,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type ECSSystem,
} from '@aether3d/engine';
import {
  createAnimeToonGraph,
  createProceduralStoneGraph,
  createStylizedWaterGraph,
} from '@aether3d/shader-graph';
import {
  generateStoneTexture,
  generateWoodGrainTexture,
} from '@aether3d/textures';
import {
  BIOME_GRASS_PRESETS,
  createGrassField,
  updateGrassFieldWind,
  type BiomeGrassPresetName,
  type GrassFieldInstanceData,
  type TramplingObstacle,
} from '@aether3d/vegetation';
import {
  WaterRippleSystem,
  WaterSurface,
  WaveSimulation2D,
  createStylizedWaterConfig,
  type StylizedWaterPresetName,
} from '@aether3d/water';

type LabMode = 'water' | 'grass' | 'materials' | 'graph';
type SkyMode = 'day' | 'sunrise' | 'sunset' | 'night';

const SKY_RIGS: Record<
  SkyMode,
  {
    bg: [number, number, number];
    ambient: [number, number, number];
    ambientIntensity: number;
    sun: [number, number, number];
    sunIntensity: number;
    sunPos: [number, number, number];
  }
> = {
  day: {
    bg: [0.38, 0.64, 0.92],
    ambient: [0.65, 0.78, 0.96],
    ambientIntensity: 0.75,
    sun: [1.0, 0.97, 0.9],
    sunIntensity: 2.2,
    sunPos: [12, 18, 10],
  },
  sunrise: {
    bg: [0.85, 0.52, 0.44],
    ambient: [0.85, 0.56, 0.48],
    ambientIntensity: 0.65,
    sun: [1.0, 0.68, 0.42],
    sunIntensity: 2.4,
    sunPos: [18, 7, -12],
  },
  sunset: {
    bg: [0.46, 0.24, 0.42],
    ambient: [0.62, 0.36, 0.52],
    ambientIntensity: 0.58,
    sun: [1.0, 0.48, 0.32],
    sunIntensity: 2.1,
    sunPos: [-16, 6, 12],
  },
  night: {
    bg: [0.04, 0.07, 0.15],
    ambient: [0.16, 0.24, 0.42],
    ambientIntensity: 0.5,
    sun: [0.62, 0.76, 1.0],
    sunIntensity: 1.4,
    sunPos: [-10, 16, -10],
  },
};

function setColorRGB(target: Color, r: number, g: number, b: number): void {
  target.r = r;
  target.g = g;
  target.b = b;
}

function rgbToHex(r: number, g: number, b: number): number {
  const ri = Math.max(0, Math.min(255, Math.round(r * 255)));
  const gi = Math.max(0, Math.min(255, Math.round(g * 255)));
  const bi = Math.max(0, Math.min(255, Math.round(b * 255)));
  return (ri << 16) | (gi << 8) | bi;
}

const canvas = document.getElementById('shader-lab-canvas') as HTMLCanvasElement;
const telemetryEl = document.getElementById('telemetry')!;

const engine = new Engine({
  renderer: 'webgl2',
  antialias: true,
});

const scene = new Scene();
scene.backgroundColor = rgbToHex(0.38, 0.64, 0.92);

const camera = new PerspectiveCamera(50, window.innerWidth / Math.max(window.innerHeight, 1), 0.1, 200);
camera.position.set(0, 5.2, 11.5);
camera.lookAt(new Vector3(0, 0.8, 0));

const ambientLight = new AmbientLight(new Color(0.65, 0.78, 0.96), 0.75);
scene.add(ambientLight);

const sunLight = new DirectionalLight(new Color(1, 0.97, 0.9), 2.2);
sunLight.position.set(12, 18, 10);
sunLight.lookAt(new Vector3(0, 0, 0));
sunLight.castShadow = true;
scene.add(sunLight);

const accentLight = new PointLight(new Color(0.45, 0.85, 1.0), 1.4, 24);
accentLight.position.set(-4, 4, 4);
scene.add(accentLight);

// ── Mode 1: Anime Water & Ripples ────────────────────────────────────────────
const waterGroup = new Scene();
const waterConfig = createStylizedWaterConfig('anime_lagoon');
const waterSurface = new WaterSurface({
  width: 18,
  depth: 18,
  segmentsX: 48,
  segmentsZ: 48,
  color: new Color(waterConfig.midColor[0], waterConfig.midColor[1], waterConfig.midColor[2]),
  opacity: waterConfig.opacity,
  waves: [
    { directionX: 1, directionZ: 0.4, amplitude: 0.12, wavelength: 4.5, speed: 1.2 },
    { directionX: -0.6, directionZ: 0.8, amplitude: 0.06, wavelength: 2.3, speed: 1.7 },
  ],
});
waterGroup.add(waterSurface);

const seabedMat = new MeshToonMaterial({
  color: new Color(0.18, 0.32, 0.36),
  bands: 3,
  rimStrength: 0.15,
});
const seabed = new Mesh(new PlaneGeometry(18, 18, 8, 8), seabedMat);
seabed.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
seabed.position.y = -0.75;
waterGroup.add(seabed);

const steppingStoneMat = new MeshToonMaterial({
  color: new Color(0.62, 0.66, 0.72),
  bands: 3,
  rimColor: new Color(0.85, 0.96, 1.0),
  rimStrength: 0.45,
});
const islandOrb = new Mesh(new SphereGeometry(1.15, 24, 18), steppingStoneMat);
islandOrb.position.set(0, 0.2, 0);
islandOrb.castShadow = true;
waterGroup.add(islandOrb);

const floatOrb = new Mesh(
  new SphereGeometry(0.45, 20, 14),
  new MeshToonMaterial({
    color: new Color(0.98, 0.56, 0.18),
    bands: 3,
    rimColor: new Color(1.0, 0.94, 0.75),
    rimStrength: 0.6,
  }),
);
floatOrb.position.set(-2.6, 0.15, 1.8);
waterGroup.add(floatOrb);

const rippleSystem = new WaterRippleSystem();
const waveSim = new WaveSimulation2D({ resolution: 32, speed: 0.22, damping: 0.98 });
scene.add(waterGroup);

// ── Mode 2: Stylized Grass & Wind ────────────────────────────────────────────
const grassGroup = new Scene();
grassGroup.visible = false;
const grassGroundGeo = new PlaneGeometry(14, 14, 12, 12);
const grassGroundMat = new MeshToonMaterial({
  color: new Color(0.16, 0.34, 0.14),
  bands: 3,
  rimStrength: 0.1,
});
const grassGround = new Mesh(grassGroundGeo, grassGroundMat);
grassGround.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
grassGround.receiveShadow = true;
grassGroup.add(grassGround);

const grassGroundMatrix = new Matrix4().compose(
  new Vector3(0, 0, 0),
  new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2),
  new Vector3(1, 1, 1),
);

const trampleRock = new Mesh(
  new SphereGeometry(1.1, 20, 16),
  new MeshToonMaterial({
    color: new Color(0.46, 0.48, 0.54),
    bands: 3,
    rimColor: new Color(0.85, 0.9, 1.0),
    rimStrength: 0.35,
  }),
);
trampleRock.position.set(0, 0.4, 0);
trampleRock.castShadow = true;
grassGroup.add(trampleRock);

let grassObstacles: TramplingObstacle[] = [{ x: 0, y: 0, z: 0, radius: 1.4 }];
let activeGrassField: GrassFieldInstanceData = createGrassField(grassGroundGeo, {
  preset: 'meadow',
  density: 8,
  maxInstances: 1500,
  seed: 2026,
  obstacles: grassObstacles,
}, grassGroundMatrix);
grassGroup.add(activeGrassField.mesh);
scene.add(grassGroup);

// ── Mode 3: Toon vs PBR Materials ────────────────────────────────────────────
const materialsGroup = new Scene();
materialsGroup.visible = false;

const matFloor = new Mesh(
  new PlaneGeometry(16, 12, 4, 4),
  new MeshStandardMaterial({ color: new Color(0.16, 0.19, 0.26), roughness: 0.85, metalness: 0.05 }),
);
matFloor.rotation.setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2);
matFloor.position.y = -1.1;
matFloor.receiveShadow = true;
materialsGroup.add(matFloor);

const toonShowcaseMat = new MeshToonMaterial({
  color: new Color(0.95, 0.42, 0.38),
  bands: 3,
  rimColor: new Color(0.92, 0.96, 1.0),
  rimPower: 2.6,
  rimStrength: 0.55,
});
const toonMesh = new Mesh(new SphereGeometry(0.95, 28, 20), toonShowcaseMat);
toonMesh.position.set(-3.6, 0.2, 0);
toonMesh.castShadow = true;
materialsGroup.add(toonMesh);

const clearcoatMat = new MeshPhysicalMaterial({
  color: new Color(0.16, 0.56, 0.94),
  roughness: 0.18,
  metalness: 0.25,
  clearcoat: 1.0,
  clearcoatRoughness: 0.08,
});
const clearcoatMesh = new Mesh(new TorusGeometry(0.75, 0.28, 20, 36), clearcoatMat);
clearcoatMesh.position.set(-1.2, 0.25, 0);
clearcoatMesh.castShadow = true;
materialsGroup.add(clearcoatMesh);

const stoneTex = generateStoneTexture(128, 128, { seed: 99 });
const stoneMesh = new Mesh(
  new BoxGeometry(1.5, 1.5, 1.5),
  new MeshStandardMaterial({ map: stoneTex, roughness: 0.82, metalness: 0.05 }),
);
stoneMesh.position.set(1.2, 0.2, 0);
stoneMesh.castShadow = true;
materialsGroup.add(stoneMesh);

const woodTex = generateWoodGrainTexture(128, 128, { seed: 41 });
const woodMesh = new Mesh(
  new SphereGeometry(0.95, 24, 18),
  new MeshStandardMaterial({ map: woodTex, roughness: 0.62, metalness: 0.05 }),
);
woodMesh.position.set(3.6, 0.2, 0);
woodMesh.castShadow = true;
materialsGroup.add(woodMesh);

scene.add(materialsGroup);

// ── Mode 4: Shader Graph Live Preview ────────────────────────────────────────
const graphGroup = new Scene();
graphGroup.visible = false;
const graphPreviewMat = new MeshToonMaterial({
  color: new Color(0.22, 0.72, 0.92),
  bands: 3,
  rimColor: new Color(0.95, 1.0, 1.0),
  rimStrength: 0.65,
});
const graphPreviewMesh = new Mesh(new TorusGeometry(1.3, 0.45, 24, 48), graphPreviewMat);
graphPreviewMesh.position.set(0, 0.7, 0);
graphPreviewMesh.castShadow = true;
graphGroup.add(graphPreviewMesh);
scene.add(graphGroup);

// ── UI State & Bindings ──────────────────────────────────────────────────────
let currentMode: LabMode = 'water';
let graphLang: 'glsl' | 'wgsl' = 'glsl';
let currentGrassPreset: BiomeGrassPresetName = 'meadow';
let windStrengthOverride = BIOME_GRASS_PRESETS.meadow.wind.strength;
let windSpeedOverride = BIOME_GRASS_PRESETS.meadow.wind.speed;

const panelMap: Record<LabMode, HTMLElement> = {
  water: document.getElementById('controls-water')!,
  grass: document.getElementById('controls-grass')!,
  materials: document.getElementById('controls-materials')!,
  graph: document.getElementById('controls-graph')!,
};

function setMode(mode: LabMode): void {
  currentMode = mode;
  waterGroup.visible = mode === 'water';
  grassGroup.visible = mode === 'grass';
  materialsGroup.visible = mode === 'materials';
  graphGroup.visible = mode === 'graph';

  for (const [k, el] of Object.entries(panelMap)) {
    el.classList.toggle('hidden', k !== mode);
  }
  document.querySelectorAll<HTMLButtonElement>('#mode-tabs .tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
}

document.getElementById('mode-tabs')!.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mode]');
  if (target?.dataset.mode) setMode(target.dataset.mode as LabMode);
});

document.getElementById('sky-buttons')!.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-sky]');
  if (!target?.dataset.sky) return;
  const sky = SKY_RIGS[target.dataset.sky as SkyMode];
  scene.backgroundColor = rgbToHex(sky.bg[0], sky.bg[1], sky.bg[2]);
  setColorRGB(ambientLight.color, sky.ambient[0], sky.ambient[1], sky.ambient[2]);
  ambientLight.intensity = sky.ambientIntensity;
  setColorRGB(sunLight.color, sky.sun[0], sky.sun[1], sky.sun[2]);
  sunLight.intensity = sky.sunIntensity;
  sunLight.position.set(sky.sunPos[0], sky.sunPos[1], sky.sunPos[2]);
  sunLight.lookAt(new Vector3(0, 0, 0));
  document.querySelectorAll<HTMLButtonElement>('#sky-buttons .pill').forEach((btn) => {
    btn.classList.toggle('active', btn === target);
  });
});

// Water controls
const waterPresetSelect = document.getElementById('water-preset') as HTMLSelectElement;
const waveHeightInput = document.getElementById('wave-height') as HTMLInputElement;
const waveSpeedInput = document.getElementById('wave-speed') as HTMLInputElement;
const rippleReadout = document.getElementById('ripple-readout')!;

function applyWaterSettings(): void {
  const preset = createStylizedWaterConfig(waterPresetSelect.value as StylizedWaterPresetName);
  const h = Number(waveHeightInput.value);
  const spd = Number(waveSpeedInput.value);
  document.getElementById('val-wave-height')!.textContent = h.toFixed(2);
  document.getElementById('val-wave-speed')!.textContent = spd.toFixed(2);
  waterSurface.waves.length = 0;
  waterSurface.waves.push(
    { directionX: 1, directionZ: 0.4, amplitude: h, wavelength: 4.5, speed: spd },
    { directionX: -0.6, directionZ: 0.8, amplitude: h * 0.5, wavelength: 2.3, speed: spd * 1.4 },
  );
  const mat = waterSurface.material;
  if (mat && 'color' in mat) {
    setColorRGB((mat as MeshStandardMaterial).color, preset.midColor[0], preset.midColor[1], preset.midColor[2]);
    mat.opacity = preset.opacity;
  }
}

waterPresetSelect.addEventListener('change', applyWaterSettings);
waveHeightInput.addEventListener('input', applyWaterSettings);
waveSpeedInput.addEventListener('input', applyWaterSettings);

let elapsed = 0;
document.getElementById('emit-ripple')!.addEventListener('click', () => {
  const rx = (Math.random() - 0.5) * 4;
  const rz = (Math.random() - 0.5) * 4;
  rippleSystem.addRipple(rx, rz, elapsed);
  waveSim.inject(0.5 + rx / 18, 0.5 + rz / 18, 0.85, 0.08);
});

// Grass controls
const grassPresetSelect = document.getElementById('grass-preset') as HTMLSelectElement;
const windStrengthInput = document.getElementById('wind-strength') as HTMLInputElement;
const windSpeedInput = document.getElementById('wind-speed') as HTMLInputElement;
const trampleRadiusInput = document.getElementById('trample-radius') as HTMLInputElement;
const grassReadout = document.getElementById('grass-readout')!;

function rebuildGrassField(): void {
  grassGroup.remove(activeGrassField.mesh);
  currentGrassPreset = grassPresetSelect.value as BiomeGrassPresetName;
  const preset = BIOME_GRASS_PRESETS[currentGrassPreset];
  windStrengthOverride = Number(windStrengthInput.value);
  windSpeedOverride = Number(windSpeedInput.value);
  const trampleRad = Number(trampleRadiusInput.value);
  grassObstacles = [{ x: 0, y: 0, z: 0, radius: trampleRad }];
  const rockScale = trampleRad / 1.4;
  trampleRock.scale.set(rockScale, rockScale, rockScale);

  activeGrassField = createGrassField(grassGroundGeo, {
    preset: currentGrassPreset,
    density: 8,
    maxInstances: 1500,
    seed: 2026,
    obstacles: grassObstacles,
  }, grassGroundMatrix);
  grassGroup.add(activeGrassField.mesh);
  setColorRGB(grassGroundMat.color, preset.baseColor[0], preset.baseColor[1], preset.baseColor[2]);
  grassReadout.textContent = `Instances: ${activeGrassField.instanceCount} | Biome: ${preset.name}`;
}

grassPresetSelect.addEventListener('change', () => {
  const preset = BIOME_GRASS_PRESETS[grassPresetSelect.value as BiomeGrassPresetName];
  windStrengthInput.value = String(preset.wind.strength);
  windSpeedInput.value = String(preset.wind.speed);
  document.getElementById('val-wind-strength')!.textContent = preset.wind.strength.toFixed(2);
  document.getElementById('val-wind-speed')!.textContent = preset.wind.speed.toFixed(2);
  rebuildGrassField();
});
windStrengthInput.addEventListener('input', () => {
  windStrengthOverride = Number(windStrengthInput.value);
  document.getElementById('val-wind-strength')!.textContent = windStrengthOverride.toFixed(2);
});
windSpeedInput.addEventListener('input', () => {
  windSpeedOverride = Number(windSpeedInput.value);
  document.getElementById('val-wind-speed')!.textContent = windSpeedOverride.toFixed(2);
});
trampleRadiusInput.addEventListener('input', () => {
  const r = Number(trampleRadiusInput.value);
  document.getElementById('val-trample-radius')!.textContent = r.toFixed(2);
  rebuildGrassField();
});
grassReadout.textContent = `Instances: ${activeGrassField.instanceCount} | Biome: ${activeGrassField.preset.name}`;

// Materials controls
const toonBandsInput = document.getElementById('toon-bands') as HTMLInputElement;
const rimStrengthInput = document.getElementById('rim-strength') as HTMLInputElement;
toonBandsInput.addEventListener('input', () => {
  const bands = Number(toonBandsInput.value);
  document.getElementById('val-toon-bands')!.textContent = String(bands);
  toonShowcaseMat.bands = bands;
});
rimStrengthInput.addEventListener('input', () => {
  const strength = Number(rimStrengthInput.value);
  document.getElementById('val-rim-strength')!.textContent = strength.toFixed(2);
  toonShowcaseMat.rimStrength = strength;
});

// Shader Graph controls
const graphPresetSelect = document.getElementById('graph-preset') as HTMLSelectElement;
const graphMetaEl = document.getElementById('graph-meta')!;
const graphCodeEl = document.getElementById('graph-code')!;

function refreshGraphPreview(): void {
  const kind = graphPresetSelect.value;
  const graph =
    kind === 'water'
      ? createStylizedWaterGraph()
      : kind === 'toon'
        ? createAnimeToonGraph()
        : createProceduralStoneGraph();
  const compiled = graph.compile(graphLang);
  graphMetaEl.textContent = `Nodes: ${compiled.nodeCount} | Chunks: ${compiled.requiredChunks.join(', ') || 'none'}`;
  graphCodeEl.textContent = compiled.code;

  if (kind === 'water') {
    setColorRGB(graphPreviewMat.color, 0.16, 0.72, 0.92);
  } else if (kind === 'toon') {
    setColorRGB(graphPreviewMat.color, 0.92, 0.42, 0.36);
  } else {
    setColorRGB(graphPreviewMat.color, 0.54, 0.58, 0.64);
  }
}

graphPresetSelect.addEventListener('change', refreshGraphPreview);
document.getElementById('graph-lang-buttons')!.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-lang]');
  if (!target?.dataset.lang) return;
  graphLang = target.dataset.lang as 'glsl' | 'wgsl';
  document.querySelectorAll<HTMLButtonElement>('#graph-lang-buttons .pill').forEach((btn) => {
    btn.classList.toggle('active', btn === target);
  });
  refreshGraphPreview();
});
refreshGraphPreview();

// Resize & Main Loop
function onResize(): void {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  engine.resize(Math.round(w * pixelRatio), Math.round(h * pixelRatio));
}

let frameCount = 0;
let fpsAccum = 0;
let lastFps = 60;
const yAxis = new Vector3(0, 1, 0);
const xAxis = new Vector3(1, 0, 0);

const labSystem: ECSSystem = {
  id: 'shader-lab-update',
  update(_world, dt) {
    elapsed += dt;
    frameCount++;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      lastFps = Math.round(frameCount / fpsAccum);
      frameCount = 0;
      fpsAccum = 0;
    }

    const orbitAngle = elapsed * 0.22;
    camera.position.set(Math.sin(orbitAngle) * 11.2, 4.9, Math.cos(orbitAngle) * 11.2);
    camera.lookAt(new Vector3(0, 0.55, 0));

    if (currentMode === 'water') {
      waterSurface.update(dt);
      waveSim.step(1);
      rippleSystem.pruneExpired(elapsed);
      floatOrb.position.y = 0.16 + Math.sin(elapsed * 2.4) * 0.12;
      const peak = waveSim.sampleHeight(0.5, 0.5);
      rippleReadout.textContent = `Active Ripples: ${rippleSystem.getRipples().length} | Wave Center: ${peak.toFixed(3)}`;
    } else if (currentMode === 'grass') {
      const baseWind = BIOME_GRASS_PRESETS[currentGrassPreset].wind;
      updateGrassFieldWind(
        activeGrassField,
        elapsed,
        { ...baseWind, strength: windStrengthOverride, speed: windSpeedOverride },
        grassObstacles,
      );
    } else if (currentMode === 'materials') {
      toonMesh.rotation.setFromAxisAngle(yAxis, elapsed * 0.6);
      clearcoatMesh.rotation.setFromAxisAngle(xAxis, elapsed * 0.7);
      stoneMesh.rotation.setFromAxisAngle(yAxis, elapsed * 0.45);
      woodMesh.rotation.setFromAxisAngle(yAxis, elapsed * 0.55);
    } else {
      graphPreviewMesh.rotation.setFromAxisAngle(yAxis, elapsed * 0.7);
    }

    telemetryEl.textContent = `FPS ${lastFps} | Mode: ${currentMode.toUpperCase()} | WebGL2`;
  },
};

engine.setScene(scene);
engine.setCamera(camera);
engine.systems.add(labSystem);

await engine.initialize(canvas);
onResize();
window.addEventListener('resize', onResize, { passive: true });
window.addEventListener(
  'pagehide',
  () => {
    stoneTex.dispose();
    woodTex.dispose();
    engine.dispose();
  },
  { once: true },
);
engine.start();
