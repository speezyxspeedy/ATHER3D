import {
  BufferAttribute,
  BufferGeometry,
  BoxGeometry,
  CylinderGeometry,
  NurbsCurve,
  SphereGeometry,
  createChamferedBoxGeometry,
  createExtrudedBevelGeometry,
  createLatheProfileGeometry,
  createPicatinnyRailGeometry,
  createSweepGeometry,
} from '@aether3d/geometry';
import { Euler, Matrix4, Quaternion, Vector3, clamp } from '@aether3d/math';
import { EditableMesh } from './EditableMesh.js';
import { buildWeightedNormalGeometry, smoothTaubin } from './SubdivisionAndNormals.js';

export interface AssemblySocket {
  readonly name: string;
  readonly localPosition: Vector3;
  readonly localRotationEuler: Euler;
}

export interface AssemblyPartRecord {
  readonly id: string;
  readonly parentId: string | null;
  readonly socketName: string | null;
  readonly categoryTag: string;
  readonly variantGroup: string | null;
  readonly variantKey: string | null;
  readonly geometry: BufferGeometry;
  readonly localMatrix: Matrix4;
}

/**
 * Multi-part Modular Model Assembly supporting hierarchical sockets, mechanical attachment points,
 * variant switching, and single-geometry baking/export.
 */
export class ModelAssembly {
  readonly sockets = new Map<string, AssemblySocket>();
  readonly parts: AssemblyPartRecord[] = [];
  readonly activeVariants = new Map<string, string>();
  readonly metadata: Record<string, unknown> = {};

  addSocket(name: string, pos: Vector3, rotEuler = new Euler()): this {
    this.sockets.set(name, { name, localPosition: pos.clone(), localRotationEuler: rotEuler });
    return this;
  }

  addPart(spec: {
    id: string;
    geometry: BufferGeometry;
    parentId?: string | null;
    socketName?: string | null;
    position?: Vector3;
    rotation?: Euler;
    scale?: Vector3;
    categoryTag?: string;
    variantGroup?: string | null;
    variantKey?: string | null;
  }): this {
    const pos = spec.position?.clone() ?? new Vector3();
    let rot = spec.rotation ?? new Euler();
    if (spec.socketName) {
      const sock = this.sockets.get(spec.socketName);
      if (sock) {
        pos.add(sock.localPosition);
        rot = sock.localRotationEuler;
      }
    }
    const q = new Quaternion().setFromEuler(rot);
    const mat = new Matrix4().compose(pos, q, spec.scale ?? new Vector3(1, 1, 1));
    this.parts.push({
      id: spec.id,
      parentId: spec.parentId ?? null,
      socketName: spec.socketName ?? null,
      categoryTag: spec.categoryTag ?? 'default',
      variantGroup: spec.variantGroup ?? null,
      variantKey: spec.variantKey ?? null,
      geometry: spec.geometry,
      localMatrix: mat,
    });
    return this;
  }

  setVariant(group: string, key: string): this {
    this.activeVariants.set(group, key);
    return this;
  }

  buildMergedGeometry(): BufferGeometry {
    let acc: BufferGeometry | null = null;
    for (const part of this.parts) {
      if (part.variantGroup) {
        const active = this.activeVariants.get(part.variantGroup);
        if (active && part.variantKey !== active) continue;
      }
      const g = part.geometry.clone();
      ensureStandardAttributes(g);
      g.applyMatrix4(part.localMatrix);
      if (!acc) acc = g;
      else {
        acc.merge(g);
        g.dispose();
      }
    }
    if (!acc) return new BoxGeometry(0.1, 0.1, 0.1);
    acc.computeBoundingBox();
    acc.computeBoundingSphere();
    return acc;
  }

  dispose(): void {
    for (const p of this.parts) p.geometry.dispose();
  }
}

function ensureStandardAttributes(g: BufferGeometry): BufferGeometry {
  const pos = g.getAttribute('position');
  if (!pos) return g;
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new BufferAttribute(new Float32Array(pos.count * 2), 2));
  }
  if (!g.getAttribute('tangent')) g.computeTangents();
  return g;
}

function appendGeoTransformed(dstParts: BufferGeometry[], src: BufferGeometry, tx: number, ty: number, tz: number, rx = 0, ry = 0, rz = 0): void {
  ensureStandardAttributes(src);
  if (tx !== 0 || ty !== 0 || tz !== 0 || rx !== 0 || ry !== 0 || rz !== 0) {
    const q = new Quaternion().setFromEuler(new Euler(rx, ry, rz));
    src.applyMatrix4(new Matrix4().compose(new Vector3(tx, ty, tz), q, new Vector3(1, 1, 1)));
  }
  dstParts.push(src);
}

function mergeAllAndDispose(parts: BufferGeometry[]): BufferGeometry {
  const first = parts[0];
  if (!first) return new BoxGeometry(0.1, 0.1, 0.1);
  ensureStandardAttributes(first);
  for (let i = 1; i < parts.length; i++) {
    const p = parts[i]!;
    ensureStandardAttributes(p);
    first.merge(p);
    p.dispose();
  }
  first.computeBoundingBox();
  first.computeBoundingSphere();
  return first;
}

/**
 * Recommends the optimal microdetail representation given viewing distance and poly budget.
 */
export function evaluateMicrodetailBudget(
  viewDistanceMeters: number,
  targetTriBudget: number,
): {
  representation: 'actual_geometry' | 'instanced_geometry' | 'normal_height_map' | 'decal_shader';
  reason: string;
} {
  if (viewDistanceMeters <= 3.5 && targetTriBudget >= 4000) {
    return { representation: 'actual_geometry', reason: 'Close inspection distance allows true beveled rivets, threads & grooves.' };
  }
  if (viewDistanceMeters <= 15 && targetTriBudget >= 1500) {
    return { representation: 'instanced_geometry', reason: 'Mid distance favors hardware-instanced repeating fasteners, slats & bolts.' };
  }
  if (viewDistanceMeters <= 45) {
    return { representation: 'normal_height_map', reason: 'Mid-far range preserves surface groove specular response via baked normal+AO.' };
  }
  return { representation: 'decal_shader', reason: 'Distant LOD minimizes geometry cost with surface decals/procedural detail.' };
}

/**
 * Generates a helical threaded precision screw with countersunk chamfered drive head.
 */
export function createThreadedScrewGeometry(
  shankRadius = 0.014,
  shankLength = 0.08,
  threadPitch = 0.012,
): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const head = createLatheProfileGeometry(
    [
      { radius: 0.001, y: -shankLength },
      { radius: shankRadius * 0.78, y: -shankLength },
      { radius: shankRadius, y: -shankLength * 0.85 },
      { radius: shankRadius, y: 0 },
      { radius: shankRadius * 1.9, y: 0.006 },
      { radius: shankRadius * 1.9, y: 0.018 },
      { radius: shankRadius * 1.45, y: 0.024 },
      { radius: 0.001, y: 0.024 },
    ],
    12,
  );
  parts.push(head);

  const turns = Math.max(2, Math.floor((shankLength * 0.72) / Math.max(0.004, threadPitch)));
  const pts: Vector3[] = [];
  const steps = turns * 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    pts.push(new Vector3(Math.cos(ang) * shankRadius * 1.12, -shankLength * 0.14 - t * shankLength * 0.72, Math.sin(ang) * shankRadius * 1.12));
  }
  const thread = createSweepGeometry(
    pts,
    [[0, -threadPitch * 0.25], [shankRadius * 0.3, 0], [0, threadPitch * 0.25], [-shankRadius * 0.12, 0]],
    { closedProfile: true, capEnds: true },
  );
  parts.push(thread);
  return mergeAllAndDispose(parts);
}

/**
 * Generates a riveted hard-surface armor / fuselage seam plate populated with domed rivets.
 */
export function createRivetedSeamStripGeometry(length = 1.6, width = 0.22, rivetCount = 6): BufferGeometry {
  const parts: BufferGeometry[] = [];
  parts.push(createChamferedBoxGeometry(length, 0.032, width, 0.008));
  const cnt = Math.max(2, Math.round(rivetCount));
  for (let i = 0; i < cnt; i++) {
    const x = ((i + 0.5) / cnt - 0.5) * length * 0.86;
    const riv = new SphereGeometry(0.018, 8, 6);
    appendGeoTransformed(parts, riv, x, 0.018, 0);
  }
  return mergeAllAndDispose(parts);
}

/**
 * Generates an involute-style mechanical spur gear with central shaft bore and chamfered teeth.
 */
export function createSpurGearGeometry(outerRadius = 0.42, teeth = 16, thickness = 0.09): BufferGeometry {
  const pts: Array<{ x: number; y: number }> = [];
  const innerR = outerRadius * 0.76;
  const toothCount = Math.max(6, Math.round(teeth));
  const step = (Math.PI * 2) / toothCount;
  for (let i = 0; i < toothCount; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.18;
    const a2 = a0 + step * 0.42;
    const a3 = a0 + step * 0.6;
    pts.push(
      { x: Math.cos(a0) * innerR, y: Math.sin(a0) * innerR },
      { x: Math.cos(a1) * outerRadius, y: Math.sin(a1) * outerRadius },
      { x: Math.cos(a2) * outerRadius, y: Math.sin(a2) * outerRadius },
      { x: Math.cos(a3) * innerR, y: Math.sin(a3) * innerR },
    );
  }
  const gearBody = createExtrudedBevelGeometry(pts, thickness, Math.min(0.015, thickness * 0.2));
  const hub = new CylinderGeometry(outerRadius * 0.34, outerRadius * 0.34, thickness * 1.45, 16);
  ensureStandardAttributes(gearBody);
  ensureStandardAttributes(hub);
  hub.applyMatrix4(new Matrix4().compose(new Vector3(0, 0, thickness * 0.5), new Quaternion().setFromEuler(new Euler(Math.PI / 2, 0, 0)), new Vector3(1, 1, 1)));
  gearBody.merge(hub);
  hub.dispose();
  return gearBody;
}

/**
 * Generates a smooth helical coil spring along the Y axis.
 */
export function createSpringCoilGeometry(coilRadius = 0.14, height = 0.75, turns = 6, wireRadius = 0.022): BufferGeometry {
  const pts: Vector3[] = [];
  const totalSteps = Math.max(24, turns * 14);
  for (let i = 0; i <= totalSteps; i++) {
    const t = i / totalSteps;
    const ang = t * turns * Math.PI * 2;
    pts.push(new Vector3(Math.cos(ang) * coilRadius, t * height, Math.sin(ang) * coilRadius));
  }
  const profile: Array<[number, number]> = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    profile.push([Math.cos(a) * wireRadius, Math.sin(a) * wireRadius]);
  }
  return createSweepGeometry(pts, profile, { closedProfile: true, capEnds: true });
}

/**
 * Generates a framed perforated industrial mesh / intake grille with perimeter frame and cross ribs.
 */
export function createPerforatedGrilleGeometry(width = 0.85, height = 0.55, bars = 5): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const t = 0.045;
  appendGeoTransformed(parts, createChamferedBoxGeometry(width, t, t * 1.4, 0.008), 0, height * 0.5, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(width, t, t * 1.4, 0.008), 0, -height * 0.5, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(t, height, t * 1.4, 0.008), -width * 0.5, 0, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(t, height, t * 1.4, 0.008), width * 0.5, 0, 0);
  const cnt = Math.max(2, Math.round(bars));
  for (let i = 1; i <= cnt; i++) {
    const x = ((i / (cnt + 1)) - 0.5) * (width - t * 2);
    appendGeoTransformed(parts, createChamferedBoxGeometry(0.018, height - t, 0.032, 0.004), x, 0, 0);
    const y = ((i / (cnt + 1)) - 0.5) * (height - t * 2);
    appendGeoTransformed(parts, createChamferedBoxGeometry(width - t, 0.016, 0.024, 0.004), 0, y, 0.008);
  }
  return mergeAllAndDispose(parts);
}

/**
 * Generates a swept conduit pipe run fitted with bolted flange collars at intermediate bends.
 */
export function createPipeRunWithFlangesGeometry(waypoints: readonly Vector3[], pipeRadius = 0.075): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const smoothPts = waypoints.length >= 3
    ? new NurbsCurve(waypoints.map((p) => ({ x: p.x, y: p.y, z: p.z, weight: 1 })), 2).samplePoints(24)
    : waypoints;
  const circle: Array<[number, number]> = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    circle.push([Math.cos(a) * pipeRadius, Math.sin(a) * pipeRadius]);
  }
  parts.push(createSweepGeometry(smoothPts, circle, { closedProfile: true, capEnds: true }));
  for (let i = 0; i < waypoints.length; i++) {
    const wp = waypoints[i]!;
    const collar = new CylinderGeometry(pipeRadius * 1.42, pipeRadius * 1.42, 0.06, 14);
    appendGeoTransformed(parts, collar, wp.x, wp.y, wp.z);
  }
  return mergeAllAndDispose(parts);
}

/**
 * Generates an articulated door/hatch mechanical hinge with dual leaf plates and barrel pin.
 */
export function createHingeAssemblyGeometry(height = 0.16, leafWidth = 0.08): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const barrel = new CylinderGeometry(0.014, 0.014, height, 10);
  parts.push(barrel);
  appendGeoTransformed(parts, createChamferedBoxGeometry(leafWidth, height * 0.9, 0.008, 0.002), -leafWidth * 0.5 - 0.01, 0, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(leafWidth, height * 0.9, 0.008, 0.002), leafWidth * 0.5 + 0.01, 0, 0);
  return mergeAllAndDispose(parts);
}

/**
 * Generates a sagging catenary electrical cable between endpoints `start` and `end`.
 */
export function createCableCatenaryGeometry(start: Vector3, end: Vector3, sag = 0.35, radius = 0.018): BufferGeometry {
  const pts: Vector3[] = [];
  const segs = 14;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const drop = Math.sin(t * Math.PI) * sag;
    pts.push(new Vector3(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t - drop, start.z + (end.z - start.z) * t));
  }
  const prof: Array<[number, number]> = [];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    prof.push([Math.cos(a) * radius, Math.sin(a) * radius]);
  }
  return createSweepGeometry(pts, prof, { closedProfile: true, capEnds: true });
}

/**
 * Generates a detailed wall/pedestal industrial electrical control cabinet with chamfered enclosure,
 * hinged recessed door, louver vents, indicator beacons, conduit pipe elbow, and mounting fasteners.
 */
export function createElectricalControlPanelGeometry(width = 0.95, height = 1.45, depth = 0.42): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Chamfered steel housing
  parts.push(createChamferedBoxGeometry(width, height, depth, 0.024));
  // Recessed beveled access door on +Z face
  appendGeoTransformed(parts, createChamferedBoxGeometry(width * 0.86, height * 0.88, 0.038, 0.012), 0, 0, depth * 0.5 + 0.012);
  // Perforated louver intake grille on lower door
  appendGeoTransformed(parts, createPerforatedGrilleGeometry(width * 0.62, height * 0.24, 4), 0, -height * 0.24, depth * 0.5 + 0.036);
  // Recessed display meter frame & top status beacons
  appendGeoTransformed(parts, createChamferedBoxGeometry(width * 0.46, height * 0.2, 0.03, 0.008), -width * 0.14, height * 0.18, depth * 0.5 + 0.034);
  appendGeoTransformed(parts, new CylinderGeometry(0.038, 0.038, 0.06, 12), width * 0.28, height * 0.5 + 0.03, 0);
  // Lever latch & hinge barrels
  appendGeoTransformed(parts, createHingeAssemblyGeometry(0.14, 0.03), -width * 0.44, height * 0.25, depth * 0.5 + 0.02);
  appendGeoTransformed(parts, createHingeAssemblyGeometry(0.14, 0.03), -width * 0.44, -height * 0.25, depth * 0.5 + 0.02);
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.04, 0.18, 0.045, 0.008), width * 0.34, 0, depth * 0.5 + 0.045);
  // Side conduit elbow
  appendGeoTransformed(
    parts,
    createPipeRunWithFlangesGeometry(
      [new Vector3(width * 0.5, height * 0.2, 0), new Vector3(width * 0.5 + 0.16, height * 0.14, 0), new Vector3(width * 0.5 + 0.18, -height * 0.48, 0)],
      0.032,
    ),
    0, 0, 0,
  );
  // Corner hex bolts
  for (const [bx, by] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
    appendGeoTransformed(parts, createThreadedScrewGeometry(0.01, 0.025, 0.008), bx * width * 0.39, by * height * 0.41, depth * 0.5 + 0.034, Math.PI / 2, 0, 0);
  }
  return mergeAllAndDispose(parts);
}

/**
 * Generates an industrial bolted manifold valve with spoked handwheel & collar flanges.
 */
export function createIndustrialValveUnitGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  appendGeoTransformed(parts, new CylinderGeometry(0.14, 0.14, 0.85, 16), 0, 0, 0, 0, 0, Math.PI / 2);
  appendGeoTransformed(parts, new CylinderGeometry(0.24, 0.24, 0.07, 16), -0.4, 0, 0, 0, 0, Math.PI / 2);
  appendGeoTransformed(parts, new CylinderGeometry(0.24, 0.24, 0.07, 16), 0.4, 0, 0, 0, 0, Math.PI / 2);
  appendGeoTransformed(parts, new CylinderGeometry(0.11, 0.13, 0.42, 14), 0, 0.22, 0);
  // Spoked handwheel rim
  const wheelProfile: Array<[number, number]> = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    wheelProfile.push([Math.cos(a) * 0.022, Math.sin(a) * 0.022]);
  }
  const rimPts: Vector3[] = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    rimPts.push(new Vector3(Math.cos(a) * 0.28, 0.44, Math.sin(a) * 0.28));
  }
  parts.push(createSweepGeometry(rimPts, wheelProfile, { closedProfile: true, capEnds: false }));
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.56, 0.024, 0.03, 0.005), 0, 0.44, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.03, 0.024, 0.56, 0.005), 0, 0.44, 0);
  return mergeAllAndDispose(parts);
}

/**
 * Generates a tactical weapon rail attachment pod (PEQ laser box + shrouded emitter lenses + mount clamp).
 */
export function createFirearmAttachmentPodGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  parts.push(createChamferedBoxGeometry(0.048, 0.028, 0.088, 0.005));
  appendGeoTransformed(parts, createPicatinnyRailGeometry({ length: 0.06, width: 0.024, slotCount: 3 }), 0, -0.015, 0);
  appendGeoTransformed(parts, new CylinderGeometry(0.009, 0.009, 0.022, 12), -0.012, 0.002, -0.045, Math.PI / 2, 0, 0);
  appendGeoTransformed(parts, new CylinderGeometry(0.011, 0.011, 0.022, 12), 0.012, 0.002, -0.045, Math.PI / 2, 0, 0);
  appendGeoTransformed(parts, new CylinderGeometry(0.008, 0.008, 0.012, 10), 0, 0.016, 0.01);
  return mergeAllAndDispose(parts);
}

/**
 * Generates a detailed framed industrial doorway with chamfered jamb, recessed panels, hinges & handle.
 */
export function createDetailedDoorFrameAssemblyGeometry(width = 1.25, height = 2.35): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Jamb left, right & header
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.12, height, 0.24, 0.015), -width * 0.5 - 0.06, height * 0.5, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.12, height, 0.24, 0.015), width * 0.5 + 0.06, height * 0.5, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(width + 0.24, 0.14, 0.26, 0.015), 0, height + 0.07, 0);
  // Chamfered steel door leaf + inset window mullion + lever handle + hinges
  appendGeoTransformed(parts, createChamferedBoxGeometry(width - 0.02, height - 0.04, 0.065, 0.008), 0, height * 0.5, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(width * 0.56, height * 0.28, 0.085, 0.01), 0, height * 0.68, 0);
  appendGeoTransformed(parts, createHingeAssemblyGeometry(0.16, 0.04), -width * 0.48, height * 0.8, 0.04);
  appendGeoTransformed(parts, createHingeAssemblyGeometry(0.16, 0.04), -width * 0.48, height * 0.22, 0.04);
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.16, 0.026, 0.055, 0.006), width * 0.35, height * 0.44, 0.055);
  return mergeAllAndDispose(parts);
}

export function createModernChairGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.52, 0.065, 0.5, 0.02), 0, 0.46, 0);
  appendGeoTransformed(parts, createChamferedBoxGeometry(0.5, 0.46, 0.055, 0.02), 0, 0.72, -0.22, -0.1, 0, 0);
  // Swept tubular sled legs
  parts.push(
    createSweepGeometry(
      [new Vector3(-0.22, 0.45, -0.2), new Vector3(-0.22, 0.02, -0.2), new Vector3(-0.22, 0.02, 0.22), new Vector3(-0.22, 0.45, 0.22)],
      [[0.016, 0], [0, 0.016], [-0.016, 0], [0, -0.016]],
    ),
  );
  parts.push(
    createSweepGeometry(
      [new Vector3(0.22, 0.45, -0.2), new Vector3(0.22, 0.02, -0.2), new Vector3(0.22, 0.02, 0.22), new Vector3(0.22, 0.45, 0.22)],
      [[0.016, 0], [0, 0.016], [-0.016, 0], [0, -0.016]],
    ),
  );
  return mergeAllAndDispose(parts);
}

export function createSciFiBulkheadModuleGeometry(width = 3.2, height = 3.0): BufferGeometry {
  const parts: BufferGeometry[] = [];
  parts.push(createChamferedBoxGeometry(width, height, 0.34, 0.04));
  appendGeoTransformed(parts, createChamferedBoxGeometry(width * 0.28, height * 0.94, 0.48, 0.04), -width * 0.36, 0, 0.04);
  appendGeoTransformed(parts, createChamferedBoxGeometry(width * 0.28, height * 0.94, 0.48, 0.04), width * 0.36, 0, 0.04);
  appendGeoTransformed(parts, createPerforatedGrilleGeometry(width * 0.32, 0.45, 5), 0, -height * 0.26, 0.2);
  appendGeoTransformed(parts, createRivetedSeamStripGeometry(width * 0.4, 0.14, 5), 0, height * 0.36, 0.19);
  appendGeoTransformed(
    parts,
    createPipeRunWithFlangesGeometry([new Vector3(-width * 0.24, -height * 0.42, 0.24), new Vector3(-width * 0.2, 0, 0.26), new Vector3(-width * 0.24, height * 0.42, 0.24)], 0.04),
    0, 0, 0,
  );
  return mergeAllAndDispose(parts);
}

export function createCharacterBaseMannequinGeometry(heightMeters = 1.78): BufferGeometry {
  const s = heightMeters / 1.78;
  const parts: BufferGeometry[] = [];
  // Sculpted torso & pelvis via lathe
  appendGeoTransformed(
    parts,
    createLatheProfileGeometry(
      [
        { radius: 0.12 * s, y: 0.85 * s },
        { radius: 0.16 * s, y: 0.96 * s },
        { radius: 0.13 * s, y: 1.12 * s },
        { radius: 0.19 * s, y: 1.32 * s },
        { radius: 0.15 * s, y: 1.44 * s },
        { radius: 0.055 * s, y: 1.50 * s },
        { radius: 0.052 * s, y: 1.56 * s },
      ],
      14,
    ),
    0, 0, 0,
  );
  appendGeoTransformed(parts, new SphereGeometry(0.108 * s, 14, 12), 0, 1.66 * s, 0.01 * s);
  // Legs + feet
  for (const side of [-1, 1] as const) {
    appendGeoTransformed(parts, new CylinderGeometry(0.075 * s, 0.055 * s, 0.44 * s, 10), side * 0.1 * s, 0.66 * s, 0);
    appendGeoTransformed(parts, new CylinderGeometry(0.055 * s, 0.042 * s, 0.42 * s, 10), side * 0.1 * s, 0.24 * s, 0);
    appendGeoTransformed(parts, createChamferedBoxGeometry(0.1 * s, 0.07 * s, 0.22 * s, 0.02 * s), side * 0.1 * s, 0.035 * s, 0.05 * s);
    // Arms + hands
    appendGeoTransformed(parts, new CylinderGeometry(0.055 * s, 0.044 * s, 0.3 * s, 10), side * 0.25 * s, 1.24 * s, 0, 0, 0, side * 0.15);
    appendGeoTransformed(parts, new CylinderGeometry(0.042 * s, 0.034 * s, 0.28 * s, 10), side * 0.29 * s, 0.96 * s, 0.02 * s);
  }
  return mergeAllAndDispose(parts);
}

/**
 * Clean quad-flow stylized/anime character head + curved extruded ribbon hair locks.
 */
export function createStylizedAnimeHeadAndHairGeometry(): {
  headGeometry: BufferGeometry;
  hairGeometry: BufferGeometry;
  eyeGeometry: BufferGeometry;
} {
  // Smooth stylized quad head via Catmull-Clark subdivided & jawline-tapered EditableMesh
  const cage = EditableMesh.createBox(0.24, 0.27, 0.23);
  cage.subdivideCatmullClark(2);
  for (const v of cage.vertices) {
    if (v.y < -0.04) {
      const chinT = clamp((-v.y - 0.04) / 0.12, 0, 1);
      v.x *= 1 - chinT * 0.42;
      if (v.z > 0) v.z += chinT * 0.018;
    }
  }
  const headGeometry = buildWeightedNormalGeometry(cage, 55);

  // Tapered anime hair strands swept along cubic Bezier ribbons
  const hairParts: BufferGeometry[] = [];
  for (let i = -3; i <= 3; i++) {
    const yaw = i * 0.26;
    const pts: Vector3[] = [];
    for (let s = 0; s <= 10; s++) {
      const t = s / 10;
      const arch = Math.sin(t * Math.PI) * 0.045;
      pts.push(
        new Vector3(
          Math.sin(yaw) * (0.125 + arch + t * 0.02),
          0.13 - t * 0.26,
          Math.cos(yaw) * (0.125 + arch) + (Math.abs(i) <= 1 && t > 0.3 ? 0.012 : 0),
        ),
      );
    }
    const strand = createSweepGeometry(pts, [[-0.028, 0], [0, 0.012], [0.028, 0], [0, -0.008]], {
      closedProfile: true,
      capEnds: true,
      scaleFn: (t) => 1 - t * 0.78,
    });
    hairParts.push(strand);
  }
  const hairGeometry = mergeAllAndDispose(hairParts);

  // Dual recessed anime iris plates
  const eyeL = new SphereGeometry(0.028, 12, 10);
  const eyeR = new SphereGeometry(0.028, 12, 10);
  eyeL.applyMatrix4(new Matrix4().compose(new Vector3(-0.048, 0.01, 0.105), new Quaternion(), new Vector3(1.1, 1.35, 0.4)));
  eyeR.applyMatrix4(new Matrix4().compose(new Vector3(0.048, 0.01, 0.105), new Quaternion(), new Vector3(1.1, 1.35, 0.4)));
  const eyeGeometry = mergeAllAndDispose([eyeL, eyeR]);

  return { headGeometry, hairGeometry, eyeGeometry };
}

export function createSculptedCreatureShellGeometry(): BufferGeometry {
  const cage = EditableMesh.createBox(1.4, 0.9, 2.2);
  cage.subdivideCatmullClark(2);
  smoothTaubin(cage, 2);
  for (const v of cage.vertices) {
    const spine = Math.exp(-v.x * v.x * 6) * Math.max(0, 1 - Math.abs(v.z) * 0.65);
    v.y += spine * 0.35 + (v.z > 0.6 ? 0.25 * (v.z - 0.6) : 0);
    if (v.z < -0.5) v.x *= 0.65;
  }
  return buildWeightedNormalGeometry(cage, 48);
}

export function createProceduralTreeAssemblyGeometry(seed = 1): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const trunk = createSweepGeometry(
    [new Vector3(0, 0, 0), new Vector3(0.05, 1.4, 0.02), new Vector3(-0.06, 2.8, -0.03), new Vector3(0.02, 4.2, 0.04)],
    Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [Math.cos(a) * 0.32, Math.sin(a) * 0.32] as const;
    }),
    { scaleFn: (t) => 1 - t * 0.72 },
  );
  parts.push(trunk);

  for (let b = 0; b < 4; b++) {
    const ang = b * Math.PI * 0.5 + (seed % 5) * 0.2;
    const branch = createSweepGeometry(
      [new Vector3(0, 2.4 + b * 0.28, 0), new Vector3(Math.cos(ang) * 0.8, 3.2 + b * 0.25, Math.sin(ang) * 0.8), new Vector3(Math.cos(ang) * 1.4, 3.9 + b * 0.2, Math.sin(ang) * 1.4)],
      [[0.08, 0], [0, 0.08], [-0.08, 0], [0, -0.08]],
      { scaleFn: (t) => 1 - t * 0.7 },
    );
    parts.push(branch);
    const canopy = new SphereGeometry(0.95, 10, 8);
    appendGeoTransformed(parts, canopy, Math.cos(ang) * 1.3, 4.1 + b * 0.22, Math.sin(ang) * 1.3);
  }
  return mergeAllAndDispose(parts);
}
