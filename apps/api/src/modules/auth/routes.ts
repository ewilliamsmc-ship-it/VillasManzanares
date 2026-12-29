import { Router } from 'express';
import { changePasswordSchema, loginSchema, normalizeIdentifier, type LoginResponse } from '@vm/shared';
import type { Database } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { rateLimiter } from '../../rate-limit.js';
import { hashPassword, verifyPassword } from './password.js';
import { loadSessionUser, passwordVersion, requireRole, sessionUser, signToken } from './session.js';

export function authRoutes(db: Database, jwtSecret: string): Router {
  const router = Router();
  const perAccount = rateLimiter(5, 15 * 60_000);
  const perAddress = rateLimiter(50, 15 * 60_000);
  // Iguala el tiempo de respuesta cuando la cuenta no existe.
  const decoy = hashPassword('cuenta-inexistente');

  router.post('/login', async (req, res) => {
    const body = loginSchema.parse(req.body);
    const identifier = normalizeIdentifier(body.identifier);
    const { password } = body;
    // Por cuenta y dirección, para que un tercero no pueda bloquear a otra persona.
    const key = `${req.ip}|${identifier.toLowerCase()}`;
    perAddress.consume(req.ip ?? '');
    perAccount.consume(key);

    const [account] = await db.asUser(null, (q) =>
      q<{ id: string; password_hash: string; is_active: boolean }>('SELECT * FROM auth_lookup($1)', [identifier]),
    );
    const valid = await verifyPassword(password, account?.password_hash ?? (await decoy));
    if (!account || !valid || !account.is_active) throw new HttpError(401, 'Usuario o contraseña incorrectos');

    perAccount.reset(key);
    const [user, version] = await db.asUser(account.id, async (q) => [(await loadSessionUser(q))!, await passwordVersion(q)] as const);
    res.json({ token: await signToken(user.id, version, jwtSecret), user } satisfies LoginResponse);
  });

  const perChange = rateLimiter(5, 15 * 60_000);
  router.post('/password', requireRole(db, jwtSecret), async (req, res) => {
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
    const { id } = sessionUser(req);
    perChange.consume(id);
    const [{ hash }] = await db.asUser(id, (q) => q<{ hash: string }>('SELECT own_password_hash() AS hash'));
    // 400 y no 401: la sesión sigue siendo válida.
    if (!(await verifyPassword(currentPassword, hash))) throw new HttpError(400, 'La contraseña actual no es correcta');
    perChange.reset(id);
    const newHash = await hashPassword(newPassword);
    const [{ version }] = await db.asUser(id, (q) => q<{ version: number }>('SELECT set_own_password($1) AS version', [newHash]));
    res.json({ token: await signToken(id, version, jwtSecret) });
  });

  router.get('/me', requireRole(db, jwtSecret), (req, res) => {
    res.json(sessionUser(req));
  });

  return router;
}
