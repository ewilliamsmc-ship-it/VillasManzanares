import { loadConfig } from '../../src/config/env.js';
import { openDatabase } from '../../src/db/database.js';
import { DEMO, DEMO_PASSWORD, seed } from './users.js';

if (process.env['NODE_ENV'] === 'production') throw new Error('Los usuarios de prueba no se crean en producción');

const db = await openDatabase(loadConfig());
await seed(db);
await db.close();
console.log(`Usuarios de prueba (contraseña ${DEMO_PASSWORD}):`);
for (const u of Object.values(DEMO)) console.log(`  ${u.role.padEnd(8)} ${u.email}  ${u.phone}`);
