import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import type { Role } from '@vm/shared';
import { homeFor, SessionService } from './session.service';

export const roleGuard = (role: Role): CanActivateFn => async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  const user = await session.restore();
  if (!user) return router.parseUrl('/entrar');
  return user.role === role || router.parseUrl(homeFor[user.role]);
};

export const signedInGuard: CanActivateFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  return (await session.restore()) ? true : router.parseUrl('/entrar');
};

export const homeRedirect: CanActivateFn = async () => {
  const session = inject(SessionService);
  const router = inject(Router);
  const user = await session.restore();
  return router.parseUrl(user ? homeFor[user.role] : '/entrar');
};
