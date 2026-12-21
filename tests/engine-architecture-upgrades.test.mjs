import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  Color,
  DirectionalLight,
  FloatDataTexture,
  GltfLoader,
  KuwaharaPainterlyPass,
  MAX_GPU_BONES,
  MAX_GPU_MORPH_TARGETS,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OutlineEdgePass,
  PerspectiveCamera,
  PointLight,
  ReflectionProbe,
  RenderGraph,
  RenderTarget2D,
  Scene,
  SceneNode,
  ScreenSpaceReflectionPass,
  SkinnedMesh,
  SpotLight,
  Vector3,
  WebGL2Renderer,
  bakePrefilteredEnvironmentMap,
  defaultKnowledgeBase,
  exportGlb,
  generateOutdoorValleyHdriEnvironment,
  generateStudioHdriEnvironment,
} from '../dist/aether3d.mjs';

function createComprehensiveMockGlContext() {
  let nextId = 1;
  const stats = {
    multisampleCalls: 0,
    blitCalls: 0,
    mipUploads: new Set(),
    generateMipmapFloatCalls: 0,
    skinnedUniformsSet: 0,
    boundPrograms: 0,
    lastEnvMaxLod: 0,
  };
  const uniformNames = new Map();
  let nextUniformLocId = 1;
  let boundTextureIsFloatMip = false;
  const listeners = new Map();

  const gl = {
    DEPTH_TEST: 0x0b71,
    LEQUAL: 0x0203,
    CULL_FACE: 0x0b44,
    BACK: 0x0405,
    FRONT: 0x0404,
    CCW: 0x0901,
    BLEND: 0x0be2,
    SRC_ALPHA: 0x0302,
    ONE_MINUS_SRC_ALPHA: 0x0303,
    ONE: 1,
    SCISSOR_TEST: 0x0c11,
    TRIANGLES: 0x0004,
    FLOAT: 0x1406,
    HALF_FLOAT: 0x140b,
    UNSIGNED_BYTE: 0x1401,
    UNSIGNED_SHORT: 0x1403,
    UNSIGNED_INT: 0x1405,
    ARRAY_BUFFER: 0x8892,
    ELEMENT_ARRAY_BUFFER: 0x8893,
    STATIC_DRAW: 0x88e4,
    DYNAMIC_DRAW: 0x88e8,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE1: 0x84c1,
    TEXTURE2: 0x84c2,
    TEXTURE3: 0x84c3,
    TEXTURE4: 0x84c4,
    TEXTURE5: 0x84c5,
    TEXTURE6: 0x84c6,
    TEXTURE7: 0x84c7,
    RGBA: 0x1908,
    RGBA8: 0x8058,
    RGBA16F: 0x881a,
    SRGB8_ALPHA8: 0x8c43,
    DEPTH_COMPONENT: 0x1902,
    DEPTH_COMPONENT24: 0x81a6,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_BASE_LEVEL: 0x813c,
    TEXTURE_MAX_LEVEL: 0x813d,
    NEAREST: 0x2600,
    LINEAR: 0x2601,
    NEAREST_MIPMAP_NEAREST: 0x2700,
    LINEAR_MIPMAP_LINEAR: 0x2703,
    REPEAT: 0x2901,
    MIRRORED_REPEAT: 0x8370,
    CLAMP_TO_EDGE: 0x812f,
    FRAMEBUFFER: 0x8d40,
    READ_FRAMEBUFFER: 0x8ca8,
    DRAW_FRAMEBUFFER: 0x8ca9,
    RENDERBUFFER: 0x8d41,
    COLOR_ATTACHMENT0: 0x8ce0,
    DEPTH_ATTACHMENT: 0x8d00,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    NONE: 0,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    MAX_TEXTURE_SIZE: 0x0d33,
    MAX_VERTEX_ATTRIBS: 0x8869,
    MAX_SAMPLES: 0x8d57,
    TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe,
    MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff,

    getExtension(name) {
      if (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float') {
        return {};
      }
      if (name === 'EXT_texture_filter_anisotropic') {
        return { TEXTURE_MAX_ANISOTROPY_EXT: 0x84fe, MAX_TEXTURE_MAX_ANISOTROPY_EXT: 0x84ff };
      }
      return null;
    },
    getParameter(p) {
      if (p === 0x0d33) return 4096;
      if (p === 0x8869) return 16;
      if (p === 0x8d57) return 8;
      if (p === 0x84ff) return 16;
      return 0;
    },
    createShader() { return { id: nextId++ }; },
    shaderSource() {},
    compileShader() {},
    getShaderParameter() { return true; },
    deleteShader() {},
    createProgram() { return { id: nextId++ }; },
    attachShader() {},
    bindAttribLocation() {},
    linkProgram() {},
    getProgramParameter() { return true; },
    deleteProgram() {},
    useProgram() { stats.boundPrograms++; },
    getAttribLocation(_p, name) {
      const map = {
        aPosition: 0, aNormal: 1, aUV: 2, aTangent: 3,
        aInstanceCol0: 4, aInstanceCol1: 5, aInstanceCol2: 6, aInstanceCol3: 7,
        aInstanceColor: 8, aColor: 9,
        aSkinIndices: 10, aSkinWeights: 11,
        aMorphDelta0: 12, aMorphDelta1: 13, aMorphDelta2: 14, aMorphDelta3: 15,
      };
      return map[name] ?? -1;
    },
    getUniformLocation(_p, name) {
      const loc = { name, id: nextUniformLocId++ };
      uniformNames.set(loc, name);
      return loc;
    },
    createVertexArray() { return { id: nextId++ }; },
    bindVertexArray() {},
    deleteVertexArray() {},
    createBuffer() { return { id: nextId++ }; },
    bindBuffer() {},
    bufferData() {},
    bufferSubData() {},
    deleteBuffer() {},
    enableVertexAttribArray() {},
    disableVertexAttribArray() {},
    vertexAttribPointer() {},
    vertexAttribDivisor() {},
    vertexAttrib3f() {},
    vertexAttrib4f() {},
    createTexture() { return { id: nextId++ }; },
    bindTexture() {},
    activeTexture() {},
    deleteTexture() {},
    texImage2D(_t, level, internalFmt, _w, _h, _b, _f, type) {
      if (type === 0x1406) {
        stats.mipUploads.add(level);
        boundTextureIsFloatMip = internalFmt === 0x881a;
      }
    },
    texParameteri() {},
    texParameterf() {},
    generateMipmap() {
      if (boundTextureIsFloatMip) stats.generateMipmapFloatCalls++;
    },
    createFramebuffer() { return { id: nextId++ }; },
    bindFramebuffer() {},
    deleteFramebuffer() {},
    createRenderbuffer() { return { id: nextId++ }; },
    bindRenderbuffer() {},
    deleteRenderbuffer() {},
    renderbufferStorageMultisample() { stats.multisampleCalls++; },
    framebufferTexture2D() {},
    framebufferRenderbuffer() {},
    drawBuffers() {},
    readBuffer() {},
    readPixels(_x, _y, w, h, _f, _t, out) {
      out.fill(128, 0, Math.min(out.length, w * h * 4));
    },
    checkFramebufferStatus() { return 0x8cd5; },
    blitFramebuffer() { stats.blitCalls++; },
    enable() {},
    disable() {},
    depthFunc() {},
    depthMask() {},
    cullFace() {},
    frontFace() {},
    blendFuncSeparate() {},
    scissor() {},
    viewport() {},
    clearColor() {},
    clearDepth() {},
    clear() {},
    drawElements() {},
    drawArrays() {},
    drawElementsInstanced() {},
    drawArraysInstanced() {},
    uniform1i(loc, val) {
      if (uniformNames.get(loc) === 'uSkinned' && val === 1) {
        stats.skinnedUniformsSet++;
      }
    },
    uniform1f(loc, val) {
      if (uniformNames.get(loc) === 'uEnvMaxLod') {
        stats.lastEnvMaxLod = val;
      }
    },
    uniform2f() {},
    uniform3f() {},
    uniform4f() {},
    uniform1fv() {},
    uniform3fv() {},
    uniform4fv() {},
    uniformMatrix3fv() {},
    uniformMatrix4fv() {},
  };

  const surface = {
    width: 640,
    height: 360,
    getContext(id) { return id === 'webgl2' ? gl : null; },
    addEventListener(evt, fn) { listeners.set(evt, fn); },
    removeEventListener(evt) { listeners.delete(evt); },
  };

  return { surface, stats };
}

test('RenderGraph topological DAG sorting, RenderTarget2D MSAA options, target pooling & cycle check', () => {
  assert.throws(() => new RenderTarget2D(64, 64, { samples: 0 }), /between 1 and 16/);
  assert.throws(() => new RenderTarget2D(64, 64, { samples: 32 }), /between 1 and 16/);
  const msaaRt = new RenderTarget2D(128, 128, { format: 'rgba16f', samples: 4 });
  assert.equal(msaaRt.samples, 4);
  msaaRt.dispose();

  const createdTargets = [];
  const mockRenderer = {
    backend: 'webgl2',
    capabilities: null,
    initialize() {},
    render() {},
    dispose() {},
    createRenderTarget(w, h, opts = {}) {
      const rt = new RenderTarget2D(w, h, opts);
      createdTargets.push(rt);
      return rt;
    },
    setRenderTarget() {},
  };

  const executed = [];
  const graph = new RenderGraph()
    .addTarget({ id: 'sceneColor', format: 'rgba16f', samples: 4 })
    .addTarget({ id: 'bloomHalf', widthScale: 0.5, heightScale: 0.5, format: 'rgba8' })
    .addPass({
      id: 'finalComposite',
      reads: ['sceneColor', 'bloomHalf'],
      execute(ctx) {
        assert.equal(ctx.getTarget('sceneColor')?.samples, 4);
        assert.equal(ctx.getTarget('bloomHalf')?.width, ctx.width * 0.5);
        executed.push('finalComposite');
      },
    })
    .addPass({
      id: 'bloomPass',
      reads: ['sceneColor'],
      writes: ['bloomHalf'],
      execute() { executed.push('bloomPass'); },
    })
    .addPass({
      id: 'scenePass',
      writes: ['sceneColor'],
      execute() { executed.push('scenePass'); },
    });

  const order = graph.compile();
  assert.deepEqual(order, ['scenePass', 'bloomPass', 'finalComposite']);

  const rep1 = graph.execute(mockRenderer, 800, 600);
  assert.deepEqual(executed, ['scenePass', 'bloomPass', 'finalComposite']);
  assert.equal(rep1.allocatedTargets, 2);
  assert.equal(createdTargets.length, 2);

  // Pooled reuse when size matches
  executed.length = 0;
  graph.execute(mockRenderer, 800, 600);
  assert.equal(createdTargets.length, 2);

  // Resize cleanly disposes previous targets and allocates new ones
  graph.execute(mockRenderer, 1024, 768);
  assert.equal(createdTargets.length, 4);
  assert.equal(createdTargets[0].disposed, true);

  graph.dispose();

  const cyclic = new RenderGraph()
    .addPass({ id: 'a', reads: ['resB'], writes: ['resA'], execute() {} })
    .addPass({ id: 'b', reads: ['resA'], writes: ['resB'], execute() {} });
  assert.throws(() => cyclic.compile(), /cycle/i);
  cyclic.dispose();
});

test('SkinnedMesh bone matrices, inverse-bind multiply & GPU morph target deltas', () => {
  assert.equal(MAX_GPU_BONES, 64);
  assert.equal(MAX_GPU_MORPH_TARGETS, 4);

  const geo = new BoxGeometry(1, 1, 1);
  const vCount = geo.getAttribute('position').count;
  const skinned = new SkinnedMesh(geo, new MeshPhysicalMaterial({ color: 0xffffff }), 2);

  const bone = new SceneNode();
  bone.position.set(3, 4, -2);
  bone.updateWorldMatrix(true);

  const invBind = new Matrix4().makeTranslation(-1, 0, 0);
  skinned.setInverseBindMatrices([invBind]);
  skinned.syncFromBones([bone]);

  // world(3,4,-2) * invBind(-1,0,0) -> translation (2, 4, -2)
  assert.equal(skinned.boneMatrices[12], 2);
  assert.equal(skinned.boneMatrices[13], 4);
  assert.equal(skinned.boneMatrices[14], -2);

  const deltas = new Float32Array(vCount * 3).fill(0.25);
  skinned.attachMorphTargetDeltas(0, deltas).setMorphWeight(0, 0.8);
  assert.equal(skinned.morphTargetCount, 1);
  assert.ok(Math.abs(skinned.morphTargetWeights[0] - 0.8) < 1e-6);
  assert.ok(geo.getAttribute('morphPosition0'));
  skinned.dispose();
});

test('Prefiltered HDRI generator produces smooth roughness mip chain and ReflectionProbe spatial priority', () => {
  const studioHdri = generateStudioHdriEnvironment({ width: 64, height: 32, prefilterMipLevels: 5 });
  assert.ok(studioHdri instanceof FloatDataTexture);
  assert.equal(studioHdri.colorSpace, 'linear');
  assert.equal(studioHdri.mipLevels?.length, 5);
  assert.equal(studioHdri.mipLevels[0].length, 64 * 32 * 4);
  assert.equal(studioHdri.mipLevels[1].length, 32 * 16 * 4);
  assert.equal(studioHdri.mipLevels[4].length, 4 * 2 * 4);

  const outdoorHdri = generateOutdoorValleyHdriEnvironment({ width: 64, height: 32, prefilterMipLevels: 4 });
  assert.equal(outdoorHdri.mipLevels?.length, 4);

  const globalProbe = new ReflectionProbe({
    environmentMap: outdoorHdri,
    influenceRadius: 40,
    boxExtents: [40, 20, 40],
    priority: 0,
  });
  const alcoveProbe = new ReflectionProbe({
    environmentMap: studioHdri,
    influenceRadius: 8,
    boxExtents: [6, 4, 6],
    priority: 4,
    intensity: 1.4,
  });
  alcoveProbe.position.set(10, 2, 0);
  alcoveProbe.updateWorldMatrix(true);

  assert.ok(alcoveProbe.containsWorldPoint(10.5, 2, 0) > 0.8);
  assert.equal(alcoveProbe.containsWorldPoint(30, 2, 0), 0);
  assert.ok(globalProbe.containsWorldPoint(30, 2, 0) > 0);

  const manualBake = bakePrefilteredEnvironmentMap(outdoorHdri, 4);
  assert.equal(manualBake.mipLevels?.length, 4);

  studioHdri.dispose();
  outdoorHdri.dispose();
  manualBake.dispose();
});

test('WebGL2Renderer handles >12 PointLights & >8 SpotLights, MSAA targets, IBL mipLevels, and SkinnedMesh', () => {
  const { surface, stats } = createComprehensiveMockGlContext();
  const renderer = new WebGL2Renderer({ antialias: true });
  renderer.initialize(surface);

  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 16 / 9, 0.1, 200);
  camera.position.set(0, 3, 12);

  const hdri = generateStudioHdriEnvironment({ width: 32, height: 16, prefilterMipLevels: 4 });
  scene.environmentMap = hdri;
  scene.environmentIntensity = 1.25;

  const probe = new ReflectionProbe({ environmentMap: hdri, influenceRadius: 20, priority: 2, intensity: 1.5 });
  scene.add(probe);

  // Add 18 PointLights and 10 SpotLights -> previously crashed with RangeError at >4!
  for (let i = 0; i < 18; i++) {
    const pt = new PointLight(0xffaa44, 5 + i * 0.2, 25);
    pt.position.set((i % 6) * 3 - 8, 2, -i * 1.5);
    scene.add(pt);
  }
  for (let i = 0; i < 10; i++) {
    const sp = new SpotLight(0x88ccff, 8, 30, Math.PI / 5, 0.3);
    sp.position.set(i * 2 - 9, 6, 0);
    scene.add(sp);
  }
  scene.add(new DirectionalLight(0xffffff, 2.0));

  const skinned = new SkinnedMesh(new BoxGeometry(1, 2, 1), new MeshPhysicalMaterial({ clearcoat: 0.9, roughness: 0.2 }), 4);
  const vCount = skinned.geometry.getAttribute('position').count;
  const ji = new Float32Array(vCount * 4);
  const jw = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) jw[i * 4] = 1;
  skinned.geometry.setAttribute('skinIndex', new (skinned.geometry.getAttribute('position').constructor)(ji, 4));
  skinned.geometry.setAttribute('skinWeight', new (skinned.geometry.getAttribute('position').constructor)(jw, 4));
  skinned.attachMorphTargetDeltas(0, new Float32Array(vCount * 3).fill(0.1)).setMorphWeight(0, 0.5);
  scene.add(skinned);
  scene.add(new Mesh(new BoxGeometry(2, 0.2, 2), new MeshPhysicalMaterial({ roughness: 0.35 })));

  const msaaRt = renderer.createRenderTarget(320, 180, { format: 'rgba16f', samples: 4 });
  assert.ok(stats.multisampleCalls >= 2);
  renderer.setRenderTarget(msaaRt);
  renderer.render(scene, camera);

  assert.equal(renderer.info.activePointLights, 12);
  assert.equal(renderer.info.activeSpotLights, 8);
  assert.equal(renderer.info.culledLights, 8);
  assert.ok(stats.blitCalls >= 1);
  assert.ok(stats.mipUploads.has(0) && stats.mipUploads.has(3));
  assert.equal(stats.generateMipmapFloatCalls, 0);
  assert.equal(stats.lastEnvMaxLod, 3);
  assert.ok(stats.skinnedUniformsSet >= 1);

  msaaRt.dispose();
  renderer.dispose();
  hdri.dispose();
});

test('Post-processing passes include genuine WGSL fragment kernels and SSR sky fallback', () => {
  const ssr = new ScreenSpaceReflectionPass({ intensity: 0.6 });
  const ssrGlsl = ssr.getShaderSource('glsl');
  const ssrWgsl = ssr.getShaderSource('wgsl');
  assert.match(ssrGlsl, /uSkyHorizon/);
  assert.match(ssrGlsl, /fallbackSky/);
  assert.match(ssrWgsl, /ssrSampleDepth/);
  assert.match(ssrWgsl, /uDepth:\s*texture_depth_2d/);
  assert.match(ssrWgsl, /fallbackSky/);

  const outline = new OutlineEdgePass();
  const outWgsl = outline.getShaderSource('wgsl');
  assert.match(outWgsl, /outlineReconstructWorld/);
  assert.match(outWgsl, /depthEdge/);
  assert.match(outWgsl, /normalEdge/);

  const kuwahara = new KuwaharaPainterlyPass({ radius: 3 });
  const kuwWgsl = kuwahara.getShaderSource('wgsl');
  assert.match(kuwWgsl, /minVar/);
  assert.match(kuwWgsl, /applyWatercolorWash/);

  ssr.dispose();
  outline.dispose();
  kuwahara.dispose();
});

test('glTF 2.0 importer/exporter roundtrip KHR_materials_* PBR extensions, unlit, occlusion & morph targets', async () => {
  const scene = new Scene();
  const coatMat = new MeshPhysicalMaterial({
    color: 0x1a5cff,
    roughness: 0.22,
    metalness: 0.85,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    sheen: 0.55,
    sheenRoughness: 0.4,
    sheenColor: 0xffcce0,
    transmission: 0.25,
    ior: 1.62,
    iridescence: 0.48,
    emissive: 0xff5511,
    emissiveIntensity: 2.5,
  });
  const unlitMat = new MeshBasicMaterial({ color: 0x00ff88 });

  const morphedMesh = new SkinnedMesh(new BoxGeometry(1, 1, 1), coatMat, 1);
  const vCount = morphedMesh.geometry.getAttribute('position').count;
  morphedMesh.attachMorphTargetDeltas(0, new Float32Array(vCount * 3).fill(0.15)).setMorphWeight(0, 0.65);

  const signMesh = new Mesh(new BoxGeometry(0.5, 0.5, 0.1), unlitMat);
  signMesh.position.set(3, 0, 0);

  scene.add(morphedMesh);
  scene.add(signMesh);

  const glb = exportGlb(scene);
  const loaded = await new GltfLoader().parse(glb);
  assert.equal(loaded.meshes.length, 2);

  const loadedMorph = loaded.meshes[0];
  assert.ok(loadedMorph instanceof SkinnedMesh);
  assert.ok(loadedMorph.geometry.getAttribute('morphPosition0'));
  assert.ok(Math.abs(loadedMorph.morphTargetWeights[0] - 0.65) < 1e-4);

  const mat = loadedMorph.material;
  assert.ok(mat instanceof MeshPhysicalMaterial);
  assert.ok(Math.abs(mat.clearcoat - 0.9) < 1e-4);
  assert.ok(Math.abs(mat.clearcoatRoughness - 0.08) < 1e-4);
  assert.ok(Math.abs(mat.transmission - 0.25) < 1e-4);
  assert.ok(Math.abs(mat.ior - 1.62) < 1e-4);
  assert.ok(Math.abs(mat.iridescence - 0.48) < 1e-4);
  assert.ok(Math.abs(mat.emissiveIntensity - 2.5) < 1e-4);
  assert.ok(mat.sheen > 0.45);

  const loadedUnlit = loaded.meshes[1];
  assert.ok(loadedUnlit.material instanceof MeshBasicMaterial);
  loaded.dispose();

  // Validate occlusionTexture + allowed KHR extension requirements vs rejected Draco
  const gltfDoc = {
    asset: { version: '2.0' },
    extensionsRequired: ['KHR_materials_clearcoat'],
    buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer).toString('base64')}` }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    images: [{ uri: 'data:image/png;base64,AA==' }],
    textures: [{ source: 0 }],
    materials: [{
      pbrMetallicRoughness: { metallicFactor: 0.2, roughnessFactor: 0.4 },
      occlusionTexture: { index: 0, strength: 0.8 },
      extensions: { KHR_materials_clearcoat: { clearcoatFactor: 0.7 } },
    }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, material: 0 }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  };
  const prevBmp = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const prevCvs = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async () => ({ width: 1, height: 1, close() {} }),
  });
  Object.defineProperty(globalThis, 'OffscreenCanvas', {
    configurable: true,
    value: class {
      getContext() {
        return { drawImage() {}, getImageData() { return { data: new Uint8ClampedArray([200, 200, 200, 255]) }; } };
      }
    },
  });
  try {
    const extAsset = await new GltfLoader().parse(new TextEncoder().encode(JSON.stringify(gltfDoc)));
    const extMat = extAsset.materials[0];
    assert.ok(extMat instanceof MeshPhysicalMaterial);
    assert.ok(extMat.aoMap);
    assert.equal(extMat.aoMap.colorSpace, 'linear');
    assert.ok(Math.abs(extMat.aoMapIntensity - 0.8) < 1e-6);
    assert.ok(Math.abs(extMat.clearcoat - 0.7) < 1e-6);
    extAsset.dispose();
  } finally {
    if (prevBmp) Object.defineProperty(globalThis, 'createImageBitmap', prevBmp);
    else delete globalThis.createImageBitmap;
    if (prevCvs) Object.defineProperty(globalThis, 'OffscreenCanvas', prevCvs);
    else delete globalThis.OffscreenCanvas;
  }

  const hits = defaultKnowledgeBase.search('render-graph msaa skinning prefilter');
  assert.ok(hits.some((entry) => entry.id === 'engine-architecture-gpu-skinning-ibl-rendergraph'));
});
