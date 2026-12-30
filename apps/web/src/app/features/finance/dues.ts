import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Component, computed, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { feeSchema, previousDebtSchema, type Charge, type Fee, type Frequency, type HouseBalance, type Payment } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, describePeriod, formatMoney, localInput } from '../../core/format';
import { Page } from '../../shared/page';
import { AccountCard } from './account-card';
import { ExtraFees } from './extra-fees';
import { FinanceService } from './finance.service';
import { debtRows, DebtSheet, ReportActions } from './reports';
import { downloadCsv } from '../../core/csv';
import { ReceiptViewer } from './receipt-viewer';

const FREQUENCY: Record<Frequency, string> = { weekly: 'Semanal', biweekly: 'Quincenal', monthly: 'Mensual' };

@Component({
  selector: 'app-dues',
  imports: [DebtSheet, ReportActions, Page, ReceiptViewer, AccountCard, ExtraFees, FormsModule, RouterLink, MatButtonModule, MatInputModule, MatSelectModule],
  template: `
    <app-page title="Cuotas">
      <div class="space-y-4 print:hidden">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (loaded()) {
        @if (editing()) {
          <form class="card space-y-3" (ngSubmit)="saveFee()">
            <h2 class="text-lg font-bold text-brand-green">Cuota de vigilancia</h2>
            <mat-form-field>
              <mat-label>Monto por departamento (MXN)</mat-label>
              <input matInput type="number" inputmode="decimal" min="0" step="0.01" name="amount" [(ngModel)]="amount" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Periodicidad</mat-label>
              <mat-select name="frequency" [(ngModel)]="frequency" [disabled]="!!fee()?.locked">
                <mat-option value="weekly">Semanal</mat-option>
                <mat-option value="biweekly">Quincenal</mat-option>
                <mat-option value="monthly">Mensual</mat-option>
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Se cobra desde</mat-label>
              <input matInput type="date" name="startsOn" [(ngModel)]="startsOn" [disabled]="!!fee()?.locked" />
            </mat-form-field>
            <p class="text-sm">
              @if (fee()?.locked) { Ya hay cargos: el nuevo monto aplica a los periodos siguientes. }
              @else { Cada departamento debe desde esta fecha o desde que se registró, lo que sea posterior. Periodicidad y fecha no se podrán cambiar después. }
            </p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" matButton="outlined" (click)="editing.set(false)">Cancelar</button>
              <button matButton="filled" [disabled]="busy()">Guardar</button>
            </div>
          </form>
        } @else {
          <section class="card flex items-center justify-between gap-3">
            <div>
              <h2 class="font-bold">Cuota de vigilancia</h2>
              @if (fee(); as current) {
                <p>{{ money(current.amount) }} · {{ frequencies[current.frequency] }}</p>
              } @else {
                <p>Sin configurar</p>
              }
            </div>
            <button type="button" matButton="outlined" (click)="openFee()">{{ fee() ? 'Cambiar' : 'Configurar' }}</button>
          </section>
        }

        <app-account-card />

        <app-extra-fees class="block" (changed)="onExtraChanged()" />

        <a matButton="filled" routerLink="/cuotas/pago" class="w-full">Registrar un pago</a>

        <h2 class="text-lg font-bold">Cobros por aprobar ({{ payments().length }})</h2>
        @for (payment of payments(); track payment.id) {
          <article class="card space-y-2">
            <p class="flex justify-between font-bold"><span>{{ payment.houseLabel }}</span><span>{{ money(payment.amount) }}</span></p>
            @if (payment.periods) {
              <p class="text-sm">{{ payment.periods }} {{ payment.periods === 1 ? 'periodo' : 'periodos' }}: {{ period(payment.firstPeriod!, payment.lastPeriod!) }}</p>
            }
            @if (payment.extras) { <p class="text-sm">Extraordinaria: {{ payment.extras }}</p> }
            <p class="text-sm font-semibold">{{ payment.method === 'transfer' ? 'Transferencia' : 'Efectivo en caseta' }}</p>
            @if (payment.method === 'transfer') {
              <app-receipt-viewer [load]="receiptOf(payment.id)" [alt]="'Comprobante de ' + payment.houseLabel" />
            }
            @if (rejecting() === payment.id) {
              <mat-form-field>
                <mat-label>Motivo del rechazo</mat-label>
                <input matInput maxlength="200" [value]="reason()" (input)="reason.set($any($event.target).value)" />
              </mat-form-field>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" matButton="outlined" (click)="rejecting.set('')">Cancelar</button>
                <button type="button" matButton="outlined" class="danger" [disabled]="busy() || reason().trim().length < 3"
                  (click)="reject(payment)">Confirmar rechazo</button>
              </div>
            } @else {
              <div class="grid grid-cols-2 gap-2">
                <button type="button" matButton="filled" [disabled]="busy()" (click)="approve(payment)">Aprobar</button>
                <button type="button" matButton="outlined" class="danger" (click)="rejecting.set(payment.id); reason.set('')">Rechazar</button>
              </div>
            }
          </article>
        } @empty {
          <p class="card">No hay cobros pendientes de aprobar.</p>
        }

        @if (capturing()) {
          <form class="card space-y-3" (ngSubmit)="saveDebt()">
            <h2 class="text-lg font-bold text-brand-green">Adeudo anterior</h2>
            <mat-form-field>
              <mat-label>Departamento</mat-label>
              <mat-select name="debtHouse" [(ngModel)]="debtHouse">
                @for (house of houses(); track house.id) { <mat-option [value]="house.id">{{ house.label }}</mat-option> }
              </mat-select>
            </mat-form-field>
            <mat-form-field>
              <mat-label>Monto que debe (MXN)</mat-label>
              <input matInput type="number" inputmode="decimal" min="0" step="0.01" name="debtAmount" [(ngModel)]="debtAmount" />
            </mat-form-field>
            <mat-form-field>
              <mat-label>Deuda acumulada hasta</mat-label>
              <input matInput type="date" name="debtDate" [(ngModel)]="debtDate" />
            </mat-form-field>
            <p class="text-sm">Se cobra completo, en un solo pago. Para cobrarlo en partes, captura varios con fechas distintas.</p>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" matButton="outlined" (click)="capturing.set(false)">Cancelar</button>
              <button matButton="filled" [disabled]="busy() || !debtHouse">Guardar adeudo</button>
            </div>
          </form>
        } @else {
          <button type="button" matButton="outlined" class="w-full" (click)="openDebt()">+ Capturar adeudo anterior</button>
        }

        <h2 class="text-lg font-bold">Adeudos: {{ money(debt()) }} vencidos</h2>
        <app-report-actions title="Reporte de adeudos" (excel)="exportDebts()" />
        @for (house of debtors(); track house.id) {
          <article class="card space-y-2">
            <p class="flex justify-between gap-2 font-bold">
              <span>{{ house.label }}</span>
              <span [class.text-brand-red]="house.overdueCount">{{ money(house.pendingTotal) }}</span>
            </p>
            <p class="text-sm">{{ house.residents ?? 'Sin residentes activos' }}</p>
            <p class="text-sm">Vencidos: {{ house.overdueCount }} · Por pagar: {{ house.pendingCount }}</p>
            <button type="button" matButton="outlined" class="w-full" [attr.aria-expanded]="expanded() === house.id"
              (click)="toggle(house)">{{ expanded() === house.id ? 'Ocultar periodos' : 'Ver periodos' }}</button>
            @if (expanded() === house.id) {
              <ul class="divide-y divide-stone-200">
                @for (charge of charges(); track charge.id) {
                  <li class="flex items-center justify-between gap-2 py-2">
                    <span class="text-sm">{{ describe(charge) }}<br />{{ money(charge.amount) }}</span>
                    @if (charge.status === 'in_review') {
                      <span class="text-sm">En revisión</span>
                    } @else if (cancelling() === charge.id) {
                      <button type="button" matButton="outlined" class="danger" [disabled]="busy()" (click)="cancel(charge)">Sí, condonar</button>
                    } @else {
                      <button type="button" matButton="outlined" (click)="cancelling.set(charge.id)">Condonar</button>
                    }
                  </li>
                }
              </ul>
            }
            @if (!house.residents) {
              @if (removing() === house.id) {
                <p class="font-semibold">Se desactivará y se condonarán {{ money(house.pendingTotal) }} pendientes.</p>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" matButton="outlined" (click)="removing.set('')">Conservar</button>
                  <button type="button" matButton="outlined" class="danger" [disabled]="busy()" (click)="deactivate(house)">Sí, desactivar</button>
                </div>
              } @else {
                <button type="button" matButton="outlined" class="danger w-full" (click)="removing.set(house.id)">Desactivar departamento</button>
              }
            }
          </article>
        } @empty {
          <p class="card">No hay adeudos ni departamentos vacíos.</p>
        }
      }
      </div>
      @if (loaded()) { <app-debt-sheet class="hidden print:block" [houses]="houses()" /> }
    </app-page>
  `,
})
export class Dues implements OnInit {
  private readonly finance = inject(FinanceService);
  private readonly extraCard = viewChild(ExtraFees);
  protected readonly money = formatMoney;
  protected readonly period = describePeriod;
  protected readonly describe = describeCharge;
  protected readonly frequencies = FREQUENCY;

  protected readonly fee = signal<Fee | null>(null);
  protected readonly payments = signal<Payment[]>([]);
  protected readonly houses = signal<HouseBalance[]>([]);
  protected readonly charges = signal<Charge[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly editing = signal(false);
  protected readonly expanded = signal('');
  /** Una función estable por renglón para el visor. */
  protected readonly receiptOf = (id: string) => () => this.finance.paymentReceipt(id);
  protected readonly rejecting = signal('');
  protected readonly cancelling = signal('');
  protected readonly reason = signal('');
  protected readonly notice = signal('');
  protected readonly error = signal('');

  protected readonly capturing = signal(false);
  protected readonly removing = signal('');
  protected debtHouse = '';
  protected debtAmount: number | null = null;
  protected debtDate = '';

  protected amount: number | null = null;
  protected frequency: Frequency = 'weekly';
  protected startsOn = '';

  /** Primero quienes más deben; los vacíos aparecen para poder desactivarlos. */
  protected readonly debtors = computed(() =>
    this.houses()
      .filter((h) => h.pendingCount > 0 || !h.residents)
      .sort((a, b) => b.overdueTotal - a.overdueTotal),
  );
  protected readonly debt = computed(
    () => this.houses().reduce((cents, h) => cents + Math.round(h.overdueTotal * 100), 0) / 100,
  );

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  protected exportDebts(): void {
    downloadCsv(`adeudos-${localInput(new Date()).slice(0, 10)}.csv`, debtRows(this.houses()));
  }

  /** Cambiaron los adeudos de todos: se vuelve a leer. */
  protected onExtraChanged() {
    this.expanded.set('');
    return this.run(() => this.refresh());
  }

  protected openFee(): void {
    const fee = this.fee();
    this.amount = fee?.amount ?? null;
    this.frequency = fee?.frequency ?? 'weekly';
    this.startsOn = fee?.startsOn ?? localInput(new Date()).slice(0, 10);
    this.notice.set('');
    this.editing.set(true);
  }

  protected async saveFee(): Promise<void> {
    const parsed = feeSchema.safeParse({ amount: this.amount, frequency: this.frequency, startsOn: this.startsOn });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    await this.run(async () => {
      await this.finance.saveFee(parsed.data);
      this.editing.set(false);
      this.notice.set('Cuota guardada.');
      await this.refresh();
    });
  }

  protected openDebt(): void {
    this.debtHouse = '';
    this.debtAmount = null;
    this.debtDate = localInput(new Date(Date.now() - 86_400_000)).slice(0, 10);
    this.notice.set('');
    this.capturing.set(true);
  }

  protected async saveDebt(): Promise<void> {
    const parsed = previousDebtSchema.safeParse({ amount: this.debtAmount, date: this.debtDate });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    await this.run(async () => {
      await this.finance.addPreviousDebt(this.debtHouse, parsed.data.amount, parsed.data.date);
      this.capturing.set(false);
      this.expanded.set('');
      this.notice.set('Adeudo anterior capturado.');
      await this.refresh();
    });
  }

  protected deactivate(house: HouseBalance) {
    return this.act(() => this.finance.deactivateHouse(house.id), `${house.label} quedó desactivado.`);
  }

  protected approve(payment: Payment) {
    return this.act(() => this.finance.approve(payment.id), `Cobro de ${payment.houseLabel} aprobado.`);
  }

  protected reject(payment: Payment) {
    return this.act(() => this.finance.reject(payment.id, this.reason()), `Cobro de ${payment.houseLabel} rechazado.`);
  }

  protected cancel(charge: Charge) {
    return this.act(() => this.finance.cancelCharge(charge.id), 'Periodo condonado.');
  }

  protected async toggle(house: HouseBalance): Promise<void> {
    if (this.expanded() === house.id) {
      this.expanded.set('');
      return;
    }
    await this.run(async () => {
      // Las opcionales no son adeudo: se administran en su tarjeta.
      this.charges.set((await this.finance.openCharges(house.id)).filter((c) => !c.concept));
      this.cancelling.set('');
      this.expanded.set(house.id);
    });
  }

  /** Ejecuta un cambio y vuelve a leer todo, también si falla. */
  private async act(change: () => Promise<void>, message: string): Promise<void> {
    this.notice.set('');
    await this.run(async () => {
      try {
        await change();
        this.notice.set(message);
      } finally {
        this.rejecting.set('');
        this.cancelling.set('');
        this.removing.set('');
        this.expanded.set('');
        await Promise.all([this.refresh(), this.extraCard()?.reload()]);
      }
    });
  }

  private async refresh(): Promise<void> {
    const [{ fee }, payments, houses] = await Promise.all([
      this.finance.fee(),
      this.finance.payments(),
      this.finance.houses(),
    ]);
    this.fee.set(fee);
    this.payments.set(payments);
    this.houses.set(houses);
    this.loaded.set(true);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
