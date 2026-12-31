import test from 'node:test';
import assert from 'node:assert';
import { IntegrityEngine } from '../packages/shared/src/integrity.ts';

test('IntegrityEngine - Initial state and default level', () => {
  const engine = new IntegrityEngine(85);
  const state = engine.getState();
  assert.strictEqual(state.level, 85);
  assert.strictEqual(state.band, 'STABLE');
});

test('IntegrityEngine - State bands and threshold hysteresis', () => {
  const engine = new IntegrityEngine(70);
  assert.strictEqual(engine.getBand(), 'STABLE');

  // Decreasing below 67 margin triggers UNSTABLE
  engine.applyDelta(-10, true); // level = 60
  assert.strictEqual(engine.getLevel(), 60);
  assert.strictEqual(engine.getBand(), 'UNSTABLE');

  // Decreasing to 25 triggers CORRUPTED
  engine.applyDelta(-35, true); // level = 25
  assert.strictEqual(engine.getLevel(), 25);
  assert.strictEqual(engine.getBand(), 'CORRUPTED');

  // Increasing from 25: must cross 34 + margin (35.5) to become UNSTABLE
  engine.applyDelta(10, true); // level = 35 -> still CORRUPTED due to hysteresis margin
  assert.strictEqual(engine.getBand(), 'CORRUPTED');

  engine.applyDelta(5, true); // level = 40 -> crossed margin, now UNSTABLE
  assert.strictEqual(engine.getBand(), 'UNSTABLE');
});

test('IntegrityEngine - Clamping and BSOD at 0', () => {
  const engine = new IntegrityEngine(10);
  engine.applyDelta(-20, true);
  assert.strictEqual(engine.getLevel(), 0);
  assert.strictEqual(engine.getBand(), 'BSOD');
});

test('IntegrityEngine - Manual Reboot restores to 100 STABLE', () => {
  const engine = new IntegrityEngine(0);
  assert.strictEqual(engine.getBand(), 'BSOD');
  const rebooted = engine.reboot();
  assert.strictEqual(rebooted.level, 100);
  assert.strictEqual(rebooted.band, 'STABLE');
});

test('IntegrityEngine - AI tool calls are bounded to [-10, 10]', () => {
  const engine = new IntegrityEngine(50);
  engine.applyDelta(50, false); // AI attempts +50
  assert.strictEqual(engine.getLevel(), 60); // Clamped to +10 max
});
