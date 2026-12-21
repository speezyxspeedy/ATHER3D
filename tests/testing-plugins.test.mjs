import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Quaternion, Vector3 } from '../packages/math/dist/index.js';
import {
  assertGeometryValid,
  assertMatrixClose,
  assertQuaternionClose,
  assertVectorClose,
  createMockRenderer,
  createTestScene,
  measureSync,
} from '../packages/testing/dist/index.js';
import { PluginManager } from '../packages/plugins/dist/index.js';

test('testing fixtures and assertions validate math, geometry, mock renderer, and benchmarks', () => {
  assertVectorClose(new Vector3(1, 2, 3), new Vector3(1, 2, 3.000001));
  assertQuaternionClose(new Quaternion(), new Quaternion(0, 0, 0, 1));
  assertMatrixClose(new Matrix4(), new Matrix4());

  const { scene, camera, mesh } = createTestScene();
  assertGeometryValid(mesh.geometry);

  const renderer = createMockRenderer();
  const rt = renderer.createRenderTarget(64, 64);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  assert.equal(renderer.renderCalls.length, 1);

  const bench = measureSync('noop', () => {}, 10);
  assert.equal(bench.iterations, 10);
  assert.ok(bench.totalMs >= 0);

  renderer.dispose();
  assert.equal(rt.disposed, true);
});

test('PluginManager enforces semver, dependencies, hook lifecycle, error rollback, and reverse teardown', () => {
  const events = [];
  const manager = new PluginManager('0.2.0');

  assert.throws(
    () =>
      manager.register({
        id: 'future-plugin',
        name: 'Future',
        version: '1.0.0',
        minEngineVersion: '1.0.0',
        setup() {},
      }),
    /requires engine >= 1\.0\.0/,
  );

  assert.throws(
    () =>
      manager.register({
        id: 'child-plugin',
        name: 'Child',
        version: '1.0.0',
        dependencies: ['base-plugin'],
        setup() {},
      }),
    /missing dependency "base-plugin"/,
  );

  // Setup failure rolls back hooks
  assert.throws(() => {
    manager.register({
      id: 'broken-plugin',
      name: 'Broken',
      version: '1.0.0',
      setup(ctx) {
        ctx.registerHook('tick', () => 'should-be-rolled-back');
        throw new Error('setup failed');
      },
    });
  }, /setup failed/);
  assert.deepEqual(manager.emitHook('tick'), []);

  manager.register({
    id: 'base-plugin',
    name: 'Base',
    version: '1.0.0',
    setup(ctx) {
      events.push('setup:base');
      ctx.registerHook('greet', (name) => `hello ${String(name)}`);
    },
    teardown() {
      events.push('teardown:base');
    },
  });

  manager.register({
    id: 'child-plugin',
    name: 'Child',
    version: '1.0.0',
    dependencies: ['base-plugin'],
    setup() {
      events.push('setup:child');
    },
    teardown() {
      events.push('teardown:child');
    },
  });

  assert.deepEqual(manager.emitHook('greet', 'Aether'), ['hello Aether']);
  assert.throws(() => manager.unregister('base-plugin'), /depends on it/);

  manager.dispose();
  assert.deepEqual(events, ['setup:base', 'setup:child', 'teardown:child', 'teardown:base']);
});
