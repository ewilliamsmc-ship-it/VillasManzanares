import { loadConfig } from '../../src/config/env.js';
import { openDatabase } from '../../src/db/database.js';
import { DEMO, DEMO_PASSWORD, seed } from './users.js';

const config = loadConfig();
if (process.env['NODE_ENV'] === 'production' || config.databaseUrl) {
  throw new Error('Los usuarios de prueba solo se crean en la base local (sin DATABASE_URL ni producción)');
}

const db = await openDatabase(config);
await seed(db);
await db.close();
console.log(`Usuarios de prueba (contraseña ${DEMO_PASSWORD}):`);
for (const u of Object.values(DEMO)) console.log(`  ${u.role.padEnd(8)} ${u.email}  ${u.phone}`);
