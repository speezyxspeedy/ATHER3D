import type { RenderTarget2D, Renderer } from '@aether3d/rendering';
import type { Camera, Scene } from '@aether3d/scene';

export interface PostProcessPass {
  readonly name: string;
  enabled: boolean;
  readonly needsSwap: boolean;
  readonly readsDepth?: boolean;
  setSize(width: number, height: number): void;
  render(
    renderer: Renderer,
    writeTarget: RenderTarget2D | null,
    readTarget: RenderTarget2D,
    deltaTime: number,
    camera?: Camera,
    scene?: Scene,
    depthTarget?: RenderTarget2D,
  ): void;
  dispose(): void;
}
