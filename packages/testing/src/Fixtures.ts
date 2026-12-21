import { BoxGeometry } from '@aether3d/geometry';
import { MeshStandardMaterial } from '@aether3d/materials';
import { RenderTarget2D, type RenderTarget2DOptions, type Renderer, type RendererCapabilities } from '@aether3d/rendering';
import { AmbientLight, DirectionalLight, Mesh, PerspectiveCamera, Scene } from '@aether3d/scene';

export interface TestSceneFixture {
  scene: Scene;
  camera: PerspectiveCamera;
  mesh: Mesh;
}

export function createTestScene(includeMesh = true): TestSceneFixture {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, 1, 4);
  scene.activeCamera = camera;
  scene.add(camera);
  scene.add(new AmbientLight(0xffffff, 0.25));
  const dir = new DirectionalLight(0xffffff, 1);
  dir.position.set(3, 5, 4);
  scene.add(dir);

  const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x3399ff }));
  if (includeMesh) scene.add(mesh);
  scene.updateWorldMatrix();
  return { scene, camera, mesh };
}

export interface MockRenderer extends Renderer {
  readonly renderCalls: Array<{ scene: Scene; camera: { projectionMatrix: unknown } }>;
  readonly createdTargets: RenderTarget2D[];
  currentTarget: RenderTarget2D | null;
  disposed: boolean;
}

export function createMockRenderer(): MockRenderer {
  const renderCalls: MockRenderer['renderCalls'] = [];
  const createdTargets: RenderTarget2D[] = [];
  const capabilities: RendererCapabilities = {
    backend: 'webgl2',
    maxTextureSize: 4096,
    maxVertexAttributes: 16,
    maxSamples: 1,
    instancing: false,
  };

  const renderer: MockRenderer = {
    backend: 'webgl2',
    capabilities,
    renderCalls,
    createdTargets,
    currentTarget: null,
    disposed: false,
    initialize(): void {},
    createRenderTarget(width: number, height: number, options: RenderTarget2DOptions = {}): RenderTarget2D {
      const target = new RenderTarget2D(width, height, options);
      createdTargets.push(target);
      return target;
    },
    setRenderTarget(target: RenderTarget2D | null): void {
      renderer.currentTarget = target;
    },
    render(scene: Scene, camera): void {
      if (renderer.disposed) throw new Error('MockRenderer has been disposed.');
      renderCalls.push({ scene, camera });
    },
    dispose(): void {
      if (renderer.disposed) return;
      renderer.disposed = true;
      for (const target of createdTargets) target.dispose();
    },
  };
  return renderer;
}

export interface BenchmarkResult {
  name: string;
  iterations: number;
  totalMs: number;
  avgMs: number;
}

export function measureSync(name: string, fn: () => void, iterations = 100): BenchmarkResult {
  if (!Number.isInteger(iterations) || iterations < 1) {
    throw new RangeError('Benchmark iterations must be a positive integer.');
  }
  const start = performance.now();
  for (let i = 0; i < iterations; i++) fn();
  const totalMs = performance.now() - start;
  return { name, iterations, totalMs, avgMs: totalMs / iterations };
}
