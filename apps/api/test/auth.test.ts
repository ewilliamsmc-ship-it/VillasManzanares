import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, DEMO_PASSWORD, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

describe('autenticación', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  beforeAll(async () => { ctx = await testContext(); });
  afterAll(() => ctx.db.close());

  const login = (identifier: string, password = DEMO_PASSWORD) =>
    request(ctx.app).post('/api/auth/login').send({ identifier, password });

  it('entra con correo sin distinguir mayúsculas y devuelve rol y casa', async () => {
    const res = await login('VECINO1@villas.test');
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('resident');
    expect(res.body.user.houses).toEqual([{ id: HOUSES.one.id, label: HOUSES.one.label }]);
  });

  it('entra con teléfono', async () => {
    const res = await login(DEMO.guard.phone);
    expect(res.body.user.role).toBe('guard');
  });

  it('rechaza contraseña incorrecta y cuenta inexistente con el mismo mensaje', async () => {
    const wrong = await login(DEMO.admin.email, 'otra');
    const missing = await login('nadie@villas.test', 'otra');
    expect([wrong.status, missing.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(missing.body);
  });

  it('limita los intentos repetidos', async () => {
    for (let i = 0; i < 5; i++) await login('atacado@villas.test', 'mala');
    expect((await login('atacado@villas.test', 'mala')).status).toBe(429);
  });

  it('invalida la sesión de una cuenta desactivada', async () => {
    const token = await ctx.login('residentB');
    await ctx.db.asOwner((q) => q('UPDATE users SET is_active = false WHERE id = $1', [DEMO.residentB.id]));
    expect((await request(ctx.app).get('/api/auth/me').set('Authorization', token)).status).toBe(401);
    expect((await login(DEMO.residentB.email)).status).toBe(401);
  });

  it('sin usuario fijado la base no entrega filas ni la contraseña', async () => {
    for (const table of ['users', 'houses', 'house_members', 'visit_passes', 'fees']) {
      const column = table === 'users' ? 'id' : '*';
      expect(await ctx.db.asUser(null, (q) => q(`SELECT ${column} FROM ${table}`))).toEqual([]);
    }
    await expect(
      ctx.db.asUser(DEMO.admin.id, (q) => q('SELECT password_hash FROM users')),
    ).rejects.toThrow(/permission denied/);
  });
});
