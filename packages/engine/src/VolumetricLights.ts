import { BoxGeometry, CylinderGeometry, SphereGeometry } from '@aether3d/geometry';
import { PointLight, SpotLight } from '@aether3d/lighting';
import { MeshPhysicalMaterial, MeshStandardMaterial } from '@aether3d/materials';
import { Color, Euler, Vector3 } from '@aether3d/math';
import { Group, Mesh } from '@aether3d/scene';

export interface StreetLampRigOptions {
  readonly position?: readonly [number, number, number];
  readonly height?: number;
  readonly color?: number;
  readonly intensity?: number;
  readonly range?: number;
  readonly angle?: number;
  readonly yaw?: number;
}

export interface StreetLampRigHandle {
  readonly root: Group;
  readonly spotLight: SpotLight;
}

/**
 * Reusable engine prefab for urban streetlamps with emissive luminaire housing and volumetric SpotLight cone.
 */
export function createStreetLampRig(options: StreetLampRigOptions = {}): StreetLampRigHandle {
  const height = Math.max(2.5, options.height ?? 6.2);
  const colorHex = options.color ?? 0xffb35c;
  const root = new Group();
  if (options.position) root.position.set(options.position[0], options.position[1], options.position[2]);
  if (options.yaw !== undefined) root.setRotationFromEuler(new Euler(0, options.yaw, 0));

  const poleMat = new MeshStandardMaterial({ color: 0x353b44, metalness: 0.8, roughness: 0.42 });
  const bulbMat = new MeshPhysicalMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 3.2,
    roughness: 0.2,
  });

  const pole = new Mesh(new CylinderGeometry(0.11, 0.16, height, 8), poleMat);
  pole.position.set(0, height * 0.5, 0);
  pole.castShadow = true;

  const arm = new Mesh(new BoxGeometry(0.14, 0.14, 1.35), poleMat);
  arm.position.set(0, height - 0.1, 0.55);

  const lamp = new Mesh(new BoxGeometry(0.38, 0.14, 0.54), bulbMat);
  lamp.position.set(0, height - 0.2, 1.05);

  const spotLight = new SpotLight(
    colorHex,
    options.intensity ?? 18,
    options.range ?? 26,
    options.angle ?? Math.PI * 0.32,
    0.58,
  );
  spotLight.position.set(0, height - 0.25, 1.08);
  spotLight.lookAt(new Vector3(0, 0, 1.8));

  root.add(pole, arm, lamp, spotLight);
  return { root, spotLight };
}

export interface VehicleLightRigOptions {
  readonly colorHex?: number;
  readonly headlightIntensity?: number;
  readonly headlightRange?: number;
  readonly includeTaillight?: boolean;
}

export interface VehicleLightRigHandle {
  readonly root: Group;
  readonly leftHeadlight: SpotLight;
  readonly rightHeadlight: SpotLight;
  readonly taillightGlow: PointLight | null;
}

/**
 * Reusable engine rig assembling dual forward volumetric headlight cones, glowing lens meshes,
 * and an optional crimson taillight glow for vehicles moving through atmospheric fog.
 */
export function createVehicleLightRig(options: VehicleLightRigOptions = {}): VehicleLightRigHandle {
  const root = new Group();
  const colorHex = options.colorHex ?? 0xfff0d4;
  const intensity = options.headlightIntensity ?? 26;
  const range = options.headlightRange ?? 38;

  const lensMat = new MeshPhysicalMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 4.0,
    roughness: 0.15,
  });
  const brakeMat = new MeshPhysicalMaterial({
    color: 0xff2b2b,
    emissive: 0xff1e1e,
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });

  const lensGeo = new CylinderGeometry(0.14, 0.14, 0.08, 12);
  const leftLens = new Mesh(lensGeo, lensMat);
  leftLens.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  leftLens.position.set(-0.78, 0.68, 2.05);
  const rightLens = new Mesh(lensGeo, lensMat);
  rightLens.setRotationFromEuler(new Euler(Math.PI / 2, 0, 0));
  rightLens.position.set(0.78, 0.68, 2.05);

  const leftHeadlight = new SpotLight(colorHex, intensity, range, Math.PI * 0.2, 0.52);
  leftHeadlight.position.set(-0.78, 0.72, 2.1);
  leftHeadlight.lookAt(new Vector3(-0.75, 0.25, 22));

  const rightHeadlight = new SpotLight(colorHex, intensity, range, Math.PI * 0.2, 0.52);
  rightHeadlight.position.set(0.78, 0.72, 2.1);
  rightHeadlight.lookAt(new Vector3(0.75, 0.25, 22));

  root.add(leftLens, rightLens, leftHeadlight, rightHeadlight);

  let taillightGlow: PointLight | null = null;
  if (options.includeTaillight !== false) {
    const tailGeo = new BoxGeometry(0.32, 0.14, 0.08);
    const tL = new Mesh(tailGeo, brakeMat);
    tL.position.set(-0.75, 0.78, -2.05);
    const tR = new Mesh(tailGeo, brakeMat);
    tR.position.set(0.75, 0.78, -2.05);
    taillightGlow = new PointLight(0xff2820, 6.5, 11);
    taillightGlow.position.set(0, 0.8, -2.25);
    root.add(tL, tR, taillightGlow);
  }

  return { root, leftHeadlight, rightHeadlight, taillightGlow };
}

export interface WarningBeaconRigHandle {
  readonly root: Group;
  readonly light: PointLight;
  update(elapsedSeconds: number): void;
}

/**
 * Reusable pulsing hazard / warning beacon generating dynamic volumetric light scattering.
 */
export function createWarningBeaconRig(
  position: readonly [number, number, number],
  colorHex = 0xff5a1f,
  baseIntensity = 12,
  range = 18,
): WarningBeaconRigHandle {
  const root = new Group();
  root.position.set(position[0], position[1], position[2]);
  const domeMat = new MeshPhysicalMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 3.0,
    roughness: 0.25,
  });
  const dome = new Mesh(new SphereGeometry(0.22, 12, 8), domeMat);
  const light = new PointLight(colorHex, baseIntensity, range);
  root.add(dome, light);

  const baseColor = new Color().setHex(colorHex);
  return {
    root,
    light,
    update(elapsedSeconds: number): void {
      const pulse = 0.25 + 0.75 * (Math.sin(elapsedSeconds * 4.5) * 0.5 + 0.5);
      light.intensity = baseIntensity * pulse;
      domeMat.emissiveIntensity = 1.2 + 2.8 * pulse;
      domeMat.emissive.copy(baseColor);
    },
  };
}
