import { MatButtonModule } from '@angular/material/button';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import type { Role } from '@vm/shared';
import { SessionService } from '../core/session.service';

const SECTIONS: Record<Role, { path: string; label: string }[]> = {
  resident: [{ path: '/pases', label: 'Pases' }, { path: '/cuenta', label: 'Estado de cuenta' }, { path: '/finanzas', label: 'Finanzas' }],
  guard: [{ path: '/caseta', label: 'Accesos' }, { path: '/cobros', label: 'Cobros' }],
  admin: [{ path: '/admin', label: 'Residentes' }, { path: '/cuotas', label: 'Cuotas' }, { path: '/caja', label: 'Caja' }, { path: '/equipo', label: 'Equipo' }],
};

@Component({
  selector: 'app-page',
  imports: [RouterLink, RouterLinkActive, MatButtonModule],
  template: `
    <header class="bg-brand-green text-white print:hidden">
      <div class="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
        <img src="logo.png" alt="Villas Manzanares" class="h-12 rounded-lg bg-white p-1" />
        <div class="min-w-0 flex-1">
          <h1 class="text-lg font-bold">{{ title() }}</h1>
          <p class="truncate text-sm">{{ session.user()?.fullName }}</p>
          <a routerLink="/contrasena" class="flex min-h-12 w-fit items-center text-sm underline">Cambiar contraseña</a>
        </div>
        <button type="button" matButton="outlined" class="on-dark" (click)="session.logout()">Salir</button>
      </div>
      <nav class="mx-auto flex max-w-xl px-4" aria-label="Secciones">
        @for (section of sections(); track section.path) {
          <a class="flex min-h-12 flex-1 items-center justify-center border-b-4 border-transparent font-semibold"
            [routerLink]="section.path" routerLinkActive="!border-white" ariaCurrentWhenActive="page">{{ section.label }}</a>
        }
      </nav>
    </header>
    <main class="mx-auto max-w-xl space-y-4 p-4">
      <ng-content />
    </main>
  `,
})
export class Page {
  readonly title = input.required<string>();
  protected readonly session = inject(SessionService);
  protected readonly sections = computed(() => {
    const user = this.session.user();
    return user ? SECTIONS[user.role] : [];
  });
}
