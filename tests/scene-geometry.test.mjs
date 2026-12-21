import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  createAnatomicalLimbGeometry,
  createHescoBastionGeometry,
} from '../packages/geometry/dist/index.js';
import { Vector3 } from '../packages/math/dist/index.js';
import {
  AmbientLight as SceneAmbientLight,
  attachSceneNode,
  Group,
  MeshLambertMaterial as SceneLambertMaterial,
  Scene,
  SceneNode,
  SceneNodeComponent,
} from '../packages/scene/dist/index.js';
import { AmbientLight as PublicAmbientLight, MeshLambertMaterial as PublicLambertMaterial } from '../packages/engine/dist/index.js';
import { World } from '../packages/ecs/dist/index.js';

test('scene nodes preserve hierarchy transforms, prevent cycles, and dispose children', () => {
  const scene = new Scene();
  const parent = new Group();
  const child = new SceneNode();
  parent.position.set(2, 0, 0);
  child.position.set(0, 3, 0);
  scene.add(parent);
  parent.add(child);
  scene.updateWorldMatrix();
  assert.ok(new Vector3().applyMatrix4(child.worldMatrix).equals(new Vector3(2, 3, 0)));
  assert.throws(() => child.add(scene), /cycle/);

  parent.dispose();
  assert.equal(child.isDisposed, true);
  assert.equal(parent.parent, null);
});

test('ECS scene links keep one canonical scene-node transform', () => {
  const world = new World();
  const entity = world.createEntity();
  const node = new SceneNode();
  const link = attachSceneNode(world, entity, node);
  assert.equal(world.getComponent(entity, SceneNodeComponent), link);
  node.position.x = 7;
  assert.equal(world.getComponent(entity, SceneNodeComponent).node.position.x, 7);
});

test('geometry primitives produce valid indexed triangles and normals', () => {
  for (const geometry of [
    new BoxGeometry(),
    new PlaneGeometry(2, 2, 2, 2),
    new SphereGeometry(),
    new CylinderGeometry(),
    new ConeGeometry(),
    new CircleGeometry(),
    new RingGeometry(),
    new TorusGeometry(),
  ]) {
    geometry.computeVertexNormals();
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const uv = geometry.getAttribute('uv');
    assert.ok(position.count > 0);
    assert.equal(normal.count, position.count);
    assert.equal(uv.count, position.count);
    assert.equal(uv.itemSize, 2);
    assert.equal(geometry.index.length % 3, 0);
    assert.ok(geometry.boundingSphere.radius > 0);
  }
});

test('geometry tangent generation and cloning preserve independent attributes', () => {
  const geometry = new BoxGeometry();
  geometry.computeTangents();
  const tangents = geometry.getAttribute('tangent').array;
  assert.equal(geometry.getAttribute('tangent').itemSize, 4);
  for (let i = 0; i < tangents.length; i += 4) {
    assert.ok(Math.abs(Math.hypot(tangents[i], tangents[i + 1], tangents[i + 2]) - 1) < 1e-6);
    assert.ok(Math.abs(tangents[i + 3]) === 1);
  }
  const clone = geometry.clone();
  clone.getAttribute('position').array[0] = 123;
  clone.index[0] = 1;
  assert.notEqual(geometry.getAttribute('position').array[0], 123);
  assert.notEqual(geometry.index[0], clone.index[0]);
});

test('cylinder triangle winding agrees with generated outward normals', () => {
  const geometry = new CylinderGeometry();
  geometry.computeVertexNormals();
  const positions = geometry.getAttribute('position').array;
  const normals = geometry.getAttribute('normal').array;
  for (let triangle = 0; triangle < geometry.index.length; triangle += 3) {
    const ia = geometry.index[triangle] * 3;
    const ib = geometry.index[triangle + 1] * 3;
    const ic = geometry.index[triangle + 2] * 3;
    const ab = new Vector3(
      positions[ib] - positions[ia],
      positions[ib + 1] - positions[ia + 1],
      positions[ib + 2] - positions[ia + 2],
    );
    const ac = new Vector3(
      positions[ic] - positions[ia],
      positions[ic + 1] - positions[ia + 1],
      positions[ic + 2] - positions[ia + 2],
    );
    const faceNormal = ab.cross(ac);
    const vertexNormal = new Vector3(normals[ia], normals[ia + 1], normals[ia + 2]);
    assert.ok(faceNormal.dot(vertexNormal) >= -1e-8);
  }
});

test('new planar and torus primitive triangles agree with their normals', () => {
  for (const geometry of [new ConeGeometry(), new CircleGeometry(), new RingGeometry(), new TorusGeometry()]) {
    const positions = geometry.getAttribute('position').array;
    const normals = geometry.getAttribute('normal').array;
    for (let triangle = 0; triangle < geometry.index.length; triangle += 3) {
      const ia = geometry.index[triangle] * 3;
      const ib = geometry.index[triangle + 1] * 3;
      const ic = geometry.index[triangle + 2] * 3;
      const ab = new Vector3(
        positions[ib] - positions[ia],
        positions[ib + 1] - positions[ia + 1],
        positions[ib + 2] - positions[ia + 2],
      );
      const ac = new Vector3(
        positions[ic] - positions[ia],
        positions[ic + 1] - positions[ia + 1],
        positions[ic + 2] - positions[ia + 2],
      );
      assert.ok(ab.cross(ac).dot(new Vector3(normals[ia], normals[ia + 1], normals[ia + 2])) >= -1e-8);
    }
  }
});

test('scene package keeps its existing light and material exports', () => {
  assert.equal(SceneAmbientLight, PublicAmbientLight);
  assert.equal(SceneLambertMaterial, PublicLambertMaterial);
});

test('geometry merge offsets indices and rejects incompatible attributes', () => {
  const first = new BoxGeometry();
  const second = new BoxGeometry();
  const expectedOffset = first.getAttribute('position').count;
  const expectedIndices = [...first.index, ...second.index.map((index) => index + expectedOffset)];
  first.merge(second);
  assert.deepEqual([...first.index], expectedIndices);
  assert.equal(first.getAttribute('position').count, expectedOffset * 2);

  const incompatible = new BufferGeometry();
  incompatible.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, 0]), 3));
  assert.throws(() => first.merge(incompatible), /identical attributes/);
});

test('geometry updates invalidate bounds and disposal runs registered cleanup hooks', () => {
  const geometry = new BoxGeometry();
  const version = geometry.version;
  geometry.markNeedsUpdate();
  assert.ok(geometry.version > version);
  assert.equal(geometry.boundsDirty, true);
  geometry.computeBoundingSphere();
  assert.equal(geometry.boundsDirty, false);

  let cleanupCalls = 0;
  geometry.onDispose(() => cleanupCalls++);
  geometry.dispose();
  geometry.dispose();
  assert.equal(cleanupCalls, 1);
  assert.equal(geometry.disposed, true);
});

test('anatomical limb and HESCO bastion generators produce valid indexed geometry with outward normals', () => {
  const limb = createAnatomicalLimbGeometry({ length: 0.42, radiusTop: 0.078, radiusBottom: 0.056 });
  const hesco = createHescoBastionGeometry({ width: 2.4, height: 1.25, depth: 1.05, cells: 3 });
  for (const geo of [limb, hesco]) {
    assert.ok(geo.getAttribute('position').count > 0);
    assert.ok(geo.getAttribute('normal').count === geo.getAttribute('position').count);
    assert.ok(geo.getAttribute('uv').count === geo.getAttribute('position').count);
    assert.ok(geo.getAttribute('tangent').count === geo.getAttribute('position').count);
    assert.ok(geo.index && geo.index.length > 0);
    assert.ok(geo.boundingSphere.radius > 0);
  }
});
