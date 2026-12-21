import { Color, Vector3, clamp, lerp } from '@aether3d/math';
import { DirectionalLight, Mesh, Scene, type Light } from '@aether3d/scene';
import { PointLight } from './Light.js';

export type LightmapGeometryLike = Mesh['geometry'];

export interface LightGroup {
  readonly id: string;
  readonly layerMask: number;
  readonly lights: Light[];
}

/**
 * Manages named light groups and per-object layer masks for selective light linking
 * (e.g., character rim lighting excluded from architecture or interior-only rigs).
 */
export class LightGroupRegistry {
  private readonly groups = new Map<string, LightGroup>();

  createGroup(id: string, layerMask = 1, lights: readonly Light[] = []): LightGroup {
    if (!id.trim()) throw new TypeError('Light group id cannot be empty.');
    const group: LightGroup = { id, layerMask, lights: [...lights] };
    for (const light of lights) {
      light.layers = layerMask;
    }
    this.groups.set(id, group);
    return group;
  }

  assignMeshToGroup(mesh: Mesh, groupId: string): void {
    const g = this.groups.get(groupId);
    if (!g) throw new Error(`Unknown light group "${groupId}".`);
    mesh.layers = g.layerMask;
  }

  setGroupEnabled(groupId: string, enabled: boolean): void {
    const g = this.groups.get(groupId);
    if (!g) return;
    for (const light of g.lights) {
      light.visible = enabled;
    }
  }

  getGroup(groupId: string): LightGroup | undefined {
    return this.groups.get(groupId);
  }
}

export interface LightingVolume {
  readonly id: string;
  readonly center: Vector3;
  readonly halfExtents: Vector3;
  readonly blendDistance: number;
  readonly exposureMultiplier: number;
  readonly ambientTint: Color;
  readonly indirectIntensity: number;
}

export function sampleLightingVolumes(
  volumes: readonly LightingVolume[],
  position: Vector3,
): { exposureMultiplier: number; ambientTint: Color; indirectIntensity: number } {
  let totalW = 0;
  let expSum = 0;
  let indSum = 0;
  const tint = new Color(1, 1, 1);
  let r = 0;
  let g = 0;
  let b = 0;

  for (const vol of volumes) {
    const dx = Math.max(0, Math.abs(position.x - vol.center.x) - vol.halfExtents.x);
    const dy = Math.max(0, Math.abs(position.y - vol.center.y) - vol.halfExtents.y);
    const dz = Math.max(0, Math.abs(position.z - vol.center.z) - vol.halfExtents.z);
    const dist = Math.hypot(dx, dy, dz);
    if (dist > vol.blendDistance) continue;
    const w = 1 - clamp(dist / Math.max(1e-4, vol.blendDistance), 0, 1);
    totalW += w;
    expSum += vol.exposureMultiplier * w;
    indSum += vol.indirectIntensity * w;
    r += vol.ambientTint.r * w;
    g += vol.ambientTint.g * w;
    b += vol.ambientTint.b * w;
  }

  if (totalW <= 1e-4) {
    return { exposureMultiplier: 1, ambientTint: tint, indirectIntensity: 1 };
  }
  tint.setRGB(r / totalW, g / totalW, b / totalW);
  return {
    exposureMultiplier: expSum / totalW,
    ambientTint: tint,
    indirectIntensity: indSum / totalW,
  };
}

export interface SphericalHarmonicsL2 {
  readonly r: Float32Array; // 9 coeffs
  readonly g: Float32Array;
  readonly b: Float32Array;
}

function evaluateSHBasis9(nx: number, ny: number, nz: number, out: Float32Array): void {
  out[0] = 0.282095;
  out[1] = 0.488603 * ny;
  out[2] = 0.488603 * nz;
  out[3] = 0.488603 * nx;
  out[4] = 1.092548 * nx * ny;
  out[5] = 1.092548 * ny * nz;
  out[6] = 0.315392 * (3 * nz * nz - 1);
  out[7] = 1.092548 * nx * nz;
  out[8] = 0.546274 * (nx * nx - ny * ny);
}

/**
 * 3D L2 Spherical Harmonics Indirect Lighting Cache baking sky/ground bounce
 * and scene direct lights into a trilinearly interpolated irradiance volume.
 */
export class LightProbeGrid {
  readonly probes: SphericalHarmonicsL2[];

  constructor(
    readonly origin: Vector3,
    readonly stepSize: number,
    readonly countX: number,
    readonly countY: number,
    readonly countZ: number,
  ) {
    if (!Number.isInteger(countX) || countX < 2 || !Number.isInteger(countY) || countY < 2 || !Number.isInteger(countZ) || countZ < 2) {
      throw new RangeError('LightProbeGrid counts must be integers >= 2.');
    }
    const total = countX * countY * countZ;
    this.probes = Array.from({ length: total }, () => ({
      r: new Float32Array(9),
      g: new Float32Array(9),
      b: new Float32Array(9),
    }));
  }

  bakeFromScene(scene: Scene, sampleDirections = 14): void {
    const dirs: Array<[number, number, number]> = [
      [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
      [0.577, 0.577, 0.577], [-0.577, 0.577, 0.577], [0.577, 0.577, -0.577], [-0.577, 0.577, -0.577],
      [0.577, -0.577, 0.577], [-0.577, -0.577, 0.577], [0.577, -0.577, -0.577], [-0.577, -0.577, -0.577],
    ];
    const dirCount = Math.min(dirs.length, Math.max(6, sampleDirections));
    const pointLights: PointLight[] = [];
    const dirLights: DirectionalLight[] = [];
    scene.traverse((node) => {
      if (node instanceof PointLight && node.visible && node.intensity > 0) pointLights.push(node);
      else if (node instanceof DirectionalLight && node.visible && node.intensity > 0) dirLights.push(node);
    });

    const basis = new Float32Array(9);
    const probePos = new Vector3();

    for (let z = 0; z < this.countZ; z++) {
      for (let y = 0; y < this.countY; y++) {
        for (let x = 0; x < this.countX; x++) {
          const probe = this.probes[(z * this.countY + y) * this.countX + x]!;
          probe.r.fill(0);
          probe.g.fill(0);
          probe.b.fill(0);
          probePos.set(
            this.origin.x + x * this.stepSize,
            this.origin.y + y * this.stepSize,
            this.origin.z + z * this.stepSize,
          );

          const weight = (Math.PI * 4) / dirCount;
          for (let d = 0; d < dirCount; d++) {
            const [dx, dy, dz] = dirs[d]!;
            const skyFactor = clamp(dy * 0.5 + 0.5, 0, 1);
            let radR = lerp(0.14, 0.45, skyFactor);
            let radG = lerp(0.13, 0.58, skyFactor);
            let radB = lerp(0.12, 0.78, skyFactor);

            for (const dl of dirLights) {
              const lDir = dl.position.clone().normalize();
              const ndl = Math.max(0, dx * lDir.x + dy * lDir.y + dz * lDir.z);
              radR += dl.color.r * dl.intensity * ndl * 0.25;
              radG += dl.color.g * dl.intensity * ndl * 0.25;
              radB += dl.color.b * dl.intensity * ndl * 0.25;
            }
            for (const pl of pointLights) {
              const toL = pl.position.clone().sub(probePos);
              const dist = Math.max(0.5, toL.length());
              if (pl.range > 0 && dist > pl.range) continue;
              toL.divideScalar(dist);
              const ndl = Math.max(0, dx * toL.x + dy * toL.y + dz * toL.z);
              const atten = 1 / (1 + dist * dist * 0.12);
              radR += pl.color.r * pl.intensity * ndl * atten;
              radG += pl.color.g * pl.intensity * ndl * atten;
              radB += pl.color.b * pl.intensity * ndl * atten;
            }

            evaluateSHBasis9(dx, dy, dz, basis);
            for (let k = 0; k < 9; k++) {
              probe.r[k] = probe.r[k]! + radR * basis[k]! * weight * 0.25;
              probe.g[k] = probe.g[k]! + radG * basis[k]! * weight * 0.25;
              probe.b[k] = probe.b[k]! + radB * basis[k]! * weight * 0.25;
            }
          }
        }
      }
    }
  }

  sampleIrradiance(position: Vector3, normal: Vector3, out = new Color()): Color {
    const gx = clamp((position.x - this.origin.x) / this.stepSize, 0, this.countX - 1.0001);
    const gy = clamp((position.y - this.origin.y) / this.stepSize, 0, this.countY - 1.0001);
    const gz = clamp((position.z - this.origin.z) / this.stepSize, 0, this.countZ - 1.0001);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const z0 = Math.floor(gz);
    const fx = gx - x0;
    const fy = gy - y0;
    const fz = gz - z0;

    const basis = new Float32Array(9);
    evaluateSHBasis9(normal.x, normal.y, normal.z, basis);
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;

    for (let dz = 0; dz <= 1; dz++) {
      for (let dy = 0; dy <= 1; dy++) {
        for (let dx = 0; dx <= 1; dx++) {
          const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
          const idx = ((z0 + dz) * this.countY + (y0 + dy)) * this.countX + (x0 + dx);
          const probe = this.probes[idx]!;
          let pr = 0;
          let pg = 0;
          let pb = 0;
          for (let k = 0; k < 9; k++) {
            pr += probe.r[k]! * basis[k]!;
            pg += probe.g[k]! * basis[k]!;
            pb += probe.b[k]! * basis[k]!;
          }
          sumR += Math.max(0, pr) * w;
          sumG += Math.max(0, pg) * w;
          sumB += Math.max(0, pb) * w;
        }
      }
    }
    return out.setRGB(clamp(sumR, 0, 8), clamp(sumG, 0, 8), clamp(sumB, 0, 8));
  }
}

export interface LightmapUvReport {
  readonly valid: boolean;
  readonly triangleCount: number;
  readonly outOfBoundsTriangles: number;
  readonly degenerateTriangles: number;
  readonly estimatedOverlapCount: number;
  readonly issues: readonly string[];
}

export function validateLightmapUvs(geometry: LightmapGeometryLike, uvAttrName = 'uv'): LightmapUvReport {
  const uv = geometry.getAttribute(uvAttrName);
  const pos = geometry.getAttribute('position');
  if (!uv || !pos) {
    return {
      valid: false,
      triangleCount: 0,
      outOfBoundsTriangles: 0,
      degenerateTriangles: 0,
      estimatedOverlapCount: 0,
      issues: [`Missing required attribute "${uv ? 'position' : uvAttrName}" for lightmap UV validation.`],
    };
  }
  const idxArr = geometry.index;
  const triCount = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pos.count / 3);
  let outOfBounds = 0;
  let degenerate = 0;
  let overlaps = 0;
  const cells = new Uint8Array(32 * 32);

  for (let t = 0; t < triCount; t++) {
    const i0 = idxArr ? idxArr[t * 3]! : t * 3;
    const i1 = idxArr ? idxArr[t * 3 + 1]! : t * 3 + 1;
    const i2 = idxArr ? idxArr[t * 3 + 2]! : t * 3 + 2;
    const u0 = uv.array[i0 * 2]!; const v0 = uv.array[i0 * 2 + 1]!;
    const u1 = uv.array[i1 * 2]!; const v1 = uv.array[i1 * 2 + 1]!;
    const u2 = uv.array[i2 * 2]!; const v2 = uv.array[i2 * 2 + 1]!;

    if (
      u0 < 0 || u0 > 1 || v0 < 0 || v0 > 1 ||
      u1 < 0 || u1 > 1 || v1 < 0 || v1 > 1 ||
      u2 < 0 || u2 > 1 || v2 < 0 || v2 > 1
    ) {
      outOfBounds++;
    }
    const area2 = Math.abs((u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0));
    if (area2 < 1e-6) {
      degenerate++;
    } else {
      const cu = clamp(Math.floor(((u0 + u1 + u2) / 3) * 32), 0, 31);
      const cv = clamp(Math.floor(((v0 + v1 + v2) / 3) * 32), 0, 31);
      if (cells[cv * 32 + cu]) overlaps++;
      cells[cv * 32 + cu] = 1;
    }
  }

  const issues: string[] = [];
  if (outOfBounds > 0) issues.push(`${outOfBounds} triangles have UVs outside [0, 1].`);
  if (degenerate > 0) issues.push(`${degenerate} triangles have near-zero UV area.`);
  return {
    valid: outOfBounds === 0 && degenerate === 0,
    triangleCount: triCount,
    outOfBoundsTriangles: outOfBounds,
    degenerateTriangles: degenerate,
    estimatedOverlapCount: overlaps,
    issues,
  };
}

export interface BakedLightmapBuffer {
  readonly width: number;
  readonly height: number;
  readonly linearRgb: Float32Array;
  readonly rgbaBytes: Uint8Array;
  readonly coverageFraction: number;
}

/**
 * Deterministic texel-space CPU lightmap baker rasterizing mesh triangles into UV space
 * and evaluating direct + ambient illumination per covered texel.
 */
export function bakeLightmapBuffer(
  geometry: LightmapGeometryLike,
  width = 64,
  height = 64,
  sceneLights: readonly Light[] = [],
): BakedLightmapBuffer {
  const linearRgb = new Float32Array(width * height * 3);
  const rgbaBytes = new Uint8Array(width * height * 4);
  const covered = new Uint8Array(width * height);
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const nrm = geometry.getAttribute('normal');
  const idx = geometry.index;
  let coveredCount = 0;

  if (pos && uv) {
    const triCount = idx ? Math.floor(idx.length / 3) : Math.floor(pos.count / 3);
    const sunDir = new Vector3(0.45, 0.8, 0.35).normalize();
    let sunR = 1.1; let sunG = 1.04; let sunB = 0.94;
    for (const l of sceneLights) {
      if (l instanceof DirectionalLight && l.intensity > 0) {
        sunDir.copy(l.position).normalize();
        sunR = l.color.r * l.intensity;
        sunG = l.color.g * l.intensity;
        sunB = l.color.b * l.intensity;
        break;
      }
    }

    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3]! : t * 3;
      const i1 = idx ? idx[t * 3 + 1]! : t * 3 + 1;
      const i2 = idx ? idx[t * 3 + 2]! : t * 3 + 2;
      const u0 = uv.array[i0 * 2]! * (width - 1); const v0 = uv.array[i0 * 2 + 1]! * (height - 1);
      const u1 = uv.array[i1 * 2]! * (width - 1); const v1 = uv.array[i1 * 2 + 1]! * (height - 1);
      const u2 = uv.array[i2 * 2]! * (width - 1); const v2 = uv.array[i2 * 2 + 1]! * (height - 1);

      const minX = Math.max(0, Math.floor(Math.min(u0, u1, u2)));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(u0, u1, u2)));
      const minY = Math.max(0, Math.floor(Math.min(v0, v1, v2)));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(v0, v1, v2)));
      const denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2);
      if (Math.abs(denom) < 1e-6) continue;

      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          const w0 = ((v1 - v2) * (px - u2) + (u2 - u1) * (py - v2)) / denom;
          const w1 = ((v2 - v0) * (px - u2) + (u0 - u2) * (py - v2)) / denom;
          const w2 = 1 - w0 - w1;
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;

          const nx = nrm ? nrm.array[i0 * 3]! * w0 + nrm.array[i1 * 3]! * w1 + nrm.array[i2 * 3]! * w2 : 0;
          const ny = nrm ? nrm.array[i0 * 3 + 1]! * w0 + nrm.array[i1 * 3 + 1]! * w1 + nrm.array[i2 * 3 + 1]! * w2 : 1;
          const nz = nrm ? nrm.array[i0 * 3 + 2]! * w0 + nrm.array[i1 * 3 + 2]! * w1 + nrm.array[i2 * 3 + 2]! * w2 : 0;
          const nLen = Math.max(1e-4, Math.hypot(nx, ny, nz));
          const ndotl = Math.max(0, (nx * sunDir.x + ny * sunDir.y + nz * sunDir.z) / nLen);

          const texel = py * width + px;
          if (!covered[texel]) {
            covered[texel] = 1;
            coveredCount++;
          }
          const linOff = texel * 3;
          linearRgb[linOff] = 0.16 + sunR * ndotl * 0.72;
          linearRgb[linOff + 1] = 0.18 + sunG * ndotl * 0.72;
          linearRgb[linOff + 2] = 0.22 + sunB * ndotl * 0.72;
        }
      }
    }
  }

  for (let i = 0; i < width * height; i++) {
    const p3 = i * 3;
    const p4 = i * 4;
    if (!covered[i]) {
      linearRgb[p3] = 0.18;
      linearRgb[p3 + 1] = 0.2;
      linearRgb[p3 + 2] = 0.24;
    }
    rgbaBytes[p4] = Math.round(clamp(Math.pow(linearRgb[p3]!, 1 / 2.2), 0, 1) * 255);
    rgbaBytes[p4 + 1] = Math.round(clamp(Math.pow(linearRgb[p3 + 1]!, 1 / 2.2), 0, 1) * 255);
    rgbaBytes[p4 + 2] = Math.round(clamp(Math.pow(linearRgb[p3 + 2]!, 1 / 2.2), 0, 1) * 255);
    rgbaBytes[p4 + 3] = 255;
  }

  return {
    width,
    height,
    linearRgb,
    rgbaBytes,
    coverageFraction: coveredCount / Math.max(1, width * height),
  };
}

export interface SceneExposureReport {
  readonly minLuminance: number;
  readonly maxLuminance: number;
  readonly avgLuminance: number;
  readonly recommendedExposure: number;
  readonly clippedRatio: number;
}

export function analyzeSceneExposure(luminanceSamples: ArrayLike<number>): SceneExposureReport {
  if (luminanceSamples.length === 0) {
    return { minLuminance: 0, maxLuminance: 0, avgLuminance: 0.18, recommendedExposure: 1, clippedRatio: 0 };
  }
  let minL = Infinity;
  let maxL = 0;
  let sum = 0;
  let clipped = 0;
  for (let i = 0; i < luminanceSamples.length; i++) {
    const l = Math.max(0, luminanceSamples[i] ?? 0);
    if (l < minL) minL = l;
    if (l > maxL) maxL = l;
    if (l > 1.0) clipped++;
    sum += l;
  }
  const avg = sum / luminanceSamples.length;
  return {
    minLuminance: minL,
    maxLuminance: maxL,
    avgLuminance: avg,
    recommendedExposure: clamp(0.18 / Math.max(0.03, avg), 0.35, 3.2),
    clippedRatio: clipped / luminanceSamples.length,
  };
}
