import { createApp } from './app.js';
import { loadConfig } from './config/env.js';
import { openDatabase } from './db/database.js';

const config = loadConfig();
const db = await openDatabase(config);
const server = createApp({ db, ...config }).listen(config.port, () => {
  console.log(`API en http://localhost:${config.port}/api`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close();
    void db.close().then(() => process.exit(0));
  });
}
