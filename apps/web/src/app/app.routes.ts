import { Routes } from '@angular/router';
import { homeRedirect, roleGuard } from './core/guards';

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
    loadComponent: () => import('./features/admin/admin-home').then((m) => m.AdminHome),
  },
  { path: '', pathMatch: 'full', canActivate: [homeRedirect], children: [] },
  { path: '**', redirectTo: '' },
];
