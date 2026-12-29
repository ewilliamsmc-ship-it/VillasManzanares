import { Component, inject, input } from '@angular/core';
import { SessionService } from '../core/session.service';

@Component({
  selector: 'app-page',
  template: `
    <header class="bg-brand-green text-white">
      <div class="mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
        <img src="logo.png" alt="Villas Manzanares" class="h-12 rounded-lg bg-white p-1" />
        <div class="min-w-0 flex-1">
          <h1 class="text-lg font-bold">{{ title() }}</h1>
          <p class="truncate text-sm">{{ session.user()?.fullName }}</p>
        </div>
        <button type="button" class="btn border border-white" (click)="session.logout()">Salir</button>
      </div>
    </header>
    <main class="mx-auto max-w-xl space-y-4 p-4">
      <ng-content />
    </main>
  `,
})
export class Page {
  readonly title = input.required<string>();
  protected readonly session = inject(SessionService);
}
