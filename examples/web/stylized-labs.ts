import {
  AmbientLight,
  BloomPass,
  BoxGeometry,
  CapsuleGeometry,
  Color,
  ColorGradingPass,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Engine,
  Euler,
  FXAAPass,
  FogVolume,
  Group,
  HemisphereLight,
  InstancedMesh,
  KuwaharaPainterlyPass,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  OrbitControls,
  OutlineEdgePass,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  PostProcessComposer,
  Quaternion,
  STYLIZED_ART_PROFILES,
  STYLIZED_SCENE_PRESETS,
  Scene,
  ScreenSpaceReflectionPass,
  SharpenPass,
  SphereGeometry,
  ToneMappingPass,
  TorusGeometry,
  TorusKnotGeometry,
  Vector3,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  WebGL2Renderer,
  applySurfaceWearOverlay,
  convertPbrToToonMaterial,
  createAnatomicalLimbGeometry,
  createBoulderGeometry,
  createChamferedBoxGeometry,
  createFlutedBarrelGeometry,
  createOrganicFoliageClusterGeometry,
  createOrganicTrunkGeometry,
  createStreetLampRig,
  createStylizedToonMaterial,
  type ECSSystem,
  type StylizedProfileId,
  type StylizedScenePresetId,
  type VolumetricPresetId,
} from '@aether3d/engine';
import { Profiler } from '@aether3d/profiler';
import {
  generatePbrMaterialMaps,
  generateStylizedTexture,
  type StylizedTextureKind,
} from '@aether3d/textures';
import { WaterSurface, createStylizedWaterConfig } from '@aether3d/water';

interface DisposableResource {
  dispose(): void;
}

interface ToonTrackEntry {
  material: MeshToonMaterial;
  baseOutlineWidth: number;
  baseRimStrength: number;
}

interface ScenarioContext {
  readonly root: Group;
  readonly trackToon: (mat: MeshToonMaterial) => MeshToonMaterial;
  readonly trackResource: <T extends DisposableResource>(res: T) => T;
  readonly addUpdater: (fn: (elapsed: number, dt: number) => void) => void;
}

interface ScenarioDefinition {
  readonly id: number;
  readonly title: string;
  readonly caption: string;
  readonly defaultPreset: StylizedScenePresetId;
  readonly volumetricPreset: VolumetricPresetId;
  readonly skyAtmosphere: boolean;
  readonly cameraPos: readonly [number, number, number];
  readonly cameraTarget: readonly [number, number, number];
  readonly build: (ctx: ScenarioContext, scene: Scene, atmosphere: VolumetricAtmosphereController) => void;
}

const canvas = document.getElementById('stylized-canvas') as HTMLCanvasElement;
const selScenario = document.getElementById('sel-scenario') as HTMLSelectElement;
const btnPrev = document.getElementById('btn-prev-scene') as HTMLButtonElement;
const btnNext = document.getElementById('btn-next-scene') as HTMLButtonElement;
const selPreset = document.getElementById('sel-preset') as HTMLSelectElement;
const rngOutline = document.getElementById('rng-outline') as HTMLInputElement;
const valOutline = document.getElementById('val-outline') as HTMLElement;
const rngBands = document.getElementById('rng-bands') as HTMLInputElement;
const valBands = document.getElementById('val-bands') as HTMLElement;
const chkEdge = document.getElementById('chk-edge') as HTMLInputElement;
const chkKuwahara = document.getElementById('chk-kuwahara') as HTMLInputElement;
const chkSsr = document.getElementById('chk-ssr') as HTMLInputElement;
const captionEl = document.getElementById('scene-caption') as HTMLElement;
const diagEl = document.getElementById('styl-diag') as HTMLElement;

// Sync preset selector cleanly with all 10 engine STYLIZED_SCENE_PRESETS
if (selPreset.options.length !== Object.keys(STYLIZED_SCENE_PRESETS).length) {
  selPreset.innerHTML = '';
  for (const spec of Object.values(STYLIZED_SCENE_PRESETS)) {
    const opt = document.createElement('option');
    opt.value = spec.id;
    opt.textContent = spec.label;
    selPreset.appendChild(opt);
  }
}

function sizeCanvasToViewport(): { width: number; height: number } {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const width = Math.max(2, Math.floor(window.innerWidth * dpr));
  const height = Math.max(2, Math.floor(window.innerHeight * dpr));
  canvas.width = width;
  canvas.height = height;
  return { width, height };
}

sizeCanvasToViewport();

const engine = new Engine({ renderer: 'webgl2', antialias: true });
await engine.initialize(canvas);

const ssrPass = new ScreenSpaceReflectionPass({
  intensity: 0.72,
  maxDistance: 24,
  steps: 28,
  thickness: 0.38,
  fresnelPower: 3.0,
});
ssrPass.enabled = false;

const volumetricPass = new VolumetricFogPass({ quality: 'high' });

const outlineEdgePass = new OutlineEdgePass({
  depthThreshold: 0.14,
  normalThreshold: 0.42,
  thickness: 1.25,
  strength: 0.45,
  edgeColor: [0.09, 0.08, 0.14],
  maxDistance: 72,
});

const kuwaharaPass = new KuwaharaPainterlyPass({
  radius: 2,
  strength: 0.0,
  paperGrain: 0.06,
  edgeDarken: 0.14,
});
kuwaharaPass.enabled = false;

const bloomPass = new BloomPass({ threshold: 0.9, strength: 0.35, radius: 0.55 });
const colorGradingPass = new ColorGradingPass({
  temperature: 0.02,
  tint: 0.0,
  lift: 0.0,
  gamma: 1.01,
  gain: 1.03,
  filmGrain: 0.002,
});
const toneMappingPass = new ToneMappingPass({
  mode: 'aces-filmic',
  exposure: 1.08,
  contrast: 1.05,
  saturation: 1.18,
});
const fxaaPass = new FXAAPass();
const sharpenPass = new SharpenPass({ amount: 0.24 });

const composer = new PostProcessComposer(engine.getRenderer()!, {
  width: canvas.width,
  height: canvas.height,
});
composer
  .addPass(ssrPass)
  .addPass(volumetricPass)
  .addPass(outlineEdgePass)
  .addPass(kuwaharaPass)
  .addPass(bloomPass)
  .addPass(colorGradingPass)
  .addPass(toneMappingPass)
  .addPass(fxaaPass)
  .addPass(sharpenPass);
engine.setPostProcessComposer(composer);

const scene = new Scene();
const camera = new PerspectiveCamera(46, canvas.width / canvas.height, 0.1, 320);
camera.position.set(0, 3.2, 8.6);
scene.activeCamera = camera;
scene.add(camera);
engine.setScene(scene);
engine.setCamera(camera);

const orbit = new OrbitControls(camera, canvas, {
  minDistance: 2.2,
  maxDistance: 78,
  maxPolarAngle: Math.PI * 0.495,
});

const ambientLight = new AmbientLight(0xd9e8ff, 0.34);
const hemiLight = new HemisphereLight(0xbfe0ff, 0x3b384c, 0.66);
const sunLight = new DirectionalLight(0xfff1dc, 2.8);
sunLight.position.set(16, 22, 14);
sunLight.lookAt(new Vector3(0, 1.5, 0));
sunLight.castShadow = true;
sunLight.setShadow({ resolution: 2048, size: 32, cascades: 3, bias: 0.0007 });
scene.add(ambientLight, hemiLight, sunLight);

const atmosphere = new VolumetricAtmosphereController({
  scene,
  pass: volumetricPass,
  sunLight,
  ambientLight,
  hemisphereLight: hemiLight,
  initialPreset: 'clear_atmosphere',
  quality: 'high',
});

let scenarioRoot = new Group();
scene.add(scenarioRoot);

let trackedToons: ToonTrackEntry[] = [];
let trackedResources: DisposableResource[] = [];
let scenarioUpdaters: Array<(elapsed: number, dt: number) => void> = [];
let activeScenarioIdx = 0;
let activePresetId: StylizedScenePresetId = 'anime_character';
let outlineMultiplier = Number(rngOutline.value) || 1.0;
let bandOverride = Number(rngBands.value) || 3;

function addMesh(
  parent: Group,
  geometry: BoxGeometry | PlaneGeometry | SphereGeometry | CylinderGeometry | TorusGeometry | TorusKnotGeometry | CapsuleGeometry | ConeGeometry | ReturnType<typeof createChamferedBoxGeometry>,
  material: MeshToonMaterial | MeshStandardMaterial | MeshPhysicalMaterial,
  pos: readonly [number, number, number],
  castShadow = true,
  receiveShadow = true,
): Mesh {
  const m = new Mesh(geometry, material);
  m.position.set(pos[0], pos[1], pos[2]);
  m.castShadow = castShadow;
  m.receiveShadow = receiveShadow;
  parent.add(m);
  return m;
}

function buildStylizedGround(
  ctx: ScenarioContext,
  size: number,
  colorHex: number,
  kind: StylizedTextureKind,
  shadowTintHex: number,
  bands = 3,
): Mesh {
  const geo = ctx.trackResource(new PlaneGeometry(size, size, 12, 12));
  geo.computeTangents();
  const tex = ctx.trackResource(generateStylizedTexture(kind, 256, 700 + Math.round(size)));
  const mat = ctx.trackToon(
    ctx.trackResource(
      new MeshToonMaterial({
        toonStyle: 'painterly',
        color: colorHex,
        map: tex.map,
        normalMap: tex.normal,
        bands,
        rampSoftness: 0.14,
        shadowThreshold: 0.46,
        shadowTint: shadowTintHex,
        rimStrength: 0.14,
        outlineWidth: 0,
      }),
    ),
  );
  const mesh = new Mesh(geo, mat);
  mesh.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  ctx.root.add(mesh);
  return mesh;
}

function buildAnimeBustCharacter(
  ctx: ScenarioContext,
  parent: Group,
  scale = 1.0,
  hairHex = 0x3b4884,
  outfitHex = 0x456cc4,
): Group {
  const fig = new Group();
  fig.scale.set(scale, scale, scale);
  parent.add(fig);

  const skinMat = ctx.trackToon(
    ctx.trackResource(
      createStylizedToonMaterial('genshin_character', {
        color: 0xffe0cc,
        shadowTint: 0xd48f9a,
        rimStrength: 0.46,
        outlineWidth: 1.5,
      }),
    ),
  );

  const hairMat = ctx.trackToon(
    ctx.trackResource(
      createStylizedToonMaterial('genshin_hair', {
        color: hairHex,
        shadowTint: 0x1e254e,
        rimColor: 0x9fd0ff,
        specularColor: 0xfff8e6,
        hairHighlightShift: 0.16,
        outlineWidth: 1.65,
      }),
    ),
  );

  const clothMat = ctx.trackToon(
    ctx.trackResource(
      createStylizedToonMaterial('anime_cloth', {
        color: outfitHex,
        shadowTint: 0x26315e,
        rimColor: 0xbad9ff,
        outlineWidth: 1.45,
      }),
    ),
  );

  const metalMat = ctx.trackToon(
    ctx.trackResource(
      createStylizedToonMaterial('cel_metal', {
        color: 0xe2c074,
        shadowTint: 0x614824,
        specularColor: 0xfff5c0,
        outlineWidth: 1.35,
      }),
    ),
  );

  const eyeMat = ctx.trackToon(
    ctx.trackResource(
      createStylizedToonMaterial('anime_eye_gloss', {
        color: 0x336ce0,
        shadowTint: 0x162254,
        specularColor: 0xffffff,
        outlineWidth: 0.45,
      }),
    ),
  );

  const torsoGeo = ctx.trackResource(createAnatomicalLimbGeometry({ length: 1.25, radiusTop: 0.34, radiusMid: 0.28, radiusBottom: 0.38 }));
  const legGeo = ctx.trackResource(createAnatomicalLimbGeometry({ length: 1.15, radiusTop: 0.14, radiusMid: 0.11, radiusBottom: 0.085 }));
  const armGeo = ctx.trackResource(createAnatomicalLimbGeometry({ length: 0.92, radiusTop: 0.1, radiusMid: 0.08, radiusBottom: 0.065 }));
  const headGeo = ctx.trackResource(new SphereGeometry(0.36, 32, 24));
  const hairCrownGeo = ctx.trackResource(new SphereGeometry(0.39, 30, 22));
  const hairLockGeo = ctx.trackResource(new ConeGeometry(0.14, 0.62, 14));
  const eyeGeo = ctx.trackResource(new SphereGeometry(0.068, 20, 16));
  const pauldronGeo = ctx.trackResource(new TorusGeometry(0.22, 0.075, 14, 24));

  // Legs & torso
  addMesh(fig, legGeo, clothMat, [-0.17, 0.58, 0]);
  addMesh(fig, legGeo, clothMat, [0.17, 0.58, 0]);
  addMesh(fig, torsoGeo, clothMat, [0, 1.56, 0]);

  // Arms
  const armL = addMesh(fig, armGeo, skinMat, [-0.46, 1.68, 0.03]);
  armL.setRotationFromEuler(new Euler(0.08, 0, 0.24));
  const armR = addMesh(fig, armGeo, skinMat, [0.46, 1.68, 0.03]);
  armR.setRotationFromEuler(new Euler(0.08, 0, -0.24));

  // Metallic pauldrons & belt ring
  const pauldronL = addMesh(fig, pauldronGeo, metalMat, [-0.4, 1.98, 0]);
  pauldronL.setRotationFromEuler(new Euler(Math.PI * 0.35, 0, 0.4));
  const pauldronR = addMesh(fig, pauldronGeo, metalMat, [0.4, 1.98, 0]);
  pauldronR.setRotationFromEuler(new Euler(Math.PI * 0.35, 0, -0.4));
  const belt = addMesh(fig, ctx.trackResource(new TorusGeometry(0.31, 0.055, 12, 28)), metalMat, [0, 1.18, 0]);
  belt.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));

  // Head + Anime Eyes
  addMesh(fig, headGeo, skinMat, [0, 2.48, 0]);
  const eyeL = addMesh(fig, eyeGeo, eyeMat, [-0.13, 2.49, 0.315], false, false);
  eyeL.scale.set(0.95, 1.2, 0.45);
  const eyeR = addMesh(fig, eyeGeo, eyeMat, [0.13, 2.49, 0.315], false, false);
  eyeR.scale.set(0.95, 1.2, 0.45);

  // Layered hair crown & twin-tail swept silhouette
  const crown = addMesh(fig, hairCrownGeo, hairMat, [0, 2.58, -0.05]);
  crown.scale.set(1.04, 1.0, 1.06);
  const bangs = [
    [-0.18, 2.55, 0.28, 0.35, -0.22],
    [0.0, 2.57, 0.3, 0.3, 0.0],
    [0.18, 2.55, 0.28, 0.35, 0.22],
  ] as const;
  for (const [bx, by, bz, rx, rz] of bangs) {
    const bang = addMesh(fig, hairLockGeo, hairMat, [bx, by, bz]);
    bang.setRotationFromEuler(new Euler(Math.PI + rx, 0, rz));
  }
  const twinL = addMesh(fig, ctx.trackResource(new CapsuleGeometry(0.11, 0.72, 10, 16)), hairMat, [-0.44, 2.38, -0.18]);
  twinL.setRotationFromEuler(new Euler(0.22, 0, 0.36));
  const twinR = addMesh(fig, ctx.trackResource(new CapsuleGeometry(0.11, 0.72, 10, 16)), hairMat, [0.44, 2.38, -0.18]);
  twinR.setRotationFromEuler(new Euler(0.22, 0, -0.36));

  return fig;
}

const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 0,
    title: '01 Anime Character Material Lab',
    caption: 'Anime Character Lab — genshin_character skin cheek SSS, hair double-band highlights, anime_cloth sheen, cel_metal, and anime_eye_gloss.',
    defaultPreset: 'anime_character',
    volumetricPreset: 'clear_atmosphere',
    skyAtmosphere: true,
    cameraPos: [0, 2.55, 5.1],
    cameraTarget: [0, 1.75, 0],
    build(ctx, sc) {
      buildStylizedGround(ctx, 28, 0xdce7f5, 'hand_painted_stone', 0x6f7db8, 3);
      const plinthGeo = ctx.trackResource(new CylinderGeometry(1.75, 2.0, 0.28, 36));
      const plinthMat = ctx.trackToon(
        ctx.trackResource(createStylizedToonMaterial('painterly_stone', { color: 0xe6edf6, outlineWidth: 1.1 })),
      );
      addMesh(ctx.root, plinthGeo, plinthMat, [0, 0.14, 0]);

      const turntable = new Group();
      turntable.position.set(0, 0.28, 0);
      ctx.root.add(turntable);
      buildAnimeBustCharacter(ctx, turntable, 1.0, 0x3b4884, 0x456cc4);

      const accentLight = new PointLight(0x8bc8ff, 4.5, 16);
      accentLight.position.set(-2.8, 3.0, -2.5);
      ctx.root.add(accentLight);
      sc.fogDensity = 0.0025;

      const yAxis = new Vector3(0, 1, 0);
      ctx.addUpdater((elapsed) => {
        turntable.rotation.setFromAxisAngle(yAxis, elapsed * 0.28);
      });
    },
  },
  {
    id: 1,
    title: '02 Anime Hair & Dual Eye Lab',
    caption: 'Hair & Eye Close-Up — Kajiya-Kay double anisotropic specular hair strands paired with glossy curved-iris dual-catchlight anime eyes.',
    defaultPreset: 'anime_character',
    volumetricPreset: 'morning_mist',
    skyAtmosphere: true,
    cameraPos: [0, 2.75, 4.4],
    cameraTarget: [0, 2.4, 0],
    build(ctx) {
      buildStylizedGround(ctx, 24, 0xd4dff2, 'watercolor_paper', 0x6a78b4, 2);
      const hairSpecs: ReadonlyArray<{ x: number; color: number; tint: number; eye: number; shift: number }> = [
        { x: -2.2, color: 0xd9587a, tint: 0x6d2240, eye: 0xf08c2b, shift: 0.12 },
        { x: 0.0, color: 0x3858b2, tint: 0x162254, eye: 0x2692ff, shift: 0.16 },
        { x: 2.2, color: 0xe8d08e, tint: 0x7c5e34, eye: 0x46c478, shift: 0.2 },
      ];
      const busts: Group[] = [];
      for (const spec of hairSpecs) {
        const g = new Group();
        g.position.set(spec.x, 0, 0);
        ctx.root.add(g);
        const fig = buildAnimeBustCharacter(ctx, g, 1.0, spec.color, spec.tint);
        // Apply unique hairHighlightShift & eye color to meshes in bust
        fig.traverse((node) => {
          if (node instanceof Mesh && node.material instanceof MeshToonMaterial) {
            if (node.material.toonStyle === 'hair') {
              node.material.hairHighlightShift = spec.shift;
            } else if (node.material.toonStyle === 'eye') {
              node.material.color.setHex(spec.eye);
            }
          }
        });
        busts.push(g);
      }
      const rim = new PointLight(0xffcbe0, 4.2, 16);
      rim.position.set(0, 3.2, -3.2);
      ctx.root.add(rim);
      const yAxis = new Vector3(0, 1, 0);
      ctx.addUpdater((elapsed) => {
        for (let i = 0; i < busts.length; i++) {
          busts[i]!.rotation.setFromAxisAngle(yAxis, Math.sin(elapsed * 0.7 + i) * 0.42);
        }
      });
    },
  },
  {
    id: 2,
    title: '03 Cel-Shaded Directional Action',
    caption: 'Cel Action Arena — Crisp ramp bands, orbiting energy blade arcs, emissive spell wisps (FogVolume), and dramatic sun + rim lighting.',
    defaultPreset: 'cel_shaded_action',
    volumetricPreset: 'golden_sunset',
    skyAtmosphere: true,
    cameraPos: [0, 3.9, 8.8],
    cameraTarget: [0, 1.8, 0],
    build(ctx) {
      buildStylizedGround(ctx, 34, 0xc9b9a6, 'hand_painted_stone', 0x493d66, 3);
      const heroGroup = new Group();
      ctx.root.add(heroGroup);
      buildAnimeBustCharacter(ctx, heroGroup, 1.15, 0x2d325a, 0xc23e48);

      const slashGeo = ctx.trackResource(new TorusGeometry(2.3, 0.09, 14, 48));
      const slashMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'cel',
            color: 0xffe26a,
            emissive: 0xff9d2e,
            emissiveIntensity: 1.5,
            bands: 2,
            rampSoftness: 0.02,
            outlineWidth: 1.2,
            outlineColor: 0x2b1106,
          }),
        ),
      );
      const slashRing = addMesh(heroGroup, slashGeo, slashMat, [0, 1.9, 0], false, false);
      slashRing.setRotationFromEuler(new Euler(0.55, 0, -0.35));

      const pillarGeo = ctx.trackResource(createFlutedBarrelGeometry({ radius: 0.55, height: 4.2, segments: 18 }));
      const pillarMat = ctx.trackToon(
        ctx.trackResource(createStylizedToonMaterial('painterly_stone', { color: 0x9fa6c2, bands: 3, outlineWidth: 1.5 })),
      );
      for (const [px, pz] of [[-4.2, -3.5], [4.2, -3.5], [-4.8, 2.8], [4.8, 2.8]] as const) {
        addMesh(ctx.root, pillarGeo, pillarMat, [px, 2.1, pz]);
      }

      const auraVolume = new FogVolume({
        shape: 'sphere',
        kind: 'mist',
        size: [3.2, 1.8, 3.2],
        density: 0.08,
        color: 0xffb36c,
        emissionColor: 0xff9438,
        emissionStrength: 0.5,
      });
      auraVolume.position.set(0, 1.2, 0);
      ctx.root.add(auraVolume);

      const coreLight = new PointLight(0xffa044, 7.0, 16);
      coreLight.position.set(0, 2.4, 1.8);
      ctx.root.add(coreLight);

      const rotAxis = new Vector3(0.3, 1, -0.2).normalize();
      ctx.addUpdater((elapsed) => {
        slashRing.rotation.setFromAxisAngle(rotAxis, elapsed * 2.1);
      });
    },
  },
  {
    id: 3,
    title: '04 Toon Shadow & Outline Studio',
    caption: 'Outline & Shadow Band Studio — Compare inverted-hull outlines, OutlineEdgePass depth/normal creases, and quantized shadow ramps.',
    defaultPreset: 'outline_focused',
    volumetricPreset: 'clear_atmosphere',
    skyAtmosphere: false,
    cameraPos: [0, 3.2, 8.6],
    cameraTarget: [0, 1.6, 0],
    build(ctx, sc) {
      sc.backgroundColor = 0xf0ece1;
      buildStylizedGround(ctx, 28, 0xe8e2d5, 'watercolor_paper', 0x626b8f, 3);

      const specs: ReadonlyArray<{ geo: ReturnType<typeof createChamferedBoxGeometry> | SphereGeometry | TorusKnotGeometry | TorusGeometry; x: number; y: number; color: number; style: 'cel' | 'metal' | 'skin' | 'painterly' }> = [
        { geo: ctx.trackResource(new SphereGeometry(0.88, 32, 24)), x: -3.1, y: 1.4, color: 0xe66a58, style: 'cel' },
        { geo: ctx.trackResource(new TorusKnotGeometry(0.68, 0.22, 96, 20)), x: -1.0, y: 1.65, color: 0x4ca6e8, style: 'metal' },
        { geo: ctx.trackResource(createChamferedBoxGeometry(1.3, 1.7, 1.3, 0.14)), x: 1.15, y: 1.25, color: 0xeac04a, style: 'painterly' },
        { geo: ctx.trackResource(new TorusGeometry(0.75, 0.26, 20, 42)), x: 3.25, y: 1.55, color: 0x9b6ae8, style: 'cel' },
      ];

      const movers: Mesh[] = [];
      for (const s of specs) {
        const mat = ctx.trackToon(
          ctx.trackResource(
            new MeshToonMaterial({
              toonStyle: s.style,
              color: s.color,
              bands: 3,
              shadowTint: 0x3b4469,
              rimStrength: 0.42,
              specularSize: 0.25,
              outlineWidth: 2.4,
              outlineColor: 0x161420,
            }),
          ),
        );
        const m = addMesh(ctx.root, s.geo, mat, [s.x, s.y, 0]);
        movers.push(m);
      }

      const axis = new Vector3(0.25, 1, 0.15).normalize();
      ctx.addUpdater((elapsed) => {
        for (let i = 0; i < movers.length; i++) {
          movers[i]!.rotation.setFromAxisAngle(axis, elapsed * 0.45 + i * 0.6);
        }
      });
    },
  },
  {
    id: 4,
    title: '05 Hand-Painted Material Lab',
    caption: 'Procedural Hand-Painted Textures — All 7 generateStylizedTexture brush-stroke + normal pairs shaded with warm-cool painterly ramps.',
    defaultPreset: 'hand_painted_fantasy',
    volumetricPreset: 'morning_mist',
    skyAtmosphere: true,
    cameraPos: [0, 3.6, 8.8],
    cameraTarget: [0, 1.2, 0],
    build(ctx) {
      buildStylizedGround(ctx, 30, 0xc3c6ad, 'anime_grass', 0x45605c, 3);
      const kinds: readonly StylizedTextureKind[] = [
        'hand_painted_wood',
        'hand_painted_stone',
        'anime_grass',
        'painterly_rock',
        'cel_fabric',
        'painterly_bark',
        'watercolor_paper',
      ];
      const sphereGeo = ctx.trackResource(new SphereGeometry(0.68, 28, 20));
      const plinthGeo = ctx.trackResource(new CylinderGeometry(0.62, 0.72, 0.55, 24));
      const plinthMat = ctx.trackToon(ctx.trackResource(createStylizedToonMaterial('painterly_stone', { color: 0xc2bea8 })));

      const balls: Mesh[] = [];
      for (let i = 0; i < kinds.length; i++) {
        const px = (i - (kinds.length - 1) * 0.5) * 1.85;
        const pz = Math.abs(i - 3) * 0.42 - 0.4;
        const tex = ctx.trackResource(generateStylizedTexture(kinds[i]!, 256, 300 + i * 17));
        const mat = ctx.trackToon(
          ctx.trackResource(
            new MeshToonMaterial({
              toonStyle: 'painterly',
              color: 0xffffff,
              map: tex.map,
              normalMap: tex.normal,
              bands: 4,
              rampSoftness: 0.16,
              shadowTint: 0x4a5578,
              specularSize: 0.09,
              outlineWidth: 1.15,
            }),
          ),
        );
        addMesh(ctx.root, plinthGeo, plinthMat, [px, 0.28, pz]);
        balls.push(addMesh(ctx.root, sphereGeo, mat, [px, 1.28, pz]));
      }
      const axis = new Vector3(0, 1, 0);
      ctx.addUpdater((elapsed) => {
        for (const b of balls) b.rotation.setFromAxisAngle(axis, elapsed * 0.35);
      });
    },
  },
  {
    id: 5,
    title: '06 Stylized Forest Atmosphere',
    caption: 'Stylized Forest Glade — Organic painterly trunks, soft foliage clusters, instanced stylized grass, and sunbeam FogVolume mist.',
    defaultPreset: 'anime_environment',
    volumetricPreset: 'forest_mist',
    skyAtmosphere: true,
    cameraPos: [0, 3.8, 12.2],
    cameraTarget: [0, 2.1, -2.0],
    build(ctx) {
      buildStylizedGround(ctx, 52, 0x74b85e, 'anime_grass', 0x2d5e58, 3);
      const barkTex = ctx.trackResource(generateStylizedTexture('painterly_bark', 256, 108));
      const trunkGeo = ctx.trackResource(createOrganicTrunkGeometry({ height: 4.8, baseRadius: 0.48, topRadius: 0.2, curveOffset: 0.35 }));
      const canopyGeo = ctx.trackResource(createOrganicFoliageClusterGeometry({ radius: 2.1, lobes: 7, seed: 42 }));
      const barkMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'painterly',
            color: 0xa47c5e,
            map: barkTex.map,
            normalMap: barkTex.normal,
            shadowTint: 0x3b2c38,
            outlineWidth: 1.25,
          }),
        ),
      );
      const canopyMat = ctx.trackToon(
        ctx.trackResource(
          createStylizedToonMaterial('stylized_foliage', {
            color: 0x58bf5c,
            shadowTint: 0x225e52,
            rimColor: 0xc2ff91,
            outlineWidth: 1.15,
          }),
        ),
      );
      const rockTex = ctx.trackResource(generateStylizedTexture('painterly_rock', 256, 209));
      const rockGeo = ctx.trackResource(createBoulderGeometry({ radius: 1.1, seed: 19, jaggedness: 0.22 }));
      const rockMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'painterly',
            color: 0x9aa4ae,
            map: rockTex.map,
            normalMap: rockTex.normal,
            shadowTint: 0x3e4b66,
            outlineWidth: 1.35,
          }),
        ),
      );

      const treeCoords: readonly [number, number, number][] = [
        [-6.5, -5.5, 1.15],
        [-2.8, -8.2, 1.28],
        [4.2, -7.4, 1.1],
        [7.6, -4.6, 0.95],
        [-7.2, 1.2, 0.9],
        [6.4, 1.8, 1.05],
      ];
      for (const [tx, tz, s] of treeCoords) {
        const tree = new Group();
        tree.position.set(tx, 0, tz);
        tree.scale.set(s, s, s);
        ctx.root.add(tree);
        addMesh(tree, trunkGeo, barkMat, [0, 2.3, 0]);
        addMesh(tree, canopyGeo, canopyMat, [0.15, 4.9, 0]);
        addMesh(tree, canopyGeo, canopyMat, [-0.9, 4.2, 0.6]).scale.set(0.75, 0.72, 0.75);
      }

      addMesh(ctx.root, rockGeo, rockMat, [-2.4, 0.55, -2.2]);
      addMesh(ctx.root, rockGeo, rockMat, [2.6, 0.45, -1.6]).scale.set(0.75, 0.6, 0.85);

      // Instanced stylized grass blades
      const bladeGeo = ctx.trackResource(new ConeGeometry(0.11, 0.65, 5));
      const bladeMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'painterly',
            color: 0x76d663,
            shadowTint: 0x2b6e52,
            outlineWidth: 0,
          }),
        ),
      );
      const grassCount = 180;
      const grass = new InstancedMesh(bladeGeo, bladeMat, grassCount);
      const pos = new Vector3();
      const quat = new Quaternion();
      const scaleVec = new Vector3();
      const mat4 = new Matrix4();
      const yAxis = new Vector3(0, 1, 0);
      for (let i = 0; i < grassCount; i++) {
        const angle = i * 2.39996;
        const rad = 1.4 + Math.sqrt(i / grassCount) * 14.0;
        pos.set(Math.cos(angle) * rad, 0.28, Math.sin(angle) * rad - 2.0);
        quat.setFromAxisAngle(yAxis, angle);
        const h = 0.75 + (i % 5) * 0.16;
        scaleVec.set(1, h, 1);
        mat4.compose(pos, quat, scaleVec);
        grass.setMatrixAt(i, mat4);
      }
      ctx.root.add(grass);

      const gladeMist = new FogVolume({
        shape: 'box',
        kind: 'mist',
        size: [28, 3.2, 24],
        density: 0.024,
        color: 0xbef0cb,
        baseHeight: 0,
        heightFalloff: 0.45,
        noiseScale: 0.08,
      });
      gladeMist.position.set(0, 1.4, -3.5);
      ctx.root.add(gladeMist);
    },
  },
  {
    id: 6,
    title: '07 Anime Sky, Clouds & Monoliths',
    caption: 'Anime Sky Horizon — Rayleigh/Mie procedural sky gradients, stylized towering clouds, torii shrine monoliths & atmospheric god rays.',
    defaultPreset: 'painterly_environment',
    volumetricPreset: 'golden_sunset',
    skyAtmosphere: true,
    cameraPos: [0, 3.5, 13.5],
    cameraTarget: [0, 4.2, -10],
    build(ctx, sc) {
      sc.atmosphere.cloudCoverage = 0.52;
      sc.atmosphere.cloudAltitude = 42;
      buildStylizedGround(ctx, 72, 0x8db669, 'anime_grass', 0x3b5878, 3);

      const vermilion = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'cel',
            color: 0xe6493c,
            shadowTint: 0x5c2240,
            rimColor: 0xffd29c,
            rimStrength: 0.55,
            outlineWidth: 1.6,
          }),
        ),
      );
      const stoneMat = ctx.trackToon(
        ctx.trackResource(createStylizedToonMaterial('painterly_stone', { color: 0xd0d6e6, outlineWidth: 1.4 })),
      );
      const colGeo = ctx.trackResource(new CylinderGeometry(0.42, 0.48, 8.2, 20));
      const lintelGeo = ctx.trackResource(createChamferedBoxGeometry(8.8, 0.68, 0.85, 0.08));

      // Iconic anime shrine torii gate silhouetted against the twilight sun
      addMesh(ctx.root, colGeo, vermilion, [-2.5, 4.1, -6.5]);
      addMesh(ctx.root, colGeo, vermilion, [2.5, 4.1, -6.5]);
      addMesh(ctx.root, lintelGeo, vermilion, [0, 7.8, -6.5]);
      addMesh(ctx.root, ctx.trackResource(createChamferedBoxGeometry(7.2, 0.45, 0.65, 0.06)), vermilion, [0, 6.2, -6.5]);

      // Floating ancient stone monoliths
      const monolithGeo = ctx.trackResource(createChamferedBoxGeometry(2.1, 9.5, 2.1, 0.14));
      for (const [mx, my, mz] of [[-11, 4.5, -18], [12, 5.2, -20], [0, 7.5, -26]] as const) {
        addMesh(ctx.root, monolithGeo, stoneMat, [mx, my, mz]);
      }

      // Stylized fluffy cloud puff cluster high above the gate
      const cloudMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'painterly',
            color: 0xfff3eb,
            shadowTint: 0x9aaad9,
            emissive: 0xffcfa3,
            emissiveIntensity: 0.18,
            bands: 3,
            rampSoftness: 0.22,
            outlineWidth: 0,
          }),
        ),
      );
      const cloudGeo = ctx.trackResource(new SphereGeometry(2.8, 22, 16));
      for (const [cx, cy, cz, cs] of [[-10, 14, -28, 1.3], [-6, 15, -27, 1.1], [9, 13.5, -29, 1.4], [14, 14.5, -28, 1.0]] as const) {
        const cl = addMesh(ctx.root, cloudGeo, cloudMat, [cx, cy, cz], false, false);
        cl.scale.set(cs * 1.5, cs * 0.85, cs);
      }
    },
  },
  {
    id: 7,
    title: '08 Stylized Water & SSR Coastline',
    caption: 'Stylized Lagoon & SSR — Animated Gerstner ocean waves framed by painterly cliffs, boardwalk, and Screen-Space Reflections.',
    defaultPreset: 'semi_realistic_anime',
    volumetricPreset: 'clear_atmosphere',
    skyAtmosphere: true,
    cameraPos: [0, 3.8, 11.4],
    cameraTarget: [0, 1.0, -3.5],
    build(ctx) {
      const waterCfg = createStylizedWaterConfig('anime_lagoon');
      const waterMat = ctx.trackResource(
        new MeshPhysicalMaterial({
          color: 0x1aa4c9,
          roughness: 0.08,
          metalness: 0.15,
          clearcoat: 0.9,
          clearcoatRoughness: 0.05,
          opacity: waterCfg.opacity,
          alphaMode: 'blend',
          side: 'double',
        }),
      );
      const water = ctx.trackResource(
        new WaterSurface({
          width: 48,
          depth: 48,
          segmentsX: 40,
          segmentsZ: 40,
          material: waterMat,
        }),
      );
      water.position.set(0, 0, -4);
      ctx.root.add(water);

      const rockTex = ctx.trackResource(generateStylizedTexture('painterly_rock', 256, 511));
      const rockMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'painterly',
            color: 0x8694a4,
            map: rockTex.map,
            normalMap: rockTex.normal,
            shadowTint: 0x2c4268,
            outlineWidth: 1.5,
          }),
        ),
      );
      const cliffGeo = ctx.trackResource(createBoulderGeometry({ radius: 2.6, seed: 71, jaggedness: 0.25 }));
      for (const [rx, ry, rz, s] of [[-7.2, 0.8, -6.5, 1.3], [7.8, 1.1, -7.2, 1.5], [-4.5, 0.3, -12, 1.8]] as const) {
        const rock = addMesh(ctx.root, cliffGeo, rockMat, [rx, ry, rz]);
        rock.scale.set(s, s * 1.15, s);
      }

      const lanternGlowMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'cel',
            color: 0xffd175,
            emissive: 0xffaa3b,
            emissiveIntensity: 1.8,
            outlineWidth: 1.2,
          }),
        ),
      );
      const woodMat = ctx.trackToon(ctx.trackResource(createStylizedToonMaterial('painterly_stone', { color: 0x7c543e })));
      addMesh(ctx.root, ctx.trackResource(new BoxGeometry(3.2, 0.32, 6.2)), woodMat, [0, 0.55, 2.4]);
      addMesh(ctx.root, ctx.trackResource(new CylinderGeometry(0.28, 0.34, 0.9, 14)), lanternGlowMat, [-1.25, 1.55, -0.2]);
      addMesh(ctx.root, ctx.trackResource(new CylinderGeometry(0.28, 0.34, 0.9, 14)), lanternGlowMat, [1.25, 1.55, -0.2]);

      const lanternLight = new PointLight(0xffb454, 6.5, 18);
      lanternLight.position.set(0, 2.2, -0.2);
      ctx.root.add(lanternLight);

      ctx.addUpdater((elapsed) => {
        water.update(elapsed);
      });
    },
  },
  {
    id: 8,
    title: '09 Stylized Cel City Skyline',
    caption: 'Anime Dusk Skyline — Cel-shaded towers, instanced facade windows, glowing streetlamps with volumetric cones & SSR wet boulevard.',
    defaultPreset: 'anime_environment',
    volumetricPreset: 'heavy_urban_fog',
    skyAtmosphere: true,
    cameraPos: [0, 4.4, 15.8],
    cameraTarget: [0, 3.6, -12],
    build(ctx) {
      const roadMaps = ctx.trackResource(generatePbrMaterialMaps('asphalt', 256, 610));
      const roadMat = ctx.trackResource(
        new MeshPhysicalMaterial({
          color: 0x262a34,
          map: roadMaps.albedo,
          normalMap: roadMaps.normal,
          roughness: 0.14,
          metalness: 0.08,
          clearcoat: 0.85,
          clearcoatRoughness: 0.08,
        }),
      );
      const road = new Mesh(ctx.trackResource(new PlaneGeometry(46, 64, 8, 8)), roadMat);
      road.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      road.receiveShadow = true;
      ctx.root.add(road);

      const buildingColors = [0x4c5e8a, 0x6073a6, 0x3b486b, 0x72598a];
      const towerGeo = ctx.trackResource(createChamferedBoxGeometry(4.2, 14.0, 4.2, 0.12));
      for (let i = 0; i < 8; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const row = Math.floor(i / 2);
        const heightScale = 0.75 + ((i * 37) % 10) * 0.09;
        const bMat = ctx.trackToon(
          ctx.trackResource(
            new MeshToonMaterial({
              toonStyle: 'cel',
              color: buildingColors[i % buildingColors.length]!,
              shadowTint: 0x1d233b,
              rimColor: 0xffb88c,
              rimStrength: 0.42,
              bands: 3,
              outlineWidth: 1.5,
            }),
          ),
        );
        const tower = addMesh(ctx.root, towerGeo, bMat, [side * (7.2 + (row % 2) * 1.4), 7.0 * heightScale, -5 - row * 7.2]);
        tower.scale.set(1, heightScale, 1);
      }

      // Emissive shopfront signs for warm-cool anime dusk contrast + SSR reflections
      const neonColors = [0xff7754, 0x52c8ff, 0xffc857];
      const signGeo = ctx.trackResource(new BoxGeometry(1.6, 0.72, 0.18));
      for (let i = 0; i < 6; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const z = -2.5 - Math.floor(i / 2) * 7.2;
        const sMat = ctx.trackToon(
          ctx.trackResource(
            new MeshToonMaterial({
              toonStyle: 'cel',
              color: neonColors[i % neonColors.length]!,
              emissive: neonColors[i % neonColors.length]!,
              emissiveIntensity: 1.8,
              outlineWidth: 1.0,
            }),
          ),
        );
        addMesh(ctx.root, signGeo, sMat, [side * 4.9, 2.8, z], false, false);
      }

      const lampA = createStreetLampRig({ position: [-3.8, 0, -1.5], color: 0xffb35c, intensity: 18, range: 22 });
      const lampB = createStreetLampRig({ position: [3.8, 0, -9.0], color: 0xffb35c, intensity: 18, range: 22 });
      ctx.root.add(lampA.root, lampB.root);
    },
  },
  {
    id: 9,
    title: '10 Hybrid PBR + Toon World',
    caption: 'Hybrid Realism + Stylized World — Weathered PBR steel/brick (rust, mud, moss, oil, peelingPaint) alongside convertPbrToToonMaterial companions.',
    defaultPreset: 'hybrid_pbr_toon',
    volumetricPreset: 'industrial_smoke',
    skyAtmosphere: true,
    cameraPos: [0, 3.1, 8.8],
    cameraTarget: [0, 1.4, 0],
    build(ctx) {
      const groundMaps = ctx.trackResource(generatePbrMaterialMaps('concrete', 256, 901));
      const pbrFloorMat = ctx.trackResource(
        new MeshPhysicalMaterial({
          color: 0xb6bcc6,
          map: groundMaps.albedo,
          normalMap: groundMaps.normal,
          metallicRoughnessMap: groundMaps.metallicRoughness,
          roughness: 0.24,
          metalness: 0.08,
          clearcoat: 0.55,
          clearcoatRoughness: 0.16,
        }),
      );
      const floor = new Mesh(ctx.trackResource(new PlaneGeometry(36, 36, 12, 12)), pbrFloorMat);
      floor.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
      floor.receiveShadow = true;
      ctx.root.add(floor);

      // Left: AAA PBR hero barrel & sphere with full surface weathering overlays (rust, mud, moss, oil, peelingPaint)
      const steelMaps = ctx.trackResource(generatePbrMaterialMaps('steel', 256, 902));
      const weatheredMaps = applySurfaceWearOverlay(steelMaps, {
        scratches: 0.45,
        dust: 0.3,
        rust: 0.55,
        mud: 0.35,
        moss: 0.28,
        oil: 0.42,
        peelingPaint: 0.52,
        seed: 77,
      });
      ctx.trackResource(weatheredMaps);
      const pbrCrateMat = ctx.trackResource(
        new MeshPhysicalMaterial({
          color: 0xd4d9df,
          map: weatheredMaps.albedo,
          normalMap: weatheredMaps.normal,
          metallicRoughnessMap: weatheredMaps.metallicRoughness,
          aoMap: weatheredMaps.ao,
          roughness: 0.48,
          metalness: 0.78,
          clearcoat: 0.32,
        }),
      );
      const brickMaps = ctx.trackResource(generatePbrMaterialMaps('brick', 256, 903));
      const pbrStandardBrick = ctx.trackResource(
        new MeshStandardMaterial({
          color: 0xd97d63,
          map: brickMaps.albedo,
          normalMap: brickMaps.normal,
          roughness: 0.72,
          metalness: 0.04,
        }),
      );

      const boxGeo = ctx.trackResource(createChamferedBoxGeometry(1.5, 1.5, 1.5, 0.1));
      const knotGeo = ctx.trackResource(new TorusKnotGeometry(0.68, 0.22, 84, 18));
      addMesh(ctx.root, boxGeo, pbrCrateMat, [-2.4, 0.75, 0]);
      addMesh(ctx.root, knotGeo, pbrStandardBrick, [-2.4, 2.25, 0]);

      // Right: Identical meshes converted automatically to stylized toon via convertPbrToToonMaterial!
      const convertedSteelToon = ctx.trackToon(
        ctx.trackResource(convertPbrToToonMaterial(pbrCrateMat, { outlineWidth: 1.85 })),
      );
      const convertedBrickToon = ctx.trackToon(
        ctx.trackResource(convertPbrToToonMaterial(pbrStandardBrick, { toonStyle: 'painterly', bands: 3, outlineWidth: 1.75 })),
      );
      addMesh(ctx.root, boxGeo, convertedSteelToon, [2.4, 0.75, 0]);
      addMesh(ctx.root, knotGeo, convertedBrickToon, [2.4, 2.25, 0]);

      // Center divider glowing crystal totem
      const centerMat = ctx.trackToon(
        ctx.trackResource(
          new MeshToonMaterial({
            toonStyle: 'metal',
            color: 0x62d9ff,
            emissive: 0x2692ff,
            emissiveIntensity: 0.85,
            outlineWidth: 1.5,
          }),
        ),
      );
      const divider = addMesh(ctx.root, ctx.trackResource(new SphereGeometry(0.55, 28, 22)), centerMat, [0, 1.4, -0.5]);

      const centerLight = new PointLight(0x6bd4ff, 6.0, 14);
      centerLight.position.set(0, 2.4, 1.2);
      ctx.root.add(centerLight);

      const axis = new Vector3(0, 1, 0);
      ctx.addUpdater((elapsed) => {
        divider.rotation.setFromAxisAngle(axis, elapsed * 0.75);
      });
    },
  },
];

function applyScenePreset(presetId: StylizedScenePresetId): void {
  activePresetId = presetId;
  selPreset.value = presetId;
  const spec = STYLIZED_SCENE_PRESETS[presetId];

  scene.backgroundColor = spec.skyColorHex;
  scene.fogColor = spec.fogColorHex;
  outlineEdgePass.strength = spec.edgePassStrength;
  kuwaharaPass.strength = spec.kuwaharaStrength;
  bloomPass.threshold = spec.bloomThreshold;
  bloomPass.strength = spec.bloomStrength;
  toneMappingPass.saturation = spec.saturation;

  chkEdge.checked = spec.edgePassStrength > 0.05;
  outlineEdgePass.enabled = chkEdge.checked;
  chkKuwahara.checked = spec.kuwaharaStrength > 0.05;
  kuwaharaPass.enabled = chkKuwahara.checked;

  for (const entry of trackedToons) {
    entry.material.shadowTint.setHex(spec.shadowTintHex);
    entry.material.rimStrength = Math.min(2, entry.baseRimStrength * spec.rimStrengthMultiplier);
    entry.material.outlineWidth = Math.min(10, entry.baseOutlineWidth * spec.outlineScale * outlineMultiplier);
    entry.material.bands = bandOverride;
  }
}

function updateLiveOutlineAndBands(): void {
  outlineMultiplier = Number(rngOutline.value);
  bandOverride = Number(rngBands.value);
  valOutline.textContent = `${outlineMultiplier.toFixed(1)}x`;
  valBands.textContent = String(bandOverride);
  const spec = STYLIZED_SCENE_PRESETS[activePresetId];
  for (const entry of trackedToons) {
    entry.material.outlineWidth = Math.min(10, entry.baseOutlineWidth * spec.outlineScale * outlineMultiplier);
    entry.material.bands = bandOverride;
  }
}

function clearCurrentScenario(): void {
  scene.remove(scenarioRoot);
  for (const res of trackedResources) {
    res.dispose();
  }
  trackedResources = [];
  trackedToons = [];
  scenarioUpdaters = [];
  scenarioRoot = new Group();
  scene.add(scenarioRoot);
}

function loadScenario(index: number): void {
  const safeIdx = ((index % SCENARIOS.length) + SCENARIOS.length) % SCENARIOS.length;
  activeScenarioIdx = safeIdx;
  selScenario.value = String(safeIdx);
  clearCurrentScenario();

  const def = SCENARIOS[safeIdx]!;
  scene.skyAtmosphere = def.skyAtmosphere;
  atmosphere.applyPreset(def.volumetricPreset, true);

  const ctx: ScenarioContext = {
    root: scenarioRoot,
    trackToon(mat) {
      trackedToons.push({
        material: mat,
        baseOutlineWidth: mat.outlineWidth,
        baseRimStrength: mat.rimStrength,
      });
      return mat;
    },
    trackResource<T extends DisposableResource>(res: T): T {
      trackedResources.push(res);
      return res;
    },
    addUpdater(fn) {
      scenarioUpdaters.push(fn);
    },
  };

  def.build(ctx, scene, atmosphere);
  camera.position.set(def.cameraPos[0], def.cameraPos[1], def.cameraPos[2]);
  orbit.target.set(def.cameraTarget[0], def.cameraTarget[1], def.cameraTarget[2]);
  orbit.update();

  // Enable SSR automatically for water / wet city / hybrid scenarios
  const defaultSsr = safeIdx === 7 || safeIdx === 8 || safeIdx === 9;
  chkSsr.checked = defaultSsr;
  ssrPass.enabled = defaultSsr;

  rngBands.value = String(STYLIZED_SCENE_PRESETS[def.defaultPreset].defaultBands);
  bandOverride = Number(rngBands.value);
  valBands.textContent = String(bandOverride);
  applyScenePreset(def.defaultPreset);
  updateLiveOutlineAndBands();

  captionEl.textContent = def.caption;
}

selScenario.addEventListener('change', () => loadScenario(Number(selScenario.value)));
btnPrev.addEventListener('click', () => loadScenario(activeScenarioIdx - 1));
btnNext.addEventListener('click', () => loadScenario(activeScenarioIdx + 1));
selPreset.addEventListener('change', () => applyScenePreset(selPreset.value as StylizedScenePresetId));
rngOutline.addEventListener('input', updateLiveOutlineAndBands);
rngBands.addEventListener('input', updateLiveOutlineAndBands);
chkEdge.addEventListener('change', () => {
  outlineEdgePass.enabled = chkEdge.checked;
});
chkKuwahara.addEventListener('change', () => {
  kuwaharaPass.enabled = chkKuwahara.checked;
  if (chkKuwahara.checked && kuwaharaPass.strength < 0.2) {
    kuwaharaPass.strength = 0.72;
  }
});
chkSsr.addEventListener('change', () => {
  ssrPass.enabled = chkSsr.checked;
});

window.addEventListener('resize', () => {
  const { width, height } = sizeCanvasToViewport();
  engine.resize(width, height);
});

loadScenario(0);

const profiler = new Profiler(60);
const glRenderer = engine.getRenderer() as WebGL2Renderer | null;
let elapsed = 0;
let fpsAccum = 0;
let fpsFrames = 0;
let fpsSmooth = 60;

const loopSystem: ECSSystem = {
  id: 'StylizedLabLoop',
  update(_world, dt) {
    profiler.beginFrame();
    elapsed += dt;
    fpsAccum += dt;
    fpsFrames++;
    if (fpsAccum >= 0.4) {
      fpsSmooth = Math.round(fpsFrames / fpsAccum);
      fpsAccum = 0;
      fpsFrames = 0;
    }

    atmosphere.update(dt);
    for (const fn of scenarioUpdaters) {
      fn(elapsed, dt);
    }

    profiler.endFrame();
    const info = glRenderer?.info;
    const snap = profiler.getSnapshot();
    diagEl.textContent =
      `Scene ${activeScenarioIdx + 1}/10 | ${STYLIZED_SCENE_PRESETS[activePresetId].label} | ` +
      `FPS: ${fpsSmooth} (${snap.avgFrameMs.toFixed(2)}ms) | Draws: ${info?.drawCalls ?? 0} | ` +
      `Tris: ${info?.triangles ?? 0} | SSR: ${ssrPass.enabled ? 'ON' : 'OFF'} | ` +
      `EdgePass: ${outlineEdgePass.enabled ? 'ON' : 'OFF'} | Kuwahara: ${kuwaharaPass.enabled ? 'ON' : 'OFF'}`;
  },
};
engine.systems.add(loopSystem);
engine.start();

(window as unknown as Record<string, unknown>).__AETHER_STYLIZED__ = {
  setScenario: (index: number) => loadScenario(index),
  setPreset: (id: StylizedScenePresetId) => applyScenePreset(id),
  getStats: () => ({
    scenario: activeScenarioIdx,
    preset: activePresetId,
    presetsAvailable: Object.keys(STYLIZED_SCENE_PRESETS).length,
    profilesAvailable: Object.keys(STYLIZED_ART_PROFILES).length,
    ssrEnabled: ssrPass.enabled,
    edgePassEnabled: outlineEdgePass.enabled,
    kuwaharaEnabled: kuwaharaPass.enabled,
    drawCalls: glRenderer?.info.drawCalls ?? 0,
    triangles: glRenderer?.info.triangles ?? 0,
    fps: fpsSmooth,
  }),
};
