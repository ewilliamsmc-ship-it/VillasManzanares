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

  const find = async (name: string) => (await list()).body.find((r: { fullName: string }) => r.fullName === name);
  const signIn = (identifier: string) =>
    request(ctx.app).post('/api/auth/login').send({ identifier, password: 'temporal-123' });
  async function withPass(name: string, phone: string) {
    const { body } = await create({ ...resident, fullName: name, building: 'C', apartment: '1', phone });
    const login = await signIn(phone);
    const token = `Bearer ${login.body.token}`;
    const pass = await request(ctx.app).post('/api/passes').set('Authorization', token).send({
      kind: 'temporary', houseId: login.body.user.houses[0].id, visitorName: 'Visita',
      validFrom: '2026-03-02T09:00', validUntil: '2026-03-02T18:00',
    });
    expect(pass.status).toBe(201);
    return { id: body.id as string, token, passId: pass.body.id as string };
  }
  const revoked = async (passId: string) => {
    const [row] = await ctx.db.asOwner((q) => q<{ revoked_at: Date | null }>('SELECT revoked_at FROM visit_passes WHERE id = $1', [passId]));
    return row.revoked_at !== null;
  };
  const put = (id: string, body: object, token = admin) =>
    request(ctx.app).put(`/api/residents/${id}`).set('Authorization', token).send(body);
  const action = (id: string, name: string, token = admin) =>
    request(ctx.app).post(`/api/residents/${id}/${name}`).set('Authorization', token);
  const data = { fullName: 'Editado', building: 'C', apartment: '1', relationship: 'tenant', phone: '5560000001' };

  it('edita los datos sin tocar la contraseña ni los pases si sigue en su departamento', async () => {
    const { id, passId } = await withPass('Original', '5560000001');
    const res = await put(id, { ...data, email: 'Nuevo@villas.test' });
    expect(res.body).toMatchObject({ fullName: 'Editado', relationship: 'tenant', email: 'nuevo@villas.test', isActive: true });
    expect(await revoked(passId)).toBe(false);
    expect((await signIn('nuevo@villas.test')).status).toBe(200);
  });

  it('al cambiar de departamento revoca los pases del anterior y deja una sola vivienda', async () => {
    const { id, passId } = await withPass('Mudanza', '5560000002');
    const res = await put(id, { ...data, fullName: 'Mudanza', phone: '5560000002', apartment: '9' });
    expect(res.body.apartment).toBe('9');
    expect(await revoked(passId)).toBe(true);
    expect((await list()).body.filter((r: { id: string }) => r.id === id)).toHaveLength(1);
  });

  it('la baja cierra la sesión y revoca los pases, que no vuelven al reactivar', async () => {
    const { id, token, passId } = await withPass('Baja', '5560000003');
    expect((await action(id, 'deactivate')).body.isActive).toBe(false);
    expect((await find('Baja')).isActive).toBe(false);
    expect((await signIn('5560000003')).status).toBe(401);
    expect((await request(ctx.app).get('/api/passes').set('Authorization', token)).status).toBe(401);
    expect(await revoked(passId)).toBe(true);
    expect((await action(id, 'reactivate')).body.isActive).toBe(true);
    expect((await signIn('5560000003')).status).toBe(200);
    expect(await revoked(passId)).toBe(true);
  });

  it('no edita con un teléfono ajeno ni toca cuentas que no son de residentes', async () => {
    const { id, passId } = await withPass('Intacto', '5560000004');
    expect((await put(id, { ...data, phone: '5560000001', apartment: '7' })).status).toBe(409);
    expect(await find('Intacto')).toMatchObject({ apartment: '1', phone: '5560000004' });
    expect(await revoked(passId)).toBe(false);
    const guardId = '00000000-0000-4000-8000-000000000002';
    expect((await action(guardId, 'deactivate')).status).toBe(404);
    expect((await put(guardId, data)).status).toBe(404);
  });

  it('solo el administrador edita o da de baja', async () => {
    const { id } = await withPass('Protegido', '5560000005');
    const token = await ctx.login('residentA');
    expect((await put(id, data, token)).status).toBe(403);
    expect((await action(id, 'deactivate', token)).status).toBe(403);
  });

  it.each(['residentA', 'guard'] as const)('no permite a %s listar ni registrar', async (who) => {
    const token = await ctx.login(who);
    expect((await create({ ...resident, phone: '5544444444' }, token)).status).toBe(403);
    expect((await request(ctx.app).get('/api/residents').set('Authorization', token)).status).toBe(403);
  });
});
