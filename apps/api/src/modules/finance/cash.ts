import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Router } from 'express';
import {
  cancelExpenseSchema,
  expenseSchema,
  monthSchema,
  openingSchema,
  TIME_ZONE,
  type CashReport,
  type Expense,
} from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { idParam } from '../../request.js';
import { requireRole, sessionUser } from '../auth/session.js';

interface Options {
  db: Database;
  jwtSecret: string;
  uploadsDir: string;
  now: () => Date;
}

const MAX_RECEIPT = 5 * 1024 * 1024;
const localDay = (instant: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(instant);
const notFound = () => new HttpError(404, 'Egreso no encontrado');

/** La app siempre envía JPEG; se comprueba el contenido, no lo que diga el cliente. */
function decodeReceipt(base64: string): Buffer {
  const file = Buffer.from(base64, 'base64');
  if (file[0] !== 0xff || file[1] !== 0xd8 || file[2] !== 0xff) throw new HttpError(400, 'El comprobante debe ser una foto');
  if (file.length > MAX_RECEIPT) throw new HttpError(400, 'La foto es demasiado grande');
  return file;
}

async function readOpening(query: Query) {
  const [row] = await query<{ amount: number; date: string }>(
    'SELECT amount::float8 AS amount, opening_date::text AS date FROM cash_opening',
  );
  return row ?? null;
}

async function report(query: Query, month: string): Promise<CashReport> {
  const start = `${month}-01`;
  const opening = await readOpening(query);
  // Lo anterior al saldo inicial ya está contado en él.
  const since = opening?.date ?? '0001-01-01';
  const inMonth = `entry_date >= $1::date AND entry_date < ($1::date + interval '1 month') AND entry_date >= $2::date`;

  const income = await query<{ category: string; count: number; total: number }>(
    `SELECT category, count(*)::int AS count, sum(amount)::float8 AS total FROM ledger_entries
     WHERE kind = 'income' AND cancelled_at IS NULL AND ${inMonth} GROUP BY category ORDER BY category`,
    [start, since],
  );
  const expenses = await query<Expense>(
    `SELECT id, description AS concept, category, amount::float8 AS amount, entry_date::text AS date,
       cancel_reason AS "cancelReason"
     FROM ledger_entries WHERE kind = 'expense' AND ${inMonth} ORDER BY entry_date DESC, created_at DESC`,
    [start, since],
  );
  const [totals] = await query<{ income: number; expense: number; before: number }>(
    `SELECT
       coalesce(sum(amount) FILTER (WHERE kind = 'income' AND ${inMonth}), 0)::float8 AS income,
       coalesce(sum(amount) FILTER (WHERE kind = 'expense' AND ${inMonth}), 0)::float8 AS expense,
       coalesce(sum(CASE kind WHEN 'income' THEN amount ELSE -amount END)
         FILTER (WHERE entry_date < $1::date AND entry_date >= $2::date), 0)::float8 AS before
     FROM ledger_entries WHERE cancelled_at IS NULL`,
    [start, since],
  );

  // En meses anteriores al saldo inicial no se conoce el saldo.
  const known = opening && month >= opening.date.slice(0, 7);
  const cents = (amount: number) => Math.round(amount * 100);
  const balanceStart = known ? (cents(opening.amount) + cents(totals.before)) / 100 : null;
  const balanceEnd =
    balanceStart === null ? null : (cents(balanceStart) + cents(totals.income) - cents(totals.expense)) / 100;

  return {
    month,
    opening,
    balanceStart,
    balanceEnd,
    incomeTotal: totals.income,
    expenseTotal: totals.expense,
    income,
    expenses,
  };
}

export function cashRoutes({ db, jwtSecret, uploadsDir, now }: Options): Router {
  const router = Router();
  const admin = requireRole(db, jwtSecret, 'admin');

  router.get('/report', requireRole(db, jwtSecret, 'admin', 'resident'), async (req, res) => {
    const month = monthSchema.parse(req.query['month'] ?? localDay(now()).slice(0, 7));
    res.json(await db.asUser(sessionUser(req).id, (q) => report(q, month)));
  });

  router.post('/opening', admin, async (req, res) => {
    const { amount, date } = openingSchema.parse(req.body);
    if (date > localDay(now())) throw new HttpError(400, 'La fecha no puede ser futura');
    const added = await db.asUser(sessionUser(req).id, (q) =>
      q(
        `INSERT INTO cash_opening (amount, opening_date, recorded_by) VALUES ($1, $2, app_user_id())
         ON CONFLICT (id) DO NOTHING RETURNING id`,
        [amount, date],
      ),
    );
    if (!added.length) throw new HttpError(409, 'El saldo inicial ya está capturado');
    res.status(201).end();
  });

  router.post('/expenses', admin, async (req, res) => {
    const body = expenseSchema.parse(req.body);
    if (body.date > localDay(now())) throw new HttpError(400, 'La fecha no puede ser futura');
    const receipt = decodeReceipt(body.receipt);
    const id = randomUUID();
    const name = `${id}.jpg`;
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(join(uploadsDir, name), receipt);
    try {
      await db.asUser(sessionUser(req).id, async (q) => {
        const opening = await readOpening(q);
        if (!opening) throw new HttpError(409, 'Primero captura el saldo inicial');
        if (body.date < opening.date) throw new HttpError(400, 'La fecha es anterior al saldo inicial');
        await q(
          `INSERT INTO ledger_entries (id, kind, category, amount, description, entry_date, recorded_by, receipt_path)
           VALUES ($1, 'expense', $2, $3, $4, $5, app_user_id(), $6)`,
          [id, body.category, body.amount, body.concept, body.date, name],
        );
      });
    } catch (error) {
      await rm(join(uploadsDir, name), { force: true });
      throw error;
    }
    res.status(201).json({ id });
  });

  router.get('/expenses/:id/receipt', admin, async (req, res) => {
    const id = idParam(req.params['id'], notFound);
    const [row] = await db.asUser(sessionUser(req).id, (q) =>
      q<{ receipt_path: string }>(
        `SELECT receipt_path FROM ledger_entries WHERE id = $1 AND kind = 'expense' AND receipt_path IS NOT NULL`,
        [id],
      ),
    );
    if (!row) throw notFound();
    // La carpeta puede estar dentro de una oculta (.uploads).
    res.sendFile(resolve(uploadsDir, row.receipt_path), { dotfiles: 'allow' });
  });

  router.post('/expenses/:id/cancel', admin, async (req, res) => {
    const id = idParam(req.params['id'], notFound);
    const { reason } = cancelExpenseSchema.parse(req.body);
    const done = await db.asUser(sessionUser(req).id, (q) =>
      q(
        `UPDATE ledger_entries SET cancelled_at = now(), cancelled_by = app_user_id(), cancel_reason = $2
         WHERE id = $1 AND kind = 'expense' AND cancelled_at IS NULL RETURNING id`,
        [id, reason],
      ),
    );
    if (!done.length) throw new HttpError(409, 'Ese egreso no existe o ya está cancelado');
    res.status(204).end();
  });

  return router;
}
