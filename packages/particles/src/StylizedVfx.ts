import { BufferAttribute, BufferGeometry, PlaneGeometry } from '@aether3d/geometry';
import { MeshBasicMaterial, MeshToonMaterial } from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { InstancedMesh } from '@aether3d/scene';
import { SeededRandom } from '@aether3d/utils';
import { ParticleEmitter, type ParticleEmitterOptions } from './ParticleSystem.js';

export type StylizedVfxPresetId =
  | 'cherry_petals'
  | 'drifting_leaves'
  | 'fireflies'
  | 'wind_trails'
  | 'waterfall_mist'
  | 'stylized_fire'
  | 'magic_sparkles';

export interface StylizedInstancedVfxOptions {
  readonly preset: 'cherry_petals' | 'drifting_leaves' | 'fireflies' | 'wind_trails' | 'magic_sparkles';
  readonly count?: number;
  readonly center?: readonly [number, number, number];
  readonly bounds?: readonly [number, number, number];
  readonly seed?: number;
  readonly colorHex?: number;
}

interface SwirlParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  spin: number;
  phase: number;
  scale: number;
}

export interface StylizedInstancedVfxHandle {
  readonly preset: StylizedInstancedVfxOptions['preset'];
  readonly mesh: InstancedMesh;
  readonly count: number;
  update(dt: number, time: number, windX?: number, windZ?: number): void;
  setColorHex(hex: number): void;
  dispose(): void;
}

function createPetalGeometry(): BufferGeometry {
  const positions = new Float32Array([
    -0.08, 0, -0.1,
    0.08, 0, -0.08,
    0.1, 0.02, 0.09,
    -0.07, 0.015, 0.1,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function createWindStreakGeometry(): BufferGeometry {
  const positions = new Float32Array([
    -0.925, 0, -0.03,
    0.925, 0, -0.03,
    0.925, 0, 0.03,
    -0.925, 0, 0.03,
  ]);
  const normals = new Float32Array([
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
    0, 1, 0,
  ]);
  const uvs = new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a pooled GPU-instanced stylized particle simulation for drifting cherry petals,
 * falling autumn leaves, glowing fireflies, wind trails, or magic sparkles.
 */
export function createStylizedInstancedVfx(
  options: StylizedInstancedVfxOptions,
): StylizedInstancedVfxHandle {
  const count = Math.max(12, Math.min(800, Math.floor(options.count ?? 140)));
  const center = options.center ?? [0, 5, 0];
  const bounds = options.bounds ?? [26, 9, 26];
  const rng = new SeededRandom(options.seed ?? 3021);

  let geometry: BufferGeometry;
  let material: MeshToonMaterial | MeshBasicMaterial;

  if (options.preset === 'cherry_petals') {
    geometry = createPetalGeometry();
    material = new MeshToonMaterial({
      color: options.colorHex ?? 0xffb3cd,
      emissive: 0xffd1e0,
      emissiveIntensity: 0.25,
      side: 'double',
      bands: 2,
      subsurface: 0.65,
      subsurfaceColor: 0xffeef4,
      outlineWidth: 0,
    });
  } else if (options.preset === 'drifting_leaves') {
    geometry = createPetalGeometry();
    material = new MeshToonMaterial({
      color: options.colorHex ?? 0xe87b35,
      emissive: 0x5c2b0e,
      emissiveIntensity: 0.14,
      side: 'double',
      bands: 2,
      subsurface: 0.45,
      subsurfaceColor: 0xffbb6e,
      outlineWidth: 0,
    });
  } else if (options.preset === 'wind_trails') {
    geometry = createWindStreakGeometry();
    material = new MeshBasicMaterial({
      color: options.colorHex ?? 0xeaf7ff,
      alphaMode: 'blend',
      opacity: 0.42,
      side: 'double',
    });
  } else if (options.preset === 'magic_sparkles') {
    geometry = new PlaneGeometry(0.16, 0.16, 1, 1);
    material = new MeshBasicMaterial({
      color: options.colorHex ?? 0x8cf0ff,
      alphaMode: 'blend',
      opacity: 0.9,
      side: 'double',
    });
  } else {
    // fireflies
    geometry = new PlaneGeometry(0.14, 0.14, 1, 1);
    material = new MeshBasicMaterial({
      color: options.colorHex ?? 0xffe670,
      alphaMode: 'blend',
      opacity: 0.95,
      side: 'double',
    });
  }

  const mesh = new InstancedMesh(geometry, material, count);
  mesh.name = `stylized-vfx-${options.preset}`;
  mesh.count = count;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const states: SwirlParticle[] = [];
  for (let i = 0; i < count; i++) {
    const px = center[0] + rng.range(-bounds[0], bounds[0]);
    const py = center[1] + rng.range(-bounds[1] * 0.4, bounds[1] * 0.8);
    const pz = center[2] + rng.range(-bounds[2], bounds[2]);
    states.push({
      x: px,
      y: py,
      z: pz,
      vx: options.preset === 'wind_trails' ? rng.range(4.5, 8.5) : rng.range(0.35, 1.35),
      vy:
        options.preset === 'cherry_petals' || options.preset === 'drifting_leaves'
          ? -rng.range(0.55, 1.25)
          : options.preset === 'magic_sparkles'
            ? rng.range(0.35, 1.1)
            : rng.range(-0.18, 0.25),
      vz: rng.range(-0.45, 0.55),
      rotX: rng.range(0, Math.PI),
      rotY: rng.range(0, Math.PI * 2),
      rotZ: rng.range(0, Math.PI),
      spin: rng.range(1.2, 3.8),
      phase: rng.range(0, Math.PI * 2),
      scale: options.preset === 'wind_trails' ? rng.range(0.75, 1.45) : rng.range(0.65, 1.45),
    });

    if (options.preset === 'cherry_petals' || options.preset === 'drifting_leaves') {
      const tint = 0.88 + (i % 4) * 0.04;
      mesh.setColorAt(i, new Color(1, tint, tint));
    }
  }

  const mat = new Matrix4();
  const pos = new Vector3();
  const quat = new Quaternion();
  const qx = new Quaternion();
  const qy = new Quaternion();
  const qz = new Quaternion();
  const scl = new Vector3();
  const ax = new Vector3(1, 0, 0);
  const ay = new Vector3(0, 1, 0);
  const az = new Vector3(0, 0, 1);

  const syncMatrices = (time: number): void => {
    for (let i = 0; i < count; i++) {
      const p = states[i]!;
      pos.set(p.x, p.y, p.z);
      if (options.preset === 'wind_trails') {
        qy.setFromAxisAngle(ay, p.rotY * 0.08);
        quat.copy(qy);
        const stretch = p.scale * (0.7 + 0.45 * Math.sin(time * 2.2 + p.phase));
        scl.set(stretch, 1, 1);
      } else {
        qx.setFromAxisAngle(ax, p.rotX);
        qy.setFromAxisAngle(ay, p.rotY);
        qz.setFromAxisAngle(az, p.rotZ);
        quat.copy(qy).multiply(qx).multiply(qz);
        const pulse =
          options.preset === 'fireflies' || options.preset === 'magic_sparkles'
            ? Math.max(0.25, 0.65 + 0.6 * Math.sin(time * 3.4 + p.phase))
            : 1;
        scl.set(p.scale * pulse, p.scale * pulse, p.scale * pulse);
      }
      mat.compose(pos, quat, scl);
      mesh.setMatrixAt(i, mat);
    }
  };
  syncMatrices(0);

  return {
    preset: options.preset,
    mesh,
    count,
    update(dt: number, time: number, windX = 1.0, windZ = 0.35) {
      const safeDt = Math.min(0.05, Math.max(0, dt));
      const minX = center[0] - bounds[0];
      const maxX = center[0] + bounds[0];
      const minY = center[1] - bounds[1] * 0.45;
      const maxY = center[1] + bounds[1] * 0.85;
      const minZ = center[2] - bounds[2];
      const maxZ = center[2] + bounds[2];

      for (let i = 0; i < count; i++) {
        const p = states[i]!;
        if (options.preset === 'cherry_petals' || options.preset === 'drifting_leaves') {
          p.x += (p.vx * windX + Math.sin(time * 1.6 + p.phase) * 0.48) * safeDt;
          p.y += p.vy * safeDt;
          p.z += (p.vz + windZ * 0.7 + Math.cos(time * 1.4 + p.phase) * 0.38) * safeDt;
          p.rotX += p.spin * safeDt * 0.7;
          p.rotY += p.spin * safeDt * 0.9;
          p.rotZ += p.spin * safeDt * 0.55;
        } else if (options.preset === 'wind_trails') {
          p.x += (p.vx + windX * 2.2) * safeDt;
          p.z += windZ * 1.2 * safeDt;
          p.y += Math.sin(time * 1.8 + p.phase) * 0.25 * safeDt;
        } else {
          // fireflies or magic sparkles
          p.x += (Math.sin(time * 0.95 + p.phase) * 0.65 + windX * 0.15) * safeDt;
          p.y += (p.vy + Math.cos(time * 1.3 + p.phase * 1.3) * 0.32) * safeDt;
          p.z += (Math.cos(time * 0.85 + p.phase * 0.7) * 0.65 + windZ * 0.15) * safeDt;
          p.rotY += safeDt * 1.2;
        }

        if (p.x > maxX) p.x = minX;
        if (p.x < minX) p.x = maxX;
        if (p.z > maxZ) p.z = minZ;
        if (p.z < minZ) p.z = maxZ;
        if (p.y < minY) p.y = maxY;
        if (p.y > maxY) p.y = minY;
      }
      syncMatrices(time);
    },
    setColorHex(hex: number) {
      material.color.setHex(hex);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Returns pre-tuned ParticleEmitter options for waterfall mist, stylized campfires, or magic bursts.
 */
export function createStylizedParticleEmitterPreset(
  preset: 'waterfall_mist' | 'stylized_fire' | 'magic_sparkles',
  overrides: ParticleEmitterOptions = {},
): ParticleEmitter {
  if (preset === 'waterfall_mist') {
    return new ParticleEmitter({
      maxParticles: 160,
      emissionRate: 34,
      lifetime: [1.1, 2.2],
      speed: [0.6, 1.8],
      shape: 'box',
      boxExtents: [2.4, 0.5, 1.2],
      gravity: [0.15, 0.45, 0.2],
      drag: 0.75,
      startSize: 0.55,
      endSize: 1.85,
      color: 0xe6f7ff,
      opacity: 0.55,
      ...overrides,
    });
  }

  if (preset === 'stylized_fire') {
    return new ParticleEmitter({
      maxParticles: 120,
      emissionRate: 42,
      lifetime: [0.45, 0.95],
      speed: [1.2, 2.4],
      shape: 'cone',
      coneAngle: 0.28,
      shapeRadius: 0.25,
      gravity: [0, 0.6, 0],
      drag: 0.4,
      startSize: 0.42,
      endSize: 0.08,
      color: 0xffa042,
      opacity: 0.88,
      ...overrides,
    });
  }

  return new ParticleEmitter({
    maxParticles: 120,
    emissionRate: 28,
    lifetime: [0.8, 1.6],
    speed: [0.5, 1.5],
    shape: 'sphere',
    shapeRadius: 1.5,
    gravity: [0, 0.35, 0],
    drag: 0.6,
    startSize: 0.22,
    endSize: 0.04,
    color: 0x99f6ff,
    opacity: 0.92,
    ...overrides,
  });
}
