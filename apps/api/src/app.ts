import express, { type ErrorRequestHandler, type Express } from 'express';
import { ZodError } from 'zod';
import type { Database } from './db/database.js';
import { HttpError } from './errors.js';
import { accountRoutes } from './modules/accounts/routes.js';
import { accessRoutes } from './modules/access/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { requireRole } from './modules/auth/session.js';
import { cashRoutes } from './modules/finance/cash.js';
import { financeRoutes } from './modules/finance/routes.js';
import { passRoutes } from './modules/passes/routes.js';
import { residentRoutes } from './modules/residents/routes.js';

export interface AppOptions {
  db: Database;
  jwtSecret: string;
  passCodeSecret: string;
  /** Carpeta de las fotos de comprobantes. */
  uploadsDir: string;
  now?: () => Date;
}

export function createApp({ db, jwtSecret, passCodeSecret, uploadsDir, now = () => new Date() }: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');
  // Solo egresos y pagos admiten una foto, y la sesión se comprueba antes de leerla.
  app.post('/api/finance/expenses', requireRole(db, jwtSecret, 'admin'), express.json({ limit: '7mb' }));
  app.post('/api/finance/payments', requireRole(db, jwtSecret, 'admin', 'guard', 'resident'), express.json({ limit: '7mb' }));
  app.use(express.json({ limit: '10kb' }));
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', authRoutes(db, jwtSecret));
  app.use('/api/passes', passRoutes({ db, jwtSecret, passCodeSecret, now }));
  app.use('/api/access', accessRoutes({ db, jwtSecret, now }));
  app.use('/api/residents', residentRoutes(db, jwtSecret, now));
  app.use('/api/finance', financeRoutes({ db, jwtSecret, uploadsDir, now }));
  app.use('/api/finance', cashRoutes({ db, jwtSecret, uploadsDir, now }));
  app.use('/api/accounts', accountRoutes(db, jwtSecret));
  app.use('/api', () => {
    throw new HttpError(404, 'No encontrado');
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof ZodError) {
      res.status(400).json({ message: error.issues[0]?.message ?? 'Datos inválidos' });
    } else if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
    } else if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      res.status(error.status).json({ message: 'Datos inválidos' });
    } else {
      console.error(error);
      res.status(500).json({ message: 'Ocurrió un error. Inténtalo de nuevo.' });
    }
  };
  app.use(onError);
  return app;
}
