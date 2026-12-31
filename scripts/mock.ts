import { loadConfig } from '../apps/server/src/config.ts';
import { SaveriaServer } from '../apps/server/src/server.ts';

const server = new SaveriaServer({ ...loadConfig(), mockMode: true });
await server.start();

process.on('SIGINT', async () => {
  await server.stop();
  process.exit(0);
});
