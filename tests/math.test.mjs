import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Box3,
  Frustum,
  Matrix4,
  Quaternion,
  Ray,
  Sphere,
  Vector3,
  clamp,
  lerp,
} from '../packages/math/dist/index.js';

test('vector operations and quaternion transforms are consistent', () => {
  const normal = new Vector3(1, 0, 0).cross(new Vector3(0, 1, 0));
  assert.ok(normal.equals(new Vector3(0, 0, 1)));

  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
  const transform = new Matrix4().compose(
    new Vector3(3, -2, 4),
    rotation,
    new Vector3(2, 3, 4),
  );
  const point = new Vector3(1, 2, 3);
  const restored = point.clone().applyMatrix4(transform).applyMatrix4(transform.clone().invert());
  assert.ok(restored.equals(point));
});

test('matrix decomposition and projection frustum handle camera-space bounds', () => {
  const transform = new Matrix4().compose(
    new Vector3(2, 3, 4),
    new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.4),
    new Vector3(2, 2, 2),
  );
  const decomposed = transform.decompose();
  assert.ok(decomposed.position.equals(new Vector3(2, 3, 4)));
  assert.ok(decomposed.scale.equals(new Vector3(2, 2, 2)));

  const projection = new Matrix4().makePerspective(Math.PI / 2, 1, 0.1, 100);
  const frustum = new Frustum().setFromProjectionMatrix(projection);
  assert.equal(frustum.intersectsSphere(new Sphere(new Vector3(0, 0, -5), 1)), true);
  assert.equal(frustum.intersectsSphere(new Sphere(new Vector3(50, 0, -5), 1)), false);
});

test('ray intersections, bounds, and interpolation return stable values', () => {
  const box = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1));
  assert.ok(new Ray(new Vector3(0, 0, 3), new Vector3(0, 0, -1))
    .intersectBox(box)?.equals(new Vector3(0, 0, 1)));
  assert.equal(box.intersectsSphere(new Sphere(new Vector3(2, 0, 0), 1)), true);
  assert.equal(clamp(4, 0, 3), 3);
  assert.equal(lerp(2, 8, 0.25), 3.5);
});
