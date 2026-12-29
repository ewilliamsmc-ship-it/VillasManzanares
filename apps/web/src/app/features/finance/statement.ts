import { Component, computed, inject, OnInit, signal } from '@angular/core';
import type { Charge, ChargeStatus } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, formatMoney } from '../../core/format';
import { Page } from '../../shared/page';
import { FinanceService } from './finance.service';

const STATUS: Record<ChargeStatus, string> = {
  pending: '◷ Por pagar',
  in_review: '… En revisión',
  paid: '✓ Pagado',
  cancelled: '⊘ Condonado',
};

@Component({
  selector: 'app-statement',
  imports: [Page],
  template: `
    <app-page title="Estado de cuenta">
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (loaded()) {
        <section class="card text-center">
          <p class="text-sm font-semibold">Saldo por pagar</p>
          <p class="text-3xl font-bold" [class]="overdue() ? 'text-brand-red' : 'text-brand-green'">{{ money(owed()) }}</p>
          <p class="text-sm">
            @if (overdue()) { ✕ {{ overdue() }} {{ overdue() === 1 ? 'periodo vencido' : 'periodos vencidos' }}. Pasa a pagar en caseta. }
            @else if (owed()) { Paga en caseta antes de que termine el periodo. }
            @else { ✓ Estás al corriente. ¡Gracias! }
          </p>
        </section>
        @for (charge of charges(); track charge.id) {
          <article class="card flex items-center justify-between gap-3">
            <div>
              <p class="font-semibold">{{ describe(charge) }}</p>
              <p class="text-sm">{{ charge.houseLabel }}</p>
              <p class="text-sm font-semibold" [class.text-brand-red]="charge.overdue && charge.status === 'pending'">
                {{ charge.overdue && charge.status === 'pending' ? '✕ Vencido' : status[charge.status] }}
              </p>
            </div>
            <p class="font-bold">{{ money(charge.amount) }}</p>
          </article>
        } @empty {
          <p class="card">Todavía no hay cuotas registradas.</p>
        }
      }
    </app-page>
  `,
})
export class Statement implements OnInit {
  private readonly finance = inject(FinanceService);
  protected readonly status = STATUS;
  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;
  protected readonly charges = signal<Charge[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly owed = computed(() =>
    this.charges().filter((c) => c.status === 'pending').reduce((cents, c) => cents + Math.round(c.amount * 100), 0) / 100,
  );
  protected readonly overdue = computed(() => this.charges().filter((c) => c.status === 'pending' && c.overdue).length);

  async ngOnInit(): Promise<void> {
    try {
      this.charges.set(await this.finance.statement());
      this.loaded.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
