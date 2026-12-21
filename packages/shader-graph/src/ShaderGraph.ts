import {
  defaultShaderLibrary,
  preprocessShader,
  type ShaderLanguage,
} from '@aether3d/shaders';

export type ShaderValueType = 'float' | 'vec2' | 'vec3' | 'vec4';

export type ShaderNodeKind =
  | 'uv'
  | 'time'
  | 'world_pos'
  | 'normal'
  | 'view_dir'
  | 'float'
  | 'vec3'
  | 'add'
  | 'mul'
  | 'mix'
  | 'step'
  | 'smoothstep'
  | 'sin'
  | 'fresnel'
  | 'fbm'
  | 'voronoi_edge'
  | 'toon_ramp'
  | 'subsurface_wrap'
  | 'anime_hair'
  | 'triplanar_weights'
  | 'surface_output';

export interface ShaderGraphNode {
  id: string;
  kind: ShaderNodeKind;
  params?: Record<string, number | readonly [number, number, number]>;
}

export interface ShaderGraphEdge {
  fromNode: string;
  fromSocket: string;
  toNode: string;
  toSocket: string;
}

export interface CompiledShaderResult {
  language: ShaderLanguage;
  code: string;
  rawSource: string;
  requiredChunks: string[];
  nodeCount: number;
}

export interface SerializedShaderGraph {
  nodes: ShaderGraphNode[];
  edges: ShaderGraphEdge[];
}

export class ShaderGraph {
  private readonly nodes = new Map<string, ShaderGraphNode>();
  private readonly edges: ShaderGraphEdge[] = [];

  addNode(node: ShaderGraphNode): this {
    if (!node.id.trim()) {
      throw new TypeError('ShaderGraph node id cannot be empty.');
    }
    this.nodes.set(node.id, {
      id: node.id,
      kind: node.kind,
      ...(node.params ? { params: { ...node.params } } : {}),
    });
    return this;
  }

  connect(
    fromNode: string,
    fromSocket: string,
    toNode: string,
    toSocket: string,
  ): this {
    if (!this.nodes.has(fromNode)) {
      throw new Error(`Unknown source node "${fromNode}".`);
    }
    if (!this.nodes.has(toNode)) {
      throw new Error(`Unknown target node "${toNode}".`);
    }
    // Replace any existing edge driving the same target socket
    for (let i = this.edges.length - 1; i >= 0; i--) {
      const e = this.edges[i]!;
      if (e.toNode === toNode && e.toSocket === toSocket) {
        this.edges.splice(i, 1);
      }
    }
    this.edges.push({ fromNode, fromSocket, toNode, toSocket });
    return this;
  }

  getNodes(): readonly ShaderGraphNode[] {
    return Array.from(this.nodes.values());
  }

  getEdges(): readonly ShaderGraphEdge[] {
    return this.edges;
  }

  /** Topological sort + DAG validation; throws on cycles or missing surface_output. */
  validate(): ShaderGraphNode[] {
    const inDegree = new Map<string, number>();
    const outgoing = new Map<string, string[]>();
    for (const id of this.nodes.keys()) {
      inDegree.set(id, 0);
      outgoing.set(id, []);
    }
    for (const edge of this.edges) {
      if (!this.nodes.has(edge.fromNode) || !this.nodes.has(edge.toNode)) {
        throw new Error(`Invalid edge ${edge.fromNode} -> ${edge.toNode}.`);
      }
      outgoing.get(edge.fromNode)!.push(edge.toNode);
      inDegree.set(edge.toNode, (inDegree.get(edge.toNode) ?? 0) + 1);
    }

    const queue: string[] = [];
    for (const [id, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(id);
    }

    const ordered: ShaderGraphNode[] = [];
    while (queue.length > 0) {
      const current = queue.shift()!;
      ordered.push(this.nodes.get(current)!);
      for (const next of outgoing.get(current) ?? []) {
        const nextDeg = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, nextDeg);
        if (nextDeg === 0) queue.push(next);
      }
    }

    if (ordered.length !== this.nodes.size) {
      throw new Error('ShaderGraph contains a cycle.');
    }
    if (!ordered.some((n) => n.kind === 'surface_output')) {
      throw new Error('ShaderGraph requires a "surface_output" node.');
    }
    return ordered;
  }

  compile(language: ShaderLanguage = 'glsl'): CompiledShaderResult {
    const ordered = this.validate();
    const chunks = new Set<string>();
    const varNames = new Map<string, string>();
    const lines: string[] = [];

    const incoming = (nodeId: string, socket: string): string | undefined => {
      const edge = this.edges.find((e) => e.toNode === nodeId && e.toSocket === socket);
      if (!edge) return undefined;
      return varNames.get(edge.fromNode);
    };

    const fmtFloat = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
    const fmtVec3 = (v: readonly [number, number, number], lang: ShaderLanguage): string => {
      const ctor = lang === 'glsl' ? 'vec3' : 'vec3f';
      return `${ctor}(${fmtFloat(v[0])}, ${fmtFloat(v[1])}, ${fmtFloat(v[2])})`;
    };

    const decl = (lang: ShaderLanguage, type: ShaderValueType, name: string, expr: string): string => {
      if (lang === 'glsl') return `  ${type} ${name} = ${expr};`;
      const wgslType = type === 'float' ? 'f32' : `${type}f`;
      return `  let ${name}: ${wgslType} = ${expr};`;
    };

    for (let i = 0; i < ordered.length; i++) {
      const node = ordered[i]!;
      const safeId = node.id.replace(/[^a-zA-Z0-9_]/g, '_');
      const vName = `n_${safeId}_${i}`;
      varNames.set(node.id, vName);

      switch (node.kind) {
        case 'uv':
          lines.push(decl(language, 'vec2', vName, 'vUV'));
          break;
        case 'time':
          lines.push(decl(language, 'float', vName, 'uTime'));
          break;
        case 'world_pos':
          lines.push(decl(language, 'vec3', vName, 'vWorldPos'));
          break;
        case 'normal':
          lines.push(decl(language, 'vec3', vName, 'normalize(vNormal)'));
          break;
        case 'view_dir':
          lines.push(decl(language, 'vec3', vName, 'normalize(uCameraPos - vWorldPos)'));
          break;
        case 'float': {
          const val = typeof node.params?.value === 'number' ? node.params.value : 1;
          lines.push(decl(language, 'float', vName, fmtFloat(val)));
          break;
        }
        case 'vec3': {
          const val = Array.isArray(node.params?.value)
            ? (node.params!.value as readonly [number, number, number])
            : ([1, 1, 1] as const);
          lines.push(decl(language, 'vec3', vName, fmtVec3(val, language)));
          break;
        }
        case 'add': {
          const a = incoming(node.id, 'a') ?? fmtFloat(0);
          const b = incoming(node.id, 'b') ?? fmtFloat(0);
          lines.push(decl(language, 'float', vName, `(${a} + ${b})`));
          break;
        }
        case 'mul': {
          const a = incoming(node.id, 'a') ?? fmtFloat(1);
          const b = incoming(node.id, 'b') ?? fmtFloat(1);
          lines.push(decl(language, 'float', vName, `(${a} * ${b})`));
          break;
        }
        case 'sin': {
          const x = incoming(node.id, 'x') ?? '0.0';
          lines.push(decl(language, 'float', vName, `sin(${x})`));
          break;
        }
        case 'step': {
          const edge = incoming(node.id, 'edge') ?? fmtFloat(typeof node.params?.edge === 'number' ? node.params.edge : 0.5);
          const x = incoming(node.id, 'x') ?? '0.0';
          lines.push(decl(language, 'float', vName, `step(${edge}, ${x})`));
          break;
        }
        case 'smoothstep': {
          const e0 = fmtFloat(typeof node.params?.min === 'number' ? node.params.min : 0.2);
          const e1 = fmtFloat(typeof node.params?.max === 'number' ? node.params.max : 0.8);
          const x = incoming(node.id, 'x') ?? '0.0';
          lines.push(decl(language, 'float', vName, `smoothstep(${e0}, ${e1}, ${x})`));
          break;
        }
        case 'mix': {
          const a = incoming(node.id, 'a') ?? fmtVec3([0, 0, 0], language);
          const b = incoming(node.id, 'b') ?? fmtVec3([1, 1, 1], language);
          const t = incoming(node.id, 't') ?? fmtFloat(0.5);
          lines.push(decl(language, 'vec3', vName, `mix(${a}, ${b}, ${t})`));
          break;
        }
        case 'fresnel': {
          chunks.add('stylized_fresnel_rim');
          const n = incoming(node.id, 'normal') ?? 'normalize(vNormal)';
          const v = incoming(node.id, 'viewDir') ?? 'normalize(uCameraPos - vWorldPos)';
          const power = fmtFloat(typeof node.params?.power === 'number' ? node.params.power : 3.0);
          const rimCol = fmtVec3([1, 1, 1], language);
          lines.push(
            decl(language, 'vec3', vName, `stylizedRimLight(${n}, ${v}, ${rimCol}, ${power}, 0.35, 0.35)`),
          );
          break;
        }
        case 'fbm': {
          chunks.add('noise_hash');
          chunks.add('noise_value_fbm');
          const uv = incoming(node.id, 'uv') ?? 'vUV';
          const scale = fmtFloat(typeof node.params?.scale === 'number' ? node.params.scale : 4.0);
          const octaves = Math.max(1, Math.min(6, Math.round(typeof node.params?.octaves === 'number' ? node.params.octaves : 4)));
          lines.push(decl(language, 'float', vName, `fbm2D(${uv} * ${scale}, ${octaves})`));
          break;
        }
        case 'voronoi_edge': {
          chunks.add('noise_hash');
          chunks.add('noise_voronoi');
          const uv = incoming(node.id, 'uv') ?? 'vUV';
          const phase = incoming(node.id, 'phase') ?? 'uTime';
          const scale = fmtFloat(typeof node.params?.scale === 'number' ? node.params.scale : 6.0);
          const smooth = fmtFloat(typeof node.params?.smoothness === 'number' ? node.params.smoothness : 0.25);
          lines.push(decl(language, 'float', vName, `voronoiEdge(${uv} * ${scale}, ${phase}, ${smooth})`));
          break;
        }
        case 'toon_ramp': {
          chunks.add('stylized_toon_cel');
          const albedo = incoming(node.id, 'albedo') ?? fmtVec3([0.8, 0.6, 0.5], language);
          const n = incoming(node.id, 'normal') ?? 'normalize(vNormal)';
          const v = incoming(node.id, 'viewDir') ?? 'normalize(uCameraPos - vWorldPos)';
          const bands = fmtFloat(typeof node.params?.bands === 'number' ? node.params.bands : 3.0);
          const shadowTint = fmtVec3([0.35, 0.38, 0.55], language);
          const lightCol = fmtVec3([1, 0.98, 0.92], language);
          const rimCol = fmtVec3([0.9, 0.95, 1], language);
          lines.push(
            decl(
              language,
              'vec3',
              vName,
              `evalStylizedToon(${albedo}, ${n}, ${v}, normalize(uLightDir), ${lightCol}, ${shadowTint}, ${bands}, ${rimCol}, 3.0, 0.35)`,
            ),
          );
          break;
        }
        case 'subsurface_wrap': {
          chunks.add('pbr_subsurface');
          const albedo = incoming(node.id, 'albedo') ?? fmtVec3([0.92, 0.72, 0.64], language);
          const n = incoming(node.id, 'normal') ?? 'normalize(vNormal)';
          const v = incoming(node.id, 'viewDir') ?? 'normalize(uCameraPos - vWorldPos)';
          const strength = fmtFloat(typeof node.params?.strength === 'number' ? node.params.strength : 0.45);
          const wrap = fmtFloat(typeof node.params?.wrap === 'number' ? node.params.wrap : 0.5);
          const sssCol = fmtVec3([0.95, 0.36, 0.28], language);
          lines.push(
            decl(
              language,
              'vec3',
              vName,
              `evalSubsurfaceScattering(${n}, ${v}, normalize(uLightDir), ${albedo}, ${sssCol}, ${strength}, ${wrap})`,
            ),
          );
          break;
        }
        case 'anime_hair': {
          chunks.add('anime_hair_specular');
          const n = incoming(node.id, 'normal') ?? 'normalize(vNormal)';
          const v = incoming(node.id, 'viewDir') ?? 'normalize(uCameraPos - vWorldPos)';
          const shift = fmtFloat(typeof node.params?.shift === 'number' ? node.params.shift : 0.15);
          const power = fmtFloat(typeof node.params?.power === 'number' ? node.params.power : 48.0);
          const pCol = fmtVec3([0.95, 0.96, 1.0], language);
          const sCol = fmtVec3([0.45, 0.65, 1.0], language);
          const upTan = fmtVec3([0.0, 1.0, 0.0], language);
          lines.push(
            decl(
              language,
              'vec3',
              vName,
              `evalAnimeHairSpec(${n}, ${upTan}, ${v}, normalize(uLightDir), ${shift}, ${power}, ${pCol}, ${sCol})`,
            ),
          );
          break;
        }
        case 'triplanar_weights': {
          chunks.add('triplanar_weights');
          const n = incoming(node.id, 'normal') ?? 'normalize(vNormal)';
          const sharp = fmtFloat(typeof node.params?.sharpness === 'number' ? node.params.sharpness : 4.0);
          lines.push(decl(language, 'vec3', vName, `computeTriplanarWeights(${n}, ${sharp})`));
          break;
        }
        case 'surface_output': {
          const color = incoming(node.id, 'color') ?? fmtVec3([1, 0, 1], language);
          const alpha = incoming(node.id, 'alpha') ?? fmtFloat(1.0);
          if (language === 'glsl') {
            lines.push(`  fragColor = vec4(${color}, ${alpha});`);
          } else {
            lines.push(`  return vec4f(${color}, ${alpha});`);
          }
          break;
        }
      }
    }

    const includes = Array.from(chunks)
      .map((c) => `#include <${c}>`)
      .join('\n');

    const rawSource =
      language === 'glsl'
        ? `#version 300 es
precision highp float;
in vec2 vUV;
in vec3 vWorldPos;
in vec3 vNormal;
uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uLightDir;
out vec4 fragColor;
${includes}
void main() {
${lines.join('\n')}
}`
        : `struct FragmentInput {
  @location(0) vUV: vec2f,
  @location(1) vWorldPos: vec3f,
  @location(2) vNormal: vec3f,
}
@group(0) @binding(0) var<uniform> uTime: f32;
@group(0) @binding(1) var<uniform> uCameraPos: vec3f;
@group(0) @binding(2) var<uniform> uLightDir: vec3f;
${includes}
@fragment
fn fragmentMain(in: FragmentInput) -> @location(0) vec4f {
  let vUV = in.vUV;
  let vWorldPos = in.vWorldPos;
  let vNormal = in.vNormal;
${lines.join('\n')}
}`;

    const preprocessed = preprocessShader(rawSource, {
      language,
      library: defaultShaderLibrary,
    });

    return {
      language,
      code: preprocessed.code,
      rawSource,
      requiredChunks: Array.from(chunks),
      nodeCount: ordered.length,
    };
  }

  toJSON(): SerializedShaderGraph {
    return {
      nodes: this.getNodes().map((n) => ({
        id: n.id,
        kind: n.kind,
        ...(n.params ? { params: { ...n.params } } : {}),
      })),
      edges: this.edges.map((e) => ({ ...e })),
    };
  }

  static fromJSON(data: SerializedShaderGraph): ShaderGraph {
    const graph = new ShaderGraph();
    for (const node of data.nodes) {
      graph.addNode(node);
    }
    for (const edge of data.edges) {
      graph.connect(edge.fromNode, edge.fromSocket, edge.toNode, edge.toSocket);
    }
    return graph;
  }
}

export function createStylizedWaterGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'uv', kind: 'uv' })
    .addNode({ id: 'time', kind: 'time' })
    .addNode({ id: 'voronoi', kind: 'voronoi_edge', params: { scale: 6.0, smoothness: 0.25 } })
    .addNode({ id: 'foam_mask', kind: 'smoothstep', params: { min: 0.06, max: 0.14 } })
    .addNode({ id: 'deep', kind: 'vec3', params: { value: [0.05, 0.36, 0.62] } })
    .addNode({ id: 'foam', kind: 'vec3', params: { value: [0.92, 0.99, 1.0] } })
    .addNode({ id: 'blend', kind: 'mix' })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('uv', 'out', 'voronoi', 'uv')
    .connect('time', 'out', 'voronoi', 'phase')
    .connect('voronoi', 'out', 'foam_mask', 'x')
    .connect('deep', 'out', 'blend', 'a')
    .connect('foam', 'out', 'blend', 'b')
    .connect('foam_mask', 'out', 'blend', 't')
    .connect('blend', 'out', 'out', 'color');
}

export function createAnimeToonGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'albedo', kind: 'vec3', params: { value: [0.92, 0.42, 0.36] } })
    .addNode({ id: 'normal', kind: 'normal' })
    .addNode({ id: 'view', kind: 'view_dir' })
    .addNode({ id: 'toon', kind: 'toon_ramp', params: { bands: 3 } })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('albedo', 'out', 'toon', 'albedo')
    .connect('normal', 'out', 'toon', 'normal')
    .connect('view', 'out', 'toon', 'viewDir')
    .connect('toon', 'out', 'out', 'color');
}

export function createProceduralStoneGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'uv', kind: 'uv' })
    .addNode({ id: 'fbm', kind: 'fbm', params: { scale: 5.0, octaves: 4 } })
    .addNode({ id: 'mask', kind: 'smoothstep', params: { min: 0.25, max: 0.75 } })
    .addNode({ id: 'dark', kind: 'vec3', params: { value: [0.22, 0.24, 0.27] } })
    .addNode({ id: 'light', kind: 'vec3', params: { value: [0.56, 0.58, 0.61] } })
    .addNode({ id: 'mix', kind: 'mix' })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('uv', 'out', 'fbm', 'uv')
    .connect('fbm', 'out', 'mask', 'x')
    .connect('dark', 'out', 'mix', 'a')
    .connect('light', 'out', 'mix', 'b')
    .connect('mask', 'out', 'mix', 't')
    .connect('mix', 'out', 'out', 'color');
}

export function createAnimeHairGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'normal', kind: 'normal' })
    .addNode({ id: 'view', kind: 'view_dir' })
    .addNode({ id: 'hair', kind: 'anime_hair', params: { shift: 0.16, power: 54.0 } })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('normal', 'out', 'hair', 'normal')
    .connect('view', 'out', 'hair', 'viewDir')
    .connect('hair', 'out', 'out', 'color');
}

export function createSubsurfaceSkinGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'albedo', kind: 'vec3', params: { value: [0.95, 0.74, 0.66] } })
    .addNode({ id: 'normal', kind: 'normal' })
    .addNode({ id: 'view', kind: 'view_dir' })
    .addNode({ id: 'sss', kind: 'subsurface_wrap', params: { strength: 0.5, wrap: 0.55 } })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('albedo', 'out', 'sss', 'albedo')
    .connect('normal', 'out', 'sss', 'normal')
    .connect('view', 'out', 'sss', 'viewDir')
    .connect('sss', 'out', 'out', 'color');
}
