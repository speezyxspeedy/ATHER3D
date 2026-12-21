import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_WATER_RIPPLES,
  WaterRippleSystem,
  WaveSimulation2D,
  createStylizedWaterConfig,
} from '../dist/index.js';

test('WaterRippleSystem caps buffer at MAX_WATER_RIPPLES and evaluates rings', () => {
  const sys = new WaterRippleSystem({ speed: 2.0, width: 0.4, rings: 1, decay: 0.5, strength: 2.0 });
  for (let i = 0; i < MAX_WATER_RIPPLES + 3; i++) {
    sys.addRipple(i, 0, i * 0.1);
  }
  assert.equal(sys.getRipples().length, MAX_WATER_RIPPLES);
  sys.clear();
  sys.addRipple(0, 0, 0);
  const val = sys.evaluateAt(2.0, 0, 1.0);
  assert.ok(val > 0.5, `Expected positive ripple intensity at expanding ring, got ${val}`);
  const packed = sys.packUniforms();
  assert.equal(packed.count, 1);
  assert.equal(packed.centers[0], 0);
});

test('WaveSimulation2D propagates impulses and damps over time', () => {
  const sim = new WaveSimulation2D({ resolution: 32, speed: 0.25, damping: 0.98 });
  sim.inject(0.5, 0.5, 0.8, 0.1);
  const center0 = sim.sampleHeight(0.5, 0.5);
  assert.ok(center0 > 0.4);
  sim.step(8);
  const ring = Math.abs(sim.sampleHeight(0.6, 0.5));
  assert.ok(ring > 0.001, `Expected wave propagation to nearby sample, got ${ring}`);
});

test('createStylizedWaterConfig merges presets and overrides', () => {
  const cfg = createStylizedWaterConfig('tropical_reef', { opacity: 0.95 });
  assert.equal(cfg.opacity, 0.95);
  assert.ok(cfg.causticIntensity > 0.5);
});
