import { StylizedWorldAuthoringSession } from '@aether3d/editor';
import {
  AmbientLight,
  BloomPass,
  ColorGradingPass,
  DirectionalLight,
  Engine,
  FXAAPass,
  FogVolume,
  HemisphereLight,
  KuwaharaPainterlyPass,
  Mesh,
  MeshToonMaterial,
  OrbitControls,
  OutlineEdgePass,
  PerspectiveCamera,
  PointLight,
  PostProcessComposer,
  Scene,
  ScreenSpaceReflectionPass,
  SharpenPass,
  ToneMappingPass,
  VISUAL_STYLE_LIBRARY,
  Vector3,
  VignettePass,
  VolumetricAtmosphereController,
  VolumetricFogPass,
  WebGL2Renderer,
  applyVisualStyleToScene,
  buildStylizedShotAnchors,
  createMaterialFromVisualStyle,
  createValleyCinematicTourRail,
  evaluateStylizedCameraTransition,
  evaluateStylizedWorldQuality,
  evaluateWorldComposition,
  generateHandPaintedMaterialMaps,
  generateStylizedGradientRampTexture,
  generateWorldArtDirectionPlan,
  type ECSSystem,
  type StylizedCameraAnchor,
  type VisualStyleId,
} from '@aether3d/engine';
import {
  createArchedWoodenBridgeAssembly,
  createJapanesePagodaAssembly,
  createStoneLanternAssembly,
  createStylizedCottageAssembly,
  createToriiGateAssembly,
} from '@aether3d/modeling';
import {
  ParticleSystem,
  createStylizedInstancedVfx,
  createStylizedParticleEmitterPreset,
  type StylizedInstancedVfxHandle,
} from '@aether3d/particles';
import {
  generateStylizedTerrain,
  type StylizedTerrainData,
  type StylizedTerrainPreset,
} from '@aether3d/terrain';
import {
  createGrassField,
  createStylizedNatureLayer,
  updateGrassFieldWind,
  type GrassFieldInstanceData,
  type SeasonalVariant,
  type StylizedNatureLayerHandle,
} from '@aether3d/vegetation';
import {
  createRiverSplineGeometry,
  createStylizedLakeMesh,
  createStylizedWaterShaderMaterial,
  createStylizedWaterfall,
  type StylizedLakeOrRiverMesh,
  type StylizedWaterfallHandle,
} from '@aether3d/water';

const canvas = document.getElementById('studio-canvas') as HTMLCanvasElement;
const selBenchmark = document.getElementById('sel-benchmark') as HTMLSelectElement;
const selStyle = document.getElementById('sel-style') as HTMLSelectElement;
const selSeason = document.getElementById('sel-season') as HTMLSelectElement;
const selTime = document.getElementById('sel-time') as HTMLSelectElement;
const selCamera = document.getElementById('sel-camera') as HTMLSelectElement;
const selTool = document.getElementById('sel-tool') as HTMLSelectElement;
const btnUndo = document.getElementById('btn-undo') as HTMLButtonElement;
const btnRedo = document.getElementById('btn-redo') as HTMLButtonElement;
const btnAiPlan = document.getElementById('btn-ai-plan') as HTMLButtonElement;
const chkEdge = document.getElementById('chk-edge') as HTMLInputElement;
const chkKuwahara = document.getElementById('chk-kuwahara') as HTMLInputElement;
const chkGodRays = document.getElementById('chk-godrays') as HTMLInputElement;
const qaMetricsEl = document.getElementById('qa-metrics') as HTMLDivElement;
const aiPlanEl = document.getElementById('ai-plan-box') as HTMLDivElement;
const statusEl = document.getElementById('studio-status') as HTMLElement;

const BENCHMARK_DEFAULT_STYLE: Record<StylizedTerrainPreset, VisualStyleId> = {
  japanese_valley: 'stylized_japanese_landscape',
  anime_highlands: 'anime_inspired_3d',
  painterly_forest: 'painterly_environment',
  coastal_cliffs: 'hand_painted_fantasy',
  hybrid_mountain_basin: 'hybrid_realistic_stylized',
};

interface WorldDisposable {
  dispose(): void;
}

function sizeCanvasToViewport(): { width: number; height: number } {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const width = Math.max(2, Math.floor(window.innerWidth * dpr));
  const height = Math.max(2, Math.floor(window.innerHeight * dpr));
  canvas.width = width;
  canvas.height = height;
  return { width, height };
}

async function main(): Promise<void> {
  sizeCanvasToViewport();
  const engine = new Engine({ renderer: 'webgl2', antialias: true });
  await engine.initialize(canvas);
  const renderer = engine.getRenderer() as WebGL2Renderer;

  const scene = new Scene();
  scene.skyAtmosphere = true;
  const camera = new PerspectiveCamera(
    46,
    Math.max(canvas.width, 1) / Math.max(canvas.height, 1),
    0.25,
    420,
  );
  scene.activeCamera = camera;
  scene.add(camera);
  engine.setScene(scene);
  engine.setCamera(camera);

  const controls = new OrbitControls(camera, canvas, {
    minDistance: 6,
    maxDistance: 150,
    maxPolarAngle: Math.PI * 0.495,
  });
  controls.target.set(6, 3, -4);

  const ssrPass = new ScreenSpaceReflectionPass({ intensity: 0.22, steps: 20, maxDistance: 36 });
  const volumetricPass = new VolumetricFogPass({ quality: 'high' });
  const edgePass = new OutlineEdgePass({
    strength: 0.24,
    thickness: 0.9,
    depthThreshold: 0.08,
    normalThreshold: 0.42,
    maxDistance: 95,
  });
  const kuwaharaPass = new KuwaharaPainterlyPass({ strength: 0, radius: 2 });
  const bloomPass = new BloomPass({ threshold: 0.86, strength: 0.4, radius: 0.55 });
  const gradePass = new ColorGradingPass({
    temperature: 0.03,
    tint: 0,
    lift: 0,
    gamma: 1.01,
    gain: 1.03,
    filmGrain: 0.002,
  });
  const vignettePass = new VignettePass({ offset: 1, darkness: 0.35 });
  const tonePass = new ToneMappingPass({ mode: 'aces-filmic', exposure: 1.06, contrast: 1.05, saturation: 1.15 });
  const fxaaPass = new FXAAPass();
  const sharpenPass = new SharpenPass({ amount: 0.2 });

  const composer = new PostProcessComposer(renderer, {
    width: canvas.width,
    height: canvas.height,
  });
  composer
    .addPass(ssrPass)
    .addPass(volumetricPass)
    .addPass(edgePass)
    .addPass(kuwaharaPass)
    .addPass(bloomPass)
    .addPass(gradePass)
    .addPass(vignettePass)
    .addPass(tonePass)
    .addPass(fxaaPass)
    .addPass(sharpenPass);
  engine.setPostProcessComposer(composer);

  window.addEventListener('resize', () => {
    const dims = sizeCanvasToViewport();
    composer.setSize(dims.width, dims.height);
    camera.aspect = dims.width / dims.height;
    camera.updateProjectionMatrix();
  });

  const sun = new DirectionalLight(0xffe6bd, 2.95);
  sun.position.set(36, 34, -22);
  sun.lookAt(new Vector3(4, 1, -4));
  sun.castShadow = true;
  sun.setShadow({ resolution: 2048, size: 70, cascades: 3, bias: 0.0008 });
  scene.add(sun);

  const ambient = new AmbientLight(0xc2d4eb, 0.34);
  const hemi = new HemisphereLight(0xb8d9f5, 0x3b4a42, 0.68);
  scene.add(ambient);
  scene.add(hemi);

  const atmosphere = new VolumetricAtmosphereController({
    scene,
    pass: volumetricPass,
    sunLight: sun,
    ambientLight: ambient,
    hemisphereLight: hemi,
    initialPreset: 'clear_atmosphere',
    quality: 'high',
  });
  const mistVolume = new FogVolume({
    shape: 'box',
    kind: 'mist',
    size: [44, 13, 44],
    density: 0.022,
    color: 0xe0effc,
  });
  mistVolume.position.set(-11, 2.0, -24);
  scene.add(mistVolume);

  const authoring = new StylizedWorldAuthoringSession();
  const particleSystem = new ParticleSystem();

  let currentBenchmark: StylizedTerrainPreset = 'japanese_valley';
  let currentStyle: VisualStyleId = 'stylized_japanese_landscape';
  let currentSeason: SeasonalVariant = 'spring_sakura';
  let terrainData: StylizedTerrainData | null = null;
  let terrainMesh: Mesh | null = null;
  let grassField: GrassFieldInstanceData | null = null;
  let natureLayer: StylizedNatureLayerHandle | null = null;
  let lakeMesh: StylizedLakeOrRiverMesh | null = null;
  let waterfallRig: StylizedWaterfallHandle | null = null;
  let vfxHandles: StylizedInstancedVfxHandle[] = [];
  let dynamicDisposables: WorldDisposable[] = [];
  let worldNodes: Array<Mesh | PointLight> = [];
  let anchors: readonly StylizedCameraAnchor[] = buildStylizedShotAnchors([4, 2, 0]);
  let tourRail = createValleyCinematicTourRail(anchors);
  let activeShotMode: string = 'valley_panorama';
  let activeTransitionTimer = 0;
  let smoothedFps = 60;

  const paintMaps = generateHandPaintedMaterialMaps('mossy_shrine_stone', { size: 256, mossAmount: 0.42 });
  const lacquerMaps = generateHandPaintedMaterialMaps('vermilion_lacquer', { size: 256 });
  const cypressMaps = generateHandPaintedMaterialMaps('cypress_timber', { size: 256 });
  const plasterMaps = generateHandPaintedMaterialMaps('japanese_plaster', { size: 256 });
  const shingleMaps = generateHandPaintedMaterialMaps('shingle_roof', { size: 256 });
  const soilMaps = generateHandPaintedMaterialMaps('stylized_soil_path', { size: 256 });
  const gradientLut = generateStylizedGradientRampTexture([
    { position: 0, hex: 0x3b4d78 },
    { position: 0.5, hex: 0xd9a88f },
    { position: 1, hex: 0xfff3d4 },
  ]);

  const disposeActiveWorld = (): void => {
    for (const n of worldNodes) {
      scene.remove(n);
    }
    worldNodes = [];
    for (const v of vfxHandles) {
      scene.remove(v.mesh);
      v.dispose();
    }
    vfxHandles = [];
    particleSystem.dispose();
    if (grassField) {
      scene.remove(grassField.mesh);
      grassField.mesh.geometry.dispose();
      grassField.mesh.material.dispose();
      grassField = null;
    }
    if (natureLayer) {
      scene.remove(natureLayer.root);
      natureLayer.dispose();
      natureLayer = null;
    }
    if (lakeMesh) {
      scene.remove(lakeMesh.mesh);
      lakeMesh.dispose();
      lakeMesh = null;
    }
    if (waterfallRig) {
      scene.remove(waterfallRig.root);
      waterfallRig.dispose();
      waterfallRig = null;
    }
    if (terrainMesh) {
      scene.remove(terrainMesh);
      terrainMesh.geometry.dispose();
      terrainMesh.material.dispose();
      terrainMesh = null;
    }
    for (const d of dynamicDisposables) d.dispose();
    dynamicDisposables = [];
  };

  const rebuildTerrainGeometryOnly = (): void => {
    if (!terrainData || !terrainMesh) return;
    const oldGeo = terrainMesh.geometry;
    terrainMesh.geometry = terrainData.buildGeometry();
    oldGeo.dispose();
  };

  const updateCompositionHud = (): void => {
    const comp = evaluateWorldComposition(scene, camera);
    const quality = evaluateStylizedWorldQuality(scene, currentStyle, camera);
    const snap = authoring.getSnapshot();
    const stats = renderer.info;
    qaMetricsEl.textContent =
      `Benchmark: ${currentBenchmark}\n` +
      `Style: ${VISUAL_STYLE_LIBRARY[currentStyle].name}\n` +
      `Quality Score: ${quality.overallScore}/100 (${quality.grade})\n` +
      `Style Coherence: ${Math.round(quality.styleConsistencyRatio * 100)}%\n` +
      `Composition: ${comp.score}/100 (${comp.grade})\n` +
      `  FG/MG/BG: ${comp.layers.foregroundCount}/${comp.layers.midgroundCount}/${comp.layers.backgroundCount}\n` +
      `  Hierarchy: ${comp.focalHierarchyScore} | Harmony: ${comp.colorHarmonyScore}\n` +
      `  Clutter Risk: ${comp.clutterRisk}\n` +
      `Meshes: ${quality.meshCount} | Instances: ${quality.totalInstances}\n` +
      `Draw Calls: ${stats.drawCalls} | FPS: ${smoothedFps.toFixed(1)}\n` +
      `Authoring Undo/Redo: ${snap.canUndo ? 'Ready' : '—'}/${snap.canRedo ? 'Ready' : '—'}`;
  };

  const syncAiPlanHud = (): void => {
    const plan = generateWorldArtDirectionPlan({
      theme: `Stylized ${currentBenchmark}`,
      styleId: currentStyle,
      biome: currentBenchmark,
      season: currentSeason,
      timeOfDay: selTime.value as 'dawn' | 'day' | 'golden_hour' | 'dusk' | 'night',
    });
    aiPlanEl.textContent =
      `AI Art Direction Plan (${plan.styleName})\n` +
      `Render Mode: ${plan.renderMode} (${plan.materialDirectives.defaultBands} bands)\n` +
      `Landmarks:\n - ${plan.keyLandmarks.join('\n - ')}\n` +
      `VFX: ${plan.recommendedVfx.join(', ')}\n` +
      `Subsurface: ${plan.materialDirectives.foliageSubsurface} | Outline: ${plan.materialDirectives.outlineWidthPx}px`;
  };

  const applyTimeAndAtmosphere = (): void => {
    const tod = selTime.value;
    if (tod === 'dawn') {
      atmosphere.applyPreset('morning_mist', true);
      sun.position.set(32, 16, -28);
    } else if (tod === 'day') {
      atmosphere.applyPreset('clear_atmosphere', true);
      sun.position.set(22, 46, 18);
    } else if (tod === 'golden_hour') {
      atmosphere.applyPreset('clear_atmosphere', true);
      sun.position.set(36, 22, -26);
    } else if (tod === 'dusk') {
      atmosphere.applyPreset('mountain_fog', true);
      sun.position.set(-28, 12, -24);
    } else {
      atmosphere.applyPreset('night_fog', true);
      sun.position.set(-20, 28, -22);
    }

    applyVisualStyleToScene(scene, currentStyle, composer);
    const styleSpec = VISUAL_STYLE_LIBRARY[currentStyle];
    volumetricPass.enabled = chkGodRays.checked;
    edgePass.enabled = chkEdge.checked && (styleSpec.post.outlineEdgeStrength > 0.01 || currentStyle !== 'photorealistic_pbr');
    kuwaharaPass.enabled = chkKuwahara.checked || styleSpec.post.kuwaharaStrength > 0.05;
    ssrPass.enabled = currentStyle === 'hybrid_realistic_stylized' || currentStyle === 'photorealistic_pbr';
    if (lakeMesh) {
      lakeMesh.setFog(styleSpec.palette.fogHex, styleSpec.palette.fogDensity);
    }
    syncAiPlanHud();
    updateCompositionHud();
  };

  const buildBenchmarkWorld = (preset: StylizedTerrainPreset): void => {
    disposeActiveWorld();
    currentBenchmark = preset;
    authoring.activeStyleId = currentStyle;
    authoring.activeSeason = currentSeason;

    const width = 140;
    const depth = 140;
    const pondCenter: readonly [number, number] = preset === 'coastal_cliffs' ? [0, 32] : [6, 8];
    const pondRadius = preset === 'coastal_cliffs' ? 38 : 17;

    terrainData = generateStylizedTerrain({
      preset,
      columns: 88,
      rows: 88,
      width,
      depth,
      maxElevation: preset === 'coastal_cliffs' ? 16 : 19,
      waterLevel: -1.35,
      pondCenter,
      pondRadius,
      seed: 1703,
    });

    const terrainGeo = terrainData.buildGeometry();
    const tMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'terrain',
      colorHex: 0xffffff,
      overrides: {
        map: soilMaps.map,
        normalMap: soilMaps.normal,
        roughness: 0.86,
      },
    });
    terrainMesh = new Mesh(terrainGeo, tMat);
    terrainMesh.name = 'stylized-terrain';
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = false;
    scene.add(terrainMesh);

    const stylePalette = VISUAL_STYLE_LIBRARY[currentStyle].palette;

    // Animated Stylized Lake + Creek
    const waterSize = preset === 'coastal_cliffs' ? 150 : 48;
    lakeMesh = createStylizedLakeMesh(waterSize, waterSize, {
      preset: currentStyle === 'dark_fantasy' ? 'moonlit_cove' : preset === 'coastal_cliffs' ? 'tropical_reef' : 'anime_lagoon',
      deepColor: [
        ((stylePalette.waterDeepHex >> 16) & 255) / 255,
        ((stylePalette.waterDeepHex >> 8) & 255) / 255,
        (stylePalette.waterDeepHex & 255) / 255,
      ],
      midColor: [
        ((stylePalette.waterShallowHex >> 16) & 255) / 255,
        ((stylePalette.waterShallowHex >> 8) & 255) / 255,
        (stylePalette.waterShallowHex & 255) / 255,
      ],
      shoreCenterX: pondCenter[0],
      shoreCenterZ: pondCenter[1],
      shoreRadius: pondRadius,
      fogColor: [
        ((stylePalette.fogHex >> 16) & 255) / 255,
        ((stylePalette.fogHex >> 8) & 255) / 255,
        (stylePalette.fogHex & 255) / 255,
      ],
      fogDensity: stylePalette.fogDensity,
    });
    lakeMesh.mesh.position.set(pondCenter[0], terrainData.waterLevel, pondCenter[1]);
    scene.add(lakeMesh.mesh);

    if (preset !== 'coastal_cliffs') {
      const riverGeo = createRiverSplineGeometry(
        [
          { x: -16, z: -48 },
          { x: -10, z: -26 },
          { x: -3, z: -8 },
          { x: pondCenter[0], z: pondCenter[1] },
          { x: 18, z: 32 },
        ],
        3.6,
        terrainData.waterLevel + 0.04,
      );
      const riverMat = createStylizedWaterShaderMaterial({ preset: 'shallow_pond', waveAmplitude: 0.05 });
      const riverMesh = new Mesh(riverGeo, riverMat);
      riverMesh.name = 'stylized-river-stream';
      scene.add(riverMesh);
      worldNodes.push(riverMesh);
      dynamicDisposables.push({
        dispose() {
          riverGeo.dispose();
          riverMat.dispose();
        },
      });

      const [wx, wy, wz] = terrainData.waterfallLip;
      waterfallRig = createStylizedWaterfall({
        width: 5.2,
        height: Math.max(6.5, wy - terrainData.waterLevel + 0.8),
        curveForward: 2.8,
      });
      waterfallRig.root.position.set(wx, terrainData.waterLevel - 0.1, wz);
      scene.add(waterfallRig.root);

      const mistEmitter = createStylizedParticleEmitterPreset('waterfall_mist');
      mistEmitter.position.set(wx, terrainData.waterLevel + 0.4, wz + 2.8);
      scene.add(mistEmitter);
      particleSystem.add(mistEmitter);
      worldNodes.push(mistEmitter);
    }

    const woodMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'wood',
      colorHex: stylePalette.woodOrArchitectureHex,
      overrides: { map: lacquerMaps.map, normalMap: lacquerMaps.normal },
    });
    const cypressMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'wood',
      colorHex: 0x9c6947,
      overrides: { map: cypressMaps.map, normalMap: cypressMaps.normal },
    });
    const wallMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'stone',
      colorHex: 0xf4ede0,
      overrides: { map: plasterMaps.map, normalMap: plasterMaps.normal },
    });
    const roofMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'stone',
      colorHex: 0x3b4459,
      overrides: { map: shingleMaps.map, normalMap: shingleMaps.normal },
    });
    const stoneMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'stone',
      colorHex: stylePalette.stoneHex,
      overrides: { map: paintMaps.map, normalMap: paintMaps.normal },
    });
    const goldMat = createMaterialFromVisualStyle({
      styleId: currentStyle,
      role: 'metal',
      colorHex: 0xebb94d,
    });
    const glowMat = new MeshToonMaterial({
      color: 0xffe49e,
      emissive: 0xffb347,
      emissiveIntensity: 1.8,
      bands: 2,
      outlineWidth: 0,
    });
    dynamicDisposables.push(woodMat, cypressMat, wallMat, roofMat, stoneMat, goldMat, glowMat);

    if (preset === 'japanese_valley' || preset === 'anime_highlands' || preset === 'hybrid_mountain_basin') {
      const torii = createToriiGateAssembly({ spanWidth: 5.2, height: 6.2, pillarRadius: 0.27 });
      const tx = 14;
      const tz = -8;
      const ty = terrainData.sampleHeightAtWorld(tx, tz) - 0.1;
      const tFrame = new Mesh(torii.frameGeometry, woodMat);
      const tRoof = new Mesh(torii.roofGeometry, roofMat);
      const tBase = new Mesh(torii.stoneBaseGeometry, stoneMat);
      tFrame.name = 'hero-torii-gate';
      for (const part of [tFrame, tRoof, tBase]) {
        part.position.set(tx, ty, tz);
        part.rotation.setFromAxisAngle(new Vector3(0, 1, 0), -0.42);
        part.castShadow = true;
        part.receiveShadow = true;
        scene.add(part);
        worldNodes.push(part);
      }
      dynamicDisposables.push(torii);

      const pagoda = createJapanesePagodaAssembly({ tiers: 3, baseWidth: 7.4, baseDepth: 7.4 });
      const px = 24;
      const pz = -23;
      const py = terrainData.sampleHeightAtWorld(px, pz) - 0.15;
      const pWall = new Mesh(pagoda.wallGeometry, wallMat);
      const pWood = new Mesh(pagoda.woodFrameGeometry, woodMat);
      const pRoof = new Mesh(pagoda.roofGeometry, roofMat);
      const pStone = new Mesh(pagoda.stoneBaseGeometry, stoneMat);
      const pSpire = new Mesh(pagoda.spireGeometry, goldMat);
      pWall.name = 'hero-pagoda-sanctuary';
      for (const part of [pWall, pWood, pRoof, pStone, pSpire]) {
        part.position.set(px, py, pz);
        part.rotation.setFromAxisAngle(new Vector3(0, 1, 0), -0.35);
        part.castShadow = true;
        part.receiveShadow = true;
        scene.add(part);
        worldNodes.push(part);
      }
      dynamicDisposables.push(pagoda);

      const bridge = createArchedWoodenBridgeAssembly({ spanLength: 11.5, width: 3.1, archHeight: 1.65 });
      const bx = -2.5;
      const bz = -3.5;
      const by = terrainData.waterLevel + 0.55;
      const bDeck = new Mesh(bridge.deckGeometry, cypressMat);
      const bRail = new Mesh(bridge.railingGeometry, woodMat);
      const bFin = new Mesh(bridge.finialGeometry, goldMat);
      bDeck.name = 'arched-garden-bridge';
      for (const part of [bDeck, bRail, bFin]) {
        part.position.set(bx, by, bz);
        part.rotation.setFromAxisAngle(new Vector3(0, 1, 0), 1.05);
        part.castShadow = true;
        part.receiveShadow = true;
        scene.add(part);
        worldNodes.push(part);
      }
      dynamicDisposables.push(bridge);
    } else {
      const cottage = createStylizedCottageAssembly(1.35);
      const cx = preset === 'coastal_cliffs' ? -6 : 10;
      const cz = preset === 'coastal_cliffs' ? -12 : -10;
      const cy = terrainData.sampleHeightAtWorld(cx, cz) - 0.1;
      for (const [geo, mat, nm] of [
        [cottage.wallGeometry, wallMat, 'hero-cottage'],
        [cottage.roofGeometry, roofMat, 'cottage-roof'],
        [cottage.woodGeometry, cypressMat, 'cottage-timber'],
        [cottage.windowGlowGeometry, glowMat, 'cottage-glow'],
      ] as const) {
        const part = new Mesh(geo, mat);
        part.name = nm;
        part.position.set(cx, cy, cz);
        part.rotation.setFromAxisAngle(new Vector3(0, 1, 0), -0.45);
        part.castShadow = true;
        part.receiveShadow = true;
        scene.add(part);
        worldNodes.push(part);
      }
      dynamicDisposables.push(cottage);
    }

    const lanternSpots: readonly [number, number][] = [
      [-10, 14],
      [2, 5.5],
      [11, -3],
      [18.5, -15],
    ];
    for (let i = 0; i < lanternSpots.length; i++) {
      const [lx, lz] = lanternSpots[i]!;
      const ly = terrainData.sampleHeightAtWorld(lx, lz) - 0.08;
      const lantern = createStoneLanternAssembly(2.25);
      const lStone = new Mesh(lantern.stoneGeometry, stoneMat);
      const lCore = new Mesh(lantern.coreGeometry, glowMat);
      lStone.name = `stone-lantern-${i}`;
      lStone.position.set(lx, ly, lz);
      lCore.position.set(lx, ly, lz);
      lStone.castShadow = true;
      lStone.receiveShadow = true;
      scene.add(lStone);
      scene.add(lCore);
      worldNodes.push(lStone, lCore);
      if (i < 2) {
        const lanternLight = new PointLight(0xffb55e, 3.2, 18);
        lanternLight.position.set(lx, ly + 1.45, lz);
        scene.add(lanternLight);
        worldNodes.push(lanternLight);
      }
      dynamicDisposables.push(lantern);
    }

    grassField = createGrassField(terrainGeo, {
      preset: currentSeason === 'autumn_maple' ? 'autumn' : preset === 'anime_highlands' ? 'enchanted' : 'meadow',
      count: 680,
      minNormalY: 0.72,
      minHeight: terrainData.waterLevel + 0.35,
      scaleRange: [0.85, 1.45],
      seed: 901,
    });
    scene.add(grassField.mesh);

    natureLayer = createStylizedNatureLayer({
      width,
      depth,
      waterLevel: terrainData.waterLevel,
      pondCenter,
      pondRadius,
      season: currentSeason,
      sakuraCount: preset === 'coastal_cliffs' ? 6 : 24,
      pineCount: 28,
      broadleafCount: preset === 'painterly_forest' ? 30 : 16,
      bushCount: 55,
      flowerCount: 95,
      reedCount: 52,
      lilyCount: preset === 'coastal_cliffs' ? 0 : 20,
      rockCount: 30,
      fernCount: 44,
      sampleHeight: (x, z) => terrainData!.sampleHeightAtWorld(x, z),
      sampleSlope: (x, z) => terrainData!.sampleSlopeAtWorld(x, z),
      samplePathMask: (x, z) => terrainData!.sampleSplatAtWorld(x, z).path,
    });
    scene.add(natureLayer.root);

    const primaryParticles = createStylizedInstancedVfx({
      preset: currentSeason === 'autumn_maple' ? 'drifting_leaves' : 'cherry_petals',
      count: 180,
      center: [4, 7, -4],
      bounds: [38, 12, 38],
    });
    const fireflies = createStylizedInstancedVfx({
      preset: 'fireflies',
      count: 85,
      center: [pondCenter[0], 2.2, pondCenter[1]],
      bounds: [26, 4.5, 26],
    });
    const windStreaks = createStylizedInstancedVfx({
      preset: 'wind_trails',
      count: 34,
      center: [0, 8, -8],
      bounds: [45, 7, 45],
    });
    vfxHandles.push(primaryParticles, fireflies, windStreaks);
    for (const v of vfxHandles) scene.add(v.mesh);

    anchors = buildStylizedShotAnchors([4, 2, 0]);
    tourRail = createValleyCinematicTourRail(anchors);

    const anchor0 = anchors[0]!;
    camera.position.set(anchor0.position[0], anchor0.position[1], anchor0.position[2]);
    controls.target.set(anchor0.target[0], anchor0.target[1], anchor0.target[2]);
    camera.lookAt(controls.target);

    applyTimeAndAtmosphere();
    statusEl.textContent = `Loaded Benchmark (${preset}) · ${VISUAL_STYLE_LIBRARY[currentStyle].name} · LUT ${gradientLut.width}px`;
  };

  buildBenchmarkWorld('japanese_valley');

  canvas.addEventListener('pointerdown', (ev: PointerEvent) => {
    const tool = selTool.value;
    if (tool === 'orbit_inspect' || ev.button !== 0 || !terrainData) return;

    const rect = canvas.getBoundingClientRect();
    const ndcX = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((ev.clientY - rect.top) / rect.height) * 2 - 1);
    const hitX = controls.target.x + ndcX * 26;
    const hitZ = controls.target.z - ndcY * 22;

    if (tool === 'place_lantern') {
      const l = createStoneLanternAssembly(2.15);
      const lm = createMaterialFromVisualStyle({
        styleId: currentStyle,
        role: 'stone',
        colorHex: VISUAL_STYLE_LIBRARY[currentStyle].palette.stoneHex,
      });
      const node = new Mesh(l.stoneGeometry, lm);
      node.name = 'authored-stone-lantern';
      node.castShadow = true;
      node.receiveShadow = true;
      const hy = terrainData.sampleHeightAtWorld(hitX, hitZ);
      authoring.placeAsset(scene, node, hitX, hy - 0.08, hitZ, Math.random() * Math.PI * 2);
      worldNodes.push(node);
      dynamicDisposables.push(l, lm);
      updateCompositionHud();
      return;
    }

    authoring.activeTool = tool as never;
    const didSculpt = authoring.applyTerrainStroke(
      terrainData.heightmap,
      terrainData.width,
      terrainData.depth,
      hitX,
      hitZ,
      rebuildTerrainGeometryOnly,
    );
    if (didSculpt) updateCompositionHud();
  });

  selBenchmark.addEventListener('change', () => {
    const nextBench = selBenchmark.value as StylizedTerrainPreset;
    currentStyle = BENCHMARK_DEFAULT_STYLE[nextBench];
    selStyle.value = currentStyle;
    buildBenchmarkWorld(nextBench);
  });

  selStyle.addEventListener('change', () => {
    currentStyle = selStyle.value as VisualStyleId;
    authoring.activeStyleId = currentStyle;
    buildBenchmarkWorld(currentBenchmark);
  });

  selSeason.addEventListener('change', () => {
    currentSeason = selSeason.value as SeasonalVariant;
    authoring.activeSeason = currentSeason;
    natureLayer?.setSeason(currentSeason);
    syncAiPlanHud();
    updateCompositionHud();
  });

  selTime.addEventListener('change', () => {
    applyTimeAndAtmosphere();
  });

  selCamera.addEventListener('change', () => {
    activeShotMode = selCamera.value;
    activeTransitionTimer = 1.8;
  });

  btnUndo.addEventListener('click', () => {
    if (authoring.undo()) updateCompositionHud();
  });

  btnRedo.addEventListener('click', () => {
    if (authoring.redo()) updateCompositionHud();
  });

  btnAiPlan.addEventListener('click', () => {
    syncAiPlanHud();
  });

  for (const el of [chkEdge, chkKuwahara, chkGodRays]) {
    el.addEventListener('change', () => {
      applyTimeAndAtmosphere();
    });
  }

  let elapsed = 0;
  let hudTimer = 0;

  const studioSystem: ECSSystem = {
    id: 'stylized-world-studio-loop',
    update(_world, dt) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      elapsed += safeDt;
      hudTimer += safeDt;
      const instFps = 1 / Math.max(dt, 0.001);
      smoothedFps = smoothedFps * 0.9 + Math.min(240, instFps) * 0.1;

      atmosphere.update(safeDt);
      lakeMesh?.update(elapsed);
      waterfallRig?.update(elapsed);
      natureLayer?.updateWind(elapsed, 1.0);
      if (grassField) {
        updateGrassFieldWind(grassField, elapsed);
      }
      for (const v of vfxHandles) {
        v.update(safeDt, elapsed, 1.15, 0.35);
      }
      particleSystem.update(safeDt);

      if (activeShotMode === 'cinematic_tour') {
        const tourT = (elapsed * 0.038) % 1;
        tourRail.evaluatePosition(tourT, camera.position);
        tourRail.evaluateLookTarget(tourT, controls.target);
        camera.lookAt(controls.target);
        camera.updateProjectionMatrix();
      } else if (activeTransitionTimer > 0) {
        activeTransitionTimer = Math.max(0, activeTransitionTimer - safeDt);
        const match = anchors.find((a) => a.id === activeShotMode);
        if (match) {
          evaluateStylizedCameraTransition(camera, match, safeDt, elapsed, 0.04);
          controls.target.set(match.target[0], match.target[1], match.target[2]);
        }
      } else {
        controls.update(safeDt);
      }

      if (hudTimer >= 0.45) {
        hudTimer = 0;
        updateCompositionHud();
      }
    },
  };

  engine.systems.add(studioSystem);
  engine.start();
}

main().catch((err) => {
  statusEl.textContent = `Studio initialization error: ${String(err)}`;
  console.error(err);
});
