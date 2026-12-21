import { ArcRotateCameraController, FollowCameraController } from '@aether3d/cameras';
import {
  AnimationGroup,
  AnimationMixer,
  KeyframedClip,
  KeyframeTrack,
  type InterpolationMode,
  type TrackTargetProperty,
} from '@aether3d/gameplay';
import type { GltfParsedAnimation } from '@aether3d/gltf';
import { HemisphereLight } from '@aether3d/lighting';
import {
  MeshPhysicalMaterial,
  MeshToonMaterial,
  type PhysicalMaterialOptions,
  type ToonMaterialOptions,
} from '@aether3d/materials';
import { Color, Matrix4, Vector3 } from '@aether3d/math';
import type { WebGLSurface } from '@aether3d/renderer-webgl2';
import {
  BloomPass,
  ChromaticAberrationPass,
  FXAAPass,
  PostProcessComposer,
  SSAOPass,
  SharpenPass,
  ToneMappingPass,
  VignettePass,
  type ToneMappingMode,
} from '@aether3d/postprocessing';
import {
  AmbientLight,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  SceneNode,
} from '@aether3d/scene';
import { Texture2D, type TextureSource2D } from '@aether3d/textures';
import { Engine, type EngineOptions } from './Engine.js';

export {
  SceneNode as TransformNode,
  Color as Color3,
  Matrix4 as Matrix,
  HemisphereLight as HemisphericLight,
  PerspectiveCamera as FreeCamera,
  PerspectiveCamera as UniversalCamera,
  ArcRotateCameraController as ArcRotateCamera,
  FollowCameraController as FollowCamera,
};

/**
 * Three.js-compatible high-resolution simulation Clock.
 */
export class Clock {
  autoStart: boolean;
  startTime = 0;
  oldTime = 0;
  elapsedTime = 0;
  running = false;

  constructor(autoStart = true) {
    this.autoStart = autoStart;
  }

  private nowSeconds(): number {
    return (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
  }

  start(): this {
    this.startTime = this.nowSeconds();
    this.oldTime = this.startTime;
    this.elapsedTime = 0;
    this.running = true;
    return this;
  }

  stop(): this {
    this.getElapsedTime();
    this.running = false;
    return this;
  }

  getDelta(): number {
    let diff = 0;
    if (this.autoStart && !this.running) {
      this.start();
      return 0;
    }
    if (this.running) {
      const newTime = this.nowSeconds();
      diff = Math.max(0, newTime - this.oldTime);
      this.oldTime = newTime;
      this.elapsedTime += diff;
    }
    return diff;
  }

  getElapsedTime(): number {
    this.getDelta();
    return this.elapsedTime;
  }
}

export interface BabylonStandardMaterialOptions extends PhysicalMaterialOptions {
  diffuseColor?: Color | number | string;
  emissiveColor?: Color | number | string;
  specularPower?: number;
  diffuseTexture?: TextureSource2D | null;
}

/**
 * Babylon.js-ergonomic StandardMaterial bridging diffuseColor, emissiveColor, and specularPower
 * onto Aether3D's physically-based MeshPhysicalMaterial.
 */
export class StandardMaterial extends MeshPhysicalMaterial {
  constructor(options: BabylonStandardMaterialOptions | Color | number | string = {}) {
    if (options instanceof Color || typeof options === 'number' || typeof options === 'string') {
      super(options);
      return;
    }
    const specPower = options.specularPower ?? 64;
    const mappedRoughness = options.roughness ?? Math.max(0.12, Math.min(0.95, 1 - Math.sqrt(specPower) / 16));
    super({
      ...options,
      color: options.color ?? options.diffuseColor ?? 0xffffff,
      emissive: options.emissive ?? options.emissiveColor ?? 0x000000,
      map: options.map ?? options.diffuseTexture ?? null,
      roughness: mappedRoughness,
      metalness: options.metalness ?? 0.08,
    });
  }
}

export interface BabylonPBRMaterialOptions extends PhysicalMaterialOptions {
  albedoColor?: Color | number | string;
  metallic?: number;
  albedoTexture?: TextureSource2D | null;
  bumpTexture?: Texture2D | null;
  emissiveColor?: Color | number | string;
}

/**
 * Unified PBRMaterial supporting both Babylon.js (`albedoColor`, `metallic`, `roughness`, `clearcoat`)
 * and Three.js (`color`, `metalness`, `roughness`, `map`, `normalMap`) property conventions.
 */
export class PBRMaterial extends MeshPhysicalMaterial {
  constructor(options: BabylonPBRMaterialOptions | Color | number | string = {}) {
    if (options instanceof Color || typeof options === 'number' || typeof options === 'string') {
      super(options);
      return;
    }
    super({
      ...options,
      color: options.color ?? options.albedoColor ?? 0xffffff,
      metalness: options.metalness ?? options.metallic ?? 0.2,
      roughness: options.roughness ?? 0.4,
      map: options.map ?? options.albedoTexture ?? null,
      normalMap: options.normalMap ?? options.bumpTexture ?? null,
      emissive: options.emissive ?? options.emissiveColor ?? 0x000000,
    });
  }
}

export class ToonMaterial extends MeshToonMaterial {
  constructor(options: ToonMaterialOptions | Color | number | string = {}) {
    super(options);
  }
}

/**
 * Converts a parsed glTF animation (loaded with `GltfLoader.parse(..., { loadAnimations: true })`)
 * into a reusable Three.js-style KeyframedClip for AnimationMixer / AnimationStateMachine.
 */
export function toKeyframedClip(parsed: GltfParsedAnimation): KeyframedClip {
  const tracks: KeyframeTrack[] = [];
  for (const ch of parsed.channels) {
    if (!ch.targetNode) continue;
    const prop: TrackTargetProperty = ch.path === 'translation' ? 'position' : ch.path;
    const interp: InterpolationMode =
      ch.interpolation === 'STEP'
        ? 'step'
        : ch.interpolation === 'CUBICSPLINE'
          ? 'cubicspline'
          : 'linear';
    tracks.push(
      new KeyframeTrack({
        node: ch.targetNode,
        property: prop,
        times: ch.times,
        values: ch.values,
        interpolation: interp,
      }),
    );
  }
  return new KeyframedClip(parsed.name, tracks, parsed.duration);
}

/**
 * Converts a parsed glTF animation into a Babylon.js-style AnimationGroup.
 */
export function toAnimationGroup(parsed: GltfParsedAnimation): AnimationGroup {
  const group = new AnimationGroup(parsed.name);
  const clip = toKeyframedClip(parsed);
  for (const tr of clip.tracks) {
    group.addTargetedAnimation(tr);
  }
  return group;
}

export interface AetherStudioOptions extends EngineOptions {
  backgroundColor?: number;
  skyAtmosphere?: boolean;
  skyColor?: number;
  groundColor?: number;
  sunColor?: number;
  sunIntensity?: number;
  shadows?: boolean;
  fov?: number;
}

/**
 * High-level unified Three.js + Babylon.js + Aether3D scene & animation bootstrap.
 * Configures PBR IBL hemisphere lighting, 4-cascade directional sun shadows,
 * camera controls, and AnimationMixer out of the box.
 */
export interface AetherPostProcessingOptions {
  hdr?: boolean;
  ssao?: boolean;
  ssaoRadius?: number;
  ssaoIntensity?: number;
  bloom?: boolean;
  bloomThreshold?: number;
  bloomStrength?: number;
  bloomRadius?: number;
  chromaticAberration?: number;
  toneMapping?: ToneMappingMode;
  exposure?: number;
  vignette?: number;
  fxaa?: boolean;
  sharpen?: number;
}

export class AetherStudio {
  readonly engine: Engine;
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly sunLight: DirectionalLight;
  readonly hemisphereLight: HemisphereLight;
  readonly ambientLight: AmbientLight;
  readonly mixer = new AnimationMixer();
  readonly clock = new Clock();
  composer: PostProcessComposer | null = null;
  private surfaceSize: { width: number; height: number } = { width: 1280, height: 720 };

  constructor(options: AetherStudioOptions = {}) {
    this.engine = new Engine(options);
    this.scene.backgroundColor = options.backgroundColor ?? 0x0e1624;
    this.scene.skyAtmosphere = options.skyAtmosphere ?? true;

    this.camera = new PerspectiveCamera(options.fov ?? 54, 16 / 9, 0.1, 400);
    this.camera.position.set(0, 2.2, 5.5);
    this.camera.lookAt(new Vector3(0, 1.0, 0));
    this.scene.activeCamera = this.camera;

    this.ambientLight = new AmbientLight(0xffffff, 0.25);
    this.hemisphereLight = new HemisphereLight(
      options.skyColor ?? 0x9ec5ff,
      options.groundColor ?? 0x263140,
      0.65,
    );
    this.sunLight = new DirectionalLight(options.sunColor ?? 0xfff2dc, options.sunIntensity ?? 2.1);
    this.sunLight.position.set(8, 14, 10);
    this.sunLight.lookAt(new Vector3(0, 0, 0));
    if (options.shadows ?? true) {
      this.sunLight.castShadow = true;
      this.sunLight.setShadow({ resolution: 2048, size: 32, cascades: 4, bias: 0.0012 });
    }

    this.scene.add(this.ambientLight, this.hemisphereLight, this.sunLight);
    this.engine.setScene(this.scene);
    this.engine.setCamera(this.camera);
  }

  async initialize(surface: WebGLSurface): Promise<this> {
    this.surfaceSize = { width: Math.max(1, surface.width), height: Math.max(1, surface.height) };
    await this.engine.initialize(surface);
    return this;
  }

  /**
   * Configures a reusable multi-pass GPU post-processing pipeline (SSAO -> HDR Bloom ->
   * Chromatic Aberration -> Filmic Tone Mapping -> Vignette -> FXAA -> Contrast Sharpen).
   */
  enablePostProcessing(options: AetherPostProcessingOptions = {}): PostProcessComposer {
    const renderer = this.engine.getRenderer();
    if (!renderer) {
      throw new Error('Initialize AetherStudio before calling enablePostProcessing().');
    }
    this.composer?.dispose();
    const composer = new PostProcessComposer(renderer, {
      width: this.surfaceSize.width,
      height: this.surfaceSize.height,
      ...(options.hdr !== undefined ? { hdr: options.hdr } : {}),
    });

    if (options.ssao ?? true) {
      composer.addPass(
        new SSAOPass({
          radius: options.ssaoRadius ?? 14,
          intensity: options.ssaoIntensity ?? 0.5,
        }),
      );
    }
    if (options.bloom ?? true) {
      composer.addPass(
        new BloomPass({
          threshold: options.bloomThreshold ?? 0.92,
          strength: options.bloomStrength ?? 0.36,
          radius: options.bloomRadius ?? 0.55,
        }),
      );
    }
    const chrom = options.chromaticAberration ?? 0;
    if (chrom > 0) {
      composer.addPass(new ChromaticAberrationPass({ intensity: chrom }));
    }
    composer.addPass(
      new ToneMappingPass({
        mode: options.toneMapping ?? 'aces-filmic',
        exposure: options.exposure ?? 1.05,
      }),
    );
    if ((options.vignette ?? 0.28) > 0) {
      composer.addPass(new VignettePass({ offset: 1.05, darkness: options.vignette ?? 0.28 }));
    }
    if (options.fxaa ?? true) {
      composer.addPass(new FXAAPass());
    }
    if ((options.sharpen ?? 0.32) > 0) {
      composer.addPass(new SharpenPass({ amount: options.sharpen ?? 0.32 }));
    }

    this.composer = composer;
    this.engine.setPostProcessComposer(composer);
    return composer;
  }

  add(...nodes: SceneNode[]): this {
    this.scene.add(...nodes);
    return this;
  }

  onUpdate(id: string, callback: (deltaSeconds: number) => void): this {
    this.engine.systems.add({
      id,
      update(_world, dt) {
        callback(dt);
      },
    });
    return this;
  }

  start(): this {
    this.engine.systems.add({
      id: 'aether-studio-mixer',
      update: (_world, dt) => {
        this.mixer.update(dt);
      },
    });
    this.engine.start();
    return this;
  }

  resize(width: number, height: number): void {
    this.surfaceSize = { width: Math.max(1, Math.floor(width)), height: Math.max(1, Math.floor(height)) };
    this.engine.resize(width, height);
  }

  dispose(): void {
    this.engine.setPostProcessComposer(null);
    this.composer?.dispose();
    this.composer = null;
    this.engine.dispose();
  }
}
