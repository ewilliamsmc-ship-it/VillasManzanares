import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

describe('cuotas y pagos', () => {
  // Lunes 2 de marzo de 2026. La cuota semanal empezó tres semanas antes.
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  let guard: string;
  let resident: string;
  beforeAll(async () => {
    ctx = await testContext();
    [admin, guard, resident] = [await ctx.login('admin'), await ctx.login('guard'), await ctx.login('residentA')];
  });
  afterAll(() => ctx.db.close());

  const api = (method: 'get' | 'post' | 'put', path: string, token: string, body?: object) =>
    request(ctx.app)[method](`/api/finance/${path}`).set('Authorization', token).send(body);
  const fee = { amount: 150, frequency: 'weekly', startsOn: '2026-02-11' };
  const open = async (houseId = HOUSES.one.id) => (await api('get', `houses/${houseId}/charges`, guard)).body;
  const pay = (chargeIds: string[], houseId: string = HOUSES.one.id) =>
    api('post', 'payments', guard, { houseId, chargeIds });
  const balance = async () =>
    (await api('get', 'houses', admin)).body.find((h: { id: string }) => h.id === HOUSES.one.id);

  it('genera un cargo por departamento y semana, sin duplicar', async () => {
    expect((await api('put', 'fee', admin, fee)).body.fee).toEqual({ ...fee, locked: true });
    const charges = await open();
    await open();
    expect(charges.map((c: { periodStart: string; overdue: boolean }) => [c.periodStart, c.overdue])).toEqual([
      ['2026-02-09', true], ['2026-02-16', true], ['2026-02-23', true], ['2026-03-02', false],
    ]);
    expect(await balance()).toMatchObject({
      pendingCount: 4, pendingTotal: 600, overdueCount: 3, overdueTotal: 450, residents: 'Vecino Casa 1',
    });
  });

  it('solo cobra los periodos más antiguos y no dos veces', async () => {
    const [first, second] = await open();
    expect((await pay([second.id])).status).toBe(409);
    const [a, b] = await Promise.all([pay([first.id]), pay([first.id])]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await balance()).toMatchObject({ pendingCount: 3, inReviewCount: 1 });
    expect((await api('post', `charges/${first.id}/cancel`, admin)).status).toBe(409);
  });

  it('al aprobar marca pagado y registra el ingreso una sola vez', async () => {
    const [payment] = (await api('get', 'payments', admin)).body;
    expect(payment).toMatchObject({ amount: 150, periods: 1, firstPeriod: '2026-02-09', lastPeriod: '2026-02-15' });
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(204);
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(409);
    const income = await ctx.db.asOwner((q) => q('SELECT amount::float8 AS amount FROM ledger_entries'));
    expect(income).toEqual([{ amount: 150 }]);
    const statement = (await api('get', 'statement', resident)).body;
    expect(statement.filter((c: { status: string }) => c.status === 'paid')).toHaveLength(1);
    expect(statement.every((c: { houseId: string }) => c.houseId === HOUSES.one.id)).toBe(true);
  });

  it('al rechazar, el periodo vuelve a quedar por cobrar', async () => {
    const [next] = await open();
    await pay([next.id]);
    const [payment] = (await api('get', 'payments', admin)).body;
    expect((await api('post', `payments/${payment.id}/reject`, admin, { reason: '' })).status).toBe(400);
    expect((await api('post', `payments/${payment.id}/reject`, admin, { reason: 'No llegó el efectivo' })).status).toBe(204);
    expect((await open())[0]).toMatchObject({ id: next.id, status: 'pending' });
  });

  it('el nuevo monto no cambia lo ya generado, y la periodicidad queda fija', async () => {
    expect((await api('put', 'fee', admin, { ...fee, frequency: 'monthly' })).status).toBe(409);
    expect((await api('put', 'fee', admin, { ...fee, amount: 200 })).status).toBe(200);
    ctx.clock.now = new Date('2026-03-09T16:00:00Z');
    const charges = await open();
    ctx.clock.now = new Date('2026-03-02T16:00:00Z');
    expect(charges.map((c: { amount: number }) => c.amount)).toEqual([150, 150, 150, 200]);
  });

  it('condona un cargo pendiente sin volver a generarlo', async () => {
    const [first] = await open();
    expect((await api('post', `charges/${first.id}/cancel`, admin)).status).toBe(204);
    expect((await open()).map((c: { id: string }) => c.id)).not.toContain(first.id);
  });

  it('cada rol hace solo lo suyo', async () => {
    const [first] = await open();
    expect((await api('put', 'fee', guard, fee)).status).toBe(403);
    expect((await api('get', 'houses', resident)).status).toBe(403);
    expect((await api('post', 'payments', resident, { houseId: HOUSES.one.id, chargeIds: [first.id] })).status).toBe(400);
    expect((await api('post', `charges/${first.id}/cancel`, guard)).status).toBe(403);
  });

  it('la base aísla los adeudos y no deja marcarlos como pagados', async () => {
    const mine = await ctx.db.asUser(DEMO.residentB.id, (q) => q<{ house_id: string }>('SELECT house_id FROM charges'));
    expect(new Set(mine.map((c) => c.house_id))).toEqual(new Set([HOUSES.two.id]));
    for (const who of [DEMO.residentA.id, DEMO.guard.id]) {
      expect(await ctx.db.asUser(who, (q) => q(`UPDATE charges SET status = 'paid' RETURNING id`))).toEqual([]);
      expect(await ctx.db.asUser(who, (q) => q(`UPDATE payments SET status = 'approved' RETURNING id`))).toEqual([]);
    }
  });

  async function fresh() {
    const other = await testContext();
    const token = await other.login('admin');
    const put = (body: object) => request(other.app).put('/api/finance/fee').set('Authorization', token).send(body);
    const charges = () =>
      request(other.app).get(`/api/finance/houses/${HOUSES.one.id}/charges`).set('Authorization', token);
    return { other, put, charges };
  }

  it('permite cambiar el monto aunque el inicio ya tenga más de dos años', async () => {
    const { other, put } = await fresh();
    const old = { amount: 100, frequency: 'monthly', startsOn: '2024-03-05' };
    expect((await put(old)).status).toBe(200);
    other.clock.now = new Date('2026-04-02T16:00:00Z');
    expect((await put({ ...old, amount: 120 })).status).toBe(200);
    await other.db.close();
  });

  it.each([
    ['monthly', '2026-03-31'],
    ['weekly', '2026-03-06'],
    ['biweekly', '2026-03-15'],
  ])('no cobra ni bloquea la cuota %s antes de su fecha de inicio', async (frequency, startsOn) => {
    const { other, put, charges } = await fresh();
    expect((await put({ amount: 10, frequency, startsOn })).body.fee.locked).toBe(false);
    expect((await charges()).body).toEqual([]);
    await other.db.close();
  });

  it('la base solo deja registrar efectivo al guardia y por el valor del cargo', async () => {
    const [charge] = await open();
    const insert = (user: string, amount: number) =>
      ctx.db.asUser(user, async (q) => {
        const [payment] = await q<{ id: string }>(
          `INSERT INTO payments (id, house_id, submitted_by, amount, method)
           VALUES (gen_random_uuid(), $1, app_user_id(), $2, 'cash') RETURNING id`,
          [HOUSES.one.id, amount],
        );
        await q('INSERT INTO payment_charges (payment_id, charge_id, amount) VALUES ($1, $2, $3)', [payment.id, charge.id, amount]);
      });
    await expect(insert(DEMO.residentA.id, charge.amount)).rejects.toThrow(/row-level security/);
    await expect(insert(DEMO.guard.id, 1)).rejects.toThrow(/row-level security/);
  });

  async function register(other: Awaited<ReturnType<typeof testContext>>, token: string, apartment: string, phone: string) {
    const res = await request(other.app).post('/api/residents').set('Authorization', token).send({
      fullName: 'Nuevo Vecino', building: 'B', apartment, relationship: 'owner', phone, password: 'temporal-123',
    });
    expect(res.status).toBe(201);
    return res.body as { id: string };
  }
  async function world() {
    const other = await testContext();
    const token = await other.login('admin');
    const call = (method: 'get' | 'post' | 'put', path: string, body?: object) =>
      request(other.app)[method](`/api/finance/${path}`).set('Authorization', token).send(body);
    const house = async (label: string) =>
      (await call('get', 'houses')).body.find((h: { label: string }) => h.label === label);
    await call('put', 'fee', { amount: 100, frequency: 'weekly', startsOn: '2026-02-02' });
    return { other, token, call, house };
  }

  it('un departamento debe solo desde el periodo en que se registra', async () => {
    const { other, token, call, house } = await world();
    await register(other, token, '1', '5511111111');
    expect(await house('Edificio B, Depto 1')).toMatchObject({ pendingCount: 1, overdueCount: 0 });
    expect(await house(HOUSES.one.label)).toMatchObject({ pendingCount: 5, overdueCount: 4 });
    await call('put', 'fee', { amount: 300, frequency: 'weekly', startsOn: '2026-02-02' });
    expect((await house('Edificio B, Depto 1')).pendingTotal).toBe(100);
    await other.db.close();
  });

  it('captura un adeudo anterior una sola vez y se cobra primero', async () => {
    const { other, token, call, house } = await world();
    await register(other, token, '1', '5511111111');
    const { id } = await house('Edificio B, Depto 1');
    const debt = { amount: 800, date: '2026-01-31' };
    expect((await call('post', `houses/${id}/previous-debt`, { ...debt, date: '2026-03-02' })).status).toBe(400);
    expect((await call('post', `houses/${id}/previous-debt`, debt)).status).toBe(201);
    expect((await call('post', `houses/${id}/previous-debt`, debt)).status).toBe(409);
    const [first] = (await call('get', `houses/${id}/charges`)).body;
    expect(first).toMatchObject({ previous: true, amount: 800, overdue: true, periodStart: '2026-01-31' });
    await other.db.close();
  });

  it('desactiva solo un departamento vacío, y al volver a ocuparlo no cobra el hueco', async () => {
    const { other, token, call, house } = await world();
    const resident = await register(other, token, '1', '5511111111');
    const { id } = await house('Edificio B, Depto 1');
    expect((await call('post', `houses/${id}/deactivate`)).status).toBe(409);
    await request(other.app).post(`/api/residents/${resident.id}/deactivate`).set('Authorization', token);
    expect((await call('post', `houses/${id}/deactivate`)).status).toBe(204);
    expect(await house('Edificio B, Depto 1')).toBeUndefined();
    other.clock.now = new Date('2026-03-23T16:00:00Z');
    const later = await other.login('admin');
    await register(other, later, '1', '5522222222');
    const res = await request(other.app).get(`/api/finance/houses/${id}/charges`).set('Authorization', later);
    expect(res.body.map((c: { periodStart: string }) => c.periodStart)).toEqual(['2026-03-23']);
    await other.db.close();
  });

  it.each([
    ['biweekly', '2026-01-20', ['2026-01-16', '2026-02-01', '2026-02-16', '2026-03-01']],
    ['monthly', '2026-01-20', ['2026-01-01', '2026-02-01', '2026-03-01']],
  ])('calcula periodos %s', async (frequency, startsOn, expected) => {
    const other = await testContext();
    const token = await other.login('admin');
    await request(other.app).put('/api/finance/fee').set('Authorization', token).send({ amount: 10, frequency, startsOn });
    const res = await request(other.app).get(`/api/finance/houses/${HOUSES.one.id}/charges`).set('Authorization', token);
    expect(res.body.map((c: { periodStart: string }) => c.periodStart)).toEqual(expected);
    await other.db.close();
  });
});
