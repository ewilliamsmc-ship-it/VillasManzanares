import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import {
  cancelExpenseSchema,
  expenseSchema,
  monthSchema,
  openingSchema,
  TIME_ZONE,
  type CashBalance,
  type CashReport,
  type Expense,
} from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { idParam } from '../../request.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { sendReceipt, withReceipt } from './receipts.js';

interface Options {
  db: Database;
  jwtSecret: string;
  uploadsDir: string;
  now: () => Date;
}

const localDay = (instant: Date) => new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE }).format(instant);
const notFound = () => new HttpError(404, 'Egreso no encontrado');

const cents = (amount: number) => Math.round(amount * 100);

/** La captura vigente de cada mes es la última que se hizo de él. */
const readBalances = (query: Query) =>
  query<CashBalance>(
    `SELECT DISTINCT ON (date_trunc('month', opening_date)) amount::float8 AS amount, opening_date::text AS date
     FROM cash_balances ORDER BY date_trunc('month', opening_date), id DESC`,
  );

/** Lo que entró menos lo que salió desde `from` y antes de `until`. */
async function movement(query: Query, from: string, until: string) {
  const [row] = await query<{ total: number }>(
    `SELECT coalesce(sum(CASE kind WHEN 'income' THEN amount ELSE -amount END), 0)::float8 AS total
     FROM ledger_entries WHERE cancelled_at IS NULL AND entry_date >= $1::date AND entry_date < $2::date`,
    [from, until],
  );
  return row.total;
}

async function report(query: Query, month: string): Promise<CashReport> {
  const start = `${month}-01`;
  const balances = await readBalances(query);
  const opening = balances[0] ?? null;
  const known = balances.filter((b) => b.date.slice(0, 7) <= month);
  const base = known.at(-1);
  const counted = base && base.date.slice(0, 7) === month ? base : null;
  const carried = async (from: CashBalance) => (cents(from.amount) + cents(await movement(query, from.date, start))) / 100;
  const previous = counted ? known.at(-2) : undefined;
  // Lo anterior al dinero contado ya está incluido en él.
  // Antes del primer saldo los movimientos se siguen viendo, sin saldo.
  const since = counted?.date ?? (base ? opening!.date : '0001-01-01');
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
  const [totals] = await query<{ income: number; expense: number }>(
    `SELECT
       coalesce(sum(amount) FILTER (WHERE kind = 'income'), 0)::float8 AS income,
       coalesce(sum(amount) FILTER (WHERE kind = 'expense'), 0)::float8 AS expense
     FROM ledger_entries WHERE cancelled_at IS NULL AND ${inMonth}`,
    [start, since],
  );

  const balanceStart = !base ? null : counted ? counted.amount : await carried(base);
  const balanceEnd =
    balanceStart === null ? null : (cents(balanceStart) + cents(totals.income) - cents(totals.expense)) / 100;

  return {
    month,
    opening,
    captured: counted && { ...counted, calculated: previous ? await carried(previous) : null },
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

  /** El dinero que había al empezar el mes en curso; se puede corregir durante ese mes. */
  router.post('/opening', admin, async (req, res) => {
    const { amount, month } = openingSchema.parse(req.body);
    const current = localDay(now()).slice(0, 7);
    // Una pantalla abierta desde el mes anterior guardaría su saldo como del nuevo.
    if (month !== current) throw new HttpError(409, 'Ya empezó otro mes. Recarga la página y captura el saldo del mes nuevo');
    const date = `${current}-01`;
    await db.asUser(sessionUser(req).id, (q) =>
      q('INSERT INTO cash_balances (amount, opening_date, recorded_by) VALUES ($1, $2, app_user_id())', [amount, date]),
    );
    res.status(201).end();
  });

  router.post('/expenses', admin, async (req, res) => {
    const body = expenseSchema.parse(req.body);
    if (body.date > localDay(now())) throw new HttpError(400, 'La fecha no puede ser futura');
    const id = randomUUID();
    await withReceipt(uploadsDir, body.receipt, id, (name) =>
      db.asUser(sessionUser(req).id, async (q) => {
        const [opening] = await readBalances(q);
        if (!opening) throw new HttpError(409, 'Primero captura el saldo de caja');
        if (body.date < opening.date) throw new HttpError(400, 'La fecha es anterior al primer saldo capturado');
        await q(
          `INSERT INTO ledger_entries (id, kind, category, amount, description, entry_date, recorded_by, receipt_path)
           VALUES ($1, 'expense', $2, $3, $4, $5, app_user_id(), $6)`,
          [id, body.category, body.amount, body.concept, body.date, name],
        );
      }),
    );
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
    sendReceipt(res, uploadsDir, row.receipt_path);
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
