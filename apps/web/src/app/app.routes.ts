import { Routes } from '@angular/router';
import { homeRedirect, roleGuard, signedInGuard } from './core/guards';

export const routes: Routes = [
  { path: 'entrar', loadComponent: () => import('./features/auth/login').then((m) => m.Login) },
  {
    path: 'pases',
    canActivate: [roleGuard('resident')],
    loadComponent: () => import('./features/resident-passes/pass-list').then((m) => m.PassList),
  },
  {
    path: 'caseta',
    canActivate: [roleGuard('guard')],
    loadComponent: () => import('./features/guard-scanner/scanner').then((m) => m.Scanner),
  },
  {
    path: 'admin',
    canActivate: [roleGuard('admin')],
    loadComponent: () => import('./features/admin/residents').then((m) => m.Residents),
  },
  {
    path: 'cuenta',
    canActivate: [roleGuard('resident')],
    loadComponent: () => import('./features/finance/statement').then((m) => m.Statement),
  },
  {
    path: 'cobros',
    canActivate: [roleGuard('guard')],
    loadComponent: () => import('./features/finance/collections').then((m) => m.Collections),
  },
  {
    path: 'cuotas',
    canActivate: [roleGuard('admin')],
    loadComponent: () => import('./features/finance/dues').then((m) => m.Dues),
  },
  {
    path: 'cuotas/pago',
    canActivate: [roleGuard('admin')],
    loadComponent: () => import('./features/finance/collections').then((m) => m.Collections),
  },
  {
    path: 'caja',
    canActivate: [roleGuard('admin')],
    loadComponent: () => import('./features/finance/cash').then((m) => m.Cash),
  },
  {
    path: 'finanzas',
    canActivate: [roleGuard('resident')],
    loadComponent: () => import('./features/finance/cash').then((m) => m.Cash),
  },
  {
    path: 'equipo',
    canActivate: [roleGuard('admin')],
    loadComponent: () => import('./features/admin/team').then((m) => m.Team),
  },
  {
    path: 'contrasena',
    canActivate: [signedInGuard],
    loadComponent: () => import('./features/account/password').then((m) => m.ChangePassword),
  },
  { path: '', pathMatch: 'full', canActivate: [homeRedirect], children: [] },
  { path: '**', redirectTo: '' },
];
