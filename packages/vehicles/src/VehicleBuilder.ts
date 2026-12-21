import { BoxGeometry, CylinderGeometry, createLatheProfileGeometry } from '@aether3d/geometry';
import { SpotLight } from '@aether3d/lighting';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Euler, clamp } from '@aether3d/math';
import { Mesh, SceneNode } from '@aether3d/scene';
import { createCarbonFiberPbrSet, createTireTreadPbrSet } from './PbrTextures.js';
import {
  BODY_STYLE_PARAMS,
  createBezierHoodPanelGeometry,
  createBezierRoofPanelGeometry,
  createBrakeCaliperGeometry,
  createSculptedCabinGeometry,
  createSculptedCarBodyGeometry,
} from './SculptedCarGeometry.js';
import type { VehicleCustomization, VehicleSpec } from './VehicleCatalog.js';
import type { VehicleControlInput, VehicleSimulationState } from './VehicleDynamics.js';

export interface AutomotiveArticulationState {
  doorOpenL?: number;
  doorOpenR?: number;
  hoodOpen?: number;
  trunkOpen?: number;
}

export interface DetailedVehicleRig {
  root: SceneNode;
  bodyPivot: SceneNode;
  leftDoorPivot: SceneNode;
  rightDoorPivot: SceneNode;
  hoodPivot: SceneNode;
  trunkPivot: SceneNode;
  engineBlock: Mesh;
  radiatorCore: Mesh;
  wheelPivots: [SceneNode, SceneNode, SceneNode, SceneNode];
  wheelMeshes: [Mesh, Mesh, Mesh, Mesh];
  steeringWheel: SceneNode;
  throttlePedal: Mesh;
  brakePedal: Mesh;
  wiperPivot: SceneNode;
  paintMaterial: MeshPhysicalMaterial;
  brakeLightMaterial: MeshPhysicalMaterial;
  headlightLeftMat: MeshPhysicalMaterial;
  headlightRightMat: MeshPhysicalMaterial;
  leftIndicatorMat: MeshPhysicalMaterial;
  rightIndicatorMat: MeshPhysicalMaterial;
  headlightBeam: SpotLight | null;
  dispose(): void;
}

export function buildDetailedVehicle(
  spec: VehicleSpec,
  customization: VehicleCustomization,
  withHeadlightBeam = true,
): DetailedVehicleRig {
  const root = new SceneNode();
  const bodyPivot = new SceneNode();
  root.add(bodyPivot);

  const isMatte = customization.paintFinish === 'matte';
  const isCarbon = customization.paintFinish === 'carbon';
  const isPearl = customization.paintFinish === 'pearl';

  const tireTreadPbr = createTireTreadPbrSet(64);
  const carbonPbr = createCarbonFiberPbrSet(64);

  const paintMaterial = new MeshPhysicalMaterial({
    color: isCarbon ? 0x1b1e24 : customization.paintHex,
    roughness: isMatte ? 0.65 : isCarbon ? 0.35 : 0.16,
    metalness: isMatte ? 0.25 : isPearl ? 0.85 : 0.72,
    clearcoat: isMatte ? 0.05 : 1.0,
    clearcoatRoughness: isPearl ? 0.04 : 0.08,
    ...(isCarbon
      ? {
          map: carbonPbr.albedo,
          normalMap: carbonPbr.normal,
          metallicRoughnessMap: carbonPbr.roughness,
        }
      : {}),
  });

  const trimMat = new MeshStandardMaterial({ color: 0x181c22, roughness: 0.55, metalness: 0.3 });
  const carbonMat = new MeshStandardMaterial({
    color: 0xffffff,
    map: carbonPbr.albedo,
    normalMap: carbonPbr.normal,
    metallicRoughnessMap: carbonPbr.roughness,
    roughness: 0.36,
    metalness: 0.45,
  });
  const engineMat = new MeshStandardMaterial({ color: 0x3b4252, roughness: 0.38, metalness: 0.84 });
  const suspensionMat = new MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.85 });
  const chromeMat = new MeshStandardMaterial({ color: 0xdce3ec, roughness: 0.14, metalness: 0.94 });
  const glassMat = new MeshStandardMaterial({
    color: 0x0e1a28,
    alphaMode: 'blend',
    opacity: 0.52,
    roughness: 0.08,
    metalness: 0.75,
  });
  const interiorMat = new MeshStandardMaterial({ color: 0x16191f, roughness: 0.82, metalness: 0.08 });
  const seatMat = new MeshStandardMaterial({ color: 0x262932, roughness: 0.78, metalness: 0.05 });

  const L = spec.lengthM;
  const W = spec.widthM;
  const H = spec.heightM;
  const rideY = spec.wheelRadiusM * 0.72;

  // Sculpted lofted automotive body with wheel-well cutouts & sloped hood
  const sculptedBodyGeo = createSculptedCarBodyGeometry(
    spec.id,
    L,
    W,
    H,
    spec.wheelbaseM,
    spec.wheelRadiusM,
  );
  const sculptedBody = new Mesh(sculptedBodyGeo, paintMaterial);
  sculptedBody.position.set(0, rideY, 0);
  sculptedBody.castShadow = true;
  sculptedBody.receiveShadow = true;

  // Carbon aero splitter, side skirts, and rear diffuser
  const frontSplitter = new Mesh(new BoxGeometry(W * 0.9, 0.06, 0.36), carbonMat);
  frontSplitter.position.set(0, rideY + 0.08, L * 0.45);
  frontSplitter.castShadow = true;

  const skirtL = new Mesh(new BoxGeometry(0.08, 0.08, spec.wheelbaseM * 0.65), carbonMat);
  skirtL.position.set(-W * 0.48, rideY + 0.1, 0);
  const skirtR = new Mesh(new BoxGeometry(0.08, 0.08, spec.wheelbaseM * 0.65), carbonMat);
  skirtR.position.set(W * 0.48, rideY + 0.1, 0);

  const rearDiffuser = new Mesh(new BoxGeometry(W * 0.78, 0.11, 0.22), carbonMat);
  rearDiffuser.position.set(0, rideY + 0.1, -L * 0.47);

  const frontGrille = new Mesh(new BoxGeometry(W * 0.52, H * 0.12, 0.08), chromeMat);
  frontGrille.position.set(0, rideY + H * 0.24, L * 0.485);

  // Exhaust tips
  const exhaustL = new Mesh(new CylinderGeometry(0.055, 0.055, 0.22, 10), chromeMat);
  exhaustL.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  exhaustL.position.set(-W * 0.26, rideY + 0.09, -L * 0.49);
  const exhaustR = new Mesh(new CylinderGeometry(0.055, 0.055, 0.22, 10), chromeMat);
  exhaustR.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  exhaustR.position.set(W * 0.26, rideY + 0.09, -L * 0.49);

  // Separate sculpted reflective glass greenhouse + curved Class-A Bezier roof cap
  const styleParams = BODY_STYLE_PARAMS[spec.id];
  const cabinGeo = createSculptedCabinGeometry(spec.id, L, W, H);
  const cabinGlass = new Mesh(cabinGeo, glassMat);
  cabinGlass.position.set(0, rideY, 0);
  cabinGlass.castShadow = true;

  const roofCap = new Mesh(createBezierRoofPanelGeometry(spec.id, L, W), paintMaterial);
  roofCap.position.set(0, rideY + H * 0.96, ((styleParams.cabinPeakRearZ + styleParams.cabinPeakFrontZ) * 0.5) * L);
  roofCap.castShadow = true;

  // Articulated Bezier hood, rear decklid, and exposed engine bay (under hoodPivot)
  const hoodPivot = new SceneNode();
  hoodPivot.position.set(0, rideY + H * styleParams.hoodY * 0.96, L * 0.19);
  const hoodPanel = new Mesh(createBezierHoodPanelGeometry(spec.id, L, W, H), paintMaterial);
  hoodPanel.position.set(0, 0.014, 0);
  hoodPanel.castShadow = true;
  hoodPanel.receiveShadow = true;
  hoodPivot.add(hoodPanel);

  const engineBlock = new Mesh(new BoxGeometry(W * 0.32, H * 0.19, L * 0.15), engineMat);
  engineBlock.position.set(0, rideY + H * 0.23, L * 0.31);
  engineBlock.castShadow = true;
  const valveCoverL = new Mesh(new BoxGeometry(0.09, 0.045, L * 0.13), chromeMat);
  valveCoverL.position.set(-W * 0.1, H * 0.1, 0);
  const valveCoverR = new Mesh(new BoxGeometry(0.09, 0.045, L * 0.13), chromeMat);
  valveCoverR.position.set(W * 0.1, H * 0.1, 0);
  const intakePlenum = new Mesh(new CylinderGeometry(0.055, 0.055, L * 0.14, 10), chromeMat);
  intakePlenum.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  intakePlenum.position.set(0, H * 0.12, 0);
  engineBlock.add(valveCoverL, valveCoverR, intakePlenum);

  const radiatorCore = new Mesh(new BoxGeometry(W * 0.42, H * 0.17, 0.05), chromeMat);
  radiatorCore.position.set(0, rideY + H * 0.22, L * 0.42);

  const trunkPivot = new SceneNode();
  trunkPivot.position.set(0, rideY + H * styleParams.rearDeck * 0.96, -L * 0.28);
  const trunkLid = new Mesh(new BoxGeometry(W * 0.66, 0.036, L * 0.17), paintMaterial);
  trunkLid.position.set(0, 0.012, -L * 0.085);
  trunkLid.castShadow = true;
  trunkPivot.add(trunkLid);

  // Recessed dark wheel-well inner arch liners + 4-corner suspension wishbones & coilovers
  const linerGeo = new CylinderGeometry(spec.wheelRadiusM * 1.18, spec.wheelRadiusM * 1.18, spec.wheelWidthM * 1.25, 14);
  const wishboneGeo = new BoxGeometry(spec.trackWidthM * 0.24, 0.028, 0.075);
  const springGeo = new CylinderGeometry(0.045, 0.045, spec.wheelRadiusM * 0.66, 10);
  const halfTrack = spec.trackWidthM * 0.5;
  const halfWb = spec.wheelbaseM * 0.5;
  for (const [lx, lz] of [
    [-halfTrack * 0.88, halfWb],
    [halfTrack * 0.88, halfWb],
    [-halfTrack * 0.88, -halfWb],
    [halfTrack * 0.88, -halfWb],
  ] as const) {
    const liner = new Mesh(linerGeo, trimMat);
    liner.position.set(lx, spec.wheelRadiusM * 1.05, lz);
    liner.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
    const wishbone = new Mesh(wishboneGeo, suspensionMat);
    wishbone.position.set(lx * 0.72, spec.wheelRadiusM * 0.86, lz);
    const coilSpring = new Mesh(springGeo, suspensionMat);
    coilSpring.position.set(lx * 0.78, spec.wheelRadiusM * 1.18, lz);
    coilSpring.setRotationFromEuler(new Euler(0, 0, lx < 0 ? -0.18 : 0.18));
    bodyPivot.add(liner, wishbone, coilSpring);
  }

  // Hinged left & right doors (handles & side mirrors travel with door pivot)
  const buildDoorAssembly = (side: -1 | 1): SceneNode => {
    const doorPivot = new SceneNode();
    doorPivot.position.set(side * W * 0.49, rideY + H * 0.34, L * 0.14);
    const doorSkin = new Mesh(new BoxGeometry(0.042, H * 0.24, L * 0.27), paintMaterial);
    doorSkin.position.set(0, 0, -L * 0.135);
    doorSkin.castShadow = true;
    const handle = new Mesh(new BoxGeometry(0.038, 0.032, 0.15), chromeMat);
    handle.position.set(side * 0.018, H * 0.19, -L * 0.19);
    const mirror = new Mesh(new BoxGeometry(0.2, 0.09, 0.13), paintMaterial);
    mirror.position.set(side * 0.075, H * 0.28, -0.03);
    doorPivot.add(doorSkin, handle, mirror);
    return doorPivot;
  };
  const leftDoorPivot = buildDoorAssembly(-1);
  const rightDoorPivot = buildDoorAssembly(1);

  bodyPivot.add(
    sculptedBody,
    cabinGlass,
    roofCap,
    hoodPivot,
    trunkPivot,
    engineBlock,
    radiatorCore,
    leftDoorPivot,
    rightDoorPivot,
    frontSplitter,
    skirtL,
    skirtR,
    rearDiffuser,
    frontGrille,
    exhaustL,
    exhaustR,
  );

  // Optional carbon rear spoiler
  if (spec.hasSpoiler || customization.spoilerTier > 0) {
    const wingW = customization.spoilerTier === 2 ? W * 0.96 : W * 0.84;
    const wingY = rideY + H * (customization.spoilerTier === 2 ? 0.52 : 0.4);
    const wing = new Mesh(new BoxGeometry(wingW, 0.07, 0.32), carbonMat);
    wing.position.set(0, wingY, -L * 0.44);
    wing.castShadow = true;
    bodyPivot.add(wing);
  }

  // Interior cockpit: dashboard, seats, steering wheel, gear shifter, pedals, wiper
  const dash = new Mesh(new BoxGeometry(W * 0.74, 0.22, 0.36), interiorMat);
  dash.position.set(0, rideY + H * 0.28, L * 0.12);
  const centerConsole = new Mesh(new BoxGeometry(0.24, 0.2, L * 0.38), interiorMat);
  centerConsole.position.set(0, rideY + H * 0.16, -L * 0.02);
  const gearStick = new Mesh(new CylinderGeometry(0.025, 0.03, 0.18, 8), chromeMat);
  gearStick.position.set(0, rideY + H * 0.28, L * 0.02);

  const seatL = new Mesh(new BoxGeometry(0.46, 0.56, 0.46), seatMat);
  seatL.position.set(-W * 0.21, rideY + H * 0.28, -L * 0.08);
  const seatR = new Mesh(new BoxGeometry(0.46, 0.56, 0.46), seatMat);
  seatR.position.set(W * 0.21, rideY + H * 0.28, -L * 0.08);

  const steeringWheel = new SceneNode();
  steeringWheel.position.set(-W * 0.21, rideY + H * 0.36, L * 0.04);
  const wheelRim = new Mesh(new CylinderGeometry(0.16, 0.16, 0.04, 16), trimMat);
  wheelRim.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  const wheelSpoke = new Mesh(new BoxGeometry(0.28, 0.035, 0.045), chromeMat);
  steeringWheel.add(wheelRim, wheelSpoke);

  const throttlePedal = new Mesh(new BoxGeometry(0.07, 0.14, 0.03), chromeMat);
  throttlePedal.position.set(-W * 0.15, rideY + 0.1, L * 0.16);
  const brakePedal = new Mesh(new BoxGeometry(0.09, 0.12, 0.03), trimMat);
  brakePedal.position.set(-W * 0.24, rideY + 0.11, L * 0.16);

  const wiperPivot = new SceneNode();
  wiperPivot.position.set(0, rideY + H * 0.36, L * 0.19);
  const wiperBlade = new Mesh(new BoxGeometry(W * 0.55, 0.025, 0.03), trimMat);
  wiperBlade.position.set(W * 0.12, 0, 0);
  wiperPivot.add(wiperBlade);

  bodyPivot.add(
    dash,
    centerConsole,
    gearStick,
    seatL,
    seatR,
    steeringWheel,
    throttlePedal,
    brakePedal,
    wiperPivot,
  );

  // Lights & Indicators
  const headlightLeftMat = new MeshPhysicalMaterial({ color: 0xfff8e6, emissive: 0xfff3d0, emissiveIntensity: 1.5 });
  const headlightRightMat = new MeshPhysicalMaterial({ color: 0xfff8e6, emissive: 0xfff3d0, emissiveIntensity: 1.5 });
  const hlL = new Mesh(new BoxGeometry(0.32, 0.12, 0.08), headlightLeftMat);
  hlL.position.set(-W * 0.34, rideY + 0.16, L * 0.475);
  const hlR = new Mesh(new BoxGeometry(0.32, 0.12, 0.08), headlightRightMat);
  hlR.position.set(W * 0.34, rideY + 0.16, L * 0.475);

  const brakeLightMaterial = new MeshPhysicalMaterial({ color: 0x991111, emissive: 0x550000, emissiveIntensity: 0.8 });
  const tailL = new Mesh(new BoxGeometry(0.36, 0.11, 0.07), brakeLightMaterial);
  tailL.position.set(-W * 0.33, rideY + 0.2, -L * 0.475);
  const tailR = new Mesh(new BoxGeometry(0.36, 0.11, 0.07), brakeLightMaterial);
  tailR.position.set(W * 0.33, rideY + 0.2, -L * 0.475);

  const leftIndicatorMat = new MeshPhysicalMaterial({ color: 0xffa01a, emissive: 0x000000, emissiveIntensity: 0 });
  const rightIndicatorMat = new MeshPhysicalMaterial({ color: 0xffa01a, emissive: 0x000000, emissiveIntensity: 0 });
  const indFL = new Mesh(new BoxGeometry(0.14, 0.08, 0.08), leftIndicatorMat);
  indFL.position.set(-W * 0.44, rideY + 0.14, L * 0.46);
  const indFR = new Mesh(new BoxGeometry(0.14, 0.08, 0.08), rightIndicatorMat);
  indFR.position.set(W * 0.44, rideY + 0.14, L * 0.46);

  bodyPivot.add(hlL, hlR, tailL, tailR, indFL, indFR);

  // 4 Multi-part Wheels (Hollow Lathe Rubber Tire + Open-Spoke Alloy Rim + Brake Disc + Painted Caliper)
  const rimRadius = spec.wheelRadiusM * 0.65;
  const halfW = spec.wheelWidthM * 0.5;
  const tireGeo = createLatheProfileGeometry(
    [
      { radius: rimRadius, y: -halfW * 0.88 },
      { radius: spec.wheelRadiusM * 0.94, y: -halfW },
      { radius: spec.wheelRadiusM, y: -halfW * 0.84 },
      { radius: spec.wheelRadiusM, y: halfW * 0.84 },
      { radius: spec.wheelRadiusM * 0.94, y: halfW },
      { radius: rimRadius, y: halfW * 0.88 },
    ],
    28,
  );
  const tireMat = new MeshStandardMaterial({
    color: 0xffffff,
    map: tireTreadPbr.albedo,
    normalMap: tireTreadPbr.normal,
    metallicRoughnessMap: tireTreadPbr.roughness,
    roughness: 0.88,
    metalness: 0.06,
  });
  const rimLipGeo = createLatheProfileGeometry(
    [
      { radius: rimRadius * 0.88, y: -halfW * 0.86 },
      { radius: rimRadius, y: -halfW * 0.86 },
      { radius: rimRadius, y: halfW * 0.86 },
      { radius: rimRadius * 0.88, y: halfW * 0.86 },
      { radius: rimRadius * 0.88, y: -halfW * 0.86 },
    ],
    24,
  );
  const discGeo = new CylinderGeometry(spec.wheelRadiusM * 0.52, spec.wheelRadiusM * 0.52, 0.035, 20);
  const discMat = new MeshStandardMaterial({ color: 0xc2c8d2, roughness: 0.28, metalness: 0.9 });
  const rimColor =
    customization.rimStyle === 'mesh_10' ? 0xd4af37 : customization.rimStyle === 'offroad_6' ? 0x2c3038 : 0xe2e8f0;
  const rimMat = new MeshStandardMaterial({ color: rimColor, roughness: 0.18, metalness: 0.92 });
  const spokeGeo = new BoxGeometry(rimRadius * 1.82, 0.036, 0.048);
  const hubGeo = new CylinderGeometry(spec.wheelRadiusM * 0.17, spec.wheelRadiusM * 0.17, spec.wheelWidthM * 0.45, 14);
  const caliperMat = new MeshStandardMaterial({ color: 0xe63946, roughness: 0.32, metalness: 0.45 });
  const caliperGeo = createBrakeCaliperGeometry(spec.wheelRadiusM);

  const halfTrackW = spec.trackWidthM * 0.5;
  const halfWheelbase = spec.wheelbaseM * 0.5;
  const wheelCoords: Array<[number, number, number]> = [
    [-halfTrackW, spec.wheelRadiusM, halfWheelbase],
    [halfTrackW, spec.wheelRadiusM, halfWheelbase],
    [-halfTrackW, spec.wheelRadiusM, -halfWheelbase],
    [halfTrackW, spec.wheelRadiusM, -halfWheelbase],
  ];

  const wheelPivots: SceneNode[] = [];
  const wheelMeshes: Mesh[] = [];

  for (const [wx, wy, wz] of wheelCoords) {
    const pivot = new SceneNode();
    pivot.position.set(wx, wy, wz);

    const tire = new Mesh(tireGeo, tireMat);
    tire.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));
    tire.castShadow = true;

    const rimLip = new Mesh(rimLipGeo, rimMat);
    tire.add(rimLip);

    const disc = new Mesh(discGeo, discMat);
    disc.position.set(wx < 0 ? -0.02 : 0.02, 0, 0);
    disc.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));

    const hub = new Mesh(hubGeo, rimMat);
    hub.position.set(wx < 0 ? -halfW * 0.48 : halfW * 0.48, 0, 0);
    hub.setRotationFromEuler(new Euler(0, 0, Math.PI / 2));

    const spokeCount = customization.rimStyle === 'mesh_10' ? 6 : 5;
    // tire rotates local +Y -> world -X (so +Y is outward on left wheels, -Y is outward on right wheels)
    const outerLocalY = wx < 0 ? 1 : -1;
    for (let s = 0; s < spokeCount; s++) {
      const spoke = new Mesh(spokeGeo, rimMat);
      spoke.position.set(0, outerLocalY * (halfW * 0.48), 0);
      spoke.setRotationFromEuler(new Euler(0, (s / spokeCount) * Math.PI, 0));
      tire.add(spoke);
    }

    const caliper = new Mesh(caliperGeo, caliperMat);
    caliper.position.set(wx < 0 ? -0.04 : 0.04, 0.06, -0.11);
    caliper.setRotationFromEuler(new Euler(0, Math.PI / 2, 0));

    pivot.add(tire, disc, hub, caliper);
    root.add(pivot);
    wheelPivots.push(pivot);
    wheelMeshes.push(tire);
  }

  let headlightBeam: SpotLight | null = null;
  if (withHeadlightBeam) {
    headlightBeam = new SpotLight(0xfff6dc, 18, 52, Math.PI / 4.2, 0.42);
    headlightBeam.position.set(0, rideY + 0.22, L * 0.48);
    root.add(headlightBeam);
  }

  return {
    root,
    bodyPivot,
    leftDoorPivot,
    rightDoorPivot,
    hoodPivot,
    trunkPivot,
    engineBlock,
    radiatorCore,
    wheelPivots: wheelPivots as [SceneNode, SceneNode, SceneNode, SceneNode],
    wheelMeshes: wheelMeshes as [Mesh, Mesh, Mesh, Mesh],
    steeringWheel,
    throttlePedal,
    brakePedal,
    wiperPivot,
    paintMaterial,
    brakeLightMaterial,
    headlightLeftMat,
    headlightRightMat,
    leftIndicatorMat,
    rightIndicatorMat,
    headlightBeam,
    dispose() {
      tireTreadPbr.dispose();
      carbonPbr.dispose();
      paintMaterial.dispose();
      trimMat.dispose();
      carbonMat.dispose();
      engineMat.dispose();
      suspensionMat.dispose();
      chromeMat.dispose();
      glassMat.dispose();
      interiorMat.dispose();
      seatMat.dispose();
      tireMat.dispose();
      rimMat.dispose();
      caliperMat.dispose();
      brakeLightMaterial.dispose();
      headlightLeftMat.dispose();
      headlightRightMat.dispose();
      leftIndicatorMat.dispose();
      rightIndicatorMat.dispose();
    },
  };
}

export function applyVehicleStateToRig(
  rig: DetailedVehicleRig,
  spec: VehicleSpec,
  sim: VehicleSimulationState,
  input: VehicleControlInput,
  elapsedSec: number,
  options: {
    headlightsOn: boolean;
    wipersOn: boolean;
    leftIndicator: boolean;
    rightIndicator: boolean;
    articulation?: AutomotiveArticulationState;
  },
): void {
  rig.root.position.set(sim.x, sim.y, sim.z);
  rig.root.setRotationFromEuler(new Euler(0, sim.yaw, 0));
  rig.bodyPivot.setRotationFromEuler(new Euler(sim.bodyPitchRad, 0, sim.bodyRollRad));

  // Hinged body panel articulation (doors, hood, trunk)
  const art = options.articulation;
  const doorOpenL = clamp(art?.doorOpenL ?? 0, 0, 1) * 1.05;
  const doorOpenR = clamp(art?.doorOpenR ?? 0, 0, 1) * 1.05;
  const hoodOpen = clamp(art?.hoodOpen ?? 0, 0, 1) * 0.78;
  const trunkOpen = clamp(art?.trunkOpen ?? 0, 0, 1) * 0.92;
  rig.leftDoorPivot.setRotationFromEuler(new Euler(0, doorOpenL, 0));
  rig.rightDoorPivot.setRotationFromEuler(new Euler(0, -doorOpenR, 0));
  rig.hoodPivot.setRotationFromEuler(new Euler(-hoodOpen, 0, 0));
  rig.trunkPivot.setRotationFromEuler(new Euler(trunkOpen, 0, 0));

  // Steering wheel & pedals
  rig.steeringWheel.setRotationFromEuler(new Euler(0, 0, -input.steer * 1.65));
  rig.throttlePedal.setRotationFromEuler(new Euler(input.throttle * 0.35, 0, 0));
  rig.brakePedal.setRotationFromEuler(new Euler(input.brake * 0.35, 0, 0));

  // Windshield wipers
  const wiperAngle = options.wipersOn ? Math.sin(elapsedSec * 5.2) * 0.65 - 0.3 : -0.9;
  rig.wiperPivot.setRotationFromEuler(new Euler(0, 0, wiperAngle));

  // 4-wheel suspension travel, steering & spin
  for (let i = 0; i < 4; i++) {
    const w = sim.wheels[i]!;
    const pivot = rig.wheelPivots[i]!;
    const suspOffset = (0.4 - w.compression) * spec.suspensionTravelM * 0.6;
    pivot.position.y = clamp(spec.wheelRadiusM + suspOffset, spec.wheelRadiusM * 0.72, spec.wheelRadiusM * 1.25);
    pivot.setRotationFromEuler(new Euler(0, w.steerRad, 0));
    rig.wheelMeshes[i]!.setRotationFromEuler(new Euler(w.spinRad, 0, Math.PI / 2));
  }

  // Brake lights
  const braking = input.brake > 0.1 || input.handbrake;
  rig.brakeLightMaterial.color.setHex(braking ? 0xff3333 : 0x881111);
  rig.brakeLightMaterial.emissive.setHex(braking ? 0xff2222 : 0x330000);
  rig.brakeLightMaterial.emissiveIntensity = braking ? 2.4 : 0.5;

  // Headlights & damage
  const leftOk = options.headlightsOn && !sim.damage.leftHeadlightBroken;
  const rightOk = options.headlightsOn && !sim.damage.rightHeadlightBroken;
  rig.headlightLeftMat.emissiveIntensity = leftOk ? 2.2 : 0;
  rig.headlightRightMat.emissiveIntensity = rightOk ? 2.2 : 0;
  if (rig.headlightBeam) {
    rig.headlightBeam.intensity = leftOk || rightOk ? (leftOk && rightOk ? 22 : 11) : 0;
    const fwdX = Math.sin(sim.yaw);
    const fwdZ = Math.cos(sim.yaw);
    rig.headlightBeam.lookAt({ x: sim.x + fwdX * 22, y: 0.2, z: sim.z + fwdZ * 22 } as never);
  }

  // Turn indicators
  const blink = Math.floor(elapsedSec * 2.4) % 2 === 0;
  rig.leftIndicatorMat.emissive.setHex(options.leftIndicator && blink ? 0xff9900 : 0x000000);
  rig.leftIndicatorMat.emissiveIntensity = options.leftIndicator && blink ? 2.2 : 0;
  rig.rightIndicatorMat.emissive.setHex(options.rightIndicator && blink ? 0xff9900 : 0x000000);
  rig.rightIndicatorMat.emissiveIntensity = options.rightIndicator && blink ? 2.2 : 0;
}
