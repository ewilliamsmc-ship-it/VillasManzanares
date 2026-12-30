import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { Charge, ChargeStatus, MyPayment } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, formatDay, formatMoney, localInput } from '../../core/format';
import { Page } from '../../shared/page';
import { FinanceService } from './finance.service';
import { TransferForm } from './transfer-form';

const TRANSFER: Record<MyPayment['status'], string> = {
  submitted: '… En revisión',
  approved: '✓ Aprobada',
  rejected: '✕ Rechazada',
};

const STATUS: Record<ChargeStatus, string> = {
  pending: '◷ Por pagar',
  in_review: '… En revisión',
  paid: '✓ Pagado',
  cancelled: '⊘ Condonado',
};

@Component({
  selector: 'app-statement',
  imports: [Page, TransferForm, MatButtonModule],
  template: `
    <app-page title="Estado de cuenta">
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (loaded()) {
        <section class="card text-center">
          <p class="text-sm font-semibold">Saldo por pagar</p>
          <p class="text-3xl font-bold" [class]="overdue() ? 'text-brand-red' : 'text-brand-green'">{{ money(owed()) }}</p>
          <p class="text-sm">
            @if (overdue()) { ✕ {{ overdue() }} {{ overdue() === 1 ? 'periodo vencido' : 'periodos vencidos' }}. Paga en caseta o por transferencia. }
            @else if (owed()) { Paga en caseta o por transferencia antes de que termine el periodo. }
            @else { ✓ Estás al corriente. ¡Gracias! }
          </p>
        </section>
        @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
        @if (paying()) {
          <app-transfer-form class="block" [charges]="pending()" (sent)="onSent()" (failed)="refresh()" (closed)="paying.set(false)" />
        } @else if (pending().length) {
          <button type="button" matButton="filled" class="w-full" (click)="paying.set(true); notice.set('')">
            Pagar con transferencia
          </button>
        }
        @if (transfers().length) {
          <section class="card space-y-2">
            <h2 class="font-bold">Mis transferencias</h2>
            <ul class="divide-y divide-stone-200">
              @for (transfer of transfers(); track transfer.id) {
                <li class="py-2">
                  <p class="flex justify-between gap-2">
                    <span class="font-semibold">{{ transferStatus[transfer.status] }}</span>
                    <span class="font-bold">{{ money(transfer.amount) }}</span>
                  </p>
                  <p class="text-sm">{{ sentOn(transfer) }} · {{ transfer.houseLabel }}</p>
                  @if (transfer.status === 'rejected') { <p class="text-sm text-brand-red">{{ transfer.rejectionReason }}</p> }
                </li>
              }
            </ul>
          </section>
        }
        <h2 class="text-lg font-bold">Periodos</h2>
        @for (charge of listed(); track charge.id) {
          <article class="card flex items-center justify-between gap-3">
            <div>
              <p class="font-semibold">{{ describe(charge) }}</p>
              <p class="text-sm">{{ charge.houseLabel }}</p>
              <p class="text-sm font-semibold" [class.text-brand-red]="charge.overdue && charge.status === 'pending'">
                {{ label(charge) }}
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
  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;
  protected readonly charges = signal<Charge[]>([]);
  protected readonly loaded = signal(false);
  /** Una extraordinaria cerrada sin pagar deja de mostrarse: nunca se debió. */
  protected readonly listed = computed(() => this.charges().filter((c) => !(c.concept && c.status === 'cancelled')));
  protected readonly label = (charge: Charge) => {
    if (charge.status !== 'pending') return STATUS[charge.status];
    if (charge.concept) return '○ Opcional';
    return charge.overdue ? '✕ Vencido' : STATUS.pending;
  };
  protected readonly error = signal('');
  protected readonly owed = computed(() =>
    this.charges().filter((c) => c.status === 'pending' && !c.concept).reduce((cents, c) => cents + Math.round(c.amount * 100), 0) / 100,
  );
  protected readonly pending = computed(() => this.charges().filter((c) => c.status === 'pending'));
  protected readonly transfers = signal<MyPayment[]>([]);
  protected readonly transferStatus = TRANSFER;
  protected readonly paying = signal(false);
  protected readonly notice = signal('');
  protected readonly sentOn = (transfer: MyPayment) => formatDay(localInput(new Date(transfer.submittedAt)).slice(0, 10));
  protected readonly overdue = computed(() => this.charges().filter((c) => c.status === 'pending' && c.overdue).length);

  ngOnInit(): void {
    void this.refresh();
  }

  protected onSent(): void {
    this.paying.set(false);
    this.notice.set('Comprobante enviado. La mesa directiva lo revisará.');
    void this.refresh();
  }

  protected async refresh(): Promise<void> {
    try {
      const [charges, transfers] = await Promise.all([this.finance.statement(), this.finance.myPayments()]);
      this.charges.set(charges);
      this.transfers.set(transfers);
      this.loaded.set(true);
      this.error.set('');
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
