import { randomUUID } from 'node:crypto';
import { createStaffSchema, type CreateStaffRequest, type Staff } from '@vm/shared';
import type { Query } from '../../db/database.js';
import { unique } from '../../request.js';
import { hashPassword } from '../auth/password.js';

export const STAFF_SELECT = `
  SELECT id, full_name AS "fullName", role, email, phone, is_active AS "isActive"
  FROM users WHERE role IN ('admin', 'guard')`;

/** Prepara el alta fuera de la transacción: derivar la contraseña tarda. */
export async function prepareStaff(input: CreateStaffRequest) {
  const data = createStaffSchema.parse(input);
  const hash = await hashPassword(data.password);
  const id = randomUUID();

  return async (query: Query): Promise<Staff> => {
    await unique(
      query('INSERT INTO users (id, full_name, email, phone, password_hash, role) VALUES ($1, $2, $3, $4, $5, $6)', [
        id,
        data.fullName,
        data.email ?? null,
        data.phone ?? null,
        hash,
        data.role,
      ]),
    );
    const [staff] = await query<Staff>(`${STAFF_SELECT} AND id = $1`, [id]);
    return staff;
  };
}
