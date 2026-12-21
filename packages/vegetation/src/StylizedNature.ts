import { BufferAttribute, BufferGeometry } from '@aether3d/geometry';
import { MeshToonMaterial, type Material } from '@aether3d/materials';
import { Color, Matrix4, Quaternion, Vector3, clamp, lerp } from '@aether3d/math';
import { Group, InstancedMesh, Mesh } from '@aether3d/scene';
import { seededLcg } from './SurfaceScatterer.js';

export type SeasonalVariant = 'spring_sakura' | 'summer_lush' | 'autumn_maple' | 'winter_frost';
export type StylizedTreeSpecies = 'cherry_blossom' | 'japanese_pine' | 'broadleaf' | 'bamboo';

export interface SeasonPalette {
  readonly grassBase: number;
  readonly grassTip: number;
  readonly foliagePrimary: number;
  readonly foliageHighlight: number;
  readonly blossomPrimary: number;
  readonly blossomSubsurface: number;
  readonly pinePrimary: number;
  readonly pineHighlight: number;
  readonly flowerPrimary: number;
  readonly reedPrimary: number;
}

export const SEASONAL_NATURE_PALETTES: Record<SeasonalVariant, SeasonPalette> = {
  spring_sakura: {
    grassBase: 0x3b7d3c,
    grassTip: 0x87d15c,
    foliagePrimary: 0x5ab85c,
    foliageHighlight: 0x9ce37d,
    blossomPrimary: 0xffa8c7,
    blossomSubsurface: 0xffe0ec,
    pinePrimary: 0x2f7553,
    pineHighlight: 0x5ca876,
    flowerPrimary: 0xffe066,
    reedPrimary: 0x7cb85e,
  },
  summer_lush: {
    grassBase: 0x2d6e32,
    grassTip: 0x6ecc4e,
    foliagePrimary: 0x45a349,
    foliageHighlight: 0x8ad96a,
    blossomPrimary: 0xf7b8cf,
    blossomSubsurface: 0xffebf2,
    pinePrimary: 0x225c42,
    pineHighlight: 0x489167,
    flowerPrimary: 0xff9466,
    reedPrimary: 0x5da649,
  },
  autumn_maple: {
    grassBase: 0x6b5626,
    grassTip: 0xc98b3a,
    foliagePrimary: 0xd9562b,
    foliageHighlight: 0xf79d3d,
    blossomPrimary: 0xe64937,
    blossomSubsurface: 0xffb36b,
    pinePrimary: 0x2c6148,
    pineHighlight: 0x528562,
    flowerPrimary: 0xf5c84c,
    reedPrimary: 0xb88b44,
  },
  winter_frost: {
    grassBase: 0x5d746e,
    grassTip: 0xb2c9c7,
    foliagePrimary: 0xcadceb,
    foliageHighlight: 0xf2f7fc,
    blossomPrimary: 0xe3ecf5,
    blossomSubsurface: 0xffffff,
    pinePrimary: 0x355c59,
    pineHighlight: 0x89a8a8,
    flowerPrimary: 0xb8d9f5,
    reedPrimary: 0x8b968a,
  },
};

function mergeColoredParts(parts: readonly BufferGeometry[]): BufferGeometry {
  let totalVerts = 0;
  let totalIdx = 0;
  for (const part of parts) {
    const pos = part.getAttribute('position');
    if (!pos) continue;
    totalVerts += pos.count;
    totalIdx += part.index ? part.index.length : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIdx);

  let vOffset = 0;
  let iOffset = 0;
  for (const part of parts) {
    const pos = part.getAttribute('position');
    if (!pos) continue;
    const norm = part.getAttribute('normal');
    const uv = part.getAttribute('uv');
    const col = part.getAttribute('color');
    const count = pos.count;

    positions.set(pos.array.subarray(0, count * 3), vOffset * 3);
    if (norm) normals.set(norm.array.subarray(0, count * 3), vOffset * 3);
    else {
      for (let i = 0; i < count; i++) normals[(vOffset + i) * 3 + 1] = 1;
    }
    if (uv) uvs.set(uv.array.subarray(0, count * 2), vOffset * 2);
    if (col) colors.set(col.array.subarray(0, count * 3), vOffset * 3);
    else colors.fill(1, vOffset * 3, (vOffset + count) * 3);

    if (part.index) {
      for (let k = 0; k < part.index.length; k++) {
        indices[iOffset + k] = (part.index[k] ?? 0) + vOffset;
      }
      iOffset += part.index.length;
    } else {
      for (let k = 0; k < count; k++) {
        indices[iOffset + k] = vOffset + k;
      }
      iOffset += count;
    }
    vOffset += count;
    part.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.setAttribute('uv', new BufferAttribute(uvs, 2));
  merged.setAttribute('color', new BufferAttribute(colors, 3));
  merged.setIndex(indices);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createColoredPuffSphere(
  rx: number,
  ry: number,
  rz: number,
  ox: number,
  oy: number,
  oz: number,
  lowHex: number,
  highHex: number,
  radialSegments = 10,
  rings = 7,
  displaceSeed = 11,
  displaceAmp = 0.14,
): BufferGeometry {
  const rng = seededLcg(displaceSeed);
  const cols = radialSegments + 1;
  const rows = rings + 1;
  const vCount = cols * rows;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const colors = new Float32Array(vCount * 3);
  const indices: number[] = [];

  const lr = ((lowHex >> 16) & 255) / 255;
  const lg = ((lowHex >> 8) & 255) / 255;
  const lb = (lowHex & 255) / 255;
  const hr = ((highHex >> 16) & 255) / 255;
  const hg = ((highHex >> 8) & 255) / 255;
  const hb = (highHex & 255) / 255;

  for (let r = 0; r < rows; r++) {
    const v = r / rings;
    const phi = v * Math.PI;
    const sinP = Math.sin(phi);
    const cosP = Math.cos(phi);
    for (let c = 0; c < cols; c++) {
      const u = c / radialSegments;
      const theta = u * Math.PI * 2;
      const nx = sinP * Math.cos(theta);
      const ny = cosP;
      const nz = sinP * Math.sin(theta);

      const jitter = 1 + Math.sin(theta * 3 + phi * 2 + rng() * 0.25) * displaceAmp;
      const idx = r * cols + c;
      positions[idx * 3] = ox + nx * rx * jitter;
      positions[idx * 3 + 1] = oy + ny * ry * jitter;
      positions[idx * 3 + 2] = oz + nz * rz * jitter;

      // Soft stylized outward+upward normals for lush cel-shaded canopy continuity
      const sn = new Vector3(nx * 0.72, ny * 0.68 + 0.34, nz * 0.72).normalize();
      normals[idx * 3] = sn.x;
      normals[idx * 3 + 1] = sn.y;
      normals[idx * 3 + 2] = sn.z;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;

      const t = clamp(ny * 0.5 + 0.5, 0, 1);
      colors[idx * 3] = lerp(lr, hr, t);
      colors[idx * 3 + 1] = lerp(lg, hg, t);
      colors[idx * 3 + 2] = lerp(lb, hb, t);
    }
  }

  for (let r = 0; r < rings; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(indices);
  return geo;
}

function createCurvedBranchCylinder(
  baseRadius: number,
  topRadius: number,
  height: number,
  bendX: number,
  bendZ: number,
  offsetX = 0,
  offsetY = 0,
  offsetZ = 0,
  tiltX = 0,
  tiltZ = 0,
  lowHex = 0x4e3529,
  highHex = 0x7a5643,
  radialSegments = 7,
  heightSegments = 5,
): BufferGeometry {
  const cols = radialSegments + 1;
  const rows = heightSegments + 1;
  const vCount = cols * rows;
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const colors = new Float32Array(vCount * 3);
  const indices: number[] = [];

  const lr = ((lowHex >> 16) & 255) / 255;
  const lg = ((lowHex >> 8) & 255) / 255;
  const lb = (lowHex & 255) / 255;
  const hr = ((highHex >> 16) & 255) / 255;
  const hg = ((highHex >> 8) & 255) / 255;
  const hb = (highHex & 255) / 255;

  for (let r = 0; r < rows; r++) {
    const t = r / heightSegments;
    const y = t * height;
    const rad = lerp(baseRadius, topRadius, t);
    const cx = offsetX + Math.sin(t * Math.PI * 0.7) * bendX + t * tiltX * height;
    const cz = offsetZ + Math.sin(t * Math.PI * 0.7) * bendZ + t * tiltZ * height;
    const cy = offsetY + y;

    for (let c = 0; c < cols; c++) {
      const u = c / radialSegments;
      const theta = u * Math.PI * 2;
      const nx = Math.cos(theta);
      const nz = Math.sin(theta);
      const idx = r * cols + c;

      positions[idx * 3] = cx + nx * rad;
      positions[idx * 3 + 1] = cy;
      positions[idx * 3 + 2] = cz + nz * rad;

      normals[idx * 3] = nx;
      normals[idx * 3 + 1] = 0.12;
      normals[idx * 3 + 2] = nz;

      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = t;

      colors[idx * 3] = lerp(lr, hr, t);
      colors[idx * 3 + 1] = lerp(lg, hg, t);
      colors[idx * 3 + 2] = lerp(lb, hb, t);
    }
  }

  for (let r = 0; r < heightSegments; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('normal', new BufferAttribute(normals, 3));
  geo.setAttribute('uv', new BufferAttribute(uvs, 2));
  geo.setAttribute('color', new BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organic stylized cherry blossom crown of sculpted layered blossom clouds
 * with warm pink underside shadows and sunlit cream-pink tips.
 */
export function createStylizedCherryBlossomCrownGeometry(seed = 202, lowHex = 0xe87fa6, highHex = 0xffdbe8): BufferGeometry {
  const rng = seededLcg(seed);
  const clouds = [
    [0, 3.85, 0, 2.35, 1.15, 2.25],
    [-1.45, 3.45, 0.72, 1.72, 0.92, 1.68],
    [1.52, 3.55, -0.58, 1.82, 0.96, 1.74],
    [0.25, 3.25, 1.48, 1.55, 0.85, 1.55],
    [-0.55, 4.42, -0.45, 1.65, 0.88, 1.58],
    [0.95, 4.18, 0.78, 1.45, 0.82, 1.42],
  ] as const;
  const parts = clouds.map((c, idx) =>
    createColoredPuffSphere(
      c[3] * (0.94 + rng() * 0.14),
      c[4] * (0.94 + rng() * 0.14),
      c[5] * (0.94 + rng() * 0.14),
      c[0],
      c[1],
      c[2],
      lowHex,
      highHex,
      10,
      6,
      seed + idx * 31,
      0.16,
    ),
  );
  return mergeColoredParts(parts);
}

/**
 * Generates an organic stylized trunk + curved primary limbs for sakura/broadleaf/pine/bamboo.
 */
export function createStylizedTrunkGeometry(species: StylizedTreeSpecies = 'cherry_blossom'): BufferGeometry {
  if (species === 'bamboo') {
    const culms: BufferGeometry[] = [];
    const offsets: readonly [number, number, number, number][] = [
      [0, 0, 5.4, 0.09],
      [0.34, 0.22, 4.6, 0.075],
      [-0.28, 0.28, 4.9, 0.08],
      [-0.22, -0.3, 4.1, 0.07],
    ];
    for (const [ox, oz, h, r] of offsets) {
      culms.push(createCurvedBranchCylinder(r, r * 0.75, h, ox * 0.25, oz * 0.25, ox, 0, oz, 0, 0, 0x457d3e, 0x7cb85e, 6, 6));
    }
    return mergeColoredParts(culms);
  }

  if (species === 'japanese_pine') {
    const main = createCurvedBranchCylinder(0.28, 0.09, 4.8, 0.35, -0.18, 0, 0, 0, 0, 0, 0x4a3126, 0x755242, 7, 6);
    const arm1 = createCurvedBranchCylinder(0.11, 0.04, 1.9, -0.25, 0.1, -0.05, 2.5, 0, -0.55, 0.2, 0x4e3529, 0x785545, 6, 4);
    const arm2 = createCurvedBranchCylinder(0.1, 0.04, 1.7, 0.2, -0.1, 0.05, 3.2, 0, 0.52, -0.18, 0x4e3529, 0x785545, 6, 4);
    return mergeColoredParts([main, arm1, arm2]);
  }

  const trunk = createCurvedBranchCylinder(0.32, 0.13, 3.25, 0.26, 0.14, 0, 0, 0, 0, 0, 0x4f362b, 0x7a5949, 8, 5);
  const b1 = createCurvedBranchCylinder(0.14, 0.06, 1.65, -0.2, 0.15, 0.12, 2.15, 0.05, -0.48, 0.28, 0x543a2e, 0x7e5d4d, 6, 4);
  const b2 = createCurvedBranchCylinder(0.13, 0.05, 1.55, 0.18, -0.12, 0.12, 2.4, 0.05, 0.52, -0.22, 0x543a2e, 0x7e5d4d, 6, 4);
  const b3 = createCurvedBranchCylinder(0.11, 0.05, 1.35, 0.05, 0.22, 0.1, 2.3, 0.04, 0.12, 0.5, 0x543a2e, 0x7e5d4d, 6, 4);
  return mergeColoredParts([trunk, b1, b2, b3]);
}

/**
 * Generates tiered stylized Japanese Pine or Broadleaf canopy clusters.
 */
export function createStylizedFoliageCrownGeometry(
  species: 'japanese_pine' | 'broadleaf' | 'bamboo' = 'broadleaf',
  lowHex = 0x2d6b47,
  highHex = 0x78c776,
): BufferGeometry {
  if (species === 'bamboo') {
    const tufts: BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      tufts.push(
        createColoredPuffSphere(
          0.95,
          0.38,
          0.95,
          Math.cos(a) * 0.35,
          4.2 + (i % 2) * 0.65,
          Math.sin(a) * 0.35,
          lowHex,
          highHex,
          7,
          4,
          700 + i,
          0.22,
        ),
      );
    }
    return mergeColoredParts(tufts);
  }

  if (species === 'japanese_pine') {
    const pads = [
      createColoredPuffSphere(1.55, 0.45, 1.45, -1.05, 3.6, 0.35, lowHex, highHex, 9, 5, 301, 0.18),
      createColoredPuffSphere(1.45, 0.42, 1.38, 1.02, 4.15, -0.3, lowHex, highHex, 9, 5, 302, 0.18),
      createColoredPuffSphere(1.38, 0.46, 1.38, 0.08, 4.95, 0.05, lowHex, highHex, 9, 5, 303, 0.16),
      createColoredPuffSphere(0.95, 0.36, 0.95, 0.25, 5.45, -0.1, lowHex, highHex, 8, 4, 304, 0.15),
    ];
    return mergeColoredParts(pads);
  }

  // broadleaf
  const blobs = [
    createColoredPuffSphere(1.9, 1.28, 1.85, 0, 3.8, 0, lowHex, highHex, 10, 6, 401, 0.16),
    createColoredPuffSphere(1.42, 1.05, 1.4, -1.05, 3.35, 0.55, lowHex, highHex, 8, 5, 402, 0.16),
    createColoredPuffSphere(1.35, 0.98, 1.35, 1.08, 3.45, -0.5, lowHex, highHex, 8, 5, 403, 0.16),
    createColoredPuffSphere(1.25, 0.92, 1.25, 0.15, 4.55, 0.15, lowHex, highHex, 8, 5, 404, 0.14),
  ];
  return mergeColoredParts(blobs);
}

/**
 * Generates an organic multi-lobe stylized bush or shrub.
 */
export function createStylizedBushGeometry(lowHex = 0x2c693b, highHex = 0x76c762): BufferGeometry {
  return mergeColoredParts([
    createColoredPuffSphere(0.75, 0.56, 0.72, 0, 0.44, 0, lowHex, highHex, 8, 5, 501, 0.18),
    createColoredPuffSphere(0.54, 0.42, 0.52, -0.45, 0.34, 0.25, lowHex, highHex, 7, 4, 502, 0.18),
    createColoredPuffSphere(0.5, 0.4, 0.5, 0.44, 0.32, -0.22, lowHex, highHex, 7, 4, 503, 0.18),
  ]);
}

/**
 * Generates a cluster of wildflower blossoms atop short stems for meadow fields.
 */
export function createStylizedFlowerClumpGeometry(
  petalHex = 0xffd166,
  centerHex = 0xf4845f,
): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const spots: readonly [number, number, number][] = [
    [0, 0.36, 0],
    [-0.18, 0.28, 0.14],
    [0.19, 0.31, -0.12],
    [0.06, 0.25, 0.2],
  ];
  for (let i = 0; i < spots.length; i++) {
    const [sx, sy, sz] = spots[i]!;
    parts.push(createCurvedBranchCylinder(0.015, 0.01, sy, 0.02, 0.01, sx, 0, sz, 0, 0, 0x387a3d, 0x6ec259, 4, 2));
    parts.push(createColoredPuffSphere(0.11, 0.045, 0.11, sx, sy + 0.02, sz, centerHex, petalHex, 6, 3, 610 + i, 0.22));
  }
  return mergeColoredParts(parts);
}

/**
 * Generates a stylized clump of shoreline reeds & bulrush plumes for rivers and pond banks.
 */
export function createRiverReedClumpGeometry(stemHex = 0x427541, tipHex = 0x99cc66): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const reedDefs: readonly [number, number, number, number, number][] = [
    [0, 0, 1.35, 0.08, 0.05],
    [0.14, 0.08, 1.15, -0.1, 0.06],
    [-0.12, 0.1, 1.25, 0.06, -0.08],
    [0.08, -0.14, 0.98, 0.12, -0.05],
    [-0.1, -0.09, 1.45, -0.07, 0.09],
  ];
  for (let i = 0; i < reedDefs.length; i++) {
    const [ox, oz, h, lx, lz] = reedDefs[i]!;
    parts.push(createCurvedBranchCylinder(0.028, 0.008, h, lx, lz, ox, 0, oz, 0, 0, stemHex, tipHex, 4, 4));
    if (i % 2 === 0) {
      parts.push(createColoredPuffSphere(0.045, 0.14, 0.045, ox + lx * 0.9, h * 0.92, oz + lz * 0.9, 0x5c412c, 0x825e40, 5, 3, 750 + i, 0.08));
    }
  }
  return mergeColoredParts(parts);
}

/**
 * Generates a notched stylized water-lily pad with optional lotus blossom on top.
 */
export function createAquaticLilyPadGeometry(includeFlower = true): BufferGeometry {
  const segs = 12;
  const positions: number[] = [0, 0.015, 0];
  const normals: number[] = [0, 1, 0];
  const uvs: number[] = [0.5, 0.5];
  const colors: number[] = [0.22, 0.58, 0.34];
  const indices: number[] = [];

  const radius = 0.42;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 1.82; // leaves a cute V-notch in lily pad
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    positions.push(x, 0.012, z);
    normals.push(0, 1, 0);
    uvs.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5);
    colors.push(0.38, 0.78, 0.42);
    if (i > 0) {
      indices.push(0, i, i + 1);
    }
  }

  const pad = new BufferGeometry();
  pad.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  pad.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  pad.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  pad.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  pad.setIndex(indices);

  if (!includeFlower) return pad;
  const lotus = createColoredPuffSphere(0.11, 0.08, 0.11, 0.04, 0.075, -0.02, 0xf28aa8, 0xffeef4, 7, 4, 888, 0.2);
  return mergeColoredParts([pad, lotus]);
}

/**
 * Generates an arched stylized forest fern clump.
 */
export function createFernFrondClumpGeometry(lowHex = 0x2d693c, highHex = 0x72c45a): BufferGeometry {
  const fronds: BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const dx = Math.cos(a) * 0.42;
    const dz = Math.sin(a) * 0.42;
    fronds.push(
      createColoredPuffSphere(0.32, 0.06, 0.14, dx, 0.24 + (i % 2) * 0.06, dz, lowHex, highHex, 6, 3, 910 + i, 0.15),
    );
  }
  return mergeColoredParts(fronds);
}

/**
 * Generates a stylized faceted boulder with lush green moss painted onto top-facing vertices.
 */
export function createStylizedMossBoulderGeometry(
  seed = 412,
  stoneHex = 0x7a808c,
  mossHex = 0x529954,
): BufferGeometry {
  const base = createColoredPuffSphere(1.0, 0.72, 0.92, 0, 0.45, 0, stoneHex, stoneHex, 8, 5, seed, 0.26);
  const pos = base.getAttribute('position')!;
  const col = base.getAttribute('color')!;
  const mr = ((mossHex >> 16) & 255) / 255;
  const mg = ((mossHex >> 8) & 255) / 255;
  const mb = (mossHex & 255) / 255;
  const sr = ((stoneHex >> 16) & 255) / 255;
  const sg = ((stoneHex >> 8) & 255) / 255;
  const sb = (stoneHex & 255) / 255;

  base.computeVertexNormals();
  const norm = base.getAttribute('normal')!;
  for (let i = 0; i < pos.count; i++) {
    const ny = norm.array[i * 3 + 1] ?? 0;
    const mossMix = clamp((ny - 0.35) * 2.1, 0, 1);
    col.array[i * 3] = lerp(sr, mr, mossMix);
    col.array[i * 3 + 1] = lerp(sg, mg, mossMix);
    col.array[i * 3 + 2] = lerp(sb, mb, mossMix);
  }
  base.version++;
  return base;
}

/**
 * Generates a mossy fallen timber log prop for stylized forest floors and riverbanks.
 */
export function createFallenLogGeometry(length = 2.6, radius = 0.24): BufferGeometry {
  const trunk = createCurvedBranchCylinder(radius, radius * 0.85, length, 0.08, 0.05, -length * 0.5, radius * 0.72, 0, 0, 0, 0x5c4030, 0x7d5d46, 7, 4);
  // Rotate sideways onto Z axis
  const pos = trunk.getAttribute('position')!;
  const norm = trunk.getAttribute('normal')!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.array[i * 3]!;
    const y = pos.array[i * 3 + 1]!;
    pos.array[i * 3] = y;
    pos.array[i * 3 + 1] = Math.max(0.02, radius * 0.78 - x * 0.06);
  }
  trunk.computeVertexNormals();
  // Re-evaluate moss cap on upper side
  const col = trunk.getAttribute('color')!;
  for (let i = 0; i < norm.count; i++) {
    const ny = norm.array[i * 3 + 1] ?? 0;
    if (ny > 0.45) {
      const m = clamp((ny - 0.45) * 1.8, 0, 0.85);
      col.array[i * 3] = lerp(col.array[i * 3]!, 0.32, m);
      col.array[i * 3 + 1] = lerp(col.array[i * 3 + 1]!, 0.62, m);
      col.array[i * 3 + 2] = lerp(col.array[i * 3 + 2]!, 0.3, m);
    }
  }
  trunk.version++;
  return trunk;
}

export interface StylizedNatureScatterSpec {
  readonly width: number;
  readonly depth: number;
  readonly waterLevel: number;
  readonly pondCenter: readonly [number, number];
  readonly pondRadius: number;
  readonly season?: SeasonalVariant;
  readonly seed?: number;
  readonly sakuraCount?: number;
  readonly pineCount?: number;
  readonly broadleafCount?: number;
  readonly bushCount?: number;
  readonly flowerCount?: number;
  readonly reedCount?: number;
  readonly lilyCount?: number;
  readonly rockCount?: number;
  readonly fernCount?: number;
  readonly logCount?: number;
  readonly sampleHeight: (x: number, z: number) => number;
  readonly sampleSlope?: (x: number, z: number) => number;
  readonly samplePathMask?: (x: number, z: number) => number;
  readonly outlineScale?: number;
}

export interface AnimatedTreeRecord {
  readonly index: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotY: number;
  readonly scale: number;
  readonly phase: number;
}

export interface StylizedNatureLayerHandle {
  readonly root: Group;
  readonly season: SeasonalVariant;
  readonly instancedMeshes: readonly InstancedMesh[];
  readonly totalInstanceCount: number;
  readonly blossomMaterial: MeshToonMaterial;
  readonly foliageMaterial: MeshToonMaterial;
  readonly pineMaterial: MeshToonMaterial;
  readonly bushMaterial: MeshToonMaterial;
  readonly flowerMaterial: MeshToonMaterial;
  readonly reedMaterial: MeshToonMaterial;
  setSeason(season: SeasonalVariant): void;
  updateWind(time: number, strength?: number): void;
  dispose(): void;
}

/**
 * Generates and scatters complete multi-species stylized terrain vegetation (sakura trees,
 * pines, broadleaves, shrubs, wildflowers, river reeds, aquatic lilies, moss boulders, ferns, logs)
 * using GPU InstancedMesh batches with zero overlap over carved paths or water.
 */
export function createStylizedNatureLayer(spec: StylizedNatureScatterSpec): StylizedNatureLayerHandle {
  let currentSeason: SeasonalVariant = spec.season ?? 'spring_sakura';
  const pal = SEASONAL_NATURE_PALETTES[currentSeason];
  const rng = seededLcg(spec.seed ?? 5019);
  const outlineScale = spec.outlineScale ?? 1;

  const root = new Group();
  root.name = 'stylized-nature-layer';

  const trunkMat = new MeshToonMaterial({
    color: 0xffffff,
    toonStyle: 'painterly',
    bands: 3,
    rampSoftness: 0.16,
    shadowTint: 0x3b3048,
    rimColor: 0xffe4be,
    rimStrength: 0.24,
    outlineWidth: 0.75 * outlineScale,
    outlineColor: 0x261d26,
  });

  const blossomMat = new MeshToonMaterial({
    color: pal.blossomPrimary,
    toonStyle: 'painterly',
    bands: 4,
    rampSoftness: 0.22,
    shadowTint: 0x9c6591,
    rimColor: 0xfff5fa,
    rimStrength: 0.45,
    subsurface: 0.55,
    subsurfaceColor: pal.blossomSubsurface,
    painterlyBrushStrength: 0.2,
    outlineWidth: 0.45 * outlineScale,
    outlineColor: 0x4d2842,
  });

  const foliageMat = new MeshToonMaterial({
    color: pal.foliagePrimary,
    toonStyle: 'painterly',
    bands: 4,
    rampSoftness: 0.2,
    shadowTint: 0x346159,
    rimColor: 0xe6ffd1,
    rimStrength: 0.36,
    subsurface: 0.48,
    subsurfaceColor: pal.foliageHighlight,
    painterlyBrushStrength: 0.18,
    outlineWidth: 0,
  });

  const pineMat = new MeshToonMaterial({
    color: pal.pinePrimary,
    toonStyle: 'cel',
    bands: 4,
    rampSoftness: 0.14,
    shadowTint: 0x244252,
    rimColor: 0xd1f5c6,
    rimStrength: 0.3,
    subsurface: 0.25,
    subsurfaceColor: pal.pineHighlight,
    outlineWidth: 0,
  });

  const bushMat = new MeshToonMaterial({
    color: pal.foliagePrimary,
    toonStyle: 'painterly',
    bands: 3,
    rampSoftness: 0.2,
    shadowTint: 0x2d5452,
    rimColor: 0xdcf7b2,
    rimStrength: 0.32,
    subsurface: 0.35,
    subsurfaceColor: pal.foliageHighlight,
    outlineWidth: 0,
  });

  const flowerMat = new MeshToonMaterial({
    color: pal.flowerPrimary,
    toonStyle: 'cel',
    bands: 3,
    rampSoftness: 0.12,
    shadowTint: 0x695978,
    rimColor: 0xffffff,
    rimStrength: 0.4,
    subsurface: 0.4,
    subsurfaceColor: 0xfff4bf,
    outlineWidth: 0,
  });

  const reedMat = new MeshToonMaterial({
    color: pal.reedPrimary,
    toonStyle: 'cel',
    bands: 3,
    rampSoftness: 0.15,
    shadowTint: 0x2e544d,
    rimColor: 0xeaffbd,
    rimStrength: 0.34,
    subsurface: 0.42,
    subsurfaceColor: 0xb8eb75,
    outlineWidth: 0,
  });

  const rockMat = new MeshToonMaterial({
    color: 0xffffff,
    toonStyle: 'painterly',
    bands: 3,
    rampSoftness: 0.14,
    shadowTint: 0x45536b,
    rimColor: 0xdfe9f5,
    rimStrength: 0.22,
    painterlyBrushStrength: 0.22,
    outlineWidth: 0.65 * outlineScale,
    outlineColor: 0x232836,
  });

  const halfW = spec.width * 0.45;
  const halfD = spec.depth * 0.45;

  const findSpot = (
    maxSlope: number,
    minHeightOffset: number,
    maxHeightOffset = 22,
    avoidPath = true,
  ): { x: number; y: number; z: number } | null => {
    for (let attempt = 0; attempt < 28; attempt++) {
      const x = (rng() * 2 - 1) * halfW;
      const z = (rng() * 2 - 1) * halfD;
      const y = spec.sampleHeight(x, z);
      if (y < spec.waterLevel + minHeightOffset || y > spec.waterLevel + maxHeightOffset) continue;
      if (spec.sampleSlope && spec.sampleSlope(x, z) > maxSlope) continue;
      if (avoidPath && spec.samplePathMask && spec.samplePathMask(x, z) > 0.28) continue;
      return { x, y, z };
    }
    return null;
  };

  const instancedMeshes: InstancedMesh[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [trunkMat, blossomMat, foliageMat, pineMat, bushMat, flowerMat, reedMat, rockMat];
  let totalInstanceCount = 0;

  const makeBatch = (
    name: string,
    geo: BufferGeometry,
    mat: Material,
    placements: { x: number; y: number; z: number; rotY: number; scale: number }[],
    colorJitterFn?: (idx: number) => Color | null,
  ): { mesh: InstancedMesh; records: AnimatedTreeRecord[] } => {
    geometries.push(geo);
    const count = Math.max(1, placements.length);
    const im = new InstancedMesh(geo, mat, count);
    im.name = name;
    im.count = placements.length;
    im.castShadow = placements.length <= 240;
    im.receiveShadow = true;

    const m = new Matrix4();
    const q = new Quaternion();
    const p = new Vector3();
    const s = new Vector3();
    const yAxis = new Vector3(0, 1, 0);
    const records: AnimatedTreeRecord[] = [];

    for (let i = 0; i < placements.length; i++) {
      const pl = placements[i]!;
      p.set(pl.x, pl.y, pl.z);
      q.setFromAxisAngle(yAxis, pl.rotY);
      s.set(pl.scale, pl.scale, pl.scale);
      m.compose(p, q, s);
      im.setMatrixAt(i, m);
      if (colorJitterFn) {
        const col = colorJitterFn(i);
        if (col) im.setColorAt(i, col);
      }
      records.push({
        index: i,
        x: pl.x,
        y: pl.y,
        z: pl.z,
        rotY: pl.rotY,
        scale: pl.scale,
        phase: (pl.x * 0.17 + pl.z * 0.23) % (Math.PI * 2),
      });
    }
    root.add(im);
    instancedMeshes.push(im);
    totalInstanceCount += placements.length;
    return { mesh: im, records };
  };

  // 1. Cherry Blossom Trees (Sakura)
  const sakuraCount = spec.sakuraCount ?? 22;
  const sakuraPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < sakuraCount; i++) {
    const spot = findSpot(0.24, 0.35, 11);
    if (!spot) continue;
    sakuraPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.9 + rng() * 0.55 });
  }
  const sakuraTrunkBatch = makeBatch(
    'sakura-trunks',
    createStylizedTrunkGeometry('cherry_blossom'),
    trunkMat,
    sakuraPlacements,
  );
  const sakuraCrownBatch = makeBatch(
    'sakura-blossoms',
    createStylizedCherryBlossomCrownGeometry(202, 0xffffff, 0xffffff),
    blossomMat,
    sakuraPlacements,
    (i) => {
      const tint = 0.88 + (i % 5) * 0.04;
      return new Color(tint, tint * 0.96, tint);
    },
  );

  // 2. Japanese Pines (high ridges & hillside)
  const pineCount = spec.pineCount ?? 26;
  const pinePlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < pineCount; i++) {
    const spot = findSpot(0.32, 2.2, 24);
    if (!spot) continue;
    pinePlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.95 + rng() * 0.6 });
  }
  makeBatch('pine-trunks', createStylizedTrunkGeometry('japanese_pine'), trunkMat, pinePlacements);
  const pineCrownBatch = makeBatch(
    'pine-canopies',
    createStylizedFoliageCrownGeometry('japanese_pine', 0xcfdcd6, 0xffffff),
    pineMat,
    pinePlacements,
    (i) => new Color(0.88 + (i % 4) * 0.04, 0.95 + (i % 3) * 0.03, 0.92),
  );

  // 3. Broadleaf Trees
  const broadleafCount = spec.broadleafCount ?? 18;
  const broadleafPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < broadleafCount; i++) {
    const spot = findSpot(0.26, 0.5, 16);
    if (!spot) continue;
    broadleafPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.45 });
  }
  makeBatch('broadleaf-trunks', createStylizedTrunkGeometry('broadleaf'), trunkMat, broadleafPlacements);
  const broadleafCrownBatch = makeBatch(
    'broadleaf-canopies',
    createStylizedFoliageCrownGeometry('broadleaf', 0xd6e6d6, 0xffffff),
    foliageMat,
    broadleafPlacements,
  );

  // 4. Bushes, Wildflowers, Ferns
  const bushCount = spec.bushCount ?? 55;
  const bushPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < bushCount; i++) {
    const spot = findSpot(0.3, 0.25, 14);
    if (spot) bushPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.7 });
  }
  makeBatch('stylized-bushes', createStylizedBushGeometry(0xd2e3cf, 0xffffff), bushMat, bushPlacements);

  const flowerCount = spec.flowerCount ?? 95;
  const flowerPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < flowerCount; i++) {
    const spot = findSpot(0.22, 0.2, 8);
    if (spot) flowerPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.5 });
  }
  makeBatch('stylized-flowers', createStylizedFlowerClumpGeometry(0xffffff, 0xffd1d1), flowerMat, flowerPlacements, (i) =>
    i % 3 === 0 ? new Color(1.0, 0.76, 0.88) : i % 3 === 1 ? new Color(1.0, 0.92, 0.65) : new Color(0.86, 0.92, 1.0),
  );

  const fernCount = spec.fernCount ?? 48;
  const fernPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < fernCount; i++) {
    const spot = findSpot(0.32, 0.25, 10);
    if (spot) fernPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.5 });
  }
  makeBatch('stylized-ferns', createFernFrondClumpGeometry(0xb8d9bc, 0xffffff), bushMat, fernPlacements);

  // 5. Shoreline Reeds & Aquatic Lily Pads
  const reedCount = spec.reedCount ?? 56;
  const reedPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < reedCount * 4 && reedPlacements.length < reedCount; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = spec.pondRadius * (0.72 + rng() * 0.42);
    const x = spec.pondCenter[0] + Math.cos(angle) * rad;
    const z = spec.pondCenter[1] + Math.sin(angle) * rad;
    const h = spec.sampleHeight(x, z);
    if (Math.abs(h - spec.waterLevel) < 0.75) {
      reedPlacements.push({ x, y: h - 0.06, z, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.45 });
    }
  }
  makeBatch('river-reeds', createRiverReedClumpGeometry(0xd1e6cb, 0xffffff), reedMat, reedPlacements);

  const lilyCount = spec.lilyCount ?? 22;
  const lilyPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < lilyCount * 4 && lilyPlacements.length < lilyCount; i++) {
    const angle = rng() * Math.PI * 2;
    const rad = spec.pondRadius * (0.18 + rng() * 0.56);
    const x = spec.pondCenter[0] + Math.cos(angle) * rad;
    const z = spec.pondCenter[1] + Math.sin(angle) * rad;
    const h = spec.sampleHeight(x, z);
    if (h < spec.waterLevel - 0.15) {
      lilyPlacements.push({ x, y: spec.waterLevel + 0.03, z, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.5 });
    }
  }
  makeBatch('aquatic-lilies', createAquaticLilyPadGeometry(true), foliageMat, lilyPlacements);

  // 6. Moss Boulders & Fallen Logs
  const rockCount = spec.rockCount ?? 30;
  const rockPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < rockCount; i++) {
    const spot = findSpot(0.45, -0.25, 16);
    if (spot) rockPlacements.push({ x: spot.x, y: spot.y - 0.15, z: spot.z, rotY: rng() * Math.PI * 2, scale: 0.65 + rng() * 1.15 });
  }
  makeBatch('moss-boulders', createStylizedMossBoulderGeometry(412), rockMat, rockPlacements);

  const logCount = spec.logCount ?? 8;
  const logPlacements: { x: number; y: number; z: number; rotY: number; scale: number }[] = [];
  for (let i = 0; i < logCount; i++) {
    const spot = findSpot(0.18, 0.3, 10);
    if (spot) logPlacements.push({ ...spot, rotY: rng() * Math.PI * 2, scale: 0.85 + rng() * 0.35 });
  }
  makeBatch('fallen-logs', createFallenLogGeometry(2.6, 0.24), trunkMat, logPlacements);

  const matScratch = new Matrix4();
  const posScratch = new Vector3();
  const quatScratch = new Quaternion();
  const qRotY = new Quaternion();
  const qSway = new Quaternion();
  const scaleScratch = new Vector3();
  const yAxis = new Vector3(0, 1, 0);
  const zAxis = new Vector3(0, 0, 1);

  const animateCrownBatch = (batch: { mesh: InstancedMesh; records: AnimatedTreeRecord[] }, time: number, amp: number) => {
    for (const r of batch.records) {
      const sway = Math.sin(time * 1.55 + r.phase) * amp;
      qRotY.setFromAxisAngle(yAxis, r.rotY);
      qSway.setFromAxisAngle(zAxis, sway);
      quatScratch.copy(qRotY).multiply(qSway);
      posScratch.set(r.x, r.y, r.z);
      scaleScratch.set(r.scale, r.scale, r.scale);
      matScratch.compose(posScratch, quatScratch, scaleScratch);
      batch.mesh.setMatrixAt(r.index, matScratch);
    }
  };

  return {
    root,
    get season() {
      return currentSeason;
    },
    instancedMeshes,
    totalInstanceCount,
    blossomMaterial: blossomMat,
    foliageMaterial: foliageMat,
    pineMaterial: pineMat,
    bushMaterial: bushMat,
    flowerMaterial: flowerMat,
    reedMaterial: reedMat,
    setSeason(nextSeason: SeasonalVariant) {
      currentSeason = nextSeason;
      const p = SEASONAL_NATURE_PALETTES[nextSeason];
      blossomMat.color.setHex(p.blossomPrimary);
      blossomMat.subsurfaceColor.setHex(p.blossomSubsurface);
      foliageMat.color.setHex(p.foliagePrimary);
      foliageMat.subsurfaceColor.setHex(p.foliageHighlight);
      pineMat.color.setHex(p.pinePrimary);
      pineMat.subsurfaceColor.setHex(p.pineHighlight);
      bushMat.color.setHex(p.foliagePrimary);
      bushMat.subsurfaceColor.setHex(p.foliageHighlight);
      flowerMat.color.setHex(p.flowerPrimary);
      reedMat.color.setHex(p.reedPrimary);
    },
    updateWind(time: number, strength = 1) {
      const s = 0.035 * strength;
      animateCrownBatch(sakuraCrownBatch, time, s);
      animateCrownBatch(sakuraTrunkBatch, time, s * 0.25);
      animateCrownBatch(broadleafCrownBatch, time, s * 0.85);
      animateCrownBatch(pineCrownBatch, time, s * 0.5);
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
