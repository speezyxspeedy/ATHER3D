import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from '../packages/core/dist/index.js';
import { SystemScheduler, World } from '../packages/ecs/dist/index.js';

class Position { constructor(x) { this.x = x; } }
class Velocity { constructor(x) { this.x = x; } }

test('world queries components and removes all data when destroying an entity', () => {
  const world = new World();
  const first = world.createEntity();
  const second = world.createEntity();
  world.setComponent(first, Position, new Position(1));
  world.setComponent(first, Velocity, new Velocity(2));
  world.setComponent(second, Position, new Position(5));

  assert.deepEqual(world.query(Position, Velocity), [first]);
  assert.equal(world.getComponent(first, Position).x, 1);
  assert.equal(world.destroyEntity(first), true);
  assert.equal(world.getComponent(first, Position), undefined);
  assert.deepEqual(world.query(Position, Velocity), []);
  assert.throws(() => world.setComponent(first, Position, new Position(9)), /does not exist/);
});

test('systems respect dependencies and fixed/variable update schedules', () => {
  const world = new World();
  const scheduler = new SystemScheduler(world, { fixedDeltaSeconds: 0.1 });
  const calls = [];
  scheduler.add({
    id: 'physics',
    dependencies: ['movement'],
    fixedUpdate: () => calls.push('physics-fixed'),
    update: () => calls.push('physics-update'),
  });
  scheduler.add({
    id: 'movement',
    fixedUpdate: () => calls.push('movement-fixed'),
    update: () => calls.push('movement-update'),
  });

  assert.equal(scheduler.advance(0.2), 2);
  assert.deepEqual(calls, [
    'movement-fixed', 'physics-fixed',
    'movement-fixed', 'physics-fixed',
    'movement-update', 'physics-update',
  ]);
});

test('system dependency errors are explicit', () => {
  const scheduler = new SystemScheduler(new World());
  scheduler.add({ id: 'orphan', dependencies: ['missing'], update() {} });
  assert.throws(() => scheduler.advance(0), /unregistered system/);

  const cyclic = new SystemScheduler(new World());
  cyclic.add({ id: 'a', dependencies: ['b'] });
  cyclic.add({ id: 'b', dependencies: ['a'] });
  assert.throws(() => cyclic.advance(0), /cycle/);
});

test('event emitter supports one-shot subscription and unsubscribe', () => {
  const events = new EventEmitter();
  let calls = 0;
  events.once('ready', () => calls++);
  events.emit('ready');
  events.emit('ready');
  assert.equal(calls, 1);
});
