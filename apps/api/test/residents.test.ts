import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testContext } from './helpers.js';

describe('registro de residentes', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  beforeAll(async () => {
    ctx = await testContext();
    admin = await ctx.login('admin');
  });
  afterAll(() => ctx.db.close());

  const resident = {
    fullName: 'Laura Pérez', building: 'b', apartment: '2', relationship: 'owner',
    phone: '55 1234-5678', email: '', password: 'temporal-123',
  };
  const create = (body: object, token = admin) =>
    request(ctx.app).post('/api/residents').set('Authorization', token).send(body);
  const list = () => request(ctx.app).get('/api/residents').set('Authorization', admin);

  it('registra al residente, que puede entrar con su teléfono y ve su departamento', async () => {
    const res = await create(resident);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ fullName: 'Laura Pérez', building: 'B', apartment: '2' });
    const login = await request(ctx.app).post('/api/auth/login').send({ identifier: '55 1234 5678', password: 'temporal-123' });
    expect(login.body.user.houses).toEqual([expect.objectContaining({ label: 'Edificio B, Depto 2' })]);
  });

  it('reutiliza el departamento y ordena por edificio y departamento numérico', async () => {
    await create({ ...resident, fullName: 'Mario Ruiz', apartment: '10', phone: '5511111111' });
    await create({ ...resident, fullName: 'Ana Pérez', phone: '5522222222' });
    const rows = (await list()).body.map((r: { building: string; apartment: string }) => `${r.building}-${r.apartment}`);
    expect(rows).toEqual(['A-101', 'A-102', 'B-2', 'B-2', 'B-10']);
    const houses = await ctx.db.asOwner((q) => q(`SELECT id FROM houses WHERE building = 'B' AND apartment = '2'`));
    expect(houses).toHaveLength(1);
  });

  it('rechaza un teléfono repetido sin dejar datos a medias', async () => {
    const res = await create({ ...resident, building: 'Z' });
    expect(res.status).toBe(409);
    expect(await ctx.db.asOwner((q) => q(`SELECT id FROM houses WHERE building = 'Z'`))).toEqual([]);
  });

  it.each([
    ['sin teléfono ni correo', { phone: '', email: '' }],
    ['sin departamento', { apartment: ' ' }],
    ['contraseña corta', { phone: '5533333333', password: '123' }],
  ])('rechaza un registro %s', async (_case, change) => {
    expect((await create({ ...resident, ...change })).status).toBe(400);
  });

  it.each(['residentA', 'guard'] as const)('no permite a %s listar ni registrar', async (who) => {
    const token = await ctx.login(who);
    expect((await create({ ...resident, phone: '5544444444' }, token)).status).toBe(403);
    expect((await request(ctx.app).get('/api/residents').set('Authorization', token)).status).toBe(403);
  });
});
