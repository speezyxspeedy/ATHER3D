import {
  AmbientLight,
  BloomPass,
  BoxGeometry,
  ColorGradingPass,
  CylinderGeometry,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrbitControls,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Raycaster,
  SSAOPass,
  Scene,
  ShaderMaterial,
  SharpenPass,
  SphereGeometry,
  STYLIZED_ART_PROFILES,
  SurfaceDecalSystem,
  ToneMappingPass,
  TorusKnotGeometry,
  UNIVERSAL_MATERIAL_CATALOG,
  Vector3,
  VignettePass,
  VolumetricLightShaftPass,
  WebGL2Renderer,
  createChamferedBoxGeometry,
  createStylizedToonMaterial,
  createUniversalMaterial,
  defaultKnowledgeBase,
  type ECSSystem,
  type StylizedProfileId,
  type UniversalMaterialId,
} from '@aether3d/engine';
import { adviseVisualContext } from '@aether3d/rendering';
import {
  SPECIAL_EFFECT_SHADERS,
  createSpecialEffectShader,
  type SpecialEffectShaderId,
} from '@aether3d/shaders';
import {
  DataTexture,
  PBR_MATERIAL_PRESETS,
  TEXTURE_QUALITY_PROFILES,
  applyBurnAndCrackWeathering,
  blendSurfaceTextureLayers,
  extractHeightFromNormal,
  generateBlueNoiseTexture,
  generatePbrMaterialMaps,
  packTextureAtlas,
  resizeDataTexture,
  type GeneratedPbrMaterialMaps,
  type PbrPresetId,
  type SurfaceBlendMode,
} from '@aether3d/textures';
import { WaterSurface } from '@aether3d/water';

type LabMode = 'materials' | 'textures' | 'shaders' | 'stylized';
type MaterialFamilyTab = 'metals' | 'dielectrics' | 'organic';

const canvas = document.getElementById('graphics-lab-canvas') as HTMLCanvasElement;
const diagEl = document.getElementById('diag-report') as HTMLElement;

const selFamily = document.getElementById('sel-family') as HTMLSelectElement;
const rngWetness = document.getElementById('rng-wetness') as HTMLInputElement;
const valWetness = document.getElementById('val-wetness') as HTMLElement;
const rngWear = document.getElementById('rng-wear') as HTMLInputElement;
const valWear = document.getElementById('val-wear') as HTMLElement;
const rngDetail = document.getElementById('rng-detail') as HTMLInputElement;
const valDetail = document.getElementById('val-detail') as HTMLElement;
const selBlend = document.getElementById('sel-blend') as HTMLSelectElement;
const rngBlendAmt = document.getElementById('rng-blend-amt') as HTMLInputElement;
const valBlendAmt = document.getElementById('val-blend-amt') as HTMLElement;
const rngDissolve = document.getElementById('rng-dissolve') as HTMLInputElement;
const valDissolve = document.getElementById('val-dissolve') as HTMLElement;
const chkShafts = document.getElementById('chk-shafts') as HTMLInputElement;
const chkGrade = document.getElementById('chk-grade') as HTMLInputElement;
const chkSsao = document.getElementById('chk-ssao') as HTMLInputElement;
const btnDecal = document.getElementById('btn-decal') as HTMLButtonElement;

function resizeCanvas(): void {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  canvas.width = Math.max(2, Math.floor(window.innerWidth * dpr));
  canvas.height = Math.max(2, Math.floor(window.innerHeight * dpr));
}
resizeCanvas();

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const ssaoPass = new SSAOPass({ radius: 11, intensity: 0.48 });
const bloomPass = new BloomPass({ threshold: 0.92, strength: 0.36, radius: 0.55 });
const volumetricPass = new VolumetricLightShaftPass({
  density: 0.68,
  weight: 0.042,
  decay: 0.93,
  exposure: 0.44,
  threshold: 0.72,
  colorTint: [1.0, 0.91, 0.74],
});
const colorGradingPass = new ColorGradingPass({
  temperature: 0.04,
  tint: 0.0,
  lift: 0.0,
  gamma: 1.01,
  gain: 1.04,
  filmGrain: 0.006,
});
const toneMappingPass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.08, contrast: 1.06, saturation: 1.06 });
const vignettePass = new VignettePass({ offset: 1.06, darkness: 0.22 });
const fxaaPass = new FXAAPass();
const sharpenPass = new SharpenPass({ amount: 0.34 });

const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: canvas.width,
  height: canvas.height,
});
composer
  .addPass(ssaoPass)
  .addPass(bloomPass)
  .addPass(volumetricPass)
  .addPass(colorGradingPass)
  .addPass(toneMappingPass)
  .addPass(vignettePass)
  .addPass(fxaaPass)
  .addPass(sharpenPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
scene.backgroundColor = 0x7ba5cf;
scene.fogColor = 0x99bad8;
scene.fogDensity = 0.004;
scene.skyAtmosphere = true;

const camera = new PerspectiveCamera(46, canvas.width / canvas.height, 0.08, 240);
camera.position.set(0, 3.8, 12.2);
scene.activeCamera = camera;
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);

const orbit = new OrbitControls(camera, canvas, { minDistance: 4.5, maxDistance: 24, maxPolarAngle: Math.PI * 0.48 });
orbit.target.set(0, 1.35, 0);
orbit.update();

// Sun positioned visibly in forward upper sky so crepuscular VolumetricLightShaftPass streams cleanly past skyline arches
const ambientLight = new AmbientLight(0xcfe0f5, 0.24);
const hemiLight = new HemisphereLight(0xb6dcff, 0x38342d, 0.62);
const sunLight = new DirectionalLight(0xffe6bf, 3.2);
sunLight.position.set(-7.5, 9.5, -24);
sunLight.lookAt(new Vector3(0, 0.5, 0));
sunLight.castShadow = true;
sunLight.setShadow({ resolution: 2048, size: 30, cascades: 3, bias: 0.0008 });

const rimLight = new PointLight(0x68c4ff, 5.2, 22);
rimLight.position.set(6, 4.5, 6);
const warmAccent = new PointLight(0xffad5c, 4.8, 22);
warmAccent.position.set(-6.5, 4.0, 5.5);
scene.add(ambientLight, hemiLight, sunLight, rimLight, warmAccent);

// Shared base textures and pipeline diagnostics
const floorConcrete = generatePbrMaterialMaps('concrete', 256, 401);
const microStone = generatePbrMaterialMaps('gravel', 128, 402);
const microMetal = generatePbrMaterialMaps('cast_iron', 128, 403);
const pedestalMarble = generatePbrMaterialMaps('marble', 256, 404);
const blueNoisePreview = generateBlueNoiseTexture(64, 64, 405);
const resizedPreview = resizeDataTexture(floorConcrete.albedo, 128, 128);
const extractedHeight = extractHeightFromNormal(microMetal.normal, 12);

const atlasSamples: Array<{ id: string; maps: GeneratedPbrMaterialMaps }> = [
  { id: 'steel', maps: generatePbrMaterialMaps('stainless_steel', 128, 501) },
  { id: 'granite', maps: generatePbrMaterialMaps('granite', 128, 502) },
  { id: 'walnut', maps: generatePbrMaterialMaps('walnut', 128, 503) },
  { id: 'moss', maps: generatePbrMaterialMaps('moss', 128, 504) },
  { id: 'gold', maps: generatePbrMaterialMaps('gold', 128, 505) },
  { id: 'denim', maps: generatePbrMaterialMaps('denim', 128, 506) },
];
const packedAtlas = packTextureAtlas(
  atlasSamples.map((s) => ({ id: s.id, texture: s.maps.albedo })),
  { maxAtlasWidth: 512, padding: 4 },
);

const groundGeo = new PlaneGeometry(48, 48, 24, 24);
groundGeo.computeTangents();
const groundMat = new MeshStandardMaterial({
  color: 0xb9c0c8,
  map: floorConcrete.albedo,
  normalMap: floorConcrete.normal,
  detailNormalMap: microStone.normal,
  detailNormalScale: 12,
  detailNormalStrength: 0.72,
  metallicRoughnessMap: floorConcrete.metallicRoughness,
  aoMap: floorConcrete.ao,
  roughness: 0.76,
  metalness: 0.08,
  specularIntensity: 0.9,
});
const groundMesh = new Mesh(groundGeo, groundMat);
groundMesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
groundMesh.receiveShadow = true;
scene.add(groundMesh);

// Sunlit architectural colonnade in the background for crisp shadow casters + god-ray occlusion
const archGeo = createChamferedBoxGeometry(1.5, 7.2, 1.5, 0.06, 1, 1);
archGeo.computeTangents();
const beamGeo = createChamferedBoxGeometry(20, 1.1, 1.6, 0.06, 1, 1);
beamGeo.computeTangents();
const archMat = new MeshStandardMaterial({
  color: 0xd9dee6,
  map: pedestalMarble.albedo,
  normalMap: pedestalMarble.normal,
  detailNormalMap: microStone.normal,
  detailNormalScale: 8,
  detailNormalStrength: 0.45,
  roughness: 0.42,
  metalness: 0.08,
});
for (const px of [-8.4, -4.2, 0, 4.2, 8.4]) {
  const col = new Mesh(archGeo, archMat);
  col.position.set(px, 3.6, -9.5);
  col.castShadow = true;
  col.receiveShadow = true;
  scene.add(col);
}
const crossBeam = new Mesh(beamGeo, archMat);
crossBeam.position.set(0, 7.4, -9.5);
crossBeam.castShadow = true;
crossBeam.receiveShadow = true;
scene.add(crossBeam);

// Shared studio geometries
const sphereGeo = new SphereGeometry(0.76, 36, 24);
sphereGeo.computeTangents();
const knotGeo = new TorusKnotGeometry(0.54, 0.17, 72, 16);
knotGeo.computeTangents();
const plinthGeo = new CylinderGeometry(0.74, 0.84, 0.62, 24);
plinthGeo.computeTangents();
const panelGeo = new BoxGeometry(1.75, 1.75, 0.2);
panelGeo.computeTangents();
const plinthMat = createUniversalMaterial('marble', { roughness: 0.28, detailNormalMap: microStone.normal, detailNormalStrength: 0.35 });

// Decal stamping demo via SurfaceDecalSystem + Raycaster
const decalPx = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 64; y++) {
  const dy = (y / 63) * 2 - 1;
  for (let x = 0; x < 64; x++) {
    const dx = (x / 63) * 2 - 1;
    const r = Math.hypot(dx, dy);
    const ring = Math.max(0, 1 - Math.abs(r - 0.56) * 5.2);
    const dot = r < 0.22 ? 1 : 0;
    const a = Math.max(0, Math.min(1, Math.max(ring, dot) * (r < 0.9 ? 1 : 0)));
    const idx = (y * 64 + x) * 4;
    decalPx[idx] = 28;
    decalPx[idx + 1] = 212;
    decalPx[idx + 2] = 255;
    decalPx[idx + 3] = Math.round(a * 225);
  }
}
const decalTex = new DataTexture(64, 64, decalPx, { colorSpace: 'srgb', wrapS: 'clamp', wrapT: 'clamp', generateMipmaps: true });
const decalMat = new MeshPhysicalMaterial({
  map: decalTex,
  color: 0xffffff,
  emissive: 0x38bdf8,
  emissiveIntensity: 0.55,
  alphaMode: 'blend',
  roughness: 0.35,
});
const decalGeo = new PlaneGeometry(0.45, 0.45);
const decalSystem = new SurfaceDecalSystem(scene, { maxDecals: 24, defaultOffset: 0.014 });

// Group containers per Lab Tab
const modeGroups: Record<LabMode, Mesh[]> = {
  materials: [],
  textures: [],
  shaders: [],
  stylized: [],
};

// =========================================================================
// TAB 1: 70-Entry Universal Material Catalog + RNM Detail Normal
// =========================================================================
const MATERIAL_SETS: Record<MaterialFamilyTab, readonly UniversalMaterialId[]> = {
  metals: ['polished_steel', 'brushed_steel', 'chrome', 'gold', 'copper', 'bronze', 'anodized_aluminium', 'titanium'],
  dielectrics: ['clear_glass', 'frosted_glass', 'tinted_glass', 'automotive_glass', 'marble', 'granite', 'oak', 'walnut'],
  organic: ['abs_plastic', 'armor_composite', 'rubber', 'leather', 'suede', 'silk', 'skin', 'slate'],
};

const samplePositions: readonly [number, number][] = [
  [-4.8, 1.5],
  [-1.6, 1.5],
  [1.6, 1.5],
  [4.8, 1.5],
  [-4.8, -2.1],
  [-1.6, -2.1],
  [1.6, -2.1],
  [4.8, -2.1],
];

const heroMeshes: Mesh[] = [];
const heroPlinths: Mesh[] = [];

function buildMaterialsStage(): void {
  for (const [px, pz] of samplePositions) {
    const plinth = new Mesh(plinthGeo, plinthMat);
    plinth.position.set(px, 0.31, pz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    heroPlinths.push(plinth);
    modeGroups.materials.push(plinth);

    const mesh = new Mesh(sphereGeo, plinthMat);
    mesh.position.set(px, 1.48, pz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    heroMeshes.push(mesh);
    modeGroups.materials.push(mesh);
  }
  refreshUniversalMaterials();
}

function refreshUniversalMaterials(): void {
  const family = selFamily.value as MaterialFamilyTab;
  const ids = MATERIAL_SETS[family];
  const wetness = Number(rngWetness.value);
  const wear = Number(rngWear.value);
  const detailStrength = Number(rngDetail.value);

  valWetness.textContent = wetness.toFixed(2);
  valWear.textContent = wear.toFixed(2);
  valDetail.textContent = detailStrength.toFixed(2);

  for (let i = 0; i < heroMeshes.length; i++) {
    const id = ids[i]!;
    const spec = UNIVERSAL_MATERIAL_CATALOG[id];
    const isMetal = spec.family === 'metal';
    const mat = createUniversalMaterial(id, {
      wetness,
      wear,
      detailNormalMap: isMetal ? microMetal.normal : microStone.normal,
      detailNormalScale: isMetal ? 9 : 7,
      detailNormalStrength: spec.family === 'glass' ? detailStrength * 0.25 : detailStrength,
    });
    const prev = heroMeshes[i]!.material;
    heroMeshes[i]!.material = mat;
    if (prev !== plinthMat) prev.dispose();
  }
}

// =========================================================================
// TAB 2: 57 PBR Presets + Height-Blended Weathering + Texture Atlas
// =========================================================================
const blendPairs: readonly { base: PbrPresetId; overlay: PbrPresetId }[] = [
  { base: 'steel', overlay: 'rust' },
  { base: 'granite', overlay: 'moss' },
  { base: 'brick', overlay: 'snow' },
  { base: 'oak', overlay: 'water_ripples' },
];

const blendedMeshes: Mesh[] = [];
const burnedPanelMat = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, metalness: 0.25 });
let activeBlendedTextures: GeneratedPbrMaterialMaps[] = [];

function buildTexturesStage(): void {
  for (let i = 0; i < blendPairs.length; i++) {
    const px = (i - 1.5) * 3.1;
    const plinth = new Mesh(plinthGeo, plinthMat);
    plinth.position.set(px, 0.31, 0.9);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    modeGroups.textures.push(plinth);

    const panel = new Mesh(panelGeo, plinthMat);
    panel.position.set(px, 1.7, 0.9);
    panel.castShadow = true;
    panel.receiveShadow = true;
    scene.add(panel);
    blendedMeshes.push(panel);
    modeGroups.textures.push(panel);
  }

  // Packed Atlas preview board + Battle-scarred applyBurnAndCrackWeathering board
  const atlasMat = new MeshStandardMaterial({
    color: 0xffffff,
    map: packedAtlas.atlas,
    roughness: 0.45,
    metalness: 0.1,
  });
  const atlasBoard = new Mesh(new BoxGeometry(3.2, 2.2, 0.16), atlasMat);
  atlasBoard.position.set(-2.3, 1.5, -2.5);
  atlasBoard.castShadow = true;
  atlasBoard.receiveShadow = true;
  scene.add(atlasBoard);
  modeGroups.textures.push(atlasBoard);

  const rawPlate = generatePbrMaterialMaps('painted_metal', 256, 611);
  applyBurnAndCrackWeathering(rawPlate, { scorch: 0.65, cracks: 0.72, seed: 615 });
  burnedPanelMat.map = rawPlate.albedo;
  burnedPanelMat.normalMap = rawPlate.normal;
  burnedPanelMat.metallicRoughnessMap = rawPlate.metallicRoughness;
  burnedPanelMat.aoMap = rawPlate.ao;
  burnedPanelMat.detailNormalMap = microMetal.normal;
  burnedPanelMat.detailNormalStrength = 0.65;

  const scorchBoard = new Mesh(panelGeo, burnedPanelMat);
  scorchBoard.position.set(2.3, 1.5, -2.5);
  scorchBoard.castShadow = true;
  scorchBoard.receiveShadow = true;
  scene.add(scorchBoard);
  modeGroups.textures.push(scorchBoard);

  refreshTextureBlending();
}

function refreshTextureBlending(): void {
  const mode = selBlend.value as SurfaceBlendMode;
  const amount = Number(rngBlendAmt.value);
  valBlendAmt.textContent = amount.toFixed(2);

  for (const b of activeBlendedTextures) b.dispose();
  activeBlendedTextures = [];

  for (let i = 0; i < blendedMeshes.length; i++) {
    const pair = blendPairs[i]!;
    const base = generatePbrMaterialMaps(pair.base, 256, 700 + i * 17);
    const overPreset: PbrPresetId =
      mode === 'rust'
        ? 'rust'
        : mode === 'moss'
          ? 'moss'
          : mode === 'snow'
            ? 'snow'
            : mode === 'dirt'
              ? 'soil'
              : pair.overlay;
    const over = generatePbrMaterialMaps(overPreset, 256, 800 + i * 19);
    const combined = blendSurfaceTextureLayers(base, over, {
      mode,
      amount,
      heightContrast: 0.24,
      seed: 900 + i * 31,
    });
    base.dispose();
    over.dispose();
    activeBlendedTextures.push(combined);

    const prev = blendedMeshes[i]!.material;
    blendedMeshes[i]!.material = new MeshStandardMaterial({
      color: 0xffffff,
      map: combined.albedo,
      normalMap: combined.normal,
      detailNormalMap: i === 0 ? microMetal.normal : microStone.normal,
      detailNormalScale: 8,
      detailNormalStrength: 0.52,
      metallicRoughnessMap: combined.metallicRoughness,
      aoMap: combined.ao,
      roughness: 0.9,
      metalness: i === 0 ? 0.85 : 0.05,
    });
    if (prev !== plinthMat) prev.dispose();
  }
}

// =========================================================================
// TAB 3: Live Special-Effect Shaders & Custom ShaderMaterial Runtime
// =========================================================================
const EFFECT_IDS: readonly SpecialEffectShaderId[] = [
  'dissolve',
  'hologram',
  'energy_shield',
  'force_field',
  'heat_haze',
  'rim_xray',
];
const effectMaterials: Array<{ id: SpecialEffectShaderId; mat: ShaderMaterial; mesh: Mesh }> = [];

function buildShadersStage(): void {
  const coords: readonly [number, number][] = [
    [-4.2, 1.3],
    [0, 1.3],
    [4.2, 1.3],
    [-4.2, -2.3],
    [0, -2.3],
    [4.2, -2.3],
  ];

  for (let i = 0; i < EFFECT_IDS.length; i++) {
    const id = EFFECT_IDS[i]!;
    const [px, pz] = coords[i]!;
    const plinth = new Mesh(plinthGeo, plinthMat);
    plinth.position.set(px, 0.31, pz);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    modeGroups.shaders.push(plinth);

    const compiled = createSpecialEffectShader(id, 'glsl');
    const uniforms: Record<string, { value: number | readonly number[] }> = {};
    for (const [k, v] of Object.entries(compiled.spec.uniforms)) {
      uniforms[k] = { value: Array.isArray(v) ? [...v] : v };
    }
    const mat = new ShaderMaterial({
      vertexShader: compiled.vertexShader,
      fragmentShader: compiled.fragmentShader,
      uniforms,
      alphaMode: compiled.spec.transparent ? 'blend' : 'opaque',
      side: compiled.spec.doubleSided ? 'double' : 'front',
    });

    const mesh = new Mesh(i % 2 === 0 ? sphereGeo : knotGeo, mat);
    mesh.position.set(px, 1.68, pz);
    scene.add(mesh);
    modeGroups.shaders.push(mesh);
    effectMaterials.push({ id, mat, mesh });
  }
}

// =========================================================================
// TAB 4: Photoreal vs Anime/Stylized + Dynamic WaterSurface
// =========================================================================
let labWater: WaterSurface | null = null;
const stylizedProfiles: readonly StylizedProfileId[] = [
  'genshin_character',
  'genshin_hair',
  'anime_eye_gloss',
  'painterly_stone',
  'cel_metal',
];

function buildStylizedStage(): void {
  for (let i = 0; i < stylizedProfiles.length; i++) {
    const px = (i - 2) * 2.55;
    const plinth = new Mesh(plinthGeo, plinthMat);
    plinth.position.set(px, 0.31, 1.4);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    scene.add(plinth);
    modeGroups.stylized.push(plinth);

    const id = stylizedProfiles[i]!;
    const profile = STYLIZED_ART_PROFILES[id];
    const toonMat = createStylizedToonMaterial(id);
    const mesh = new Mesh(sphereGeo, toonMat);
    mesh.name = profile.label;
    mesh.position.set(px, 1.5, 1.4);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    modeGroups.stylized.push(mesh);
  }

  // Photorealistic reference hero + live physical clearcoat water basin
  const heroMat = new MeshPhysicalMaterial({
    color: 0xd83226,
    metalness: 0.25,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 0.45,
    detailNormalMap: microMetal.normal,
    detailNormalScale: 6,
    detailNormalStrength: 0.22,
  });
  const carSphere = new Mesh(knotGeo, heroMat);
  carSphere.position.set(0, 2.55, -2.4);
  carSphere.castShadow = true;
  scene.add(carSphere);
  modeGroups.stylized.push(carSphere);

  labWater = new WaterSurface({
    width: 9.5,
    depth: 5.5,
    segmentsX: 40,
    segmentsZ: 28,
    color: 0x165e7a,
    opacity: 0.86,
    material: createUniversalMaterial('water', {
      color: 0x165e7a,
      opacity: 0.86,
      alphaMode: 'blend',
    }),
  });
  labWater.position.set(0, 0.24, -2.5);
  scene.add(labWater);
  modeGroups.stylized.push(labWater);
}

buildMaterialsStage();
buildTexturesStage();
buildShadersStage();
buildStylizedStage();

let activeMode: LabMode = 'materials';
const tabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));

function setMode(mode: LabMode): void {
  activeMode = mode;
  for (const btn of tabButtons) {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  }
  for (const [m, list] of Object.entries(modeGroups) as Array<[LabMode, Mesh[]]>) {
    const vis = m === mode;
    for (const obj of list) obj.visible = vis;
  }
}
setMode('materials');

// Interactive Controls Wiring
for (const btn of tabButtons) {
  btn.addEventListener('click', () => {
    const mode = btn.dataset.mode as LabMode | undefined;
    if (mode) setMode(mode);
  });
}

selFamily.addEventListener('change', refreshUniversalMaterials);
rngWetness.addEventListener('input', refreshUniversalMaterials);
rngWear.addEventListener('input', refreshUniversalMaterials);
rngDetail.addEventListener('input', refreshUniversalMaterials);

selBlend.addEventListener('change', refreshTextureBlending);
rngBlendAmt.addEventListener('input', refreshTextureBlending);

rngDissolve.addEventListener('input', () => {
  valDissolve.textContent = Number(rngDissolve.value).toFixed(2);
});

chkShafts.addEventListener('change', () => {
  volumetricPass.enabled = chkShafts.checked;
});
chkGrade.addEventListener('change', () => {
  colorGradingPass.enabled = chkGrade.checked;
});
chkSsao.addEventListener('change', () => {
  ssaoPass.enabled = chkSsao.checked;
});

const stampRay = new Raycaster();
let decalStampAngle = 0;
function stampSampleDecal(ndcX: number, ndcY: number): void {
  stampRay.setFromCamera(ndcX, ndcY, camera);
  const targetMeshes = modeGroups[activeMode].filter((m) => m.visible && m !== labWater);
  const hits = stampRay.intersectObjects([groundMesh, ...targetMeshes], false);
  const first = hits[0];
  if (first?.normal) {
    decalSystem.spawnDecal({
      geometry: decalGeo,
      material: decalMat,
      point: first.point,
      normal: first.normal,
      rayDirection: stampRay.ray.direction,
      scale: 0.9,
      offset: 0.015,
      rollRadians: decalStampAngle,
    });
    decalStampAngle += 0.55;
  }
}

btnDecal.addEventListener('click', () => {
  stampSampleDecal((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.35);
});

canvas.addEventListener('dblclick', (ev) => {
  const rect = canvas.getBoundingClientRect();
  const ndcX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
  stampSampleDecal(ndcX, ndcY);
});

window.addEventListener('resize', () => {
  resizeCanvas();
  camera.aspect = canvas.width / canvas.height;
  camera.updateProjectionMatrix();
  composer.setSize(canvas.width, canvas.height);
});

// Knowledge & Visual Context query summary for diagnostics
const advisorSample = adviseVisualContext({
  category: 'weapon',
  surface: 'metal',
  weather: 'rain',
  age: 0.45,
});
const knowledgeStats = defaultKnowledgeBase.search('weathering hologram volumetric');
const presetCount = Object.keys(PBR_MATERIAL_PRESETS).length;
const universalCount = Object.keys(UNIVERSAL_MATERIAL_CATALOG).length;
const qualityTier = TEXTURE_QUALITY_PROFILES.high.id;

let elapsed = 0;
let fpsAccum = 0;
let fpsFrames = 0;
let displayFps = 60;
const yAxis = new Vector3(0, 1, 0);
const glRenderer = engine.getRenderer() as WebGL2Renderer | null;

const labSystem: ECSSystem = {
  id: 'GraphicsLabLoop',
  update(_world, dt) {
    elapsed += dt;
    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.4) {
      displayFps = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }

    for (const m of heroMeshes) m.rotation.setFromAxisAngle(yAxis, elapsed * 0.35);
    const dissolveCut = Number(rngDissolve.value);
    for (const ef of effectMaterials) {
      ef.mesh.rotation.setFromAxisAngle(yAxis, elapsed * 0.55);
      ef.mat.uniforms.uTime!.value = elapsed;
      if (ef.id === 'dissolve' && ef.mat.uniforms.uThreshold) {
        ef.mat.uniforms.uThreshold.value = dissolveCut;
      }
    }
    if (labWater && activeMode === 'stylized') {
      labWater.update(elapsed);
    }

    const caps = glRenderer?.capabilities;
    diagEl.textContent =
      `Mode: ${activeMode.toUpperCase()} | FPS: ${displayFps} | DrawCalls: ${glRenderer?.info.drawCalls ?? 0} | ` +
      `Universal: ${universalCount} | PBR Presets: ${presetCount} | Shaders: ${Object.keys(SPECIAL_EFFECT_SHADERS).length} | ` +
      `Atlas: ${packedAtlas.atlas.width}x${packedAtlas.atlas.height} (${Math.round(packedAtlas.utilization * 100)}%) | ` +
      `BlueNoise: ${blueNoisePreview.width}px | Resized: ${resizedPreview.width}px | HeightExtract: ${extractedHeight.width}px | ` +
      `Decals: ${decalSystem.count} | Advisor: ${advisorSample.suggestedUniversalId} (${qualityTier}) | ` +
      `KB Matches: ${knowledgeStats.length} | MaxTex: ${caps?.maxTextureSize ?? 'n/a'}`;
  },
};
engine.systems.add(labSystem);

engine.start();

// Expose clean debug hook on window for automated Playwright verification
(window as unknown as Record<string, unknown>).__AETHER_LAB__ = {
  setMode,
  stampSampleDecal: () => stampSampleDecal(0, -0.1),
  getStats: () => ({
    activeMode,
    universalCount,
    presetCount,
    shaderCount: Object.keys(SPECIAL_EFFECT_SHADERS).length,
    atlasUtilization: packedAtlas.utilization,
    decalCount: decalSystem.count,
    knowledgeCount: knowledgeStats.length,
    drawCalls: glRenderer?.info.drawCalls ?? 0,
  }),
};
