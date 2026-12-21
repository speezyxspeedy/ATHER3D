import { preprocessShader, type PreprocessedShader, type ShaderLanguage } from '@aether3d/shaders';
import { ShaderGraph, type CompiledShaderResult } from './ShaderGraph.js';

export interface ShaderValidationReport {
  readonly valid: boolean;
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly hasSurfaceOutput: boolean;
  readonly estimatedInstructions: number;
  readonly estimatedTextureSamples: number;
  readonly complexityTier: 'lightweight' | 'medium' | 'heavy';
  readonly errors: readonly string[];
  readonly warnings: readonly string[];
}

export interface HotReloadEntry {
  readonly id: string;
  readonly revision: number;
  readonly language: ShaderLanguage;
  readonly activeSource: string;
  readonly lastCompiled: PreprocessedShader;
  readonly lastError: string | null;
}

/**
 * Analyzes a ShaderGraph for missing outputs, broken edges, and estimated ALU/texture cost.
 */
export function validateShaderGraph(graph: ShaderGraph, language: ShaderLanguage = 'glsl'): ShaderValidationReport {
  const serialized = graph.toJSON();
  const nodeIds = new Set(serialized.nodes.map((n) => n.id));
  const errors: string[] = [];
  const warnings: string[] = [];
  const hasSurfaceOutput = serialized.nodes.some((n) => n.kind === 'surface_output');

  if (!hasSurfaceOutput) {
    errors.push('ShaderGraph does not contain a surface_output node.');
  }

  for (const edge of serialized.edges) {
    if (!nodeIds.has(edge.fromNode)) errors.push(`Edge references missing source node "${edge.fromNode}".`);
    if (!nodeIds.has(edge.toNode)) errors.push(`Edge references missing target node "${edge.toNode}".`);
  }

  let estInstructions = 6;
  let estSamples = 0;
  for (const node of serialized.nodes) {
    if (node.kind === 'fbm') {
      const oct = Number(node.params?.octaves ?? 4);
      estInstructions += 18 * Math.max(1, oct);
    } else if (node.kind === 'voronoi_edge') {
      estInstructions += 36;
    } else if (node.kind === 'anime_hair' || node.kind === 'subsurface_wrap' || node.kind === 'toon_ramp') {
      estInstructions += 16;
    } else if (node.kind === 'triplanar_weights') {
      estInstructions += 14;
      estSamples += 3;
    } else {
      estInstructions += 3;
    }
  }

  try {
    if (hasSurfaceOutput) {
      graph.compile(language);
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  if (estInstructions > 180) {
    warnings.push(`High estimated ALU cost (${estInstructions} ops) may reduce mobile fragment throughput.`);
  }

  return {
    valid: errors.length === 0,
    nodeCount: serialized.nodes.length,
    edgeCount: serialized.edges.length,
    hasSurfaceOutput,
    estimatedInstructions: estInstructions,
    estimatedTextureSamples: estSamples,
    complexityTier: estInstructions > 160 ? 'heavy' : estInstructions > 70 ? 'medium' : 'lightweight',
    errors,
    warnings,
  };
}

/**
 * Variant compilation cache keyed by `(shaderKey, defines, language)` eliminating redundant
 * shader preprocessor rebuilds across material permutations.
 */
export class ShaderVariantCache {
  private readonly cache = new Map<string, CompiledShaderResult>();
  hits = 0;
  misses = 0;

  compile(
    shaderKey: string,
    graph: ShaderGraph,
    language: ShaderLanguage,
    variantFlags: Record<string, string | number | boolean> = {},
  ): CompiledShaderResult {
    const flagSig = Object.entries(variantFlags)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${String(v)}`)
      .join(';');
    const cacheKey = `${shaderKey}::${language}::${flagSig}`;
    const existing = this.cache.get(cacheKey);
    if (existing) {
      this.hits++;
      return existing;
    }
    this.misses++;
    const compiled = graph.compile(language);
    this.cache.set(cacheKey, compiled);
    return compiled;
  }

  get size(): number {
    return this.cache.size;
  }

  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }
}

/**
 * Runtime hot-reload registry validating preprocessor syntax and brace balance
 * before swapping active shaders, rolling back safely on compilation failure.
 */
export class ShaderHotReloadRegistry {
  private readonly entries = new Map<string, HotReloadEntry>();
  private readonly listeners = new Set<(entry: HotReloadEntry) => void>();

  register(id: string, source: string, language: ShaderLanguage = 'glsl'): HotReloadEntry {
    const compiled = this.validateAndPreprocess(source, language);
    const entry: HotReloadEntry = {
      id,
      revision: 1,
      language,
      activeSource: source,
      lastCompiled: compiled,
      lastError: null,
    };
    this.entries.set(id, entry);
    return entry;
  }

  reload(id: string, nextSource: string): { ok: boolean; entry: HotReloadEntry } {
    const existing = this.entries.get(id);
    if (!existing) throw new Error(`ShaderHotReloadRegistry has no registered shader "${id}".`);
    try {
      const compiled = this.validateAndPreprocess(nextSource, existing.language);
      const updated: HotReloadEntry = {
        id,
        revision: existing.revision + 1,
        language: existing.language,
        activeSource: nextSource,
        lastCompiled: compiled,
        lastError: null,
      };
      this.entries.set(id, updated);
      for (const cb of this.listeners) cb(updated);
      return { ok: true, entry: updated };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const rolledBack: HotReloadEntry = { ...existing, lastError: msg };
      this.entries.set(id, rolledBack);
      return { ok: false, entry: rolledBack };
    }
  }

  onReload(listener: (entry: HotReloadEntry) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  get(id: string): HotReloadEntry | undefined {
    return this.entries.get(id);
  }

  private validateAndPreprocess(source: string, language: ShaderLanguage): PreprocessedShader {
    if (!source.trim()) throw new Error('Shader source cannot be empty.');
    let balance = 0;
    for (let i = 0; i < source.length; i++) {
      const c = source[i];
      if (c === '{') balance++;
      else if (c === '}') balance--;
      if (balance < 0) throw new Error('Unbalanced closing brace "}" in shader source.');
    }
    if (balance !== 0) throw new Error('Unclosed block "{" in shader source.');
    return preprocessShader(source, { language });
  }
}

export function createHybridPbrToonGraph(): ShaderGraph {
  return new ShaderGraph()
    .addNode({ id: 'uv', kind: 'uv' })
    .addNode({ id: 'fbm', kind: 'fbm', params: { scale: 4.5, octaves: 3 } })
    .addNode({ id: 'nrm', kind: 'normal' })
    .addNode({ id: 'view', kind: 'view_dir' })
    .addNode({ id: 'baseA', kind: 'vec3', params: { value: [0.28, 0.52, 0.78] } })
    .addNode({ id: 'baseB', kind: 'vec3', params: { value: [0.85, 0.92, 0.98] } })
    .addNode({ id: 'mix', kind: 'mix' })
    .addNode({ id: 'toon', kind: 'toon_ramp', params: { bands: 3 } })
    .addNode({ id: 'out', kind: 'surface_output' })
    .connect('uv', 'out', 'fbm', 'uv')
    .connect('baseA', 'out', 'mix', 'a')
    .connect('baseB', 'out', 'mix', 'b')
    .connect('fbm', 'out', 'mix', 't')
    .connect('mix', 'out', 'toon', 'albedo')
    .connect('nrm', 'out', 'toon', 'normal')
    .connect('view', 'out', 'toon', 'viewDir')
    .connect('toon', 'out', 'out', 'color');
}
