import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  cancelExpenseSchema,
  EXPENSE_CATEGORIES,
  expenseSchema,
  openingSchema,
  type CashReport,
  type Expense,
  type ExpenseCategory,
} from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { formatDay, formatMoney, localInput } from '../../core/format';
import { SessionService } from '../../core/session.service';
import { Page } from '../../shared/page';
import { FinanceService } from './finance.service';
import { cashRows, CashSheet, ReportActions } from './reports';
import { downloadCsv } from '../../core/csv';
import { ReceiptViewer } from './receipt-viewer';
import { toJpeg, UNREADABLE_PHOTO } from './photo';
import { PhotoField } from './photo-field';

const today = () => localInput(new Date()).slice(0, 10);

@Component({
  selector: 'app-cash',
  imports: [CashSheet, ReportActions, Page, ReceiptViewer, FormsModule, PhotoField, MatButtonModule, MatInputModule, MatSelectModule],
  template: `
    <app-page [title]="isAdmin ? 'Caja' : 'Finanzas'">
      <div class="space-y-4 print:hidden">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <mat-form-field>
        <mat-label>Mes</mat-label>
        <input matInput type="month" [max]="currentMonth" [value]="month()" (change)="pick($any($event.target).value)" />
      </mat-form-field>

      @if (report(); as data) {
        <section class="card space-y-1">
          @if (data.balanceEnd !== null) {
            <p class="text-center text-sm font-semibold">Saldo en caja</p>
            <p class="text-center text-3xl font-bold" [class]="data.balanceEnd < 0 ? 'text-brand-red' : 'text-brand-green'">
              {{ money(data.balanceEnd) }}
            </p>
            <p class="flex justify-between">
              <span>Al empezar el mes{{ data.captured ? ' (contado)' : '' }}</span><span>{{ money(data.balanceStart!) }}</span>
            </p>
            @if (difference(); as gap) {
              <p class="text-sm font-semibold text-brand-red">
                Por los movimientos debía haber {{ money(data.captured!.calculated!) }}:
                {{ gap > 0 ? 'sobran' : 'faltan' }} {{ money(gap > 0 ? gap : -gap) }}.
              </p>
            }
          }
          <p class="flex justify-between"><span>+ Ingresos</span><span>{{ money(data.incomeTotal) }}</span></p>
          <p class="flex justify-between"><span>− Egresos</span><span>{{ money(data.expenseTotal) }}</span></p>
          @if (!data.opening) { <p class="text-sm">Todavía no se captura el saldo de caja.</p> }
        </section>

        @if (isAdmin) { <app-report-actions title="Reporte del mes" (excel)="exportMonth(data)" /> }

        @if (isAdmin && month() === currentMonth) {
          @if (!data.opening || counting()) {
            <form class="card space-y-3" (ngSubmit)="saveOpening()">
              <h2 class="text-lg font-bold text-brand-green">Saldo al empezar el mes</h2>
              <mat-form-field>
                <mat-label>Dinero que había el día 1 (MXN)</mat-label>
                <input matInput type="number" inputmode="decimal" min="0" step="0.01" name="openingAmount"
                  [(ngModel)]="openingAmount" (ngModelChange)="confirmingOpening.set(false)" />
              </mat-form-field>
              <p class="text-sm">
                Cuéntalo sin los movimientos de este mes. Si difiere de lo que dan los movimientos, la diferencia queda a la
                vista de los vecinos.
              </p>
              @if (confirmingOpening()) {
                <p class="font-semibold">¿Guardar {{ money(openingAmount ?? 0) }} como saldo al {{ day(monthStart) }}?</p>
              }
              <div class="grid grid-cols-2 gap-2">
                @if (data.opening) {
                  <button type="button" matButton="outlined" (click)="counting.set(false)">Cancelar</button>
                }
                <button matButton="filled" [class.col-span-2]="!data.opening" [disabled]="busy()">
                  {{ confirmingOpening() ? 'Sí, guardar saldo' : 'Guardar saldo' }}
                </button>
              </div>
            </form>
          } @else {
            <button type="button" matButton="outlined" class="w-full" (click)="openCount()">
              {{ data.captured ? 'Corregir el saldo del mes' : 'Capturar el saldo del mes' }}
            </button>
          }
        }

        @if (isAdmin && data.opening) {
          @if (adding()) {
            <form class="card space-y-3" (ngSubmit)="saveExpense()">
              <h2 class="text-lg font-bold text-brand-green">Nuevo egreso</h2>
              <mat-form-field>
                <mat-label>En qué se gastó</mat-label>
                <input matInput name="concept" maxlength="120" autocomplete="off" [(ngModel)]="concept" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Categoría</mat-label>
                <mat-select name="category" [(ngModel)]="category">
                  @for (option of categories; track option) { <mat-option [value]="option">{{ option }}</mat-option> }
                </mat-select>
              </mat-form-field>
              <mat-form-field>
                <mat-label>Monto (MXN)</mat-label>
                <input matInput type="number" inputmode="decimal" min="0" step="0.01" name="amount" [(ngModel)]="amount" />
              </mat-form-field>
              <mat-form-field>
                <mat-label>Fecha</mat-label>
                <input matInput type="date" name="date" [min]="data.opening.date" [max]="todayDate" [(ngModel)]="date" />
              </mat-form-field>
              <app-photo-field (picked)="photo = $event; error.set('')" />
              <div class="grid grid-cols-2 gap-2">
                <button type="button" matButton="outlined" (click)="adding.set(false)">Cancelar</button>
                <button matButton="filled" [disabled]="busy()">Guardar egreso</button>
              </div>
            </form>
          } @else {
            <button type="button" matButton="filled" class="w-full" (click)="openExpense()">+ Registrar egreso</button>
          }
        }

        <h2 class="text-lg font-bold">Ingresos</h2>
        @for (line of data.income; track line.category) {
          <p class="card flex justify-between gap-3">
            <span>{{ line.category }} ({{ line.count }} {{ line.count === 1 ? 'pago' : 'pagos' }})</span>
            <span class="font-bold">{{ money(line.total) }}</span>
          </p>
        } @empty {
          <p class="card">No hay ingresos este mes.</p>
        }

        <h2 class="text-lg font-bold">Egresos</h2>
        @for (expense of data.expenses; track expense.id) {
          <article class="card space-y-2">
            <p class="flex justify-between gap-3 font-bold">
              <span>{{ expense.concept }}</span>
              <span [class.line-through]="expense.cancelReason">{{ money(expense.amount) }}</span>
            </p>
            <p class="text-sm">{{ day(expense.date) }} · {{ expense.category }}</p>
            @if (expense.cancelReason) {
              <p class="text-sm font-semibold text-brand-red">⊘ Cancelado: {{ expense.cancelReason }}</p>
            }
            @if (isAdmin) {
              <app-receipt-viewer [load]="receiptOf(expense.id)" [alt]="'Comprobante de ' + expense.concept" />
              @if (!expense.cancelReason) {
                @if (cancelling() === expense.id) {
                  <mat-form-field>
                    <mat-label>Motivo de la cancelación</mat-label>
                    <input matInput maxlength="200" [value]="reason()" (input)="reason.set($any($event.target).value)" />
                  </mat-form-field>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" matButton="outlined" (click)="cancelling.set('')">Conservar</button>
                    <button type="button" matButton="outlined" class="danger" [disabled]="busy()" (click)="cancel(expense)">Confirmar</button>
                  </div>
                } @else {
                  <button type="button" matButton="outlined" class="danger w-full" (click)="cancelling.set(expense.id); reason.set('')">
                    Cancelar egreso
                  </button>
                }
              }
            }
          </article>
        } @empty {
          <p class="card">No hay egresos este mes.</p>
        }
      }
      </div>
      @if (isAdmin) { <app-cash-sheet class="hidden print:block" [report]="report()" /> }
    </app-page>
  `,
})
export class Cash implements OnInit {
  private readonly finance = inject(FinanceService);
  protected readonly isAdmin = inject(SessionService).user()?.role === 'admin';
  protected readonly categories = EXPENSE_CATEGORIES;
  protected readonly money = formatMoney;
  protected readonly day = formatDay;
  protected readonly todayDate = today();
  protected readonly currentMonth = this.todayDate.slice(0, 7);

  protected readonly month = signal(this.currentMonth);
  private readonly loaded = signal<CashReport | null>(null);
  /** Mientras llega otro mes no se muestran las cifras del anterior. */
  protected readonly report = computed(() => (this.loaded()?.month === this.month() ? this.loaded() : null));
  /** Una función estable por renglón para el visor. */
  protected readonly receiptOf = (id: string) => () => this.finance.receipt(id);
  protected readonly adding = signal(false);
  protected readonly confirmingOpening = signal(false);
  protected readonly counting = signal(false);
  protected readonly monthStart = `${this.currentMonth}-01`;
  /** Lo contado menos lo que daban los movimientos; cero si coincide o no hay con qué comparar. */
  protected readonly difference = computed(() => {
    const captured = this.report()?.captured;
    if (!captured || captured.calculated === null) return 0;
    return (Math.round(captured.amount * 100) - Math.round(captured.calculated * 100)) / 100;
  });
  protected readonly cancelling = signal('');
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');

  protected openingAmount: number | null = null;
  protected concept = '';
  protected category: ExpenseCategory = 'Mantenimiento';
  protected amount: number | null = null;
  protected date = this.todayDate;
  protected photo: File | null = null;

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  protected pick(month: string): void {
    this.month.set(month || this.currentMonth);
    this.cancelling.set('');
    // El formulario desaparece al cambiar de mes; se cierra para no conservar una foto que ya no se ve.
    this.adding.set(false);
    this.counting.set(false);
    this.notice.set('');
    void this.run(() => this.refresh());
  }

  protected async saveOpening(): Promise<void> {
    const parsed = openingSchema.safeParse({ amount: this.openingAmount, month: this.currentMonth });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    if (!this.confirmingOpening()) {
      this.confirmingOpening.set(true);
      return;
    }
    await this.run(async () => {
      await this.finance.saveOpening(parsed.data);
      this.counting.set(false);
      this.confirmingOpening.set(false);
      this.notice.set('Saldo del mes guardado.');
      await this.refresh();
    });
  }

  protected exportMonth(report: CashReport): void {
    downloadCsv(`caja-${report.month}.csv`, cashRows(report));
  }

  protected openCount(): void {
    this.openingAmount = null;
    this.confirmingOpening.set(false);
    this.notice.set('');
    this.error.set('');
    this.counting.set(true);
  }

  protected openExpense(): void {
    this.concept = '';
    this.amount = null;
    this.date = this.todayDate;
    this.photo = null;
    this.notice.set('');
    this.error.set('');
    this.adding.set(true);
  }

  protected async saveExpense(): Promise<void> {
    await this.run(async () => {
      let receipt = '';
      if (this.photo) {
        try {
          receipt = await toJpeg(this.photo);
        } catch {
          this.error.set(UNREADABLE_PHOTO);
          return;
        }
      }
      const parsed = expenseSchema.safeParse({
        concept: this.concept,
        category: this.category,
        amount: this.amount,
        date: this.date,
        receipt,
      });
      if (!parsed.success) {
        this.error.set(parsed.error.issues[0].message);
        return;
      }
      await this.finance.addExpense(parsed.data);
      this.adding.set(false);
      this.notice.set('Egreso registrado.');
      this.month.set(parsed.data.date.slice(0, 7));
      await this.refresh();
    });
  }

  protected async cancel(expense: Expense): Promise<void> {
    const parsed = cancelExpenseSchema.safeParse({ reason: this.reason() });
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    await this.run(async () => {
      await this.finance.cancelExpense(expense.id, parsed.data.reason);
      this.cancelling.set('');
      this.notice.set('Egreso cancelado.');
      await this.refresh();
    });
  }

  private async refresh(): Promise<void> {
    const report = await this.finance.report(this.month());
    // Una respuesta atrasada de otro mes se ignora.
    if (report.month === this.month()) this.loaded.set(report);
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
      if (this.error()) window.scrollTo({ top: 0 });
    }
  }
}
