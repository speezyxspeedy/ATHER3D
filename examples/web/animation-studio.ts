import {
  AetherStudio,
  AnimationMixer,
  AnimationStateMachine,
  ArcRotateCamera,
  Bone,
  BufferGeometry,
  CubicEase,
  Euler,
  KeyframedClip,
  LookAtConstraint,
  Mesh,
  MeshBuilder,
  MorphTargetController,
  PBRMaterial,
  ProceduralLocomotionSolver,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SpringBoneChain,
  SpringBoneSystem,
  StandardMaterial,
  TwoBoneIKSolver,
  Vector3,
  generatePbrMaterialMaps,
} from '@aether3d/engine';

const canvas = document.getElementById('studio-canvas') as HTMLCanvasElement;
const telemetryEl = document.getElementById('telemetry')!;
const rigInfoEl = document.getElementById('rig-info')!;

// Initialize Unified Studio (Babylon + Three + Aether3D PBR/IBL pipeline)
const studio = new AetherStudio({
  renderer: 'auto',
  antialias: true,
  backgroundColor: 0x0b1220,
  skyColor: 0x9ec5ff,
  groundColor: 0x1e293b,
  sunIntensity: 2.3,
});
await studio.initialize(canvas);

// Babylon-style ArcRotateCamera orbital view
const arcCam = new ArcRotateCamera(studio.camera, {
  alpha: Math.PI * 0.34,
  beta: Math.PI * 0.38,
  radius: 5.2,
  target: new Vector3(0, 1.05, 0),
}).attachControl(canvas);

// Ground Arena with @aether3d/textures PBR material + MeshBuilder.CreateGround
const floorMaps = generatePbrMaterialMaps('carbon_fiber', 128, 77);
const floorGeo = MeshBuilder.CreateGround({ width: 26, depth: 26, subdivisions: 8 });
const floorUv = floorGeo.getAttribute('uv');
if (floorUv) {
  for (let i = 0; i < floorUv.array.length; i++) {
    floorUv.array[i] = (floorUv.array[i] ?? 0) * 10;
  }
}
const floorMat = new PBRMaterial({
  albedoColor: 0x9fb3cc,
  map: floorMaps.albedo,
  normalMap: floorMaps.normal,
  metallicRoughnessMap: floorMaps.metallicRoughness,
  metallic: 0.35,
  roughness: 0.45,
});
const floorMesh = new Mesh(floorGeo, floorMat);
floorMesh.receiveShadow = true;
studio.add(floorMesh);

// Articulated Character Skeleton Rig (Bones + Hierarchy + Visual Limbs)
const rootBone = new Bone('root');
const pelvis = new Bone('pelvis');
pelvis.position.set(0, 0.96, 0);
rootBone.add(pelvis);

const spine = new Bone('spine');
spine.position.set(0, 0.24, 0);
pelvis.add(spine);

const chest = new Bone('chest');
chest.position.set(0, 0.26, 0);
spine.add(chest);

const neck = new Bone('neck');
neck.position.set(0, 0.24, 0);
chest.add(neck);

const head = new Bone('head');
head.position.set(0, 0.14, 0);
neck.add(head);

// Shoulders & Arms
const shoulderL = new Bone('shoulderL');
shoulderL.position.set(-0.26, 0.14, 0);
const elbowL = new Bone('elbowL');
elbowL.position.set(0, -0.28, 0);
const handL = new Bone('handL');
handL.position.set(0, -0.26, 0);
chest.add(shoulderL);
shoulderL.add(elbowL);
elbowL.add(handL);

const shoulderR = new Bone('shoulderR');
shoulderR.position.set(0.26, 0.14, 0);
const elbowR = new Bone('elbowR');
elbowR.position.set(0, -0.28, 0);
const handR = new Bone('handR');
handR.position.set(0, -0.26, 0);
chest.add(shoulderR);
shoulderR.add(elbowR);
elbowR.add(handR);

// Hips, Knees & Feet
const hipL = new Bone('hipL');
hipL.position.set(-0.13, -0.05, 0);
const kneeL = new Bone('kneeL');
kneeL.position.set(0, -0.44, 0);
const footL = new Bone('footL');
footL.position.set(0, -0.44, 0);
pelvis.add(hipL);
hipL.add(kneeL);
kneeL.add(footL);

const hipR = new Bone('hipR');
hipR.position.set(0.13, -0.05, 0);
const kneeR = new Bone('kneeR');
kneeR.position.set(0, -0.44, 0);
const footR = new Bone('footR');
footR.position.set(0, -0.44, 0);
pelvis.add(hipR);
hipR.add(kneeR);
kneeR.add(footR);

// 4-Link Flowing Scarf / Cape for SpringBone Secondary Physics
const scarf0 = new Bone('scarf0');
scarf0.position.set(0, 0.12, -0.14);
const scarf1 = new Bone('scarf1');
scarf1.position.set(0, -0.22, -0.06);
const scarf2 = new Bone('scarf2');
scarf2.position.set(0, -0.22, -0.05);
const scarf3 = new Bone('scarf3');
scarf3.position.set(0, -0.22, -0.04);
chest.add(scarf0);
scarf0.add(scarf1);
scarf1.add(scarf2);
scarf2.add(scarf3);

const allBones = [
  rootBone, pelvis, spine, chest, neck, head,
  shoulderL, elbowL, handL,
  shoulderR, elbowR, handR,
  hipL, kneeL, footL,
  hipR, kneeR, footR,
  scarf0, scarf1, scarf2, scarf3,
];
allBones.forEach((b) => b.captureRestPose());
const skeleton = new Skeleton(allBones);

// Character Materials (Merged Three + Babylon PBR)
const armorMat = new PBRMaterial({ albedoColor: 0xe2e8f0, metallic: 0.72, roughness: 0.24, clearcoat: 0.85 });
const darkJointMat = new PBRMaterial({ albedoColor: 0x1e293b, metallic: 0.6, roughness: 0.45 });
const visorMat = new StandardMaterial({ diffuseColor: 0x38bdf8, emissiveColor: 0x0ea5e9, specularPower: 96 });
const capeMat = new PBRMaterial({ albedoColor: 0xef4444, metallic: 0.1, roughness: 0.65, side: 'double' });

// Visual Meshes attached to Bones
const pelvisMesh = new Mesh(MeshBuilder.CreateBox({ width: 0.28, height: 0.16, depth: 0.18 }), darkJointMat);
pelvisMesh.castShadow = true;
pelvis.add(pelvisMesh);

// Torso Mesh with MorphTargetController for realistic chest breathing expansion
const chestGeo: BufferGeometry = MeshBuilder.CreateBox({ width: 0.36, height: 0.34, depth: 0.22 });
const chestPosAttr = chestGeo.getAttribute('position')!;
const breatheDelta = new Float32Array(chestPosAttr.array.length);
for (let i = 0; i < chestPosAttr.count; i++) {
  const px = chestPosAttr.array[i * 3]!;
  const py = chestPosAttr.array[i * 3 + 1]!;
  const pz = chestPosAttr.array[i * 3 + 2]!;
  breatheDelta[i * 3] = Math.sign(px) * 0.025;
  breatheDelta[i * 3 + 1] = py > 0 ? 0.015 : 0;
  breatheDelta[i * 3 + 2] = pz > 0 ? 0.032 : -0.01;
}
const chestMorph = new MorphTargetController(chestGeo).addTarget('breathe', breatheDelta);
const chestMesh = new Mesh(chestGeo, armorMat);
chestMesh.position.set(0, 0.08, 0);
chestMesh.castShadow = true;
chest.add(chestMesh);

const headMesh = new Mesh(MeshBuilder.CreateSphere({ diameter: 0.26, segments: 18 }), armorMat);
headMesh.position.set(0, 0.1, 0);
headMesh.castShadow = true;
const visorMesh = new Mesh(MeshBuilder.CreateBox({ width: 0.2, height: 0.075, depth: 0.12 }), visorMat);
visorMesh.position.set(0, 0.11, 0.09);
head.add(headMesh, visorMesh);

function attachLimb(bone: Bone, length: number, radius: number): void {
  const seg = new Mesh(MeshBuilder.CreateCapsule({ radius, height: length }), darkJointMat);
  seg.position.set(0, -length * 0.5, 0);
  seg.castShadow = true;
  bone.add(seg);
  const joint = new Mesh(MeshBuilder.CreateSphere({ radius: radius * 1.15, segments: 12 }), armorMat);
  bone.add(joint);
}

attachLimb(shoulderL, 0.27, 0.055);
attachLimb(elbowL, 0.25, 0.045);
attachLimb(shoulderR, 0.27, 0.055);
attachLimb(elbowR, 0.25, 0.045);
attachLimb(hipL, 0.42, 0.075);
attachLimb(kneeL, 0.42, 0.062);
attachLimb(hipR, 0.42, 0.075);
attachLimb(kneeR, 0.42, 0.062);

// Boots
const bootGeo = MeshBuilder.CreateBox({ width: 0.11, height: 0.09, depth: 0.22 });
const bootL = new Mesh(bootGeo, armorMat);
bootL.position.set(0, -0.02, 0.05);
bootL.castShadow = true;
footL.add(bootL);
const bootR = new Mesh(bootGeo, armorMat);
bootR.position.set(0, -0.02, 0.05);
bootR.castShadow = true;
footR.add(bootR);

// Flowing Cape Panels on SpringBone Chain
for (const link of [scarf0, scarf1, scarf2, scarf3]) {
  const panel = new Mesh(MeshBuilder.CreateBox({ width: 0.28, height: 0.24, depth: 0.025 }), capeMat);
  panel.position.set(0, -0.11, 0);
  panel.castShadow = true;
  link.add(panel);
}

// Orbiting LookAt Drone Orb
const targetOrb = new Mesh(
  MeshBuilder.CreateSphere({ diameter: 0.22, segments: 14 }),
  visorMat,
);
studio.add(rootBone, targetOrb);

// Animation Clips & Three.js-style AnimationMixer + AnimationStateMachine
const mixer = studio.mixer;
const idleHeadQ0 = new Quaternion().setFromEuler(new Euler(0, -0.06, 0));
const idleHeadQ1 = new Quaternion().setFromEuler(new Euler(0, 0.06, 0));
const idleClip = new KeyframedClip('idle', [
  new QuaternionKeyframeTrack(
    spine,
    [0, 1.2, 2.4],
    [
      idleHeadQ0.x, idleHeadQ0.y, idleHeadQ0.z, idleHeadQ0.w,
      idleHeadQ1.x, idleHeadQ1.y, idleHeadQ1.z, idleHeadQ1.w,
      idleHeadQ0.x, idleHeadQ0.y, idleHeadQ0.z, idleHeadQ0.w,
    ],
    'linear',
    new CubicEase('inOut'),
  ),
]);

const waveShoulderQ0 = new Quaternion().setFromEuler(new Euler(0, 0, -0.15));
const waveShoulderQ1 = new Quaternion().setFromEuler(new Euler(-0.3, 0, 2.45));
const waveShoulderQ2 = new Quaternion().setFromEuler(new Euler(-0.1, 0, 1.95));
const waveClip = new KeyframedClip('wave', [
  new QuaternionKeyframeTrack(
    shoulderR,
    [0, 0.35, 0.7, 1.05, 1.4],
    [
      waveShoulderQ0.x, waveShoulderQ0.y, waveShoulderQ0.z, waveShoulderQ0.w,
      waveShoulderQ1.x, waveShoulderQ1.y, waveShoulderQ1.z, waveShoulderQ1.w,
      waveShoulderQ2.x, waveShoulderQ2.y, waveShoulderQ2.z, waveShoulderQ2.w,
      waveShoulderQ1.x, waveShoulderQ1.y, waveShoulderQ1.z, waveShoulderQ1.w,
      waveShoulderQ0.x, waveShoulderQ0.y, waveShoulderQ0.z, waveShoulderQ0.w,
    ],
    'linear',
    new CubicEase('inOut'),
  ),
]);

const fsm = new AnimationStateMachine(mixer);
fsm.addState('idle', idleClip);
fsm.addState('wave', waveClip);

// Solvers: Procedural Gait + Two-Bone IK + LookAt + SpringBone Physics
const locomotion = new ProceduralLocomotionSolver();
const ikSolver = new TwoBoneIKSolver();
const lookAt = new LookAtConstraint(0.9, 9.0, Math.PI * 0.45);
const capeChain = new SpringBoneChain([scarf0, scarf1, scarf2, scarf3], 0.26, 0.22, -4.5);
const springSystem = new SpringBoneSystem().addChain(capeChain);

// UI State
type StudioMode = 'auto' | 'idle' | 'walk' | 'run' | 'wave';
let mode: StudioMode = 'auto';
let speedMs = 3.2;
let stepHeight = 0.24;
let windTurb = 1.4;
let morphAmt = 0.6;

const speedSlider = document.getElementById('ctrl-speed') as HTMLInputElement;
const stepSlider = document.getElementById('ctrl-step') as HTMLInputElement;
const stiffSlider = document.getElementById('ctrl-stiff') as HTMLInputElement;
const windSlider = document.getElementById('ctrl-wind') as HTMLInputElement;
const lookSlider = document.getElementById('ctrl-look') as HTMLInputElement;
const morphSlider = document.getElementById('ctrl-morph') as HTMLInputElement;

document.getElementById('mode-buttons')!.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-state]');
  if (!btn?.dataset.state) return;
  mode = btn.dataset.state as StudioMode;
  document.querySelectorAll('#mode-buttons .pill').forEach((p) => p.classList.toggle('active', p === btn));
  if (mode === 'idle') speedMs = 0;
  else if (mode === 'walk') speedMs = 2.0;
  else if (mode === 'run') speedMs = 6.2;
  else if (mode === 'wave') {
    speedMs = 0.2;
    fsm.forceState('wave', 0.25);
  } else {
    fsm.forceState('idle', 0.25);
  }
  speedSlider.value = String(speedMs);
  document.getElementById('val-speed')!.textContent = speedMs.toFixed(1);
});

speedSlider.addEventListener('input', () => {
  speedMs = Number(speedSlider.value);
  document.getElementById('val-speed')!.textContent = speedMs.toFixed(1);
});
stepSlider.addEventListener('input', () => {
  stepHeight = Number(stepSlider.value);
  document.getElementById('val-step')!.textContent = stepHeight.toFixed(2);
});
stiffSlider.addEventListener('input', () => {
  capeChain.stiffness = Number(stiffSlider.value);
  document.getElementById('val-stiff')!.textContent = capeChain.stiffness.toFixed(2);
});
windSlider.addEventListener('input', () => {
  windTurb = Number(windSlider.value);
  document.getElementById('val-wind')!.textContent = windTurb.toFixed(1);
});
lookSlider.addEventListener('input', () => {
  lookAt.weight = Number(lookSlider.value);
  document.getElementById('val-look')!.textContent = lookAt.weight.toFixed(2);
});
morphSlider.addEventListener('input', () => {
  morphAmt = Number(morphSlider.value);
  document.getElementById('val-morph')!.textContent = morphAmt.toFixed(2);
});
document.getElementById('btn-reset-cam')!.addEventListener('click', () => {
  arcCam.spinTo(Math.PI * 0.34, Math.PI * 0.38, 5.2);
});

function resize(): void {
  const pr = Math.min(window.devicePixelRatio || 1, 2);
  studio.resize(Math.max(1, window.innerWidth * pr), Math.max(1, window.innerHeight * pr));
}
window.addEventListener('resize', resize);
resize();

rigInfoEl.textContent = `Skeleton Bones: ${skeleton.bones.length} | Spring Links: 4 | Solvers: TwoBoneIK + LookAt + Morph + Mixer`;

let elapsed = 0;
studio.onUpdate('animation-studio-tick', (dt) => {
  elapsed += dt;
  arcCam.update(dt);

  // Orbit target drone for LookAt constraint
  targetOrb.position.set(Math.sin(elapsed * 0.9) * 1.65, 1.55 + Math.sin(elapsed * 1.7) * 0.25, 2.2);

  // Advance State Machine & Mixer
  if (mode !== 'wave' && fsm.currentState !== 'idle') {
    fsm.forceState('idle', 0.25);
  }
  fsm.update(dt);

  // Procedural Gait + Pelvis/Spine/Arm articulation
  const gait = locomotion.update(dt, speedMs, 1.25, stepHeight);
  pelvis.position.set(gait.pelvisSwayX, 0.96 + gait.pelvisBobY, 0);
  pelvis.rotation.setFromEuler(new Euler(gait.forwardLeanX * 0.35, gait.pelvisTwistY, 0));
  chest.rotation.setFromEuler(new Euler(gait.forwardLeanX, gait.chestTwistY, 0));

  shoulderL.rotation.setFromEuler(new Euler(gait.leftArmSwingX, 0, -0.14));
  elbowL.rotation.setFromEuler(new Euler(-0.35 - Math.abs(gait.leftArmSwingX) * 0.45, 0, 0));
  if (mode !== 'wave') {
    shoulderR.rotation.setFromEuler(new Euler(gait.rightArmSwingX, 0, 0.14));
    elbowR.rotation.setFromEuler(new Euler(-0.35 - Math.abs(gait.rightArmSwingX) * 0.45, 0, 0));
  }

  // Two-Bone IK leg solving onto ground contact plane
  const footTargetL = new Vector3(-0.14, 0.08 + gait.leftFootOffset.y, gait.leftFootOffset.z);
  const footTargetR = new Vector3(0.14, 0.08 + gait.rightFootOffset.y, gait.rightFootOffset.z);
  const poleL = new Vector3(-0.15, 0.52, 0.9);
  const poleR = new Vector3(0.15, 0.52, 0.9);
  ikSolver.solve(hipL, kneeL, footL, footTargetL, poleL, new Vector3(0, -1, 0), new Vector3(-1, 0, 0));
  ikSolver.solve(hipR, kneeR, footR, footTargetR, poleR, new Vector3(0, -1, 0), new Vector3(-1, 0, 0));

  // Morph target chest breathing
  chestMorph.setWeight('breathe', (0.5 + 0.5 * Math.sin(elapsed * 2.6)) * morphAmt).apply();

  // LookAt head tracking + SpringBone cape secondary motion
  lookAt.update(head, targetOrb.position, dt);
  const wind = new Vector3(
    Math.sin(elapsed * 2.1) * windTurb * 0.45,
    0,
    -Math.max(0.4, speedMs * 0.6 + windTurb),
  );
  springSystem.update(dt, wind);
  skeleton.update();

  telemetryEl.textContent = `State: ${mode.toUpperCase()} | Speed: ${speedMs.toFixed(1)} m/s | Drag to Orbit`;
});

studio.start();
