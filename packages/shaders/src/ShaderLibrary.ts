import { BUILTIN_SHADER_CHUNKS, type ShaderChunkPair, type ShaderLanguage } from './ShaderChunks.js';

export interface PreprocessShaderOptions {
  language: ShaderLanguage;
  defines?: Record<string, string | number | boolean>;
  library?: ShaderLibrary;
}

export interface PreprocessedShader {
  code: string;
  includedChunks: string[];
}

const INCLUDE_PATTERN = /^(\s*)#include\s+<([a-zA-Z0-9_/-]+)>\s*$/;

export class ShaderLibrary {
  private readonly chunks = new Map<string, ShaderChunkPair>();

  constructor(seedDefaults = true) {
    if (seedDefaults) {
      for (const [name, pair] of Object.entries(BUILTIN_SHADER_CHUNKS)) {
        this.chunks.set(name, { ...pair });
      }
    }
  }

  register(name: string, chunk: ShaderChunkPair): this {
    if (!name.trim()) throw new Error('Shader chunk name cannot be empty.');
    this.chunks.set(name, { ...chunk });
    return this;
  }

  has(name: string): boolean {
    return this.chunks.has(name);
  }

  get(name: string, language: ShaderLanguage): string {
    const entry = this.chunks.get(name);
    if (!entry) throw new Error(`Unknown shader chunk "${name}".`);
    return entry[language];
  }

  list(): string[] {
    return [...this.chunks.keys()];
  }
}

export const defaultShaderLibrary = new ShaderLibrary(true);

export function preprocessShader(
  source: string,
  options: PreprocessShaderOptions,
): PreprocessedShader {
  const library = options.library ?? defaultShaderLibrary;
  const includedChunks: string[] = [];

  const expand = (text: string, stack: string[]): string => {
    const lines = text.split(/\r?\n/);
    const out: string[] = [];
    for (const line of lines) {
      const match = INCLUDE_PATTERN.exec(line);
      if (!match) {
        out.push(line);
        continue;
      }
      const chunkName = match[2]!;
      if (stack.includes(chunkName)) {
        throw new Error(`Circular shader #include detected: ${[...stack, chunkName].join(' -> ')}`);
      }
      const chunkBody = library.get(chunkName, options.language);
      includedChunks.push(chunkName);
      out.push(expand(chunkBody, [...stack, chunkName]));
    }
    return out.join('\n');
  };

  let code = expand(source, []);
  const defines = options.defines ? Object.entries(options.defines) : [];
  if (defines.length > 0) {
    const defineLines = defines.map(([key, value]) => {
      if (options.language === 'glsl') {
        return value === true ? `#define ${key} 1` : value === false ? `#define ${key} 0` : `#define ${key} ${value}`;
      }
      return typeof value === 'boolean'
        ? `const ${key}: bool = ${value};`
        : typeof value === 'number'
          ? `const ${key} = ${value};`
          : `// ${key}=${value}`;
    });
    const banner = defineLines.join('\n');
    if (options.language === 'glsl' && code.startsWith('#version')) {
      const newline = code.indexOf('\n');
      code = newline === -1 ? `${code}\n${banner}` : `${code.slice(0, newline + 1)}${banner}\n${code.slice(newline + 1)}`;
    } else {
      code = `${banner}\n${code}`;
    }
  }

  return { code, includedChunks };
}
