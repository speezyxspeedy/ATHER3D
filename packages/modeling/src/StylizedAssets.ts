import { BufferGeometry, generateGeometryLodLevels } from '@aether3d/geometry';
import { Vector3 } from '@aether3d/math';
import { EditableMesh } from './EditableMesh.js';

function appendPartBox(
  dst: EditableMesh,
  w: number,
  h: number,
  d: number,
  ox: number,
  oy: number,
  oz: number,
  rotZ = 0,
  rotX = 0,
  bevel = 0,
): void {
  if (w <= 0.005 || h <= 0.005 || d <= 0.005) return;
  const part = EditableMesh.createBox(w, h, d);
  if (bevel > 0.002) {
    part.bevelAllEdges(Math.min(bevel, Math.min(w, h, d) * 0.14));
  }
  const cosZ = Math.cos(rotZ);
  const sinZ = Math.sin(rotZ);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  const baseV = dst.vertices.length;
  for (const v of part.vertices) {
    // Rotate Z then X then translate
    const xz = v.x * cosZ - v.y * sinZ;
    const yz = v.x * sinZ + v.y * cosZ;
    const yx = yz * cosX - v.z * sinX;
    const zx = yz * sinX + v.z * cosX;
    dst.vertices.push(new Vector3(xz + ox, yx + oy, zx + oz));
  }
  for (const f of part.faces) {
    dst.faces.push({ vertices: f.vertices.map((vi) => vi + baseV) });
  }
}

function appendPartCylinder(
  dst: EditableMesh,
  radiusBottom: number,
  radiusTop: number,
  height: number,
  ox: number,
  oy: number,
  oz: number,
  radialSegments = 10,
  leanX = 0,
): void {
  const cols = radialSegments;
  const ring0 = dst.vertices.length;
  for (let i = 0; i < cols; i++) {
    const a = (i / cols) * Math.PI * 2;
    dst.vertices.push(
      new Vector3(
        ox + Math.cos(a) * radiusBottom,
        oy,
        oz + Math.sin(a) * radiusBottom,
      ),
    );
  }
  const ring1 = dst.vertices.length;
  for (let i = 0; i < cols; i++) {
    const a = (i / cols) * Math.PI * 2;
    dst.vertices.push(
      new Vector3(
        ox + leanX + Math.cos(a) * radiusTop,
        oy + height,
        oz + Math.sin(a) * radiusTop,
      ),
    );
  }
  for (let i = 0; i < cols; i++) {
    const next = (i + 1) % cols;
    dst.faces.push({
      vertices: [ring0 + i, ring1 + i, ring1 + next, ring0 + next],
    });
  }
  // Caps
  const bottomFace: number[] = [];
  const topFace: number[] = [];
  for (let i = 0; i < cols; i++) {
    bottomFace.push(ring0 + (cols - 1 - i));
    topFace.push(ring1 + i);
  }
  dst.faces.push({ vertices: bottomFace });
  dst.faces.push({ vertices: topFace });
}

function appendSweptRoofTier(
  dst: EditableMesh,
  width: number,
  depth: number,
  height: number,
  oy: number,
  upturn = 0.24,
): void {
  // Multi-segment swept hip roof with upturned eaves corners for iconic Japanese silhouette
  const tierBase = new EditableMesh();
  const baseHalfW = width * 0.5;
  const baseHalfD = depth * 0.5;
  const topHalfW = width * 0.16;
  const topHalfD = depth * 0.16;

  const corners: readonly [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const baseIdx = tierBase.vertices.length;
  for (const [sx, sz] of corners) {
    tierBase.vertices.push(new Vector3(sx * baseHalfW, oy + upturn, sz * baseHalfD));
  }
  // Mid eaves waist for gentle concave sweep
  const midIdx = tierBase.vertices.length;
  for (const [sx, sz] of corners) {
    tierBase.vertices.push(new Vector3(sx * width * 0.34, oy + height * 0.38, sz * depth * 0.34));
  }
  const topIdx = tierBase.vertices.length;
  for (const [sx, sz] of corners) {
    tierBase.vertices.push(new Vector3(sx * topHalfW, oy + height, sz * topHalfD));
  }

  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    tierBase.faces.push({ vertices: [baseIdx + i, baseIdx + n, midIdx + n, midIdx + i] });
    tierBase.faces.push({ vertices: [midIdx + i, midIdx + n, topIdx + n, topIdx + i] });
  }
  tierBase.faces.push({ vertices: [topIdx, topIdx + 3, topIdx + 2, topIdx + 1] });
  tierBase.faces.push({ vertices: [baseIdx, baseIdx + 1, baseIdx + 2, baseIdx + 3] });

  const vOffset = dst.vertices.length;
  for (const v of tierBase.vertices) dst.vertices.push(v);
  for (const f of tierBase.faces) {
    dst.faces.push({ vertices: f.vertices.map((vi) => vi + vOffset) });
  }
}

export interface ToriiGateOptions {
  readonly spanWidth?: number;
  readonly height?: number;
  readonly pillarRadius?: number;
}

export interface ToriiGateAssembly {
  readonly frameGeometry: BufferGeometry;
  readonly roofGeometry: BufferGeometry;
  readonly stoneBaseGeometry: BufferGeometry;
  readonly clearanceWidth: number;
  readonly totalHeight: number;
  dispose(): void;
}

/**
 * Generates a traditional Japanese Vermilion Torii Gate with stone plinths (kamebara),
 * inward-tilted pillars (hashira), tie-beam (nuki), center plaque (gakuzuka), and swept dark kasagi cap.
 */
export function createToriiGateAssembly(options: ToriiGateOptions = {}): ToriiGateAssembly {
  const spanWidth = Math.max(2.6, options.spanWidth ?? 4.6);
  const height = Math.max(3.2, options.height ?? 5.4);
  const pillarRadius = Math.max(0.14, options.pillarRadius ?? 0.24);

  const frame = new EditableMesh();
  const roof = new EditableMesh();
  const stone = new EditableMesh();

  const halfSpan = spanWidth * 0.5;
  const plinthH = 0.55;
  // Kamebara stone bases
  appendPartCylinder(stone, pillarRadius * 1.65, pillarRadius * 1.32, plinthH, -halfSpan, 0, 0, 10);
  appendPartCylinder(stone, pillarRadius * 1.65, pillarRadius * 1.32, plinthH, halfSpan, 0, 0, 10);

  // Hashira main pillars leaning subtly inward
  const lean = pillarRadius * 0.45;
  appendPartCylinder(frame, pillarRadius, pillarRadius * 0.88, height - 0.55, -halfSpan, plinthH * 0.88, 0, 12, lean);
  appendPartCylinder(frame, pillarRadius, pillarRadius * 0.88, height - 0.55, halfSpan, plinthH * 0.88, 0, 12, -lean);

  // Nuki horizontal tie beam + Shimaki upper lintel + Gakuzuka nameplate + Kusabi wedges
  appendPartBox(frame, spanWidth * 1.32, pillarRadius * 0.9, pillarRadius * 0.72, 0, height * 0.72, 0, 0, 0, 0.02);
  appendPartBox(frame, spanWidth * 1.48, pillarRadius * 1.1, pillarRadius * 1.1, 0, height * 0.91, 0, 0, 0, 0.02);
  appendPartBox(frame, spanWidth * 0.22, height * 0.2, pillarRadius * 0.85, 0, height * 0.81, 0, 0, 0, 0.02);
  appendPartBox(frame, pillarRadius * 0.75, pillarRadius * 0.6, pillarRadius * 0.9, -halfSpan + lean, height * 0.72, 0);
  appendPartBox(frame, pillarRadius * 0.75, pillarRadius * 0.6, pillarRadius * 0.9, halfSpan - lean, height * 0.72, 0);

  // Dark slate Kasagi swept upturned top beam + side curved eaves
  const topW = spanWidth * 1.62;
  appendPartBox(roof, topW * 0.56, pillarRadius * 0.95, pillarRadius * 1.65, 0, height * 0.97, 0, 0, 0, 0.03);
  appendPartBox(roof, topW * 0.28, pillarRadius * 0.85, pillarRadius * 1.55, -topW * 0.37, height * 0.99, 0, -0.14, 0, 0.03);
  appendPartBox(roof, topW * 0.28, pillarRadius * 0.85, pillarRadius * 1.55, topW * 0.37, height * 0.99, 0, 0.14, 0, 0.03);

  const frameGeometry = frame.toBufferGeometry();
  const roofGeometry = roof.toBufferGeometry();
  const stoneBaseGeometry = stone.toBufferGeometry();

  return {
    frameGeometry,
    roofGeometry,
    stoneBaseGeometry,
    clearanceWidth: spanWidth - pillarRadius * 2,
    totalHeight: height + pillarRadius,
    dispose() {
      frameGeometry.dispose();
      roofGeometry.dispose();
      stoneBaseGeometry.dispose();
    },
  };
}

export interface JapanesePagodaOptions {
  readonly tiers?: number;
  readonly baseWidth?: number;
  readonly baseDepth?: number;
  readonly tierHeight?: number;
}

export interface JapanesePagodaAssembly {
  readonly wallGeometry: BufferGeometry;
  readonly woodFrameGeometry: BufferGeometry;
  readonly roofGeometry: BufferGeometry;
  readonly stoneBaseGeometry: BufferGeometry;
  readonly spireGeometry: BufferGeometry;
  readonly totalHeight: number;
  dispose(): void;
}

/**
 * Generates a stylized multi-tier Japanese Pagoda / Shrine Pavilion with stone terrace,
 * corner posts, shoji walls, cascading upturned curved roofs, and bronze sorin spire.
 */
export function createJapanesePagodaAssembly(options: JapanesePagodaOptions = {}): JapanesePagodaAssembly {
  const tiers = Math.max(1, Math.min(5, Math.floor(options.tiers ?? 3)));
  const baseWidth = Math.max(3.6, options.baseWidth ?? 6.8);
  const baseDepth = Math.max(3.6, options.baseDepth ?? 6.8);
  const tierHeight = Math.max(1.8, options.tierHeight ?? 2.35);

  const wall = new EditableMesh();
  const wood = new EditableMesh();
  const roof = new EditableMesh();
  const stone = new EditableMesh();
  const spire = new EditableMesh();

  // Stepped stone foundation platform
  appendPartBox(stone, baseWidth + 1.4, 0.55, baseDepth + 1.4, 0, 0.275, 0, 0, 0, 0.04);
  appendPartBox(stone, baseWidth + 0.65, 0.45, baseDepth + 0.65, 0, 0.775, 0, 0, 0, 0.04);
  // Front entry steps
  for (let s = 0; s < 3; s++) {
    appendPartBox(stone, 2.4, 0.25, 0.48, 0, 0.14 + s * 0.26, baseDepth * 0.5 + 0.9 - s * 0.32, 0, 0, 0.02);
  }

  let cursorY = 1.0;
  for (let t = 0; t < tiers; t++) {
    const scale = Math.pow(0.8, t);
    const w = baseWidth * scale;
    const d = baseDepth * scale;
    const h = tierHeight * (t === 0 ? 1.12 : 0.92);

    // Core plaster/shoji wall
    appendPartBox(wall, w * 0.78, h, d * 0.78, 0, cursorY + h * 0.5, 0, 0, 0, 0.02);

    // Corner vermilion posts + belt beam + wooden veranda rail
    const cw = w * 0.41;
    const cd = d * 0.41;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        appendPartCylinder(wood, 0.14 * scale + 0.05, 0.12 * scale + 0.05, h, sx * cw, cursorY, sz * cd, 8);
      }
    }
    // Red perimeter balustrade on tier 0
    if (t === 0) {
      appendPartBox(wood, w * 0.92, 0.12, 0.12, 0, cursorY + 0.68, d * 0.48);
      appendPartBox(wood, w * 0.92, 0.12, 0.12, 0, cursorY + 0.68, -d * 0.48);
      appendPartBox(wood, 0.12, 0.12, d * 0.92, -w * 0.48, cursorY + 0.68, 0);
      appendPartBox(wood, 0.12, 0.12, d * 0.92, w * 0.48, cursorY + 0.68, 0);
    }

    // Swept overhanging hip roof tier
    appendSweptRoofTier(roof, w * 1.48, d * 1.48, 1.15 * scale + 0.35, cursorY + h * 0.88, 0.28);
    cursorY += h + 0.42 * scale;
  }

  // Sorin bronze finial spire at apex
  const roofTopY = cursorY + 0.55;
  appendPartBox(spire, 0.68, 0.36, 0.68, 0, roofTopY + 0.18, 0, 0, 0, 0.04);
  appendPartCylinder(spire, 0.14, 0.04, 2.1, 0, roofTopY + 0.35, 0, 8);
  appendPartCylinder(spire, 0.24, 0.24, 0.12, 0, roofTopY + 1.0, 0, 8);
  appendPartCylinder(spire, 0.18, 0.18, 0.12, 0, roofTopY + 1.45, 0, 8);

  const wallGeometry = wall.toBufferGeometry();
  const woodFrameGeometry = wood.toBufferGeometry();
  const roofGeometry = roof.toBufferGeometry();
  const stoneBaseGeometry = stone.toBufferGeometry();
  const spireGeometry = spire.toBufferGeometry();

  return {
    wallGeometry,
    woodFrameGeometry,
    roofGeometry,
    stoneBaseGeometry,
    spireGeometry,
    totalHeight: roofTopY + 2.45,
    dispose() {
      wallGeometry.dispose();
      woodFrameGeometry.dispose();
      roofGeometry.dispose();
      stoneBaseGeometry.dispose();
      spireGeometry.dispose();
    },
  };
}

export interface ArchedBridgeOptions {
  readonly spanLength?: number;
  readonly width?: number;
  readonly archHeight?: number;
  readonly plankCount?: number;
}

export interface ArchedWoodenBridgeAssembly {
  readonly deckGeometry: BufferGeometry;
  readonly railingGeometry: BufferGeometry;
  readonly finialGeometry: BufferGeometry;
  readonly spanLength: number;
  readonly archHeight: number;
  dispose(): void;
}

/**
 * Generates an arched traditional wooden Japanese garden bridge with cambered deck planks,
 * curved vermilion side railings, posts, and ornamental giboshi bronze post caps.
 */
export function createArchedWoodenBridgeAssembly(
  options: ArchedBridgeOptions = {},
): ArchedWoodenBridgeAssembly {
  const spanLength = Math.max(4, options.spanLength ?? 10.5);
  const width = Math.max(1.6, options.width ?? 2.8);
  const archHeight = Math.max(0.35, options.archHeight ?? 1.45);
  const plankCount = Math.max(8, Math.floor(options.plankCount ?? 18));

  const deck = new EditableMesh();
  const rail = new EditableMesh();
  const finial = new EditableMesh();

  const halfSpan = spanLength * 0.5;
  const halfW = width * 0.5;

  for (let i = 0; i < plankCount; i++) {
    const t = plankCount === 1 ? 0.5 : i / (plankCount - 1);
    const z = (t - 0.5) * spanLength;
    const y = Math.sin(t * Math.PI) * archHeight;
    const slope = Math.cos(t * Math.PI) * (archHeight * Math.PI / spanLength);
    const pitch = -Math.atan(slope);
    appendPartBox(deck, width, 0.14, spanLength / plankCount * 0.88, 0, y, z, 0, pitch, 0.015);
  }

  // Curved side stringer beams & posts
  const postSteps = 6;
  for (let i = 0; i <= postSteps; i++) {
    const t = i / postSteps;
    const z = (t - 0.5) * spanLength;
    const y = Math.sin(t * Math.PI) * archHeight;
    for (const sx of [-1, 1]) {
      const px = sx * (halfW - 0.08);
      appendPartBox(rail, 0.14, 1.05, 0.14, px, y + 0.5, z, 0, 0, 0.015);
      appendPartBox(finial, 0.18, 0.16, 0.18, px, y + 1.08, z, 0, 0, 0.03);
      if (i < postSteps) {
        const tNext = (i + 1) / postSteps;
        const zNext = (tNext - 0.5) * spanLength;
        const yNext = Math.sin(tNext * Math.PI) * archHeight;
        const dz = zNext - z;
        const dy = yNext - y;
        const segLen = Math.hypot(dz, dy);
        const segPitch = -Math.atan2(dy, dz);
        appendPartBox(rail, 0.12, 0.1, segLen * 1.04, px, (y + yNext) * 0.5 + 0.92, (z + zNext) * 0.5, 0, segPitch, 0.01);
        appendPartBox(rail, 0.09, 0.08, segLen * 1.04, px, (y + yNext) * 0.5 + 0.48, (z + zNext) * 0.5, 0, segPitch, 0.01);
        appendPartBox(deck, 0.18, 0.24, segLen * 1.06, px, (y + yNext) * 0.5 - 0.12, (z + zNext) * 0.5, 0, segPitch, 0.01);
      }
    }
  }

  // End abutment sills anchored below span ends
  appendPartBox(deck, width + 0.2, 0.35, 0.45, 0, -0.15, -halfSpan, 0, 0, 0.02);
  appendPartBox(deck, width + 0.2, 0.35, 0.45, 0, -0.15, halfSpan, 0, 0, 0.02);

  const deckGeometry = deck.toBufferGeometry();
  const railingGeometry = rail.toBufferGeometry();
  const finialGeometry = finial.toBufferGeometry();

  return {
    deckGeometry,
    railingGeometry,
    finialGeometry,
    spanLength,
    archHeight,
    dispose() {
      deckGeometry.dispose();
      railingGeometry.dispose();
      finialGeometry.dispose();
    },
  };
}

/**
 * Generates a traditional carved Japanese Toro stone garden lantern and returns the geometry
 * plus local lantern light anchor position for glow/PointLight binding.
 */
export function createStoneLanternAssembly(height = 2.1): {
  readonly stoneGeometry: BufferGeometry;
  readonly coreGeometry: BufferGeometry;
  readonly lightLocalPosition: Vector3;
  dispose(): void;
} {
  const stone = new EditableMesh();
  const core = new EditableMesh();

  const scale = height / 2.1;
  // Base plinth, post shaft, platform, roof, and top lotus ornament
  appendPartCylinder(stone, 0.48 * scale, 0.42 * scale, 0.22 * scale, 0, 0, 0, 6);
  appendPartCylinder(stone, 0.18 * scale, 0.16 * scale, 0.85 * scale, 0, 0.2 * scale, 0, 8);
  appendPartCylinder(stone, 0.38 * scale, 0.42 * scale, 0.16 * scale, 0, 1.04 * scale, 0, 6);

  // Corner struts framing light chamber
  const chamberY = 1.2 * scale;
  const chamberH = 0.42 * scale;
  const cornerR = 0.22 * scale;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI * 0.25;
    appendPartBox(stone, 0.07 * scale, chamberH, 0.07 * scale, Math.cos(a) * cornerR, chamberY + chamberH * 0.5, Math.sin(a) * cornerR);
  }
  appendPartBox(core, 0.26 * scale, chamberH * 0.72, 0.26 * scale, 0, chamberY + chamberH * 0.5, 0, 0, 0, 0.02);

  // Pagoda umbrella roof (kasa) + top jewel (hoju)
  appendSweptRoofTier(stone, 1.15 * scale, 1.15 * scale, 0.38 * scale, 1.6 * scale, 0.06 * scale);
  appendPartCylinder(stone, 0.12 * scale, 0.03 * scale, 0.22 * scale, 0, 1.98 * scale, 0, 8);

  const stoneGeometry = stone.toBufferGeometry();
  const coreGeometry = core.toBufferGeometry();
  return {
    stoneGeometry,
    coreGeometry,
    lightLocalPosition: new Vector3(0, chamberY + chamberH * 0.5, 0),
    dispose() {
      stoneGeometry.dispose();
      coreGeometry.dispose();
    },
  };
}

/**
 * Generates a stylized cozy timber-and-plaster cottage with stone chimney & peaked eaves.
 */
export function createStylizedCottageAssembly(scale = 1): {
  readonly wallGeometry: BufferGeometry;
  readonly roofGeometry: BufferGeometry;
  readonly woodGeometry: BufferGeometry;
  readonly windowGlowGeometry: BufferGeometry;
  dispose(): void;
} {
  const wall = new EditableMesh();
  const roof = new EditableMesh();
  const wood = new EditableMesh();
  const glow = new EditableMesh();

  const w = 4.6 * scale;
  const d = 5.4 * scale;
  const h = 2.8 * scale;
  appendPartBox(wall, w, h, d, 0, h * 0.5, 0, 0, 0, 0.04);
  appendSweptRoofTier(roof, w * 1.38, d * 1.34, 2.2 * scale, h - 0.1 * scale, 0.18 * scale);
  // Timber beams & chimney
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      appendPartBox(wood, 0.22 * scale, h, 0.22 * scale, sx * (w * 0.5), h * 0.5, sz * (d * 0.5));
    }
  }
  appendPartBox(wood, 0.9 * scale, 1.65 * scale, 0.16 * scale, 0, 0.85 * scale, d * 0.5 + 0.05);
  appendPartBox(wall, 0.72 * scale, 2.2 * scale, 0.72 * scale, w * 0.3, h + 1.1 * scale, -d * 0.22, 0, 0, 0.03);
  appendPartBox(glow, 0.72 * scale, 0.72 * scale, 0.1 * scale, -w * 0.28, h * 0.58, d * 0.5 + 0.04);
  appendPartBox(glow, 0.72 * scale, 0.72 * scale, 0.1 * scale, w * 0.28, h * 0.58, d * 0.5 + 0.04);

  const wallGeometry = wall.toBufferGeometry();
  const roofGeometry = roof.toBufferGeometry();
  const woodGeometry = wood.toBufferGeometry();
  const windowGlowGeometry = glow.toBufferGeometry();
  return {
    wallGeometry,
    roofGeometry,
    woodGeometry,
    windowGlowGeometry,
    dispose() {
      wallGeometry.dispose();
      roofGeometry.dispose();
      woodGeometry.dispose();
      windowGlowGeometry.dispose();
    },
  };
}

/**
 * Generates an automatic 3-tier LOD BufferGeometry chain for stylized assets using progressive
 * QEM edge-collapse decimation (`generateGeometryLodLevels`) while preserving key silhouette contours.
 */
export function createStylizedLodChain(
  source: BufferGeometry,
  ratios: readonly [number, number] = [0.55, 0.25],
): {
  readonly lod0: BufferGeometry;
  readonly lod1: BufferGeometry;
  readonly lod2: BufferGeometry;
} {
  const levels = generateGeometryLodLevels(source, [1.0, ratios[0], ratios[1]]);
  return {
    lod0: source,
    lod1: levels[1]?.geometry ?? source,
    lod2: levels[2]?.geometry ?? source,
  };
}
