import {
  BufferAttribute,
  BufferGeometry,
  createBezierSurfaceGeometry,
  createExtrudedBevelGeometry,
} from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import type { VehicleClassId } from './VehicleCatalog.js';

interface BodyStation {
  zNorm: number; // -0.5 (rear) to +0.5 (front)
  bottomY: number; // normalized [0..1] of height
  waistY: number;
  deckY: number;
  widthScale: number;
  deckWidthScale: number;
}

export interface BodyStyleParams {
  noseY: number;
  hoodY: number;
  waistPeak: number;
  rearDeck: number;
  widthBias: number;
  cabinStartZ: number;
  cabinPeakRearZ: number;
  cabinPeakFrontZ: number;
  cabinEndZ: number;
  cabinBaseY: number;
  cabinWidthScale: number;
  isPickupBed: boolean;
}

export const BODY_STYLE_PARAMS: Record<VehicleClassId, BodyStyleParams> = {
  sports: {
    noseY: 0.28,
    hoodY: 0.48,
    waistPeak: 0.6,
    rearDeck: 0.62,
    widthBias: 1.0,
    cabinStartZ: -0.36,
    cabinPeakRearZ: -0.2,
    cabinPeakFrontZ: 0.02,
    cabinEndZ: 0.22,
    cabinBaseY: 0.56,
    cabinWidthScale: 0.78,
    isPickupBed: false,
  },
  supercar: {
    noseY: 0.24,
    hoodY: 0.44,
    waistPeak: 0.58,
    rearDeck: 0.62,
    widthBias: 1.02,
    cabinStartZ: -0.38,
    cabinPeakRearZ: -0.18,
    cabinPeakFrontZ: 0.05,
    cabinEndZ: 0.24,
    cabinBaseY: 0.54,
    cabinWidthScale: 0.77,
    isPickupBed: false,
  },
  hypercar: {
    noseY: 0.22,
    hoodY: 0.42,
    waistPeak: 0.57,
    rearDeck: 0.61,
    widthBias: 1.04,
    cabinStartZ: -0.39,
    cabinPeakRearZ: -0.17,
    cabinPeakFrontZ: 0.06,
    cabinEndZ: 0.25,
    cabinBaseY: 0.53,
    cabinWidthScale: 0.74,
    isPickupBed: false,
  },
  sedan: {
    noseY: 0.34,
    hoodY: 0.52,
    waistPeak: 0.61,
    rearDeck: 0.6,
    widthBias: 0.98,
    cabinStartZ: -0.34,
    cabinPeakRearZ: -0.22,
    cabinPeakFrontZ: 0.04,
    cabinEndZ: 0.2,
    cabinBaseY: 0.57,
    cabinWidthScale: 0.82,
    isPickupBed: false,
  },
  suv: {
    noseY: 0.48,
    hoodY: 0.58,
    waistPeak: 0.64,
    rearDeck: 0.64,
    widthBias: 1.0,
    cabinStartZ: -0.42,
    cabinPeakRearZ: -0.24,
    cabinPeakFrontZ: 0.08,
    cabinEndZ: 0.22,
    cabinBaseY: 0.58,
    cabinWidthScale: 0.85,
    isPickupBed: false,
  },
  truck: {
    noseY: 0.5,
    hoodY: 0.6,
    waistPeak: 0.64,
    rearDeck: 0.56,
    widthBias: 1.0,
    cabinStartZ: -0.14,
    cabinPeakRearZ: -0.1,
    cabinPeakFrontZ: 0.08,
    cabinEndZ: 0.22,
    cabinBaseY: 0.58,
    cabinWidthScale: 0.84,
    isPickupBed: true,
  },
  muscle: {
    noseY: 0.33,
    hoodY: 0.54,
    waistPeak: 0.63,
    rearDeck: 0.63,
    widthBias: 1.01,
    cabinStartZ: -0.34,
    cabinPeakRearZ: -0.19,
    cabinPeakFrontZ: 0.01,
    cabinEndZ: 0.19,
    cabinBaseY: 0.57,
    cabinWidthScale: 0.8,
    isPickupBed: false,
  },
  hatchback: {
    noseY: 0.34,
    hoodY: 0.52,
    waistPeak: 0.61,
    rearDeck: 0.62,
    widthBias: 0.97,
    cabinStartZ: -0.45,
    cabinPeakRearZ: -0.32,
    cabinPeakFrontZ: 0.03,
    cabinEndZ: 0.21,
    cabinBaseY: 0.57,
    cabinWidthScale: 0.83,
    isPickupBed: false,
  },
  classic: {
    noseY: 0.31,
    hoodY: 0.51,
    waistPeak: 0.59,
    rearDeck: 0.56,
    widthBias: 0.95,
    cabinStartZ: -0.31,
    cabinPeakRearZ: -0.16,
    cabinPeakFrontZ: 0.02,
    cabinEndZ: 0.17,
    cabinBaseY: 0.55,
    cabinWidthScale: 0.78,
    isPickupBed: false,
  },
  offroad: {
    noseY: 0.46,
    hoodY: 0.58,
    waistPeak: 0.64,
    rearDeck: 0.62,
    widthBias: 1.03,
    cabinStartZ: -0.4,
    cabinPeakRearZ: -0.22,
    cabinPeakFrontZ: 0.07,
    cabinEndZ: 0.21,
    cabinBaseY: 0.58,
    cabinWidthScale: 0.84,
    isPickupBed: false,
  },
  race: {
    noseY: 0.21,
    hoodY: 0.43,
    waistPeak: 0.58,
    rearDeck: 0.63,
    widthBias: 1.04,
    cabinStartZ: -0.37,
    cabinPeakRearZ: -0.19,
    cabinPeakFrontZ: 0.05,
    cabinEndZ: 0.24,
    cabinBaseY: 0.54,
    cabinWidthScale: 0.75,
    isPickupBed: false,
  },
};

function getLowerBodyStations(style: VehicleClassId): readonly BodyStation[] {
  const p = BODY_STYLE_PARAMS[style];
  const wb = p.widthBias;
  const bedRearDeck = p.isPickupBed ? p.rearDeck : p.rearDeck;
  const midRearDeck = p.isPickupBed ? p.rearDeck * 0.98 : p.waistPeak;

  return [
    { zNorm: -0.5, bottomY: 0.14, waistY: 0.42, deckY: bedRearDeck * 0.94, widthScale: 0.88 * wb, deckWidthScale: 0.76 * wb },
    { zNorm: -0.44, bottomY: 0.09, waistY: 0.48, deckY: bedRearDeck, widthScale: 0.96 * wb, deckWidthScale: 0.84 * wb },
    { zNorm: -0.34, bottomY: 0.07, waistY: 0.5, deckY: bedRearDeck, widthScale: 1.0 * wb, deckWidthScale: 0.86 * wb },
    { zNorm: -0.22, bottomY: 0.07, waistY: 0.48, deckY: midRearDeck, widthScale: 0.98 * wb, deckWidthScale: 0.86 * wb },
    { zNorm: -0.08, bottomY: 0.07, waistY: 0.45, deckY: p.waistPeak * 0.98, widthScale: 0.95 * wb, deckWidthScale: 0.86 * wb },
    { zNorm: 0.08, bottomY: 0.07, waistY: 0.45, deckY: p.waistPeak * 0.96, widthScale: 0.95 * wb, deckWidthScale: 0.86 * wb },
    { zNorm: 0.2, bottomY: 0.07, waistY: 0.46, deckY: p.hoodY + 0.04, widthScale: 0.97 * wb, deckWidthScale: 0.85 * wb },
    { zNorm: 0.32, bottomY: 0.07, waistY: 0.42, deckY: p.hoodY, widthScale: 0.99 * wb, deckWidthScale: 0.84 * wb },
    { zNorm: 0.42, bottomY: 0.08, waistY: 0.34, deckY: p.hoodY * 0.86, widthScale: 0.94 * wb, deckWidthScale: 0.78 * wb },
    { zNorm: 0.48, bottomY: 0.09, waistY: 0.24, deckY: p.noseY + 0.05, widthScale: 0.88 * wb, deckWidthScale: 0.72 * wb },
    { zNorm: 0.5, bottomY: 0.11, waistY: 0.2, deckY: p.noseY, widthScale: 0.82 * wb, deckWidthScale: 0.66 * wb },
  ];
}

function buildLoftedMesh(
  stations: readonly BodyStation[],
  lengthM: number,
  widthM: number,
  heightM: number,
  wheelbaseM: number,
  wheelRadiusM: number,
  withWheelArches: boolean,
): BufferGeometry {
  const halfW = widthM * 0.5;
  const halfWb = wheelbaseM * 0.5;
  const archRad = wheelRadiusM * 1.28;
  const ringPts = 8;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s]!;
    const z = st.zNorm * lengthM;

    let archLift = 0;
    if (withWheelArches) {
      const dFront = Math.abs(z - halfWb);
      const dRear = Math.abs(z + halfWb);
      const dWheel = Math.min(dFront, dRear);
      if (dWheel < archRad) {
        const t = 1 - dWheel / archRad;
        archLift = Math.sqrt(Math.max(0, t)) * wheelRadiusM * 0.78;
      }
    }

    const yBot = st.bottomY * heightM + archLift;
    const yWaist = Math.max(yBot + 0.04, st.waistY * heightM);
    const yDeck = Math.max(yWaist + 0.03, st.deckY * heightM);
    const wLower = halfW * st.widthScale * 0.94;
    const wWaist = halfW * st.widthScale;
    const wDeck = halfW * st.deckWidthScale;

    const ring: Array<[number, number]> = [
      [-wLower, yBot],
      [-wWaist, (yBot + yWaist) * 0.55],
      [-wWaist * 0.96, yWaist],
      [-wDeck, yDeck],
      [wDeck, yDeck],
      [wWaist * 0.96, yWaist],
      [wWaist, (yBot + yWaist) * 0.55],
      [wLower, yBot],
    ];

    for (let p = 0; p < ringPts; p++) {
      const [rx, ry] = ring[p]!;
      positions.push(rx, ry, z);
      uvs.push(p / (ringPts - 1), st.zNorm + 0.5);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const r0 = s * ringPts;
    const r1 = (s + 1) * ringPts;
    for (let p = 0; p < ringPts; p++) {
      const pNext = (p + 1) % ringPts;
      const a = r0 + p;
      const b = r0 + pNext;
      const c = r1 + pNext;
      const d = r1 + p;
      indices.push(a, d, c, a, c, b);
    }
  }

  const rearCenterIdx = positions.length / 3;
  const stRear = stations[0]!;
  positions.push(0, ((stRear.bottomY + stRear.deckY) * 0.5) * heightM, stRear.zNorm * lengthM);
  uvs.push(0.5, 0);
  for (let p = 0; p < ringPts; p++) {
    indices.push(rearCenterIdx, p, (p + 1) % ringPts);
  }

  const frontCenterIdx = positions.length / 3;
  const stFront = stations[stations.length - 1]!;
  const fBase = (stations.length - 1) * ringPts;
  positions.push(0, ((stFront.bottomY + stFront.deckY) * 0.5) * heightM, stFront.zNorm * lengthM);
  uvs.push(0.5, 1);
  for (let p = 0; p < ringPts; p++) {
    indices.push(frontCenterIdx, fBase + ((p + 1) % ringPts), fBase + p);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * High-detail sculpted lower automotive body with flared fenders & wheel-well arches across all 11 vehicle classes.
 */
export function createSculptedCarBodyGeometry(
  style: VehicleClassId,
  lengthM: number,
  widthM: number,
  heightM: number,
  wheelbaseM: number,
  wheelRadiusM: number,
): BufferGeometry {
  const stations = getLowerBodyStations(style);
  return buildLoftedMesh(stations, lengthM, widthM, heightM, wheelbaseM, wheelRadiusM, true);
}

/**
 * Separate sculpted glasshouse cabin geometry (raked windshield + side windows + fastback/utility rear glass).
 */
export function createSculptedCabinGeometry(
  style: VehicleClassId,
  lengthM: number,
  widthM: number,
  heightM: number,
): BufferGeometry {
  const p = BODY_STYLE_PARAMS[style];
  const stations: readonly BodyStation[] = [
    { zNorm: p.cabinStartZ, bottomY: p.cabinBaseY, waistY: p.cabinBaseY + 0.14, deckY: style === 'hatchback' || style === 'suv' || style === 'offroad' ? 0.94 : 0.75, widthScale: p.cabinWidthScale, deckWidthScale: p.cabinWidthScale - 0.08 },
    { zNorm: p.cabinPeakRearZ, bottomY: p.cabinBaseY, waistY: 0.78, deckY: 0.97, widthScale: p.cabinWidthScale + 0.02, deckWidthScale: p.cabinWidthScale - 0.09 },
    { zNorm: p.cabinPeakFrontZ, bottomY: p.cabinBaseY, waistY: 0.78, deckY: 0.98, widthScale: p.cabinWidthScale + 0.02, deckWidthScale: p.cabinWidthScale - 0.09 },
    { zNorm: p.cabinEndZ, bottomY: p.cabinBaseY - 0.03, waistY: 0.62, deckY: 0.67, widthScale: p.cabinWidthScale, deckWidthScale: p.cabinWidthScale - 0.06 },
  ];

  return buildLoftedMesh(stations, lengthM, widthM, heightM, 0, 0, false);
}

/**
 * Hinged bicubic Bezier hood panel with crown camber & muscle/aero taper.
 * Origin sits at the rear cowl hinge so negative X-rotation swings the front lip upward.
 */
export function createBezierHoodPanelGeometry(
  style: VehicleClassId,
  lengthM: number,
  widthM: number,
  heightM: number,
): BufferGeometry {
  const p = BODY_STYLE_PARAMS[style];
  const halfW = widthM * p.widthBias * 0.41;
  const hoodLen = lengthM * 0.28;
  const dropY = Math.max(0.06, (p.hoodY - p.noseY) * heightM * 0.85);
  const bulge = style === 'muscle' ? 0.055 : style === 'supercar' || style === 'hypercar' ? 0.028 : 0.038;

  const uCoords = [-1, -0.35, 0.35, 1] as const;
  const vCoords = [0, 0.34, 0.72, 1] as const;
  const grid: Vector3[][] = [];

  for (let iu = 0; iu < 4; iu++) {
    const ux = uCoords[iu]!;
    const isCenter = iu === 1 || iu === 2;
    const row: Vector3[] = [];
    for (let jv = 0; jv < 4; jv++) {
      const vz = vCoords[jv]!;
      const taper = 1 - 0.14 * vz;
      const x = ux * halfW * taper;
      const z = vz * hoodLen;
      const crown = isCenter ? bulge * (1 - 0.35 * vz) : 0;
      const y = crown - Math.pow(vz, 1.3) * dropY;
      row.push(new Vector3(x, y, z));
    }
    grid.push(row);
  }

  return createBezierSurfaceGeometry(grid, 12, 12);
}

/**
 * Class-A double-crowned bicubic Bezier roof cap matching the glasshouse roofline.
 */
export function createBezierRoofPanelGeometry(
  style: VehicleClassId,
  lengthM: number,
  widthM: number,
): BufferGeometry {
  const p = BODY_STYLE_PARAMS[style];
  const halfW = widthM * p.cabinWidthScale * 0.42;
  const roofLen = Math.max(0.45, (p.cabinPeakFrontZ - p.cabinPeakRearZ) * lengthM * 1.15);

  const uCoords = [-1, -0.35, 0.35, 1] as const;
  const vCoords = [-0.5, -0.17, 0.17, 0.5] as const;
  const grid: Vector3[][] = [];

  for (let iu = 0; iu < 4; iu++) {
    const ux = uCoords[iu]!;
    const isCenterU = iu === 1 || iu === 2;
    const row: Vector3[] = [];
    for (let jv = 0; jv < 4; jv++) {
      const vz = vCoords[jv]!;
      const isCenterV = jv === 1 || jv === 2;
      const x = ux * halfW * (1 - Math.abs(vz) * 0.08);
      const z = vz * roofLen;
      const y = (isCenterU ? 0.032 : 0) + (isCenterV ? 0.018 : 0);
      row.push(new Vector3(x, y, z));
    }
    grid.push(row);
  }

  return createBezierSurfaceGeometry(grid, 10, 10);
}

/**
 * Extruded & chamfered multi-piston brake caliper geometry sized to the wheel radius.
 */
export function createBrakeCaliperGeometry(wheelRadiusM: number): BufferGeometry {
  const s = Math.max(0.75, wheelRadiusM / 0.35);
  const contour = [
    { x: -0.04 * s, y: -0.075 * s },
    { x: 0.04 * s, y: -0.085 * s },
    { x: 0.07 * s, y: -0.03 * s },
    { x: 0.07 * s, y: 0.03 * s },
    { x: 0.04 * s, y: 0.085 * s },
    { x: -0.04 * s, y: 0.075 * s },
    { x: -0.055 * s, y: 0.025 * s },
    { x: -0.055 * s, y: -0.025 * s },
  ];
  return createExtrudedBevelGeometry(contour, 0.072 * s, 0.012 * s);
}
