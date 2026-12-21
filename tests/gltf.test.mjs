import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxGeometry, GltfLoader, Group, Mesh, MeshStandardMaterial, Scene, Vector3 } from '../packages/engine/dist/index.js';
import { exportGlb, exportGltfJson } from '../packages/exporters/dist/index.js';

function triangleBuffer() {
  const buffer = new ArrayBuffer(66);
  const view = new DataView(buffer);
  const positions = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const uvs = [0, 0, 1, 0, 0, 1];
  positions.forEach((value, index) => view.setFloat32(index * 4, value, true));
  uvs.forEach((value, index) => view.setFloat32(36 + index * 4, value, true));
  [0, 1, 2].forEach((value, index) => view.setUint16(60 + index * 2, value, true));
  return buffer;
}

function triangleDocument(uri) {
  return {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 66, ...(uri ? { uri } : {}) }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 24 },
      { buffer: 0, byteOffset: 60, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 3, type: 'VEC2' },
      { bufferView: 2, componentType: 5123, count: 3, type: 'SCALAR' },
    ],
    materials: [{
      pbrMetallicRoughness: {
        baseColorFactor: [0.2, 0.3, 0.4, 0.5],
        metallicFactor: 0.75,
        roughnessFactor: 0.25,
      },
      alphaMode: 'BLEND',
      doubleSided: true,
    }],
    meshes: [{
      name: 'triangle',
      primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }],
    }],
    nodes: [{
      name: 'translated',
      mesh: 0,
      translation: [1, 2, 3],
      rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      scale: [2, 1, 1],
    }],
    scenes: [{ name: 'main', nodes: [0] }],
    scene: 0,
  };
}

function encodeGlb(document, binary) {
  const json = new TextEncoder().encode(JSON.stringify(document));
  const jsonLength = Math.ceil(json.length / 4) * 4;
  const binaryLength = Math.ceil(binary.byteLength / 4) * 4;
  const totalLength = 12 + 8 + jsonLength + 8 + binaryLength;
  const output = new ArrayBuffer(totalLength);
  const view = new DataView(output);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLength, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(output, 20, json.length).set(json);
  new Uint8Array(output, 20 + json.length, jsonLength - json.length).fill(0x20);
  const binaryHeader = 20 + jsonLength;
  view.setUint32(binaryHeader, binaryLength, true);
  view.setUint32(binaryHeader + 4, 0x004e4942, true);
  new Uint8Array(output, binaryHeader + 8, binary.byteLength).set(new Uint8Array(binary));
  return output;
}

test('glTF importer loads hierarchy, indexed geometry, and metallic-roughness material factors', async () => {
  const binary = triangleBuffer();
  const uri = `data:application/octet-stream;base64,${Buffer.from(binary).toString('base64')}`;
  const asset = await new GltfLoader().parse(
    new TextEncoder().encode(JSON.stringify(triangleDocument(uri))),
  );
  assert.equal(asset.scene.name, 'main');
  assert.equal(asset.scene.children[0].name, 'translated');
  assert.equal(asset.meshes.length, 1);
  const mesh = asset.meshes[0];
  assert.equal(mesh.geometry.getAttribute('position').count, 3);
  assert.equal(mesh.geometry.getAttribute('uv').count, 3);
  assert.equal(mesh.geometry.getAttribute('normal').count, 3);
  assert.deepEqual([...mesh.geometry.index], [0, 1, 2]);
  assert.ok(mesh.material instanceof MeshStandardMaterial);
  assert.equal(mesh.material.roughness, 0.25);
  assert.equal(mesh.material.metalness, 0.75);
  assert.equal(mesh.material.alphaMode, 'blend');
  assert.equal(mesh.material.opacity, 0.5);
  assert.equal(mesh.material.side, 'double');

  asset.scene.updateWorldMatrix(true);
  const node = asset.scene.children[0];
  assert.equal(node.position.x, 1);
  assert.equal(node.position.y, 2);
  asset.dispose();
  assert.equal(asset.isDisposed, true);
  assert.equal(mesh.geometry.disposed, true);
  assert.equal(mesh.material.disposed, true);
});

test('GLB loading resolves embedded binary data and triangulates strips', async () => {
  const binary = triangleBuffer();
  const document = triangleDocument();
  document.meshes[0].primitives[0].mode = 5;
  const glb = encodeGlb(document, binary);
  const asset = await new GltfLoader().parse(glb);
  assert.deepEqual([...asset.meshes[0].geometry.index], [0, 1, 2]);
  asset.dispose();
});

test('glTF sparse accessors and embedded base-color images are decoded', async () => {
  const source = triangleBuffer();
  const binary = new ArrayBuffer(108);
  new Uint8Array(binary).set(new Uint8Array(source));
  const view = new DataView(binary);
  [0, 1, 2].forEach((value, index) => view.setUint8(68 + index, value));
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, index) =>
    view.setFloat32(72 + index * 4, value, true));

  const document = triangleDocument(
    `data:application/octet-stream;base64,${Buffer.from(binary).toString('base64')}`,
  );
  document.buffers[0].byteLength = binary.byteLength;
  document.accessors[0] = {
    componentType: 5126,
    count: 3,
    type: 'VEC3',
    sparse: {
      count: 3,
      indices: { bufferView: 3, componentType: 5121 },
      values: { bufferView: 4 },
    },
  };
  document.bufferViews.push(
    { buffer: 0, byteOffset: 68, byteLength: 3 },
    { buffer: 0, byteOffset: 72, byteLength: 36 },
  );
  document.images = [{ uri: 'data:image/png;base64,AA==' }];
  document.textures = [{ source: 0 }];
  document.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
  document.materials[0].pbrMetallicRoughness.metallicRoughnessTexture = { index: 0 };

  const previousBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const previousCanvas = Object.getOwnPropertyDescriptor(globalThis, 'OffscreenCanvas');
  Object.defineProperty(globalThis, 'createImageBitmap', {
    configurable: true,
    value: async () => ({ width: 1, height: 1, close() {} }),
  });
  Object.defineProperty(globalThis, 'OffscreenCanvas', {
    configurable: true,
    value: class {
      getContext() {
        return {
          drawImage() {},
          getImageData() { return { data: new Uint8ClampedArray([64, 128, 192, 255]) }; },
        };
      }
    },
  });
  try {
    const asset = await new GltfLoader().parse(
      new TextEncoder().encode(JSON.stringify(document)),
    );
    assert.deepEqual([...asset.meshes[0].geometry.getAttribute('position').array], [
      0, 0, 0, 1, 0, 0, 0, 1, 0,
    ]);
    assert.ok(asset.materials[0].map);
    assert.ok(asset.materials[0].metallicRoughnessMap);
    assert.equal(asset.materials[0].metallicRoughnessMap.colorSpace, 'linear');
    assert.equal(asset.textures.length, 2);
    asset.dispose();
    assert.equal(asset.textures[0].disposed, true);
  } finally {
    if (previousBitmap) Object.defineProperty(globalThis, 'createImageBitmap', previousBitmap);
    else delete globalThis.createImageBitmap;
    if (previousCanvas) Object.defineProperty(globalThis, 'OffscreenCanvas', previousCanvas);
    else delete globalThis.OffscreenCanvas;
  }
});

test('glTF external buffer URLs use the supplied fetcher and base URL', async () => {
  const binary = triangleBuffer();
  const json = new TextEncoder().encode(JSON.stringify(triangleDocument('mesh.bin'))).buffer;
  const requested = [];
  const fetcher = async (url) => {
    requested.push(String(url));
    const body = String(url).endsWith('/model.gltf') ? json : binary;
    return { ok: true, arrayBuffer: async () => body };
  };
  const asset = await new GltfLoader().load('https://assets.example/game/model.gltf', { fetch: fetcher });
  assert.deepEqual(requested, [
    'https://assets.example/game/model.gltf',
    'https://assets.example/game/mesh.bin',
  ]);
  assert.equal(asset.meshes.length, 1);
  asset.dispose();
});

test('glTF importer rejects unsupported extensions, malformed GLB lengths, and invalid indices', async () => {
  const loader = new GltfLoader();
  await assert.rejects(loader.parse(new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' },
    extensionsRequired: ['KHR_draco_mesh_compression'],
  }))), /unsupported extensions/);
  const animatedDocument = triangleDocument(
    `data:application/octet-stream;base64,${Buffer.from(triangleBuffer()).toString('base64')}`,
  );
  animatedDocument.animations = [{}];
  await assert.rejects(loader.parse(
    new TextEncoder().encode(JSON.stringify(animatedDocument)),
  ), /animations are not supported/);

  const malformedGlb = encodeGlb(triangleDocument(), triangleBuffer());
  new DataView(malformedGlb).setUint32(8, malformedGlb.byteLength - 4, true);
  await assert.rejects(loader.parse(malformedGlb), /declared length/);

  const badDocument = triangleDocument(`data:application/octet-stream;base64,${Buffer.from(triangleBuffer()).toString('base64')}`);
  badDocument.accessors[2].componentType = 5126;
  await assert.rejects(loader.parse(
    new TextEncoder().encode(JSON.stringify(badDocument)),
  ), /unsigned scalar indices/);
});

test('exportGlb and exportGltfJson roundtrip multi-node hierarchy, transforms, and PBR materials through GltfLoader', async () => {
  const scene = new Scene();
  const rig = new Group();
  rig.name = 'TacticalProp';
  rig.position.set(2, 0.5, -3);

  const crateMat = new MeshStandardMaterial({
    color: 0x3a6e4c,
    roughness: 0.72,
    metalness: 0.15,
  });

  const crate = new Mesh(new BoxGeometry(1.2, 0.8, 0.9), crateMat);
  crate.name = 'ArmorCase';
  crate.position.set(0, 0.4, 0);
  crate.rotation.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 4);
  rig.add(crate);
  scene.add(rig);

  const glbBytes = exportGlb(scene);
  assert.ok(glbBytes.byteLength > 200);
  assert.equal(new DataView(glbBytes.buffer).getUint32(0, true), 0x46546c67);

  const loadedGlb = await new GltfLoader().parse(glbBytes);
  assert.equal(loadedGlb.meshes.length, 1);
  const reloadedCrate = loadedGlb.meshes[0];
  assert.equal(reloadedCrate.geometry.getAttribute('position').count, 24);
  assert.ok(reloadedCrate.geometry.getAttribute('normal'));
  assert.ok(reloadedCrate.geometry.getAttribute('uv'));
  assert.ok(reloadedCrate.material instanceof MeshStandardMaterial);
  assert.ok(Math.abs(reloadedCrate.material.roughness - 0.72) < 1e-4);
  assert.ok(Math.abs(reloadedCrate.material.metalness - 0.15) < 1e-4);
  assert.ok(Math.abs(loadedGlb.scene.children[0].position.x - 2) < 1e-4);
  loadedGlb.dispose();

  const jsonText = exportGltfJson(crate);
  const loadedJson = await new GltfLoader().parse(new TextEncoder().encode(jsonText));
  assert.equal(loadedJson.meshes.length, 1);
  assert.equal(loadedJson.meshes[0].geometry.getAttribute('position').count, 24);
  loadedJson.dispose();
});
