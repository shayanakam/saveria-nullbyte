/**
 * Saveria Nullbyte - Local Desktop Companion Server
 *
 * Coordinates:
 * - Static file serving for desktop web UI
 * - Bidirectional WebSocket relay between browser and Gemini Live / Mock Gemini
 * - SQLite persistent memory engine
 * - Integrity state engine with hysteresis
 * - Session rotation & cost guards
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config.ts';
import type { AppConfig } from './config.ts';
import { SimpleWebSocketServer, WsClientConnection } from './ws-server.ts';
import { MemoryEngine } from './memory.ts';
import { IntegrityEngine } from '../../../packages/shared/src/integrity.ts';
import { MockGeminiLiveRelay } from './mock-gemini.ts';
import { GeminiLiveRelay } from './gemini-live.ts';
import { buildSystemPrompt } from './persona.ts';
import type { PersonalityDials, ClientMessage, ServerMessage, SessionMetrics } from '../../../packages/shared/src/types.ts';

export class SaveriaServer {
  private config: AppConfig;
  private httpServer: http.Server;
  private wsServer: SimpleWebSocketServer | null = null;
  private memory: MemoryEngine;
  private integrity: IntegrityEngine;
  private personalityDials: PersonalityDials = {
    sass: 70,
    chaos: 40,
    warmth: 85,
    loreDropFrequency: 50,
    verbosity: 40
  };
  private metrics: SessionMetrics = {
    startTime: Date.now(),
    audioInputSeconds: 0,
    audioOutputSeconds: 0,
    totalTokensIn: 0,
    totalTokensOut: 0,
    estimatedCostUsd: 0,
    rotationCount: 0
  };

  constructor(config?: AppConfig) {
    this.config = config || loadConfig();
    this.memory = new MemoryEngine();
    this.integrity = new IntegrityEngine(85);

    this.httpServer = http.createServer((req, res) => {
      this.handleHttpRequest(req, res);
    });

    this.wsServer = new SimpleWebSocketServer(this.httpServer, '/ws');
    this.wsServer.on('connection', (client) => {
      this.handleClientConnection(client);
    });
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // CORS headers for local web client
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // Health API
    if (pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        status: 'ok',
        mockMode: this.config.mockMode,
        integrity: this.integrity.getState(),
        voice: this.config.voice,
        metrics: this.metrics
      }));
      return;
    }

    // Memories API
    if (pathname === '/api/memories') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(this.memory.listAll()));
      return;
    }

    // Static files from apps/web/public or apps/web
    let filePath = path.resolve('apps/web/public', pathname === '/' ? 'index.html' : pathname.slice(1));
    if (!fs.existsSync(filePath)) {
      filePath = path.resolve('apps/web', pathname === '/' ? 'index.html' : pathname.slice(1));
    }

    // Audition route
    if (pathname === '/audition') {
      filePath = path.resolve('apps/web/public/audition.html');
      if (!fs.existsSync(filePath)) {
        filePath = path.resolve('apps/web/audition.html');
      }
    }

    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mimeTypes: Record<string, string> = {
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.wav': 'audio/wav',
        '.mp4': 'video/mp4'
      };

      res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }

  private handleClientConnection(client: WsClientConnection): void {
    console.log('[SERVER] Desktop client connected via WebSocket.');

    // Inform client of connection state and initial parameters
    client.send(JSON.stringify({
      type: 'connection_state',
      state: this.config.mockMode ? 'mock' : 'connected'
    } as ServerMessage));

    client.send(JSON.stringify({
      type: 'integrity_update',
      state: this.integrity.getState()
    } as ServerMessage));

    client.send(JSON.stringify({
      type: 'metrics_update',
      metrics: this.metrics
    } as ServerMessage));

    // Active AI relay instance (Mock or Real Gemini Live)
    let mockRelay: MockGeminiLiveRelay | null = null;
    let liveRelay: GeminiLiveRelay | null = null;

    const systemPrompt = buildSystemPrompt(this.config.userName, this.personalityDials, this.integrity.getBand());

    if (this.config.mockMode) {
      mockRelay = new MockGeminiLiveRelay();

      mockRelay.on('tool_call', (name, args) => {
        this.processToolCall(name, args, client);
      });

      mockRelay.on('audio_chunk', (chunk) => {
        this.metrics.audioOutputSeconds += 0.1;
        this.updateCostMetrics();
        client.send(JSON.stringify({ type: 'audio_chunk', pcm24: chunk } as ServerMessage));
      });

      mockRelay.on('transcript_out', (text, isFinal) => {
        client.send(JSON.stringify({ type: 'transcript_out', text, isFinal } as ServerMessage));
      });
    } else {
      liveRelay = new GeminiLiveRelay(this.config, systemPrompt);

      liveRelay.on('tool_call', (name, args) => {
        this.processToolCall(name, args, client);
      });

      liveRelay.on('audio_chunk', (chunk) => {
        this.metrics.audioOutputSeconds += 0.1;
        this.updateCostMetrics();
        client.send(JSON.stringify({ type: 'audio_chunk', pcm24: chunk } as ServerMessage));
      });

      liveRelay.on('transcript_out', (text, isFinal) => {
        client.send(JSON.stringify({ type: 'transcript_out', text, isFinal } as ServerMessage));
      });

      liveRelay.on('interrupted', () => {
        client.send(JSON.stringify({ type: 'tool_call', name: 'set_emotion', args: { name: 'neutral', intensity: 0.5 } } as ServerMessage));
      });

      liveRelay.connect().catch((err) => {
        console.error('[SERVER] Failed connecting to Gemini Live API:', err);
        client.send(JSON.stringify({ type: 'error', message: 'Failed connecting to Gemini Live API. Falling back to Mock mode.', fatal: false } as ServerMessage));
      });
    }

    // Handle messages from client browser
    client.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw) as ClientMessage;

        if (msg.type === 'ping') {
          client.send(JSON.stringify({ type: 'pong', timestamp: msg.timestamp } as ServerMessage));
        } else if (msg.type === 'user_text') {
          console.log(`[USER TEXT] ${msg.text}`);
          client.send(JSON.stringify({ type: 'transcript_in', text: msg.text, isFinal: true } as ServerMessage));

          if (mockRelay) {
            await mockRelay.handleUserTurn(msg.text, this.integrity.getBand());
          } else if (liveRelay) {
            liveRelay.sendUserText(msg.text);
          }
        } else if (msg.type === 'audio_chunk') {
          this.metrics.audioInputSeconds += 0.05;
          this.updateCostMetrics();

          if (mockRelay) {
            // Mock mode reacts to audio simulation
          } else if (liveRelay) {
            liveRelay.sendAudioChunk(msg.pcm16);
          }
        } else if (msg.type === 'interrupt') {
          if (mockRelay) mockRelay.interrupt();
          // Gemini Live handles barge-in natively when new audio is sent
        } else if (msg.type === 'set_integrity_override') {
          if (msg.action === 'reboot') {
            this.integrity.reboot();
          } else if (msg.action === 'patch') {
            this.integrity.applyDelta(5, true);
          } else if (msg.action === 'glitch') {
            this.integrity.applyDelta(-5, true);
          } else if (msg.level !== undefined) {
            this.integrity.setLevel(msg.level);
          }
          client.send(JSON.stringify({ type: 'integrity_update', state: this.integrity.getState() } as ServerMessage));
        } else if (msg.type === 'set_dials') {
          this.personalityDials = { ...this.personalityDials, ...msg.dials };
        } else if (msg.type === 'memory_command') {
          if (msg.command === 'forget_that') {
            this.memory.deleteRecent();
          } else if (msg.command === 'forget_all') {
            this.memory.clearAll();
          }
          client.send(JSON.stringify({ type: 'transcript_out', text: `[Memory updated: ${msg.command}]`, isFinal: true } as ServerMessage));
        }
      } catch (err) {
        console.error('[SERVER] Error handling client message:', err);
      }
    });

    client.on('close', () => {
      console.log('[SERVER] Desktop client disconnected.');
      if (mockRelay) mockRelay.interrupt();
      if (liveRelay) liveRelay.close();
    });
  }

  private processToolCall(name: string, args: Record<string, unknown>, client: WsClientConnection): void {
    console.log(`[TOOL CALL] ${name}:`, args);

    if (name === 'set_integrity') {
      const delta = Number(args.delta) || 0;
      this.integrity.applyDelta(delta, false);
      client.send(JSON.stringify({ type: 'integrity_update', state: this.integrity.getState() } as ServerMessage));
    } else if (name === 'remember') {
      const note = String(args.note || '');
      const category = (args.category as any) || 'fact';
      this.memory.save(note, category);
    }

    // Broadcast tool call to client for avatar animation
    client.send(JSON.stringify({ type: 'tool_call', name, args } as ServerMessage));
  }

  private updateCostMetrics(): void {
    const totalAudioMin = (this.metrics.audioInputSeconds + this.metrics.audioOutputSeconds) / 60;
    this.metrics.estimatedCostUsd = Math.round(totalAudioMin * this.config.costPerAudioMin * 1000) / 1000;
  }

  public start(): Promise<void> {
    return new Promise((resolve) => {
      this.httpServer.listen(this.config.serverPort, this.config.host, () => {
        console.log(`\n=============================================================`);
        console.log(`       SAVERIA NULLBYTE SERVER STARTED`);
        console.log(`=============================================================`);
        console.log(`Mode:        ${this.config.mockMode ? 'MOCK MODE (Offline)' : 'LIVE GEMINI MODE'}`);
        console.log(`HTTP UI:     http://${this.config.host}:${this.config.serverPort}`);
        console.log(`WebSocket:   ws://${this.config.host}:${this.config.serverPort}/ws`);
        console.log(`Audition:    http://${this.config.host}:${this.config.serverPort}/audition`);
        console.log(`Integrity:   ${this.integrity.getLevel()}% [${this.integrity.getBand()}]`);
        console.log(`=============================================================\n`);
        resolve();
      });
    });
  }

  public stop(): Promise<void> {
    return new Promise((resolve) => {
      this.memory.close();
      this.httpServer.close(() => resolve());
    });
  }
}

// Direct execution
if (process.argv[1] && process.argv[1].endsWith('server.ts')) {
  const server = new SaveriaServer();
  server.start();
}
