import test from 'node:test';
import assert from 'node:assert/strict';
import { Color, Matrix4, Vector3 } from '../packages/math/dist/index.js';
import { BoxGeometry, CapsuleGeometry, TorusKnotGeometry } from '../packages/geometry/dist/index.js';
import { MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial } from '../packages/materials/dist/index.js';
import { InstancedMesh, Mesh, PerspectiveCamera, Raycaster, Scene, SurfaceDecalSystem } from '../packages/scene/dist/index.js';
import { FirstPersonControls } from '../packages/cameras/dist/index.js';
import { assertGeometryValid } from '../packages/testing/dist/index.js';

test('CapsuleGeometry and TorusKnotGeometry produce valid indexed geometry and bounds', () => {
  const capsule = new CapsuleGeometry(0.5, 1, 4, 12);
  assertGeometryValid(capsule);
  assert.ok(capsule.index && capsule.index.length > 0);
  assert.ok(capsule.boundingBox.max.y >= 0.99);
  assert.ok(capsule.boundingBox.min.y <= -0.99);

  const knot = new TorusKnotGeometry(1, 0.25, 32, 8, 2, 3);
  assertGeometryValid(knot);
  assert.ok(knot.index && knot.index.length === 32 * 8 * 6);
});

test('Raycaster intersects meshes in world space and supports setFromCamera', () => {
  const scene = new Scene();
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  camera.position.set(0, 0, 5);
  scene.add(camera);

  const nearBox = new Mesh(new BoxGeometry(1, 1, 1));
  nearBox.position.set(0, 0, 1);
  const farBox = new Mesh(new BoxGeometry(1, 1, 1));
  farBox.position.set(0, 0, -2);
  scene.add(nearBox, farBox);
  scene.updateWorldMatrix();

  const raycaster = new Raycaster();
  raycaster.setFromCamera(0, 0, camera);
  const hits = raycaster.intersectObject(scene);
  assert.ok(hits.length >= 2);
  assert.equal(hits[0].object, nearBox);
  assert.ok(Math.abs(hits[0].distance - 3.5) < 1e-4);
  assert.ok(hits[0].normal && hits[hits.length - 1].normal);
  assert.notEqual(hits[0].normal, hits[hits.length - 1].normal);
  assert.ok(Math.abs(hits[0].normal.z - 1) < 1e-4);
});

test('InstancedMesh, MeshPhysicalMaterial, ShaderMaterial, and FirstPersonControls work cleanly', () => {
  const physMat = new MeshPhysicalMaterial({
    color: 0xffffff,
    clearcoat: 0.8,
    clearcoatRoughness: 0.1,
    transmission: 0.5,
    ior: 1.45,
    emissive: 0x112233,
    emissiveIntensity: 0.5,
  });
  assert.equal(physMat.clearcoat, 0.8);
  assert.equal(physMat.ior, 1.45);

  const shaderMat = new ShaderMaterial({
    vertexShader: 'void main() {}',
    fragmentShader: 'void main() {}',
    uniforms: { uTime: { value: 1.5 } },
  });
  assert.equal(shaderMat.uniforms.uTime?.value, 1.5);

  const instanced = new InstancedMesh(new BoxGeometry(1, 1, 1), physMat, 4);
  const m = new Matrix4().makeTranslation(3, 4, 5);
  instanced.setMatrixAt(2, m);
  assert.equal(instanced.getMatrixAt(2).elements[12], 3);
  instanced.setColorAt(1, new Color().setRGB(0.2, 0.4, 0.6));
  const c = instanced.getColorAt(1);
  assert.ok(Math.abs(c.g - 0.4) < 1e-5);

  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  const controls = new FirstPersonControls(camera, undefined, { moveSpeed: 10 });
  controls.move(1, 0, 0.5);
  assert.ok(Math.abs(camera.position.z - -5) < 1e-5);
  controls.rotate(0, Math.PI);
  assert.ok(controls.pitch <= controls.maxPitch);
  controls.dispose();
});

test('SurfaceDecalSystem pools normal-aligned decals with FIFO wrapping, clear, and disposal', () => {
  const scene = new Scene();
  const system = new SurfaceDecalSystem(scene, { maxDecals: 2, defaultOffset: 0.01 });
  const geo = new BoxGeometry(0.2, 0.2, 0.01);
  const mat = new MeshStandardMaterial({ color: 0x222222 });
  const rayDir = new Vector3(0, 0, -1);

  const d1 = system.spawnDecal({ geometry: geo, material: mat, point: new Vector3(1, 0, 0), normal: new Vector3(0, 0, -1), rayDirection: rayDir });
  assert.ok(d1.position.z > 0.005); // Flipped toward incoming ray away from wall surface
  assert.equal(system.count, 1);

  system.spawnDecal({ geometry: geo, material: mat, point: new Vector3(2, 0, 0), normal: new Vector3(0, 1, 0) });
  system.spawnDecal({ geometry: geo, material: mat, point: new Vector3(3, 0, 0), normal: new Vector3(0, 1, 0) });
  assert.equal(system.count, 2); // FIFO capped at maxDecals=2

  system.clear();
  assert.equal(system.count, 0);
  system.dispose();
});
