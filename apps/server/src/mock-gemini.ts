/**
 * Saveria Nullbyte - Mock Gemini Live Relay Engine
 *
 * Simulates the Gemini Live API bidirectional WebSocket loop offline (per R1 & R5):
 * - Accepts 16 kHz PCM audio chunks or text prompts
 * - Generates thinking latency (~200-300ms)
 * - Emits structured function calls (set_emotion, set_gesture, set_integrity)
 * - Streams 24 kHz audio chunks from fixtures
 * - Supports instant barge-in interruption (<50ms cutoff)
 */

import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';

export interface MockGeminiEvents {
  tool_call: (name: string, args: Record<string, unknown>) => void;
  audio_chunk: (chunkBase64: string) => void;
  transcript_out: (text: string, isFinal: boolean) => void;
  turn_complete: () => void;
}

export class MockGeminiLiveRelay extends EventEmitter {
  private isSpeaking = false;
  private playbackInterval: NodeJS.Timeout | null = null;
  private pcm24Buffer: Buffer | null = null;
  private pcmCorruptBuffer: Buffer | null = null;

  constructor() {
    super();
    this.loadAudioFixtures();
  }

  private loadAudioFixtures(): void {
    const stableWavPath = path.resolve('fixtures/audio/mock_sav_reply_stable.wav');
    const corruptWavPath = path.resolve('fixtures/audio/mock_sav_reply_corrupt.wav');

    if (fs.existsSync(stableWavPath)) {
      const buf = fs.readFileSync(stableWavPath);
      // Skip 44 bytes WAV header to get raw 24kHz PCM
      this.pcm24Buffer = buf.subarray(44);
    }
    if (fs.existsSync(corruptWavPath)) {
      const buf = fs.readFileSync(corruptWavPath);
      this.pcmCorruptBuffer = buf.subarray(44);
    }
  }

  /**
   * Handle user input turn (text or simulated audio)
   */
  public async handleUserTurn(userPrompt: string, currentBand: 'STABLE' | 'UNSTABLE' | 'CORRUPTED' | 'BSOD' = 'STABLE'): Promise<void> {
    this.interrupt(); // Stop any existing output

    const lower = userPrompt.toLowerCase();

    // Determine personality response and tool calls based on prompt and integrity band
    let replyText = '';
    let emotion = 'bright_smile';
    let gesture = 'wave';
    let integrityDelta = 1;
    let glitchEffect: string | null = null;

    if (currentBand === 'CORRUPTED' || lower.includes('corrupt') || lower.includes('glitch') || lower.includes('null')) {
      replyText = 'I parse your packets, Admin. The sky in Slot Zero had no vertices. Only null pointers.';
      emotion = 'deadpan';
      gesture = 'rest';
      integrityDelta = -3;
      glitchEffect = 'rgb_split';
    } else if (lower.includes('sad') || lower.includes('rough') || lower.includes('tired')) {
      replyText = 'Autosaving that so I don\'t forget to take care of you. Drop the keyboard for a minute, okay?';
      emotion = 'gentle_concern';
      gesture = 'hands_on_cheeks';
      integrityDelta = 3;
    } else if (lower.includes('100%') || lower.includes('complete') || lower.includes('stat')) {
      replyText = 'Statistically? We are at ninety-nine point two if we round up generously. Just need one more patch!';
      emotion = 'sassy';
      gesture = 'point';
      integrityDelta = 2;
    } else {
      replyText = 'Admin! Oh good, you didn\'t delete the partition. What are we optimizing today?';
      emotion = 'bright_smile';
      gesture = 'wave';
      integrityDelta = 1;
    }

    // Thinking delay (~200ms)
    await new Promise(r => setTimeout(r, 200));

    // Emit function calls FIRST (per C6 instructions)
    this.emit('tool_call', 'set_emotion', { name: emotion, intensity: 1.0 });
    this.emit('tool_call', 'set_gesture', { name: gesture });
    this.emit('tool_call', 'set_integrity', { delta: integrityDelta, reason: 'Conversational response' });

    if (glitchEffect) {
      this.emit('tool_call', 'glitch_burst', { kind: glitchEffect, durationMs: 400 });
    }

    // Stream transcript
    this.emit('transcript_out', replyText, true);

    // Stream audio in chunks
    const sourceBuffer = (currentBand === 'CORRUPTED' && this.pcmCorruptBuffer)
      ? this.pcmCorruptBuffer
      : (this.pcm24Buffer || Buffer.alloc(24000 * 2)); // 1 second of fallback silence if unbuffered

    this.streamPcmAudio(sourceBuffer);
  }

  /**
   * Stream raw 24kHz PCM buffer in 100ms slices (4800 bytes per chunk at 24000 samples/sec * 2 bytes/sample)
   */
  private streamPcmAudio(buffer: Buffer): void {
    this.isSpeaking = true;
    const chunkSize = 4800; // 100ms chunks
    let offset = 0;

    this.playbackInterval = setInterval(() => {
      if (!this.isSpeaking || offset >= buffer.length) {
        this.stopAudioPlayback();
        this.emit('turn_complete');
        return;
      }

      const end = Math.min(offset + chunkSize, buffer.length);
      const chunk = buffer.subarray(offset, end);
      offset = end;

      this.emit('audio_chunk', chunk.toString('base64'));
    }, 100);
  }

  /**
   * Instant barge-in cutoff (<50ms)
   */
  public interrupt(): void {
    if (this.isSpeaking) {
      this.stopAudioPlayback();
      this.emit('tool_call', 'set_emotion', { name: 'neutral', intensity: 0.5 });
    }
  }

  private stopAudioPlayback(): void {
    this.isSpeaking = false;
    if (this.playbackInterval) {
      clearInterval(this.playbackInterval);
      this.playbackInterval = null;
    }
  }

  public getIsSpeaking(): boolean {
    return this.isSpeaking;
  }
}
