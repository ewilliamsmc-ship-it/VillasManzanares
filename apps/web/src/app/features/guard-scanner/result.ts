import { MatButtonModule } from '@angular/material/button';
import { Component, computed, input, output } from '@angular/core';
import type { AccessResult, Direction, ValidationResponse } from '@vm/shared';
import { describeSchedule } from '../../core/format';

const RESULTS: Record<AccessResult, { icon: string; title: string }> = {
  granted: { icon: '✓', title: 'Acceso autorizado' },
  not_yet_valid: { icon: '✕', title: 'El pase aún no está vigente' },
  expired: { icon: '✕', title: 'Pase vencido' },
  revoked: { icon: '⊘', title: 'Pase revocado' },
  outside_schedule: { icon: '✕', title: 'Fuera de día u horario' },
  unknown_code: { icon: '?', title: 'Código no reconocido' },
};

@Component({
  selector: 'app-result',
  imports: [MatButtonModule],
  template: `
    <section class="fixed inset-0 z-10 overflow-y-auto p-4"
      [class]="granted() ? 'bg-brand-green text-white' : 'bg-brand-red text-white'">
      <div class="mx-auto max-w-md space-y-4 text-center">
        <div role="status">
          <p class="text-7xl" aria-hidden="true">{{ view().icon }}</p>
          <h2 class="text-3xl font-bold">{{ view().title }}</h2>
        </div>
        @if (response().pass; as pass) {
          <div class="card space-y-1 text-ink">
            <p class="text-2xl font-bold">{{ pass.visitorName }}</p>
            <p class="text-xl">{{ pass.houseLabel }}</p>
            @if (pass.visitorPlate) { <p class="font-mono text-xl">{{ pass.visitorPlate }}</p> }
            <p class="text-sm">{{ describe(pass) }}</p>
          </div>
        }
        @if (message()) { <p class="card font-semibold text-ink" role="status">{{ message() }}</p> }
        @if (response().pass && !message()) {
          @if (granted()) {
            <button type="button" matButton="filled" class="on-color w-full" [disabled]="busy()"
              (click)="register.emit('entry')">Registrar entrada</button>
          }
          @if (response().hasOpenEntry) {
            <button type="button" matButton="filled" class="on-color neutral w-full" [disabled]="busy()"
              (click)="register.emit('exit')">Registrar salida</button>
          }
        }
        <button type="button" matButton="outlined" class="on-dark w-full" (click)="closed.emit()">Siguiente visita</button>
      </div>
    </section>
  `,
})
export class Result {
  readonly response = input.required<ValidationResponse>();
  readonly message = input('');
  readonly busy = input(false);
  readonly register = output<Direction>();
  readonly closed = output<void>();

  protected readonly describe = describeSchedule;
  protected readonly granted = computed(() => this.response().result === 'granted');
  protected readonly view = computed(() => RESULTS[this.response().result]);
}
