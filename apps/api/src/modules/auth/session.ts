import type { Request, RequestHandler } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import type { House, Role, SessionUser } from '@vm/shared';
import type { Database, Query } from '../../db/database.js';
import { HttpError } from '../../errors.js';

export async function signToken(userId: string, passwordVersion: number, secret: string): Promise<string> {
  return new SignJWT({ pv: passwordVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('12h')
    .sign(new TextEncoder().encode(secret));
}

/** Devuelve el usuario activo de la transacción, con sus casas si es vecino. */
export async function loadSessionUser(query: Query): Promise<SessionUser | null> {
  const [user] = await query<{ id: string; fullName: string; role: Role }>(
    'SELECT id, full_name AS "fullName", role FROM users WHERE id = app_user_id() AND is_active',
  );
  if (!user) return null;
  const houses = await query<House>(
    'SELECT id, label FROM houses WHERE id IN (SELECT app_house_ids()) AND is_active ORDER BY label',
  );
  return { ...user, houses };
}

export async function passwordVersion(query: Query): Promise<number> {
  const [row] = await query<{ password_version: number }>('SELECT password_version FROM users WHERE id = app_user_id()');
  return row.password_version;
}

export function sessionUser(req: Request): SessionUser {
  return req.res!.locals['user'] as SessionUser;
}

export function requireRole(db: Database, secret: string, ...roles: Role[]): RequestHandler {
  return async (req, res, next) => {
    const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!token) throw new HttpError(401, 'Inicia sesión para continuar');
    let userId: string;
    let version: unknown;
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), { algorithms: ['HS256'] });
      userId = payload.sub!;
      version = payload['pv'];
    } catch {
      throw new HttpError(401, 'La sesión expiró. Inicia sesión de nuevo');
    }
    const user = await db.asUser(userId, async (q) => {
      const found = await loadSessionUser(q);
      if (found && (await passwordVersion(q)) !== version) {
        throw new HttpError(401, 'La contraseña cambió. Inicia sesión de nuevo');
      }
      return found;
    });
    if (!user) throw new HttpError(401, 'La cuenta no está activa');
    if (roles.length && !roles.includes(user.role)) throw new HttpError(403, 'No tienes permiso para esta acción');
    res.locals['user'] = user;
    next();
  };
}
