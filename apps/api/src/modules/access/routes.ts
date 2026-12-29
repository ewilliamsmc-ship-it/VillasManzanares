import { Router } from 'express';
import {
  registerAccessSchema,
  validateCodeSchema,
  type AccessResult,
  type Direction,
  type RegisterResponse,
  type ValidationResponse,
} from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { rateLimiter } from '../../rate-limit.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { hashCode } from '../passes/code.js';
import { findPass, PASS_SELECT, toPass, type PassRow } from '../passes/repository.js';
import { evaluate } from './rules.js';

const DUPLICATE_WINDOW_MS = 10_000;

interface Options {
  db: Database;
  jwtSecret: string;
  now: () => Date;
}

async function log(query: Query, passId: string | null, action: Direction | 'validate', result: AccessResult, at: Date) {
  await query(
    'INSERT INTO access_logs (pass_id, guard_id, action, result, occurred_at) VALUES ($1, app_user_id(), $2, $3, $4)',
    [passId, action, result, at],
  );
}

async function hasOpenEntry(query: Query, passId: string): Promise<boolean> {
  const [row] = await query<{ open: boolean }>(
    `SELECT count(*) FILTER (WHERE action = 'entry') > count(*) FILTER (WHERE action = 'exit') AS open
     FROM access_logs WHERE pass_id = $1 AND result = 'granted'`,
    [passId],
  );
  return row.open;
}

export function accessRoutes({ db, jwtSecret, now }: Options): Router {
  const router = Router();
  const perGuard = rateLimiter(60, 60_000);
  router.use(requireRole(db, jwtSecret, 'guard'), (req, _res, next) => {
    perGuard.consume(sessionUser(req).id);
    next();
  });

  router.post('/validate', async (req, res) => {
    const { code } = validateCodeSchema.parse(req.body);
    const response = await db.asUser(sessionUser(req).id, async (q): Promise<ValidationResponse> => {
      const at = now();
      const [row] = await q<PassRow>(`${PASS_SELECT} WHERE p.code_hash = $1`, [hashCode(code)]);
      const result = row ? evaluate(row, at) : 'unknown_code';
      await log(q, row?.id ?? null, 'validate', result, at);
      return {
        result,
        pass: row ? toPass(row, at) : null,
        hasOpenEntry: row ? await hasOpenEntry(q, row.id) : false,
      };
    });
    res.json(response);
  });

  router.post('/register', async (req, res) => {
    const { passId, direction } = registerAccessSchema.parse(req.body);
    const response = await db.asUser(sessionUser(req).id, async (q): Promise<RegisterResponse> => {
      const at = now();
      // Serializa los registros de un mismo pase para que dos toques no se dupliquen.
      await q('SELECT pg_advisory_xact_lock(hashtext($1))', [passId]);
      const row = await findPass(q, passId);
      if (!row) throw new HttpError(404, 'Pase no encontrado');
      const result = evaluate(row, at);
      const done = async (registered: boolean, outcome: AccessResult): Promise<RegisterResponse> => ({
        registered,
        result: outcome,
        pass: toPass(row, at),
        hasOpenEntry: await hasOpenEntry(q, passId),
      });

      const [duplicate] = await q(
        `SELECT 1 FROM access_logs WHERE pass_id = $1 AND action = $2 AND result = 'granted' AND occurred_at > $3`,
        [passId, direction, new Date(at.getTime() - DUPLICATE_WINDOW_MS)],
      );
      if (duplicate) return done(true, direction === 'entry' ? result : 'granted');

      if (direction === 'exit') {
        // Quien ya entró puede salir aunque el pase haya vencido o se haya revocado.
        if (!(await hasOpenEntry(q, passId))) throw new HttpError(409, 'No hay una entrada pendiente de salida');
        await log(q, passId, 'exit', 'granted', at);
        return done(true, 'granted');
      }
      await log(q, passId, 'entry', result, at);
      return done(result === 'granted', result);
    });
    res.json(response);
  });

  return router;
}
