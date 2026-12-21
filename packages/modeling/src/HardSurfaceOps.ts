import { BufferGeometry, createExtrudedBevelGeometry, createLatheProfileGeometry } from '@aether3d/geometry';
import { EditableMesh } from './EditableMesh.js';

export interface PanelGridOptions {
  width?: number;
  height?: number;
  depth?: number;
  cols?: number;
  rows?: number;
  seamInset?: number;
  seamDepth?: number;
}

/**
 * Builds a multi-cell beveled hard-surface hull/wall panel grid with recessed mechanical seams.
 */
export function createPanelGridWithSeams(options: PanelGridOptions = {}): EditableMesh {
  const width = options.width ?? 2.4;
  const height = options.height ?? 1.2;
  const depth = options.depth ?? 0.14;
  const cols = Math.max(1, Math.floor(options.cols ?? 3));
  const rows = Math.max(1, Math.floor(options.rows ?? 2));
  const seamInset = options.seamInset ?? 0.14;
  const seamDepth = options.seamDepth ?? 0.04;

  const mesh = new EditableMesh();
  const cellW = width / cols;
  const cellH = height / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const box = EditableMesh.createBox(cellW * 0.96, cellH * 0.96, depth);
      box.bevelFace(0, seamInset, seamDepth); // front beveled detail face
      const ox = (c + 0.5 - cols * 0.5) * cellW;
      const oy = (r + 0.5 - rows * 0.5) * cellH;
      const baseV = mesh.vertices.length;
      for (const v of box.vertices) {
        mesh.vertices.push(v.clone().set(v.x + ox, v.y + oy, v.z));
      }
      for (const f of box.faces) {
        mesh.faces.push({ vertices: f.vertices.map((vi) => vi + baseV) });
      }
    }
  }
  return mesh;
}

export interface HexFastenerOptions {
  headRadius?: number;
  headHeight?: number;
  shaftRadius?: number;
  shaftLength?: number;
}

/**
 * Generates a precision chamfered hex-head mechanical fastener (bolt & shaft) via lathe + bevel extrusion.
 */
export function createHexFastenerGeometry(options: HexFastenerOptions = {}): BufferGeometry {
  const headR = options.headRadius ?? 0.04;
  const headH = options.headHeight ?? 0.032;
  const shaftR = options.shaftRadius ?? 0.022;
  const shaftL = options.shaftLength ?? 0.08;

  return createLatheProfileGeometry(
    [
      { radius: 0.001, y: -shaftL },
      { radius: shaftR * 0.85, y: -shaftL },
      { radius: shaftR, y: -shaftL + 0.008 },
      { radius: shaftR, y: 0 },
      { radius: headR, y: 0 },
      { radius: headR, y: headH * 0.75 },
      { radius: headR * 0.78, y: headH },
      { radius: 0.001, y: headH },
    ],
    6,
  );
}

export interface LouverVentOptions {
  width?: number;
  height?: number;
  depth?: number;
  slats?: number;
}

/**
 * Builds a beveled cooling louver vent frame with angled ventilation slats.
 */
export function createLouverVentGeometry(options: LouverVentOptions = {}): BufferGeometry {
  const w = options.width ?? 0.6;
  const h = options.height ?? 0.36;
  const d = options.depth ?? 0.06;
  const slats = Math.max(2, Math.floor(options.slats ?? 5));

  const mesh = EditableMesh.createBox(w, h, d);
  mesh.bevelAllEdges(Math.min(w, h, d) * 0.22);

  // Add individual angled louver blades along the front face
  const slatH = (h * 0.72) / slats;
  for (let i = 0; i < slats; i++) {
    const sy = -h * 0.36 + (i + 0.5) * slatH;
    const blade = EditableMesh.createBox(w * 0.82, slatH * 0.45, d * 0.85);
    const tilt = 0.45;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    const vBase = mesh.vertices.length;
    for (const v of blade.vertices) {
      const ry = v.y * cos - v.z * sin;
      const rz = v.y * sin + v.z * cos;
      v.set(v.x, ry + sy, rz + d * 0.28);
      mesh.vertices.push(v);
    }
    for (const f of blade.faces) {
      mesh.faces.push({ vertices: f.vertices.map((vi) => vi + vBase) });
    }
  }

  return mesh.toBufferGeometry({ flatShaded: true });
}

export interface MechanicalFlangeOptions {
  outerRadius?: number;
  innerRadius?: number;
  thickness?: number;
  segments?: number;
}

/**
 * Builds a chamfered circular collar / mechanical flange around a bore hole.
 */
export function createMechanicalFlangeGeometry(options: MechanicalFlangeOptions = {}): BufferGeometry {
  const outerR = options.outerRadius ?? 0.28;
  const innerR = Math.min(outerR * 0.85, options.innerRadius ?? 0.14);
  const t = options.thickness ?? 0.06;
  const segs = Math.max(12, Math.floor(options.segments ?? 28));
  const halfT = t * 0.5;
  const cham = Math.min(halfT * 0.35, (outerR - innerR) * 0.18);

  return createLatheProfileGeometry(
    [
      { radius: innerR, y: -halfT + cham },
      { radius: innerR + cham, y: -halfT },
      { radius: outerR - cham, y: -halfT },
      { radius: outerR, y: -halfT + cham },
      { radius: outerR, y: halfT - cham },
      { radius: outerR - cham, y: halfT },
      { radius: innerR + cham, y: halfT },
      { radius: innerR, y: halfT - cham },
      { radius: innerR, y: -halfT + cham },
    ],
    segs,
  );
}

/**
 * Extrudes an arbitrary chamfered 2D hard-surface bracket silhouette.
 */
export function createChamferedBracketGeometry(
  contour: readonly { x: number; y: number }[],
  depth = 0.08,
  bevelSize = 0.012,
): BufferGeometry {
  return createExtrudedBevelGeometry(contour, depth, bevelSize);
}
