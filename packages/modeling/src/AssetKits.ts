import { BufferGeometry } from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import { EditableMesh } from './EditableMesh.js';

export interface ModularWallOptions {
  width?: number;
  height?: number;
  thickness?: number;
  hasWindow?: boolean;
  windowWidth?: number;
  windowHeight?: number;
  windowSillHeight?: number;
  plinthHeight?: number;
  corniceHeight?: number;
  uvScale?: number;
}

export interface StaircaseOptions {
  width?: number;
  height?: number;
  depth?: number;
  steps?: number;
  includeStringers?: boolean;
  uvScale?: number;
}

export interface BarricadeTrussOptions {
  width?: number;
  height?: number;
  depth?: number;
  postThickness?: number;
  uvScale?: number;
}

export interface StratifiedRockOptions {
  radiusX?: number;
  radiusY?: number;
  radiusZ?: number;
  subdivisions?: number;
  seed?: number;
  ridgeStrength?: number;
  uvScale?: number;
}

function appendBoxPart(
  dst: EditableMesh,
  width: number,
  height: number,
  depth: number,
  ox: number,
  oy: number,
  oz: number,
  bevelAmount = 0,
): void {
  const part = EditableMesh.createBox(width, height, depth);
  if (bevelAmount > 0) {
    part.bevelAllEdges(bevelAmount);
  }
  const baseV = dst.vertices.length;
  for (const v of part.vertices) {
    dst.vertices.push(new Vector3(v.x + ox, v.y + oy, v.z + oz));
  }
  for (const f of part.faces) {
    dst.faces.push({ vertices: f.vertices.map((vi) => vi + baseV) });
  }
}

/**
 * Generates a detailed architectural wall section centered around `x=0, y=[0..height], z=0`,
 * featuring plinth trim, top cornice, and optional 3D recessed window cutout + beveled sill.
 */
export function createModularBuildingWallGeometry(options: ModularWallOptions = {}): BufferGeometry {
  const width = Math.max(0.8, options.width ?? 4.0);
  const height = Math.max(1.2, options.height ?? 3.2);
  const thickness = Math.max(0.1, options.thickness ?? 0.34);
  const hasWindow = options.hasWindow ?? true;
  const plinthH = Math.max(0, options.plinthHeight ?? 0.24);
  const corniceH = Math.max(0, options.corniceHeight ?? 0.22);
  const bevel = Math.min(thickness * 0.1, 0.025);

  const mesh = new EditableMesh();

  if (plinthH > 0) {
    appendBoxPart(mesh, width + 0.06, plinthH, thickness + 0.08, 0, plinthH * 0.5, 0, bevel);
  }
  if (corniceH > 0) {
    appendBoxPart(mesh, width + 0.08, corniceH, thickness + 0.12, 0, height - corniceH * 0.5, 0, bevel);
  }

  const bodyMinY = plinthH;
  const bodyMaxY = height - corniceH;
  const bodyH = Math.max(0.4, bodyMaxY - bodyMinY);

  if (!hasWindow) {
    appendBoxPart(mesh, width, bodyH, thickness, 0, bodyMinY + bodyH * 0.5, 0, bevel);
  } else {
    const winW = Math.min(width * 0.72, Math.max(0.45, options.windowWidth ?? width * 0.42));
    const winH = Math.min(bodyH * 0.75, Math.max(0.45, options.windowHeight ?? bodyH * 0.46));
    const sillTopY = Math.min(
      bodyMaxY - winH - 0.15,
      Math.max(bodyMinY + 0.15, options.windowSillHeight ?? (bodyMinY + bodyH * 0.24)),
    );
    const headerBotY = sillTopY + winH;
    const spandrelH = sillTopY - bodyMinY;
    const headerH = bodyMaxY - headerBotY;
    const pierW = (width - winW) * 0.5;

    if (spandrelH > 0.02) {
      appendBoxPart(mesh, width, spandrelH, thickness, 0, bodyMinY + spandrelH * 0.5, 0, bevel * 0.6);
    }
    if (headerH > 0.02) {
      appendBoxPart(mesh, width, headerH, thickness, 0, headerBotY + headerH * 0.5, 0, bevel * 0.6);
    }
    if (pierW > 0.02) {
      appendBoxPart(mesh, pierW, winH, thickness, -(winW + pierW) * 0.5, sillTopY + winH * 0.5, 0, bevel * 0.6);
      appendBoxPart(mesh, pierW, winH, thickness, (winW + pierW) * 0.5, sillTopY + winH * 0.5, 0, bevel * 0.6);
    }

    // Window sill + side jambs + lintel trim
    appendBoxPart(mesh, winW + 0.14, 0.08, thickness + 0.12, 0, sillTopY + 0.02, 0, 0.012);
    appendBoxPart(mesh, winW + 0.14, 0.09, thickness + 0.08, 0, headerBotY - 0.02, 0, 0.012);
    appendBoxPart(mesh, 0.06, winH, thickness + 0.06, -winW * 0.5 + 0.03, sillTopY + winH * 0.5, 0, 0.01);
    appendBoxPart(mesh, 0.06, winH, thickness + 0.06, winW * 0.5 - 0.03, sillTopY + winH * 0.5, 0, 0.01);
  }

  return mesh.toBufferGeometry({ flatShaded: true, uvScale: options.uvScale ?? 0.5 });
}

/**
 * Generates a chamfered multi-step architectural staircase ascending along +Y as Z decreases from +depth/2 to -depth/2.
 */
export function createStaircaseGeometry(options: StaircaseOptions = {}): BufferGeometry {
  const width = Math.max(0.5, options.width ?? 2.2);
  const height = Math.max(0.3, options.height ?? 3.0);
  const depth = Math.max(0.5, options.depth ?? 4.2);
  const steps = Math.max(2, Math.floor(options.steps ?? 12));
  const includeStringers = options.includeStringers ?? true;

  const mesh = new EditableMesh();
  const stepH = height / steps;
  const stepD = depth / steps;
  const bevel = Math.min(stepH * 0.15, stepD * 0.12, 0.018);

  for (let i = 0; i < steps; i++) {
    const colH = stepH * (i + 1);
    const zPos = depth * 0.5 - (i + 0.5) * stepD;
    appendBoxPart(mesh, width, colH, stepD * 1.02, 0, colH * 0.5, zPos, bevel);
  }

  if (includeStringers) {
    const sideW = Math.min(0.14, width * 0.08);
    const xOff = width * 0.5 + sideW * 0.5;
    for (const side of [-1, 1]) {
      appendBoxPart(mesh, sideW, height * 0.5, depth, side * xOff, height * 0.25, 0, bevel);
    }
  }

  return mesh.toBufferGeometry({ flatShaded: true, uvScale: options.uvScale ?? 0.7 });
}

/**
 * Generates an industrial heavy structural fortification barrier / truss frame.
 */
export function createBarricadeTrussGeometry(options: BarricadeTrussOptions = {}): BufferGeometry {
  const width = Math.max(0.8, options.width ?? 2.6);
  const height = Math.max(0.5, options.height ?? 1.25);
  const depth = Math.max(0.25, options.depth ?? 0.65);
  const postT = Math.min(height * 0.2, options.postThickness ?? 0.14);
  const bevel = postT * 0.16;

  const mesh = new EditableMesh();
  // Base skids
  appendBoxPart(mesh, width, postT, depth, 0, postT * 0.5, 0, bevel);
  // Corner uprights
  for (const sx of [-1, 1]) {
    appendBoxPart(mesh, postT, height - postT, postT * 1.4, sx * (width * 0.5 - postT * 0.5), height * 0.5 + postT * 0.25, 0, bevel);
  }
  // Upper armor beam & mid-rail
  appendBoxPart(mesh, width, postT * 1.2, postT * 1.5, 0, height - postT * 0.6, 0, bevel);
  appendBoxPart(mesh, width - postT * 2, postT * 0.8, postT, 0, height * 0.52, 0, bevel * 0.8);

  return mesh.toBufferGeometry({ flatShaded: true, uvScale: options.uvScale ?? 0.8 });
}

/**
 * Generates an organic stratified boulder/rock outcrop via subdivided EditableMesh displacement.
 */
export function createStratifiedRockGeometry(options: StratifiedRockOptions = {}): BufferGeometry {
  const rx = options.radiusX ?? 1.4;
  const ry = options.radiusY ?? 0.9;
  const rz = options.radiusZ ?? 1.1;
  const subdivs = Math.max(1, Math.min(3, Math.floor(options.subdivisions ?? 2)));
  const seed = options.seed ?? 17;
  const ridgeStrength = options.ridgeStrength ?? 0.28;

  const rock = EditableMesh.createBox(1.8, 1.8, 1.8);
  rock.subdivideCatmullClark(subdivs);

  for (const v of rock.vertices) {
    const dir = v.clone().normalize();
    const strata = Math.sin(dir.y * 10.5 + seed * 0.7) * 0.11;
    const facets = Math.cos(dir.x * 5.2 + dir.z * 4.7 + seed * 1.3) * Math.sin(dir.z * 6.1 - seed * 0.5);
    const displace = 1.0 + strata + facets * ridgeStrength;
    const flatBottom = dir.y < -0.25 ? 0.65 : 1.0;
    v.set(
      dir.x * rx * displace,
      dir.y * ry * displace * flatBottom + ry * 0.35,
      dir.z * rz * displace,
    );
  }

  return rock.toBufferGeometry({ flatShaded: false, uvScale: options.uvScale ?? 0.6 });
}
