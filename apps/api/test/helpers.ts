import request from 'supertest';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/db/database.js';
import { DEMO, DEMO_PASSWORD, seed } from '../db/seed/users.js';

export async function testContext(start = '2026-03-02T16:00:00Z') {
  const db = await openDatabase();
  await seed(db);
  const clock = { now: new Date(start) };
  const app = createApp({
    db,
    jwtSecret: 'j'.repeat(32),
    passCodeSecret: 'p'.repeat(32),
    now: () => clock.now,
  });
  const login = async (who: keyof typeof DEMO) => {
    const res = await request(app).post('/api/auth/login').send({ identifier: DEMO[who].email, password: DEMO_PASSWORD });
    return `Bearer ${res.body.token}`;
  };
  return { db, app, clock, login };
}
