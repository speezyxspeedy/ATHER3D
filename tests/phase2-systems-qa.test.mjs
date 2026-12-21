import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from '../packages/math/dist/index.js';
import { BoxGeometry, PlaneGeometry, SphereGeometry } from '../packages/geometry/dist/index.js';
import { MeshStandardMaterial } from '../packages/materials/dist/index.js';
import { LayeredMaterialComposer, MaterialInstanceManager } from '../packages/materials/dist/index.js';
import { DirectionalLight, Mesh, PerspectiveCamera, Scene } from '../packages/scene/dist/index.js';
import {
  AETHER_KNOWLEDGE_ENTRIES,
  CoroutineRunner,
  ScriptComponentHost,
  Signal,
  TimerManager,
} from '../packages/core/dist/index.js';
import {
  AnimationEventDispatcher,
  BlendTree1D,
  BlendTree2D,
  Bone,
  CheckpointManager,
  EquipmentLoadout,
  FacialAndGazeController,
  HealthAndDamageComponent,
  InputManager,
  InteractableRegistry,
  MotionMatchingDatabase,
  Skeleton,
  TwoBoneIKSolver,
  compressScalarTrack,
  computeMotionWarpPosition,
  evaluateSpatialAcoustics,
  rebindInputAction,
  retargetPoseByBoneName,
  solveFootPlacement,
  validateSkeleton,
} from '../packages/gameplay/dist/index.js';
import { NavMesh, stepCrowdAvoidance } from '../packages/navigation/dist/index.js';
import {
  CameraBlender,
  CameraRail,
  CameraShakeAndRecoilRig,
  findActiveCameraZone,
  focalLengthToVerticalFovDeg,
  resolveCameraCollision,
} from '../packages/cameras/dist/index.js';
import {
  LightGroupRegistry,
  LightProbeGrid,
  PointLight,
  analyzeSceneExposure,
  bakeLightmapBuffer,
  sampleLightingVolumes,
  validateLightmapUvs,
} from '../packages/lighting/dist/index.js';
import {
  ClusteredLightGrid,
  buildMeshletClusters,
  evaluateRenderingResearchSupport,
  selectAdaptiveQualityProfile,
} from '../packages/rendering/dist/index.js';
import { OITCompositePass, TemporalAccumulationPass } from '../packages/postprocessing/dist/index.js';
import {
  ShaderHotReloadRegistry,
  ShaderVariantCache,
  createHybridPbrToonGraph,
  validateShaderGraph,
} from '../packages/shader-graph/dist/index.js';
import { TextureGraph, inspectTextureBudget } from '../packages/textures/dist/index.js';
import { EditorHistory } from '../packages/editor/dist/index.js';
import {
  SelectionManager,
  SetMaterialColorCommand,
  TransformGizmoSolver,
  placeAssetOnSurface,
} from '../packages/editor/dist/index.js';
import { PrefabInstanceTracker, PrefabRegistry } from '../packages/prefabs/dist/index.js';
import {
  BandwidthProfiler,
  ClientPredictionBuffer,
  InterestManagementGrid,
  LagCompensationHistory,
} from '../packages/networking/dist/index.js';
import {
  DEFAULT_UI_THEMES,
  FocusNavigationRing,
  LocalizationTable,
  UIDataBindingStore,
  parseRichTextSpans,
  projectWorldPointToScreen,
} from '../packages/ui/dist/index.js';
import { CrowdSystem, auditAssetQuality } from '../packages/engine/dist/index.js';
import { compareRgbaFrames } from '../packages/testing/dist/index.js';

test('Character & Animation Pro: events, blend trees, track compression, retargeting, warping, motion matching, facial, foot IK', () => {
  const dispatcher = new AnimationEventDispatcher();
  let steps = 0;
  dispatcher.on('footstep', () => steps++);
  const fired = dispatcher.evaluateInterval(0.2, 0.7, [
    { timeSeconds: 0.45, eventName: 'footstep', payload: 'left' },
    { timeSeconds: 0.9, eventName: 'footstep', payload: 'right' },
  ]);
  assert.equal(fired.length, 1);
  assert.equal(steps, 1);

  const bt1 = new BlendTree1D([
    { threshold: 0, pose: { speed: 0, lean: 0 } },
    { threshold: 1, pose: { speed: 6, lean: 0.2 } },
  ]);
  const bMid = bt1.evaluate(0.5);
  assert.ok(Math.abs(bMid.speed - 3) < 1e-4);

  const bt2 = new BlendTree2D([
    { id: 'idle', x: 0, y: 0 },
    { id: 'forward', x: 0, y: 1 },
  ]);
  const w2 = bt2.evaluateWeights(0, 1);
  assert.equal(w2.forward, 1);

  const hip = new Bone('hips');
  const knee = new Bone('knee'); knee.position.set(0, -0.5, 0);
  const foot = new Bone('foot'); foot.position.set(0, -0.5, 0);
  hip.add(knee); knee.add(foot);
  const skelA = new Skeleton([hip, knee, foot]);
  assert.equal(validateSkeleton(skelA).valid, true);

  const tHip = new Bone('hips');
  const tKnee = new Bone('knee'); tKnee.position.set(0, -0.6, 0);
  const tFoot = new Bone('foot'); tFoot.position.set(0, -0.6, 0);
  tHip.add(tKnee); tKnee.add(tFoot);
  const skelB = new Skeleton([tHip, tKnee, tFoot]);
  hip.rotation.setFromAxisAngle(new Vector3(1, 0, 0), 0.35);
  assert.equal(retargetPoseByBoneName(skelA, skelB, 1.2), 3);
  assert.ok(Math.abs(tHip.rotation.x - hip.rotation.x) < 1e-5);

  const comp = compressScalarTrack([0, 0.25, 0.5, 0.75, 1.0], [0, 0.5, 1.0, 1.5, 2.0], 0.001);
  assert.ok(comp.times.length === 2 && comp.compressionRatio >= 2);

  const warped = computeMotionWarpPosition(new Vector3(0, 0, 0), new Vector3(4, 2, 0), 1.0);
  assert.equal(warped.x, 4);

  const mm = new MotionMatchingDatabase();
  mm.addFrame({ clipId: 'walk', timeSeconds: 0.2, velX: 0, velZ: 1.8, yawRate: 0 })
    .addFrame({ clipId: 'run', timeSeconds: 0.4, velX: 0, velZ: 6.0, yawRate: 0.1 });
  assert.equal(mm.findBestMatch(0, 5.8, 0)?.clipId, 'run');

  const headBone = new Bone('head');
  const facial = new FacialAndGazeController(null, headBone);
  facial.setExpression('smile', 0.8);
  facial.setViseme('O', 0.9);
  facial.update(0.016, new Vector3(1, 0, 2));
  assert.equal(facial.visemes.O, 0.9);

  const ik = new TwoBoneIKSolver();
  const gy = solveFootPlacement(ik, hip, knee, foot, [0, 0.2], () => -0.65);
  assert.equal(gy, -0.65);
});

test('CrowdSystem updates 1,200 agents across distance LOD tiers efficiently', () => {
  const scene = new Scene();
  const crowd = new CrowdSystem(scene, { maxAgents: 1500 });
  crowd.maxRenderDistance = 140;
  for (let i = 0; i < 1200; i++) {
    const r = (i % 120) * 1.5; // spans LOD0 (<28), LOD1 (<80), LOD2 (<140), culled (>140)
    const a = (i * 0.37) % (Math.PI * 2);
    crowd.addAgent({
      id: `a_${i}`,
      position: new Vector3(Math.cos(a) * r, 0, Math.sin(a) * r),
      velocity: new Vector3(-Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5),
      colorHex: 0x8fa8d4,
      heightScale: 0.95 + (i % 5) * 0.03,
    });
  }

  const t0 = performance.now();
  let telemetry;
  for (let s = 0; s < 5; s++) {
    telemetry = crowd.update(0.016, new Vector3(0, 2, 0));
  }
  const avgMs = (performance.now() - t0) / 5;

  assert.equal(telemetry.totalAgents, 1200);
  assert.ok(telemetry.tier0FullCount > 0);
  assert.ok(telemetry.tier1ReducedCount > 0);
  assert.ok(telemetry.tier2BillboardCount > 0);
  assert.ok(telemetry.culledCount > 0);
  assert.equal(
    telemetry.renderedInstances + telemetry.culledCount,
    telemetry.totalAgents,
  );
  crowd.dispose();
  console.log(`TEST_BENCHMARK CrowdSystem(1200 agents) avgUpdate=${avgMs.toFixed(2)}ms rendered=${telemetry.renderedInstances}`);
});

test('NavMesh supports area cost weighting, dynamic obstacles, off-mesh links, funnel smoothing, and RVO avoidance', () => {
  const nav = NavMesh.fromGrid(
    12,
    12,
    2.0,
    () => 0,
    (wx, wz) => (Math.abs(wx) < 2.2 && Math.abs(wz) < 5 ? 'hazard' : 'road'),
    -12,
    -12,
  );
  nav.addOffMeshLink({
    id: 'ladder_shortcut',
    startPos: new Vector3(-8, 0, -8),
    endPos: new Vector3(-8, 0, -4),
    costMultiplier: 0.5,
    bidirectional: true,
  });
  nav.addObstacle({ id: 'center_block', centerX: 0, centerZ: 0, radius: 3.2 });
  const path = nav.findPath(new Vector3(-9, 0, -9), new Vector3(9, 0, 9));
  assert.ok(path && path.length >= 2);
  // Funnel path must stay outside the obstacle core (0,0)
  for (const pt of path) {
    assert.ok(Math.hypot(pt.x, pt.z) > 1.8 || pt.distanceTo(new Vector3(0, 0, 0)) > 1.8);
  }

  const agents = [
    { id: '1', position: new Vector3(0, 0, 0), velocity: new Vector3(), desiredVelocity: new Vector3(2, 0, 0), radius: 0.5, maxSpeed: 3 },
    { id: '2', position: new Vector3(0.4, 0, 0), velocity: new Vector3(), desiredVelocity: new Vector3(-2, 0, 0), radius: 0.5, maxSpeed: 3 },
  ];
  stepCrowdAvoidance(agents, 0.05);
  assert.ok(agents[0].position.x < agents[1].position.x);
});

test('Cameras, LightingAuthoring, RenderingResearch, Temporal/OIT passes, ShaderDiagnostics, Textures & Materials work cleanly', () => {
  assert.ok(focalLengthToVerticalFovDeg(24) > focalLengthToVerticalFovDeg(85));
  const rail = new CameraRail([new Vector3(0, 2, 10), new Vector3(4, 3, 6), new Vector3(8, 2, 0)], [new Vector3(0, 0, 0)]);
  const midCam = rail.evaluatePosition(0.5);
  assert.ok(midCam.x > 1 && midCam.z < 9);

  const cam = new PerspectiveCamera(50, 1.6, 0.1, 100);
  const blender = new CameraBlender();
  blender.blendTo(cam, new Vector3(5, 4, 8), new Quaternion(), 50, 15, 0.05, 8);
  assert.ok(cam.position.x > 0);

  const shake = new CameraShakeAndRecoilRig();
  shake.addTrauma(0.8);
  shake.addWeaponRecoil(0.05, 0.02);
  const offset = shake.step(0.016);
  assert.ok(Math.abs(offset.pitchOffset) > 0);

  const blockedPos = resolveCameraCollision(new Vector3(0, 1.5, 0), new Vector3(0, 1.5, 10), [
    { minX: -2, maxX: 2, minY: 0, maxY: 4, minZ: 3, maxZ: 5 },
  ]);
  assert.ok(blockedPos.z < 5);

  const zone = findActiveCameraZone(
    [{ id: 'cutscene', center: new Vector3(0, 0, 0), halfExtents: new Vector3(5, 5, 5), mode: 'cinematic', focalLengthMm: 50, focusDistance: 10 }],
    new Vector3(1, 1, 1),
  );
  assert.equal(zone?.id, 'cutscene');

  const scene = new Scene();
  const dirL = new DirectionalLight(0xfff1d8, 2.2);
  dirL.position.set(10, 18, 8);
  const ptL = new PointLight(0xff9933, 8, 18);
  ptL.position.set(2, 2, 2);
  scene.add(dirL, ptL);

  const lightGroups = new LightGroupRegistry();
  lightGroups.createGroup('hero_rim', 2, [ptL]);
  assert.equal(ptL.layers, 2);

  const volOut = sampleLightingVolumes(
    [{ id: 'bunker', center: new Vector3(0, 0, 0), halfExtents: new Vector3(3, 3, 3), blendDistance: 2, exposureMultiplier: 0.7, ambientTint: dirL.color, indirectIntensity: 0.6 }],
    new Vector3(0, 0, 0),
  );
  assert.ok(Math.abs(volOut.exposureMultiplier - 0.7) < 0.01);

  const probeGrid = new LightProbeGrid(new Vector3(-2, 0, -2), 2, 2, 2, 4);
  probeGrid.bakeFromScene(scene, 12);
  const irr = probeGrid.sampleIrradiance(new Vector3(0, 1, 0), new Vector3(0, 1, 0));
  assert.ok(irr.r > 0 || irr.g > 0 || irr.b > 0);

  const boxGeo = new BoxGeometry(1, 1, 1);
  assert.equal(validateLightmapUvs(boxGeo).valid, true);
  const baked = bakeLightmapBuffer(boxGeo, 32, 32, [dirL]);
  assert.ok(baked.coverageFraction > 0.25 && baked.rgbaBytes.length === 32 * 32 * 4);

  const exposure = analyzeSceneExposure([0.1, 0.2, 1.4]);
  assert.ok(exposure.recommendedExposure > 0 && exposure.clippedRatio > 0.3);

  const support = evaluateRenderingResearchSupport(null);
  assert.ok(support.some((s) => s.id === 'weighted_blended_oit'));
  const grid = new ClusteredLightGrid(4, 4, 4, 0.2, 50);
  const slots = grid.assignLights([{ id: 7, viewX: 0, viewY: 0, viewZ: 8, radius: 4 }], 0.5, 1.5);
  assert.ok(slots > 0);
  const sphereGeo = new SphereGeometry(1, 16, 12);
  assert.ok(buildMeshletClusters(sphereGeo, 24).length >= 4);
  assert.equal(selectAdaptiveQualityProfile(null, 'mobile_browser'), 'medium');

  const taa = new TemporalAccumulationPass();
  const oit = new OITCompositePass();
  assert.ok(taa.getShaderSource('glsl').includes('uSecondary'));
  assert.ok(oit.getShaderSource('glsl').includes('packOitAccumulation'));
  assert.ok(oit.getShaderSource('wgsl').includes('packOitAccumulation'));
  taa.dispose();
  oit.dispose();

  const graph = createHybridPbrToonGraph();
  assert.equal(validateShaderGraph(graph, 'glsl').valid, true);
  const cache = new ShaderVariantCache();
  cache.compile('pbrToon', graph, 'glsl', { fog: true });
  cache.compile('pbrToon', graph, 'glsl', { fog: true });
  assert.equal(cache.misses, 1);
  assert.equal(cache.hits, 1);

  const hot = new ShaderHotReloadRegistry();
  hot.register('test', 'void main() { gl_FragColor = vec4(1.0); }', 'glsl');
  assert.equal(hot.reload('test', 'void main() { broken').ok, false);
  assert.equal(hot.get('test')?.revision, 1);

  const texGraph = new TextureGraph()
    .addNode({ id: 'fbm', type: 'fbm_noise', params: { scale: 6, octaves: 3 } })
    .addNode({ id: 'albedo', type: 'colorize', inputs: { in: 'fbm' }, params: { colorA: [0.2, 0.3, 0.4], colorB: [0.8, 0.85, 0.9] } })
    .addNode({ id: 'out_a', type: 'output_albedo', inputs: { in: 'albedo' } })
    .addNode({ id: 'out_r', type: 'output_roughness', inputs: { in: 'fbm' } });
  const texEval = texGraph.evaluate(32, 32, 7);
  assert.equal(texEval.width, 32);
  assert.equal(inspectTextureBudget(texEval.albedo).isPowerOfTwo, true);
  texEval.dispose();

  const composer = new LayeredMaterialComposer({ baseColorHex: 0x444444, baseRoughness: 0.7 });
  composer.addLayer({ id: 'moss', label: 'Moss', colorHex: 0x2d6a3e, roughness: 0.9, metalness: 0, weight: 0.5, blendRule: 'slope' });
  const mat = composer.buildPhysicalMaterial();
  assert.ok(mat.roughness > 0.75);
  mat.dispose();

  const matMgr = new MaterialInstanceManager();
  matMgr.definePreset('armor', { colorHex: 0x556677, roughness: 0.35, metalness: 0.8 });
  const instA = matMgr.createInstance('armor');
  const instB = matMgr.createInstance('armor', { colorHex: 0xff2222 });
  matMgr.updatePreset('armor', { colorHex: 0x112233 });
  assert.equal(Math.round(instA.color.b * 255), 0x33);
  assert.equal(Math.round(instB.color.r * 255), 0xff); // override preserved
  instA.dispose();
  instB.dispose();
  boxGeo.dispose();
  sphereGeo.dispose();
});

test('Editor, Prefabs, Networking, Spatial Audio, UI, Gameplay, Scripting, QA Auditor, VisualQA & KnowledgeRegistry work end-to-end', () => {
  const scene = new Scene();
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff }));
  mesh.name = 'PropsCrate';
  mesh.geometry.computeTangents();
  scene.add(mesh);

  const sel = new SelectionManager();
  sel.selectSingle(mesh);
  assert.equal(sel.primary, mesh);

  const gizmo = new TransformGizmoSolver();
  gizmo.translateSnap = 0.5;
  gizmo.applyTranslationDrag(mesh, 'x', new Vector3(1.26, 0, 0));
  assert.equal(mesh.position.x, 1.5);
  placeAssetOnSurface(scene, mesh, 3, -2, () => 4.2, 0.5);
  assert.equal(mesh.position.y, 4.7);

  const hist = new EditorHistory();
  hist.execute(new SetMaterialColorCommand(mesh, 0x22cc88));
  assert.ok(mesh.material.color.g > 0.7);
  hist.undo();
  assert.ok(mesh.material.color.r > 0.95);

  const prefabs = new PrefabRegistry();
  prefabs.register({
    id: 'crate',
    mesh: { geometry: 'box', size: 1, color: 0xaaaaaa, roughness: 0.8 },
  });
  const tracker = new PrefabInstanceTracker(prefabs);
  const p1 = tracker.spawn('crate');
  const p2 = tracker.spawn('crate', { color: 0xee4422 });
  assert.equal(tracker.propagateColorAndVisibility('crate', { colorHex: 0x1144ff }), 2);
  assert.ok(p1.node instanceof Mesh && p1.node.material.color.b > 0.9);
  assert.ok(p2.node instanceof Mesh && p2.node.material.color.r > 0.85);

  const pred = new ClientPredictionBuffer();
  const state = { position: new Vector3(), velocity: new Vector3() };
  const apply = (st, inp) => { st.position.x += inp.moveX * inp.dt * 5; };
  const f1 = pred.pushInput(0.1, 1, 0);
  pred.pushInput(0.1, 1, 0);
  apply(state, f1);
  pred.reconcile(state, { lastProcessedSeq: 1, position: [0.5, 0, 0], velocity: [0, 0, 0] }, apply);
  assert.ok(Math.abs(state.position.x - 1.0) < 1e-4);

  const lag = new LagCompensationHistory(500);
  lag.record('e1', 100, new Vector3(0, 0, 0));
  lag.record('e1', 200, new Vector3(10, 0, 0));
  assert.ok(Math.abs(lag.sampleAtTime('e1', 150).x - 5) < 1e-4);

  const interest = new InterestManagementGrid();
  interest.updateEntity('near', new Vector3(4, 0, 0));
  interest.updateEntity('far', new Vector3(200, 0, 0));
  assert.deepEqual(interest.queryRelevant(new Vector3(0, 0, 0), 20), ['near']);

  const bw = new BandwidthProfiler();
  bw.recordSent(512);
  bw.recordReceived(256);
  assert.equal(bw.snapshotAndReset().sentBytes, 512);

  const ac = evaluateSpatialAcoustics(
    new Vector3(0, 1, 0),
    new Vector3(10, 1, 0),
    [{ minX: 4, maxX: 6, minY: 0, maxY: 4, minZ: -2, maxZ: 2 }],
  );
  assert.equal(ac.occluded, true);
  assert.ok(ac.lowpassHz < 6000 && ac.gainMultiplier < 0.7);

  assert.ok(DEFAULT_UI_THEMES.tactical_dark.accentHex);
  const proj = projectWorldPointToScreen(0, 0, 0, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 1280, 720);
  assert.equal(proj.visible, true);
  assert.equal(proj.screenX, 640);
  const spans = parseRichTextSpans('[color=#ff9933]CRIT[/color] + [b]50[/b]');
  assert.equal(spans[0].color, '#ff9933');
  assert.equal(spans[2].bold, true);

  const store = new UIDataBindingStore();
  let observed = 0;
  store.subscribe('hp', (v) => { observed = v; });
  store.set('hp', 85);
  assert.equal(observed, 85);

  const loc = new LocalizationTable().addTranslations('es', { start: 'Iniciar' });
  loc.setLocale('es');
  assert.equal(loc.t('start'), 'Iniciar');
  const ring = new FocusNavigationRing(['play', 'options', 'quit']);
  assert.equal(ring.moveNext(), 'options');

  const equip = new EquipmentLoadout();
  equip.equip({ id: 'kevlar', slot: 'armor', displayName: 'Vest', modifiers: { armor: 25 } });
  assert.equal(equip.getStatBonus('armor'), 25);

  const hp = new HealthAndDamageComponent(100, 30, 0.2);
  const dmgEv = hp.applyDamage(50); // 40 after armor -> 30 shield + 10 hp
  assert.equal(dmgEv.shieldAbsorbed, 30);
  assert.equal(hp.hp, 90);

  const checkpoints = new CheckpointManager();
  checkpoints.saveCheckpoint('cp1', new Vector3(1, 0, 2), hp.hp, hp.shield);
  assert.equal(checkpoints.getLatest()?.id, 'cp1');

  const interactables = new InteractableRegistry();
  let opened = false;
  interactables.register('console', 'Hack Console', new Vector3(0, 0, 2), 3, () => { opened = true; });
  assert.equal(interactables.findNearest(new Vector3(0, 0, 0))?.id, 'console');
  assert.equal(interactables.trigger('console'), true);
  assert.equal(opened, true);

  const target = new EventTarget();
  const input = new InputManager(target);
  rebindInputAction(input, 'interact', 'KeyF');
  target.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyF', repeat: false }));
  assert.equal(input.isPressed('interact'), true);
  input.dispose();

  const sig = new Signal();
  let pings = 0;
  sig.connect((v) => { pings += v; });
  sig.emit(3);
  assert.equal(pings, 3);

  const tm = new TimerManager();
  let firedTimer = false;
  tm.setTimeout(0.05, () => { firedTimer = true; });
  tm.step(0.06);
  assert.equal(firedTimer, true);

  const coros = new CoroutineRunner();
  let phase = 0;
  coros.start(function* () {
    phase = 1;
    yield 0.05;
    phase = 2;
  });
  coros.step(0.01);
  assert.equal(phase, 1);
  coros.step(0.06);
  assert.equal(phase, 2);

  const host = new ScriptComponentHost();
  let ticks = 0;
  host.attach('ai', { onUpdate: () => ticks++ });
  host.update(0.016);
  assert.equal(ticks, 1);

  const qaReport = auditAssetQuality(scene);
  assert.ok(qaReport.totalMeshes >= 1 && qaReport.healthScore >= 70);

  const frameA = new Uint8Array(16 * 16 * 4).fill(120);
  const frameB = new Uint8Array(frameA);
  const identical = compareRgbaFrames(frameA, frameB, 16, 16);
  assert.equal(identical.passed, true);
  assert.equal(identical.structuralScore, 1);
  frameB[0] = 240;
  const shifted = compareRgbaFrames(frameA, frameB, 16, 16, { maxDiffFraction: 0.001 });
  assert.equal(shifted.passed, false);
  assert.ok(shifted.hotspotBounds !== null);

  assert.ok(AETHER_KNOWLEDGE_ENTRIES.some((e) => e.id === 'phase2-open-world-and-simulation'));
});
