import type { RenderTarget2D, RenderTargetFormat, Renderer, SceneRenderPipeline } from '@aether3d/rendering';
import type { Camera, Scene } from '@aether3d/scene';
import type { PostProcessPass } from './PostProcessPass.js';

export interface PostProcessComposerOptions {
  width: number;
  height: number;
  hdr?: boolean;
}

export class PostProcessComposer implements SceneRenderPipeline {
  private readonly passes: PostProcessPass[] = [];
  private readTarget: RenderTarget2D | null = null;
  private writeTarget: RenderTarget2D | null = null;
  private spareTarget: RenderTarget2D | null = null;
  private width: number;
  private height: number;
  private readonly hdr: boolean;
  disposed = false;

  constructor(
    private readonly renderer: Renderer,
    options: PostProcessComposerOptions,
  ) {
    if (!Number.isInteger(options.width) || options.width < 1 || !Number.isInteger(options.height) || options.height < 1) {
      throw new RangeError('PostProcessComposer dimensions must be positive integers.');
    }
    this.width = options.width;
    this.height = options.height;
    this.hdr = options.hdr ?? (renderer.capabilities?.hdrRenderTargets ?? false);
    this.allocateTargets();
  }

  get passCount(): number {
    return this.passes.length;
  }

  getPasses(): readonly PostProcessPass[] {
    return this.passes;
  }

  get currentReadTarget(): RenderTarget2D | null {
    return this.readTarget;
  }

  addPass(pass: PostProcessPass): this {
    this.assertActive();
    pass.setSize(this.width, this.height);
    this.passes.push(pass);
    return this;
  }

  removePass(pass: PostProcessPass): boolean {
    this.assertActive();
    const index = this.passes.indexOf(pass);
    if (index === -1) return false;
    this.passes.splice(index, 1);
    return true;
  }

  setSize(width: number, height: number): void {
    this.assertActive();
    if (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1) {
      throw new RangeError('PostProcessComposer dimensions must be positive integers.');
    }
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.allocateTargets();
    for (const pass of this.passes) pass.setSize(width, height);
  }

  render(scene: Scene, camera: Camera, deltaTime = 0): void {
    this.assertActive();
    if (!this.writeTarget || !this.readTarget) {
      throw new Error('PostProcessComposer render targets are not allocated.');
    }

    const enabledPasses = this.passes.filter((pass) => pass.enabled);
    if (enabledPasses.length === 0) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    const preserveDepth = enabledPasses.some((pass, index) => pass.readsDepth === true && index > 0);
    if (preserveDepth) {
      if (!this.spareTarget || this.spareTarget.disposed) {
        const format: RenderTargetFormat = this.hdr ? 'rgba16f' : 'rgba8';
        this.spareTarget = this.renderer.createRenderTarget(this.width, this.height, {
          colorBuffer: true,
          depthBuffer: false,
          format,
        });
      }
      const sceneTarget = this.readTarget;
      this.renderer.setRenderTarget(sceneTarget);
      this.renderer.render(scene, camera);

      let currentInput = sceneTarget;
      for (let i = 0; i < enabledPasses.length; i++) {
        const pass = enabledPasses[i]!;
        const isLast = i === enabledPasses.length - 1;
        const target = isLast ? null : currentInput === this.writeTarget ? this.spareTarget : this.writeTarget;
        this.renderer.setRenderTarget(target);
        pass.render(this.renderer, target, currentInput, deltaTime, camera, scene, sceneTarget);
        if (!isLast && pass.needsSwap && target) {
          currentInput = target;
        }
      }
      this.renderer.setRenderTarget(null);
      return;
    }

    this.renderer.setRenderTarget(this.writeTarget);
    this.renderer.render(scene, camera);
    this.swap();

    for (let i = 0; i < enabledPasses.length; i++) {
      const pass = enabledPasses[i]!;
      const isLast = i === enabledPasses.length - 1;
      const target = isLast ? null : this.writeTarget;
      this.renderer.setRenderTarget(target);
      pass.render(this.renderer, target, this.readTarget, deltaTime, camera, scene, this.readTarget);
      if (!isLast && pass.needsSwap) {
        this.swap();
      }
    }
    this.renderer.setRenderTarget(null);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.readTarget?.dispose();
    this.writeTarget?.dispose();
    this.spareTarget?.dispose();
    this.readTarget = null;
    this.writeTarget = null;
    this.spareTarget = null;
    for (const pass of this.passes) pass.dispose();
    this.passes.length = 0;
  }

  private allocateTargets(): void {
    this.readTarget?.dispose();
    this.writeTarget?.dispose();
    this.spareTarget?.dispose();
    this.spareTarget = null;
    const format: RenderTargetFormat = this.hdr ? 'rgba16f' : 'rgba8';
    this.readTarget = this.renderer.createRenderTarget(this.width, this.height, {
      colorBuffer: true,
      depthBuffer: true,
      format,
    });
    this.writeTarget = this.renderer.createRenderTarget(this.width, this.height, {
      colorBuffer: true,
      depthBuffer: true,
      format,
    });
  }

  private swap(): void {
    const temp = this.readTarget;
    this.readTarget = this.writeTarget;
    this.writeTarget = temp;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('This PostProcessComposer has been disposed.');
  }
}
