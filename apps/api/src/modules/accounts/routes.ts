import { Router } from 'express';
import { z } from 'zod';
import { resetPasswordSchema, type Staff } from '@vm/shared';
import type { Database } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { hashPassword } from '../auth/password.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { prepareStaff, STAFF_SELECT } from './service.js';

const notFound = () => new HttpError(404, 'Cuenta no encontrada');
const accountId = (value: unknown) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
};

export function accountRoutes(db: Database, jwtSecret: string): Router {
  const router = Router();
  router.use(requireRole(db, jwtSecret, 'admin'));

  router.get('/staff', async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, (q) => q<Staff>(`${STAFF_SELECT} ORDER BY role, full_name`));
    res.json(rows);
  });

  router.post('/staff', async (req, res) => {
    const create = await prepareStaff(req.body);
    res.status(201).json(await db.asUser(sessionUser(req).id, create));
  });

  for (const [path, active] of [['deactivate', false], ['reactivate', true]] as const) {
    router.post(`/staff/:id/${path}`, async (req, res) => {
      const id = accountId(req.params['id']);
      // Así siempre queda al menos quien hace el cambio.
      if (id === sessionUser(req).id) throw new HttpError(409, 'No puedes dar de baja tu propia cuenta');
      const staff = await db.asUser(sessionUser(req).id, async (q) => {
        await q(`UPDATE users SET is_active = $2 WHERE id = $1 AND role IN ('admin', 'guard')`, [id, active]);
        const [row] = await q<Staff>(`${STAFF_SELECT} AND id = $1`, [id]);
        if (!row) throw notFound();
        return row;
      });
      res.json(staff);
    });
  }

  router.post('/:id/password', async (req, res) => {
    const id = accountId(req.params['id']);
    if (id === sessionUser(req).id) throw new HttpError(409, 'Para la tuya usa «Cambiar contraseña»');
    const hash = await hashPassword(resetPasswordSchema.parse(req.body).password);
    await db.asUser(sessionUser(req).id, async (q) => {
      const changed = await q(
        'UPDATE users SET password_hash = $2, password_version = password_version + 1 WHERE id = $1 RETURNING id',
        [id, hash],
      );
      if (!changed.length) throw notFound();
    });
    res.status(204).end();
  });

  return router;
}
