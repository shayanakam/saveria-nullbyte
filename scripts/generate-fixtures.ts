/**
 * Saveria Nullbyte - Synthetic Audio Fixture Generator
 *
 * Generates standard RIFF/WAV audio files for testing without physical hardware:
 * - 16 kHz 16-bit Mono (Simulated Mic Input for Gemini Live)
 * - 24 kHz 16-bit Mono (Simulated Saveria Voice Output from Gemini Live)
 * - Silence fixture (for VAD cutoff and silence threshold testing)
 */

import fs from 'node:fs';
import path from 'node:path';

function createWavHeader(sampleRate: number, numChannels: number, bitsPerSample: number, dataByteLength: number): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  // RIFF chunk descriptor
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataByteLength, 4);
  header.write('WAVE', 8);

  // 'fmt ' sub-chunk
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
  header.writeUInt16LE(1, 20); // AudioFormat (1 = PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);

  // 'data' sub-chunk
  header.write('data', 36);
  header.writeUInt32LE(dataByteLength, 40);

  return header;
}

function generateToneWav(filePath: string, sampleRate: number, durationSeconds: number, baseFreq: number, modulate = false): void {
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const data = Buffer.alloc(totalSamples * 2);

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    // Envelope: smooth ramp in and ramp out
    const attack = Math.min(1.0, t * 10);
    const release = Math.min(1.0, (durationSeconds - t) * 5);
    const envelope = Math.max(0, attack * release);

    let freq = baseFreq;
    if (modulate) {
      freq = baseFreq + Math.sin(2 * Math.PI * 4 * t) * 40; // 4Hz vibrato
    }

    // Formant blend to mimic speech vowel harmonics
    const fundamental = Math.sin(2 * Math.PI * freq * t);
    const formant1 = 0.5 * Math.sin(2 * Math.PI * freq * 2.2 * t);
    const formant2 = 0.25 * Math.sin(2 * Math.PI * freq * 3.8 * t);
    const sampleVal = (fundamental + formant1 + formant2) / 1.75 * envelope;

    const clampedInt = Math.max(-32768, Math.min(32767, Math.floor(sampleVal * 28000)));
    data.writeInt16LE(clampedInt, i * 2);
  }

  const header = createWavHeader(sampleRate, 1, 16, data.length);
  const fullWav = Buffer.concat([header, data]);

  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, fullWav);
}

function generateSilenceWav(filePath: string, sampleRate: number, durationSeconds: number): void {
  const totalSamples = Math.floor(sampleRate * durationSeconds);
  const data = Buffer.alloc(totalSamples * 2); // all zeroes
  const header = createWavHeader(sampleRate, 1, 16, data.length);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, Buffer.concat([header, data]));
}

const fixturesDir = path.resolve('fixtures/audio');
console.log(`Generating synthetic audio fixtures in ${fixturesDir}...`);

// 1. Mock mic input: 16 kHz, 2 seconds, 220 Hz modulated
generateToneWav(path.join(fixturesDir, 'mock_mic_question.wav'), 16000, 2.0, 220, true);

// 2. Mock Sav reply (Stable): 24 kHz, 3 seconds, 440 Hz cheerful
generateToneWav(path.join(fixturesDir, 'mock_sav_reply_stable.wav'), 24000, 3.0, 440, true);

// 3. Mock Sav reply (Corrupted): 24 kHz, 2.5 seconds, 130 Hz low drone
generateToneWav(path.join(fixturesDir, 'mock_sav_reply_corrupt.wav'), 24000, 2.5, 130, false);

// 4. Silence fixture: 16 kHz, 1.5 seconds
generateSilenceWav(path.join(fixturesDir, 'silence.wav'), 16000, 1.5);

console.log('Audio fixtures created successfully:');
for (const file of fs.readdirSync(fixturesDir)) {
  const stat = fs.statSync(path.join(fixturesDir, file));
  console.log(` - ${file.padEnd(28)} (${(stat.size / 1024).toFixed(1)} KB)`);
}
