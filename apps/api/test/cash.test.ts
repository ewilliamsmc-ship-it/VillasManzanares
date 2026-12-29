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

  it('captura el saldo inicial una sola vez', async () => {
    expect((await post('opening', admin, { amount: 1000, date: '2026-04-01' })).status).toBe(400);
    expect((await post('opening', admin, { amount: 1000, date: '2026-03-05' })).status).toBe(201);
    expect((await post('opening', admin, { amount: 5, date: '2026-03-05' })).status).toBe(409);
  });

  it('valida el egreso y su comprobante', async () => {
    expect((await post('expenses', admin, { ...expense, date: '2026-03-04' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, date: '2026-03-21' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, receipt: '' })).status).toBe(400);
    expect((await post('expenses', admin, { ...expense, receipt: Buffer.from('<html>').toString('base64') })).status).toBe(400);
    expect(await readdir(ctx.uploadsDir)).toEqual([]);
  });

  it('calcula el saldo del mes, sin contar lo anterior al saldo inicial', async () => {
    await income('2026-03-01', 999); // ya estaba en la caja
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

  it('solo el administrador captura y ve comprobantes; el guardia no ve la caja', async () => {
    const guard = await ctx.login('guard');
    const [{ id }] = (await get('report', admin)).body.expenses;
    const receipt = await get(`expenses/${id}/receipt`, admin);
    expect(receipt.status).toBe(200);
    expect(receipt.headers['content-type']).toBe('image/jpeg');
    expect((await get(`expenses/${id}/receipt`, resident)).status).toBe(403);
    expect((await post('expenses', resident, expense)).status).toBe(403);
    expect((await post('opening', resident, { amount: 1, date: '2026-03-05' })).status).toBe(403);
    expect((await get('report', guard)).status).toBe(403);
    await expect(ctx.db.asUser(null, (q) => q('DELETE FROM ledger_entries'))).rejects.toThrow();
  });
});
