/// <reference types="@webgpu/types" />

import { BufferGeometry } from '@aether3d/geometry';
import { AmbientLight, DirectionalLight, Light } from '@aether3d/lighting';
import {
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  type Material,
  type MaterialSide,
} from '@aether3d/materials';
import { Matrix3, Vector3 } from '@aether3d/math';
import { RenderTarget2D, type RenderTarget2DOptions, type Renderer, type RendererCapabilities } from '@aether3d/rendering';
import { Camera, Mesh, Scene, SceneNode } from '@aether3d/scene';
import type { Texture2D, TextureSource2D, TextureUploadSource2D } from '@aether3d/textures';

export type WebGPUSurface = HTMLCanvasElement | OffscreenCanvas;

export interface WebGPURendererOptions {
  antialias?: boolean;
}

type SupportedMaterial = MeshBasicMaterial | MeshLambertMaterial | MeshStandardMaterial;

interface GeometryResource {
  vertexBuffer: GPUBuffer;
  uvBuffer: GPUBuffer;
  normalBuffer: GPUBuffer;
  tangentBuffer: GPUBuffer;
  indexBuffer: GPUBuffer | null;
  indexFormat: GPUIndexFormat | null;
  drawCount: number;
  version: number;
  unsubscribeDispose: () => void;
}

interface SampledTexture {
  view: GPUTextureView;
  sampler: GPUSampler;
  decodeSrgb: boolean;
}

interface MeshResource {
  uniformBuffer: GPUBuffer;
  bindGroup: GPUBindGroup;
  uniformData: Float32Array<ArrayBuffer>;
  textureSource: TextureSource2D | null;
  normalMapSource: Texture2D | null;
  metallicRoughnessMapSource: Texture2D | null;
  unsubscribeDispose: () => void;
}

interface TextureResource {
  texture: GPUTexture;
  view: GPUTextureView;
  sampler: GPUSampler;
  version: number;
  unsubscribeDispose: () => void;
}

interface TargetResource {
  colorTexture: GPUTexture | null;
  colorView: GPUTextureView | null;
  sampler: GPUSampler | null;
  depthTexture: GPUTexture | null;
  unsubscribeDispose: () => void;
}

interface Pipelines {
  colorPipelines: Map<string, GPURenderPipeline>;
  depthOnlyFront: GPURenderPipeline;
  depthOnlyDouble: GPURenderPipeline;
  uniformsLayout: GPUBindGroupLayout;
}

interface SceneLighting {
  ambient: Float32Array;
  directions: Float32Array;
  colors: Float32Array;
  directionalCount: number;
}

interface DrawCall {
  mesh: Mesh;
  material: SupportedMaterial;
  geometry: GeometryResource;
  meshResource: MeshResource;
  decodeBaseMap: boolean;
}

const uniformSize = 400;
const shaderSource = `
const PI: f32 = 3.14159265359;

struct Uniforms {
  model: mat4x4f,
  viewProjection: mat4x4f,
  normalMatrix: mat3x3f,
  color: vec4f,
  ambient: vec4f,
  directionalDirections: array<vec4f, 4>,
  directionalColors: array<vec4f, 4>,
  parameters: vec4f,
  cameraPosition: vec4f,
  pbrParams: vec4f,
  mapFlags: vec4f,
}

@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var baseSampler: sampler;
@group(0) @binding(2) var baseMap: texture_2d<f32>;
@group(0) @binding(3) var normalSampler: sampler;
@group(0) @binding(4) var normalMap: texture_2d<f32>;
@group(0) @binding(5) var metallicRoughnessSampler: sampler;
@group(0) @binding(6) var metallicRoughnessMap: texture_2d<f32>;

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) normal: vec3f,
  @location(2) worldPosition: vec3f,
  @location(3) tangent: vec4f,
}

@vertex
fn vertexMain(
  @location(0) position: vec3f,
  @location(1) uv: vec2f,
  @location(2) normal: vec3f,
  @location(3) tangent: vec4f
) -> VertexOutput {
  var output: VertexOutput;
  let worldPos = uniforms.model * vec4f(position, 1.0);
  output.worldPosition = worldPos.xyz;
  output.position = uniforms.viewProjection * worldPos;
  output.uv = uv;
  output.normal = normalize(uniforms.normalMatrix * normal);
  let model3 = mat3x3f(uniforms.model[0].xyz, uniforms.model[1].xyz, uniforms.model[2].xyz);
  output.tangent = vec4f(normalize(model3 * tangent.xyz), tangent.w);
  return output;
}

fn srgbToLinear(color: vec3f) -> vec3f {
  let low = color / 12.92;
  let high = pow((max(color, vec3f(0.0)) + vec3f(0.055)) / 1.055, vec3f(2.4));
  return select(high, low, color <= vec3f(0.04045));
}

fn linearToSrgb(color: vec3f) -> vec3f {
  let low = color * 12.92;
  let high = 1.055 * pow(max(color, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, color <= vec3f(0.0031308));
}

fn distributionGGX(N: vec3f, H: vec3f, roughness: f32) -> f32 {
  let a = roughness * roughness;
  let a2 = a * a;
  let nDotH = max(dot(N, H), 0.0);
  let nDotH2 = nDotH * nDotH;
  let denominator = nDotH2 * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denominator * denominator, 0.0001);
}

fn geometrySchlickGGX(nDotV: f32, roughness: f32) -> f32 {
  let r = roughness + 1.0;
  let k = (r * r) / 8.0;
  return nDotV / max(nDotV * (1.0 - k) + k, 0.0001);
}

fn fresnelSchlick(cosine: f32, f0: vec3f) -> vec3f {
  return f0 + (vec3f(1.0) - f0) * pow(1.0 - cosine, 5.0);
}

fn evaluateStandard(
  N: vec3f,
  V: vec3f,
  L: vec3f,
  radiance: vec3f,
  baseColor: vec3f,
  roughness: f32,
  metalness: f32
) -> vec3f {
  let H = normalize(V + L);
  let nDotL = max(dot(N, L), 0.0);
  let nDotV = max(dot(N, V), 0.0);
  let f0 = mix(vec3f(0.04), baseColor, metalness);
  let F = fresnelSchlick(max(dot(H, V), 0.0), f0);
  let D = distributionGGX(N, H, roughness);
  let G = geometrySchlickGGX(nDotV, roughness) * geometrySchlickGGX(nDotL, roughness);
  let specular = (D * G * F) / max(4.0 * nDotV * nDotL, 0.001);
  let diffuse = (vec3f(1.0) - F) * (1.0 - metalness) * baseColor / PI;
  return (diffuse + specular) * radiance * nDotL;
}

@fragment
fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
  let texel = textureSample(baseMap, baseSampler, input.uv);
  let mrTexel = textureSample(metallicRoughnessMap, metallicRoughnessSampler, input.uv);
  let normalTexel = textureSample(normalMap, normalSampler, input.uv);

  let alphaMode = u32(uniforms.parameters.z + 0.5);
  let alpha = texel.a * uniforms.color.a;
  if (alphaMode == 1u && alpha < uniforms.parameters.w) {
    discard;
  }

  let mapColor = select(texel.rgb, srgbToLinear(texel.rgb), uniforms.cameraPosition.w > 0.5);
  let baseColor = srgbToLinear(uniforms.color.rgb) * mapColor;

  let materialModel = u32(uniforms.parameters.x + 0.5);
  var N = normalize(input.normal);
  if (uniforms.mapFlags.x > 0.5) {
    let tangent = normalize(input.tangent.xyz - N * dot(N, input.tangent.xyz));
    let bitangent = normalize(cross(N, tangent)) * input.tangent.w;
    let tangentToWorld = mat3x3f(tangent, bitangent, N);
    var tangentNormal = normalTexel.xyz * 2.0 - vec3f(1.0);
    tangentNormal.x *= uniforms.pbrParams.z;
    tangentNormal.y *= uniforms.pbrParams.w;
    N = normalize(tangentToWorld * normalize(tangentNormal));
  }

  var color = baseColor;
  if (materialModel == 1u) {
    var illumination = uniforms.ambient.rgb;
    for (var index = 0u; index < 4u; index = index + 1u) {
      if (f32(index) >= uniforms.parameters.y) {
        break;
      }
      let lightDirection = normalize(uniforms.directionalDirections[index].xyz);
      let diffuse = max(dot(N, lightDirection), 0.0);
      illumination += uniforms.directionalColors[index].rgb * diffuse;
    }
    color = baseColor * illumination;
  } else if (materialModel == 2u) {
    let roughness = clamp(uniforms.pbrParams.x * select(1.0, mrTexel.g, uniforms.mapFlags.y > 0.5), 0.04, 1.0);
    let metalness = clamp(uniforms.pbrParams.y * select(1.0, mrTexel.b, uniforms.mapFlags.y > 0.5), 0.0, 1.0);
    let V = normalize(uniforms.cameraPosition.xyz - input.worldPosition);
    color = baseColor * uniforms.ambient.rgb * (1.0 - metalness);
    for (var index = 0u; index < 4u; index = index + 1u) {
      if (f32(index) >= uniforms.parameters.y) {
        break;
      }
      let L = normalize(uniforms.directionalDirections[index].xyz);
      color += evaluateStandard(
        N,
        V,
        L,
        uniforms.directionalColors[index].rgb,
        baseColor,
        roughness,
        metalness
      );
    }
  }

  let outputAlpha = select(1.0, alpha, alphaMode == 2u);
  return vec4f(linearToSrgb(color), outputAlpha);
}
`;

export class WebGPURenderer implements Renderer<WebGPUSurface> {
  readonly backend = 'webgpu' as const;
  capabilities: RendererCapabilities | null = null;
  private device: GPUDevice | null = null;
  private context: GPUCanvasContext | null = null;
  private surface: WebGPUSurface | null = null;
  private format: GPUTextureFormat | null = null;
  private pipelines: Pipelines | null = null;
  private canvasDepthTexture: GPUTexture | null = null;
  private canvasDepthSize: readonly [number, number] | null = null;
  private defaultTexture: GPUTexture | null = null;
  private defaultTextureView: GPUTextureView | null = null;
  private defaultSampler: GPUSampler | null = null;
  private currentTarget: RenderTarget2D | null = null;
  private readonly normalMatrixScratch = new Matrix3();
  private readonly lightDirectionScratch = new Vector3();
  private readonly sceneLighting: SceneLighting = {
    ambient: new Float32Array(4),
    directions: new Float32Array(16),
    colors: new Float32Array(16),
    directionalCount: 0,
  };
  private readonly geometryResources = new Map<BufferGeometry, GeometryResource>();
  private readonly meshResources = new Map<Mesh, MeshResource>();
  private readonly textureResources = new Map<TextureUploadSource2D, TextureResource>();
  private readonly targetResources = new Map<RenderTarget2D, TargetResource>();
  private initializing = false;
  private initializationGeneration = 0;
  private disposed = false;
  private lostReason: string | null = null;

  constructor(options: WebGPURendererOptions = {}) {
    if (options.antialias !== undefined && typeof options.antialias !== 'boolean') {
      throw new TypeError('WebGPU antialias must be a boolean.');
    }
    if (options.antialias) {
      throw new Error('WebGPU antialiasing is not implemented by this renderer yet.');
    }
  }

  get isLost(): boolean {
    return this.lostReason !== null;
  }

  async initialize(surface: WebGPUSurface): Promise<void> {
    if (this.disposed) throw new Error('Cannot initialize a disposed WebGPU renderer.');
    if (this.initializing) throw new Error('WebGPU renderer is already initializing.');
    if (this.device && !this.lostReason) {
      throw new Error('WebGPU renderer is already initialized.');
    }
    if (this.device && this.lostReason) {
      this.cleanupDeviceState();
    }
    if (typeof navigator === 'undefined' || !navigator.gpu) {
      throw new Error('WebGPU is unavailable on this platform.');
    }
    const context = surface.getContext('webgpu');
    if (!context) throw new Error('WebGPU canvas context is unavailable on this surface.');
    this.initializing = true;
    const generation = ++this.initializationGeneration;

    let device: GPUDevice | null = null;
    let defaultTexture: GPUTexture | null = null;
    let configured = false;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('WebGPU is unavailable: the browser returned no adapter.');
      device = await adapter.requestDevice();
      this.assertInitializationCurrent(generation);
      const format = navigator.gpu.getPreferredCanvasFormat();
      const module = device.createShaderModule({ code: shaderSource });
      const compilation = await module.getCompilationInfo();
      const shaderErrors = compilation.messages.filter((message) => message.type === 'error');
      if (shaderErrors.length > 0) {
        throw new Error(`WebGPU shader compilation failed: ${shaderErrors.map((message) => message.message).join('\n')}`);
      }

      const pipelines = await this.createPipelines(device, module, format);
      this.assertInitializationCurrent(generation);
      defaultTexture = device.createTexture({
        size: [1, 1],
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      });
      device.queue.writeTexture(
        { texture: defaultTexture },
        new Uint8Array([255, 255, 255, 255]),
        { bytesPerRow: 4, rowsPerImage: 1 },
        { width: 1, height: 1, depthOrArrayLayers: 1 },
      );
      const defaultTextureView = defaultTexture.createView();
      const defaultSampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
      context.configure({ device, format, alphaMode: 'opaque' });
      configured = true;
      this.device = device;
      this.context = context;
      this.surface = surface;
      this.format = format;
      this.pipelines = pipelines;
      this.defaultTexture = defaultTexture;
      this.defaultTextureView = defaultTextureView;
      this.defaultSampler = defaultSampler;
      this.lostReason = null;
      this.capabilities = {
        backend: this.backend,
        maxTextureSize: device.limits.maxTextureDimension2D,
        maxVertexAttributes: device.limits.maxVertexAttributes,
        maxSamples: 1,
        instancing: false,
      };
      void device.lost.then((info) => {
        if (this.device === device && !this.disposed) {
          this.lostReason = info.message || `WebGPU device lost (${info.reason}).`;
        }
      });
    } catch (error) {
      if (configured) context.unconfigure();
      defaultTexture?.destroy();
      this.defaultTexture = null;
      this.defaultTextureView = null;
      this.defaultSampler = null;
      device?.destroy();
      throw error;
    } finally {
      this.initializing = false;
    }
  }

  async recover(): Promise<void> {
    if (this.disposed) throw new Error('Cannot recover a disposed WebGPU renderer.');
    if (!this.surface) throw new Error('Initialize the WebGPU renderer before recovering it.');
    const surface = this.surface;
    this.cleanupDeviceState();
    await this.initialize(surface);
  }

  render(scene: Scene, camera: Camera): void {
    const { device, context, surface, pipelines } = this.requireReady();
    const width = surface.width;
    const height = surface.height;
    if (!this.currentTarget && (!Number.isInteger(width) || width < 1 || !Number.isInteger(height) || height < 1)) {
      throw new RangeError('WebGPU canvas dimensions must be positive integers.');
    }

    scene.updateWorldMatrix();
    camera.updateProjectionMatrix();
    const viewProjection = camera.projectionMatrix.clone().multiply(camera.getViewMatrix());
    const cameraX = camera.worldMatrix.elements[12]!;
    const cameraY = camera.worldMatrix.elements[13]!;
    const cameraZ = camera.worldMatrix.elements[14]!;

    const meshes: Mesh[] = [];
    scene.traverse((node) => {
      if (
        node instanceof Mesh &&
        node.visible &&
        isWorldVisible(node) &&
        (node.layers & camera.layers) !== 0
      ) {
        meshes.push(node);
      }
    });

    const opaqueDraws: DrawCall[] = [];
    const transparentDraws: DrawCall[] = [];
    for (const mesh of meshes) {
      const material = assertSupportedMaterial(mesh.material);
      if (material.disposed) throw new Error('Cannot render a disposed material.');
      const isLit = !(material instanceof MeshBasicMaterial);
      const isStandard = material instanceof MeshStandardMaterial;
      const requiresUV =
        material.map !== null ||
        (isStandard && (material.normalMap !== null || material.metallicRoughnessMap !== null));
      const requiresTangent = isStandard && material.normalMap !== null;

      const geometry = this.getGeometryResource(mesh.geometry, requiresUV, isLit, requiresTangent);
      const { resource: meshResource, decodeBaseMap } = this.getMeshResource(mesh, material);
      const drawCall: DrawCall = { mesh, material, geometry, meshResource, decodeBaseMap };
      if (material.alphaMode === 'blend') transparentDraws.push(drawCall);
      else opaqueDraws.push(drawCall);
    }

    transparentDraws.sort((left, right) => {
      const leftPos = left.mesh.worldMatrix.elements;
      const rightPos = right.mesh.worldMatrix.elements;
      const lx = leftPos[12]! - cameraX;
      const ly = leftPos[13]! - cameraY;
      const lz = leftPos[14]! - cameraZ;
      const rx = rightPos[12]! - cameraX;
      const ry = rightPos[13]! - cameraY;
      const rz = rightPos[14]! - cameraZ;
      return rx * rx + ry * ry + rz * rz - (lx * lx + ly * ly + lz * lz);
    });

    const drawCalls = [...opaqueDraws, ...transparentDraws];
    const needsLighting = drawCalls.some(({ material }) => !(material instanceof MeshBasicMaterial));
    const lighting = needsLighting ? this.collectLighting(scene) : this.sceneLighting;

    const targetResource = this.currentTarget ? this.targetResources.get(this.currentTarget) : null;
    if (this.currentTarget && !targetResource) {
      throw new Error('The active WebGPU render target is not owned by this renderer.');
    }
    if (!this.currentTarget) this.ensureCanvasDepthTexture(width, height);

    const colorView = this.currentTarget
      ? targetResource?.colorView ?? null
      : context.getCurrentTexture().createView();
    const depthView = this.currentTarget
      ? targetResource?.depthTexture?.createView() ?? null
      : this.canvasDepthTexture!.createView();

    const colorAttachments: GPURenderPassColorAttachment[] = colorView
      ? [{
          view: colorView,
          clearValue: backgroundColor(scene.backgroundColor),
          loadOp: 'clear',
          storeOp: 'store',
        }]
      : [];
    const passDescriptor: GPURenderPassDescriptor = { colorAttachments };
    if (depthView) {
      passDescriptor.depthStencilAttachment = {
        view: depthView,
        depthClearValue: 1,
        depthLoadOp: 'clear',
        depthStoreOp: 'store',
      };
    }

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass(passDescriptor);
    for (const { mesh, material, geometry, meshResource, decodeBaseMap } of drawCalls) {
      const isLit = !(material instanceof MeshBasicMaterial);
      const isStandard = material instanceof MeshStandardMaterial;

      meshResource.uniformData.set(mesh.worldMatrix.elements, 0);
      meshResource.uniformData.set(viewProjection.elements, 16);
      const normalMatrix = isLit
        ? this.normalMatrixScratch.getNormalMatrix(mesh.worldMatrix).elements
        : this.normalMatrixScratch.identity().elements;
      meshResource.uniformData[32] = normalMatrix[0]!;
      meshResource.uniformData[33] = normalMatrix[1]!;
      meshResource.uniformData[34] = normalMatrix[2]!;
      meshResource.uniformData[35] = 0;
      meshResource.uniformData[36] = normalMatrix[3]!;
      meshResource.uniformData[37] = normalMatrix[4]!;
      meshResource.uniformData[38] = normalMatrix[5]!;
      meshResource.uniformData[39] = 0;
      meshResource.uniformData[40] = normalMatrix[6]!;
      meshResource.uniformData[41] = normalMatrix[7]!;
      meshResource.uniformData[42] = normalMatrix[8]!;
      meshResource.uniformData[43] = 0;
      meshResource.uniformData[44] = material.color.r;
      meshResource.uniformData[45] = material.color.g;
      meshResource.uniformData[46] = material.color.b;
      meshResource.uniformData[47] = material.opacity;
      meshResource.uniformData.set(lighting.ambient, 48);
      meshResource.uniformData.set(lighting.directions, 52);
      meshResource.uniformData.set(lighting.colors, 68);
      meshResource.uniformData[84] = isStandard ? 2 : isLit ? 1 : 0;
      meshResource.uniformData[85] = lighting.directionalCount;
      meshResource.uniformData[86] = material.alphaMode === 'mask' ? 1 : material.alphaMode === 'blend' ? 2 : 0;
      meshResource.uniformData[87] = material.alphaTest;
      meshResource.uniformData[88] = cameraX;
      meshResource.uniformData[89] = cameraY;
      meshResource.uniformData[90] = cameraZ;
      meshResource.uniformData[91] = decodeBaseMap ? 1 : 0;
      meshResource.uniformData[92] = isStandard ? material.roughness : 0.5;
      meshResource.uniformData[93] = isStandard ? material.metalness : 0;
      meshResource.uniformData[94] = isStandard ? material.normalScale[0] : 1;
      meshResource.uniformData[95] = isStandard ? material.normalScale[1] : 1;
      meshResource.uniformData[96] = isStandard && material.normalMap ? 1 : 0;
      meshResource.uniformData[97] = isStandard && material.metallicRoughnessMap ? 1 : 0;
      meshResource.uniformData[98] = 0;
      meshResource.uniformData[99] = 0;
      device.queue.writeBuffer(meshResource.uniformBuffer, 0, meshResource.uniformData);

      const pipeline = selectPipeline(pipelines, Boolean(colorView), Boolean(depthView), material.alphaMode === 'blend', material.side);
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, meshResource.bindGroup);
      pass.setVertexBuffer(0, geometry.vertexBuffer);
      pass.setVertexBuffer(1, geometry.uvBuffer);
      pass.setVertexBuffer(2, geometry.normalBuffer);
      pass.setVertexBuffer(3, geometry.tangentBuffer);
      if (geometry.indexBuffer && geometry.indexFormat) {
        pass.setIndexBuffer(geometry.indexBuffer, geometry.indexFormat);
        pass.drawIndexed(geometry.drawCount);
      } else {
        pass.draw(geometry.drawCount);
      }
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  createRenderTarget(width: number, height: number, options: RenderTarget2DOptions = {}): RenderTarget2D {
    const { device } = this.requireReady();
    if (width > device.limits.maxTextureDimension2D || height > device.limits.maxTextureDimension2D) {
      throw new RangeError(`WebGPU render target exceeds the ${device.limits.maxTextureDimension2D}px device limit.`);
    }
    const target = new RenderTarget2D(width, height, options);
    let colorTexture: GPUTexture | null = null;
    let colorView: GPUTextureView | null = null;
    let sampler: GPUSampler | null = null;
    let depthTexture: GPUTexture | null = null;
    try {
      if (target.colorBuffer) {
        colorTexture = device.createTexture({
          size: [width, height],
          format: this.format!,
          usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
        });
        colorView = colorTexture.createView();
        sampler = device.createSampler({
          addressModeU: 'clamp-to-edge',
          addressModeV: 'clamp-to-edge',
          minFilter: 'linear',
          magFilter: 'linear',
        });
      }
      if (target.depthBuffer) {
        depthTexture = device.createTexture({
          size: [width, height],
          format: 'depth24plus',
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      }
    } catch (error) {
      colorTexture?.destroy();
      depthTexture?.destroy();
      throw error;
    }

    let unsubscribeDispose = (): void => {};
    const resource: TargetResource = {
      colorTexture,
      colorView,
      sampler,
      depthTexture,
      unsubscribeDispose: () => {},
    };
    unsubscribeDispose = target.onDispose(() => {
      resource.colorTexture?.destroy();
      resource.depthTexture?.destroy();
      unsubscribeDispose();
      this.targetResources.delete(target);
      if (this.currentTarget === target) this.currentTarget = null;
    });
    resource.unsubscribeDispose = unsubscribeDispose;
    this.targetResources.set(target, resource);
    return target;
  }

  setRenderTarget(target: RenderTarget2D | null): void {
    this.requireReady();
    if (target && (target.disposed || !this.targetResources.has(target))) {
      throw new Error('Render target is disposed or belongs to a different renderer.');
    }
    this.currentTarget = target;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.initializationGeneration++;
    this.initializing = false;
    this.cleanupDeviceState();
    this.surface = null;
  }

  private cleanupDeviceState(): void {
    for (const [geometry, resource] of this.geometryResources) {
      resource.unsubscribeDispose();
      destroyGeometryResource(resource);
      this.geometryResources.delete(geometry);
    }
    for (const [mesh, resource] of this.meshResources) {
      resource.unsubscribeDispose();
      resource.uniformBuffer.destroy();
      this.meshResources.delete(mesh);
    }
    for (const [source, resource] of this.textureResources) {
      resource.unsubscribeDispose();
      resource.texture.destroy();
      this.textureResources.delete(source);
    }
    for (const [target, resource] of this.targetResources) {
      resource.unsubscribeDispose();
      resource.colorTexture?.destroy();
      resource.depthTexture?.destroy();
      this.targetResources.delete(target);
    }
    this.canvasDepthTexture?.destroy();
    this.canvasDepthTexture = null;
    this.canvasDepthSize = null;
    this.defaultTexture?.destroy();
    this.defaultTexture = null;
    this.defaultTextureView = null;
    this.defaultSampler = null;
    this.currentTarget = null;
    this.context?.unconfigure();
    this.device?.destroy();
    this.context = null;
    this.device = null;
    this.pipelines = null;
    this.format = null;
    this.capabilities = null;
    this.lostReason = null;
  }

  private async createPipelines(device: GPUDevice, module: GPUShaderModule, format: GPUTextureFormat): Promise<Pipelines> {
    const uniformsLayout = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', minBindingSize: uniformSize } },
        { binding: 1, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d' } },
        { binding: 3, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 4, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d' } },
        { binding: 5, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'filtering' } },
        { binding: 6, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'float', viewDimension: '2d' } },
      ],
    });
    const layout = device.createPipelineLayout({ bindGroupLayouts: [uniformsLayout] });
    const vertex: GPUVertexState = {
      module,
      entryPoint: 'vertexMain',
      buffers: [
        { arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] },
        { arrayStride: 8, attributes: [{ shaderLocation: 1, offset: 0, format: 'float32x2' }] },
        { arrayStride: 12, attributes: [{ shaderLocation: 2, offset: 0, format: 'float32x3' }] },
        { arrayStride: 16, attributes: [{ shaderLocation: 3, offset: 0, format: 'float32x4' }] },
      ],
    };

    const blendState: GPUBlendState = {
      color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' },
    };

    device.pushErrorScope('validation');
    const colorPipelines = new Map<string, GPURenderPipeline>();
    let depthOnlyFront: GPURenderPipeline;
    let depthOnlyDouble: GPURenderPipeline;
    try {
      for (const hasDepth of [false, true]) {
        for (const blend of [false, true]) {
          for (const side of ['front', 'double'] as const) {
            const cullMode: GPUCullMode = side === 'front' ? 'back' : 'none';
            const descriptor: GPURenderPipelineDescriptor = {
              layout,
              vertex,
              fragment: {
                module,
                entryPoint: 'fragmentMain',
                targets: [blend ? { format, blend: blendState } : { format }],
              },
              primitive: { topology: 'triangle-list', cullMode },
            };
            if (hasDepth) {
              descriptor.depthStencil = {
                format: 'depth24plus',
                depthWriteEnabled: !blend,
                depthCompare: 'less',
              };
            }
            colorPipelines.set(pipelineKey(hasDepth, blend, side), device.createRenderPipeline(descriptor));
          }
        }
      }
      depthOnlyFront = device.createRenderPipeline({
        layout,
        vertex,
        primitive: { topology: 'triangle-list', cullMode: 'back' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      });
      depthOnlyDouble = device.createRenderPipeline({
        layout,
        vertex,
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
      });
    } catch (error) {
      await device.popErrorScope();
      throw error;
    }
    const validationError = await device.popErrorScope();
    if (validationError) throw new Error(`WebGPU pipeline validation failed: ${validationError.message}`);
    return { colorPipelines, depthOnlyFront, depthOnlyDouble, uniformsLayout };
  }

  private getGeometryResource(
    geometry: BufferGeometry,
    requiresUV: boolean,
    requiresNormal: boolean,
    requiresTangent: boolean,
  ): GeometryResource {
    if (geometry.disposed) throw new Error('Cannot render disposed geometry.');
    if (requiresNormal && !geometry.getAttribute('normal')) geometry.computeVertexNormals();
    if (requiresTangent && !geometry.getAttribute('tangent')) {
      if (geometry.index && geometry.getAttribute('uv') && geometry.getAttribute('normal')) {
        geometry.computeTangents();
      } else {
        throw new Error('WebGPU normal maps require a geometry tangent attribute or indexed position, normal, and uv attributes.');
      }
    }
    const position = geometry.getAttribute('position');
    if (!position || !(position.array instanceof Float32Array) || position.itemSize !== 3) {
      throw new Error('WebGPU requires a Float32 xyz position attribute.');
    }
    if (position.count === 0) throw new Error('WebGPU cannot render empty geometry.');
    const uv = geometry.getAttribute('uv');
    if (requiresUV && !uv) throw new Error('WebGPU texture maps require a geometry uv attribute.');
    let uvData: Float32Array | null = null;
    if (uv) {
      if (!(uv.array instanceof Float32Array) || uv.itemSize !== 2 || uv.count !== position.count) {
        throw new Error('WebGPU requires a Float32 xy uv attribute matching the position count.');
      }
      uvData = uv.array;
    }
    const normal = requiresNormal ? geometry.getAttribute('normal') : null;
    let normalData: Float32Array | null = null;
    if (normal) {
      if (!(normal.array instanceof Float32Array) || normal.itemSize !== 3 || normal.count !== position.count) {
        throw new Error('WebGPU requires a Float32 xyz normal attribute matching the position count.');
      }
      normalData = normal.array;
    } else if (requiresNormal) {
      throw new Error('WebGPU lit shading requires vertex normals.');
    }
    const tangent = requiresTangent ? geometry.getAttribute('tangent') : null;
    let tangentData: Float32Array | null = null;
    if (tangent) {
      if (!(tangent.array instanceof Float32Array) || tangent.itemSize !== 4 || tangent.count !== position.count) {
        throw new Error('WebGPU requires a Float32 xyzw tangent attribute matching the position count.');
      }
      tangentData = tangent.array;
    } else if (requiresTangent) {
      throw new Error('WebGPU normal mapping requires vertex tangents.');
    }

    const existing = this.geometryResources.get(geometry);
    if (existing?.version === geometry.version) return existing;
    uvData ??= new Float32Array(position.count * 2);
    normalData ??= createDefaultNormals(position.count);
    tangentData ??= createDefaultTangents(position.count);

    const device = this.device!;
    let vertexBuffer: GPUBuffer | null = null;
    let uvBuffer: GPUBuffer | null = null;
    let normalBuffer: GPUBuffer | null = null;
    let tangentBuffer: GPUBuffer | null = null;
    let indexBuffer: GPUBuffer | null = null;
    try {
      vertexBuffer = createBuffer(device, position.array, GPUBufferUsage.VERTEX);
      uvBuffer = createBuffer(device, uvData, GPUBufferUsage.VERTEX);
      normalBuffer = createBuffer(device, normalData, GPUBufferUsage.VERTEX);
      tangentBuffer = createBuffer(device, tangentData, GPUBufferUsage.VERTEX);
      const indices = geometry.index;
      let indexFormat: GPUIndexFormat | null = null;
      let drawCount = indices ? 0 : position.count;
      if (indices && indices.length > 0) {
        for (const index of indices) {
          if (index >= position.count) throw new RangeError('Geometry index exceeds its position attribute.');
        }
        indexFormat = indices instanceof Uint16Array ? 'uint16' : 'uint32';
        drawCount = indices.length;
        indexBuffer = createBuffer(device, indices, GPUBufferUsage.INDEX);
      }
      const resource: GeometryResource = {
        vertexBuffer,
        uvBuffer,
        normalBuffer,
        tangentBuffer,
        indexBuffer,
        indexFormat,
        drawCount,
        version: geometry.version,
        unsubscribeDispose: () => {},
      };
      resource.unsubscribeDispose = geometry.onDispose(() => {
        const current = this.geometryResources.get(geometry);
        if (current) destroyGeometryResource(current);
        this.geometryResources.delete(geometry);
      });
      if (existing) {
        existing.unsubscribeDispose();
        destroyGeometryResource(existing);
      }
      this.geometryResources.set(geometry, resource);
      return resource;
    } catch (error) {
      vertexBuffer?.destroy();
      uvBuffer?.destroy();
      normalBuffer?.destroy();
      tangentBuffer?.destroy();
      indexBuffer?.destroy();
      throw error;
    }
  }

  private getMeshResource(
    mesh: Mesh,
    material: SupportedMaterial,
  ): { resource: MeshResource; decodeBaseMap: boolean } {
    const textureSource = material.map;
    const normalMapSource = material instanceof MeshStandardMaterial ? material.normalMap : null;
    const metallicRoughnessMapSource = material instanceof MeshStandardMaterial ? material.metallicRoughnessMap : null;

    const baseSampled = textureSource ? this.getSampledTexture(textureSource) : null;
    const normalSampled = normalMapSource ? this.getSampledTexture(normalMapSource) : null;
    const mrSampled = metallicRoughnessMapSource ? this.getSampledTexture(metallicRoughnessMapSource) : null;
    const decodeBaseMap = baseSampled?.decodeSrgb ?? false;

    const existing = this.meshResources.get(mesh);
    if (
      existing &&
      existing.textureSource === textureSource &&
      existing.normalMapSource === normalMapSource &&
      existing.metallicRoughnessMapSource === metallicRoughnessMapSource
    ) {
      return { resource: existing, decodeBaseMap };
    }

    const device = this.device!;
    const uniformBuffer = existing?.uniformBuffer ?? device.createBuffer({
      size: uniformSize,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    });
    let bindGroup: GPUBindGroup;
    try {
      bindGroup = device.createBindGroup({
        layout: this.pipelines!.uniformsLayout,
        entries: [
          { binding: 0, resource: { buffer: uniformBuffer, size: uniformSize } },
          { binding: 1, resource: baseSampled?.sampler ?? this.defaultSampler! },
          { binding: 2, resource: baseSampled?.view ?? this.defaultTextureView! },
          { binding: 3, resource: normalSampled?.sampler ?? this.defaultSampler! },
          { binding: 4, resource: normalSampled?.view ?? this.defaultTextureView! },
          { binding: 5, resource: mrSampled?.sampler ?? this.defaultSampler! },
          { binding: 6, resource: mrSampled?.view ?? this.defaultTextureView! },
        ],
      });
    } catch (error) {
      if (!existing) uniformBuffer.destroy();
      throw error;
    }
    if (existing) {
      existing.bindGroup = bindGroup;
      existing.textureSource = textureSource;
      existing.normalMapSource = normalMapSource;
      existing.metallicRoughnessMapSource = metallicRoughnessMapSource;
      return { resource: existing, decodeBaseMap };
    }
    const resource: MeshResource = {
      uniformBuffer,
      bindGroup,
      uniformData: new Float32Array(new ArrayBuffer(uniformSize)),
      textureSource,
      normalMapSource,
      metallicRoughnessMapSource,
      unsubscribeDispose: mesh.events.once('disposed', () => {
        const current = this.meshResources.get(mesh);
        current?.uniformBuffer.destroy();
        this.meshResources.delete(mesh);
      }),
    };
    this.meshResources.set(mesh, resource);
    return { resource, decodeBaseMap };
  }

  private getSampledTexture(source: TextureSource2D): SampledTexture {
    if (source.disposed) throw new Error('Cannot upload a disposed texture source.');
    if (source instanceof RenderTarget2D || source.sourceType === 'render-target') {
      if (source === this.currentTarget) {
        throw new Error('A render target cannot be sampled while it is the active render destination.');
      }
      const targetResource = this.targetResources.get(source as RenderTarget2D);
      if (!targetResource) {
        throw new Error('Render-target textures must be created by this renderer.');
      }
      if (!targetResource.colorView || !targetResource.sampler) {
        throw new Error('A depth-only render target cannot be used as a material map.');
      }
      return {
        view: targetResource.colorView,
        sampler: targetResource.sampler,
        decodeSrgb: true,
      };
    }

    if (!isTextureUploadSource(source)) {
      throw new Error('WebGPU requires a CPU-backed texture source or owned RenderTarget2D.');
    }
    if (source.dataType !== 'uint8') {
      throw new Error('WebGPU maps currently require 8-bit RGBA texture data.');
    }
    if (source.generateMipmaps) {
      throw new Error('WebGPU mipmap generation is not implemented yet.');
    }
    const device = this.device!;
    if (source.width > device.limits.maxTextureDimension2D || source.height > device.limits.maxTextureDimension2D) {
      throw new RangeError(`WebGPU texture exceeds the ${device.limits.maxTextureDimension2D}px device limit.`);
    }
    const pixels = source.pixels;
    if (!(pixels instanceof Uint8Array)) throw new TypeError('WebGPU requires 8-bit RGBA texture data.');
    const existing = this.textureResources.get(source);
    if (existing) {
      if (existing.version !== source.version) {
        uploadTexturePixels(device, existing.texture, source, pixels);
        existing.version = source.version;
      }
      return { view: existing.view, sampler: existing.sampler, decodeSrgb: false };
    }

    const texture = device.createTexture({
      size: [source.width, source.height],
      format: source.colorSpace === 'srgb' ? 'rgba8unorm-srgb' : 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    try {
      uploadTexturePixels(device, texture, source, pixels);
      const sampler = device.createSampler({
        addressModeU: textureAddressMode(source.wrapS),
        addressModeV: textureAddressMode(source.wrapT),
        magFilter: source.magFilter,
        minFilter: source.minFilter,
        mipmapFilter: 'nearest',
      });
      const view = texture.createView();
      const resource: TextureResource = {
        texture,
        view,
        sampler,
        version: source.version,
        unsubscribeDispose: () => {},
      };
      resource.unsubscribeDispose = source.onDispose(() => {
        const current = this.textureResources.get(source);
        current?.texture.destroy();
        this.textureResources.delete(source);
      });
      this.textureResources.set(source, resource);
      return { view, sampler, decodeSrgb: false };
    } catch (error) {
      texture.destroy();
      throw error;
    }
  }

  private collectLighting(scene: Scene): SceneLighting {
    const lighting = this.sceneLighting;
    lighting.ambient.fill(0);
    lighting.directions.fill(0);
    lighting.colors.fill(0);
    lighting.directionalCount = 0;
    scene.traverse((node) => {
      if (!(node instanceof Light) || !node.visible || !isWorldVisible(node)) return;
      if (node instanceof AmbientLight) {
        lighting.ambient[0] = lighting.ambient[0]! + srgbToLinear(node.color.r) * node.intensity;
        lighting.ambient[1] = lighting.ambient[1]! + srgbToLinear(node.color.g) * node.intensity;
        lighting.ambient[2] = lighting.ambient[2]! + srgbToLinear(node.color.b) * node.intensity;
        return;
      }
      if (!(node instanceof DirectionalLight)) {
        throw new Error('WebGPU lit shading supports only AmbientLight and DirectionalLight.');
      }
      if (node.castShadow) throw new Error('WebGPU directional shadow maps are not implemented yet.');
      if (lighting.directionalCount >= 4) {
        throw new RangeError('WebGPU supports at most four visible DirectionalLight instances.');
      }
      const direction = this.lightDirectionScratch.copy(node.localDirection)
        .transformDirection(node.worldMatrix)
        .multiplyScalar(-1);
      const offset = lighting.directionalCount * 4;
      lighting.directions[offset] = direction.x;
      lighting.directions[offset + 1] = direction.y;
      lighting.directions[offset + 2] = direction.z;
      lighting.colors[offset] = srgbToLinear(node.color.r) * node.intensity;
      lighting.colors[offset + 1] = srgbToLinear(node.color.g) * node.intensity;
      lighting.colors[offset + 2] = srgbToLinear(node.color.b) * node.intensity;
      lighting.directionalCount++;
    });
    return lighting;
  }

  private ensureCanvasDepthTexture(width: number, height: number): void {
    if (this.canvasDepthTexture && this.canvasDepthSize?.[0] === width && this.canvasDepthSize[1] === height) return;
    this.canvasDepthTexture?.destroy();
    this.canvasDepthTexture = this.device!.createTexture({
      size: [width, height],
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    });
    this.canvasDepthSize = [width, height];
  }

  private requireReady(): {
    device: GPUDevice;
    context: GPUCanvasContext;
    surface: WebGPUSurface;
    pipelines: Pipelines;
    format: GPUTextureFormat;
  } {
    if (this.disposed) throw new Error('WebGPU renderer has been disposed.');
    if (this.lostReason) throw new Error(`WebGPU device is unavailable: ${this.lostReason}`);
    if (!this.device || !this.context || !this.surface || !this.pipelines || !this.format) {
      throw new Error('Initialize the WebGPU renderer before using it.');
    }
    return {
      device: this.device,
      context: this.context,
      surface: this.surface,
      pipelines: this.pipelines,
      format: this.format,
    };
  }

  private assertInitializationCurrent(generation: number): void {
    if (this.disposed || generation !== this.initializationGeneration) {
      throw new Error('WebGPU renderer was disposed while initialization was in progress.');
    }
  }
}

function assertSupportedMaterial(material: Material): SupportedMaterial {
  if (
    material instanceof MeshBasicMaterial ||
    material instanceof MeshLambertMaterial ||
    material instanceof MeshStandardMaterial
  ) {
    return material;
  }
  throw new Error('WebGPU currently renders only MeshBasicMaterial, MeshLambertMaterial, and MeshStandardMaterial.');
}

function pipelineKey(hasDepth: boolean, blend: boolean, side: MaterialSide): string {
  return `${hasDepth ? 'd1' : 'd0'}_${blend ? 'b1' : 'b0'}_${side}`;
}

function selectPipeline(
  pipelines: Pipelines,
  hasColor: boolean,
  hasDepth: boolean,
  blend: boolean,
  side: MaterialSide,
): GPURenderPipeline {
  if (!hasColor) {
    return side === 'front' ? pipelines.depthOnlyFront : pipelines.depthOnlyDouble;
  }
  return pipelines.colorPipelines.get(pipelineKey(hasDepth, blend, side))!;
}

function createBuffer(
  device: GPUDevice,
  source: Float32Array | Uint16Array | Uint32Array,
  usage: GPUBufferUsageFlags,
): GPUBuffer {
  const sourceBytes = new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  const byteLength = Math.ceil(sourceBytes.byteLength / 4) * 4;
  const padded = new Uint8Array(byteLength);
  padded.set(sourceBytes);
  const buffer = device.createBuffer({ size: byteLength, usage: usage | GPUBufferUsage.COPY_DST });
  try {
    device.queue.writeBuffer(buffer, 0, padded);
  } catch (error) {
    buffer.destroy();
    throw error;
  }
  return buffer;
}

function destroyGeometryResource(resource: GeometryResource): void {
  resource.vertexBuffer.destroy();
  resource.uvBuffer.destroy();
  resource.normalBuffer.destroy();
  resource.tangentBuffer.destroy();
  resource.indexBuffer?.destroy();
}

function isTextureUploadSource(source: TextureSource2D): source is TextureUploadSource2D {
  return source.sourceType === 'pixels';
}

function uploadTexturePixels(
  device: GPUDevice,
  texture: GPUTexture,
  source: TextureUploadSource2D,
  pixels: Uint8Array,
): void {
  const upload = new Uint8Array(pixels.length);
  upload.set(pixels);
  device.queue.writeTexture(
    { texture },
    upload,
    { bytesPerRow: source.width * 4, rowsPerImage: source.height },
    { width: source.width, height: source.height, depthOrArrayLayers: 1 },
  );
}

function textureAddressMode(wrap: TextureUploadSource2D['wrapS']): GPUAddressMode {
  if (wrap === 'repeat') return 'repeat';
  if (wrap === 'mirror') return 'mirror-repeat';
  return 'clamp-to-edge';
}

function createDefaultNormals(vertexCount: number): Float32Array {
  const normals = new Float32Array(vertexCount * 3);
  for (let index = 2; index < normals.length; index += 3) normals[index] = 1;
  return normals;
}

function createDefaultTangents(vertexCount: number): Float32Array {
  const tangents = new Float32Array(vertexCount * 4);
  for (let index = 0; index < tangents.length; index += 4) {
    tangents[index] = 1;
    tangents[index + 3] = 1;
  }
  return tangents;
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function backgroundColor(value: number | null): GPUColorDict {
  const hex = value ?? 0;
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >> 8) & 255) / 255,
    b: (hex & 255) / 255,
    a: 1,
  };
}

function isWorldVisible(node: SceneNode): boolean {
  for (let ancestor = node.parent; ancestor; ancestor = ancestor.parent) {
    if (!ancestor.visible) return false;
  }
  return true;
}
