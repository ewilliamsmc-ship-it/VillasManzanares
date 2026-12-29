import { Router } from 'express';
import { loginSchema, normalizeIdentifier, type LoginResponse } from '@vm/shared';
import type { Database } from '../../db/database.js';
import { HttpError } from '../../errors.js';
import { rateLimiter } from '../../rate-limit.js';
import { hashPassword, verifyPassword } from './password.js';
import { loadSessionUser, requireRole, sessionUser, signToken } from './session.js';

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
    const user = (await db.asUser(account.id, loadSessionUser))!;
    res.json({ token: await signToken(user.id, jwtSecret), user } satisfies LoginResponse);
  });

  router.get('/me', requireRole(db, jwtSecret), (req, res) => {
    res.json(sessionUser(req));
  });

  return router;
}
