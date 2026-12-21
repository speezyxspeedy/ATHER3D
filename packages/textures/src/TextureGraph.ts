import { tileableFbm2D, tileableNoise2D, worley2D } from './ProceduralNoise.js';
import { generateNormalMapFromHeight } from './ProceduralTextures.js';
import { DataTexture } from './Texture2D.js';

export type TextureGraphNodeType =
  | 'uv_grid'
  | 'fbm_noise'
  | 'worley_cells'
  | 'gradient_linear'
  | 'invert'
  | 'contrast'
  | 'threshold'
  | 'blend_multiply'
  | 'blend_lerp'
  | 'colorize'
  | 'height_to_normal'
  | 'output_albedo'
  | 'output_roughness';

export interface TextureGraphNode {
  readonly id: string;
  readonly type: TextureGraphNodeType;
  readonly params?: Record<string, number | readonly [number, number, number]>;
  readonly inputs?: Record<string, string>;
}

export interface TextureGraphEvaluation {
  readonly width: number;
  readonly height: number;
  readonly albedo: DataTexture;
  readonly roughness: DataTexture;
  readonly normal: DataTexture;
  readonly vramBytes: number;
  dispose(): void;
}

export interface TextureInspectionReport {
  readonly width: number;
  readonly height: number;
  readonly colorSpace: 'linear' | 'srgb';
  readonly isPowerOfTwo: boolean;
  readonly estimatedBytes: number;
  readonly mipmapBytes: number;
  readonly compressionHint: 'bc7_uncompressed_ready' | 'bc5_normal_candidate' | 'non_pot_warning';
  readonly warnings: readonly string[];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function sampleField(field: Float32Array, idx: number, fallback = 0.5): number {
  return field[idx] ?? fallback;
}

/**
 * Node-based procedural texture graph evaluating scalar and RGB channels into GPU-ready
 * albedo, roughness, and linear normal DataTextures without external dependencies.
 */
export class TextureGraph {
  private readonly nodes = new Map<string, TextureGraphNode>();

  addNode(node: TextureGraphNode): this {
    if (!node.id.trim()) throw new TypeError('TextureGraph node id cannot be empty.');
    this.nodes.set(node.id, {
      ...node,
      ...(node.params ? { params: { ...node.params } } : {}),
      ...(node.inputs ? { inputs: { ...node.inputs } } : {}),
    });
    return this;
  }

  getNodeIds(): string[] {
    return [...this.nodes.keys()];
  }

  evaluate(width = 128, height = 128, seed = 404): TextureGraphEvaluation {
    if (!Number.isInteger(width) || width < 8 || !Number.isInteger(height) || height < 8) {
      throw new RangeError('TextureGraph resolution must be integers >= 8.');
    }
    const pxCount = width * height;
    const scalarCache = new Map<string, Float32Array>();
    const rgbCache = new Map<string, Uint8Array>();
    const visiting = new Set<string>();

    const evalScalar = (nodeId: string | undefined): Float32Array => {
      if (!nodeId) {
        return new Float32Array(pxCount).fill(0.5);
      }
      const cached = scalarCache.get(nodeId);
      if (cached) return cached;
      const node = this.nodes.get(nodeId);
      if (!node) throw new Error(`Unknown TextureGraph node "${nodeId}".`);
      if (visiting.has(nodeId)) throw new Error(`Circular dependency in TextureGraph at "${nodeId}".`);
      visiting.add(nodeId);

      const out = new Float32Array(pxCount);
      const scale = Number(node.params?.scale ?? 4);
      const octaves = Math.max(1, Math.min(6, Math.round(Number(node.params?.octaves ?? 4))));
      const nodeSeed = Math.round(Number(node.params?.seed ?? seed));

      if (node.type === 'uv_grid') {
        for (let y = 0; y < height; y++) {
          const gy = ((y / height) * scale) % 1;
          for (let x = 0; x < width; x++) {
            const gx = ((x / width) * scale) % 1;
            const line = gx < 0.08 || gy < 0.08 ? 0.15 : 0.85;
            out[y * width + x] = line;
          }
        }
      } else if (node.type === 'fbm_noise') {
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            out[y * width + x] = tileableFbm2D(x / width, y / height, scale, scale, { octaves, seed: nodeSeed });
          }
        }
      } else if (node.type === 'worley_cells') {
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const w = worley2D((x / width) * scale, (y / height) * scale, nodeSeed);
            out[y * width + x] = clamp01(w.edge * 1.4);
          }
        }
      } else if (node.type === 'gradient_linear') {
        const vertical = Number(node.params?.vertical ?? 1) > 0.5;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            out[y * width + x] = vertical ? y / (height - 1) : x / (width - 1);
          }
        }
      } else if (node.type === 'invert') {
        const src = evalScalar(node.inputs?.in);
        for (let i = 0; i < pxCount; i++) out[i] = 1 - sampleField(src, i);
      } else if (node.type === 'contrast') {
        const src = evalScalar(node.inputs?.in);
        const factor = Number(node.params?.amount ?? 1.5);
        for (let i = 0; i < pxCount; i++) out[i] = clamp01((sampleField(src, i) - 0.5) * factor + 0.5);
      } else if (node.type === 'threshold') {
        const src = evalScalar(node.inputs?.in);
        const cut = Number(node.params?.cutoff ?? 0.5);
        for (let i = 0; i < pxCount; i++) out[i] = sampleField(src, i) >= cut ? 1 : 0;
      } else if (node.type === 'blend_multiply') {
        const a = evalScalar(node.inputs?.a);
        const b = evalScalar(node.inputs?.b);
        for (let i = 0; i < pxCount; i++) out[i] = sampleField(a, i) * sampleField(b, i);
      } else if (node.type === 'blend_lerp') {
        const a = evalScalar(node.inputs?.a);
        const b = evalScalar(node.inputs?.b);
        const t = evalScalar(node.inputs?.t);
        for (let i = 0; i < pxCount; i++) {
          const w = sampleField(t, i);
          out[i] = sampleField(a, i) * (1 - w) + sampleField(b, i) * w;
        }
      } else if (node.inputs?.in) {
        const src = evalScalar(node.inputs.in);
        out.set(src);
      } else {
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            out[y * width + x] = tileableNoise2D(x / width, y / height, scale, scale, nodeSeed);
          }
        }
      }

      visiting.delete(nodeId);
      scalarCache.set(nodeId, out);
      return out;
    };

    const evalRgb = (nodeId: string | undefined): Uint8Array => {
      const rgba = new Uint8Array(pxCount * 4);
      if (!nodeId) {
        for (let i = 0; i < pxCount; i++) {
          const p = i * 4;
          rgba[p] = 180; rgba[p + 1] = 185; rgba[p + 2] = 192; rgba[p + 3] = 255;
        }
        return rgba;
      }
      const cached = rgbCache.get(nodeId);
      if (cached) return cached;
      const node = this.nodes.get(nodeId);
      if (!node) throw new Error(`Unknown TextureGraph node "${nodeId}".`);

      if (node.type === 'colorize') {
        const mask = evalScalar(node.inputs?.in);
        const c0 = (node.params?.colorA as readonly [number, number, number] | undefined) ?? [48, 52, 58];
        const c1 = (node.params?.colorB as readonly [number, number, number] | undefined) ?? [192, 184, 170];
        for (let i = 0; i < pxCount; i++) {
          const t = sampleField(mask, i);
          const p = i * 4;
          rgba[p] = Math.round(c0[0] + (c1[0] - c0[0]) * t);
          rgba[p + 1] = Math.round(c0[1] + (c1[1] - c0[1]) * t);
          rgba[p + 2] = Math.round(c0[2] + (c1[2] - c0[2]) * t);
          rgba[p + 3] = 255;
        }
      } else if (node.type === 'output_albedo' && node.inputs?.in) {
        const src = evalRgb(node.inputs.in);
        rgba.set(src);
      } else {
        const s = evalScalar(nodeId);
        for (let i = 0; i < pxCount; i++) {
          const v = Math.round(sampleField(s, i) * 255);
          const p = i * 4;
          rgba[p] = v; rgba[p + 1] = v; rgba[p + 2] = v; rgba[p + 3] = 255;
        }
      }
      rgbCache.set(nodeId, rgba);
      return rgba;
    };

    let albedoNode: TextureGraphNode | undefined;
    let roughNode: TextureGraphNode | undefined;
    let heightNode: TextureGraphNode | undefined;
    for (const node of this.nodes.values()) {
      if (node.type === 'output_albedo') albedoNode = node;
      else if (node.type === 'output_roughness') roughNode = node;
      else if (node.type === 'height_to_normal') heightNode = node;
    }

    const albedoPx = evalRgb(albedoNode?.id ?? [...this.nodes.values()][0]?.id);
    const roughScalar = evalScalar(roughNode?.inputs?.in ?? roughNode?.id);
    const heightScalar = evalScalar(heightNode?.inputs?.in ?? roughNode?.inputs?.in ?? [...this.nodes.keys()][0]);

    const roughPx = new Uint8Array(pxCount * 4);
    const heightPx = new Uint8Array(pxCount * 4);
    for (let i = 0; i < pxCount; i++) {
      const p = i * 4;
      const rByte = Math.round(clamp01(sampleField(roughScalar, i, 0.55)) * 255);
      roughPx[p] = 255;
      roughPx[p + 1] = rByte;
      roughPx[p + 2] = 0;
      roughPx[p + 3] = 255;

      const hByte = Math.round(clamp01(sampleField(heightScalar, i, 0.5)) * 255);
      heightPx[p] = hByte;
      heightPx[p + 1] = hByte;
      heightPx[p + 2] = hByte;
      heightPx[p + 3] = 255;
    }

    const albedo = new DataTexture(width, height, albedoPx, { colorSpace: 'srgb', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
    const roughness = new DataTexture(width, height, roughPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat', generateMipmaps: true });
    const tempHeight = new DataTexture(width, height, heightPx, { colorSpace: 'linear', wrapS: 'repeat', wrapT: 'repeat' });
    const normal = generateNormalMapFromHeight(tempHeight, Number(heightNode?.params?.strength ?? 2.2));
    tempHeight.dispose();

    const perMapBytes = pxCount * 4 * 1.333;
    return {
      width,
      height,
      albedo,
      roughness,
      normal,
      vramBytes: Math.round(perMapBytes * 3),
      dispose() {
        albedo.dispose();
        roughness.dispose();
        normal.dispose();
      },
    };
  }
}

/**
 * Inspects texture dimensions, memory footprint, and compression readiness.
 */
export function inspectTextureBudget(texture: DataTexture): TextureInspectionReport {
  const isPotW = (texture.width & (texture.width - 1)) === 0;
  const isPotH = (texture.height & (texture.height - 1)) === 0;
  const isPowerOfTwo = isPotW && isPotH;
  const estimatedBytes = texture.width * texture.height * 4;
  const mipmapBytes = texture.generateMipmaps ? Math.round(estimatedBytes * 1.333) : estimatedBytes;
  const warnings: string[] = [];
  if (!isPowerOfTwo) warnings.push('Dimensions are not powers of two; block compression and mip chains may suffer.');
  if (texture.width > 1024 && !texture.generateMipmaps) warnings.push('High-resolution texture without mipmaps risks aliasing and cache thrashing.');
  return {
    width: texture.width,
    height: texture.height,
    colorSpace: texture.colorSpace,
    isPowerOfTwo,
    estimatedBytes,
    mipmapBytes,
    compressionHint: !isPowerOfTwo
      ? 'non_pot_warning'
      : texture.colorSpace === 'linear'
        ? 'bc5_normal_candidate'
        : 'bc7_uncompressed_ready',
    warnings,
  };
}
