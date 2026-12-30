import { readdir } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testContext } from './helpers.js';

const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

describe('caja', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  let resident: string;
  beforeAll(async () => {
    ctx = await testContext('2026-03-20T16:00:00Z');
    [admin, resident] = [await ctx.login('admin'), await ctx.login('residentA')];
  });
  afterAll(() => ctx.db.close());

  const get = (path: string, token: string) => request(ctx.app).get(`/api/finance/${path}`).set('Authorization', token);
  const post = (path: string, token: string, body: object) =>
    request(ctx.app).post(`/api/finance/${path}`).set('Authorization', token).send(body);
  const expense = { concept: 'Focos del pasillo', category: 'Mantenimiento', amount: 150.1, date: '2026-03-10', receipt: PHOTO };
  const income = (date: string, amount: number) =>
    ctx.db.asOwner((q) =>
      q(
        `INSERT INTO ledger_entries (kind, category, amount, entry_date, recorded_by)
         SELECT 'income', 'Cuota de vigilancia', $2, $1, id FROM users WHERE role = 'admin'`,
        [date, amount],
      ),
    );

  it('exige el saldo inicial antes de capturar egresos y no guarda la foto', async () => {
    expect((await post('expenses', admin, expense)).status).toBe(409);
    expect(await readdir(ctx.uploadsDir)).toEqual([]);
  });

  it('captura el saldo al empezar el mes', async () => {
    expect((await post('opening', admin, { amount: 1000, month: '2026-03' })).status).toBe(201);
  });

  it('valida el egreso y su comprobante', async () => {
    expect((await post('expenses', admin, { ...expense, date: '2026-02-28' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, date: '2026-03-21' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, receipt: '' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, receipt: Buffer.from('<html>').toString('base64') })).status).toBe(400);
    expect(await readdir(ctx.uploadsDir)).toEqual([]);
  });

  it('calcula el saldo del mes, sin contar lo anterior al saldo inicial', async () => {
    await income('2026-02-28', 999); // ya estaba en la caja
    await income('2026-03-06', 300.2);
    // Una foto real supera el límite general de 10 kB.
    const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200_000)]).toString('base64');
    expect((await post('expenses', admin, { ...expense, receipt: photo })).status).toBe(201);

    const march = (await get('report', resident)).body;
    expect(march).toMatchObject({
      month: '2026-03', balanceStart: 1000, incomeTotal: 300.2, expenseTotal: 150.1, balanceEnd: 1150.1,
      income: [{ category: 'Cuota de vigilancia', count: 1, total: 300.2 }],
    });
    expect((await get('report?month=2026-04', resident)).body).toMatchObject({ balanceStart: 1150.1, balanceEnd: 1150.1 });
    expect((await get('report?month=2026-02', resident)).body).toMatchObject({ balanceStart: null, balanceEnd: null });
    // Lo anterior al primer saldo se sigue viendo, sin saldo.
    expect((await get('report?month=2026-02', resident)).body).toMatchObject({ incomeTotal: 999, balanceEnd: null });
    expect((await get('report?month=marzo', resident)).status).toBe(400);
  });

  it('un egreso cancelado sigue a la vista y deja de restar', async () => {
    const [{ id }] = (await get('report', admin)).body.expenses;
    expect((await post(`expenses/${id}/cancel`, admin, { reason: 'Capturado dos veces' })).status).toBe(204);
    expect((await post(`expenses/${id}/cancel`, admin, { reason: 'Otra vez' })).status).toBe(409);
    const march = (await get('report', resident)).body;
    expect(march).toMatchObject({ expenseTotal: 0, balanceEnd: 1300.2 });
    expect(march.expenses).toMatchObject([{ id, cancelReason: 'Capturado dos veces' }]);
  });

  it('cada mes se puede contar de nuevo, se corrige y la diferencia queda a la vista', async () => {
    ctx.clock.now = new Date('2026-04-02T16:00:00Z');
    const [later, neighbor] = [await ctx.login('admin'), await ctx.login('residentA')];
    // Sin contar, abril arrastra lo de marzo.
    expect((await get('report', neighbor)).body).toMatchObject({ balanceStart: 1300.2, captured: null });
    expect((await post('opening', later, { amount: 9, month: '2026-03' })).status).toBe(409);
    expect((await post('opening', later, { amount: 1200, month: '2026-04' })).status).toBe(201);
    expect((await post('opening', later, { amount: 1250, month: '2026-04' })).status).toBe(201);
    await income('2026-04-02', 100);
    expect((await get('report', neighbor)).body).toMatchObject({
      balanceStart: 1250, balanceEnd: 1350, captured: { amount: 1250, date: '2026-04-01', calculated: 1300.2 },
    });
    // Los meses anteriores no cambian y el siguiente parte de lo contado.
    expect((await get('report?month=2026-03', neighbor)).body).toMatchObject({ balanceStart: 1000, balanceEnd: 1300.2 });
    expect((await get('report?month=2026-05', neighbor)).body).toMatchObject({ balanceStart: 1350, captured: null });
    // Las capturas no se editan ni se borran.
    await expect(ctx.db.asOwner((q) => q('SELECT count(*)::int AS n FROM cash_balances'))).resolves.toEqual([{ n: 3 }]);
    await expect(ctx.db.asUser(null, (q) => q('DELETE FROM cash_balances'))).rejects.toThrow();
    ctx.clock.now = new Date('2026-03-20T16:00:00Z');
  });

  it('solo el administrador captura y ve comprobantes; el guardia no ve la caja', async () => {
    const guard = await ctx.login('guard');
    const [{ id }] = (await get('report', admin)).body.expenses;
    const receipt = await get(`expenses/${id}/receipt`, admin);
    expect(receipt.status).toBe(200);
    expect(receipt.headers['content-type']).toBe('image/jpeg');
    expect((await get(`expenses/${id}/receipt`, resident)).status).toBe(403);
    expect((await post('expenses', resident, expense)).status).toBe(403);
    expect((await post('opening', resident, { amount: 1, month: '2026-03' })).status).toBe(403);
    expect((await get('report', guard)).status).toBe(403);
    await expect(ctx.db.asUser(null, (q) => q('DELETE FROM ledger_entries'))).rejects.toThrow();
  });
});
