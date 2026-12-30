import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEMO, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

describe('cuotas extraordinarias', () => {
  // Lunes 2 de marzo de 2026, sin cuota periódica salvo que la prueba la configure.
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let admin: string;
  let guard: string;
  let resident: string;
  beforeEach(async () => {
    ctx = await testContext();
    [admin, guard, resident] = [await ctx.login('admin'), await ctx.login('guard'), await ctx.login('residentA')];
  });
  afterEach(() => ctx.db.close());

  const api = (method: 'get' | 'post' | 'put', path: string, token: string, body?: object) =>
    request(ctx.app)[method](`/api/finance/${path}`).set('Authorization', token).send(body);
  const pumps = { name: 'Bombas de agua', amount: 500, dueDate: '2026-03-02' };
  const create = (body: object = pumps) => api('post', 'extra-fees', admin, body);
  const list = async () => (await api('get', 'extra-fees', admin)).body;
  const open = async (houseId: string = HOUSES.one.id) =>
    (await api('get', `houses/${houseId}/charges`, guard)).body as
      { id: string; status: string; concept: string | null; previous: boolean; overdue: boolean }[];
  const pay = async (token: string, receipt?: string, chargeIds?: string[]) =>
    api('post', 'payments', token, { houseId: HOUSES.one.id, chargeIds: chargeIds ?? (await open()).map((c) => c.id), receipt });
  const house = async () =>
    (await api('get', 'houses', admin)).body.find((h: { id: string }) => h.id === HOUSES.one.id);

  it('se ofrece una vez a cada departamento activo y nunca es adeudo', async () => {
    await ctx.db.asOwner((q) => q('UPDATE houses SET is_active = false WHERE id = $1', [HOUSES.two.id]));
    expect((await create()).status).toBe(201);
    expect(await open()).toMatchObject([{ concept: 'Bombas de agua', previous: false, overdue: false }]);
    expect(await list()).toMatchObject([{ name: 'Bombas de agua', houses: 1, paid: 0, pending: 1, cancelled: false }]);
    ctx.clock.now = new Date('2026-03-03T16:00:00Z');
    expect((await open())[0].overdue).toBe(false);
    expect(await house()).toMatchObject({ pendingCount: 0, pendingTotal: 0, overdueCount: 0, overdueTotal: 0 });
  });

  it('no se crea dos veces, ni vencida, ni por quien no es administrador', async () => {
    expect((await create({ ...pumps, dueDate: '2026-03-01' })).status).toBe(400);
    expect((await api('post', 'extra-fees', guard, pumps)).status).toBe(403);
    expect((await api('get', 'extra-fees', resident)).status).toBe(403);
    await expect(ctx.db.asUser(DEMO.residentA.id, (q) =>
      q(`INSERT INTO extra_fees (name, amount, due_date, created_by) VALUES ('X', 1, '2026-03-02', app_user_id())`)),
    ).rejects.toThrow();
    expect((await create()).status).toBe(201);
    expect((await create({ ...pumps, name: 'BOMBAS DE AGUA' })).status).toBe(409);
    expect(await open()).toHaveLength(1);
  });

  it('convive con un adeudo anterior y una cuota de la misma fecha, y cada concepto entra aparte a la caja', async () => {
    await api('put', 'fee', admin, { amount: 150, frequency: 'weekly', startsOn: '2026-03-02' });
    await api('post', `houses/${HOUSES.one.id}/previous-debt`, admin, { amount: 80, date: '2026-03-01' });
    await create();
    expect(await open()).toHaveLength(3);
    expect((await pay(resident, PHOTO)).status).toBe(201);
    const [payment] = (await api('get', 'payments', admin)).body;
    expect(payment).toMatchObject({ amount: 730, periods: 2, extras: 'Bombas de agua' });
    expect((await api('post', `payments/${payment.id}/approve`, admin)).status).toBe(204);
    const income = await ctx.db.asOwner((q) =>
      q('SELECT category, amount::float8 AS amount FROM ledger_entries ORDER BY category'));
    expect(income).toEqual([
      { category: 'Cuota de vigilancia', amount: 230 },
      { category: 'Extraordinaria: Bombas de agua', amount: 500 },
    ]);
    expect((await api('get', 'statement', resident)).body.every((c: { status: string }) => c.status === 'paid')).toBe(true);
  });

  it('se paga sin cubrir antes los periodos, y los periodos sin pagarla', async () => {
    await api('put', 'fee', admin, { amount: 150, frequency: 'weekly', startsOn: '2026-02-23' });
    await create();
    const charges = await open();
    const extra = charges.filter((c) => c.concept).map((c) => c.id);
    const [oldest, newest] = charges.filter((c) => !c.concept).map((c) => c.id);
    // Los periodos siguen en orden aunque se marque la extraordinaria.
    expect((await pay(guard, undefined, [newest, ...extra])).status).toBe(409);
    expect((await pay(guard, undefined, extra)).status).toBe(201);
    expect((await pay(guard, undefined, [oldest])).status).toBe(201);
  });

  it('no hace falta pagarla para adelantar, y puede ir en el mismo cobro', async () => {
    await api('put', 'fee', admin, { amount: 150, frequency: 'weekly', startsOn: '2026-03-02' });
    await create();
    const charges = await open();
    const regular = charges.filter((c) => !c.concept).map((c) => c.id);
    const ahead = { houseId: HOUSES.one.id, advance: 1, advanceFrom: '2026-03-09' };
    const both = await api('post', 'payments', admin, { ...ahead, chargeIds: charges.map((c) => c.id), total: 800,
      requestId: '11111111-1111-4111-8111-111111111111' });
    expect(both.status).toBe(201);
    await api('post', 'extra-fees', admin, { ...pumps, name: 'Pintura' });
    const without = await api('post', 'payments', guard, { ...ahead, chargeIds: [], advanceFrom: '2026-03-16', total: 150,
      requestId: '22222222-2222-4222-8222-222222222222' });
    expect(without.status).toBe(201);
    expect(regular).toHaveLength(1);
  });

  it('al cancelar condona lo que falta y conserva lo pagado; con cobros por aprobar no deja', async () => {
    await create();
    const [{ id }] = await list();
    await pay(guard);
    expect((await api('post', `extra-fees/${id}/cancel`, admin)).status).toBe(409);
    const [payment] = (await api('get', 'payments', admin)).body;
    await api('post', `payments/${payment.id}/approve`, admin);
    expect((await api('post', `extra-fees/${id}/cancel`, admin)).status).toBe(204);
    expect(await open(HOUSES.two.id)).toEqual([]);
    expect(await list()).toMatchObject([{ cancelled: true, paid: 1, pending: 0 }]);
    expect((await api('post', `extra-fees/${id}/cancel`, admin)).status).toBe(409);
    // Cancelada, se puede volver a crear con el mismo nombre.
    expect((await create()).status).toBe(201);
  });
});
