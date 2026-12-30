import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  bankAccountSchema,
  extraFeeSchema,
  feeSchema,
  previousDebtSchema,
  rejectPaymentSchema,
  submitPaymentSchema,
  TIME_ZONE,
  type BankAccount,
  type Charge,
  type ExtraFee,
  type Fee,
  type HouseBalance,
  type MyPayment,
  type Payment,
  type UpcomingPeriod,
} from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { sendReceipt, withReceipt } from './receipts.js';

interface Options {
  db: Database;
  jwtSecret: string;
  uploadsDir: string;
  now: () => Date;
}

const today = (param: string) => `(${param}::timestamptz AT TIME ZONE '${TIME_ZONE}')::date`;

const IN_REVIEW = `EXISTS (SELECT 1 FROM payment_charges pc JOIN payments p ON p.id = pc.payment_id
  WHERE pc.charge_id = c.id AND p.status = 'submitted')`;

/** `$1` es el instante actual y `$2` la casa (nulo para todas las visibles). */
const CHARGES = `
  SELECT c.id, c.house_id AS "houseId", h.label AS "houseLabel", c.period_start::text AS "periodStart",
    c.period_end::text AS "periodEnd", c.amount::float8 AS amount, c.fee_id IS NULL AND c.extra_id IS NULL AS previous,
    (SELECT e.name FROM extra_fees e WHERE e.id = c.extra_id) AS concept,
    CASE WHEN c.status = 'pending' AND ${IN_REVIEW} THEN 'in_review' ELSE c.status END AS status,
    c.status = 'pending' AND c.extra_id IS NULL AND c.period_end < ${today('$1')} AS overdue
  FROM charges c JOIN houses h ON h.id = c.house_id
  WHERE ($2::uuid IS NULL OR c.house_id = $2)`;

const id = (value: unknown, what: string) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw new HttpError(404, `${what} no encontrado`);
  return parsed.data;
};

const generate = (query: Query, at: Date) => query(`SELECT generate_charges(${today('$1')})`, [at]);

/** Serializa los movimientos de una casa; el id puede llegar en mayúsculas. */
const lockHouse = (query: Query, houseId: string) =>
  query('SELECT pg_advisory_xact_lock(hashtext($1))', [`dues:${houseId.toLowerCase()}`]);

/** Los mismos candados de `lockHouse`, en orden, para un cambio que toca varios departamentos. */
const lockHouses = (query: Query, where: string, params: unknown[] = []) =>
  query(
    `SELECT pg_advisory_xact_lock(hashtext('dues:' || h.id::text))
     FROM (SELECT id FROM houses WHERE ${where} ORDER BY id) h`,
    params,
  );

export function financeRoutes({ db, jwtSecret, uploadsDir, now }: Options): Router {
  const router = Router();
  const admin = requireRole(db, jwtSecret, 'admin');
  const guard = requireRole(db, jwtSecret, 'guard');
  const staff = requireRole(db, jwtSecret, 'admin', 'guard');

  router.get('/statement', requireRole(db, jwtSecret, 'resident'), async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, async (q) => {
      const at = now();
      await generate(q, at);
      return q<Charge>(`${CHARGES} ORDER BY c.period_start DESC, h.label`, [at, null]);
    });
    res.json(rows);
  });

  const readFee = async (q: Query): Promise<Fee | null> => {
    const [fee] = await q<Fee>(
      `SELECT amount::float8 AS amount, frequency, starts_on::text AS "startsOn",
         EXISTS (SELECT 1 FROM charges WHERE fee_id = fees.id) AS locked
       FROM fees ORDER BY created_at LIMIT 1`,
    );
    return fee ?? null;
  };

  router.get('/fee', admin, async (req, res) => {
    res.json({ fee: await db.asUser(sessionUser(req).id, readFee) });
  });

  router.put('/fee', admin, async (req, res) => {
    const body = feeSchema.parse(req.body);
    const at = now();
    const earliest = new Date(at.getTime() - 731 * 86_400_000).toISOString().slice(0, 10);
    const fee = await db.asUser(sessionUser(req).id, async (q) => {
      await q(`SELECT pg_advisory_xact_lock(hashtext('dues:fee'))`);
      // Los periodos ya transcurridos conservan el monto anterior.
      await generate(q, at);
      const current = await readFee(q);
      // Solo se limita una fecha nueva: la ya guardada envejece y debe poder reenviarse.
      if (body.startsOn !== current?.startsOn && body.startsOn < earliest) {
        throw new HttpError(400, 'La fecha de inicio no puede ser de hace más de dos años');
      }
      if (!current) {
        await q(`INSERT INTO fees (name, amount, frequency, starts_on) VALUES ('Vigilancia', $1, $2, $3)`, [
          body.amount,
          body.frequency,
          body.startsOn,
        ]);
      } else if (current.locked && (current.frequency !== body.frequency || current.startsOn !== body.startsOn)) {
        throw new HttpError(409, 'Ya hay cargos: solo puedes cambiar el monto');
      } else {
        await q('UPDATE fees SET amount = $1, frequency = $2, starts_on = $3', [
          body.amount,
          body.frequency,
          body.startsOn,
        ]);
      }
      await generate(q, at);
      return readFee(q);
    });
    res.json({ fee });
  });

  /** Solo el administrador ve quién hizo el último cambio. */
  const readAccount = async (q: Query, audit: boolean): Promise<BankAccount | null> => {
    const [account] = await q<BankAccount>(
      audit
        ? `SELECT a.bank, a.holder, a.clabe, a.updated_at AS "updatedAt", u.full_name AS "updatedBy"
           FROM bank_account_history a JOIN users u ON u.id = a.updated_by ORDER BY a.id DESC LIMIT 1`
        : 'SELECT bank, holder, clabe FROM bank_account_history ORDER BY id DESC LIMIT 1',
    );
    return account ?? null;
  };

  router.get('/account', requireRole(db, jwtSecret, 'admin', 'resident'), async (req, res) => {
    const { id: userId, role } = sessionUser(req);
    res.json({ account: await db.asUser(userId, (q) => readAccount(q, role === 'admin')) });
  });

  router.put('/account', admin, async (req, res) => {
    const { bank, holder, clabe } = bankAccountSchema.parse(req.body);
    const account = await db.asUser(sessionUser(req).id, async (q) => {
      await q('INSERT INTO bank_account_history (bank, holder, clabe, updated_by) VALUES ($1, $2, $3, app_user_id())', [
        bank,
        holder,
        clabe,
      ]);
      return readAccount(q, true);
    });
    res.json({ account });
  });

  router.get('/houses', staff, async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, async (q) => {
      const at = now();
      await generate(q, at);
      return q<HouseBalance>(
        `WITH c AS (${CHARGES})
         SELECT h.id, h.label,
           (SELECT string_agg(u.full_name, ', ' ORDER BY u.full_name) FROM house_members m
              JOIN users u ON u.id = m.user_id AND u.is_active WHERE m.house_id = h.id) AS residents,
           count(*) FILTER (WHERE c.status = 'pending' AND c.concept IS NULL)::int AS "pendingCount",
           coalesce(sum(c.amount::numeric) FILTER (WHERE c.status = 'pending' AND c.concept IS NULL), 0)::float8 AS "pendingTotal",
           count(*) FILTER (WHERE c.status = 'pending' AND c.overdue)::int AS "overdueCount",
           coalesce(sum(c.amount::numeric) FILTER (WHERE c.status = 'pending' AND c.overdue), 0)::float8 AS "overdueTotal",
           count(*) FILTER (WHERE c.status = 'in_review')::int AS "inReviewCount"
         FROM houses h LEFT JOIN c ON c."houseId" = h.id
         WHERE h.is_active
         GROUP BY h.id
         ORDER BY length(h.building), h.building, length(h.apartment), h.apartment`,
        [at, null],
      );
    });
    res.json(rows);
  });

  router.get('/houses/:id/charges', staff, async (req, res) => {
    const houseId = id(req.params['id'], 'Departamento');
    const rows = await db.asUser(sessionUser(req).id, async (q) => {
      const at = now();
      await generate(q, at);
      return q<Charge>(`${CHARGES} AND c.status = 'pending' ORDER BY c.period_start, c.id`, [at, houseId]);
    });
    res.json(rows);
  });

  router.get('/houses/:id/advance', staff, async (req, res) => {
    const houseId = id(req.params['id'], 'Departamento');
    const rows = await db.asUser(sessionUser(req).id, async (q) => {
      const at = now();
      await generate(q, at);
      return q<UpcomingPeriod>(
        `SELECT period_start::text AS "periodStart", period_end::text AS "periodEnd", amount::float8 AS amount
         FROM upcoming_periods($1, ${today('$2')})`,
        [houseId, at],
      );
    });
    res.json(rows);
  });

  router.get('/extra-fees', admin, async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, (q) =>
      q<ExtraFee>(
        `SELECT e.id, e.name, e.amount::float8 AS amount, e.due_date::text AS "dueDate",
           e.cancelled_at IS NOT NULL AS cancelled,
           count(c.id) FILTER (WHERE c.status <> 'cancelled')::int AS houses,
           count(c.id) FILTER (WHERE c.status = 'paid')::int AS paid,
           count(c.id) FILTER (WHERE c.status = 'pending')::int AS pending
         FROM extra_fees e LEFT JOIN charges c ON c.extra_id = e.id
         GROUP BY e.id ORDER BY e.cancelled_at IS NOT NULL, e.created_at DESC LIMIT 20`,
      ),
    );
    res.json(rows);
  });

  router.post('/extra-fees', admin, async (req, res) => {
    const { name, amount, dueDate } = extraFeeSchema.parse(req.body);
    await db.asUser(sessionUser(req).id, async (q) => {
      const [{ late }] = await q<{ late: boolean }>(`SELECT $1::date < ${today('$2')} AS late`, [dueDate, now()]);
      if (late) throw new HttpError(400, 'La fecha límite no puede ser anterior a hoy');
      await lockHouses(q, 'is_active');
      const [fee] = await q<{ id: string }>(
        `INSERT INTO extra_fees (name, amount, due_date, created_by) VALUES ($1, $2, $3, app_user_id())
         ON CONFLICT (lower(name), due_date) WHERE cancelled_at IS NULL DO NOTHING RETURNING id`,
        [name, amount, dueDate],
      );
      if (!fee) throw new HttpError(409, 'Ya existe una cuota con ese nombre y fecha límite');
      const added = await q(
        `INSERT INTO charges (house_id, extra_id, period_start, period_end, amount, due_date)
         SELECT id, $1, $2::date, $2::date, $3, $2::date FROM houses WHERE is_active RETURNING id`,
        [fee.id, dueDate, amount],
      );
      if (!added.length) throw new HttpError(409, 'No hay departamentos activos');
    });
    res.status(201).end();
  });

  /** Condona lo que falta por pagar; lo ya pagado se queda como está. */
  router.post('/extra-fees/:id/cancel', admin, async (req, res) => {
    const feeId = id(req.params['id'], 'Cuota');
    await db.asUser(sessionUser(req).id, async (q) => {
      // Espera a los cobros en curso para verlos al revisar.
      await lockHouses(q, "id IN (SELECT house_id FROM charges WHERE extra_id = $1 AND status = 'pending')", [feeId]);
      const [fee] = await q(
        `UPDATE extra_fees SET cancelled_at = now(), cancelled_by = app_user_id()
         WHERE id = $1 AND cancelled_at IS NULL RETURNING id`,
        [feeId],
      );
      if (!fee) throw new HttpError(409, 'Esa cuota no existe o ya se canceló');
      const reviewing = await q(
        `SELECT 1 FROM payment_charges pc JOIN payments p ON p.id = pc.payment_id JOIN charges c ON c.id = pc.charge_id
         WHERE c.extra_id = $1 AND p.status = 'submitted' LIMIT 1`,
        [feeId],
      );
      // Si se rechazaran después, el cargo volvería a deberse con la cuota ya cancelada.
      if (reviewing.length) throw new HttpError(409, 'Primero aprueba o rechaza los cobros pendientes de esta cuota');
      await q(`UPDATE charges SET status = 'cancelled' WHERE extra_id = $1 AND status = 'pending'`, [feeId]);
    });
    res.status(204).end();
  });

  router.post('/houses/:id/previous-debt', admin, async (req, res) => {
    const houseId = id(req.params['id'], 'Departamento');
    const { amount, date } = previousDebtSchema.parse(req.body);
    await db.asUser(sessionUser(req).id, async (q) => {
      await lockHouse(q, houseId);
      const [check] = await q<{ past: boolean }>(
        `SELECT $1::date < ${today('$2')} AS past FROM houses WHERE id = $3 AND is_active`,
        [date, now(), houseId],
      );
      if (!check) throw new HttpError(404, 'Departamento no encontrado');
      if (!check.past) throw new HttpError(400, 'La fecha del adeudo debe ser anterior a hoy');
      const added = await q(
        `INSERT INTO charges (house_id, period_start, period_end, amount, due_date)
         VALUES ($1, $2, $2, $3, $2) ON CONFLICT (house_id, period_start) WHERE fee_id IS NULL AND extra_id IS NULL DO NOTHING
         RETURNING id`,
        [houseId, date, amount],
      );
      if (!added.length) throw new HttpError(409, 'Ese departamento ya tiene un adeudo anterior con esa fecha');
    });
    res.status(201).end();
  });

  router.post('/houses/:id/deactivate', admin, async (req, res) => {
    const houseId = id(req.params['id'], 'Departamento');
    await db.asUser(sessionUser(req).id, async (q) => {
      await lockHouse(q, houseId);
      await generate(q, now());
      const [house] = await q<{ occupied: boolean; reviewing: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM house_members m JOIN users u ON u.id = m.user_id
                        WHERE m.house_id = h.id AND u.is_active) AS occupied,
           EXISTS (SELECT 1 FROM payments p WHERE p.house_id = h.id AND p.status = 'submitted') AS reviewing
         FROM houses h WHERE h.id = $1 AND h.is_active`,
        [houseId],
      );
      if (!house) throw new HttpError(404, 'Departamento no encontrado');
      if (house.occupied) throw new HttpError(409, 'El departamento todavía tiene residentes activos');
      if (house.reviewing) throw new HttpError(409, 'Primero aprueba o rechaza sus cobros pendientes');
      await q(`UPDATE charges SET status = 'cancelled' WHERE house_id = $1 AND status = 'pending'`, [houseId]);
      await q('UPDATE houses SET is_active = false WHERE id = $1', [houseId]);
    });
    res.status(204).end();
  });

  /**
   * Con comprobante es una transferencia; sin él, efectivo en caseta o con la mesa directiva.
   * Lo que registra el administrador queda aprobado de una vez.
   */
  router.post('/payments', requireRole(db, jwtSecret, 'admin', 'guard', 'resident'), async (req, res) => {
    const { houseId, chargeIds, advance, advanceFrom, total, requestId, receipt } = submitPaymentSchema.parse(req.body);
    const user = sessionUser(req);
    if (user.role === 'resident') {
      if (advance) throw new HttpError(403, 'Los pagos por adelantado se hacen en caseta o con la mesa directiva');
      if (!receipt) throw new HttpError(400, 'Agrega la foto del comprobante');
    }
    const paymentId = randomUUID();
    const save = (receiptName: string | null) => db.asUser(user.id, async (q) => {
      await lockHouse(q, houseId);
      if (requestId && (await q('SELECT 1 FROM payments WHERE request_id = $1', [requestId])).length) {
        throw new HttpError(409, 'Este cobro ya se había registrado. Revisa el adeudo antes de cobrar de nuevo');
      }
      const at = now();
      await generate(q, at);
      const owed = (await q<Charge>(`${CHARGES} AND c.status = 'pending' ORDER BY c.period_start, c.id`, [at, houseId])).filter(
        (c) => c.status === 'pending',
      );
      // Las extraordinarias son opcionales: se eligen sueltas y no cuentan como adeudo.
      const extras = owed.filter((c) => c.concept && chargeIds.includes(c.id)).map((c) => c.id);
      const periods = chargeIds.filter((chargeId) => !extras.includes(chargeId));
      // Lo demás deben ser exactamente los periodos más antiguos sin cobrar.
      // Para adelantar hay que cubrir antes todo lo que se debe.
      const debt = owed.filter((c) => !c.concept);
      const open = advance ? debt : debt.slice(0, periods.length);
      const matches = open.length === periods.length && open.every((c) => periods.includes(c.id));
      if (!matches) throw new HttpError(409, 'El adeudo cambió. Revisa los periodos antes de cobrar');
      const paid = [...chargeIds];
      if (advance) {
        const added = await q<{ id: string }>(`SELECT add_advance_charges($1, ${today('$2')}, $3) AS id`, [houseId, at, advance]);
        if (added.length !== advance) throw new HttpError(409, 'No se pueden adelantar tantos periodos');
        paid.push(...added.map((row) => row.id));
        // Se registra solo lo que vio quien cobra: mismos periodos y mismo total.
        const [seen] = await q<{ from: string; total: number }>(
          `SELECT min(period_start) FILTER (WHERE advance)::text AS "from", sum(amount)::float8 AS total
           FROM charges WHERE id = ANY($1::uuid[])`,
          [paid],
        );
        if (seen.from !== advanceFrom || Math.round(seen.total * 100) !== Math.round(total! * 100)) {
          throw new HttpError(409, 'La cuota o el adeudo cambió. Revisa los periodos y el total antes de cobrar');
        }
      }
      await q(
        `INSERT INTO payments (id, house_id, submitted_by, amount, method, receipt_path, request_id)
         SELECT $1, $2, app_user_id(), sum(amount), $4, $5, $6 FROM charges WHERE id = ANY($3::uuid[])`,
        [paymentId, houseId, paid, receiptName ? 'transfer' : 'cash', receiptName, requestId ?? null],
      );
      await q(
        `INSERT INTO payment_charges (payment_id, charge_id, amount)
         SELECT $1, id, amount FROM charges WHERE id = ANY($2::uuid[])`,
        [paymentId, paid],
      );
      if (user.role === 'admin') await approve(q, paymentId);
    });
    await (receipt ? withReceipt(uploadsDir, receipt, paymentId, save) : save(null));
    res.status(201).json({ id: paymentId });
  });

  router.get('/payments/mine', requireRole(db, jwtSecret, 'resident'), async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, (q) =>
      q<MyPayment>(
        `SELECT p.id, h.label AS "houseLabel", p.amount::float8 AS amount, p.status,
           p.rejection_reason AS "rejectionReason", p.created_at AS "submittedAt"
         FROM payments p JOIN houses h ON h.id = p.house_id
         WHERE p.method = 'transfer' ORDER BY p.created_at DESC LIMIT 5`,
      ),
    );
    res.json(rows);
  });

  router.get('/payments/:id/receipt', admin, async (req, res) => {
    const paymentId = id(req.params['id'], 'Pago');
    const [row] = await db.asUser(sessionUser(req).id, (q) =>
      q<{ receipt_path: string }>('SELECT receipt_path FROM payments WHERE id = $1 AND receipt_path IS NOT NULL', [paymentId]),
    );
    if (!row) throw new HttpError(404, 'Pago no encontrado');
    sendReceipt(res, uploadsDir, row.receipt_path);
  });

  router.get('/payments', admin, async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, (q) =>
      q<Payment>(
        `SELECT p.id, h.label AS "houseLabel", p.amount::float8 AS amount,
           count(*) FILTER (WHERE c.extra_id IS NULL)::int AS periods,
           min(c.period_start) FILTER (WHERE c.extra_id IS NULL)::text AS "firstPeriod",
           max(c.period_end) FILTER (WHERE c.extra_id IS NULL)::text AS "lastPeriod",
           (SELECT string_agg(e.name, ', ' ORDER BY e.name) FROM payment_charges x
              JOIN charges y ON y.id = x.charge_id JOIN extra_fees e ON e.id = y.extra_id
              WHERE x.payment_id = p.id) AS extras,
           p.created_at AS "submittedAt", p.method
         FROM payments p JOIN houses h ON h.id = p.house_id
         JOIN payment_charges pc ON pc.payment_id = p.id JOIN charges c ON c.id = pc.charge_id
         WHERE p.status = 'submitted'
         GROUP BY p.id, h.label ORDER BY p.created_at`,
      ),
    );
    res.json(rows);
  });

  /** Marca el cobro como revisado; falla si ya lo estaba. */
  async function review(q: Query, paymentId: string, status: 'approved' | 'rejected', reason: string | null) {
    const [payment] = await q<{ house_id: string }>('SELECT house_id FROM payments WHERE id = $1', [paymentId]);
    if (!payment) throw new HttpError(404, 'Pago no encontrado');
    await lockHouse(q, payment.house_id);
    const [updated] = await q<{ amount: string }>(
      `UPDATE payments SET status = $2, rejection_reason = $3, reviewed_by = app_user_id(), reviewed_at = now()
       WHERE id = $1 AND status = 'submitted' RETURNING amount`,
      [paymentId, status, reason],
    );
    if (!updated) throw new HttpError(409, 'Este pago ya fue revisado');
    return updated;
  }

  async function approve(q: Query, paymentId: string) {
    await review(q, paymentId, 'approved', null);
    const [{ linked }] = await q<{ linked: number }>(
      'SELECT count(*)::int AS linked FROM payment_charges WHERE payment_id = $1',
      [paymentId],
    );
    const paid = await q(
      `UPDATE charges SET status = 'paid'
       WHERE status = 'pending' AND id IN (SELECT charge_id FROM payment_charges WHERE payment_id = $1)
       RETURNING id`,
      [paymentId],
    );
    // Si alguno ya no se debe, aprobar sumaría dinero dos veces.
    if (paid.length !== linked) throw new HttpError(409, 'Algún periodo ya no está pendiente. Rechaza este cobro');
    await q(
      `INSERT INTO ledger_entries (kind, category, amount, payment_id, entry_date, recorded_by)
       SELECT 'income', coalesce('Extraordinaria: ' || e.name, 'Cuota de vigilancia'), sum(pc.amount), $1,
         ${today('$2')}, app_user_id()
       FROM payment_charges pc JOIN charges c ON c.id = pc.charge_id LEFT JOIN extra_fees e ON e.id = c.extra_id
       WHERE pc.payment_id = $1 GROUP BY 2`,
      [paymentId, now()],
    );
  }

  router.post('/payments/:id/approve', admin, async (req, res) => {
    const paymentId = id(req.params['id'], 'Pago');
    await db.asUser(sessionUser(req).id, (q) => approve(q, paymentId));
    res.status(204).end();
  });

  router.post('/payments/:id/reject', admin, async (req, res) => {
    const paymentId = id(req.params['id'], 'Pago');
    const { reason } = rejectPaymentSchema.parse(req.body);
    await db.asUser(sessionUser(req).id, async (q) => {
      await review(q, paymentId, 'rejected', reason);
      // Lo ya iniciado se sigue debiendo, al monto del adelanto; lo que aún no empieza se quita.
      await q(
        `UPDATE charges SET advance = false WHERE advance AND status = 'pending' AND period_start <= ${today('$2')}
         AND id IN (SELECT charge_id FROM payment_charges WHERE payment_id = $1)`,
        [paymentId, now()],
      );
      const removed = await q<{ charge_id: string }>(
        `DELETE FROM payment_charges pc USING charges c
         WHERE pc.payment_id = $1 AND c.id = pc.charge_id AND c.advance AND c.status = 'pending'
         RETURNING pc.charge_id`,
        [paymentId],
      );
      await q('DELETE FROM charges WHERE id = ANY($1::uuid[])', [removed.map((row) => row.charge_id)]);
    });
    res.status(204).end();
  });

  router.post('/charges/:id/cancel', admin, async (req, res) => {
    const chargeId = id(req.params['id'], 'Cargo');
    await db.asUser(sessionUser(req).id, async (q) => {
      const [charge] = await q<{ house_id: string }>('SELECT house_id FROM charges WHERE id = $1', [chargeId]);
      if (!charge) throw new HttpError(404, 'Cargo no encontrado');
      await lockHouse(q, charge.house_id);
      const done = await q(
        `UPDATE charges c SET status = 'cancelled' WHERE c.id = $1 AND c.status = 'pending' AND NOT ${IN_REVIEW}
         RETURNING c.id`,
        [chargeId],
      );
      if (!done.length) throw new HttpError(409, 'Ese cargo ya está pagado, condonado o en revisión');
    });
    res.status(204).end();
  });

  return router;
}
