import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from '../packages/math/dist/index.js';
import { SceneNode } from '../packages/scene/dist/index.js';
import { PhysicsWorld, RigidBody, SphereCollider } from '../packages/gameplay/dist/index.js';
import {
  ActionNode,
  BehaviorTree,
  ConditionNode,
  Inverter,
  Selector,
  Sequence,
  StateMachine,
  UtilitySelector,
} from '../packages/ai/dist/index.js';
import { parseObj, parseStl } from '../packages/loaders/dist/index.js';

test('PhysicsWorld delegates step, raycast, and dispose to a custom PhysicsBackend adapter', () => {
  const events = [];
  const backend = {
    name: 'mock-rapier',
    addBody(body) {
      events.push(`add:${body.node.name}`);
    },
    removeBody(body) {
      events.push(`remove:${body.node.name}`);
    },
    step(dt, bodies) {
      events.push(`step:${dt.toFixed(4)}:${bodies.length}`);
      return { contactCount: 1, broadphasePairCount: 2 };
    },
    raycast(_origin, _dir, _maxDist, bodies) {
      const body = bodies[0];
      return body
        ? { body, point: new Vector3(0, 1, 0), normal: new Vector3(0, 1, 0), distance: 2 }
        : null;
    },
    dispose() {
      events.push('dispose');
    },
  };

  const world = new PhysicsWorld({ backend, fixedDeltaSeconds: 1 / 60 });
  assert.equal(world.backendName, 'mock-rapier');
  const node = new SceneNode();
  node.name = 'Ball';
  const body = new RigidBody(node, new SphereCollider(0.5));
  world.addBody(body);
  assert.equal(world.step(), 1);
  assert.equal(world.broadphasePairCount, 2);
  const hit = world.raycast(new Vector3(0, 3, 0), new Vector3(0, -1, 0));
  assert.equal(hit?.distance, 2);
  world.removeBody(body);
  world.dispose();
  assert.deepEqual(events, ['add:Ball', 'step:0.0167:1', 'remove:Ball', 'dispose']);
});

test('BehaviorTree, StateMachine, and UtilitySelector execute deterministically', () => {
  const ctx = { hasTarget: false, attacked: false, energy: 0.8 };
  const tree = new BehaviorTree(
    new Selector([
      new Sequence([
        new ConditionNode((c) => c.hasTarget),
        new ActionNode((c) => {
          c.attacked = true;
          return 'success';
        }),
      ]),
      new Inverter(new ConditionNode((c) => c.hasTarget)),
    ]),
  );

  assert.equal(tree.tick(ctx), 'success');
  assert.equal(ctx.attacked, false);

  ctx.hasTarget = true;
  assert.equal(tree.tick(ctx), 'success');
  assert.equal(ctx.attacked, true);

  const log = [];
  const fsm = new StateMachine();
  fsm
    .addState('idle', {
      onEnter: () => log.push('enter:idle'),
      onUpdate: () => log.push('update:idle'),
      onExit: () => log.push('exit:idle'),
    })
    .addState('chase', {
      onEnter: () => log.push('enter:chase'),
    });
  fsm.transitionTo('idle', ctx);
  fsm.update(ctx, 0.1);
  fsm.transitionTo('chase', ctx);
  assert.deepEqual(log, ['enter:idle', 'update:idle', 'exit:idle', 'enter:chase']);

  const utility = new UtilitySelector([
    { id: 'rest', score: (c) => 1 - c.energy },
    { id: 'patrol', score: (c) => c.energy },
  ]);
  assert.equal(utility.select(ctx)?.id, 'patrol');
});

test('parseObj and parseStl (ASCII & Binary) parse valid meshes and reject malformed inputs', () => {
  const objMesh = parseObj(`
    o QuadObj
    v 0 0 0
    v 1 0 0
    v 1 1 0
    v 0 1 0
    vt 0 0
    vt 1 0
    vt 1 1
    vt 0 1
    f 1/1 2/2 3/3 4/4
  `);
  assert.equal(objMesh.name, 'QuadObj');
  assert.equal(objMesh.geometry.getAttribute('position')?.count, 6);
  assert.ok(objMesh.geometry.getAttribute('normal'));
  assert.ok(objMesh.geometry.getAttribute('uv'));

  const asciiStlMesh = parseStl(`solid tri
    facet normal 0 0 1
      outer loop
        vertex 0 0 0
        vertex 1 0 0
        vertex 0 1 0
      endloop
    endfacet
  endsolid tri`);
  assert.equal(asciiStlMesh.geometry.getAttribute('position')?.count, 3);

  // 1-triangle binary STL (84 + 50 = 134 bytes)
  const bin = new ArrayBuffer(134);
  const view = new DataView(bin);
  view.setUint32(80, 1, true);
  view.setFloat32(84 + 8, 1, true); // normal z = 1
  view.setFloat32(84 + 24, 1, true); // v2 x = 1
  view.setFloat32(84 + 40, 1, true); // v3 y = 1
  const binStlMesh = parseStl(bin);
  assert.equal(binStlMesh.geometry.getAttribute('position')?.count, 3);

  assert.throws(() => parseObj('v 0 0 0\n'), /no triangle faces/);
  assert.throws(() => parseStl(new Uint8Array(10)), /Invalid STL data/);
});
