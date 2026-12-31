/**
 * Saveria Nullbyte - Zero-Dependency RFC 6455 WebSocket Server
 *
 * Implements pure Node standard library WebSocket server using node:http and node:crypto.
 * Eliminates external npm dependency issues and operates flawlessly in sandboxed environments.
 */

import http from 'node:http';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import stream from 'node:stream';

export class WsClientConnection extends EventEmitter {
  public socket: stream.Duplex;
  private buffer = Buffer.alloc(0);

  constructor(socket: stream.Duplex) {
    super();
    this.socket = socket;

    socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.processBuffer();
    });

    socket.on('close', () => {
      this.emit('close');
    });

    socket.on('error', (err) => {
      this.emit('error', err);
    });
  }

  private processBuffer(): void {
    while (this.buffer.length >= 2) {
      const firstByte = this.buffer[0];
      const secondByte = this.buffer[1];

      const fin = (firstByte & 0x80) === 0x80;
      const opcode = firstByte & 0x0f;
      const isMasked = (secondByte & 0x80) === 0x80;
      let payloadLength = secondByte & 0x7f;

      let offset = 2;
      if (payloadLength === 126) {
        if (this.buffer.length < 4) return;
        payloadLength = this.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLength === 127) {
        if (this.buffer.length < 10) return;
        payloadLength = Number(this.buffer.readBigUInt64BE(2));
        offset = 10;
      }

      let maskKey: Buffer | null = null;
      if (isMasked) {
        if (this.buffer.length < offset + 4) return;
        maskKey = this.buffer.subarray(offset, offset + 4);
        offset += 4;
      }

      if (this.buffer.length < offset + payloadLength) return;

      const payload = this.buffer.subarray(offset, offset + payloadLength);
      const unmasked = Buffer.alloc(payloadLength);

      if (isMasked && maskKey) {
        for (let i = 0; i < payloadLength; i++) {
          unmasked[i] = payload[i] ^ maskKey[i % 4];
        }
      } else {
        payload.copy(unmasked);
      }

      this.buffer = this.buffer.subarray(offset + payloadLength);

      // Handle OpCodes
      if (opcode === 0x08) {
        // Connection Close
        this.socket.end();
        this.emit('close');
        return;
      } else if (opcode === 0x09) {
        // Ping -> respond with Pong (0x0A)
        this.sendFrame(unmasked, 0x0A);
      } else if (opcode === 0x01) {
        // Text Frame
        const text = unmasked.toString('utf-8');
        this.emit('message', text);
      } else if (opcode === 0x02) {
        // Binary Frame
        this.emit('binary', unmasked);
      }
    }
  }

  public send(text: string): void {
    const payload = Buffer.from(text, 'utf-8');
    this.sendFrame(payload, 0x01);
  }

  public sendBinary(payload: Buffer): void {
    this.sendFrame(payload, 0x02);
  }

  private sendFrame(payload: Buffer, opcode: number): void {
    const length = payload.length;
    let header: Buffer;

    if (length < 126) {
      header = Buffer.alloc(2);
      header[0] = 0x80 | opcode;
      header[1] = length;
    } else if (length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(length), 2);
    }

    try {
      this.socket.write(Buffer.concat([header, payload]));
    } catch {
      // socket closed
    }
  }

  public close(): void {
    try {
      const closeFrame = Buffer.from([0x88, 0x00]);
      this.socket.write(closeFrame);
      this.socket.end();
    } catch {
      // ignore
    }
  }
}

export class SimpleWebSocketServer extends EventEmitter {
  constructor(server: http.Server, path = '/ws') {
    super();

    server.on('upgrade', (req, socket, head) => {
      const reqUrl = req.url?.split('?')[0];
      if (reqUrl !== path) {
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.destroy();
        return;
      }

      const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
      const acceptKey = crypto.createHash('sha1').update(key + GUID).digest('base64');

      const headers = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${acceptKey}`,
        '\r\n'
      ];

      socket.write(headers.join('\r\n'));

      const client = new WsClientConnection(socket);
      this.emit('connection', client, req);
    });
  }
}
