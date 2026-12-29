import { Component, computed, inject, OnDestroy, OnInit, signal } from '@angular/core';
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
import { toJpeg } from './photo';

const today = () => localInput(new Date()).slice(0, 10);

@Component({
  selector: 'app-cash',
  imports: [Page, FormsModule],
  template: `
    <app-page [title]="isAdmin ? 'Caja' : 'Finanzas'">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <label class="label">Mes
        <input class="field" type="month" [max]="currentMonth" [value]="month()" (change)="pick($any($event.target).value)" />
      </label>

      @if (report(); as data) {
        <section class="card space-y-1">
          @if (data.balanceEnd !== null) {
            <p class="text-center text-sm font-semibold">Saldo en caja</p>
            <p class="text-center text-3xl font-bold" [class]="data.balanceEnd < 0 ? 'text-brand-red' : 'text-brand-green'">
              {{ money(data.balanceEnd) }}
            </p>
            <p class="flex justify-between"><span>Al empezar el mes</span><span>{{ money(data.balanceStart!) }}</span></p>
          }
          <p class="flex justify-between"><span>+ Ingresos</span><span>{{ money(data.incomeTotal) }}</span></p>
          <p class="flex justify-between"><span>− Egresos</span><span>{{ money(data.expenseTotal) }}</span></p>
          @if (!data.opening) { <p class="text-sm">Todavía no se captura el saldo inicial.</p> }
        </section>

        @if (isAdmin && !data.opening) {
          <form class="card space-y-3" (ngSubmit)="saveOpening()">
            <h2 class="text-lg font-bold text-brand-green">Saldo inicial de caja</h2>
            <label class="label">Dinero que había (MXN)
              <input class="field" type="number" inputmode="decimal" min="0" step="0.01" name="openingAmount" [(ngModel)]="openingAmount" />
            </label>
            <label class="label">Al empezar el día
              <input class="field" type="date" name="openingDate" [max]="todayDate" [(ngModel)]="openingDate" />
            </label>
            <p class="text-sm">Se captura una sola vez y no se puede cambiar. Los movimientos anteriores a esa fecha no se suman.</p>
            @if (confirmingOpening()) {
              <p class="font-semibold">¿Guardar {{ money(openingAmount ?? 0) }} al {{ day(openingDate) }}?</p>
            }
            <button class="btn-primary w-full" [disabled]="busy()">
              {{ confirmingOpening() ? 'Sí, guardar saldo' : 'Guardar saldo' }}
            </button>
          </form>
        }

        @if (isAdmin && data.opening) {
          @if (adding()) {
            <form class="card space-y-3" (ngSubmit)="saveExpense()">
              <h2 class="text-lg font-bold text-brand-green">Nuevo egreso</h2>
              <label class="label">En qué se gastó
                <input class="field" name="concept" maxlength="120" autocomplete="off" [(ngModel)]="concept" />
              </label>
              <label class="label">Categoría
                <select class="field" name="category" [(ngModel)]="category">
                  @for (option of categories; track option) { <option [value]="option">{{ option }}</option> }
                </select>
              </label>
              <label class="label">Monto (MXN)
                <input class="field" type="number" inputmode="decimal" min="0" step="0.01" name="amount" [(ngModel)]="amount" />
              </label>
              <label class="label">Fecha
                <input class="field" type="date" name="date" [min]="data.opening.date" [max]="todayDate" [(ngModel)]="date" />
              </label>
              <label class="label">Foto del comprobante
                <input class="field py-2" type="file" accept="image/*" (change)="choose($event)" />
              </label>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" class="btn-secondary" (click)="adding.set(false)">Cancelar</button>
                <button class="btn-primary" [disabled]="busy()">Guardar egreso</button>
              </div>
            </form>
          } @else {
            <button type="button" class="btn-primary w-full" (click)="openExpense()">+ Registrar egreso</button>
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
              <button type="button" class="btn-secondary w-full" (click)="showReceipt(expense)">
                {{ receipt()?.id === expense.id ? 'Ocultar comprobante' : 'Ver comprobante' }}
              </button>
              @if (receipt()?.id === expense.id) {
                <img [src]="receipt()!.url" [alt]="'Comprobante de ' + expense.concept" class="w-full rounded-lg" />
              }
              @if (!expense.cancelReason) {
                @if (cancelling() === expense.id) {
                  <label class="label">Motivo de la cancelación
                    <input class="field" maxlength="200" [value]="reason()" (input)="reason.set($any($event.target).value)" />
                  </label>
                  <div class="grid grid-cols-2 gap-2">
                    <button type="button" class="btn-secondary" (click)="cancelling.set('')">Conservar</button>
                    <button type="button" class="btn-danger" [disabled]="busy()" (click)="cancel(expense)">Confirmar</button>
                  </div>
                } @else {
                  <button type="button" class="btn-danger w-full" (click)="cancelling.set(expense.id); reason.set('')">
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
    </app-page>
  `,
})
export class Cash implements OnInit, OnDestroy {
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
  protected readonly receipt = signal<{ id: string; url: string } | null>(null);
  protected readonly adding = signal(false);
  protected readonly confirmingOpening = signal(false);
  protected readonly cancelling = signal('');
  protected readonly reason = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');

  protected openingAmount: number | null = null;
  protected openingDate = this.todayDate;
  protected concept = '';
  protected category: ExpenseCategory = 'Mantenimiento';
  protected amount: number | null = null;
  protected date = this.todayDate;
  private photo: File | null = null;

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  ngOnDestroy(): void {
    this.closeReceipt();
  }

  protected pick(month: string): void {
    this.month.set(month || this.currentMonth);
    this.closeReceipt();
    this.cancelling.set('');
    this.notice.set('');
    void this.run(() => this.refresh());
  }

  protected async saveOpening(): Promise<void> {
    const parsed = openingSchema.safeParse({ amount: this.openingAmount, date: this.openingDate });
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
      this.notice.set('Saldo inicial guardado.');
      await this.refresh();
    });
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

  protected choose(event: Event): void {
    this.photo = (event.target as HTMLInputElement).files?.[0] ?? null;
  }

  protected async saveExpense(): Promise<void> {
    await this.run(async () => {
      let receipt = '';
      if (this.photo) {
        try {
          receipt = await toJpeg(this.photo);
        } catch {
          this.error.set('No se pudo leer la foto. Toma otra o elige una imagen JPG o PNG.');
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

  protected async showReceipt(expense: Expense): Promise<void> {
    const open = this.receipt()?.id === expense.id;
    this.closeReceipt();
    if (open) return;
    await this.run(async () => {
      const file = await this.finance.receipt(expense.id);
      this.receipt.set({ id: expense.id, url: URL.createObjectURL(file) });
    });
  }

  private closeReceipt(): void {
    const current = this.receipt();
    if (current) URL.revokeObjectURL(current.url);
    this.receipt.set(null);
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
