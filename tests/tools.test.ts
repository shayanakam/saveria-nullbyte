import test from 'node:test';
import assert from 'node:assert';
import { GEMINI_TOOL_DECLARATIONS, validateToolCall } from '../packages/shared/src/tools.ts';

test('GEMINI_TOOL_DECLARATIONS - Contains all required tools', () => {
  const toolNames = GEMINI_TOOL_DECLARATIONS.map(t => t.name);
  assert.ok(toolNames.includes('set_emotion'));
  assert.ok(toolNames.includes('set_gesture'));
  assert.ok(toolNames.includes('set_gaze'));
  assert.ok(toolNames.includes('set_integrity'));
  assert.ok(toolNames.includes('glitch_burst'));
  assert.ok(toolNames.includes('remember'));
  assert.ok(toolNames.includes('recall'));
});

test('validateToolCall - Validates set_emotion and defaults intensity', () => {
  const result = validateToolCall('set_emotion', { name: 'bright_smile' });
  assert.strictEqual(result.isValid, true);
  assert.strictEqual(result.args.intensity, 1.0);
});

test('validateToolCall - Clamps set_integrity bounds to [-10, 10]', () => {
  const resOver = validateToolCall('set_integrity', { delta: 45, reason: 'Test' });
  assert.strictEqual(resOver.isValid, true);
  assert.strictEqual(resOver.args.delta, 10);

  const resUnder = validateToolCall('set_integrity', { delta: -99, reason: 'Test' });
  assert.strictEqual(resUnder.isValid, true);
  assert.strictEqual(resUnder.args.delta, -10);
});

test('validateToolCall - Rejects missing required parameters', () => {
  const result = validateToolCall('set_integrity', { delta: 5 }); // missing reason
  assert.strictEqual(result.isValid, false);
  assert.ok(result.error?.includes('Missing required parameter'));
});

test('validateToolCall - Rejects unknown tool name', () => {
  const result = validateToolCall('hack_the_matrix', {});
  assert.strictEqual(result.isValid, false);
  assert.ok(result.error?.includes('Unknown tool name'));
});
