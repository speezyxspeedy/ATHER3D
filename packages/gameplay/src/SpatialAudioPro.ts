import { Vector3, clamp } from '@aether3d/math';

export type AcousticSurfaceType = 'concrete' | 'wood' | 'grass' | 'mud' | 'water' | 'snow' | 'metal';

export interface FootstepAcousticSpec {
  readonly pitchScale: number;
  readonly gain: number;
  readonly damping: number;
}

export const SURFACE_FOOTSTEP_PROFILES: Record<AcousticSurfaceType, FootstepAcousticSpec> = {
  concrete: { pitchScale: 1.05, gain: 0.72, damping: 0.2 },
  wood: { pitchScale: 0.92, gain: 0.68, damping: 0.35 },
  grass: { pitchScale: 0.85, gain: 0.42, damping: 0.65 },
  mud: { pitchScale: 0.72, gain: 0.56, damping: 0.8 },
  water: { pitchScale: 1.15, gain: 0.66, damping: 0.45 },
  snow: { pitchScale: 0.8, gain: 0.38, damping: 0.82 },
  metal: { pitchScale: 1.24, gain: 0.86, damping: 0.12 },
};

export interface AudioReverbZone {
  readonly id: string;
  readonly center: Vector3;
  readonly halfExtents: Vector3;
  readonly decaySeconds: number;
  readonly wetMix: number; // [0..1]
  readonly lowpassHz: number;
  readonly indoorFactor: number; // [0..1]
}

export interface OcclusionBoxObstacle {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

export interface AcousticEvaluationResult {
  readonly gainMultiplier: number;
  readonly lowpassHz: number;
  readonly reverbMix: number;
  readonly reverbDecaySeconds: number;
  readonly indoorMix: number;
  readonly occluded: boolean;
}

function segmentIntersectsAabb(a: Vector3, b: Vector3, box: OcclusionBoxObstacle): boolean {
  let tMin = 0;
  let tMax = 1;
  const dx = b.x - a.x; const dy = b.y - a.y; const dz = b.z - a.z;
  const checks: ReadonlyArray<[number, number, number, number]> = [
    [a.x, dx, box.minX, box.maxX],
    [a.y, dy, box.minY, box.maxY],
    [a.z, dz, box.minZ, box.maxZ],
  ];
  for (const [o, d, minB, maxB] of checks) {
    if (Math.abs(d) < 1e-7) {
      if (o < minB || o > maxB) return false;
    } else {
      let t1 = (minB - o) / d;
      let t2 = (maxB - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) return false;
    }
  }
  return true;
}

/**
 * Evaluates spatial acoustic occlusion across AABB obstacles and active ReverbZone blends.
 */
export function evaluateSpatialAcoustics(
  listenerPos: Vector3,
  emitterPos: Vector3,
  obstacles: readonly OcclusionBoxObstacle[] = [],
  reverbZones: readonly AudioReverbZone[] = [],
): AcousticEvaluationResult {
  let blockerCount = 0;
  for (const box of obstacles) {
    if (segmentIntersectsAabb(listenerPos, emitterPos, box)) blockerCount++;
  }
  const occluded = blockerCount > 0;
  const occlusionFactor = clamp(1 - blockerCount * 0.38, 0.15, 1);

  let reverbMix = 0.08;
  let reverbDecaySeconds = 0.45;
  let lowpassHz = occluded ? Math.max(700, 14000 * occlusionFactor * occlusionFactor) : 20000;
  let indoorMix = 0;

  for (const z of reverbZones) {
    if (
      Math.abs(listenerPos.x - z.center.x) <= z.halfExtents.x &&
      Math.abs(listenerPos.y - z.center.y) <= z.halfExtents.y &&
      Math.abs(listenerPos.z - z.center.z) <= z.halfExtents.z
    ) {
      reverbMix = Math.max(reverbMix, z.wetMix);
      reverbDecaySeconds = Math.max(reverbDecaySeconds, z.decaySeconds);
      lowpassHz = Math.min(lowpassHz, z.lowpassHz);
      indoorMix = Math.max(indoorMix, z.indoorFactor);
    }
  }

  return {
    gainMultiplier: occlusionFactor,
    lowpassHz,
    reverbMix,
    reverbDecaySeconds,
    indoorMix,
    occluded,
  };
}

export function getFootstepAcousticProfile(surface: AcousticSurfaceType): FootstepAcousticSpec {
  return SURFACE_FOOTSTEP_PROFILES[surface];
}
