import { readdir, readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

describe('migraciones con datos existentes', () => {
  it('015 y 016 conservan los cargos, los ingresos y el saldo capturado', async () => {
    const folder = new URL('../db/migrations/', import.meta.url);
    const files = (await readdir(folder)).filter((f) => f.endsWith('.sql')).sort();
    const db = new PGlite();
    const run = async (names: string[]) => {
      for (const name of names) await db.exec(await readFile(new URL(name, folder), 'utf8'));
    };
    const before = files.filter((f) => f < '015');
    await run(before);
    await db.exec(`
      INSERT INTO users (id, full_name, email, password_hash, role)
        VALUES ('00000000-0000-4000-8000-000000000001', 'Mesa', 'm@x.test', 'x', 'admin');
      INSERT INTO houses (id, label, building, apartment) VALUES ('00000000-0000-4000-9000-000000000001', 'A-1', 'A', '1');
      INSERT INTO charges (house_id, period_start, period_end, amount, due_date)
        VALUES ('00000000-0000-4000-9000-000000000001', '2026-01-01', '2026-01-01', 80, '2026-01-01');
      INSERT INTO payments (id, house_id, submitted_by, amount, method)
        VALUES ('00000000-0000-4000-a000-000000000001', '00000000-0000-4000-9000-000000000001',
          '00000000-0000-4000-8000-000000000001', 80, 'cash');
      INSERT INTO ledger_entries (kind, category, amount, payment_id, entry_date, recorded_by)
        VALUES ('income', 'Cuota de vigilancia', 80, '00000000-0000-4000-a000-000000000001', '2026-03-06',
          '00000000-0000-4000-8000-000000000001');
      INSERT INTO cash_opening (amount, opening_date, recorded_by)
        VALUES (1234.5, '2026-03-05', '00000000-0000-4000-8000-000000000001');
    `);

    await run(files.slice(before.length));

    const rows = async (sql: string) => (await db.query(sql)).rows;
    expect(await rows('SELECT amount::float8 AS amount, opening_date::text AS date FROM cash_balances')).toEqual([
      { amount: 1234.5, date: '2026-03-05' },
    ]);
    expect(await rows('SELECT amount::float8 AS amount, extra_id FROM charges')).toEqual([{ amount: 80, extra_id: null }]);
    expect(await rows('SELECT amount::float8 AS amount FROM ledger_entries')).toEqual([{ amount: 80 }]);
    await db.close();
  });
});
