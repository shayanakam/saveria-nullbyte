import test from 'node:test';
import assert from 'node:assert';
import { MockGeminiLiveRelay } from '../apps/server/src/mock-gemini.ts';

test('MockGeminiLiveRelay - Handles turn and emits tools + transcript + audio', async () => {
  const relay = new MockGeminiLiveRelay();
  const toolsCalled: string[] = [];
  let transcriptReceived = '';
  let audioChunksCount = 0;

  relay.on('tool_call', (name) => {
    toolsCalled.push(name);
  });

  relay.on('transcript_out', (text) => {
    transcriptReceived = text;
  });

  relay.on('audio_chunk', () => {
    audioChunksCount++;
  });

  await relay.handleUserTurn('Hey Sav, are you awake?');

  assert.ok(toolsCalled.includes('set_emotion'));
  assert.ok(toolsCalled.includes('set_gesture'));
  assert.ok(transcriptReceived.length > 0);

  // Wait a short slice for audio streaming
  await new Promise(r => setTimeout(r, 250));
  assert.ok(audioChunksCount > 0);

  // Test barge-in interrupt
  relay.interrupt();
  assert.strictEqual(relay.getIsSpeaking(), false);
});
