import { Vector3 } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';
import {
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  TorusKnotGeometry,
} from './Primitives.js';
import { createLatheProfileGeometry, type LatheProfilePoint } from './SurfaceModeling.js';

export interface CreateBoxOptions {
  size?: number;
  width?: number;
  height?: number;
  depth?: number;
}

export interface CreateSphereOptions {
  diameter?: number;
  radius?: number;
  segments?: number;
  widthSegments?: number;
  heightSegments?: number;
}

export interface CreateGroundOptions {
  width?: number;
  height?: number;
  depth?: number;
  subdivisions?: number;
  subdivisionsX?: number;
  subdivisionsY?: number;
}

export interface CreateCylinderOptions {
  height?: number;
  diameter?: number;
  diameterTop?: number;
  diameterBottom?: number;
  tessellation?: number;
  subdivisions?: number;
}

export interface CreateTorusOptions {
  diameter?: number;
  thickness?: number;
  tessellation?: number;
  radialSegments?: number;
}

export interface CreateCapsuleOptions {
  radius?: number;
  height?: number;
  tessellation?: number;
  capSubdivisions?: number;
}

export interface CreateTubeOptions {
  path: readonly Vector3[];
  radius?: number;
  tessellation?: number;
  cap?: boolean;
}

export interface CreateLatheOptions {
  shape: readonly LatheProfilePoint[];
  tessellation?: number;
  arc?: number;
}

/**
 * Babylon.js-style static geometry factory returning native Aether3D BufferGeometry instances.
 * Pairs alongside Three.js-style geometry constructors (BoxGeometry, SphereGeometry, etc.).
 */
export const MeshBuilder = {
  CreateBox(options: CreateBoxOptions = {}): BufferGeometry {
    const s = options.size ?? 1;
    return new BoxGeometry(options.width ?? s, options.height ?? s, options.depth ?? s);
  },

  CreateSphere(options: CreateSphereOptions = {}): BufferGeometry {
    const r = options.radius ?? (options.diameter !== undefined ? options.diameter * 0.5 : 0.5);
    const seg = options.segments ?? 24;
    return new SphereGeometry(r, options.widthSegments ?? seg, options.heightSegments ?? Math.max(8, Math.round(seg * 0.66)));
  },

  /**
   * Builds a horizontal XZ ground plane rotated cleanly from PlaneGeometry with upward +Y normals.
   */
  CreateGround(options: CreateGroundOptions = {}): BufferGeometry {
    const width = options.width ?? 10;
    const depth = options.depth ?? options.height ?? 10;
    const segX = options.subdivisionsX ?? options.subdivisions ?? 1;
    const segY = options.subdivisionsY ?? options.subdivisions ?? 1;
    const geo = new PlaneGeometry(width, depth, segX, segY);
    const pos = geo.getAttribute('position');
    const norm = geo.getAttribute('normal');
    if (pos) {
      const a = pos.array;
      for (let i = 0; i < pos.count; i++) {
        const y = a[i * 3 + 1]!;
        a[i * 3 + 1] = 0;
        a[i * 3 + 2] = -y;
      }
    }
    if (norm) {
      const n = norm.array;
      for (let i = 0; i < norm.count; i++) {
        n[i * 3] = 0;
        n[i * 3 + 1] = 1;
        n[i * 3 + 2] = 0;
      }
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  },

  CreatePlane(width = 1, height = 1, subdivisionsX = 1, subdivisionsY = 1): BufferGeometry {
    return new PlaneGeometry(width, height, subdivisionsX, subdivisionsY);
  },

  CreateCylinder(options: CreateCylinderOptions = {}): BufferGeometry {
    const d = options.diameter ?? 1;
    const rTop = (options.diameterTop ?? d) * 0.5;
    const rBot = (options.diameterBottom ?? d) * 0.5;
    return new CylinderGeometry(
      rTop,
      rBot,
      options.height ?? 2,
      options.tessellation ?? 24,
      options.subdivisions ?? 1,
    );
  },

  CreateCone(radius = 0.5, height = 1, tessellation = 24): BufferGeometry {
    return new ConeGeometry(radius, height, tessellation, 1);
  },

  CreateDisc(radius = 0.5, tessellation = 32): BufferGeometry {
    return new CircleGeometry(radius, tessellation);
  },

  CreateTorus(options: CreateTorusOptions = {}): BufferGeometry {
    const d = options.diameter ?? 1;
    const thick = options.thickness ?? 0.25;
    return new TorusGeometry(
      d * 0.5,
      thick * 0.5,
      options.radialSegments ?? 12,
      options.tessellation ?? 32,
    );
  },

  CreateCapsule(options: CreateCapsuleOptions = {}): BufferGeometry {
    const radius = options.radius ?? 0.25;
    const height = options.height ?? 1.0;
    const length = Math.max(0.01, height - radius * 2);
    return new CapsuleGeometry(radius, length, options.capSubdivisions ?? 6, options.tessellation ?? 16);
  },

  CreateTorusKnot(radius = 0.5, tube = 0.16, tubularSegments = 64, radialSegments = 12): BufferGeometry {
    return new TorusKnotGeometry(radius, tube, tubularSegments, radialSegments);
  },

  CreateLathe(options: CreateLatheOptions): BufferGeometry {
    return createLatheProfileGeometry(
      options.shape,
      options.tessellation ?? 24,
      (options.arc ?? 1) * Math.PI * 2,
    );
  },

  /**
   * Builds a smooth swept tube along a 3D spline path using parallel-transport frames
   * (Bishop frames) to prevent twisting across vertical inflection points.
   */
  CreateTube(options: CreateTubeOptions): BufferGeometry {
    const path = options.path;
    if (path.length < 2) {
      throw new RangeError('MeshBuilder.CreateTube requires at least 2 path points.');
    }
    const radius = options.radius ?? 0.12;
    const segs = Math.max(3, Math.floor(options.tessellation ?? 12));
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const tangents: Vector3[] = [];
    for (let i = 0; i < path.length; i++) {
      const prev = path[Math.max(0, i - 1)]!;
      const next = path[Math.min(path.length - 1, i + 1)]!;
      const t = next.clone().sub(prev);
      if (t.lengthSquared() < 1e-10) t.set(0, 1, 0);
      else t.normalize();
      tangents.push(t);
    }

    // Initial orthonormal frame via parallel transport
    const t0 = tangents[0]!;
    const ref = Math.abs(t0.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    let normal = ref.clone().cross(t0).normalize();
    let binormal = t0.clone().cross(normal).normalize();

    for (let i = 0; i < path.length; i++) {
      const pt = path[i]!;
      const tangent = tangents[i]!;
      if (i > 0) {
        // Project previous normal orthogonal to current tangent
        const dotTN = tangent.dot(normal);
        normal = normal.clone().sub(tangent.clone().multiplyScalar(dotTN));
        if (normal.lengthSquared() < 1e-8) {
          const alt = Math.abs(tangent.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
          normal = alt.cross(tangent).normalize();
        } else {
          normal.normalize();
        }
        binormal = tangent.clone().cross(normal).normalize();
      }

      const v = i / (path.length - 1);
      for (let j = 0; j <= segs; j++) {
        const u = j / segs;
        const theta = u * Math.PI * 2;
        const c = Math.cos(theta) * radius;
        const s = Math.sin(theta) * radius;
        positions.push(
          pt.x + normal.x * c + binormal.x * s,
          pt.y + normal.y * c + binormal.y * s,
          pt.z + normal.z * c + binormal.z * s,
        );
        uvs.push(u, v);
      }
    }

    const ringStride = segs + 1;
    for (let i = 0; i < path.length - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * ringStride + j;
        const b = (i + 1) * ringStride + j;
        const c = (i + 1) * ringStride + (j + 1);
        const d = i * ringStride + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    if (options.cap) {
      const startCenter = positions.length / 3;
      const pStart = path[0]!;
      positions.push(pStart.x, pStart.y, pStart.z);
      uvs.push(0.5, 0);
      for (let j = 0; j < segs; j++) {
        indices.push(startCenter, j + 1, j);
      }

      const endCenter = positions.length / 3;
      const pEnd = path[path.length - 1]!;
      const endOffset = (path.length - 1) * ringStride;
      positions.push(pEnd.x, pEnd.y, pEnd.z);
      uvs.push(0.5, 1);
      for (let j = 0; j < segs; j++) {
        indices.push(endCenter, endOffset + j, endOffset + j + 1);
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  },
};
