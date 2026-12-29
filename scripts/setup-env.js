import { existsSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const file = new URL('../apps/api/.env', import.meta.url);
if (existsSync(file)) {
  console.log('apps/api/.env ya existe; no se modifica.');
} else {
  const secret = () => randomBytes(32).toString('base64url');
  writeFileSync(file, `PORT=3000\nJWT_SECRET=${secret()}\nPASS_CODE_SECRET=${secret()}\n# DATABASE_URL=postgres://usuario:clave@host:5432/villas\n`);
  console.log('Creado apps/api/.env con secretos nuevos.');
}
