import type { Database } from '../../src/db/database.js';
import { hashPassword } from '../../src/modules/auth/password.js';

export const DEMO_PASSWORD = 'Manzanares2026!';

export const DEMO = {
  admin: { id: '00000000-0000-4000-8000-000000000001', email: 'admin@villas.test', phone: '5500000001', name: 'Mesa Directiva', role: 'admin' },
  guard: { id: '00000000-0000-4000-8000-000000000002', email: 'guardia@villas.test', phone: '5500000002', name: 'Guardia Demo', role: 'guard' },
  residentA: { id: '00000000-0000-4000-8000-000000000003', email: 'vecino1@villas.test', phone: '5500000003', name: 'Vecino Casa 1', role: 'resident' },
  residentB: { id: '00000000-0000-4000-8000-000000000004', email: 'vecino2@villas.test', phone: '5500000004', name: 'Vecino Casa 2', role: 'resident' },
} as const;

export const HOUSES = {
  one: { id: '00000000-0000-4000-9000-000000000001', label: 'Casa 1' },
  two: { id: '00000000-0000-4000-9000-000000000002', label: 'Casa 2' },
} as const;

export async function seed(db: Database): Promise<void> {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  await db.asOwner(async (query) => {
    for (const u of Object.values(DEMO)) {
      await query(
        `INSERT INTO users (id, full_name, email, phone, password_hash, role)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (id) DO NOTHING`,
        [u.id, u.name, u.email, u.phone, passwordHash, u.role],
      );
    }
    for (const [house, resident] of [[HOUSES.one, DEMO.residentA], [HOUSES.two, DEMO.residentB]] as const) {
      await query('INSERT INTO houses (id, label) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING', [house.id, house.label]);
      await query(
        `INSERT INTO house_members (house_id, user_id, relationship) VALUES ($1, $2, 'owner') ON CONFLICT DO NOTHING`,
        [house.id, resident.id],
      );
    }
  });
}
