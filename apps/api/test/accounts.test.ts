import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, DEMO_PASSWORD } from '../db/seed/users.js';
import { createApp } from '../src/app.js';
import { openDatabase, type Database } from '../src/db/database.js';
import { prepareStaff } from '../src/modules/accounts/service.js';
import { testContext } from './helpers.js';

describe('cuentas', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  beforeAll(async () => {
    ctx = await testContext();
    admin = await ctx.login('admin');
  });
  afterAll(() => ctx.db.close());

  const signIn = (identifier: string, password: string) =>
    request(ctx.app).post('/api/auth/login').send({ identifier, password });
  const me = (token: string) => request(ctx.app).get('/api/auth/me').set('Authorization', token);
  const post = (path: string, token: string, body?: object) =>
    request(ctx.app).post(`/api/${path}`).set('Authorization', token).send(body);
  const newGuard = { fullName: 'Guardia Noche', role: 'guard', phone: '55 7000 0001', password: 'inicial-123' };

  it('registra un guardia, que puede entrar, y le da de baja', async () => {
    const res = await post('accounts/staff', admin, newGuard);
    expect(res.status).toBe(201);
    expect((await signIn('5570000001', 'inicial-123')).body.user.role).toBe('guard');
    expect((await post('accounts/staff', admin, newGuard)).status).toBe(409);
    await post(`accounts/staff/${res.body.id}/deactivate`, admin);
    expect((await signIn('5570000001', 'inicial-123')).status).toBe(401);
    await post(`accounts/staff/${res.body.id}/reactivate`, admin);
    expect((await signIn('5570000001', 'inicial-123')).status).toBe(200);
  });

  it('no deja darse de baja a sí mismo ni tocar residentes como si fueran del equipo', async () => {
    expect((await post(`accounts/staff/${DEMO.admin.id}/deactivate`, admin)).status).toBe(409);
    expect((await post(`accounts/staff/${DEMO.residentA.id}/deactivate`, admin)).status).toBe(404);
  });

  it('cambiar la contraseña cierra las otras sesiones y entrega una nueva', async () => {
    const [phone, laptop] = [await ctx.login('residentA'), await ctx.login('residentA')];
    const wrong = await post('auth/password', phone, { currentPassword: 'mala', newPassword: 'nueva-clave-1' });
    expect(wrong.status).toBe(400);
    const res = await post('auth/password', phone, { currentPassword: DEMO_PASSWORD, newPassword: 'nueva-clave-1' });
    expect((await me(`Bearer ${res.body.token}`)).status).toBe(200);
    expect((await me(laptop)).status).toBe(401);
    expect((await signIn(DEMO.residentA.email, DEMO_PASSWORD)).status).toBe(401);
    expect((await signIn(DEMO.residentA.email, 'nueva-clave-1')).status).toBe(200);
  });

  it('el administrador restablece una contraseña y cierra sus sesiones', async () => {
    const token = await ctx.login('residentB');
    expect((await post(`accounts/${DEMO.residentB.id}/password`, admin, { password: 'corta' })).status).toBe(400);
    expect((await post(`accounts/${DEMO.residentB.id}/password`, admin, { password: 'restablecida-1' })).status).toBe(204);
    expect((await me(token)).status).toBe(401);
    expect((await signIn(DEMO.residentB.email, 'restablecida-1')).status).toBe(200);
  });

  it('solo el administrador gestiona cuentas, y la base no expone ni cambia contraseñas ajenas', async () => {
    const guard = await ctx.login('guard');
    expect((await post('accounts/staff', guard, newGuard)).status).toBe(403);
    expect((await post(`accounts/${DEMO.admin.id}/password`, guard, { password: 'tomada-123' })).status).toBe(403);
    const changed = await ctx.db.asUser(DEMO.guard.id, (q) =>
      q(`UPDATE users SET password_hash = 'x' WHERE id = $1 RETURNING id`, [DEMO.admin.id]));
    expect(changed).toEqual([]);
    expect(await ctx.db.asUser(null, (q) => q('SELECT own_password_hash() AS hash'))).toEqual([{ hash: null }]);
  });

  /** API cuya base ejecuta `between` justo después de la transacción número `after`. */
  const interrupted = (after: number, between: () => Promise<unknown>) => {
    let calls = 0;
    const db: Database = {
      ...ctx.db,
      asUser: async (id, work) => {
        const result = await ctx.db.asUser(id, work);
        if (++calls === after) await between();
        return result;
      },
    };
    return createApp({ db, jwtSecret: 'j'.repeat(32), passCodeSecret: 'p'.repeat(32), uploadsDir: ctx.uploadsDir, now: () => ctx.clock.now });
  };
  const bumpVersion = (id: string) =>
    ctx.db.asOwner((q) => q('UPDATE users SET password_version = password_version + 1 WHERE id = $1', [id]));

  it('lista al equipo sin residentes y no restablece la contraseña propia', async () => {
    const res = await request(ctx.app).get('/api/accounts/staff').set('Authorization', admin);
    expect(res.status).toBe(200);
    expect(res.body.map((p: { role: string }) => p.role)).not.toContain('resident');
    expect((await post(`accounts/${DEMO.admin.id}/password`, admin, { password: 'otra-clave-1' })).status).toBe(409);
  });

  it('los intentos fallidos desde otra dirección no bloquean al dueño', async () => {
    const token = await ctx.login('guard');
    ctx.app.set('trust proxy', true);
    const change = (ip: string, currentPassword: string) =>
      post('auth/password', token, { currentPassword, newPassword: 'clave-guardia-1' }).set('X-Forwarded-For', ip);
    for (let i = 0; i < 5; i++) expect((await change('10.0.0.1', 'mala')).status).toBe(400);
    expect((await change('10.0.0.1', DEMO_PASSWORD)).status).toBe(429);
    expect((await change('10.0.0.2', DEMO_PASSWORD)).status).toBe(200);
    ctx.app.set('trust proxy', false);
  });

  it('un cambio propio no sobrescribe un restablecimiento que ocurre a la mitad', async () => {
    const token = await ctx.login('admin');
    // 1: la sesión; 2: la lectura del hash actual.
    const app = interrupted(2, () => bumpVersion(DEMO.admin.id));
    const res = await request(app).post('/api/auth/password').set('Authorization', token)
      .send({ currentPassword: DEMO_PASSWORD, newPassword: 'nueva-clave-1' });
    expect(res.status).toBe(401);
    expect((await signIn(DEMO.admin.email, DEMO_PASSWORD)).status).toBe(200);
    admin = await ctx.login('admin');
  });

  it('un inicio de sesión cruzado con un restablecimiento no deja una sesión válida', async () => {
    const app = interrupted(1, () => bumpVersion(DEMO.admin.id));
    const res = await request(app).post('/api/auth/login').send({ identifier: DEMO.admin.email, password: DEMO_PASSWORD });
    expect(res.status).toBe(200);
    expect((await me(`Bearer ${res.body.token}`)).status).toBe(401);
    admin = await ctx.login('admin');
  });

  it('crea el primer administrador en una base vacía', async () => {
    const db = await openDatabase();
    const create = await prepareStaff({ fullName: 'Primera Admin', role: 'admin', email: 'a@b.mx', password: 'segura-123' });
    expect(await db.asOwner(create)).toMatchObject({ fullName: 'Primera Admin', role: 'admin', isActive: true });
    await db.close();
  });
});
