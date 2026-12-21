import {
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Mesh,
  PointLight,
  Scene,
  SceneNode,
  Vector3,
  clamp,
  createExtrudedBevelGeometry,
  createLatheProfileGeometry,
  createPicatinnyRailGeometry,
  lerp,
} from '@aether3d/engine';
import {
  createBeveledBox,
  createTiledBox,
  preparePbrGeometry,
  type TacticalMaterialPalette,
} from './materials.js';
import { createFirearmAttachmentPodGeometry, createThreadedScrewGeometry } from '@aether3d/modeling';

export type WeaponId = 'carbine' | 'dmr';
export type FireMode = 'AUTO' | 'SEMI';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  slotLabel: string;
  damage: number;
  rpm: number;
  magSize: number;
  maxReserve: number;
  reloadSec: number;
  hipSpreadRad: number;
  adsSpreadRad: number;
  recoilPitchRad: number;
  recoilYawJitter: number;
  recoilKickZ: number;
  adsFov: number;
  sightAlignY: number;
  defaultFireMode: FireMode;
  allowAuto: boolean;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  carbine: {
    id: 'carbine',
    name: 'MK-18 MOD 1 CARBINE',
    slotLabel: '[1] MK-18 · 5.56 NATO',
    damage: 34,
    rpm: 740,
    magSize: 30,
    maxReserve: 180,
    reloadSec: 1.65,
    hipSpreadRad: 0.022,
    adsSpreadRad: 0.0022,
    recoilPitchRad: 0.024,
    recoilYawJitter: 0.011,
    recoilKickZ: 0.042,
    adsFov: 50,
    sightAlignY: -0.079,
    defaultFireMode: 'AUTO',
    allowAuto: true,
  },
  dmr: {
    id: 'dmr',
    name: 'M110A1 SASS MARKSMAN',
    slotLabel: '[2] M110 DMR · 7.62 NATO',
    damage: 68,
    rpm: 260,
    magSize: 15,
    maxReserve: 90,
    reloadSec: 1.95,
    hipSpreadRad: 0.036,
    adsSpreadRad: 0.0008,
    recoilPitchRad: 0.048,
    recoilYawJitter: 0.009,
    recoilKickZ: 0.068,
    adsFov: 34,
    sightAlignY: -0.082,
    defaultFireMode: 'SEMI',
    allowAuto: false,
  },
};

interface ShellCasing {
  mesh: Mesh;
  velocity: Vector3;
  spin: Vector3;
  life: number;
  active: boolean;
}

export interface RifleViewmodelRig {
  root: SceneNode;
  motionPivot: SceneNode;
  gunBodyPivot: SceneNode;
  carbineModel: SceneNode;
  dmrModel: SceneNode;
  boltCarrier: SceneNode;
  magPivot: SceneNode;
  leftArmPivot: SceneNode;
  muzzlePoint: SceneNode;
  muzzleFlashGroup: SceneNode;
  muzzleLight: PointLight;
  triggerFireEffect(weaponId: WeaponId): void;
  update(
    dt: number,
    state: {
      weaponId: WeaponId;
      adsBlend: number;
      moveSpeedRatio: number;
      sprinting: boolean;
      reloading: boolean;
      reloadProgress: number;
      equipBlend: number;
      emptyMag: boolean;
      lookDeltaX: number;
      lookDeltaY: number;
      elapsed: number;
      recoilOffsetZ: number;
      recoilRotX: number;
    },
  ): void;
  dispose(): void;
}

function buildDetailedCarbineOrDmr(
  variant: WeaponId,
  mats: TacticalMaterialPalette,
  trackGeo: <T extends BufferGeometry>(g: T) => T,
): {
  model: SceneNode;
  muzzleOffsetZ: number;
  boltTargetX: number;
  boltOffsetZ: number;
} {
  const isDmr = variant === 'dmr';
  const group = new SceneNode();

  // Collapsible tactical stock with beveled cheek rest & rubberized buttpad
  const stockGeo = trackGeo(
    preparePbrGeometry(
      createExtrudedBevelGeometry(
        [
          { x: 0.0, y: 0.022 },
          { x: 0.21, y: 0.024 },
          { x: 0.22, y: -0.095 },
          { x: 0.165, y: -0.098 },
          { x: 0.03, y: -0.026 },
        ],
        0.036,
        0.006,
      ),
    ),
  );
  const stock = new Mesh(stockGeo, mats.polymer);
  stock.setRotationFromEuler(new Euler(0, Math.PI / 2, 0));
  stock.position.set(0, -0.005, 0.095);
  stock.castShadow = false;

  const buttpad = new Mesh(trackGeo(createBeveledBox(0.038, 0.118, 0.016, 0.004)), mats.kevlarGlove);
  buttpad.position.set(0, -0.04, 0.308);
  buttpad.castShadow = false;

  const cheekRiser = new Mesh(
    trackGeo(createBeveledBox(0.042, 0.02, 0.125, 0.005)),
    isDmr ? mats.carbonRail : mats.polymer,
  );
  cheekRiser.position.set(0, 0.024, 0.21);

  const bufferTubeGeo = trackGeo(
    preparePbrGeometry(
      createLatheProfileGeometry(
        [
          { radius: 0.019, y: 0.0 },
          { radius: 0.019, y: 0.014 },
          { radius: 0.0165, y: 0.016 },
          { radius: 0.0165, y: 0.155 },
          { radius: 0.014, y: 0.16 },
        ],
        14,
      ),
    ),
  );
  const bufferTube = new Mesh(bufferTubeGeo, mats.gunmetal);
  bufferTube.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  bufferTube.position.set(0, 0.008, 0.08);

  // Machined forged upper & lower receiver with flared magwell collar & controls
  const upperReceiver = new Mesh(
    trackGeo(createBeveledBox(0.044, 0.046, 0.212, 0.005, 1, 1)),
    mats.gunmetal,
  );
  upperReceiver.position.set(0, 0.01, -0.015);
  const lowerReceiver = new Mesh(
    trackGeo(createBeveledBox(0.042, 0.042, 0.184, 0.005, 1, 1)),
    isDmr ? mats.gunTitanium : mats.gunmetal,
  );
  lowerReceiver.position.set(0, -0.022, -0.01);

  const magwellCollar = new Mesh(
    trackGeo(createBeveledBox(0.044, 0.02, 0.072, 0.004)),
    isDmr ? mats.gunTitanium : mats.gunmetal,
  );
  magwellCollar.position.set(0, -0.042, -0.074);

  const deflector = new Mesh(trackGeo(createBeveledBox(0.015, 0.021, 0.026, 0.003)), mats.gunmetal);
  deflector.setRotationFromEuler(new Euler(0, -0.25, 0));
  deflector.position.set(0.025, 0.012, 0.032);

  const forwardAssist = new Mesh(
    trackGeo(preparePbrGeometry(new CylinderGeometry(0.007, 0.009, 0.024, 10))),
    mats.gunTitanium,
  );
  forwardAssist.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  forwardAssist.position.set(0.022, 0.006, 0.056);

  const chargingHandle = new Mesh(trackGeo(createBeveledBox(0.04, 0.013, 0.024, 0.003)), mats.polymer);
  chargingHandle.position.set(0, 0.029, 0.088);

  const selectorLever = new Mesh(trackGeo(createBeveledBox(0.006, 0.008, 0.026, 0.0015)), mats.gunTitanium);
  selectorLever.setRotationFromEuler(new Euler(-0.35, 0, 0));
  selectorLever.position.set(-0.023, -0.018, 0.045);

  const dustCoverFlap = new Mesh(trackGeo(createBeveledBox(0.004, 0.016, 0.072, 0.001)), mats.gunmetal);
  dustCoverFlap.setRotationFromEuler(new Euler(0, 0, Math.PI * 0.44));
  dustCoverFlap.position.set(0.028, -0.004, -0.015);

  const qdSlingPlate = new Mesh(trackGeo(createBeveledBox(0.046, 0.026, 0.01, 0.002)), mats.gunTitanium);
  qdSlingPlate.position.set(0, 0.004, 0.086);

  // Extruded ergonomic pistol grip + sculpted backstrap + trigger assembly
  const gripGeo = trackGeo(
    preparePbrGeometry(
      createExtrudedBevelGeometry(
        [
          { x: -0.015, y: 0.0 },
          { x: 0.019, y: 0.0 },
          { x: 0.052, y: -0.098 },
          { x: 0.018, y: -0.104 },
        ],
        0.03,
        0.005,
      ),
    ),
  );
  const grip = new Mesh(gripGeo, mats.polymer);
  grip.setRotationFromEuler(new Euler(0, Math.PI / 2, 0));
  grip.position.set(0, -0.035, 0.058);

  const triggerGuard = new Mesh(trackGeo(createBeveledBox(0.012, 0.007, 0.054, 0.002)), mats.gunmetal);
  triggerGuard.position.set(0, -0.058, 0.02);
  const trigger = new Mesh(trackGeo(createBeveledBox(0.006, 0.022, 0.008, 0.0015)), mats.gunTitanium);
  trigger.setRotationFromEuler(new Euler(0.28, 0, 0));
  trigger.position.set(0, -0.045, 0.022);

  // Full-length MIL-STD-1913 machined Picatinny top rail with real cross-slots
  const railLength = isDmr ? 0.56 : 0.44;
  const topRail = new Mesh(
    trackGeo(
      createPicatinnyRailGeometry({
        length: railLength,
        width: 0.024,
        height: 0.011,
        slotCount: isDmr ? 26 : 20,
      }),
    ),
    mats.gunmetal,
  );
  topRail.position.set(0, 0.037, -railLength * 0.5 + 0.08);

  // Beveled ventilated M-LOK handguard with recessed cooling ribs + barrel nut collar
  const handguardLen = isDmr ? 0.34 : 0.24;
  const handguardZ = -0.12 - handguardLen * 0.5;
  const barrelNut = new Mesh(
    trackGeo(preparePbrGeometry(new CylinderGeometry(0.028, 0.028, 0.026, 16))),
    mats.gunTitanium,
  );
  barrelNut.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  barrelNut.position.set(0, 0.01, -0.118);

  const handguard = new Mesh(
    trackGeo(createBeveledBox(0.049, 0.053, handguardLen, 0.009, 2, 1)),
    isDmr ? mats.carbonRail : mats.polymer,
  );
  handguard.position.set(0, 0.008, handguardZ);

  const sideRailL = new Mesh(
    trackGeo(createPicatinnyRailGeometry({ length: handguardLen * 0.65, width: 0.016, height: 0.008, slotCount: 9 })),
    mats.gunmetal,
  );
  sideRailL.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
  sideRailL.position.set(-0.026, 0.008, handguardZ - 0.01);

  const railCoverR = new Mesh(trackGeo(createBeveledBox(0.007, 0.02, handguardLen * 0.55, 0.002)), mats.carbonRail);
  railCoverR.position.set(0.026, 0.008, handguardZ);

  const foregrip = new Mesh(trackGeo(createBeveledBox(0.029, 0.072, 0.034, 0.006)), mats.polymer);
  foregrip.setRotationFromEuler(new Euler(-0.22, 0, 0));
  foregrip.position.set(0, -0.045, handguardZ - 0.01);

  const frontSightTower = new Mesh(trackGeo(createBeveledBox(0.02, 0.018, 0.028, 0.003)), mats.gunmetal);
  frontSightTower.position.set(0, 0.042, handguardZ - handguardLen * 0.42);

  // PEQ-15 Tactical Laser Pod with shrouded optics, Picatinny clamp & emitter bezel (@aether3d/modeling)
  const peqBody = new Mesh(
    trackGeo(preparePbrGeometry(createFirearmAttachmentPodGeometry())),
    isDmr ? mats.polymer : mats.carbonRail,
  );
  peqBody.position.set(0.02, 0.026, handguardZ - handguardLen * 0.25);
  const railScrew = new Mesh(trackGeo(preparePbrGeometry(createThreadedScrewGeometry(0.0024, 0.012, 0.0025))), mats.gunTitanium);
  railScrew.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
  railScrew.position.set(0.016, 0.036, -0.02);
  const peqEmitter = new Mesh(
    trackGeo(preparePbrGeometry(new CylinderGeometry(0.006, 0.006, 0.012, 8))),
    mats.reticleGlow,
  );
  peqEmitter.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  peqEmitter.position.set(0.032, 0.026, handguardZ - handguardLen * 0.25 - 0.044);
  group.add(railScrew);

  // Precision lathe barrel + exposed gas block + ported muzzle brake / fluted suppressor
  const barrelLen = isDmr ? 0.42 : 0.25;
  const barrelProfile = isDmr
    ? [
        { radius: 0.014, y: 0.0 },
        { radius: 0.012, y: 0.14 },
        { radius: 0.0165, y: 0.145 },
        { radius: 0.0165, y: 0.168 },
        { radius: 0.01, y: 0.172 },
        { radius: 0.01, y: 0.265 },
        { radius: 0.022, y: 0.27 },
        { radius: 0.022, y: 0.34 },
        { radius: 0.024, y: 0.345 },
        { radius: 0.022, y: 0.352 },
        { radius: 0.022, y: barrelLen - 0.005 },
        { radius: 0.007, y: barrelLen },
      ]
    : [
        { radius: 0.014, y: 0.0 },
        { radius: 0.011, y: 0.12 },
        { radius: 0.0165, y: 0.125 },
        { radius: 0.0165, y: 0.145 },
        { radius: 0.0095, y: 0.15 },
        { radius: 0.0095, y: 0.195 },
        { radius: 0.0145, y: 0.2 },
        { radius: 0.012, y: 0.214 },
        { radius: 0.0145, y: 0.222 },
        { radius: 0.012, y: 0.236 },
        { radius: 0.0135, y: 0.246 },
        { radius: 0.0065, y: barrelLen },
      ];
  const barrelGeo = trackGeo(preparePbrGeometry(createLatheProfileGeometry(barrelProfile, 18)));
  const barrel = new Mesh(barrelGeo, isDmr ? mats.gunmetal : mats.gunTitanium);
  barrel.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  barrel.position.set(0, 0.011, handguardZ - handguardLen * 0.5 + 0.02);
  const muzzleOffsetZ = handguardZ - handguardLen * 0.5 + 0.02 - barrelLen;

  // Optics: Chamfered Holographic Sight (Carbine) vs Turreted 1-6x LPVO (DMR)
  const opticGroup = new SceneNode();
  if (!isDmr) {
    opticGroup.position.set(0, 0.068, -0.02);
    const baseMount = new Mesh(trackGeo(createBeveledBox(0.038, 0.017, 0.09, 0.003)), mats.gunmetal);
    baseMount.position.set(0, -0.018, 0);
    const wallL = new Mesh(trackGeo(createBeveledBox(0.0065, 0.043, 0.058, 0.002)), mats.gunmetal);
    wallL.position.set(-0.019, 0.01, 0);
    const wallR = new Mesh(trackGeo(createBeveledBox(0.0065, 0.043, 0.058, 0.002)), mats.gunmetal);
    wallR.position.set(0.019, 0.01, 0);
    const hoodTop = new Mesh(trackGeo(createBeveledBox(0.045, 0.007, 0.06, 0.002)), mats.gunmetal);
    hoodTop.position.set(0, 0.033, 0);
    const hoodBevelCap = new Mesh(trackGeo(createBeveledBox(0.048, 0.009, 0.018, 0.002)), mats.polymer);
    hoodBevelCap.position.set(0, 0.034, -0.022);
    const glass = new Mesh(trackGeo(createTiledBox(0.032, 0.034, 0.003)), mats.opticLens);
    glass.position.set(0, 0.011, 0);
    // Glowing 1-MOA red reticle dot + 65-MOA outer holographic ring tick hairlines centered at total Y = 0.079
    const reticleDot = new Mesh(
      trackGeo(preparePbrGeometry(new CylinderGeometry(0.0011, 0.0011, 0.002, 8))),
      mats.reticleGlow,
    );
    reticleDot.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
    reticleDot.position.set(0, 0.011, 0.001);
    const tickGeoH = trackGeo(createTiledBox(0.0045, 0.0007, 0.0015));
    const tickGeoV = trackGeo(createTiledBox(0.0007, 0.0045, 0.0015));
    const tickL = new Mesh(tickGeoH, mats.reticleGlow);
    tickL.position.set(-0.0065, 0.011, 0.001);
    const tickR = new Mesh(tickGeoH, mats.reticleGlow);
    tickR.position.set(0.0065, 0.011, 0.001);
    const tickT = new Mesh(tickGeoV, mats.reticleGlow);
    tickT.position.set(0, 0.0175, 0.001);
    const tickB = new Mesh(tickGeoV, mats.reticleGlow);
    tickB.position.set(0, 0.0045, 0.001);
    opticGroup.add(baseMount, wallL, wallR, hoodTop, hoodBevelCap, glass, reticleDot, tickL, tickR, tickT, tickB);
  } else {
    opticGroup.position.set(0, 0.072, -0.04);
    const ringF = new Mesh(trackGeo(createBeveledBox(0.036, 0.028, 0.02, 0.004)), mats.gunmetal);
    ringF.position.set(0, -0.016, -0.055);
    const ringR = new Mesh(trackGeo(createBeveledBox(0.036, 0.028, 0.02, 0.004)), mats.gunmetal);
    ringR.position.set(0, -0.016, 0.045);
    const scopeTubeGeo = trackGeo(
      preparePbrGeometry(
        createLatheProfileGeometry(
          [
            { radius: 0.021, y: 0.0 },
            { radius: 0.021, y: 0.05 },
            { radius: 0.0155, y: 0.07 },
            { radius: 0.0155, y: 0.16 },
            { radius: 0.0245, y: 0.185 },
            { radius: 0.0245, y: 0.24 },
            { radius: 0.02, y: 0.24 },
          ],
          20,
        ),
      ),
    );
    const scopeTube = new Mesh(scopeTubeGeo, mats.polymer);
    scopeTube.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
    scopeTube.position.set(0, 0.01, 0.1);
    const elevTurret = new Mesh(
      trackGeo(preparePbrGeometry(new CylinderGeometry(0.011, 0.012, 0.016, 12))),
      mats.gunTitanium,
    );
    elevTurret.position.set(0, 0.028, -0.005);
    const windTurret = new Mesh(
      trackGeo(preparePbrGeometry(new CylinderGeometry(0.01, 0.011, 0.014, 12))),
      mats.gunTitanium,
    );
    windTurret.setRotationFromEuler(new Euler(0, 0, -Math.PI / 2));
    windTurret.position.set(0.022, 0.01, -0.005);
    const throwLever = new Mesh(trackGeo(createBeveledBox(0.006, 0.022, 0.008, 0.0015)), mats.gunmetal);
    throwLever.position.set(-0.018, 0.022, 0.036);
    const lens = new Mesh(
      trackGeo(preparePbrGeometry(new CylinderGeometry(0.019, 0.019, 0.003, 16))),
      mats.opticLens,
    );
    lens.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
    lens.position.set(0, 0.01, -0.01);
    const reticleDot = new Mesh(
      trackGeo(preparePbrGeometry(new CylinderGeometry(0.0011, 0.0011, 0.002, 8))),
      mats.visorAmber,
    );
    reticleDot.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
    reticleDot.position.set(0, 0.01, -0.008);
    const crossH = new Mesh(trackGeo(createTiledBox(0.022, 0.0005, 0.0015)), mats.visorAmber);
    crossH.position.set(0, 0.01, -0.008);
    const crossV = new Mesh(trackGeo(createTiledBox(0.0005, 0.022, 0.0015)), mats.visorAmber);
    crossV.position.set(0, 0.01, -0.008);
    opticGroup.add(ringF, ringR, scopeTube, elevTurret, windTurret, throwLever, lens, reticleDot, crossH, crossV);
  }

  // First-person Right Firing Arm, Tapered Wrist Cuff & Knuckle-Armored Kevlar Glove
  const armRightPivot = new SceneNode();
  const rightSleeveGeo = trackGeo(
    preparePbrGeometry(
      createLatheProfileGeometry(
        [
          { radius: 0.001, y: -0.14 },
          { radius: 0.034, y: -0.14 },
          { radius: 0.038, y: -0.1 },
          { radius: 0.044, y: 0.0 },
          { radius: 0.049, y: 0.14 },
          { radius: 0.001, y: 0.14 },
        ],
        14,
      ),
    ),
  );
  const rightSleeve = new Mesh(rightSleeveGeo, mats.sleeveFabric);
  rightSleeve.setRotationFromEuler(new Euler(-Math.PI * 0.42, -0.22, 0.24));
  rightSleeve.position.set(0.072, -0.14, 0.18);

  const rightCuff = new Mesh(trackGeo(createBeveledBox(0.056, 0.058, 0.032, 0.006)), mats.polymer);
  rightCuff.setRotationFromEuler(new Euler(0.24, -0.18, 0));
  rightCuff.position.set(0.028, -0.088, 0.1);

  const rightGlove = new Mesh(trackGeo(createBeveledBox(0.044, 0.052, 0.072, 0.009)), mats.kevlarGlove);
  rightGlove.setRotationFromEuler(new Euler(0.26, 0, 0));
  rightGlove.position.set(0.012, -0.072, 0.068);

  const rightKnucklePad = new Mesh(trackGeo(createBeveledBox(0.036, 0.016, 0.042, 0.004)), mats.carbonRail);
  rightKnucklePad.setRotationFromEuler(new Euler(0.26, 0, 0));
  rightKnucklePad.position.set(0.029, -0.064, 0.062);

  const triggerFinger = new Mesh(trackGeo(createBeveledBox(0.013, 0.014, 0.04, 0.003)), mats.kevlarGlove);
  triggerFinger.position.set(0.016, -0.048, 0.03);
  armRightPivot.add(rightSleeve, rightCuff, rightGlove, rightKnucklePad, triggerFinger);

  group.add(
    stock,
    buttpad,
    cheekRiser,
    bufferTube,
    upperReceiver,
    lowerReceiver,
    magwellCollar,
    deflector,
    forwardAssist,
    chargingHandle,
    selectorLever,
    dustCoverFlap,
    qdSlingPlate,
    grip,
    triggerGuard,
    trigger,
    topRail,
    barrelNut,
    handguard,
    sideRailL,
    railCoverR,
    foregrip,
    frontSightTower,
    peqBody,
    peqEmitter,
    barrel,
    opticGroup,
    armRightPivot,
  );

  return {
    model: group,
    muzzleOffsetZ,
    boltTargetX: 0.023,
    boltOffsetZ: -0.015,
  };
}

export function buildTacticalWeaponViewmodel(
  scene: Scene,
  mats: TacticalMaterialPalette,
): RifleViewmodelRig {
  const disposables: BufferGeometry[] = [];
  const trackGeo = <T extends BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  const root = new SceneNode();
  const motionPivot = new SceneNode();
  const gunBodyPivot = new SceneNode();
  root.add(motionPivot);
  motionPivot.add(gunBodyPivot);

  const carbine = buildDetailedCarbineOrDmr('carbine', mats, trackGeo);
  const dmr = buildDetailedCarbineOrDmr('dmr', mats, trackGeo);
  dmr.model.visible = false;
  gunBodyPivot.add(carbine.model, dmr.model);

  // Shared reciprocating steel bolt carrier + internal chambered brass round glint
  const boltCarrier = new SceneNode();
  boltCarrier.position.set(0.021, 0.012, -0.015);
  const boltMesh = new Mesh(trackGeo(createBeveledBox(0.009, 0.016, 0.064, 0.002)), mats.gunTitanium);
  boltCarrier.add(boltMesh);
  const chamberRound = new Mesh(
    trackGeo(preparePbrGeometry(new CylinderGeometry(0.0046, 0.005, 0.036, 10))),
    mats.brass,
  );
  chamberRound.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  chamberRound.position.set(0.016, 0.008, -0.02);
  gunBodyPivot.add(chamberRound, boltCarrier);

  // Shared curved detachable magazine with ribbed PMAG sleeve & base pull loop
  const magPivot = new SceneNode();
  magPivot.position.set(0, -0.045, -0.075);
  const magUpper = new Mesh(trackGeo(createBeveledBox(0.028, 0.078, 0.056, 0.004)), mats.carbonRail);
  magUpper.position.set(0, -0.032, 0);
  const magLower = new Mesh(trackGeo(createBeveledBox(0.028, 0.072, 0.056, 0.004)), mats.polymer);
  magLower.setRotationFromEuler(new Euler(-0.18, 0, 0));
  magLower.position.set(0, -0.095, -0.009);
  const magFloorplate = new Mesh(trackGeo(createBeveledBox(0.031, 0.012, 0.06, 0.003)), mats.kevlarGlove);
  magFloorplate.setRotationFromEuler(new Euler(-0.18, 0, 0));
  magFloorplate.position.set(0, -0.132, -0.016);
  magPivot.add(magUpper, magLower, magFloorplate);
  gunBodyPivot.add(magPivot);

  // Support left forearm + contoured Kevlar gloved fingers cradling M-LOK handguard
  const leftArmPivot = new SceneNode();
  const leftSleeveGeo = trackGeo(
    preparePbrGeometry(
      createLatheProfileGeometry(
        [
          { radius: 0.001, y: -0.17 },
          { radius: 0.034, y: -0.17 },
          { radius: 0.039, y: -0.06 },
          { radius: 0.044, y: 0.06 },
          { radius: 0.048, y: 0.17 },
          { radius: 0.001, y: 0.17 },
        ],
        14,
      ),
    ),
  );
  const leftSleeve = new Mesh(leftSleeveGeo, mats.sleeveFabric);
  leftSleeve.setRotationFromEuler(new Euler(Math.PI * 0.35, 0.42, -0.58));
  leftSleeve.position.set(-0.145, -0.145, -0.06);

  const leftCuff = new Mesh(trackGeo(createBeveledBox(0.054, 0.054, 0.032, 0.006)), mats.polymer);
  leftCuff.setRotationFromEuler(new Euler(0.28, 0.35, -0.35));
  leftCuff.position.set(-0.048, -0.045, -0.178);

  const wristWatchCase = new Mesh(trackGeo(createBeveledBox(0.022, 0.012, 0.028, 0.003)), mats.gunTitanium);
  wristWatchCase.setRotationFromEuler(new Euler(0.28, 0.35, -0.35));
  wristWatchCase.position.set(-0.062, -0.022, -0.175);
  const wristWatchFace = new Mesh(trackGeo(createTiledBox(0.016, 0.004, 0.02)), mats.opticLens);
  wristWatchFace.setRotationFromEuler(new Euler(0.28, 0.35, -0.35));
  wristWatchFace.position.set(-0.062, -0.017, -0.175);

  const leftGlove = new Mesh(trackGeo(createBeveledBox(0.054, 0.042, 0.084, 0.008)), mats.kevlarGlove);
  leftGlove.position.set(-0.018, -0.026, -0.22);

  const leftKnuckle = new Mesh(trackGeo(createBeveledBox(0.022, 0.018, 0.056, 0.004)), mats.carbonRail);
  leftKnuckle.position.set(0.012, -0.022, -0.224);

  const leftThumb = new Mesh(trackGeo(createBeveledBox(0.028, 0.015, 0.036, 0.004)), mats.kevlarGlove);
  leftThumb.position.set(-0.022, 0.014, -0.21);

  leftArmPivot.add(leftSleeve, leftCuff, wristWatchCase, wristWatchFace, leftGlove, leftKnuckle, leftThumb);
  gunBodyPivot.add(leftArmPivot);

  // Muzzle attachment node + 3-petal glowing flash + transient light
  const muzzlePoint = new SceneNode();
  muzzlePoint.position.set(0, 0.011, carbine.muzzleOffsetZ);
  gunBodyPivot.add(muzzlePoint);

  const muzzleFlashGroup = new SceneNode();
  muzzleFlashGroup.visible = false;
  const flashPetalA = new Mesh(trackGeo(createTiledBox(0.014, 0.14, 0.09)), mats.muzzleFlash);
  const flashPetalB = new Mesh(trackGeo(createTiledBox(0.14, 0.014, 0.09)), mats.muzzleFlash);
  const flashCore = new Mesh(
    trackGeo(preparePbrGeometry(new CylinderGeometry(0.018, 0.004, 0.16, 8))),
    mats.muzzleFlash,
  );
  flashCore.setRotationFromEuler(new Euler(-Math.PI / 2, 0, 0));
  flashCore.position.set(0, 0, -0.06);
  muzzleFlashGroup.add(flashPetalA, flashPetalB, flashCore);
  muzzlePoint.add(muzzleFlashGroup);

  const muzzleLight = new PointLight(0xffb454, 0, 12);
  muzzleLight.visible = false;
  muzzlePoint.add(muzzleLight);

  // Pool of ejecting 3D brass shell casings added directly to world scene
  const casingGeo = trackGeo(preparePbrGeometry(new CylinderGeometry(0.0055, 0.0055, 0.036, 8)));
  const casings: ShellCasing[] = Array.from({ length: 14 }, () => {
    const mesh = new Mesh(casingGeo, mats.brass);
    mesh.visible = false;
    scene.add(mesh);
    return {
      mesh,
      velocity: new Vector3(),
      spin: new Vector3(),
      life: 0,
      active: false,
    };
  });
  let casingCursor = 0;

  let flashTimer = 0;
  let boltKick = 0;
  let swayLagX = 0;
  let swayLagY = 0;
  const tmpMuzzleWorld = new Vector3();

  return {
    root,
    motionPivot,
    gunBodyPivot,
    carbineModel: carbine.model,
    dmrModel: dmr.model,
    boltCarrier,
    magPivot,
    leftArmPivot,
    muzzlePoint,
    muzzleFlashGroup,
    muzzleLight,

    triggerFireEffect(weaponId) {
      flashTimer = 0.05;
      boltKick = 1;
      muzzleFlashGroup.visible = true;
      muzzleFlashGroup.setRotationFromEuler(new Euler(0, 0, Math.random() * Math.PI * 2));
      const scale = weaponId === 'dmr' ? 1.25 : 0.9 + Math.random() * 0.3;
      muzzleFlashGroup.scale.set(scale, scale, scale);
      muzzleLight.visible = true;
      muzzleLight.intensity = weaponId === 'dmr' ? 8.5 : 6.0;

      gunBodyPivot.updateWorldMatrix(true);
      const c = casings[casingCursor]!;
      casingCursor = (casingCursor + 1) % casings.length;
      const e = boltCarrier.worldMatrix.elements;
      tmpMuzzleWorld.set(e[12]!, e[13]!, e[14]!);
      c.mesh.position.copy(tmpMuzzleWorld);
      c.mesh.visible = true;
      c.active = true;
      c.life = 1.3;
      const rightDir = new Vector3(e[0]!, e[1]!, e[2]!).normalize();
      const upDir = new Vector3(e[4]!, e[5]!, e[6]!).normalize();
      const backDir = new Vector3(e[8]!, e[9]!, e[10]!).normalize();
      const rightSpd = 2.4 + Math.random() * 1.1;
      const upSpd = 1.8 + Math.random() * 0.8;
      const backSpd = 0.35 + Math.random() * 0.4;
      c.velocity.set(
        rightDir.x * rightSpd + upDir.x * upSpd + backDir.x * backSpd,
        rightDir.y * rightSpd + upDir.y * upSpd + backDir.y * backSpd,
        rightDir.z * rightSpd + upDir.z * upSpd + backDir.z * backSpd,
      );
      c.spin.set(16 + Math.random() * 14, 18 + Math.random() * 12, 22);
    },

    update(dt, st) {
      carbine.model.visible = st.weaponId === 'carbine';
      dmr.model.visible = st.weaponId === 'dmr';
      muzzlePoint.position.z = st.weaponId === 'dmr' ? dmr.muzzleOffsetZ : carbine.muzzleOffsetZ;

      const spec = WEAPON_SPECS[st.weaponId];

      if (flashTimer > 0) {
        flashTimer = Math.max(0, flashTimer - dt);
        if (flashTimer === 0) {
          muzzleFlashGroup.visible = false;
          muzzleLight.visible = false;
          muzzleLight.intensity = 0;
        }
      }

      boltKick = Math.max(0, boltKick - dt * 16);
      const activeBoltPull = st.emptyMag && !st.reloading ? 0.048 : boltKick * 0.052;
      boltCarrier.position.z = -0.015 + activeBoltPull;

      for (const c of casings) {
        if (!c.active) continue;
        c.life -= dt;
        if (c.life <= 0) {
          c.active = false;
          c.mesh.visible = false;
          continue;
        }
        c.velocity.y -= 13.5 * dt;
        c.mesh.position.x += c.velocity.x * dt;
        c.mesh.position.y += c.velocity.y * dt;
        c.mesh.position.z += c.velocity.z * dt;
        if (c.mesh.position.y < 0.015) {
          c.mesh.position.y = 0.015;
          c.velocity.y = Math.abs(c.velocity.y) * 0.38;
          c.velocity.x *= 0.65;
          c.velocity.z *= 0.65;
        }
        c.mesh.setRotationFromEuler(
          new Euler(c.life * c.spin.x, c.life * c.spin.y, c.life * c.spin.z),
        );
      }

      const targetLagX = clamp(-st.lookDeltaX * 0.0022, -0.032, 0.032) * (1 - st.adsBlend * 0.72);
      const targetLagY = clamp(-st.lookDeltaY * 0.0022, -0.028, 0.028) * (1 - st.adsBlend * 0.72);
      swayLagX = lerp(swayLagX, targetLagX, Math.min(1, dt * 14));
      swayLagY = lerp(swayLagY, targetLagY, Math.min(1, dt * 14));

      const hipPosX = 0.21;
      const hipPosY = -0.195;
      const hipPosZ = -0.34;
      const adsPosX = 0.0;
      const adsPosY = spec.sightAlignY;
      const adsPosZ = st.weaponId === 'dmr' ? -0.25 : -0.28;

      const ads = st.adsBlend;
      const baseX = lerp(hipPosX, adsPosX, ads);
      const baseY = lerp(hipPosY, adsPosY, ads);
      const baseZ = lerp(hipPosZ, adsPosZ, ads);

      const bobAmp = st.moveSpeedRatio * (st.sprinting ? 0.018 : 0.009) * (1 - ads * 0.85);
      const bobFreq = st.sprinting ? 11.5 : 8.2;
      const bobX = Math.cos(st.elapsed * bobFreq * 0.5) * bobAmp;
      const bobY = Math.abs(Math.sin(st.elapsed * bobFreq)) * bobAmp * 1.15;
      const breatheY = Math.sin(st.elapsed * 2.1) * 0.0022 * (1 - ads * 0.6);

      const sprintBlend = st.sprinting ? 1 - ads : 0;
      const equipDropY = (1 - st.equipBlend) * -0.22;

      motionPivot.position.set(
        baseX + bobX + swayLagX - sprintBlend * 0.05,
        baseY - bobY + breatheY + swayLagY + equipDropY - sprintBlend * 0.03,
        baseZ + st.recoilOffsetZ,
      );

      let reloadRoll = 0;
      let reloadPitch = 0;
      let magOffsetY = 0;
      let magVisible = true;
      let leftHandDropY = 0;

      if (st.reloading) {
        const p = clamp(st.reloadProgress, 0, 1);
        const phaseCant = Math.sin(Math.min(1, p * 4) * Math.PI * 0.5) * (1 - Math.max(0, (p - 0.82) / 0.18));
        reloadRoll = phaseCant * -0.38;
        reloadPitch = phaseCant * 0.22;
        if (p < 0.34) {
          const dropT = p / 0.34;
          magOffsetY = -dropT * 0.22;
          leftHandDropY = -dropT * 0.15;
        } else if (p < 0.72) {
          const insertT = (p - 0.34) / 0.38;
          magOffsetY = -(1 - insertT) * 0.22;
          leftHandDropY = -(1 - insertT) * 0.15;
        } else {
          const slapT = Math.sin(((p - 0.72) / 0.28) * Math.PI);
          boltCarrier.position.z = -0.015 + slapT * 0.045;
          leftHandDropY = -slapT * 0.06;
        }
        magVisible = !(p > 0.3 && p < 0.38);
      }

      magPivot.visible = magVisible;
      magPivot.position.y = -0.045 + magOffsetY;
      leftArmPivot.position.set(leftHandDropY * 0.35, leftHandDropY, -leftHandDropY * 0.2);

      const hipYaw = lerp(0.032, 0.0, ads) + sprintBlend * 0.42;
      const hipPitch = st.recoilRotX + sprintBlend * -0.18 + reloadPitch;
      const hipRoll = swayLagX * -2.6 + sprintBlend * 0.26 + reloadRoll;
      gunBodyPivot.setRotationFromEuler(new Euler(hipPitch, hipYaw, hipRoll));
    },

    dispose() {
      for (const g of disposables) g.dispose();
    },
  };
}
