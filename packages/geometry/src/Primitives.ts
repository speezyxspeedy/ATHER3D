import { Vector3 } from '@aether3d/math';
import { BufferAttribute } from './BufferAttribute.js';
import { BufferGeometry } from './BufferGeometry.js';

export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1) {
    super();
    if (![width, height, depth].every(Number.isFinite) || !(width > 0 && height > 0 && depth > 0)) {
      throw new RangeError('Box dimensions must be finite and positive.');
    }
    const x = width / 2; const y = height / 2; const z = depth / 2;
    const faces = [
      [[x,-y,-z],[x,y,-z],[x,y,z],[x,-y,z],[1,0,0]],
      [[-x,-y,z],[-x,y,z],[-x,y,-z],[-x,-y,-z],[-1,0,0]],
      [[-x,y,-z],[-x,y,z],[x,y,z],[x,y,-z],[0,1,0]],
      [[-x,-y,z],[-x,-y,-z],[x,-y,-z],[x,-y,z],[0,-1,0]],
      [[x,-y,z],[x,y,z],[-x,y,z],[-x,-y,z],[0,0,1]],
      [[-x,-y,-z],[-x,y,-z],[x,y,-z],[x,-y,-z],[0,0,-1]],
    ] as const;
    const positions: number[] = []; const normals: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (const [a, b, c, d, normal] of faces) {
      const offset = positions.length / 3;
      for (const [point, uv] of [[a, [0, 0]], [b, [0, 1]], [c, [1, 1]], [d, [1, 0]]] as const) {
        positions.push(point[0], point[1], point[2]);
        normals.push(normal[0], normal[1], normal[2]);
        uvs.push(uv[0], uv[1]);
      }
      indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeBoundingSphere();
  }
}

export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, widthSegments = 1, heightSegments = 1) {
    super();
    validateSegments(width, widthSegments); validateSegments(height, heightSegments);
    const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let y = 0; y <= heightSegments; y++) {
      for (let x = 0; x <= widthSegments; x++) {
        const u = x / widthSegments; const v = y / heightSegments;
        positions.push((u - 0.5) * width, (0.5 - v) * height, 0);
        uvs.push(u, 1 - v);
      }
    }
    for (let y = 0; y < heightSegments; y++) {
      for (let x = 0; x < widthSegments; x++) {
        const a = y * (widthSegments + 1) + x; const b = a + widthSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

export class SphereGeometry extends BufferGeometry {
  constructor(radius = 0.5, widthSegments = 24, heightSegments = 16) {
    super();
    if (!Number.isFinite(radius) || !(radius > 0)) throw new RangeError('Sphere radius must be finite and positive.');
    validateSegments(1, widthSegments, 3); validateSegments(1, heightSegments, 2);
    const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let y = 0; y <= heightSegments; y++) {
      const v = y / heightSegments; const phi = v * Math.PI;
      for (let x = 0; x <= widthSegments; x++) {
        const u = x / widthSegments; const theta = u * Math.PI * 2;
        positions.push(
          -radius * Math.cos(theta) * Math.sin(phi),
          radius * Math.cos(phi),
          radius * Math.sin(theta) * Math.sin(phi),
        );
        uvs.push(u, 1 - v);
      }
    }
    for (let y = 0; y < heightSegments; y++) {
      for (let x = 0; x < widthSegments; x++) {
        const a = y * (widthSegments + 1) + x; const b = a + widthSegments + 1;
        if (y !== 0) indices.push(a, b, a + 1);
        if (y !== heightSegments - 1) indices.push(b, b + 1, a + 1);
      }
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

export class CylinderGeometry extends BufferGeometry {
  constructor(radiusTop = 0.5, radiusBottom = 0.5, height = 1, radialSegments = 24, heightSegments = 1) {
    super();
    if (![radiusTop, radiusBottom, height].every(Number.isFinite) ||
        !(radiusTop >= 0 && radiusBottom >= 0) || radiusTop + radiusBottom === 0 || !(height > 0)) {
      throw new RangeError('Cylinder radii and height must define a non-degenerate shape.');
    }
    validateSegments(1, radialSegments, 3); validateSegments(1, heightSegments);
    const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let y = 0; y <= heightSegments; y++) {
      const v = y / heightSegments;
      const radius = radiusTop + (radiusBottom - radiusTop) * v;
      for (let x = 0; x <= radialSegments; x++) {
        const theta = (x / radialSegments) * Math.PI * 2;
        positions.push(radius * Math.sin(theta), (0.5 - v) * height, radius * Math.cos(theta));
        uvs.push(x / radialSegments, 1 - v);
      }
    }
    for (let y = 0; y < heightSegments; y++) {
      for (let x = 0; x < radialSegments; x++) {
        const a = y * (radialSegments + 1) + x; const b = a + radialSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    if (radiusTop > 0) appendCap(positions, uvs, indices, radiusTop, height / 2, radialSegments, true);
    if (radiusBottom > 0) appendCap(positions, uvs, indices, radiusBottom, -height / 2, radialSegments, false);
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

export class ConeGeometry extends CylinderGeometry {
  constructor(radius = 0.5, height = 1, radialSegments = 24, heightSegments = 1) {
    super(0, radius, height, radialSegments, heightSegments);
  }
}

export class CircleGeometry extends BufferGeometry {
  constructor(radius = 0.5, segments = 32) {
    super();
    if (!Number.isFinite(radius) || !(radius > 0)) throw new RangeError('Circle radius must be finite and positive.');
    validateSegments(1, segments, 3);
    const positions = [0, 0, 0]; const uvs = [0.5, 0.5]; const indices: number[] = [];
    for (let i = 0; i <= segments; i++) {
      const theta = (i / segments) * Math.PI * 2;
      const x = Math.cos(theta) * radius; const y = Math.sin(theta) * radius;
      positions.push(x, y, 0);
      uvs.push(x / (2 * radius) + 0.5, y / (2 * radius) + 0.5);
      if (i < segments) indices.push(0, i + 1, i + 2);
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

export class RingGeometry extends BufferGeometry {
  constructor(innerRadius = 0.25, outerRadius = 0.5, thetaSegments = 32) {
    super();
    if (![innerRadius, outerRadius].every(Number.isFinite) || !(innerRadius >= 0) || !(outerRadius > innerRadius)) {
      throw new RangeError('Ring radii must be finite and outerRadius must exceed innerRadius.');
    }
    validateSegments(1, thetaSegments, 3);
    const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let i = 0; i <= thetaSegments; i++) {
      const theta = (i / thetaSegments) * Math.PI * 2;
      const cosine = Math.cos(theta); const sine = Math.sin(theta);
      positions.push(innerRadius * cosine, innerRadius * sine, 0, outerRadius * cosine, outerRadius * sine, 0);
      uvs.push(i / thetaSegments, 0, i / thetaSegments, 1);
      if (i < thetaSegments) {
        const inner = i * 2; const outer = inner + 1;
        indices.push(inner, outer, inner + 2, outer, outer + 2, inner + 2);
      }
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

export class TorusGeometry extends BufferGeometry {
  constructor(radius = 0.5, tube = 0.2, radialSegments = 12, tubularSegments = 48) {
    super();
    if (![radius, tube].every(Number.isFinite) || !(radius > 0) || !(tube > 0)) {
      throw new RangeError('Torus radius and tube must be finite and positive.');
    }
    validateSegments(1, radialSegments, 3); validateSegments(1, tubularSegments, 3);
    const positions: number[] = []; const uvs: number[] = []; const indices: number[] = [];
    for (let j = 0; j <= radialSegments; j++) {
      const v = j / radialSegments; const phi = v * Math.PI * 2;
      for (let i = 0; i <= tubularSegments; i++) {
        const u = i / tubularSegments; const theta = u * Math.PI * 2;
        const radial = radius + tube * Math.cos(phi);
        positions.push(radial * Math.cos(theta), radial * Math.sin(theta), tube * Math.sin(phi));
        uvs.push(u, v);
      }
    }
    for (let j = 0; j < radialSegments; j++) {
      for (let i = 0; i < tubularSegments; i++) {
        const a = j * (tubularSegments + 1) + i; const b = a + tubularSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeVertexNormals().computeBoundingSphere();
  }
}

function appendCap(
  positions: number[],
  uvs: number[],
  indices: number[],
  radius: number,
  y: number,
  segments: number,
  top: boolean,
): void {
  const center = positions.length / 3;
  positions.push(0, y, 0);
  uvs.push(0.5, 0.5);
  const ringStart = positions.length / 3;
  for (let i = 0; i < segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const x = radius * Math.sin(theta); const z = radius * Math.cos(theta);
    positions.push(x, y, z);
    uvs.push(x / (2 * radius) + 0.5, z / (2 * radius) + 0.5);
  }
  for (let i = 0; i < segments; i++) {
    const current = ringStart + i;
    const next = ringStart + ((i + 1) % segments);
    if (top) indices.push(center, current, next);
    else indices.push(center, next, current);
  }
}

export class CapsuleGeometry extends BufferGeometry {
  constructor(radius = 0.5, length = 1, capSegments = 6, radialSegments = 16) {
    super();
    validateSegments(radius, radialSegments, 3);
    validateSegments(length, capSegments, 1);

    const halfLength = length * 0.5;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Profile from bottom pole (y = -halfLength - radius) to top pole (y = +halfLength + radius)
    const profile: Array<{ y: number; r: number; ny: number; nr: number }> = [];
    for (let i = 0; i <= capSegments; i++) {
      const theta = (i / capSegments) * (Math.PI * 0.5);
      const ny = -Math.cos(theta);
      const nr = Math.sin(theta);
      profile.push({ y: -halfLength + ny * radius, r: nr * radius, ny, nr });
    }
    for (let i = 0; i <= capSegments; i++) {
      const theta = (i / capSegments) * (Math.PI * 0.5);
      const ny = Math.sin(theta);
      const nr = Math.cos(theta);
      profile.push({ y: halfLength + ny * radius, r: nr * radius, ny, nr });
    }

    const cols = radialSegments + 1;
    for (let row = 0; row < profile.length; row++) {
      const p = profile[row]!;
      const v = row / (profile.length - 1);
      for (let col = 0; col <= radialSegments; col++) {
        const u = col / radialSegments;
        const phi = u * Math.PI * 2;
        const cosPhi = Math.cos(phi);
        const sinPhi = Math.sin(phi);
        positions.push(p.r * cosPhi, p.y, p.r * sinPhi);
        normals.push(p.nr * cosPhi, p.ny, p.nr * sinPhi);
        uvs.push(u, v);
      }
    }

    for (let row = 0; row < profile.length - 1; row++) {
      for (let col = 0; col < radialSegments; col++) {
        const a = row * cols + col;
        const b = a + 1;
        const c = a + cols;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}

export class TorusKnotGeometry extends BufferGeometry {
  constructor(
    radius = 1,
    tube = 0.3,
    tubularSegments = 64,
    radialSegments = 12,
    p = 2,
    q = 3,
  ) {
    super();
    validateSegments(radius, tubularSegments, 3);
    validateSegments(tube, radialSegments, 3);

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const p1 = new Vector3();
    const p2 = new Vector3();
    const tangent = new Vector3();
    const normal = new Vector3();
    const binormal = new Vector3();

    const evalCurve = (u: number, out: Vector3): void => {
      const cu = Math.cos(u);
      const su = Math.sin(u);
      const quOverP = (q / p) * u;
      const cs = Math.cos(quOverP);
      out.set(
        radius * (2 + cs) * 0.5 * cu,
        radius * (2 + cs) * 0.5 * su,
        radius * Math.sin(quOverP) * 0.5,
      );
    };

    const cols = radialSegments + 1;
    for (let i = 0; i <= tubularSegments; i++) {
      const u = (i / tubularSegments) * p * Math.PI * 2;
      evalCurve(u, p1);
      evalCurve(u + 0.01, p2);
      tangent.copy(p2).sub(p1).normalize();
      normal.copy(p2).add(p1).normalize();
      binormal.copy(tangent).cross(normal).normalize();
      normal.copy(binormal).cross(tangent).normalize();

      for (let j = 0; j <= radialSegments; j++) {
        const v = (j / radialSegments) * Math.PI * 2;
        const cx = -tube * Math.cos(v);
        const cy = tube * Math.sin(v);
        const vx = p1.x + cx * normal.x + cy * binormal.x;
        const vy = p1.y + cx * normal.y + cy * binormal.y;
        const vz = p1.z + cx * normal.z + cy * binormal.z;
        positions.push(vx, vy, vz);

        const nx = vx - p1.x;
        const ny = vy - p1.y;
        const nz = vz - p1.z;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        normals.push(nx / nLen, ny / nLen, nz / nLen);
        uvs.push(i / tubularSegments, j / radialSegments);
      }
    }

    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * cols + j;
        const b = (i + 1) * cols + j;
        const c = (i + 1) * cols + (j + 1);
        const d = i * cols + (j + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    this.setIndex(indices);
    this.computeBoundingBox();
    this.computeBoundingSphere();
  }
}

function validateSegments(size: number, segments: number, minimum = 1): void {
  if (!Number.isFinite(size) || !(size > 0) || !Number.isInteger(segments) || segments < minimum) {
    throw new RangeError(`Geometry dimensions must be positive and segment count at least ${minimum}.`);
  }
}
