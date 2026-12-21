import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AmbientLight,
  BoxGeometry,
  DataTexture,
  DirectionalLight,
  Engine,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  WebGL2Renderer,
  WebGPURenderer,
} from '../packages/engine/dist/index.js';

function createMockWebGPUEnvironment() {
  const prevGpuBufferUsage = globalThis.GPUBufferUsage;
  const prevGpuTextureUsage = globalThis.GPUTextureUsage;
  const prevGpuShaderStage = globalThis.GPUShaderStage;

  globalThis.GPUBufferUsage = {
    MAP_READ: 1,
    MAP_WRITE: 2,
    COPY_SRC: 4,
    COPY_DST: 8,
    INDEX: 16,
    VERTEX: 32,
    UNIFORM: 64,
    STORAGE: 128,
    INDIRECT: 256,
    QUERY_RESOLVE: 512,
  };
  globalThis.GPUTextureUsage = {
    COPY_SRC: 1,
    COPY_DST: 2,
    TEXTURE_BINDING: 4,
    STORAGE_BINDING: 8,
    RENDER_ATTACHMENT: 16,
  };
  globalThis.GPUShaderStage = {
    VERTEX: 1,
    FRAGMENT: 2,
    COMPUTE: 4,
  };

  let deviceCount = 0;
  const devices = [];

  function createDevice() {
    deviceCount++;
    let resolveLost;
    const lost = new Promise((resolve) => {
      resolveLost = resolve;
    });
    const buffers = [];
    const textures = [];
    const drawLog = [];
    const uniformWrites = [];
    let pipelineId = 0;

    const device = {
      id: deviceCount,
      limits: {
        maxTextureDimension2D: 8192,
        maxVertexAttributes: 16,
      },
      lost,
      triggerLost(reason = 'unknown', message = 'Simulated device loss') {
        resolveLost({ reason, message });
      },
      buffers,
      textures,
      drawLog,
      uniformWrites,
      destroyed: false,
      destroy() {
        this.destroyed = true;
      },
      pushErrorScope() {},
      async popErrorScope() {
        return null;
      },
      createShaderModule() {
        return {
          async getCompilationInfo() {
            return { messages: [] };
          },
        };
      },
      createBindGroupLayout(desc) {
        return { desc };
      },
      createPipelineLayout(desc) {
        return { desc };
      },
      createRenderPipeline(desc) {
        pipelineId++;
        return { id: pipelineId, desc };
      },
      createBindGroup(desc) {
        return { desc };
      },
      createSampler(desc) {
        return { desc };
      },
      createTexture(desc) {
        const tex = {
          desc,
          destroyed: false,
          createView() {
            return { texture: tex };
          },
          destroy() {
            this.destroyed = true;
          },
        };
        textures.push(tex);
        return tex;
      },
      createBuffer(desc) {
        const buf = {
          desc,
          destroyed: false,
          destroy() {
            this.destroyed = true;
          },
        };
        buffers.push(buf);
        return buf;
      },
      createCommandEncoder() {
        return {
          beginRenderPass(passDesc) {
            let currentPipeline = null;
            return {
              setPipeline(pipeline) {
                currentPipeline = pipeline;
              },
              setBindGroup() {},
              setVertexBuffer() {},
              setIndexBuffer() {},
              draw(count) {
                drawLog.push({ type: 'draw', count, pipeline: currentPipeline, passDesc });
              },
              drawIndexed(count) {
                drawLog.push({ type: 'drawIndexed', count, pipeline: currentPipeline, passDesc });
              },
              end() {},
            };
          },
          finish() {
            return {};
          },
        };
      },
      queue: {
        writeBuffer(buffer, offset, data) {
          uniformWrites.push({ buffer, offset, data: new Float32Array(data.buffer, data.byteOffset, data.byteLength / 4).slice() });
        },
        writeTexture() {},
        submit() {},
      },
    };
    devices.push(device);
    return device;
  }

  const gpu = {
    getPreferredCanvasFormat() {
      return 'bgra8unorm';
    },
    async requestAdapter() {
      return {
        async requestDevice() {
          return createDevice();
        },
      };
    },
  };

  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const mockNavigator = { ...(globalThis.navigator ?? {}), gpu };
  Object.defineProperty(globalThis, 'navigator', {
    value: mockNavigator,
    configurable: true,
    writable: true,
  });

  function createSurface(width = 64, height = 64) {
    const context = {
      configured: false,
      configure() {
        this.configured = true;
      },
      unconfigure() {
        this.configured = false;
      },
      getCurrentTexture() {
        return {
          createView() {
            return { isCanvasView: true };
          },
        };
      },
    };
    return {
      width,
      height,
      getContext(type) {
        return type === 'webgpu' ? context : null;
      },
    };
  }

  function restore() {
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'navigator', originalDescriptor);
    } else {
      delete globalThis.navigator;
    }
    if (prevGpuBufferUsage === undefined) delete globalThis.GPUBufferUsage;
    else globalThis.GPUBufferUsage = prevGpuBufferUsage;
    if (prevGpuTextureUsage === undefined) delete globalThis.GPUTextureUsage;
    else globalThis.GPUTextureUsage = prevGpuTextureUsage;
    if (prevGpuShaderStage === undefined) delete globalThis.GPUShaderStage;
    else globalThis.GPUShaderStage = prevGpuShaderStage;
  }

  return { devices, createSurface, restore };
}

test('renderer reports unavailable WebGL2 instead of claiming a fallback', () => {
  const renderer = new WebGL2Renderer();
  const surface = { width: 32, height: 32, getContext: () => null };
  assert.throws(
    () => renderer.initialize(surface),
    /WebGL2 is unavailable.*does not automatically switch backends/,
  );
});

test('engine reports initialization and unsupported renderer errors', () => {
  assert.throws(() => new Engine().start(), /Initialize the engine/);
  assert.throws(
    () => new Engine({ renderer: 'vulkan' }).initialize({ width: 1, height: 1, getContext: () => null }),
    /not included in this build/,
  );
});

test('WebGPU initialization reports unavailable platform support explicitly', async () => {
  const surface = { width: 32, height: 32, getContext: () => null };
  await assert.rejects(
    new WebGPURenderer().initialize(surface),
    /WebGPU is unavailable|WebGPU canvas context is unavailable/,
  );
  await assert.rejects(
    new Engine({ renderer: 'webgpu' }).initialize(surface),
    /WebGPU is unavailable|WebGPU canvas context is unavailable/,
  );
});

test('WebGPU renders MeshStandardMaterial, sorts blended draws back-to-front, and handles alpha/culling', async () => {
  const env = createMockWebGPUEnvironment();
  try {
    const renderer = new WebGPURenderer();
    const surface = env.createSurface(128, 128);
    await renderer.initialize(surface);
    const device = env.devices[0];

    const scene = new Scene();
    scene.add(new AmbientLight(0xffffff, 0.2));
    const sun = new DirectionalLight(0xffffff, 1.0);
    sun.position.set(2, 4, 3);
    scene.add(sun);

    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 10);

    const normalPixels = new Uint8Array([128, 128, 255, 255]);
    const normalMap = new DataTexture(1, 1, normalPixels, { colorSpace: 'linear' });
    const mrPixels = new Uint8Array([255, 128, 64, 255]);
    const mrMap = new DataTexture(1, 1, mrPixels, { colorSpace: 'linear' });

    const opaqueGeo = new BoxGeometry(1, 1, 1);
    const opaqueMesh = new Mesh(
      opaqueGeo,
      new MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.4,
        metalness: 0.8,
        normalMap,
        metallicRoughnessMap: mrMap,
        normalScale: [0.5, 0.75],
      }),
    );
    opaqueMesh.position.set(0, 0, 0);

    const nearBlend = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({
        color: 0x3366ff,
        alphaMode: 'blend',
        opacity: 0.3,
        side: 'double',
      }),
    );
    nearBlend.position.set(0, 0, 5);

    const farBlend = new Mesh(
      new BoxGeometry(1, 1, 1),
      new MeshStandardMaterial({
        color: 0xff3366,
        alphaMode: 'blend',
        opacity: 0.6,
        side: 'front',
      }),
    );
    farBlend.position.set(0, 0, -5);

    scene.add(nearBlend, opaqueMesh, farBlend);
    renderer.render(scene, camera);

    assert.equal(device.drawLog.length, 3);
    // Draw 0: opaqueMesh, Draw 1: farBlend (distance 15), Draw 2: nearBlend (distance 5)
    assert.equal(device.drawLog[0].pipeline.desc.primitive.cullMode, 'back');
    assert.equal(device.drawLog[0].pipeline.desc.depthStencil.depthWriteEnabled, true);
    assert.equal(device.drawLog[0].pipeline.desc.fragment.targets[0].blend, undefined);

    assert.equal(device.drawLog[1].pipeline.desc.primitive.cullMode, 'back');
    assert.equal(device.drawLog[1].pipeline.desc.depthStencil.depthWriteEnabled, false);
    assert.ok(device.drawLog[1].pipeline.desc.fragment.targets[0].blend);

    assert.equal(device.drawLog[2].pipeline.desc.primitive.cullMode, 'none');
    assert.equal(device.drawLog[2].pipeline.desc.depthStencil.depthWriteEnabled, false);

    // Check uniform writes for the last 3 uniform buffer uploads
    const uniformUploads = device.uniformWrites.filter((w) => w.buffer.desc.usage & globalThis.GPUBufferUsage.UNIFORM);
    assert.equal(uniformUploads.length, 3);
    const opaqueUniforms = uniformUploads[0].data;
    assert.equal(opaqueUniforms[84], 2); // materialModel = standard
    assert.equal(opaqueUniforms[85], 1); // directionalCount = 1
    assert.equal(opaqueUniforms[86], 0); // alphaMode = opaque
    assert.ok(Math.abs(opaqueUniforms[92] - 0.4) < 1e-5); // roughness
    assert.ok(Math.abs(opaqueUniforms[93] - 0.8) < 1e-5); // metalness
    assert.ok(Math.abs(opaqueUniforms[94] - 0.5) < 1e-5); // normalScale.x
    assert.ok(Math.abs(opaqueUniforms[95] - 0.75) < 1e-5); // normalScale.y
    assert.equal(opaqueUniforms[96], 1); // hasNormalMap
    assert.equal(opaqueUniforms[97], 1); // hasMetallicRoughnessMap

    const farUniforms = uniformUploads[1].data;
    assert.equal(farUniforms[86], 2); // alphaMode = blend
    assert.ok(Math.abs(farUniforms[47] - 0.6) < 1e-5); // opacity

    const nearUniforms = uniformUploads[2].data;
    assert.equal(nearUniforms[86], 2); // alphaMode = blend
    assert.ok(Math.abs(nearUniforms[47] - 0.3) < 1e-5); // opacity

    renderer.dispose();
  } finally {
    env.restore();
  }
});

test('WebGPU supports RenderTarget2D sampling and enforces ownership and feedback-loop validation', async () => {
  const env = createMockWebGPUEnvironment();
  try {
    const rendererA = new WebGPURenderer();
    const rendererB = new WebGPURenderer();
    await rendererA.initialize(env.createSurface(64, 64));
    await rendererB.initialize(env.createSurface(64, 64));

    const targetA = rendererA.createRenderTarget(32, 32);
    const depthOnlyTarget = rendererA.createRenderTarget(32, 32, { colorBuffer: false, depthBuffer: true });
    const foreignTarget = rendererB.createRenderTarget(32, 32);

    const scene = new Scene();
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    const quad = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial({ map: targetA }));
    scene.add(quad);

    // Feedback loop: sampling targetA while rendering into targetA
    rendererA.setRenderTarget(targetA);
    assert.throws(
      () => rendererA.render(scene, camera),
      /cannot be sampled while it is the active render destination/,
    );

    // Sampling targetA while rendering to canvas succeeds and sets decodeBaseMap = 1
    rendererA.setRenderTarget(null);
    rendererA.render(scene, camera);
    const deviceA = env.devices[0];
    const uniformUploads = deviceA.uniformWrites.filter((w) => w.buffer.desc.usage & globalThis.GPUBufferUsage.UNIFORM);
    assert.equal(uniformUploads[uniformUploads.length - 1].data[91], 1); // decodeBaseMap = 1

    // Depth-only render target cannot be sampled
    quad.material.map = depthOnlyTarget;
    assert.throws(
      () => rendererA.render(scene, camera),
      /depth-only render target cannot be used as a material map/,
    );

    // Cross-renderer target cannot be sampled
    quad.material.map = foreignTarget;
    assert.throws(
      () => rendererA.render(scene, camera),
      /Render-target textures must be created by this renderer/,
    );

    targetA.dispose();
    depthOnlyTarget.dispose();
    foreignTarget.dispose();
    rendererA.dispose();
    rendererB.dispose();
  } finally {
    env.restore();
  }
});

test('WebGPU enforces lighting limits and recovers from device loss', async () => {
  const env = createMockWebGPUEnvironment();
  try {
    const renderer = new WebGPURenderer();
    await renderer.initialize(env.createSurface(64, 64));
    const firstDevice = env.devices[0];

    const scene = new Scene();
    const camera = new PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0xffffff }));
    scene.add(mesh);

    // Unsupported PointLight
    const point = new PointLight(0xffffff, 1, 10);
    scene.add(point);
    assert.throws(() => renderer.render(scene, camera), /supports only AmbientLight and DirectionalLight/);
    scene.remove(point);

    // Too many DirectionalLights
    const extraLights = [];
    for (let i = 0; i < 5; i++) {
      const light = new DirectionalLight(0xffffff, 0.5);
      extraLights.push(light);
      scene.add(light);
    }
    assert.throws(() => renderer.render(scene, camera), /at most four visible DirectionalLight/);

    // Clear extra lights and render once cleanly
    for (const light of extraLights) scene.remove(light);
    renderer.render(scene, camera);
    assert.equal(firstDevice.drawLog.length, 1);

    // Simulate device loss
    firstDevice.triggerLost('unknown', 'GPU reset');
    await Promise.resolve();
    assert.equal(renderer.isLost, true);
    assert.throws(() => renderer.render(scene, camera), /WebGPU device is unavailable: GPU reset/);

    // Recover and render on the new device
    await renderer.recover();
    assert.equal(renderer.isLost, false);
    assert.equal(firstDevice.destroyed, true);
    const secondDevice = env.devices[1];
    assert.ok(secondDevice);
    renderer.render(scene, camera);
    assert.equal(secondDevice.drawLog.length, 1);

    renderer.dispose();
    assert.equal(secondDevice.destroyed, true);
  } finally {
    env.restore();
  }
});
