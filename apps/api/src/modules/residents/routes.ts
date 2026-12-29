import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { createResidentSchema, type Resident } from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { requireRole, sessionUser } from '../auth/session.js';
import { hashPassword } from '../auth/password.js';

const RESIDENT_SELECT = `
  SELECT u.id, u.full_name AS "fullName", h.building, h.apartment
  FROM users u
  LEFT JOIN house_members m ON m.user_id = u.id
  LEFT JOIN houses h ON h.id = m.house_id
  WHERE u.role = 'resident' AND u.is_active`;

async function findOrCreateHouse(query: Query, building: string, apartment: string): Promise<string> {
  await query(
    `INSERT INTO houses (label, building, apartment) VALUES ($1, $2, $3)
     ON CONFLICT (building, apartment) DO NOTHING`,
    [`Edificio ${building}, Depto ${apartment}`, building, apartment],
  );
  const [house] = await query<{ id: string }>('SELECT id FROM houses WHERE building = $1 AND apartment = $2', [
    building,
    apartment,
  ]);
  return house.id;
}

export function residentRoutes(db: Database, jwtSecret: string): Router {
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
    try {
      await db.asUser(sessionUser(req).id, async (q) => {
        await q(
          `INSERT INTO users (id, full_name, email, phone, password_hash, role)
           VALUES ($1, $2, $3, $4, $5, 'resident')`,
          [id, body.fullName, body.email ?? null, body.phone ?? null, passwordHash],
        );
        const houseId = await findOrCreateHouse(q, body.building, body.apartment);
        await q('INSERT INTO house_members (house_id, user_id, relationship) VALUES ($1, $2, $3)', [
          houseId,
          id,
          body.relationship,
        ]);
      });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new HttpError(409, 'Ese correo o teléfono ya está registrado');
      }
      throw error;
    }
    const resident: Resident = { id, fullName: body.fullName, building: body.building, apartment: body.apartment };
    res.status(201).json(resident);
  });

  return router;
}
