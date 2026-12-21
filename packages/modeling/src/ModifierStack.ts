import { BufferGeometry, simplifyMeshQem } from '@aether3d/geometry';
import { Euler, Matrix4, Quaternion, Vector3 } from '@aether3d/math';
import { EditableMesh, type EditableFace } from './EditableMesh.js';
import { booleanSolidOp, type BooleanOpKind } from './BooleanAndRepair.js';
import { joinEditableMeshes, mirrorEditableMesh } from './MeshEditOps.js';
import {
  buildWeightedNormalGeometry,
  smoothTaubin,
  subdivideCreaseAwareCatmullClark,
  subdivideLoopTriangles,
} from './SubdivisionAndNormals.js';

export type ModifierType =
  | 'mirror'
  | 'array'
  | 'bevel'
  | 'subdivision'
  | 'solidify'
  | 'weighted_normals'
  | 'smooth'
  | 'decimate'
  | 'triangulate'
  | 'weld'
  | 'displace'
  | 'twist_bend'
  | 'boolean'
  | 'custom';

export interface ModifierEntry {
  readonly id: string;
  readonly type: ModifierType;
  enabled: boolean;
  params: Record<string, unknown>;
}

/**
 * Non-destructive Modifier Stack preserving the base EditableMesh while supporting ordered,
 * toggleable, parameterized procedural evaluation, caching, and controlled bake/apply.
 */
export class ModifierStack {
  readonly modifiers: ModifierEntry[] = [];
  private cachedMesh: EditableMesh | null = null;
  private cachedKey = '';
  private cachedWeightedAngle: number | null = null;

  constructor(private readonly baseMesh: EditableMesh) {}

  addModifier(id: string, type: ModifierType, params: Record<string, unknown> = {}, enabled = true): this {
    this.modifiers.push({ id, type, enabled, params: { ...params } });
    this.invalidate();
    return this;
  }

  removeModifier(id: string): boolean {
    const idx = this.modifiers.findIndex((m) => m.id === id);
    if (idx === -1) return false;
    this.modifiers.splice(idx, 1);
    this.invalidate();
    return true;
  }

  setEnabled(id: string, enabled: boolean): void {
    const m = this.modifiers.find((entry) => entry.id === id);
    if (m) {
      m.enabled = enabled;
      this.invalidate();
    }
  }

  updateParams(id: string, patch: Record<string, unknown>): void {
    const m = this.modifiers.find((entry) => entry.id === id);
    if (m) {
      m.params = { ...m.params, ...patch };
      this.invalidate();
    }
  }

  reorderModifier(id: string, newIndex: number): void {
    const idx = this.modifiers.findIndex((m) => m.id === id);
    if (idx === -1) return;
    const [item] = this.modifiers.splice(idx, 1);
    const bounded = Math.max(0, Math.min(this.modifiers.length, newIndex));
    this.modifiers.splice(bounded, 0, item!);
    this.invalidate();
  }

  invalidate(): void {
    this.cachedMesh = null;
    this.cachedKey = '';
  }

  evaluate(customHook?: (mesh: EditableMesh, mod: ModifierEntry) => EditableMesh): EditableMesh {
    const key = `${this.baseMesh.vertices.length}:${this.baseMesh.faces.length}|${this.modifiers.map((m) => `${m.id}:${m.type}:${m.enabled}:${JSON.stringify(m.params)}`).join(';')}`;
    if (this.cachedMesh && this.cachedKey === key) {
      return cloneEditable(this.cachedMesh);
    }

    let current = cloneEditable(this.baseMesh);
    let weightedAngle: number | null = null;

    for (const mod of this.modifiers) {
      if (!mod.enabled) continue;
      if (mod.type === 'mirror') {
        const axis = (mod.params.axis as 'x' | 'y' | 'z') ?? 'x';
        const eps = Number(mod.params.weldEpsilon ?? 1e-4);
        current = mirrorEditableMesh(current, axis, eps);
      } else if (mod.type === 'array') {
        const count = Math.max(1, Math.min(32, Math.round(Number(mod.params.count ?? 3))));
        const ox = Number(mod.params.offsetX ?? 1.5);
        const oy = Number(mod.params.offsetY ?? 0);
        const oz = Number(mod.params.offsetZ ?? 0);
        const copies: EditableMesh[] = [];
        for (let i = 0; i < count; i++) {
          const copy = cloneEditable(current);
          for (const v of copy.vertices) v.set(v.x + ox * i, v.y + oy * i, v.z + oz * i);
          copies.push(copy);
        }
        current = joinEditableMeshes(copies);
      } else if (mod.type === 'bevel') {
        current.bevelAllEdges(Number(mod.params.width ?? 0.06));
      } else if (mod.type === 'subdivision') {
        const levels = Number(mod.params.levels ?? 1);
        if (mod.params.mode === 'loop') current = subdivideLoopTriangles(current, levels);
        else if (mod.params.mode === 'crease') current = subdivideCreaseAwareCatmullClark(current, new Map(), levels);
        else current.subdivideCatmullClark(levels);
      } else if (mod.type === 'solidify') {
        current = applySolidify(current, Number(mod.params.thickness ?? 0.08));
      } else if (mod.type === 'weighted_normals') {
        weightedAngle = Number(mod.params.hardEdgeAngleDeg ?? 42);
      } else if (mod.type === 'smooth') {
        smoothTaubin(current, Number(mod.params.iterations ?? 2), Number(mod.params.lambda ?? 0.45), Number(mod.params.mu ?? -0.48));
      } else if (mod.type === 'decimate') {
        const geo = current.toBufferGeometry({ flatShaded: false, computeTangents: false });
        const simp = simplifyMeshQem(geo, { targetRatio: Number(mod.params.ratio ?? 0.5) });
        current = EditableMesh.fromBufferGeometry(simp, 1e-5);
        geo.dispose();
        simp.dispose();
      } else if (mod.type === 'triangulate') {
        const tris: EditableFace[] = [];
        for (const f of current.faces) {
          for (let i = 1; i < f.vertices.length - 1; i++) {
            tris.push({ vertices: [f.vertices[0]!, f.vertices[i]!, f.vertices[i + 1]!] });
          }
        }
        current.faces.length = 0;
        current.faces.push(...tris);
      } else if (mod.type === 'weld') {
        current.weldVertices(Number(mod.params.epsilon ?? 1e-4));
      } else if (mod.type === 'displace') {
        const amp = Number(mod.params.amplitude ?? 0.12);
        const freq = Number(mod.params.frequency ?? 3.5);
        for (let vi = 0; vi < current.vertices.length; vi++) {
          const v = current.vertices[vi]!;
          const wave = Math.sin(v.x * freq) * Math.cos(v.y * freq + v.z * freq);
          const len = Math.max(1e-4, v.length());
          v.addScaledVector(v.clone().divideScalar(len), wave * amp);
        }
      } else if (mod.type === 'twist_bend') {
        const twistRad = Number(mod.params.twistRad ?? 0);
        const bendRad = Number(mod.params.bendRad ?? 0);
        for (const v of current.vertices) {
          if (Math.abs(twistRad) > 1e-5) {
            const ang = v.y * twistRad;
            const c = Math.cos(ang), s = Math.sin(ang);
            const nx = v.x * c - v.z * s, nz = v.x * s + v.z * c;
            v.x = nx; v.z = nz;
          }
          if (Math.abs(bendRad) > 1e-5) {
            const a = v.x * bendRad;
            v.y += (1 - Math.cos(a)) * 1.5;
          }
        }
      } else if (mod.type === 'boolean' && mod.params.operand instanceof EditableMesh) {
        current = booleanSolidOp(current, mod.params.operand, (mod.params.op as BooleanOpKind) ?? 'difference');
      } else if (mod.type === 'custom' && customHook) {
        current = customHook(current, mod);
      }
    }

    this.cachedMesh = cloneEditable(current);
    this.cachedKey = key;
    this.cachedWeightedAngle = weightedAngle;
    return current;
  }

  toBufferGeometry(): BufferGeometry {
    const evaluated = this.evaluate();
    if (this.cachedWeightedAngle !== null) {
      return buildWeightedNormalGeometry(evaluated, this.cachedWeightedAngle);
    }
    return evaluated.toBufferGeometry({ flatShaded: true, computeTangents: true });
  }

  applyToBase(): void {
    const res = this.evaluate();
    this.baseMesh.vertices.length = 0;
    for (const v of res.vertices) this.baseMesh.vertices.push(v.clone());
    this.baseMesh.faces.length = 0;
    for (const f of res.faces) this.baseMesh.faces.push({ vertices: [...f.vertices] });
    this.modifiers.length = 0;
    this.invalidate();
  }
}

function cloneEditable(src: EditableMesh): EditableMesh {
  const c = new EditableMesh();
  for (const v of src.vertices) c.vertices.push(v.clone());
  for (const f of src.faces) c.faces.push({ vertices: [...f.vertices] });
  return c;
}

function applySolidify(mesh: EditableMesh, thickness: number): EditableMesh {
  const out = new EditableMesh();
  const nVerts = mesh.vertices.length;
  const vNormals = Array.from({ length: nVerts }, () => new Vector3());
  for (let fi = 0; fi < mesh.faces.length; fi++) {
    const fn = mesh.computeFaceNormal(fi);
    for (const vi of mesh.faces[fi]!.vertices) vNormals[vi]!.add(fn);
  }
  for (let i = 0; i < nVerts; i++) {
    out.vertices.push(mesh.vertices[i]!.clone());
  }
  for (let i = 0; i < nVerts; i++) {
    const n = vNormals[i]!;
    if (n.lengthSquared() < 1e-8) n.set(0, 1, 0);
    else n.normalize();
    out.vertices.push(mesh.vertices[i]!.clone().addScaledVector(n, thickness));
  }
  for (const f of mesh.faces) {
    out.faces.push({ vertices: [...f.vertices] });
    out.faces.push({ vertices: [...f.vertices].reverse().map((vi) => vi + nVerts) });
  }
  // Stitch boundary rim quads cleanly
  const edgeCount = new Map<string, { a: number; b: number; cnt: number }>();
  for (const f of mesh.faces) {
    for (let i = 0; i < f.vertices.length; i++) {
      const a = f.vertices[i]!, b = f.vertices[(i + 1) % f.vertices.length]!;
      const k = a < b ? `${a}:${b}` : `${b}:${a}`;
      const rec = edgeCount.get(k);
      if (rec) rec.cnt++;
      else edgeCount.set(k, { a, b, cnt: 1 });
    }
  }
  for (const rec of edgeCount.values()) {
    if (rec.cnt === 1) {
      out.faces.push({ vertices: [rec.b, rec.a, rec.a + nVerts, rec.b + nVerts] });
    }
  }
  return out;
}

export type GeometryNodeKind =
  | 'primitive_box'
  | 'transform'
  | 'bevel'
  | 'array_linear'
  | 'subdivide'
  | 'boolean_csg'
  | 'merge'
  | 'output';

export interface GeometryGraphNode {
  readonly id: string;
  readonly kind: GeometryNodeKind;
  params: Record<string, unknown>;
  readonly inputs?: readonly string[];
}

/**
 * Typed Procedural Geometry Graph (Geometry Nodes) with DAG validation, incremental node caching,
 * and AI-agent-friendly construction APIs.
 */
export class GeometryGraph {
  private readonly nodes = new Map<string, GeometryGraphNode>();
  private readonly cache = new Map<string, EditableMesh>();

  addNode(node: GeometryGraphNode): this {
    if (!node.id.trim()) throw new TypeError('GeometryGraph node id cannot be empty.');
    this.nodes.set(node.id, { ...node, params: { ...node.params }, inputs: node.inputs ? [...node.inputs] : [] });
    this.invalidateFrom(node.id);
    return this;
  }

  updateNodeParams(id: string, patch: Record<string, unknown>): this {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`GeometryGraph has no node "${id}".`);
    n.params = { ...n.params, ...patch };
    this.invalidateFrom(id);
    return this;
  }

  invalidateFrom(nodeId: string): void {
    this.cache.delete(nodeId);
    // Conservatively clear downstream dependents
    for (const [id, n] of this.nodes.entries()) {
      if (n.inputs?.includes(nodeId)) this.invalidateFrom(id);
    }
  }

  evaluate(outputId?: string): EditableMesh {
    const targetId =
      outputId ??
      [...this.nodes.values()].find((n) => n.kind === 'output')?.id ??
      [...this.nodes.keys()].pop();
    if (!targetId) throw new Error('GeometryGraph is empty.');
    return cloneEditable(this.evalNode(targetId, new Set()));
  }

  private evalNode(id: string, stack: Set<string>): EditableMesh {
    if (stack.has(id)) throw new Error(`Cycle detected in GeometryGraph at "${id}".`);
    const cached = this.cache.get(id);
    if (cached) return cached;
    const node = this.nodes.get(id);
    if (!node) throw new Error(`Missing GeometryGraph node "${id}".`);

    stack.add(id);
    const ins = (node.inputs ?? []).map((inId) => this.evalNode(inId, stack));
    stack.delete(id);

    let out: EditableMesh;
    if (node.kind === 'primitive_box') {
      out = EditableMesh.createBox(
        Number(node.params.width ?? 1),
        Number(node.params.height ?? 1),
        Number(node.params.depth ?? 1),
      );
    } else if (node.kind === 'transform') {
      out = cloneEditable(ins[0] ?? EditableMesh.createBox(1, 1, 1));
      const tx = Number(node.params.tx ?? 0), ty = Number(node.params.ty ?? 0), tz = Number(node.params.tz ?? 0);
      const sx = Number(node.params.sx ?? 1), sy = Number(node.params.sy ?? 1), sz = Number(node.params.sz ?? 1);
      const rx = Number(node.params.rx ?? 0), ry = Number(node.params.ry ?? 0), rz = Number(node.params.rz ?? 0);
      const q = new Quaternion().setFromEuler(new Euler(rx, ry, rz));
      const mat = new Matrix4().compose(new Vector3(tx, ty, tz), q, new Vector3(sx, sy, sz));
      for (const v of out.vertices) {
        v.applyMatrix4(mat);
      }
    } else if (node.kind === 'bevel') {
      out = cloneEditable(ins[0] ?? EditableMesh.createBox(1, 1, 1));
      out.bevelAllEdges(Number(node.params.width ?? 0.06));
    } else if (node.kind === 'subdivide') {
      out = cloneEditable(ins[0] ?? EditableMesh.createBox(1, 1, 1));
      out.subdivideCatmullClark(Number(node.params.levels ?? 1));
    } else if (node.kind === 'array_linear') {
      const base = ins[0] ?? EditableMesh.createBox(1, 1, 1);
      const cnt = Math.max(1, Math.min(24, Math.round(Number(node.params.count ?? 3))));
      const dx = Number(node.params.dx ?? 1.5), dy = Number(node.params.dy ?? 0), dz = Number(node.params.dz ?? 0);
      const parts: EditableMesh[] = [];
      for (let i = 0; i < cnt; i++) {
        const c = cloneEditable(base);
        for (const v of c.vertices) v.set(v.x + dx * i, v.y + dy * i, v.z + dz * i);
        parts.push(c);
      }
      out = joinEditableMeshes(parts);
    } else if (node.kind === 'boolean_csg') {
      const a = ins[0] ?? EditableMesh.createBox(1, 1, 1);
      const b = ins[1] ?? EditableMesh.createBox(0.5, 0.5, 0.5);
      out = booleanSolidOp(a, b, (node.params.op as BooleanOpKind) ?? 'difference');
    } else if (node.kind === 'merge') {
      out = joinEditableMeshes(ins.length > 0 ? ins : [EditableMesh.createBox(1, 1, 1)]);
    } else {
      out = cloneEditable(ins[0] ?? EditableMesh.createBox(1, 1, 1));
    }

    this.cache.set(id, out);
    return out;
  }
}
