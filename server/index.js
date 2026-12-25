// 1Flow server entry point.
import './load-env.js';
import http from 'node:http';
import { createServer, buildRouter } from './app.js';
import { purgeExpired } from './core/auth.js';
import { DATA_DIR } from './core/db.js';
import { aiStatus } from './services/assistant.js';

const PORT = Number(process.env.PORT) > 0 ? Number(process.env.PORT) : 3000;
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');

const server = http.createServer(createServer(buildRouter()));

server.listen(PORT, HOST, () => {
  const ai = aiStatus();
  console.log(`1Flow is running at http://${HOST}:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
  console.log(`AI assistant: ${ai.configured ? `${ai.provider} (${ai.model})` : 'local analytics engine (no external provider configured)'}`);
  console.log(`Payments: ${process.env.PAYSTACK_SECRET_KEY ? 'Paystack checkout enabled' : 'manual confirmation mode (no online checkout configured)'}`);
});

const timer = setInterval(purgeExpired, 60 * 60 * 1000);
timer.unref();

function shutdown() {
  console.log('\nShutting down 1Flow...');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
