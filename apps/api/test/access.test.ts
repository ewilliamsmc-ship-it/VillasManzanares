import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEMO, HOUSES } from '../db/seed/users.js';
import { testContext } from './helpers.js';

const START = new Date('2026-03-02T16:00:00Z'); // lunes 10:00 local

describe('validación en caseta', () => {
  let ctx: Awaited<ReturnType<typeof testContext>>;
  let resident: string;
  let guard: string;
  beforeAll(async () => {
    ctx = await testContext();
    [resident, guard] = [await ctx.login('residentA'), await ctx.login('guard')];
  });
  beforeEach(() => { ctx.clock.now = START; });
  afterAll(() => ctx.db.close());

  async function newPass() {
    const pass = await request(ctx.app).post('/api/passes').set('Authorization', resident).send({
      kind: 'temporary', houseId: HOUSES.one.id, visitorName: 'Ana', validFrom: '2026-03-02T09:00', validUntil: '2026-03-02T18:00',
    });
    const { body } = await request(ctx.app).get(`/api/passes/${pass.body.id}/code`).set('Authorization', resident);
    return { id: pass.body.id as string, code: body.code as string };
  }
  const post = (path: string, body: object, token = guard) =>
    request(ctx.app).post(`/api/access/${path}`).set('Authorization', token).send(body);
  const logs = (passId: string) =>
    ctx.db.asOwner((q) =>
      q<{ action: string; result: string }>('SELECT action, result FROM access_logs WHERE pass_id = $1 ORDER BY occurred_at', [passId]),
    );

  it('autoriza un pase vigente, aun tecleado en minúsculas y sin guiones', async () => {
    const { id, code } = await newPass();
    const res = await post('validate', { code: code.replaceAll('-', '').toLowerCase() });
    expect(res.body).toMatchObject({ result: 'granted', pass: { id, visitorName: 'Ana', houseLabel: 'Edificio A, Depto 101' }, hasOpenEntry: false });
    expect(await logs(id)).toEqual([{ action: 'validate', result: 'granted' }]);
  });

  it('informa aún no vigente y vencido', async () => {
    const { code } = await newPass();
    ctx.clock.now = new Date('2026-03-02T14:00:00Z');
    expect((await post('validate', { code })).body.result).toBe('not_yet_valid');
    ctx.clock.now = new Date('2026-03-03T01:00:00Z');
    expect((await post('validate', { code })).body.result).toBe('expired');
    ctx.clock.now = START;
    const { id, code: other } = await newPass();
    ctx.clock.now = new Date('2026-03-03T01:00:00Z');
    await post('validate', { code: other });
    expect(await logs(id)).toEqual([{ action: 'validate', result: 'expired' }]);
  });

  it('informa fuera de horario y lo deja en bitácora', async () => {
    const pass = await request(ctx.app).post('/api/passes').set('Authorization', resident).send({
      kind: 'recurring', houseId: HOUSES.one.id, visitorName: 'Jardinero', fromDate: '2026-03-02',
      untilDate: '2026-03-31', weekdays: [2], dailyStart: '08:00', dailyEnd: '14:00',
    });
    const { body } = await request(ctx.app).get(`/api/passes/${pass.body.id}/code`).set('Authorization', resident);
    expect((await post('validate', { code: body.code })).body.result).toBe('outside_schedule');
    expect(await logs(pass.body.id)).toEqual([{ action: 'validate', result: 'outside_schedule' }]);
  });

  it.each([
    ['la casa se desactiva', 'UPDATE houses SET is_active = false', 'UPDATE houses SET is_active = true'],
    ['quien lo creó se desactiva', "UPDATE users SET is_active = false WHERE role = 'resident'", 'UPDATE users SET is_active = true'],
  ])('deja de autorizar cuando %s', async (_case, disable, restore) => {
    const { code } = await newPass();
    await ctx.db.asOwner((q) => q(disable));
    expect((await post('validate', { code })).body.result).toBe('revoked');
    await ctx.db.asOwner((q) => q(restore));
    expect((await post('validate', { code })).body.result).toBe('granted');
  });

  it('el guardia no lee datos de contacto y una revocación no se deshace', async () => {
    expect(await ctx.db.asUser(DEMO.guard.id, (q) => q('SELECT id FROM users'))).toHaveLength(1);
    const { id } = await newPass();
    await request(ctx.app).post(`/api/passes/${id}/revoke`).set('Authorization', resident);
    const undone = await ctx.db.asUser(DEMO.residentA.id, (q) =>
      q('UPDATE visit_passes SET revoked_at = NULL, revoked_by = app_user_id() WHERE id = $1 RETURNING id', [id]));
    expect(undone).toEqual([]);
  });

  it('registra códigos desconocidos', async () => {
    const res = await post('validate', { code: '0000-0000-0000-0000' });
    expect(res.body).toMatchObject({ result: 'unknown_code', pass: null });
    const rows = await ctx.db.asOwner((q) => q(`SELECT 1 FROM access_logs WHERE result = 'unknown_code' AND pass_id IS NULL`));
    expect(rows).toHaveLength(1);
  });

  it('rechaza la entrada con un pase revocado y lo deja en bitácora', async () => {
    const { id, code } = await newPass();
    await request(ctx.app).post(`/api/passes/${id}/revoke`).set('Authorization', resident);
    expect((await post('validate', { code })).body.result).toBe('revoked');
    const res = await post('register', { passId: id, direction: 'entry' });
    expect(res.body).toMatchObject({ registered: false, result: 'revoked' });
    expect(await logs(id)).toContainEqual({ action: 'entry', result: 'revoked' });
  });

  it('no duplica la entrada por un doble toque y permite salir con el pase vencido', async () => {
    const { id } = await newPass();
    const entry = () => post('register', { passId: id, direction: 'entry' });
    const [first, second] = await Promise.all([entry(), entry()]);
    expect([first.body.registered, second.body.registered]).toEqual([true, true]);
    expect(await logs(id)).toHaveLength(1);

    ctx.clock.now = new Date('2026-03-03T01:00:00Z');
    const exit = await post('register', { passId: id, direction: 'exit' });
    expect(exit.body).toMatchObject({ registered: true, hasOpenEntry: false });
    ctx.clock.now = new Date('2026-03-03T01:05:00Z');
    expect((await post('register', { passId: id, direction: 'exit' })).status).toBe(409);
  });

  it('solo el guardia valida, y el vecino ve la bitácora de su casa', async () => {
    const { code } = await newPass();
    expect((await post('validate', { code }, resident)).status).toBe(403);
    expect((await ctx.db.asUser(DEMO.residentA.id, (q) => q('SELECT id FROM access_logs'))).length).toBeGreaterThan(0);
    expect(await ctx.db.asUser(DEMO.residentB.id, (q) => q('SELECT id FROM access_logs'))).toEqual([]);
  });

  it('la bitácora no se puede alterar', async () => {
    await expect(ctx.db.asUser(DEMO.guard.id, (q) => q('DELETE FROM access_logs'))).rejects.toThrow(/permission denied/);
  });
});
