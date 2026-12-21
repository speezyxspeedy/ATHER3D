import { BufferGeometry } from '@aether3d/geometry';
import { Vector3, clamp } from '@aether3d/math';
import { EditableMesh } from './EditableMesh.js';

export type BuildingKind = 'skyscraper' | 'residential' | 'industrial' | 'warehouse';
export type ArchitecturalStyle =
  | 'modern_glass'
  | 'brick_colonial'
  | 'brutalist_concrete'
  | 'corrugated_industrial'
  | 'stylized_town';

export interface InteriorRoomSpec {
  readonly id: string;
  readonly floorIndex: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly kind: 'lobby' | 'hallway' | 'office' | 'apartment' | 'storage' | 'stairwell';
}

export interface BuildingColliderBox {
  readonly minX: number;
  readonly minY: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxY: number;
  readonly maxZ: number;
}

export interface ProceduralBuildingOptions {
  readonly kind?: BuildingKind;
  readonly style?: ArchitecturalStyle;
  readonly width?: number;
  readonly depth?: number;
  readonly floors?: number;
  readonly floorHeight?: number;
  readonly wallThickness?: number;
  readonly windowsPerSide?: number;
  readonly includeInterior?: boolean;
  readonly includeBalconies?: boolean;
  readonly includeRooftopDetails?: boolean;
  readonly damageLevel?: number; // [0..1]
  readonly seed?: number;
}

export interface ProceduralBuildingAssembly {
  readonly kind: BuildingKind;
  readonly style: string;
  readonly totalHeight: number;
  readonly footprintWidth: number;
  readonly footprintDepth: number;
  readonly floors: number;
  readonly structureGeometry: BufferGeometry;
  readonly glassGeometry: BufferGeometry;
  readonly interiorGeometry: BufferGeometry;
  readonly rooftopGeometry: BufferGeometry;
  readonly rooms: readonly InteriorRoomSpec[];
  readonly colliders: readonly BuildingColliderBox[];
  readonly doorwayOrigin: Vector3;
  dispose(): void;
}

function appendBox(
  dst: EditableMesh,
  w: number,
  h: number,
  d: number,
  ox: number,
  oy: number,
  oz: number,
  bevel = 0,
): void {
  if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
  const part = EditableMesh.createBox(w, h, d);
  if (bevel > 0.002) {
    part.bevelAllEdges(Math.min(bevel, Math.min(w, h, d) * 0.12));
  }
  const baseV = dst.vertices.length;
  for (const v of part.vertices) {
    dst.vertices.push(new Vector3(v.x + ox, v.y + oy, v.z + oz));
  }
  for (const f of part.faces) {
    dst.faces.push({ vertices: f.vertices.map((vi) => vi + baseV) });
  }
}

function appendBoxCollider(
  out: BuildingColliderBox[],
  w: number,
  h: number,
  d: number,
  ox: number,
  oy: number,
  oz: number,
): void {
  out.push({
    minX: ox - w * 0.5,
    minY: oy - h * 0.5,
    minZ: oz - d * 0.5,
    maxX: ox + w * 0.5,
    maxY: oy + h * 0.5,
    maxZ: oz + d * 0.5,
  });
}

function hashStep(a: number, b: number, seed: number): number {
  let h = (Math.imul(a + 73, 374761393) + Math.imul(b + 19, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * Generates coherent, multi-part modular building geometries including doors,
 * recessed windows, floor slabs, interior partitioned rooms, interior stairs,
 * balconies, rooftop mechanical units, and optional structural damage.
 */
export function generateProceduralBuildingGeometry(
  options: ProceduralBuildingOptions = {},
): ProceduralBuildingAssembly {
  const kind: BuildingKind = options.kind ?? 'residential';
  const style = options.style ?? (kind === 'skyscraper' ? 'modern_glass' : kind === 'industrial' || kind === 'warehouse' ? 'corrugated_industrial' : 'brick_colonial');
  const width = Math.max(4, options.width ?? (kind === 'warehouse' ? 14 : kind === 'skyscraper' ? 12 : 9));
  const depth = Math.max(4, options.depth ?? (kind === 'warehouse' ? 18 : kind === 'skyscraper' ? 12 : 8.5));
  const defaultFloors = kind === 'skyscraper' ? 8 : kind === 'residential' ? 3 : kind === 'industrial' ? 2 : 1;
  const floors = Math.max(1, Math.min(24, Math.floor(options.floors ?? defaultFloors)));
  const floorHeight = Math.max(2.6, options.floorHeight ?? (kind === 'warehouse' ? 5.2 : 3.2));
  const wallT = Math.max(0.18, options.wallThickness ?? 0.34);
  const windowsPerSide = Math.max(1, Math.min(8, Math.floor(options.windowsPerSide ?? (kind === 'warehouse' ? 2 : 3))));
  const includeInterior = options.includeInterior ?? true;
  const includeBalconies = options.includeBalconies ?? kind === 'residential';
  const includeRooftop = options.includeRooftopDetails ?? true;
  const damage = clamp(options.damageLevel ?? 0, 0, 1);
  const seed = options.seed ?? 301;

  const structure = new EditableMesh();
  const glass = new EditableMesh();
  const interior = new EditableMesh();
  const rooftop = new EditableMesh();
  const rooms: InteriorRoomSpec[] = [];
  const colliders: BuildingColliderBox[] = [];

  const doorW = Math.min(width * 0.32, kind === 'warehouse' ? 3.2 : 1.7);
  const doorH = Math.min(floorHeight - 0.35, kind === 'warehouse' ? 3.6 : 2.35);

  for (let fl = 0; fl < floors; fl++) {
    const yBase = fl * floorHeight;
    const slabH = 0.24;
    const clearH = floorHeight - slabH;
    const stairCutW = includeInterior && floors > 1 ? Math.min(2.2, width * 0.26) : 0;
    const stairCutD = includeInterior && floors > 1 ? Math.min(3.2, depth * 0.32) : 0;

    // Floor slab (leaving stairwell bay open on upper floors)
    if (stairCutW > 0 && fl > 0) {
      appendBox(structure, width - stairCutW, slabH, depth, -stairCutW * 0.5, yBase + slabH * 0.5, 0, 0.015);
      appendBox(structure, stairCutW, slabH, depth - stairCutD, width * 0.5 - stairCutW * 0.5, yBase + slabH * 0.5, -stairCutD * 0.5, 0.01);
    } else {
      appendBox(structure, width, slabH, depth, 0, yBase + slabH * 0.5, 0, 0.015);
    }
    appendBoxCollider(colliders, width, slabH, depth, 0, yBase + slabH * 0.5, 0);

    // Side walls (left & right with recessed windows)
    for (const sideX of [-1, 1] as const) {
      const wx = sideX * (width * 0.5 - wallT * 0.5);
      const bayLen = (depth - wallT * 2) / windowsPerSide;
      for (let b = 0; b < windowsPerSide; b++) {
        const damageMissing = damage > 0.25 && hashStep(fl * 13 + b, sideX + 5, seed) < damage * 0.42;
        const cz = -depth * 0.5 + wallT + (b + 0.5) * bayLen;
        if (damageMissing) continue;

        const pierW = Math.max(0.28, bayLen * 0.22);
        const winSpan = Math.max(0.5, bayLen - pierW);
        const sillH = kind === 'skyscraper' ? 0.42 : 0.85;
        const headH = 0.48;
        const winH = Math.max(0.5, clearH - sillH - headH);

        appendBox(structure, wallT, clearH, pierW * 0.5, wx, yBase + slabH + clearH * 0.5, cz - bayLen * 0.5 + pierW * 0.25, 0.01);
        appendBox(structure, wallT, clearH, pierW * 0.5, wx, yBase + slabH + clearH * 0.5, cz + bayLen * 0.5 - pierW * 0.25, 0.01);
        appendBox(structure, wallT, sillH, winSpan, wx, yBase + slabH + sillH * 0.5, cz, 0.01);
        appendBox(structure, wallT, headH, winSpan, wx, yBase + slabH + sillH + winH + headH * 0.5, cz, 0.01);
        appendBox(glass, 0.06, winH, winSpan, wx, yBase + slabH + sillH + winH * 0.5, cz);
      }
      appendBoxCollider(colliders, wallT, clearH, depth, wx, yBase + slabH + clearH * 0.5, 0);
    }

    // Back wall (z = -depth / 2)
    appendBox(structure, width - wallT * 2, clearH, wallT, 0, yBase + slabH + clearH * 0.5, -depth * 0.5 + wallT * 0.5, 0.01);
    appendBoxCollider(colliders, width, clearH, wallT, 0, yBase + slabH + clearH * 0.5, -depth * 0.5 + wallT * 0.5);

    // Front wall (z = +depth / 2) with ground-floor entrance doorway
    const frontZ = depth * 0.5 - wallT * 0.5;
    if (fl === 0) {
      const sidePanelW = Math.max(0.4, (width - doorW) * 0.5);
      appendBox(structure, sidePanelW, clearH, wallT, -width * 0.5 + sidePanelW * 0.5, yBase + slabH + clearH * 0.5, frontZ, 0.015);
      appendBox(structure, sidePanelW, clearH, wallT, width * 0.5 - sidePanelW * 0.5, yBase + slabH + clearH * 0.5, frontZ, 0.015);
      const lintelH = Math.max(0.25, clearH - doorH);
      appendBox(structure, doorW, lintelH, wallT, 0, yBase + slabH + doorH + lintelH * 0.5, frontZ, 0.015);
      appendBoxCollider(colliders, sidePanelW, clearH, wallT, -width * 0.5 + sidePanelW * 0.5, yBase + slabH + clearH * 0.5, frontZ);
      appendBoxCollider(colliders, sidePanelW, clearH, wallT, width * 0.5 - sidePanelW * 0.5, yBase + slabH + clearH * 0.5, frontZ);
    } else {
      appendBox(structure, width - wallT * 2, clearH, wallT, 0, yBase + slabH + clearH * 0.5, frontZ, 0.01);
      appendBox(glass, width * 0.55, clearH * 0.5, 0.06, 0, yBase + slabH + clearH * 0.55, frontZ + 0.04);
      appendBoxCollider(colliders, width, clearH, wallT, 0, yBase + slabH + clearH * 0.5, frontZ);
    }

    // Balconies on upper residential floors
    if (includeBalconies && fl > 0 && kind === 'residential') {
      const balW = Math.min(width * 0.5, 3.4);
      const balD = 1.25;
      const bz = depth * 0.5 + balD * 0.5;
      appendBox(structure, balW, 0.18, balD, 0, yBase + 0.14, bz, 0.015);
      appendBox(structure, balW, 0.9, 0.1, 0, yBase + 0.65, bz + balD * 0.5 - 0.05, 0.01);
      appendBox(structure, 0.1, 0.9, balD, -balW * 0.5 + 0.05, yBase + 0.65, bz, 0.01);
      appendBox(structure, 0.1, 0.9, balD, balW * 0.5 - 0.05, yBase + 0.65, bz, 0.01);
    }

    // Interior partitions, doorway pass-through, and staircase
    if (includeInterior) {
      if (width > 6.5) {
        const partD = depth * 0.44;
        appendBox(interior, 0.16, clearH, partD, -width * 0.12, yBase + slabH + clearH * 0.5, -depth * 0.5 + wallT + partD * 0.5);
      }
      if (fl < floors - 1 && stairCutW > 0) {
        const steps = 8;
        const stepH = floorHeight / steps;
        const stepD = stairCutD / steps;
        for (let st = 0; st < steps; st++) {
          const sx = width * 0.5 - stairCutW * 0.5 - wallT * 0.5;
          const sy = yBase + slabH + (st + 0.5) * stepH;
          const sz = depth * 0.5 - wallT - stairCutD + (st + 0.5) * stepD;
          appendBox(interior, stairCutW - 0.25, stepH * 0.9, stepD * 1.05, sx, sy, sz);
        }
      }
      rooms.push({
        id: `floor_${fl}_main`,
        floorIndex: fl,
        minX: -width * 0.5 + wallT,
        maxX: width * 0.5 - wallT - stairCutW,
        minY: yBase + slabH,
        maxY: yBase + floorHeight,
        minZ: -depth * 0.5 + wallT,
        maxZ: depth * 0.5 - wallT,
        kind: fl === 0 ? (kind === 'warehouse' ? 'storage' : 'lobby') : kind === 'skyscraper' ? 'office' : 'apartment',
      });
    }
  }

  // Roof slab, parapet walls, and rooftop HVAC/antenna
  const roofY = floors * floorHeight;
  appendBox(structure, width + 0.2, 0.3, depth + 0.2, 0, roofY + 0.15, 0, 0.02);
  appendBoxCollider(colliders, width, 0.3, depth, 0, roofY + 0.15, 0);

  if (includeRooftop) {
    const paraH = 0.65;
    appendBox(rooftop, width + 0.2, paraH, 0.22, 0, roofY + 0.3 + paraH * 0.5, depth * 0.5, 0.01);
    appendBox(rooftop, width + 0.2, paraH, 0.22, 0, roofY + 0.3 + paraH * 0.5, -depth * 0.5, 0.01);
    appendBox(rooftop, 0.22, paraH, depth, -width * 0.5, roofY + 0.3 + paraH * 0.5, 0, 0.01);
    appendBox(rooftop, 0.22, paraH, depth, width * 0.5, roofY + 0.3 + paraH * 0.5, 0, 0.01);
    // HVAC unit & penthouse hatch
    appendBox(rooftop, Math.min(2.4, width * 0.28), 1.1, Math.min(2.0, depth * 0.24), -width * 0.2, roofY + 0.85, -depth * 0.15, 0.04);
    appendBox(rooftop, 0.14, kind === 'skyscraper' ? 4.2 : 1.8, 0.14, width * 0.22, roofY + (kind === 'skyscraper' ? 2.4 : 1.2), -depth * 0.2);
  }

  // Fallback tiny triangle if mesh ended up completely empty (e.g. damageLevel=1 or small warehouse)
  for (const m of [structure, glass, interior, rooftop]) {
    if (m.vertices.length === 0) appendBox(m, 0.02, 0.02, 0.02, 0, 0.01, 0);
  }

  const structureGeometry = structure.toBufferGeometry();
  const glassGeometry = glass.toBufferGeometry();
  const interiorGeometry = interior.toBufferGeometry();
  const rooftopGeometry = rooftop.toBufferGeometry();

  return {
    kind,
    style,
    totalHeight: roofY + (includeRooftop ? 1.5 : 0.3),
    footprintWidth: width,
    footprintDepth: depth,
    floors,
    structureGeometry,
    glassGeometry,
    interiorGeometry,
    rooftopGeometry,
    rooms,
    colliders,
    doorwayOrigin: new Vector3(0, 0.24, depth * 0.5),
    dispose() {
      structureGeometry.dispose();
      glassGeometry.dispose();
      interiorGeometry.dispose();
      rooftopGeometry.dispose();
    },
  };
}

export function createStreetBenchGeometry(): BufferGeometry {
  const m = new EditableMesh();
  appendBox(m, 1.8, 0.1, 0.52, 0, 0.46, 0, 0.02);
  appendBox(m, 1.8, 0.42, 0.08, 0, 0.72, -0.22, 0.02);
  appendBox(m, 0.12, 0.46, 0.46, -0.76, 0.23, 0, 0.01);
  appendBox(m, 0.12, 0.46, 0.46, 0.76, 0.23, 0, 0.01);
  return m.toBufferGeometry();
}

export function createBollardGeometry(height = 0.85, radius = 0.14): BufferGeometry {
  const m = new EditableMesh();
  const d = radius * 2;
  appendBox(m, d, height * 0.85, d, 0, height * 0.425, 0, radius * 0.35);
  appendBox(m, d * 1.12, height * 0.15, d * 1.12, 0, height * 0.925, 0, radius * 0.25);
  return m.toBufferGeometry();
}

export function createStreetSignGeometry(width = 1.6, height = 0.8, postHeight = 3.2): BufferGeometry {
  const m = new EditableMesh();
  appendBox(m, 0.1, postHeight, 0.1, 0, postHeight * 0.5, 0, 0.01);
  appendBox(m, width, height, 0.08, 0, postHeight - height * 0.45, 0.08, 0.02);
  return m.toBufferGeometry();
}
