import type { BufferGeometry } from '@aether3d/geometry';
import type { RendererCapabilities } from './Renderer.js';
import type { QualityPresetId } from './VisualContext.js';

export type TechniqueSupportState = 'supported_webgl2' | 'supported_webgpu' | 'cpu_assisted' | 'research_fallback' | 'unsupported_in_browser';

export interface RenderingTechniqueStatus {
  readonly id: string;
  readonly status: TechniqueSupportState;
  readonly fallback: string;
  readonly notes: string;
}

/**
 * Evaluates actual hardware & browser API feasibility without overpromising unsupported
 * desktop-native GPU pipeline features (e.g., Mesh Shaders or hardware ray tracing).
 */
export function evaluateRenderingResearchSupport(caps: RendererCapabilities | null): RenderingTechniqueStatus[] {
  const isWebGpu = caps?.backend === 'webgpu';
  return [
    {
      id: 'clustered_light_grid',
      status: 'cpu_assisted',
      fallback: 'forward_fixed_light_cap',
      notes: '3D view-frustum cluster grid reduces dynamic light evaluation cost cleanly in JS + WebGL2/WebGPU.',
    },
    {
      id: 'weighted_blended_oit',
      status: 'supported_webgl2',
      fallback: 'back_to_front_sorted_alpha',
      notes: 'McGuire-Bavoil OIT accumulation shader chunk + composite pass avoids foliage/smoke sorting artifacts.',
    },
    {
      id: 'temporal_accumulation_taa',
      status: 'supported_webgl2',
      fallback: 'fxaa_spatial_antialiasing',
      notes: 'Variance-clamped history blend via TemporalAccumulationPass paired with FXAA/CAS sharpen.',
    },
    {
      id: 'meshlet_clustered_geometry',
      status: 'cpu_assisted',
      fallback: 'bounding_sphere_frustum_cull',
      notes: 'CPU meshlet clustering provides clean spatial/cone culling metadata; hardware mesh shaders remain unsupported in standard browser WebGL2.',
    },
    {
      id: 'virtual_shadow_and_texturing',
      status: 'research_fallback',
      fallback: 'csm_4_cascade_vogel_pcf_and_atlas',
      notes: '4-cascade PSSM Vogel PCF + packed texture atlases serve as the verified browser runtime.',
    },
    {
      id: 'hardware_path_tracing_and_mesh_shaders',
      status: isWebGpu ? 'research_fallback' : 'unsupported_in_browser',
      fallback: 'ggx_pbr_plus_ssr_and_volumetrics',
      notes: 'Not exposed in standard WebGL2 or core WebGPU browser specs without experimental native extensions.',
    },
  ];
}

export interface ClusteredLightInput {
  readonly id: number;
  readonly viewX: number;
  readonly viewY: number;
  readonly viewZ: number; // positive camera-forward distance
  readonly radius: number;
}

/**
 * 3D view-frustum Clustered Light Grid partitioning dynamic lights into screen-tile
 * and logarithmic-depth buckets for multi-light city & indoor scenes.
 */
export class ClusteredLightGrid {
  readonly clusters: number[][];
  readonly totalClusters: number;

  constructor(
    readonly dimsX = 8,
    readonly dimsY = 6,
    readonly dimsZ = 8,
    readonly nearZ = 0.2,
    readonly farZ = 200,
  ) {
    this.totalClusters = dimsX * dimsY * dimsZ;
    this.clusters = Array.from({ length: this.totalClusters }, () => []);
  }

  assignLights(lights: readonly ClusteredLightInput[], tanHalfFovY: number, aspect: number): number {
    for (const c of this.clusters) c.length = 0;
    const logRange = Math.log(this.farZ / Math.max(0.01, this.nearZ));
    let assignments = 0;

    for (const l of lights) {
      if (l.viewZ + l.radius < this.nearZ || l.viewZ - l.radius > this.farZ) continue;
      const zMin = Math.max(this.nearZ, l.viewZ - l.radius);
      const zMax = Math.min(this.farZ, l.viewZ + l.radius);
      const slice0 = Math.max(0, Math.min(this.dimsZ - 1, Math.floor((Math.log(zMin / this.nearZ) / logRange) * this.dimsZ)));
      const slice1 = Math.max(0, Math.min(this.dimsZ - 1, Math.floor((Math.log(zMax / this.nearZ) / logRange) * this.dimsZ)));

      const zRef = Math.max(this.nearZ, l.viewZ);
      const halfH = zRef * tanHalfFovY;
      const halfW = halfH * aspect;
      const uMin = Math.max(0, Math.min(1, ((l.viewX - l.radius) / Math.max(1e-4, halfW)) * 0.5 + 0.5));
      const uMax = Math.max(0, Math.min(1, ((l.viewX + l.radius) / Math.max(1e-4, halfW)) * 0.5 + 0.5));
      const vMin = Math.max(0, Math.min(1, ((l.viewY - l.radius) / Math.max(1e-4, halfH)) * 0.5 + 0.5));
      const vMax = Math.max(0, Math.min(1, ((l.viewY + l.radius) / Math.max(1e-4, halfH)) * 0.5 + 0.5));

      const x0 = Math.max(0, Math.min(this.dimsX - 1, Math.floor(uMin * this.dimsX)));
      const x1 = Math.max(0, Math.min(this.dimsX - 1, Math.floor(uMax * this.dimsX)));
      const y0 = Math.max(0, Math.min(this.dimsY - 1, Math.floor(vMin * this.dimsY)));
      const y1 = Math.max(0, Math.min(this.dimsY - 1, Math.floor(vMax * this.dimsY)));

      for (let z = slice0; z <= slice1; z++) {
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const idx = (z * this.dimsY + y) * this.dimsX + x;
            this.clusters[idx]!.push(l.id);
            assignments++;
          }
        }
      }
    }
    return assignments;
  }

  getLightsAtCluster(cx: number, cy: number, cz: number): readonly number[] {
    if (cx < 0 || cx >= this.dimsX || cy < 0 || cy >= this.dimsY || cz < 0 || cz >= this.dimsZ) return [];
    return this.clusters[(cz * this.dimsY + cy) * this.dimsX + cx] ?? [];
  }
}

export interface MeshletCluster {
  readonly id: number;
  readonly triangleStart: number;
  readonly triangleCount: number;
  readonly center: readonly [number, number, number];
  readonly radius: number;
  readonly coneAxis: readonly [number, number, number];
}

/**
 * Partitions a BufferGeometry into spatial Meshlet clusters (bounded triangle batches
 * with bounding sphere and average normal cone for fine-grained CPU/compute culling).
 */
export function buildMeshletClusters(geometry: BufferGeometry, maxTrianglesPerMeshlet = 64): MeshletCluster[] {
  const pos = geometry.getAttribute('position');
  if (!pos) return [];
  const idxArr = geometry.index;
  const totalTris = idxArr ? Math.floor(idxArr.length / 3) : Math.floor(pos.count / 3);
  const clusters: MeshletCluster[] = [];
  const batchSize = Math.max(4, Math.round(maxTrianglesPerMeshlet));

  for (let start = 0; start < totalTris; start += batchSize) {
    const count = Math.min(batchSize, totalTris - start);
    let cx = 0; let cy = 0; let cz = 0;
    let nxSum = 0; let nySum = 0; let nzSum = 0;
    const vertsCount = count * 3;

    for (let t = 0; t < count; t++) {
      const triIdx = start + t;
      const i0 = idxArr ? idxArr[triIdx * 3]! : triIdx * 3;
      const i1 = idxArr ? idxArr[triIdx * 3 + 1]! : triIdx * 3 + 1;
      const i2 = idxArr ? idxArr[triIdx * 3 + 2]! : triIdx * 3 + 2;

      const x0 = pos.array[i0 * 3]!; const y0 = pos.array[i0 * 3 + 1]!; const z0 = pos.array[i0 * 3 + 2]!;
      const x1 = pos.array[i1 * 3]!; const y1 = pos.array[i1 * 3 + 1]!; const z1 = pos.array[i1 * 3 + 2]!;
      const x2 = pos.array[i2 * 3]!; const y2 = pos.array[i2 * 3 + 1]!; const z2 = pos.array[i2 * 3 + 2]!;
      cx += x0 + x1 + x2; cy += y0 + y1 + y2; cz += z0 + z1 + z2;

      const ux = x1 - x0; const uy = y1 - y0; const uz = z1 - z0;
      const vx = x2 - x0; const vy = y2 - y0; const vz = z2 - z0;
      nxSum += uy * vz - uz * vy;
      nySum += uz * vx - ux * vz;
      nzSum += ux * vy - uy * vx;
    }

    cx /= vertsCount; cy /= vertsCount; cz /= vertsCount;
    let maxR2 = 0;
    for (let t = 0; t < count; t++) {
      const triIdx = start + t;
      for (let k = 0; k < 3; k++) {
        const vi = idxArr ? idxArr[triIdx * 3 + k]! : triIdx * 3 + k;
        const dx = pos.array[vi * 3]! - cx;
        const dy = pos.array[vi * 3 + 1]! - cy;
        const dz = pos.array[vi * 3 + 2]! - cz;
        maxR2 = Math.max(maxR2, dx * dx + dy * dy + dz * dz);
      }
    }

    const nLen = Math.max(1e-5, Math.hypot(nxSum, nySum, nzSum));
    clusters.push({
      id: clusters.length,
      triangleStart: start,
      triangleCount: count,
      center: [cx, cy, cz],
      radius: Math.sqrt(maxR2),
      coneAxis: [nxSum / nLen, nySum / nLen, nzSum / nLen],
    });
  }
  return clusters;
}

export type PlatformTargetKind = 'desktop_browser' | 'mobile_browser' | 'desktop_native_bridge' | 'headless_test';

export function selectAdaptiveQualityProfile(
  caps: RendererCapabilities | null,
  platform: PlatformTargetKind = 'desktop_browser',
): QualityPresetId {
  if (!caps || platform === 'headless_test') return 'medium';
  if (platform === 'mobile_browser' || caps.maxTextureSize < 4096) return 'medium';
  if (caps.maxTextureSize >= 8192 && caps.instancing) return 'high';
  return 'medium';
}
