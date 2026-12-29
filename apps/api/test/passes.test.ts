import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

describe('pases del vecino', () => {
  // Lunes 2 de marzo de 2026, 10:00 en la Ciudad de México.
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let one: string;
  let two: string;
  beforeAll(async () => {
    ctx = await testContext();
    [one, two] = [await ctx.login('residentA'), await ctx.login('residentB')];
  });
  afterAll(() => ctx.db.close());

  const temporary = {
    kind: 'temporary',
    houseId: HOUSES.one.id,
    visitorName: 'Ana López',
    validFrom: '2026-03-02T09:00',
    validUntil: '2026-03-02T18:00',
  };
  const create = (body: object, token = one) => request(ctx.app).post('/api/passes').set('Authorization', token).send(body);

  it('crea un pase temporal interpretando la hora de la Ciudad de México', async () => {
    const res = await create(temporary);
    expect(res.status).toBe(201);
    expect(res.body.validFrom).toBe('2026-03-02T15:00:00.000Z');
    expect(res.body.status).toBe('active');
    const code = await request(ctx.app).get(`/api/passes/${res.body.id}/code`).set('Authorization', one);
    expect(code.body.code).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){3}$/);
  });

  it('crea un pase recurrente que incluye completo el último día', async () => {
    const res = await create({
      kind: 'recurring', houseId: HOUSES.one.id, visitorName: 'Jardinero',
      fromDate: '2026-03-02', untilDate: '2026-03-31', weekdays: [5, 1, 1], dailyStart: '08:00', dailyEnd: '14:00',
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      weekdays: [1, 5], dailyStart: '08:00', dailyEnd: '14:00', validUntil: '2026-04-01T06:00:00.000Z',
    });
  });

  it.each([
    ['expiración anterior al inicio', { validUntil: '2026-03-02T08:00' }],
    ['vigencia ya terminada', { validFrom: '2026-03-01T09:00', validUntil: '2026-03-01T10:00' }],
    ['fecha inexistente', { validUntil: '2026-13-45T10:00' }],
    ['sin nombre', { visitorName: ' ' }],
    ['hora con zona UTC', { validUntil: '2026-03-02T18:00Z' }],
  ])('rechaza %s sin guardar el pase', async (_case, change) => {
    const count = () => ctx.db.asOwner((q) => q('SELECT id FROM visit_passes')).then((r) => r.length);
    const before = await count();
    expect((await create({ ...temporary, ...change })).status).toBe(400);
    expect(await count()).toBe(before);
  });

  it('impide crear pases para una casa ajena', async () => {
    expect((await create(temporary, two)).status).toBe(403);
  });

  it('aísla los pases entre casas en la API y en la base', async () => {
    const { body } = await create(temporary);
    const list = await request(ctx.app).get('/api/passes').set('Authorization', two);
    expect(list.body).toEqual([]);
    expect((await request(ctx.app).get(`/api/passes/${body.id}/code`).set('Authorization', two)).status).toBe(404);
    expect((await request(ctx.app).post(`/api/passes/${body.id}/revoke`).set('Authorization', two)).status).toBe(404);
    expect(await ctx.db.asUser(DEMO.residentB.id, (q) => q('SELECT id FROM visit_passes'))).toEqual([]);
    await expect(
      ctx.db.asUser(DEMO.residentB.id, (q) =>
        q(`INSERT INTO visit_passes (house_id, created_by, visitor_name, kind, valid_from, valid_until, code_hash)
           VALUES ($1, app_user_id(), 'x', 'temporary', now(), now() + interval '1 hour', 'x')`, [HOUSES.one.id])),
    ).rejects.toThrow(/row-level security/);
  });

  it('la base no permite ampliar la vigencia de un pase', async () => {
    await expect(
      ctx.db.asUser(DEMO.residentA.id, (q) => q(`UPDATE visit_passes SET valid_until = now() + interval '1 year'`)),
    ).rejects.toThrow(/permission denied/);
  });

  it('revoca un pase propio', async () => {
    const { body } = await create(temporary);
    const res = await request(ctx.app).post(`/api/passes/${body.id}/revoke`).set('Authorization', one);
    expect(res.body.status).toBe('revoked');
  });

  it('no permite al guardia crear pases', async () => {
    expect((await create(temporary, await ctx.login('guard'))).status).toBe(403);
  });
});
