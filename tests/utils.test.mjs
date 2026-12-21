import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Deferred,
  MovingAverage,
  ObjectPool,
  RingBuffer,
  SeededRandom,
  assertCondition,
  withTimeout,
} from '../packages/utils/dist/index.js';

test('RingBuffer overwrites oldest items at capacity and supports FIFO shift', () => {
  const ring = new RingBuffer(3);
  assert.equal(ring.isEmpty, true);
  assert.equal(ring.push(1), undefined);
  assert.equal(ring.push(2), undefined);
  assert.equal(ring.push(3), undefined);
  assert.equal(ring.isFull, true);
  assert.equal(ring.push(4), 1);
  assert.deepEqual(ring.toArray(), [2, 3, 4]);
  assert.equal(ring.shift(), 2);
  assert.equal(ring.peek(), 3);
  assert.equal(ring.at(1), 4);
  ring.clear();
  assert.equal(ring.length, 0);
});

test('ObjectPool preallocates, resets on release, and rejects double-release', () => {
  const pool = new ObjectPool({
    create: () => ({ x: 0 }),
    reset: (item) => {
      item.x = 0;
    },
    initialSize: 2,
    maxSize: 3,
  });
  assert.equal(pool.availableCount, 2);
  const item = pool.acquire();
  item.x = 42;
  assert.equal(pool.activeCount, 1);
  pool.release(item);
  assert.equal(item.x, 0);
  assert.equal(pool.availableCount, 2);
  assert.throws(() => pool.release(item), /not currently active/);
});

test('SeededRandom produces deterministic sequences', () => {
  const a = new SeededRandom(12345);
  const b = new SeededRandom(12345);
  const seqA = [a.next(), a.range(10, 20), a.int(0, 100), a.pick(['x', 'y', 'z'])];
  const seqB = [b.next(), b.range(10, 20), b.int(0, 100), b.pick(['x', 'y', 'z'])];
  assert.deepEqual(seqA, seqB);
});

test('Deferred, withTimeout, MovingAverage, and assertCondition behave as expected', async () => {
  const d = new Deferred();
  d.resolve('ok');
  assert.equal(d.isSettled, true);
  assert.equal(await withTimeout(d.promise, 100), 'ok');
  await assert.rejects(withTimeout(new Promise(() => {}), 5, 'Timed out'), /Timed out/);

  const avg = new MovingAverage(2);
  assert.equal(avg.push(10), 10);
  assert.equal(avg.push(20), 15);
  assert.equal(avg.push(30), 25);
  assertCondition(avg.count === 2, 'Expected window size 2');
  assert.throws(() => assertCondition(false, 'boom'), /boom/);
});
