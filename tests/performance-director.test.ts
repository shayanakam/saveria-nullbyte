import test from 'node:test';
import assert from 'node:assert';
import { PerformanceDirector } from '../packages/rig/src/performance-director.ts';

test('PerformanceDirector - Initial state is bright_smile and stable', () => {
  const pd = new PerformanceDirector();
  const params = pd.update(0.016, 0); // silent frame
  assert.strictEqual(params.IntegrityLevel, 85);
  assert.strictEqual(params.MouthOpenY, 0);
  assert.strictEqual(pd.getActiveMouth(), 'mouth_smile');
});

test('PerformanceDirector - Lip-sync reacts to audio RMS and closes cleanly at silence', () => {
  const pd = new PerformanceDirector();

  // Simulate loud audio frame
  for (let i = 0; i < 5; i++) {
    pd.update(0.016, 0.4, 1200); // RMS 0.4, 1200 Hz
  }

  const speakingParams = pd.update(0.016, 0.4, 1200);
  assert.ok(speakingParams.MouthOpenY > 0.3);
  assert.strictEqual(pd.getActiveMouth(), 'mouth_A');

  // Silence frame (immediate release)
  for (let i = 0; i < 15; i++) {
    pd.update(0.016, 0, 0);
  }
  const silentParams = pd.update(0.016, 0, 0);
  assert.ok(silentParams.MouthOpenY < 0.05);
});

test('PerformanceDirector - Listening state induces attentive posture', () => {
  const pd = new PerformanceDirector();
  pd.setListening(true);
  const params = pd.update(0.016, 0);
  assert.strictEqual(params.MouthOpenY, 0);
  assert.ok(params.AngleZ > 0); // head tilt
});

test('PerformanceDirector - Corrupted state modifies motion dynamics', () => {
  const pd = new PerformanceDirector();
  pd.setIntegrityLevel(20); // Corrupted band
  const params = pd.update(0.016, 0);
  assert.ok(params.WireframeAmount > 0.4);
  assert.ok(params.PixelDissolve > 0.3);
});
