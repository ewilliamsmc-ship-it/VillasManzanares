import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { DEMO, DEMO_PASSWORD, seed } from '../db/seed/users.js';

export async function testContext(start = '2026-03-02T16:00:00Z') {
  const db = await openDatabase();
  await seed(db);
  // Las casas de prueba ya estaban registradas antes de las fechas que usan las pruebas.
  await db.asOwner((q) => q("UPDATE houses SET billed_from = '2024-01-01'"));
  const clock = { now: new Date(start) };
  const uploadsDir = await mkdtemp(join(tmpdir(), 'vm-uploads-'));
  const app = createApp({
    uploadsDir,
    db,
    jwtSecret: 'j'.repeat(32),
    passCodeSecret: 'p'.repeat(32),
    now: () => clock.now,
  });
  const login = async (who: keyof typeof DEMO) => {
    const res = await request(app).post('/api/auth/login').send({ identifier: DEMO[who].email, password: DEMO_PASSWORD });
    return `Bearer ${res.body.token}`;
  };
  return { db, app, clock, login, uploadsDir };
}
