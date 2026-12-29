import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export type Query = <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>;

export interface Database {
  /** Transacción con RLS aplicada. Es la única vía de acceso de la API. */
  asUser<T>(userId: string | null, work: (query: Query) => Promise<T>): Promise<T>;
  /** Transacción como dueño de la base: solo migraciones, datos de prueba y pruebas. */
  asOwner<T>(work: (query: Query, exec: (sql: string) => Promise<void>) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

type Exec = (sql: string) => Promise<void>;
type Transaction = <T>(work: (query: Query, exec: Exec) => Promise<T>) => Promise<T>;

function build(transaction: Transaction, close: () => Promise<void>): Database {
  return {
    asOwner: transaction,
    close,
    asUser: (userId, work) =>
      transaction(async (query) => {
        await query('SET LOCAL ROLE app_user');
        await query("SELECT set_config('app.user_id', $1, true)", [userId ?? '']);
        return work(query);
      }),
  };
}

function pgliteDatabase(dataDir?: string): Database {
  const db = new PGlite(dataDir);
  return build(
    (work) =>
      db.transaction((tx) =>
        work(
          async <T>(sql: string, params?: unknown[]) => (await tx.query<T>(sql, params)).rows,
          async (sql) => void (await tx.exec(sql)),
        ),
      ) as never,
    () => db.close(),
  );
}

function postgresDatabase(connectionString: string): Database {
  const pool = new pg.Pool({ connectionString });
  // Sin este manejador, perder una conexión inactiva detiene el proceso.
  pool.on('error', (error) => console.error('Conexión a la base perdida:', error.message));
  return build(
    async (work) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work(
          async <T>(sql: string, params?: unknown[]) => (await client.query(sql, params)).rows as T[],
          async (sql) => void (await client.query(sql)),
        );
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    () => pool.end(),
  );
}

export async function migrate(db: Database): Promise<void> {
  const folder = new URL('../../db/migrations/', import.meta.url);
  const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();
  await db.asOwner(async (query, exec) => {
    await exec('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
    const applied = new Set((await query<{ name: string }>('SELECT name FROM schema_migrations')).map((r) => r.name));
    for (const file of files.filter((f) => !applied.has(f))) {
      await exec(await readFile(new URL(file, folder), 'utf8'));
      await query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    }
  });
}

/** Sin `databaseUrl` ni `dataDir`, la base vive en memoria (pruebas). */
export async function openDatabase(options: { databaseUrl?: string; dataDir?: string } = {}): Promise<Database> {
  const db = options.databaseUrl ? postgresDatabase(options.databaseUrl) : pgliteDatabase(options.dataDir);
  await migrate(db);
  return db;
}
