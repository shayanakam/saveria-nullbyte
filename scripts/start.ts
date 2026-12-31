/**
 * Saveria Nullbyte - Desktop Companion Launcher
 *
 * Starts the companion server and automatically launches
 * the Chrome app-mode desktop window (or default browser).
 * Works offline in MOCK MODE or online with Gemini Live API.
 */

import { exec } from 'node:child_process';
import os from 'node:os';
import { SaveriaServer } from '../apps/server/src/server.ts';

async function main() {
  const server = new SaveriaServer();
  await server.start();

  const url = 'http://localhost:3001';
  console.log(`[LAUNCHER] Opening desktop companion interface: ${url}`);

  const platform = os.platform();
  if (platform === 'win32') {
    // Try launching Chrome in app-window mode for standalone desktop feel
    exec(`start chrome --app="${url}"`, (err) => {
      if (err) {
        // Fallback to default browser
        exec(`start ${url}`);
      }
    });
  } else if (platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }

  process.on('SIGINT', async () => {
    console.log('\n[LAUNCHER] Shutting down Saveria Nullbyte...');
    await server.stop();
    process.exit(0);
  });
}

main().catch(err => {
  console.error('[LAUNCHER FATAL]', err);
  process.exit(1);
});
