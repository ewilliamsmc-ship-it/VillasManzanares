import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createPassSchema, TIME_ZONE, type PassCode } from '@vm/shared';
import type { Database } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { hashCode, passCode } from './code.js';
import { findPass, PASS_SELECT, toPass, type PassRow } from './repository.js';

interface Options {
  db: Database;
  jwtSecret: string;
  passCodeSecret: string;
  now: () => Date;
}

const notFound = () => new HttpError(404, 'Pase no encontrado');
const passId = (value: unknown) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
};

export function passRoutes({ db, jwtSecret, passCodeSecret, now }: Options): Router {
  const router = Router();
  const resident = requireRole(db, jwtSecret, 'resident');

  router.get('/', resident, async (req, res) => {
    // Todo pase que aún podría abrir la puerta debe verse para poder revocarlo.
    const rows = await db.asUser(sessionUser(req).id, (q) =>
      q<PassRow>(
        `${PASS_SELECT}
         WHERE (p.revoked_at IS NULL AND p.valid_until > $1) OR p.created_at > $1::timestamptz - interval '30 days'
         ORDER BY p.created_at DESC`,
        [now()],
      ),
    );
    res.json(rows.map((row) => toPass(row, now())));
  });

  router.post('/', resident, async (req, res) => {
    const body = createPassSchema.parse(req.body);
    const user = sessionUser(req);
    if (!user.houses.some((h) => h.id === body.houseId)) throw new HttpError(403, 'Esa casa no está a tu nombre');

    const id = randomUUID();
    const recurring = body.kind === 'recurring';
    const [from, until] = recurring ? [body.fromDate, body.untilDate] : [body.validFrom, body.validUntil];
    // La base convierte la hora local; en recurrentes la fecha final se incluye completa.
    const period = `$6::timestamp AT TIME ZONE '${TIME_ZONE}', ($7::timestamp + $8::interval) AT TIME ZONE '${TIME_ZONE}'`;

    const pass = await db.asUser(user.id, async (q) => {
      await q(
        `INSERT INTO visit_passes (id, house_id, created_by, visitor_name, visitor_plate, valid_from, valid_until,
           kind, weekdays, daily_start, daily_end, code_hash)
         VALUES ($1, $2, app_user_id(), $3, $4, ${period}, $5, $9::smallint[], $10, $11, $12)`,
        [
          id,
          body.houseId,
          body.visitorName,
          body.visitorPlate || null,
          body.kind,
          from,
          until,
          recurring ? '1 day' : '0',
          recurring ? [...new Set(body.weekdays)].sort() : null,
          recurring ? body.dailyStart : null,
          recurring ? body.dailyEnd : null,
          hashCode(passCode(passCodeSecret, id, 1)),
        ],
      );
      const row = (await findPass(q, id))!;
      // Lanzar dentro de la transacción deshace el alta.
      if (row.validUntil <= now()) throw new HttpError(400, 'La vigencia del pase ya terminó');
      return toPass(row, now());
    });
    res.status(201).json(pass);
  });

  router.get('/:id/code', resident, async (req, res) => {
    const id = passId(req.params['id']);
    const row = await db.asUser(sessionUser(req).id, (q) => findPass(q, id));
    if (!row) throw notFound();
    res.json({ code: passCode(passCodeSecret, row.id, row.codeVersion) } satisfies PassCode);
  });

  router.post('/:id/revoke', requireRole(db, jwtSecret, 'resident', 'admin'), async (req, res) => {
    const id = passId(req.params['id']);
    const pass = await db.asUser(sessionUser(req).id, async (q) => {
      await q(
        'UPDATE visit_passes SET revoked_at = $2, revoked_by = app_user_id() WHERE id = $1 AND revoked_at IS NULL',
        [id, now()],
      );
      const row = await findPass(q, id);
      if (!row) throw notFound();
      return toPass(row, now());
    });
    res.json(pass);
  });

  return router;
}
