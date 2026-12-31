/**
 * Saveria Nullbyte - Shared Domain Types and Enums
 */

export type IntegrityBand = 'STABLE' | 'UNSTABLE' | 'CORRUPTED' | 'BSOD';

export interface IntegrityState {
  level: number; // 0 to 100
  band: IntegrityBand;
  lastUpdated: number;
  regenRatePerMin: number;
}

export type MouthViseme =
  | 'closed'
  | 'smile'
  | 'A'
  | 'I'
  | 'U'
  | 'E'
  | 'O'
  | 'laugh'
  | 'ERR';

export type HandPose =
  | 'rest'
  | 'wave'
  | 'point'
  | 'shrug'
  | 'fist'
  | 'hands_on_cheeks'
  | 'clasped';

export type EyeLidState = 'open' | 'halfblink' | 'closed';

export type GazeTarget = 'user' | 'away' | 'up' | 'down' | 'left' | 'right';

export type GlitchKind =
  | 'rgb_split'
  | 'pixel_dissolve'
  | 'stutter'
  | 'wireframe'
  | 'checker_patch'
  | 'bsod';

export type EmotionType =
  | 'neutral'
  | 'bright_smile'
  | 'happy'
  | 'sassy'
  | 'gentle_concern'
  | 'anxious_twitch'
  | 'frantic'
  | 'deadpan'
  | 'eerie_calm'
  | 'wireframe_flicker'
  | 'relieved_gasp';

export interface AvatarParameters {
  // Head & Body Angles (-30 to 30, or -15 to 15)
  AngleX: number;
  AngleY: number;
  AngleZ: number;
  BodyAngleX: number;
  BodyAngleZ: number;

  // Eyes & Gaze
  EyeOpenL: number;
  EyeOpenR: number;
  EyeBallX: number;
  EyeBallY: number;
  BrowLY: number;
  BrowLAngle: number;
  BrowRY: number;
  BrowRAngle: number;

  // Mouth & Expressions
  MouthOpenY: number;
  MouthForm: number; // -1 to 1
  Breath: number; // 0 to 1
  CheekBlush: number; // 0 to 1
  ArmL: number;
  ArmR: number;

  // Custom Saveria Parameters
  IntegrityLevel: number; // 0 to 100
  GlitchAmount: number; // 0 to 1
  SpinSpeed: number; // 0 to 5
  PixelDissolve: number; // 0 to 1
  EyeSwap: number; // 0 or 1
  WireframeAmount: number; // 0 to 1
}

export interface PersonalityDials {
  sass: number; // 0 to 100
  chaos: number; // 0 to 100
  warmth: number; // 0 to 100
  loreDropFrequency: number; // 0 to 100
  verbosity: number; // 0 to 100
}

export interface MemoryEntry {
  id: string;
  category: 'preference' | 'joke' | 'fact' | 'summary' | 'lore';
  content: string;
  timestamp: number;
  pinned: boolean;
}

export interface SessionMetrics {
  startTime: number;
  audioInputSeconds: number;
  audioOutputSeconds: number;
  totalTokensIn: number;
  totalTokensOut: number;
  estimatedCostUsd: number;
  rotationCount: number;
}

// Client <-> Server WebSocket Protocol Messages
export type ClientMessage =
  | { type: 'audio_chunk'; pcm16: string } // Base64 16kHz PCM
  | { type: 'user_text'; text: string }
  | { type: 'set_integrity_override'; level?: number; delta?: number; action?: 'patch' | 'glitch' | 'reboot' }
  | { type: 'set_dials'; dials: Partial<PersonalityDials> }
  | { type: 'interrupt' }
  | { type: 'memory_command'; command: 'forget_that' | 'forget_all' | 'list' }
  | { type: 'ping'; timestamp: number };

export type ServerMessage =
  | { type: 'audio_chunk'; pcm24: string } // Base64 24kHz PCM
  | { type: 'transcript_in'; text: string; isFinal: boolean }
  | { type: 'transcript_out'; text: string; isFinal: boolean }
  | { type: 'tool_call'; name: string; args: Record<string, unknown> }
  | { type: 'integrity_update'; state: IntegrityState }
  | { type: 'metrics_update'; metrics: SessionMetrics }
  | { type: 'connection_state'; state: 'connected' | 'reconnecting' | 'paused' | 'disconnected' | 'mock' }
  | { type: 'latency_log'; ms: number; turnId: string }
  | { type: 'pong'; timestamp: number }
  | { type: 'error'; message: string; fatal: boolean };
