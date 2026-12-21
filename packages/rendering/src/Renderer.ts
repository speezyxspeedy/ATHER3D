import type { Camera, Scene } from '@aether3d/scene';
import type { RenderTarget2D, RenderTarget2DOptions } from './RenderTarget2D.js';

export type RendererBackend = 'webgl2' | 'webgpu';

export interface TypedScreenPassUniform {
  readonly kind: 'floatv' | 'vec3v' | 'vec4v' | 'mat4v' | 'int';
  readonly value: number | readonly number[] | Float32Array | Float64Array;
}

export type ScreenPassUniformValue =
  | number
  | readonly number[]
  | Float32Array
  | Float64Array
  | TypedScreenPassUniform;

export interface ScreenPassOptions {
  readonly fragmentShader: string;
  readonly inputTarget: RenderTarget2D | null;
  readonly outputTarget: RenderTarget2D | null;
  readonly depthTarget?: RenderTarget2D | null;
  readonly secondaryTarget?: RenderTarget2D | null;
  readonly shadowTarget?: RenderTarget2D | null;
  readonly uniforms?: Readonly<Record<string, ScreenPassUniformValue>>;
}

export interface RendererShadowState {
  readonly shadowTarget: RenderTarget2D | null;
  readonly cascadeMatrices: Float32Array;
  readonly cascadeSplits: Float32Array;
  readonly cascadeRects: Float32Array;
  readonly cascadeCount: number;
  readonly lightDirection: readonly [number, number, number];
  readonly lightColor: readonly [number, number, number];
  readonly bias: number;
  readonly shadowDirectionalIndex: number;
}

export interface SceneRenderPipeline {
  render(scene: Scene, camera: Camera, deltaTime?: number): void;
  setSize?(width: number, height: number): void;
}

export interface RendererCapabilities {
  readonly backend: RendererBackend;
  readonly maxTextureSize: number;
  readonly maxVertexAttributes: number;
  readonly maxSamples: number;
  readonly instancing: boolean;
  readonly hdrRenderTargets?: boolean;
  readonly maxAnisotropy?: number;
}

export interface Renderer<Surface = unknown> {
  readonly backend: RendererBackend;
  readonly capabilities: RendererCapabilities | null;
  initialize(surface: Surface): void | Promise<void>;
  render(scene: Scene, camera: Camera): void;
  createRenderTarget(width: number, height: number, options?: RenderTarget2DOptions): RenderTarget2D;
  setRenderTarget(target: RenderTarget2D | null): void;
  renderScreenPass?(options: ScreenPassOptions): void;
  getActiveShadowState?(): RendererShadowState | null;
  dispose(): void;
}
