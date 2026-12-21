import {
  Bone,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  LookAtConstraint,
  Mesh,
  MorphTargetController,
  ProceduralLocomotionSolver,
  SceneNode,
  Skeleton,
  TwoBoneIKSolver,
  Vector3,
  createAnatomicalLimbGeometry,
  createExtrudedBevelGeometry,
  createLatheProfileGeometry,
  createPicatinnyRailGeometry,
} from '@aether3d/engine';
import {
  createBeveledBox,
  createTiledBox,
  preparePbrGeometry,
  type TacticalMaterialPalette,
} from './materials.js';

export type SoldierArchetype = 'rifleman' | 'breacher' | 'heavy' | 'marksman';
export type HitZone = 'head' | 'torso' | 'limb';

export interface SoldierClassStats {
  label: string;
  maxHp: number;
  speed: number;
  fireInterval: number;
  damage: number;
  preferredRange: number;
  burstCount: number;
  scale: number;
  scoreValue: number;
}

export const SOLDIER_ARCHETYPES: Record<SoldierArchetype, SoldierClassStats> = {
  rifleman: {
    label: 'STRIKE RIFLEMAN',
    maxHp: 100,
    speed: 3.4,
    fireInterval: 1.15,
    damage: 11,
    preferredRange: 16,
    burstCount: 3,
    scale: 1.0,
    scoreValue: 120,
  },
  breacher: {
    label: 'APEX BREACHER',
    maxHp: 85,
    speed: 4.8,
    fireInterval: 0.95,
    damage: 14,
    preferredRange: 7.5,
    burstCount: 2,
    scale: 0.98,
    scoreValue: 150,
  },
  heavy: {
    label: 'JUGGERNAUT HEAVY',
    maxHp: 210,
    speed: 2.35,
    fireInterval: 0.24,
    damage: 7,
    preferredRange: 13,
    burstCount: 6,
    scale: 1.1,
    scoreValue: 260,
  },
  marksman: {
    label: 'GHOST MARKSMAN',
    maxHp: 80,
    speed: 2.9,
    fireInterval: 2.4,
    damage: 26,
    preferredRange: 28,
    burstCount: 1,
    scale: 0.99,
    scoreValue: 200,
  },
};

export interface SoldierRig {
  archetype: SoldierArchetype;
  rootBone: Bone;
  pelvis: Bone;
  spine: Bone;
  chest: Bone;
  head: Bone;
  shoulderL: Bone;
  elbowL: Bone;
  shoulderR: Bone;
  elbowR: Bone;
  hipL: Bone;
  kneeL: Bone;
  footL: Bone;
  hipR: Bone;
  kneeR: Bone;
  footR: Bone;
  skeleton: Skeleton;
  chestMorph: MorphTargetController;
  locomotion: ProceduralLocomotionSolver;
  ikSolver: TwoBoneIKSolver;
  lookAt: LookAtConstraint;
  riflePivot: SceneNode;
  muzzleFlash: Mesh;
  sniperLaser: Mesh | null;
  hitboxMeshes: Array<{ mesh: Mesh; zone: HitZone }>;
  flashTimer: number;
  recoilKick: number;
  staggerTimer: number;
  deathProgress: number;
  deathDirX: number;
  deathDirZ: number;
  dispose(): void;
}

export function buildEnemySoldierRig(
  archetype: SoldierArchetype,
  mats: TacticalMaterialPalette,
): SoldierRig {
  const stats = SOLDIER_ARCHETYPES[archetype];
  const suitMat =
    archetype === 'breacher'
      ? mats.uniformBreacher
      : archetype === 'heavy'
        ? mats.uniformHeavy
        : archetype === 'marksman'
          ? mats.uniformMarksman
          : mats.uniformOlive;
  const visorMat =
    archetype === 'breacher'
      ? mats.visorCrimson
      : archetype === 'heavy'
        ? mats.visorAmber
        : mats.visorCyan;

  const scale = stats.scale;
  const hitboxMeshes: Array<{ mesh: Mesh; zone: HitZone }> = [];
  const geometries: BufferGeometry[] = [];
  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    geometries.push(g);
    return preparePbrGeometry(g);
  };

  // Hierarchical Humanoid Skeleton
  const rootBone = new Bone('soldierRoot');
  rootBone.scale.set(scale, scale, scale);

  const pelvis = new Bone('pelvis');
  pelvis.position.set(0, 0.94, 0);
  rootBone.add(pelvis);

  const spine = new Bone('spine');
  spine.position.set(0, 0.22, 0);
  pelvis.add(spine);

  const chest = new Bone('chest');
  chest.position.set(0, 0.25, 0);
  spine.add(chest);

  const neck = new Bone('neck');
  neck.position.set(0, 0.24, 0);
  chest.add(neck);

  const head = new Bone('head');
  head.position.set(0, 0.13, 0);
  neck.add(head);

  // Arms
  const shoulderL = new Bone('shoulderL');
  shoulderL.position.set(-0.24, 0.14, 0);
  const elbowL = new Bone('elbowL');
  elbowL.position.set(0, -0.27, 0);
  const handL = new Bone('handL');
  handL.position.set(0, -0.25, 0);
  chest.add(shoulderL);
  shoulderL.add(elbowL);
  elbowL.add(handL);

  const shoulderR = new Bone('shoulderR');
  shoulderR.position.set(0.24, 0.14, 0);
  const elbowR = new Bone('elbowR');
  elbowR.position.set(0, -0.27, 0);
  const handR = new Bone('handR');
  handR.position.set(0, -0.25, 0);
  chest.add(shoulderR);
  shoulderR.add(elbowR);
  elbowR.add(handR);

  // Legs
  const hipL = new Bone('hipL');
  hipL.position.set(-0.12, -0.05, 0);
  const kneeL = new Bone('kneeL');
  kneeL.position.set(0, -0.43, 0);
  const footL = new Bone('footL');
  footL.position.set(0, -0.43, 0);
  pelvis.add(hipL);
  hipL.add(kneeL);
  kneeL.add(footL);

  const hipR = new Bone('hipR');
  hipR.position.set(0.12, -0.05, 0);
  const kneeR = new Bone('kneeR');
  kneeR.position.set(0, -0.43, 0);
  const footR = new Bone('footR');
  footR.position.set(0, -0.43, 0);
  pelvis.add(hipR);
  hipR.add(kneeR);
  kneeR.add(footR);

  const allBones = [
    rootBone,
    pelvis,
    spine,
    chest,
    neck,
    head,
    shoulderL,
    elbowL,
    handL,
    shoulderR,
    elbowR,
    handR,
    hipL,
    kneeL,
    footL,
    hipR,
    kneeR,
    footR,
  ];
  for (const b of allBones) b.captureRestPose();
  const skeleton = new Skeleton(allBones);

  // Beveled Pelvis + Tactical War-Belt & Utility Pouches
  const pelvisGeo = trackGeo(createBeveledBox(0.3, 0.17, 0.2, 0.025));
  const pelvisMesh = new Mesh(pelvisGeo, suitMat);
  pelvisMesh.castShadow = true;
  pelvisMesh.receiveShadow = true;
  pelvis.add(pelvisMesh);
  hitboxMeshes.push({ mesh: pelvisMesh, zone: 'torso' });

  const warBelt = new Mesh(trackGeo(createBeveledBox(0.33, 0.06, 0.23, 0.01)), mats.polymer);
  warBelt.position.set(0, 0.06, 0);
  pelvis.add(warBelt);

  const pouchGeo = trackGeo(createBeveledBox(0.085, 0.115, 0.14, 0.015));
  const pouchL = new Mesh(pouchGeo, mats.polymer);
  pouchL.position.set(-0.185, 0.02, 0.02);
  const pouchR = new Mesh(pouchGeo, mats.polymer);
  pouchR.position.set(0.185, 0.02, 0.02);
  const dropHolster = new Mesh(trackGeo(createBeveledBox(0.05, 0.15, 0.095, 0.012)), mats.kevlarGlove);
  dropHolster.position.set(0.078, -0.14, 0.02);
  hipR.add(dropHolster);
  pelvis.add(pouchL, pouchR);

  // Contoured Beveled Torso Combat Shirt Core with Breathing Morph Target & Tactical Collar/Shemagh
  const chestGeo = trackGeo(createBeveledBox(0.36, 0.34, 0.22, 0.035));
  const chestPos = chestGeo.getAttribute('position')!;
  const breatheDelta = new Float32Array(chestPos.array.length);
  for (let i = 0; i < chestPos.count; i++) {
    const px = chestPos.array[i * 3]!;
    const py = chestPos.array[i * 3 + 1]!;
    const pz = chestPos.array[i * 3 + 2]!;
    breatheDelta[i * 3] = Math.sign(px) * 0.014;
    breatheDelta[i * 3 + 1] = py > 0 ? 0.01 : 0;
    breatheDelta[i * 3 + 2] = pz > 0 ? 0.024 : -0.008;
  }
  const chestMorph = new MorphTargetController(chestGeo).addTarget('breathe', breatheDelta);
  const chestMesh = new Mesh(chestGeo, suitMat);
  chestMesh.position.set(0, 0.07, 0);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  const collarScarf = new Mesh(
    trackGeo(createLatheProfileGeometry(
      [
        { radius: 0.095, y: 0.0 },
        { radius: 0.115, y: 0.032 },
        { radius: 0.098, y: 0.072 },
        { radius: 0.078, y: 0.088 },
      ],
      14,
    )),
    mats.kevlarGlove,
  );
  collarScarf.position.set(0, -0.01, 0.005);
  neck.add(collarScarf);
  chest.add(chestMesh);
  hitboxMeshes.push({ mesh: chestMesh, zone: 'torso' });

  // Sculpted Swimmer-Cut SAPI Front/Rear Plate Carrier + MOLLE Magazine Shingles + Tactical Pack
  const plateW = archetype === 'heavy' ? 0.36 : 0.31;
  const plateContourGeo = trackGeo(
    createExtrudedBevelGeometry(
      [
        { x: -plateW * 0.44, y: 0.14 },
        { x: plateW * 0.44, y: 0.14 },
        { x: plateW * 0.52, y: 0.04 },
        { x: plateW * 0.5, y: -0.14 },
        { x: -plateW * 0.5, y: -0.14 },
        { x: -plateW * 0.52, y: 0.04 },
      ],
      archetype === 'heavy' ? 0.31 : 0.27,
      0.024,
    ),
  );
  const vestMesh = new Mesh(plateContourGeo, mats.helmetArmor);
  vestMesh.position.set(0, 0.08, 0.01);
  vestMesh.castShadow = true;
  chest.add(vestMesh);
  hitboxMeshes.push({ mesh: vestMesh, zone: 'torso' });

  // 3 Front MOLLE mag pouches + heavy collar guard
  const magPouchGeo = trackGeo(createBeveledBox(0.068, 0.11, 0.048, 0.009));
  for (const mx of [-0.082, 0, 0.082]) {
    const mp = new Mesh(magPouchGeo, mats.polymer);
    mp.position.set(mx, 0.02, 0.156);
    mp.castShadow = true;
    chest.add(mp);
  }
  if (archetype === 'heavy') {
    const collarArmor = new Mesh(trackGeo(createBeveledBox(0.28, 0.09, 0.24, 0.018)), mats.gunmetal);
    collarArmor.position.set(0, 0.24, -0.01);
    chest.add(collarArmor);
  }

  const packMesh = new Mesh(trackGeo(createBeveledBox(0.24, 0.27, 0.13, 0.022)), mats.polymer);
  packMesh.position.set(0, 0.08, -0.18);
  packMesh.castShadow = true;
  const packBedroll = new Mesh(
    trackGeo(
      createLatheProfileGeometry(
        [
          { radius: 0.001, y: -0.12 },
          { radius: 0.046, y: -0.118 },
          { radius: 0.048, y: 0.118 },
          { radius: 0.001, y: 0.12 },
        ],
        10,
      ),
    ),
    mats.kevlarGlove,
  );
  packBedroll.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
  packBedroll.position.set(0, 0.22, -0.175);
  chest.add(packMesh, packBedroll);

  // High-Cut Contoured Ballistic Helmet + Side ARC Rails + NVG Shroud + Comms Earcups + Visor
  const helmetGeo = trackGeo(
    createLatheProfileGeometry(
      [
        { radius: 0.001, y: -0.02 },
        { radius: 0.125, y: -0.04 },
        { radius: 0.148, y: -0.04 },
        { radius: 0.154, y: 0.015 },
        { radius: 0.146, y: 0.075 },
        { radius: 0.115, y: 0.122 },
        { radius: 0.06, y: 0.148 },
        { radius: 0.001, y: 0.154 },
      ],
      18,
    ),
  );
  const helmetMesh = new Mesh(helmetGeo, mats.helmetArmor);
  helmetMesh.position.set(0, 0.1, -0.01);
  helmetMesh.castShadow = true;
  helmetMesh.receiveShadow = true;
  head.add(helmetMesh);
  hitboxMeshes.push({ mesh: helmetMesh, zone: 'head' });

  const nvgMount = new Mesh(trackGeo(createBeveledBox(0.055, 0.06, 0.042, 0.008)), mats.gunmetal);
  nvgMount.position.set(0, 0.145, 0.136);
  const nvgBridge = new Mesh(trackGeo(createBeveledBox(0.092, 0.018, 0.036, 0.004)), mats.gunTitanium);
  nvgBridge.position.set(0, 0.168, 0.165);
  const nvgTubeGeo = trackGeo(new CylinderGeometry(0.018, 0.016, 0.072, 10));
  const nvgTubeL = new Mesh(nvgTubeGeo, mats.gunmetal);
  nvgTubeL.setRotationFromEuler(new Euler(Math.PI * 0.36, 0, 0));
  nvgTubeL.position.set(-0.032, 0.166, 0.188);
  const nvgTubeR = new Mesh(nvgTubeGeo, mats.gunmetal);
  nvgTubeR.setRotationFromEuler(new Euler(Math.PI * 0.36, 0, 0));
  nvgTubeR.position.set(0.032, 0.166, 0.188);
  const earCupGeo = trackGeo(new CylinderGeometry(0.046, 0.046, 0.042, 10));
  const earCupL = new Mesh(earCupGeo, mats.kevlarGlove);
  earCupL.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
  earCupL.position.set(-0.152, 0.06, 0);
  const earCupR = new Mesh(earCupGeo, mats.kevlarGlove);
  earCupR.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
  earCupR.position.set(0.152, 0.06, 0);
  head.add(nvgMount, nvgBridge, nvgTubeL, nvgTubeR, earCupL, earCupR);

  const visorGeo = trackGeo(createBeveledBox(0.19, 0.064, 0.11, 0.018));
  const visorMesh = new Mesh(visorGeo, visorMat);
  visorMesh.position.set(0, 0.095, 0.092);
  head.add(visorMesh);
  hitboxMeshes.push({ mesh: visorMesh, zone: 'head' });

  if (archetype === 'heavy') {
    const faceShield = new Mesh(trackGeo(createBeveledBox(0.22, 0.1, 0.055, 0.012)), mats.gunTitanium);
    faceShield.position.set(0, 0.036, 0.132);
    head.add(faceShield);
    hitboxMeshes.push({ mesh: faceShield, zone: 'head' });
  }

  // Anatomically Contoured Limbs + Armor Pauldrons / Knee Shells + Gloved Hands (@aether3d/geometry)
  const attachLimb = (
    bone: Bone,
    length: number,
    radius: number,
    padKind: 'none' | 'knee' | 'pauldron' | 'forearm',
  ): void => {
    const segGeo = trackGeo(
      createAnatomicalLimbGeometry({
        length,
        radiusTop: radius * 1.18,
        radiusMid: radius * 1.06,
        radiusBottom: radius * 0.78,
        radialSegments: 14,
        aspectZ: 1.08,
      }),
    );
    const seg = new Mesh(segGeo, suitMat);
    seg.position.set(0, -length * 0.5, 0);
    seg.castShadow = true;
    bone.add(seg);
    hitboxMeshes.push({ mesh: seg, zone: 'limb' });

    const joint = new Mesh(trackGeo(createBeveledBox(radius * 2.0, radius * 1.85, radius * 2.0, radius * 0.48)), mats.helmetArmor);
    bone.add(joint);

    if (padKind === 'knee') {
      const pad = new Mesh(trackGeo(createBeveledBox(radius * 2.15, 0.115, 0.066, 0.016)), mats.polymer);
      pad.position.set(0, -0.02, radius * 0.96);
      bone.add(pad);
    } else if (padKind === 'pauldron') {
      const pauldron = new Mesh(trackGeo(createBeveledBox(radius * 2.45, 0.16, radius * 2.55, 0.025)), mats.helmetArmor);
      pauldron.position.set(0, -0.04, 0);
      bone.add(pauldron);
    } else if (padKind === 'forearm') {
      const gauntlet = new Mesh(trackGeo(createBeveledBox(radius * 1.9, 0.075, radius * 2.0, 0.01)), mats.polymer);
      gauntlet.position.set(0, -length * 0.78, 0);
      bone.add(gauntlet);
    }
  };

  attachLimb(shoulderL, 0.27, 0.058, archetype === 'heavy' ? 'pauldron' : 'none');
  attachLimb(elbowL, 0.25, 0.048, 'forearm');
  attachLimb(shoulderR, 0.27, 0.058, archetype === 'heavy' ? 'pauldron' : 'none');
  attachLimb(elbowR, 0.25, 0.048, 'forearm');
  attachLimb(hipL, 0.43, 0.08, 'none');
  attachLimb(kneeL, 0.43, 0.065, 'knee');
  attachLimb(hipR, 0.43, 0.08, 'none');
  attachLimb(kneeR, 0.43, 0.065, 'knee');

  const gloveGeo = trackGeo(createBeveledBox(0.056, 0.09, 0.064, 0.012));
  const handMeshL = new Mesh(gloveGeo, mats.kevlarGlove);
  handMeshL.position.set(0, -0.025, 0.015);
  const handMeshR = new Mesh(gloveGeo, mats.kevlarGlove);
  handMeshR.position.set(0, -0.025, 0.015);
  handL.add(handMeshL);
  handR.add(handMeshR);

  // Sculpted Combat Boots (sole lug + armored toe vamp + ankle cuff)
  const bootBodyGeo = trackGeo(createBeveledBox(0.115, 0.095, 0.23, 0.018));
  const bootSoleGeo = trackGeo(createBeveledBox(0.124, 0.03, 0.245, 0.006));
  const addBoot = (foot: Bone): void => {
    const boot = new Mesh(bootBodyGeo, mats.kevlarGlove);
    boot.position.set(0, -0.015, 0.055);
    boot.castShadow = true;
    const sole = new Mesh(bootSoleGeo, mats.polymer);
    sole.position.set(0, -0.055, 0.058);
    foot.add(boot, sole);
    hitboxMeshes.push({ mesh: boot, zone: 'limb' });
  };
  addBoot(footL);
  addBoot(footR);

  // Detailed Enemy 3D Tactical Rifle (Extruded stock, beveled receiver, Picatinny rail, M-LOK shroud, lathe barrel)
  const riflePivot = new SceneNode();
  riflePivot.position.set(0.17, 0.04, 0.28);

  const eStock = new Mesh(trackGeo(createBeveledBox(0.036, 0.1, 0.2, 0.008)), mats.polymer);
  eStock.position.set(0, -0.015, -0.18);
  const eReceiver = new Mesh(trackGeo(createBeveledBox(0.05, 0.082, 0.24, 0.008)), mats.gunmetal);
  eReceiver.castShadow = true;
  const eHandguard = new Mesh(trackGeo(createBeveledBox(0.048, 0.056, 0.22, 0.01)), mats.carbonRail);
  eHandguard.position.set(0, 0.012, 0.22);
  eHandguard.castShadow = true;
  const eRail = new Mesh(
    trackGeo(createPicatinnyRailGeometry({ length: 0.36, width: 0.024, height: 0.011, slotCount: 14 })),
    mats.gunmetal,
  );
  eRail.position.set(0, 0.044, 0.1);

  const eBarrelLen = archetype === 'marksman' ? 0.56 : 0.36;
  const eBarrel = new Mesh(
    trackGeo(
      createLatheProfileGeometry(
        [
          { radius: 0.001, y: 0 },
          { radius: 0.014, y: 0 },
          { radius: 0.012, y: eBarrelLen * 0.65 },
          { radius: 0.02, y: eBarrelLen * 0.7 },
          { radius: 0.02, y: eBarrelLen },
          { radius: 0.007, y: eBarrelLen },
          { radius: 0.001, y: eBarrelLen },
        ],
        12,
      ),
    ),
    mats.gunTitanium,
  );
  eBarrel.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  eBarrel.position.set(0, 0.015, 0.24);
  const eMag = new Mesh(trackGeo(createBeveledBox(0.032, 0.145, 0.065, 0.006)), mats.polymer);
  eMag.setRotationFromEuler(new Euler(0.22, 0, 0));
  eMag.position.set(0, -0.08, 0.08);
  const eOptic = new Mesh(
    trackGeo(
      archetype === 'marksman'
        ? new CylinderGeometry(0.021, 0.019, 0.21, 12)
        : createBeveledBox(0.036, 0.038, 0.095, 0.006),
    ),
    mats.polymer,
  );
  if (archetype === 'marksman') {
    eOptic.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  }
  eOptic.position.set(0, 0.065, 0.02);

  const muzzleZ = archetype === 'marksman' ? 0.78 : 0.58;
  const muzzleFlash = new Mesh(trackGeo(createTiledBox(0.14, 0.14, 0.16)), mats.muzzleFlash);
  muzzleFlash.position.set(0, 0.015, muzzleZ + 0.06);
  muzzleFlash.visible = false;

  let sniperLaser: Mesh | null = null;
  if (archetype === 'marksman') {
    const laserGeo = trackGeo(new CylinderGeometry(0.004, 0.004, 34, 6));
    sniperLaser = new Mesh(laserGeo, mats.laserBeam);
    sniperLaser.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
    sniperLaser.position.set(0.02, 0.02, muzzleZ + 17);
    riflePivot.add(sniperLaser);
  }

  riflePivot.add(eStock, eReceiver, eHandguard, eRail, eBarrel, eMag, eOptic, muzzleFlash);
  chest.add(riflePivot);

  return {
    archetype,
    rootBone,
    pelvis,
    spine,
    chest,
    head,
    shoulderL,
    elbowL,
    shoulderR,
    elbowR,
    hipL,
    kneeL,
    footL,
    hipR,
    kneeR,
    footR,
    skeleton,
    chestMorph,
    locomotion: new ProceduralLocomotionSolver(),
    ikSolver: new TwoBoneIKSolver(),
    lookAt: new LookAtConstraint(0.85, 8.0, Math.PI * 0.42),
    riflePivot,
    muzzleFlash,
    sniperLaser,
    hitboxMeshes,
    flashTimer: 0,
    recoilKick: 0,
    staggerTimer: 0,
    deathProgress: 0,
    deathDirX: 0,
    deathDirZ: -1,
    dispose() {
      for (const g of geometries) g.dispose();
    },
  };
}

const tmpLocalFoot = new Vector3();
const tmpLocalPole = new Vector3();
const tmpWorldFootL = new Vector3();
const tmpWorldPoleL = new Vector3();
const tmpWorldFootR = new Vector3();
const tmpWorldPoleR = new Vector3();
const tmpDownAxis = new Vector3(0, -1, 0);
const tmpBendAxis = new Vector3(-1, 0, 0);

export function updateEnemySoldierAnimation(
  rig: SoldierRig,
  dt: number,
  worldX: number,
  baseY: number,
  worldZ: number,
  yaw: number,
  moveSpeed: number,
  aimTargetWorld: Vector3,
  alive: boolean,
  elapsed: number,
): void {
  rig.rootBone.position.set(worldX, baseY, worldZ);

  if (rig.flashTimer > 0) {
    rig.flashTimer = Math.max(0, rig.flashTimer - dt);
    if (rig.flashTimer === 0) {
      rig.muzzleFlash.visible = false;
    }
  }
  rig.recoilKick = Math.max(0, rig.recoilKick - dt * 10);
  rig.staggerTimer = Math.max(0, rig.staggerTimer - dt * 4.5);

  if (!alive) {
    rig.deathProgress = Math.min(1, rig.deathProgress + dt * 3.8);
    const t = 1 - Math.pow(1 - rig.deathProgress, 2);
    rig.muzzleFlash.visible = false;
    if (rig.sniperLaser) rig.sniperLaser.visible = false;
    rig.rootBone.rotation.setFromEuler(new Euler(-t * 1.48, yaw, t * 0.14));
    rig.pelvis.position.set(0, 0.94 - t * 0.72, 0);
    rig.shoulderL.rotation.setFromEuler(new Euler(-0.4 - t * 0.7, 0, -0.5 * t));
    rig.shoulderR.rotation.setFromEuler(new Euler(-0.4 - t * 0.8, 0, 0.6 * t));
    rig.hipL.rotation.setFromEuler(new Euler(-0.25 * t, 0, 0.15 * t));
    rig.kneeL.rotation.setFromEuler(new Euler(0.55 * t, 0, 0));
    rig.skeleton.update();
    return;
  }

  rig.rootBone.rotation.setFromEuler(new Euler(0, yaw, 0));

  const gait = rig.locomotion.update(dt, moveSpeed, 1.25, 0.22);
  const staggerX = -rig.staggerTimer * 0.34;
  rig.pelvis.position.set(gait.pelvisSwayX, 0.94 + gait.pelvisBobY, 0);
  rig.pelvis.rotation.setFromEuler(new Euler(gait.forwardLeanX * 0.3, gait.pelvisTwistY, 0));
  rig.chest.rotation.setFromEuler(
    new Euler(gait.forwardLeanX + staggerX, gait.chestTwistY * 0.5, 0),
  );

  const recoilPitch = -rig.recoilKick * 0.18;
  rig.shoulderR.rotation.setFromEuler(new Euler(-1.12 + recoilPitch, -0.12, 0.08));
  rig.elbowR.rotation.setFromEuler(new Euler(-0.52, 0, 0));
  rig.shoulderL.rotation.setFromEuler(new Euler(-1.1 + recoilPitch, 0.48, -0.18));
  rig.elbowL.rotation.setFromEuler(new Euler(-0.68, 0, 0));
  rig.riflePivot.position.set(0.17, 0.04, 0.28 - rig.recoilKick * 0.06);
  rig.riflePivot.rotation.setFromEuler(new Euler(recoilPitch * 0.8, 0, 0));

  rig.chestMorph.setWeight('breathe', 0.45 + 0.55 * Math.sin(elapsed * 2.4)).apply();

  rig.rootBone.updateWorldMatrix(true);
  const footSpreadZ = moveSpeed > 0.25 ? 0 : 0.14;
  tmpLocalFoot.set(-0.13, 0.08 + gait.leftFootOffset.y, gait.leftFootOffset.z + footSpreadZ);
  tmpWorldFootL.copy(tmpLocalFoot).applyMatrix4(rig.rootBone.worldMatrix);
  tmpLocalPole.set(-0.14, 0.52, 0.95);
  tmpWorldPoleL.copy(tmpLocalPole).applyMatrix4(rig.rootBone.worldMatrix);

  tmpLocalFoot.set(0.13, 0.08 + gait.rightFootOffset.y, gait.rightFootOffset.z - footSpreadZ);
  tmpWorldFootR.copy(tmpLocalFoot).applyMatrix4(rig.rootBone.worldMatrix);
  tmpLocalPole.set(0.14, 0.52, 0.95);
  tmpWorldPoleR.copy(tmpLocalPole).applyMatrix4(rig.rootBone.worldMatrix);

  rig.ikSolver.solve(rig.hipL, rig.kneeL, rig.footL, tmpWorldFootL, tmpWorldPoleL, tmpDownAxis, tmpBendAxis);
  rig.ikSolver.solve(rig.hipR, rig.kneeR, rig.footR, tmpWorldFootR, tmpWorldPoleR, tmpDownAxis, tmpBendAxis);

  rig.lookAt.update(rig.head, aimTargetWorld, dt);
  rig.skeleton.update();
}
