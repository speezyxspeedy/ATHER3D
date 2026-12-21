import { SystemScheduler, World } from '@aether3d/ecs';
import { WebGL2Renderer, type WebGLSurface } from '@aether3d/renderer-webgl2';
import { WebGPURenderer } from '@aether3d/renderer-webgpu';
import type { Renderer, SceneRenderPipeline } from '@aether3d/rendering';
import {
  Camera,
  PerspectiveCamera,
  Scene,
  SceneNode,
} from '@aether3d/scene';

export type RendererSelection = 'auto' | 'webgl2' | 'webgpu';

export interface FrameScheduler {
  request(callback: (timestampMilliseconds: number) => void): number;
  cancel(handle: number): void;
}

export interface EngineOptions {
  renderer?: RendererSelection;
  antialias?: boolean;
  frameScheduler?: FrameScheduler;
}

const browserFrameScheduler: FrameScheduler = {
  request(callback) {
    if (typeof globalThis.requestAnimationFrame !== 'function') {
      throw new Error('requestAnimationFrame is unavailable; provide a platform FrameScheduler to start the engine.');
    }
    return globalThis.requestAnimationFrame(callback);
  },
  cancel(handle) {
    if (typeof globalThis.cancelAnimationFrame === 'function') globalThis.cancelAnimationFrame(handle);
  },
};

export class Engine {
  readonly world = new World();
  readonly systems = new SystemScheduler(this.world);
  scene: Scene | null = null;
  camera: Camera | null = null;
  private renderer: Renderer<WebGLSurface> | null = null;
  private renderPipeline: SceneRenderPipeline | null = null;
  private surface: WebGLSurface | null = null;
  private running = false;
  private frameHandle: number | null = null;
  private lastFrameTimestamp: number | null = null;
  private initializing: Promise<void> | null = null;
  private initializationGeneration = 0;
  private readonly frameScheduler: FrameScheduler;

  constructor(private readonly options: EngineOptions = {}) {
    this.frameScheduler = options.frameScheduler ?? browserFrameScheduler;
  }

  initialize(surface: WebGLSurface): void | Promise<void> {
    if (this.renderer || this.initializing) throw new Error('Engine is already initialized or initializing.');
    const selection = this.options.renderer ?? 'auto';
    if (selection !== 'auto' && selection !== 'webgl2' && selection !== 'webgpu') {
      throw new Error(`Renderer "${String(selection)}" is not included in this build.`);
    }
    if (selection === 'webgpu') {
      const renderer = new WebGPURenderer({
        antialias: this.options.antialias ?? false,
      });
      const generation = ++this.initializationGeneration;
      const initializing = renderer.initialize(surface).then(
        () => {
          if (generation !== this.initializationGeneration) {
            renderer.dispose();
            throw new Error('Engine was disposed while WebGPU initialization was in progress.');
          }
          this.renderer = renderer;
          this.surface = surface;
          this.initializing = null;
        },
        (error: unknown) => {
          renderer.dispose();
          if (generation === this.initializationGeneration) this.initializing = null;
          throw error;
        },
      );
      this.initializing = initializing;
      return initializing;
    }

    const renderer = new WebGL2Renderer(
      this.options.antialias === undefined ? {} : { antialias: this.options.antialias },
    );
    renderer.initialize(surface);
    this.renderer = renderer;
    this.surface = surface;
  }

  setScene(scene: Scene): this {
    this.scene = scene;
    if (this.camera && !this.containsNode(scene, this.camera)) this.camera = null;
    return this;
  }

  setCamera(camera: Camera | null): this {
    this.camera = camera;
    return this;
  }

  getRenderer(): Renderer<WebGLSurface> | null {
    return this.renderer;
  }

  setPostProcessComposer(pipeline: SceneRenderPipeline | null): this {
    this.renderPipeline = pipeline;
    return this;
  }

  resize(width: number, height: number): void {
    if (!this.surface) throw new Error('Initialize the engine before resizing it.');
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
      throw new RangeError('Surface dimensions must be finite positive pixel values.');
    }
    this.surface.width = Math.floor(width);
    this.surface.height = Math.floor(height);
    const camera = this.getCamera();
    if (camera instanceof PerspectiveCamera) {
      camera.aspect = this.surface.width / this.surface.height;
      camera.updateProjectionMatrix();
    }
    this.renderPipeline?.setSize?.(this.surface.width, this.surface.height);
  }

  start(): void {
    if (this.running) return;
    if (this.initializing) throw new Error('Await engine initialization before starting it.');
    if (!this.renderer) throw new Error('Initialize the engine before starting it.');
    if (!this.scene) throw new Error('Set a scene before starting the engine.');
    this.getCamera();
    this.running = true;
    this.lastFrameTimestamp = null;
    try {
      this.frameHandle = this.frameScheduler.request(this.onFrame);
    } catch (error) {
      this.running = false;
      throw error;
    }
  }

  stop(): void {
    this.running = false;
    this.lastFrameTimestamp = null;
    if (this.frameHandle !== null) this.frameScheduler.cancel(this.frameHandle);
    this.frameHandle = null;
  }

  dispose(): void {
    this.stop();
    this.initializationGeneration++;
    this.initializing = null;
    this.renderer?.dispose();
    this.renderer = null;
    this.surface = null;
  }

  private readonly onFrame = (timestampMilliseconds: number): void => {
    this.frameHandle = null;
    if (!this.running) return;
    const deltaSeconds = this.lastFrameTimestamp === null
      ? 0
      : Math.max(0, (timestampMilliseconds - this.lastFrameTimestamp) / 1000);
    this.lastFrameTimestamp = timestampMilliseconds;
    try {
      this.systems.advance(deltaSeconds);
      if (this.renderPipeline) {
        this.renderPipeline.render(this.scene!, this.getCamera(), deltaSeconds);
      } else {
        this.renderer!.render(this.scene!, this.getCamera());
      }
      if (this.running) this.frameHandle = this.frameScheduler.request(this.onFrame);
    } catch (error) {
      this.running = false;
      throw error;
    }
  };

  private getCamera(): Camera {
    if (this.camera) return this.camera;
    if (!this.scene) throw new Error('Set a scene and camera before rendering.');
    if (this.scene.activeCamera) return this.scene.activeCamera;
    let found: Camera | null = null;
    this.scene.traverse((node) => {
      if (!found && node instanceof Camera) found = node;
    });
    if (!found) throw new Error('The active scene contains no camera.');
    return found;
  }

  private containsNode(scene: Scene, expected: SceneNode): boolean {
    let found = false;
    scene.traverse((node) => { if (node === expected) found = true; });
    return found;
  }
}
