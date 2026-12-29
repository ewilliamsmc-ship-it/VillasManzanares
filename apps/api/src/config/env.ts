import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Config {
  port: number;
  jwtSecret: string;
  passCodeSecret: string;
  databaseUrl?: string;
  dataDir: string;
  uploadsDir: string;
}

const apiRoot = new URL('../../', import.meta.url);

export function loadConfig(): Config {
  const envFile = fileURLToPath(new URL('.env', apiRoot));
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const secret = (name: string) => {
    const value = process.env[name];
    if (!value || value.length < 32) {
      throw new Error(`Falta ${name} (32 caracteres o más). Ejecuta "npm run setup".`);
    }
    return value;
  };

  return {
    port: Number(process.env.PORT ?? 3000),
    jwtSecret: secret('JWT_SECRET'),
    passCodeSecret: secret('PASS_CODE_SECRET'),
    databaseUrl: process.env.DATABASE_URL || undefined,
    // PGLITE_DIR permite usar otra carpeta de datos, por ejemplo para ensayos.
    dataDir: process.env.PGLITE_DIR || fileURLToPath(new URL('.pglite', apiRoot)),
    uploadsDir: process.env.UPLOADS_DIR || fileURLToPath(new URL('.uploads', apiRoot)),
  };
}
