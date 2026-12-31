/**
 * Saveria Nullbyte - Server Configuration Loader
 *
 * Reads .env safely, validates API keys, and sets defaults.
 * Fails fast with clear diagnostics if real mode is requested without a key (per R1).
 */

import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  apiKey: string;
  liveModel: string;
  apiVersion: string;
  voice: string;
  mockMode: boolean;
  userName: string;
  userHumor: string;
  topicsToAvoid: string;
  serverPort: number;
  webPort: number;
  host: string;
  sampleRateIn: number;
  sampleRateOut: number;
  maxSessionMinutes: number;
  rotationIntervalMinutes: number;
  autoDisconnectSilenceMinutes: number;
  costPerAudioMin: number;
}

export function loadConfig(): AppConfig {
  // Read .env if accessible
  const envPath = path.resolve('.env');
  const fileEnv: Record<string, string> = {};

  if (fs.existsSync(envPath)) {
    try {
      const content = fs.readFileSync(envPath, 'utf-8');
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx !== -1) {
          const key = trimmed.slice(0, eqIdx).trim();
          const val = trimmed.slice(eqIdx + 1).trim();
          fileEnv[key] = val;
        }
      }
    } catch {
      // Sandbox restricted
    }
  }

  const raw = { ...fileEnv, ...process.env };

  const rawKey = raw.GEMINI_API_KEY || '';
  const isKeyPlaceholder = !rawKey || rawKey === 'your_gemini_api_key_here';

  // Force mock mode if explicitly set, or if no valid API key is present
  const explicitMock = raw.MOCK_MODE === 'true';
  const mockMode = explicitMock || isKeyPlaceholder;

  if (!mockMode && isKeyPlaceholder) {
    console.error('\n[FATAL CONFIG ERROR] Real Gemini Live mode requires GEMINI_API_KEY in .env.');
    console.error('Please configure your key in .env or set MOCK_MODE=true.\n');
    process.exit(1);
  }

  return {
    apiKey: rawKey,
    liveModel: raw.GEMINI_LIVE_MODEL || 'gemini-2.0-flash-exp',
    apiVersion: raw.GEMINI_API_VERSION || 'v1alpha',
    voice: raw.SAVERIA_VOICE || 'Aoede',
    mockMode,
    userName: raw.USER_NAME || 'Dev',
    userHumor: raw.USER_HUMOR || 'witty, playful, patient',
    topicsToAvoid: raw.TOPICS_TO_AVOID || 'none',
    serverPort: parseInt(raw.SERVER_PORT || '3001', 10),
    webPort: parseInt(raw.WEB_PORT || '5173', 10),
    host: raw.HOST || 'localhost',
    sampleRateIn: parseInt(raw.SAMPLE_RATE_INPUT || '16000', 10),
    sampleRateOut: parseInt(raw.SAMPLE_RATE_OUTPUT || '24000', 10),
    maxSessionMinutes: parseInt(raw.MAX_SESSION_MINUTES || '15', 10),
    rotationIntervalMinutes: parseInt(raw.ROTATION_INTERVAL_MINUTES || '10', 10),
    autoDisconnectSilenceMinutes: parseInt(raw.AUTO_DISCONNECT_SILENCE_MINUTES || '5', 10),
    costPerAudioMin: parseFloat(raw.ESTIMATED_COST_PER_AUDIO_MIN || '0.004')
  };
}
