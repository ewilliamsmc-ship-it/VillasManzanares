import { readdir } from 'node:fs/promises';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

describe('transferencias', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  let guard: string;
  let resident: string;
  beforeAll(async () => {
    ctx = await testContext();
    [admin, guard, resident] = [await ctx.login('admin'), await ctx.login('guard'), await ctx.login('residentA')];
    await api('put', 'fee', admin, { amount: 150, frequency: 'weekly', startsOn: '2026-02-11' });
  });
  afterAll(() => ctx.db.close());

  const api = (method: 'get' | 'post' | 'put', path: string, token: string, body?: object) =>
    request(ctx.app)[method](`/api/finance/${path}`).set('Authorization', token).send(body);
  const open = async (houseId: string = HOUSES.one.id) =>
    (await api('get', `houses/${houseId}/charges`, guard)).body as { id: string; status: string }[];
  const transfer = async (token: string, houseId: string, chargeIds: string[], receipt: string = PHOTO) =>
    api('post', 'payments', token, { houseId, chargeIds, receipt });

  it('el administrador captura la cuenta y el vecino la ve, pero no la cambia', async () => {
    // CLABE de ejemplo con dígito verificador correcto.
    const account = { bank: 'Banco Demo', holder: 'Asociación Villas', clabe: '002 010 07777777777 1' };
    expect((await api('get', 'account', resident)).body).toEqual({ account: null });
    expect((await api('put', 'account', admin, { ...account, clabe: '002010077777777772' })).status).toBe(400);
    expect((await api('put', 'account', resident, account)).status).toBe(403);
    expect((await api('put', 'account', admin, account)).status).toBe(200);
    expect((await api('put', 'account', admin, { ...account, bank: 'Otro Banco' })).status).toBe(200);
    expect((await api('get', 'account', resident)).body.account).toEqual({
      bank: 'Otro Banco', holder: 'Asociación Villas', clabe: '002010077777777771',
    });
    expect((await api('get', 'account', guard)).status).toBe(403);
    // El historial conserva las dos capturas y solo el administrador ve quién hizo la última.
    expect((await api('get', 'account', admin)).body.account).toMatchObject({ bank: 'Otro Banco', updatedBy: 'Mesa Directiva' });
    const history = await ctx.db.asOwner((q) => q('SELECT bank FROM bank_account_history ORDER BY id'));
    expect(history).toEqual([{ bank: 'Banco Demo' }, { bank: 'Otro Banco' }]);
  });

  it('la base no deja cambiar la cuenta ni ligar periodos ajenos, aunque falle la API', async () => {
    const add = (userId: string) =>
      ctx.db.asUser(userId, (q) =>
        q(`INSERT INTO bank_account_history (bank, holder, clabe, updated_by)
           VALUES ('X', 'Y', '002010077777777771', app_user_id())`));
    await expect(add(DEMO.residentA.id)).rejects.toThrow();
    await expect(add(DEMO.guard.id)).rejects.toThrow();
    await expect(ctx.db.asUser(DEMO.admin.id, (q) => q('DELETE FROM bank_account_history'))).rejects.toThrow();
    await expect(ctx.db.asUser(DEMO.admin.id, (q) => q(`UPDATE bank_account_history SET clabe = clabe`))).rejects.toThrow();
    expect(await ctx.db.asUser(DEMO.guard.id, (q) => q('SELECT * FROM bank_account_history'))).toEqual([]);

    const [other] = await open(HOUSES.two.id);
    await expect(
      ctx.db.asUser(DEMO.residentA.id, async (q) => {
        const [payment] = await q<{ id: string }>(
          `INSERT INTO payments (id, house_id, submitted_by, amount, method, receipt_path)
           VALUES (gen_random_uuid(), $1, app_user_id(), 150, 'transfer', 'x.jpg') RETURNING id`,
          [HOUSES.one.id],
        );
        await q('INSERT INTO payment_charges (payment_id, charge_id, amount) VALUES ($1, $2, 150)', [payment.id, other.id]);
      }),
    ).rejects.toThrow(/payment_charges/);
  });

  it('el vecino exige comprobante y no paga departamentos ajenos', async () => {
    const [mine] = await open();
    const [other] = await open(HOUSES.two.id);
    expect((await api('post', 'payments', resident, { houseId: HOUSES.one.id, chargeIds: [mine.id] })).status).toBe(400);
    expect((await transfer(resident, HOUSES.two.id, [other.id])).status).toBe(409);
    expect((await transfer(resident, HOUSES.one.id, [mine.id], Buffer.from('hola').toString('base64'))).status).toBe(400);
    expect(await readdir(ctx.uploadsDir)).toEqual([]);
  });

  it('el vecino envía, el administrador ve la foto y al aprobar queda pagado', async () => {
    const [first] = await open();
    // Una foto real supera el límite general de 10 kB.
    const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200_000)]).toString('base64');
    expect((await transfer(resident, HOUSES.one.id, [first.id], photo)).status).toBe(201);
    expect((await transfer(resident, HOUSES.one.id, [first.id])).status).toBe(409);

    const [payment] = (await api('get', 'payments', admin)).body;
    expect(payment).toMatchObject({ method: 'transfer', amount: 150 });
    const receipt = await api('get', `payments/${payment.id}/receipt`, admin);
    expect(receipt.headers['content-type']).toBe('image/jpeg');
    expect((await api('get', `payments/${payment.id}/receipt`, resident)).status).toBe(403);
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(204);
    expect((await api('get', 'payments/mine', resident)).body).toMatchObject([{ status: 'approved', amount: 150 }]);
  });

  it('el vecino ve por qué se rechazó y puede reenviar', async () => {
    const [first] = await open();
    await transfer(resident, HOUSES.one.id, [first.id]);
    const [payment] = (await api('get', 'payments', admin)).body;
    await api('post', `payments/${payment.id}/reject`, admin, { reason: 'No aparece en el banco' });
    const [latest] = (await api('get', 'payments/mine', resident)).body;
    expect(latest).toMatchObject({ status: 'rejected', rejectionReason: 'No aparece en el banco' });
    expect((await transfer(resident, HOUSES.one.id, [first.id])).status).toBe(201);
  });

  it('no aprueba un cobro si el periodo ya no está pendiente', async () => {
    const [payment] = (await api('get', 'payments', admin)).body;
    await ctx.db.asOwner((q) =>
      q(`UPDATE charges SET status = 'paid' WHERE id IN (SELECT charge_id FROM payment_charges WHERE payment_id = $1)`, [payment.id]));
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(409);
    expect((await api('get', 'payments', admin)).body).toHaveLength(1);
    await ctx.db.asOwner((q) =>
      q(`UPDATE charges SET status = 'pending' WHERE id IN (SELECT charge_id FROM payment_charges WHERE payment_id = $1)`, [payment.id]));
  });

  it('el guardia también puede subir una transferencia', async () => {
    const [other] = await open(HOUSES.two.id);
    expect((await transfer(guard, HOUSES.two.id, [other.id])).status).toBe(201);
    const methods = (await api('get', 'payments', admin)).body.map((p: { method: string }) => p.method);
    expect(methods).toContain('transfer');
    // El vecino solo ve las de su departamento.
    const mine = (await api('get', 'payments/mine', resident)).body;
    expect(mine).toHaveLength(3);
    expect(new Set(mine.map((p: { houseLabel: string }) => p.houseLabel)).size).toBe(1);
  });
});
