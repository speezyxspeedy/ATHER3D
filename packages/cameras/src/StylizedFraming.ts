import { clamp, lerp } from '@aether3d/math';
import { Vector3 } from '@aether3d/math';
import { PerspectiveCamera } from '@aether3d/scene';
import { CameraRail } from './CinematicCamera.js';

export type StylizedShotPresetId =
  | 'valley_panorama'
  | 'torii_low_approach'
  | 'pond_bridge_glide'
  | 'waterfall_cascade_view'
  | 'hero_orbit';

export interface StylizedCameraKeyframe {
  readonly position: Vector3;
  readonly lookAt: Vector3;
  readonly fovDeg: number;
}

export interface StylizedCameraAnchor {
  readonly id: StylizedShotPresetId;
  readonly label: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fovDeg: number;
  readonly focusDistance: number;
}

/**
 * Generates curated camera framing presets around a stylized monument/valley composition.
 */
export function buildStylizedShotAnchors(
  focusCenter: readonly [number, number, number] = [6, 3, 2],
): readonly StylizedCameraAnchor[] {
  const [fx, fy, fz] = focusCenter;
  return [
    {
      id: 'valley_panorama',
      label: 'Valley Overview Panorama',
      position: [fx - 26, fy + 15, fz + 36],
      target: [fx + 4, fy + 2, fz - 12],
      fovDeg: 46,
      focusDistance: 44,
    },
    {
      id: 'torii_low_approach',
      label: 'Torii Path Low Approach',
      position: [fx - 12, fy + 2.4, fz + 18],
      target: [fx + 14, fy + 4.8, fz - 18],
      fovDeg: 50,
      focusDistance: 24,
    },
    {
      id: 'pond_bridge_glide',
      label: 'Bridge & Sakura Pond Glide',
      position: [fx + 18, fy + 4.2, fz + 18],
      target: [fx + 1, fy + 1.8, fz + 2],
      fovDeg: 44,
      focusDistance: 20,
    },
    {
      id: 'waterfall_cascade_view',
      label: 'Waterfall Gorge Vista',
      position: [fx - 18, fy + 5.8, fz - 6],
      target: [fx - 12, fy + 4.2, fz - 30],
      fovDeg: 45,
      focusDistance: 26,
    },
    {
      id: 'hero_orbit',
      label: 'Hero Sanctuary Orbit',
      position: [fx + 22, fy + 11, fz - 6],
      target: [fx, fy + 3, fz - 8],
      fovDeg: 42,
      focusDistance: 28,
    },
  ];
}

/**
 * Creates a smooth Catmull-Rom cinematic tour CameraRail weaving through key vista anchors.
 */
export function createValleyCinematicTourRail(
  anchors: readonly StylizedCameraAnchor[] = buildStylizedShotAnchors(),
): CameraRail {
  const points = anchors.map((a) => new Vector3(a.position[0], a.position[1], a.position[2]));
  const targets = anchors.map((a) => new Vector3(a.target[0], a.target[1], a.target[2]));
  return new CameraRail(points, targets);
}

/**
 * Smoothly damps PerspectiveCamera transform toward an anchor with subtle wind sway,
 * returning recommended DoF distance and LOD factor.
 */
export function evaluateStylizedCameraTransition(
  camera: PerspectiveCamera,
  targetAnchor: StylizedCameraAnchor,
  dt: number,
  elapsedTime: number,
  swayAmplitude = 0.08,
): { focusDistance: number; lodBias: number } {
  const alpha = 1 - Math.exp(-clamp(dt, 0.001, 0.1) * 4.5);
  const bobY = Math.sin(elapsedTime * 0.9) * swayAmplitude;
  camera.position.set(
    lerp(camera.position.x, targetAnchor.position[0], alpha),
    lerp(camera.position.y, targetAnchor.position[1] + bobY, alpha),
    lerp(camera.position.z, targetAnchor.position[2], alpha),
  );
  camera.fov = lerp(camera.fov, targetAnchor.fovDeg, alpha);
  camera.lookAt(
    new Vector3(targetAnchor.target[0], targetAnchor.target[1], targetAnchor.target[2]),
  );
  camera.updateProjectionMatrix();

  const dist = Math.hypot(
    camera.position.x - targetAnchor.target[0],
    camera.position.y - targetAnchor.target[1],
    camera.position.z - targetAnchor.target[2],
  );
  const lodBias = dist < 24 ? 0 : dist < 58 ? 1 : 2;
  return { focusDistance: dist, lodBias };
}
