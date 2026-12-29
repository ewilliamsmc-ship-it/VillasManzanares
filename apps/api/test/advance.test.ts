import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

describe('pagos por adelantado y captura de la mesa directiva', () => {
  // Lunes 2 de marzo de 2026. Se debe la semana anterior y la actual.
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  let guard: string;
  let resident: string;
  const fee = { amount: 150, frequency: 'weekly', startsOn: '2026-02-23' };

  const api = (method: 'get' | 'post' | 'put', path: string, token: string, body?: object) =>
    request(ctx.app)[method](`/api/finance/${path}`).set('Authorization', token).send(body);
  const start = async (frequency = fee.frequency) => {
    ctx = await testContext();
    [admin, guard, resident] = [await ctx.login('admin'), await ctx.login('guard'), await ctx.login('residentA')];
    await api('put', 'fee', admin, { ...fee, frequency });
  };
  beforeEach(() => start());
  afterEach(() => ctx.db.close());

  const houseId = HOUSES.one.id;
  const open = async () =>
    (await api('get', `houses/${houseId}/charges`, guard)).body as
      { id: string; status: string; periodStart: string; amount: number }[];
  const upcoming = async () =>
    (await api('get', `houses/${houseId}/advance`, guard)).body as { periodStart: string; amount: number }[];
  const owed = async () => (await open()).filter((c) => c.status === 'pending').map((c) => c.id);
  /** Lo que mostraría la pantalla al elegir `advance` periodos adelantados. */
  const screen = async (advance: number, chargeIds?: string[]) => {
    const ids = chargeIds ?? (await owed());
    const ahead = (await upcoming()).slice(0, advance);
    const due = (await open()).filter((c) => ids.includes(c.id));
    return {
      houseId,
      chargeIds: ids,
      advance,
      advanceFrom: ahead[0]?.periodStart ?? '2026-03-09',
      total: [...due, ...ahead].reduce((sum, c) => sum + c.amount, 0) || 1,
      requestId: randomUUID(),
    };
  };
  const pay = async (token: string, advance: number, chargeIds?: string[], receipt?: string) =>
    api('post', 'payments', token, { ...(await screen(advance, chargeIds)), receipt });
  const pending = async () => (await api('get', 'payments', admin)).body;
  const income = () => ctx.db.asOwner((q) => q('SELECT amount::float8 AS amount FROM ledger_entries'));

  it('ofrece hasta 12 periodos a partir del siguiente que no tiene cargo', async () => {
    const periods = await upcoming();
    expect(periods).toHaveLength(12);
    expect(periods[0]).toMatchObject({ periodStart: '2026-03-09', amount: 150 });
    expect((await api('get', `houses/${houseId}/advance`, resident)).status).toBe(403);
  });

  it('el vecino no adelanta desde la app', async () => {
    expect((await pay(resident, 1, undefined, PHOTO)).status).toBe(403);
    expect(await pending()).toEqual([]);
  });

  it('antes de adelantar hay que cubrir todo lo que se debe', async () => {
    const [first] = await owed();
    expect((await pay(guard, 1, [first])).status).toBe(409);
    expect((await pay(guard, 1, [])).status).toBe(409);
    expect(await open()).toHaveLength(2);
  });

  it('lo que cobra el guardia queda en revisión y al aprobar queda pagado', async () => {
    expect((await pay(guard, 2)).status).toBe(201);
    const [payment] = await pending();
    expect(payment).toMatchObject({ amount: 600, periods: 4, lastPeriod: '2026-03-22' });
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(204);
    expect(await owed()).toEqual([]);
    expect((await upcoming())[0].periodStart).toBe('2026-03-23');
    // Al llegar la semana adelantada no se vuelve a cobrar.
    ctx.clock.now = new Date('2026-03-09T16:00:00Z');
    expect(await owed()).toEqual([]);
  });

  it('al rechazar, lo que aún no empieza deja de deberse y lo ya iniciado se vuelve a cobrar', async () => {
    await pay(guard, 3);
    const [payment] = await pending();
    ctx.clock.now = new Date('2026-03-09T16:00:00Z');
    expect((await api('post', `payments/${payment.id}/reject`, admin, { reason: 'No llegó el efectivo' })).status).toBe(204);
    expect((await open()).map((c) => [c.periodStart, c.status])).toEqual([
      ['2026-02-23', 'pending'], ['2026-03-02', 'pending'], ['2026-03-09', 'pending'],
    ]);
    expect((await upcoming())[0].periodStart).toBe('2026-03-16');
  });

  it('no deja más de 12 periodos futuros, ni en varios cobros', async () => {
    expect((await pay(guard, 13)).status).toBe(400);
    expect((await pay(guard, 10)).status).toBe(201);
    expect(await upcoming()).toHaveLength(2);
    expect((await pay(guard, 3, [])).status).toBe(409);
    expect((await pay(guard, 2, [])).status).toBe(201);
    expect(await upcoming()).toEqual([]);
  });

  it('dos cobros simultáneos no adelantan dos veces', async () => {
    const [one, other] = [await screen(2), await screen(2)];
    const results = await Promise.all([api('post', 'payments', guard, one), api('post', 'payments', guard, other)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await pending()).toHaveLength(1);
  });

  it('sin adeudo, repetir o usar una pantalla vieja no registra otro adelanto', async () => {
    await pay(admin, 0);
    const shown = await screen(1, []);
    expect((await api('post', 'payments', admin, shown)).status).toBe(201);
    // Se perdió la respuesta: el mismo identificador, aunque la pantalla ya ofrezca el periodo siguiente.
    const retry = await api('post', 'payments', admin, { ...(await screen(1, [])), requestId: shown.requestId });
    expect(retry.status).toBe(409);
    expect(retry.body.message).toContain('ya se había registrado');
    // Otra persona con la pantalla anterior.
    expect((await api('post', 'payments', guard, { ...shown, requestId: randomUUID() })).status).toBe(409);
    expect(await income()).toHaveLength(2);
    expect((await upcoming())[0].periodStart).toBe('2026-03-16');
  });

  it('no registra un adelanto si la cuota cambió desde que se mostró el total', async () => {
    const shown = await screen(1);
    await api('put', 'fee', admin, { ...fee, amount: 200 });
    expect((await api('post', 'payments', guard, shown)).status).toBe(409);
    expect(await pending()).toEqual([]);
    expect((await upcoming())[0].periodStart).toBe('2026-03-09');
  });

  it('al rechazar, la semana ya iniciada conserva el monto del adelanto', async () => {
    await pay(guard, 2);
    const [payment] = await pending();
    ctx.clock.now = new Date('2026-03-09T16:00:00Z');
    await api('put', 'fee', admin, { ...fee, amount: 200 });
    await api('post', `payments/${payment.id}/reject`, admin, { reason: 'No llegó el efectivo' });
    expect((await open()).map((c) => [c.periodStart, c.amount])).toEqual([
      ['2026-02-23', 150], ['2026-03-02', 150], ['2026-03-09', 150],
    ]);
    expect((await upcoming())[0]).toMatchObject({ periodStart: '2026-03-16', amount: 200 });
  });

  it('lo que registra la mesa directiva queda aprobado y entra a caja una sola vez', async () => {
    expect((await pay(admin, 1)).status).toBe(201);
    expect(await pending()).toEqual([]);
    expect(await income()).toEqual([{ amount: 450 }]);
    expect(await owed()).toEqual([]);
    expect((await pay(admin, 0, [], PHOTO)).status).toBe(400);
  });

  it('subir la cuota no cambia lo que ya se pagó por adelantado', async () => {
    await pay(admin, 1);
    await api('put', 'fee', admin, { ...fee, amount: 200 });
    ctx.clock.now = new Date('2026-03-16T16:00:00Z');
    const charges = await open();
    expect(charges.filter((c) => c.status === 'pending').map((c) => [c.periodStart, c.amount])).toEqual([['2026-03-16', 200]]);
  });

  it.each([['biweekly', '2026-03-16'], ['monthly', '2026-04-01']])(
    'con cuota %s adelanta a partir del siguiente periodo',
    async (frequency, expected) => {
      await ctx.db.close();
      await start(frequency);
      await open();
      const periods = await upcoming();
      expect(periods).toHaveLength(12);
      expect(periods[0].periodStart).toBe(expected);
    },
  );
});
