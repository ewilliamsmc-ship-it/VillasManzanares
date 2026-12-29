import { MatButtonModule } from '@angular/material/button';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import type { Pass, PassStatus } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeSchedule } from '../../core/format';
import { SessionService } from '../../core/session.service';
import { Page } from '../../shared/page';
import { PassForm } from './pass-form';
import { PassQr } from './pass-qr';
import { PassService } from './pass.service';

const STATUS: Record<PassStatus, { text: string; style: string }> = {
  active: { text: '✓ Vigente', style: 'bg-brand-green-light text-brand-green' },
  upcoming: { text: '◷ Programado', style: 'bg-amber-100 text-amber-900' },
  expired: { text: '✕ Vencido', style: 'bg-stone-200 text-stone-700' },
  revoked: { text: '⊘ Revocado', style: 'bg-brand-red-light text-brand-red' },
};

@Component({
  selector: 'app-pass-list',
  imports: [Page, PassForm, PassQr, MatButtonModule],
  template: `
    <app-page title="Mis pases">
      @if (selected(); as pass) {
        <app-pass-qr [pass]="pass" (closed)="selected.set(null)" />
      } @else if (creating()) {
        <app-pass-form [houses]="houses()" (created)="onCreated($event)" (cancelled)="creating.set(false)" />
      } @else {
        @if (houses().length) {
          <button type="button" matButton="filled" class="w-full" (click)="creating.set(true)">+ Nuevo pase</button>
        } @else {
          <p class="card">Tu cuenta aún no tiene una casa asignada. Avisa a la mesa directiva.</p>
        }
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @for (pass of list(); track pass.id) {
          <article class="card space-y-2">
            <div class="flex items-start justify-between gap-2">
              <h2 class="font-bold">{{ pass.visitorName }}</h2>
              <span class="shrink-0 rounded-full px-3 py-1 text-sm font-semibold {{ status[pass.status].style }}">
                {{ status[pass.status].text }}
              </span>
            </div>
            <p class="text-sm">{{ pass.houseLabel }}@if (pass.visitorPlate) { · {{ pass.visitorPlate }} }</p>
            <p class="text-sm">{{ describe(pass) }}</p>
            @if (pass.status === 'active' || pass.status === 'upcoming') {
              @if (revoking() === pass.id) {
                <p class="font-semibold">¿Revocar este pase? El visitante ya no podrá entrar con él.</p>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" matButton="outlined" (click)="revoking.set('')">Conservar</button>
                  <button type="button" matButton="outlined" class="danger" (click)="revoke(pass)">Sí, revocar</button>
                </div>
              } @else {
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" matButton="filled" (click)="selected.set(pass)">Ver QR</button>
                  <button type="button" matButton="outlined" class="danger" (click)="revoking.set(pass.id)">Revocar</button>
                </div>
              }
            }
          </article>
        } @empty {
          @if (loaded()) { <p class="card">Todavía no has creado pases.</p> }
        }
      }
    </app-page>
  `,
})
export class PassList implements OnInit {
  private readonly passes = inject(PassService);
  private readonly session = inject(SessionService);

  protected readonly status = STATUS;
  protected readonly describe = describeSchedule;
  protected readonly houses = computed(() => this.session.user()?.houses ?? []);
  protected readonly list = signal<Pass[]>([]);
  protected readonly loaded = signal(false);
  protected readonly creating = signal(false);
  protected readonly selected = signal<Pass | null>(null);
  protected readonly revoking = signal('');
  protected readonly error = signal('');

  ngOnInit(): void {
    void this.refresh();
  }

  protected onCreated(pass: Pass): void {
    this.creating.set(false);
    this.selected.set(pass);
    void this.refresh();
  }

  protected async revoke(pass: Pass): Promise<void> {
    this.error.set('');
    try {
      await this.passes.revoke(pass.id);
      this.revoking.set('');
      await this.refresh();
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  private async refresh(): Promise<void> {
    try {
      this.list.set(await this.passes.list());
      this.loaded.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
