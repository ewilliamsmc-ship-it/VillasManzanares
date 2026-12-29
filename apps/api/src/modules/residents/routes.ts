import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createResidentSchema, TIME_ZONE, updateResidentSchema, type Resident } from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { hashPassword } from '../auth/password.js';

const RESIDENT_SELECT = `
  SELECT u.id, u.full_name AS "fullName", h.building, h.apartment, m.relationship, u.email, u.phone,
    u.is_active AS "isActive"
  FROM users u
  LEFT JOIN house_members m ON m.user_id = u.id
  LEFT JOIN houses h ON h.id = m.house_id
  WHERE u.role = 'resident'`;

async function findOrCreateHouse(query: Query, building: string, apartment: string, at: Date): Promise<string> {
  await query(
    // Un departamento desactivado vuelve a cobrarse desde hoy, sin el hueco.
    `INSERT INTO houses (label, building, apartment, billed_from)
     VALUES ($1, $2, $3, ($4::timestamptz AT TIME ZONE '${TIME_ZONE}')::date)
     ON CONFLICT (building, apartment) DO UPDATE SET is_active = true, billed_from = EXCLUDED.billed_from
       WHERE NOT houses.is_active`,
    [`Edificio ${building}, Depto ${apartment}`, building, apartment, at],
  );
  const [house] = await query<{ id: string }>('SELECT id FROM houses WHERE building = $1 AND apartment = $2', [
    building,
    apartment,
  ]);
  return house.id;
}

const notFound = () => new HttpError(404, 'Residente no encontrado');
const residentId = (value: unknown) => {
  const parsed = z.uuid().safeParse(value);
  if (!parsed.success) throw notFound();
  return parsed.data;
};

/** Traduce la violación de unicidad de correo o teléfono. */
async function unique<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      throw new HttpError(409, 'Ese correo o teléfono ya está registrado');
    }
    throw error;
  }
}

async function findResident(query: Query, id: string): Promise<Resident> {
  const [row] = await query<Resident>(`${RESIDENT_SELECT} AND u.id = $1`, [id]);
  if (!row) throw notFound();
  return row;
}

/** Revoca los pases abiertos de la persona, salvo los de la casa indicada. */
async function revokePasses(query: Query, userId: string, keepHouseId: string | null = null): Promise<void> {
  await query(
    `UPDATE visit_passes SET revoked_at = now(), revoked_by = app_user_id()
     WHERE created_by = $1 AND revoked_at IS NULL AND house_id IS DISTINCT FROM $2::uuid`,
    [userId, keepHouseId],
  );
}

export function residentRoutes(db: Database, jwtSecret: string, now: () => Date): Router {
  const router = Router();
  router.use(requireRole(db, jwtSecret, 'admin'));

  router.get('/', async (req, res) => {
    const rows = await db.asUser(sessionUser(req).id, (q) =>
      q<Resident>(
        // Orden numérico: el departamento 2 va antes que el 10.
        `${RESIDENT_SELECT}
         ORDER BY length(h.building), h.building, length(h.apartment), h.apartment, u.full_name`,
      ),
    );
    res.json(rows);
  });

  router.post('/', async (req, res) => {
    const body = createResidentSchema.parse(req.body);
    const passwordHash = await hashPassword(body.password);
    const id = randomUUID();
    const resident = await unique(
      db.asUser(sessionUser(req).id, async (q) => {
        await q(
          `INSERT INTO users (id, full_name, email, phone, password_hash, role)
           VALUES ($1, $2, $3, $4, $5, 'resident')`,
          [id, body.fullName, body.email ?? null, body.phone ?? null, passwordHash],
        );
        const houseId = await findOrCreateHouse(q, body.building, body.apartment, now());
        await q('INSERT INTO house_members (house_id, user_id, relationship) VALUES ($1, $2, $3)', [
          houseId,
          id,
          body.relationship,
        ]);
        return findResident(q, id);
      }),
    );
    res.status(201).json(resident);
  });

  router.put('/:id', async (req, res) => {
    const id = residentId(req.params['id']);
    const body = updateResidentSchema.parse(req.body);
    const resident = await unique(
      db.asUser(sessionUser(req).id, async (q) => {
        await findResident(q, id);
        await q('UPDATE users SET full_name = $2, email = $3, phone = $4 WHERE id = $1', [
          id,
          body.fullName,
          body.email ?? null,
          body.phone ?? null,
        ]);
        const houseId = await findOrCreateHouse(q, body.building, body.apartment, now());
        // Los pases de la vivienda anterior no deben seguir abriendo la puerta.
        await revokePasses(q, id, houseId);
        await q('DELETE FROM house_members WHERE user_id = $1', [id]);
        await q('INSERT INTO house_members (house_id, user_id, relationship) VALUES ($1, $2, $3)', [
          houseId,
          id,
          body.relationship,
        ]);
        return findResident(q, id);
      }),
    );
    res.json(resident);
  });

  for (const [path, active] of [['deactivate', false], ['reactivate', true]] as const) {
    router.post(`/:id/${path}`, async (req, res) => {
      const id = residentId(req.params['id']);
      const resident = await db.asUser(sessionUser(req).id, async (q) => {
        await findResident(q, id);
        await q('UPDATE users SET is_active = $2 WHERE id = $1', [id, active]);
        // La baja es definitiva para los pases: reactivar la cuenta no los revive.
        if (!active) await revokePasses(q, id);
        return findResident(q, id);
      });
      res.json(resident);
    });
  }

  return router;
}
