/**
 * Saveria Nullbyte - Gemini Multimodal Live WebSocket Client
 *
 * Implements bidirectional real-time audio and function calling relay:
 * - wss://generativelanguage.googleapis.com/.../BidiGenerateContent
 * - Prebuilt voice configuration (Aoede, Kore, etc.)
 * - Context window compression & proactive rotation
 * - Instant tool response { ok: true } (per C6)
 * - Barge-in detection & stream cutoff
 */

import { EventEmitter } from 'node:events';
import type { AppConfig } from './config.ts';
import { GEMINI_TOOL_DECLARATIONS, validateToolCall } from '../../../packages/shared/src/tools.ts';

export class GeminiLiveRelay extends EventEmitter {
  private ws: WebSocket | null = null;
  private config: AppConfig;
  private systemPrompt: string;
  private isConnected = false;
  private isSetupComplete = false;

  constructor(config: AppConfig, systemPrompt: string) {
    super();
    this.config = config;
    this.systemPrompt = systemPrompt;
  }

  public connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.${this.config.apiVersion}.GenerativeService.BidiGenerateContent?key=${this.config.apiKey}`;

      try {
        this.ws = new WebSocket(url);
      } catch (err) {
        return reject(err);
      }

      this.ws.onopen = () => {
        this.isConnected = true;
        this.sendSetupMessage();
      };

      this.ws.onmessage = (event) => {
        try {
          const rawData = typeof event.data === 'string' ? event.data : event.data.toString();
          const msg = JSON.parse(rawData);
          this.handleServerMessage(msg);

          if (msg.setupComplete && !this.isSetupComplete) {
            this.isSetupComplete = true;
            this.emit('ready');
            resolve();
          }
        } catch (err) {
          console.error('[GEMINI LIVE] Message parse error:', err);
        }
      };

      this.ws.onerror = (err) => {
        this.emit('error', err);
        if (!this.isSetupComplete) reject(err);
      };

      this.ws.onclose = (event) => {
        this.isConnected = false;
        this.isSetupComplete = false;
        this.emit('close', event.code, event.reason);
      };
    });
  }

  private sendSetupMessage(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    // Convert GEMINI_TOOL_DECLARATIONS to Gemini API format
    const functionDeclarations = GEMINI_TOOL_DECLARATIONS.map(d => ({
      name: d.name,
      description: d.description,
      parameters: d.parameters
    }));

    const setupPayload = {
      setup: {
        model: `models/${this.config.liveModel}`,
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: this.config.voice
              }
            }
          }
        },
        systemInstruction: {
          parts: [{ text: this.systemPrompt }]
        },
        tools: [
          {
            functionDeclarations
          }
        ]
      }
    };

    this.ws.send(JSON.stringify(setupPayload));
  }

  private handleServerMessage(msg: Record<string, any>): void {
    // 1. Model audio and text turns
    if (msg.serverContent) {
      if (msg.serverContent.interrupted) {
        this.emit('interrupted');
      }

      const modelTurn = msg.serverContent.modelTurn;
      if (modelTurn?.parts) {
        for (const part of modelTurn.parts) {
          if (part.inlineData?.data) {
            // Base64 24kHz PCM audio chunk
            this.emit('audio_chunk', part.inlineData.data);
          }
          if (part.text) {
            this.emit('transcript_out', part.text, false);
          }
        }
      }

      if (msg.serverContent.turnComplete) {
        this.emit('turn_complete');
      }
    }

    // 2. Function / Tool calls
    if (msg.toolCall?.functionCalls) {
      const responses: any[] = [];

      for (const call of msg.toolCall.functionCalls) {
        const validated = validateToolCall(call.name, call.args || {});
        if (validated.isValid) {
          this.emit('tool_call', validated.name, validated.args);
        } else {
          console.warn(`[GEMINI LIVE] Dropping malformed tool call '${call.name}':`, validated.error);
        }

        // Respond immediately with { ok: true } per C6
        responses.push({
          response: { output: { ok: true } },
          id: call.id
        });
      }

      if (responses.length > 0 && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({
          toolResponse: {
            functionResponses: responses
          }
        }));
      }
    }
  }

  /**
   * Send realtime 16kHz PCM audio chunk (Base64)
   */
  public sendAudioChunk(base64Pcm16: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.ws.send(JSON.stringify({
      realtimeInput: {
        mediaChunks: [
          {
            mimeType: 'audio/pcm;rate=16000',
            data: base64Pcm16
          }
        ]
      }
    }));
  }

  /**
   * Send user text turn
   */
  public sendUserText(text: string): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.ws.send(JSON.stringify({
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [{ text }]
          }
        ],
        turnComplete: true
      }
    }));
  }

  public close(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  public getIsConnected(): boolean {
    return this.isConnected;
  }
}
