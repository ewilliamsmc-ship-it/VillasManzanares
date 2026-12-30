import { Component, inject, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { extraFeeSchema, type ExtraFee, type ExtraFeeRequest } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { formatDay, formatMoney, localInput } from '../../core/format';
import { FinanceService } from './finance.service';

/** La mesa directiva abre y cierra cuotas extraordinarias; pagarlas es opcional. */
@Component({
  selector: 'app-extra-fees',
  imports: [FormsModule, MatButtonModule, MatInputModule],
  template: `
    <section class="card space-y-3">
      <h2 class="font-bold">Cuotas extraordinarias</h2>
      <p class="text-sm">Son opcionales: no cuentan como adeudo.</p>
      @if (notice()) { <p class="font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @for (fee of fees(); track fee.id) {
        <div class="space-y-2 border-t border-stone-200 pt-2">
          <p class="flex justify-between gap-2 font-semibold"><span>{{ fee.name }}</span><span>{{ money(fee.amount) }}</span></p>
          <p class="text-sm">Fecha límite: {{ day(fee.dueDate) }}</p>
          @if (fee.cancelled) {
            <p class="text-sm font-semibold text-brand-red">⊘ Cerrada · pagaron {{ fee.paid }}</p>
          } @else {
            <p class="text-sm">Pagaron {{ fee.paid }} de {{ fee.houses }} departamentos</p>
            @if (fee.pending) {
              @if (cancelling() === fee.id) {
                <p class="font-semibold">Los {{ fee.pending }} que faltan ya no podrán pagarla. Lo ya pagado no se devuelve.</p>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" matButton="outlined" (click)="cancelling.set('')">Conservar</button>
                  <button type="button" matButton="outlined" class="danger" [disabled]="busy()" (click)="cancel(fee)">Sí, cerrar</button>
                </div>
              } @else {
                <button type="button" matButton="outlined" class="danger w-full" (click)="cancelling.set(fee.id)">Cerrar cuota</button>
              }
            }
          }
        </div>
      }

      @if (adding()) {
        <form class="space-y-3 border-t border-stone-200 pt-3" (ngSubmit)="save()">
          <mat-form-field>
            <mat-label>Nombre de la cuota</mat-label>
            <input matInput name="extraName" maxlength="60" autocomplete="off" [(ngModel)]="name" (ngModelChange)="confirming.set(null)" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Monto por departamento (MXN)</mat-label>
            <input matInput type="number" inputmode="decimal" min="0" step="0.01" name="extraAmount" [(ngModel)]="amount"
              (ngModelChange)="confirming.set(null)" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Fecha límite</mat-label>
            <input matInput type="date" name="extraDue" [min]="today" [(ngModel)]="dueDate" (ngModelChange)="confirming.set(null)" />
          </mat-form-field>
          @if (confirming(); as fee) {
            <p class="font-semibold">
              ¿Abrir «{{ fee.name }}», de {{ money(fee.amount) }}, a todos los departamentos activos, con fecha límite {{ day(fee.dueDate) }}?
            </p>
          }
          <div class="grid grid-cols-2 gap-2">
            <button type="button" matButton="outlined" (click)="adding.set(false)">Cerrar</button>
            <button matButton="filled" [disabled]="busy()">{{ confirming() ? 'Sí, abrir cuota' : 'Revisar' }}</button>
          </div>
        </form>
      } @else {
        <button type="button" matButton="outlined" class="w-full" (click)="open()">+ Nueva cuota extraordinaria</button>
      }
    </section>
  `,
})
export class ExtraFees implements OnInit {
  readonly changed = output<void>();
  private readonly finance = inject(FinanceService);
  protected readonly money = formatMoney;
  protected readonly day = formatDay;
  protected readonly today = localInput(new Date()).slice(0, 10);

  protected readonly fees = signal<ExtraFee[]>([]);
  protected readonly adding = signal(false);
  /** Lo que se va a cargar, a la espera del segundo toque. */
  protected readonly confirming = signal<ExtraFeeRequest | null>(null);
  protected readonly cancelling = signal('');
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected name = '';
  protected amount: number | null = null;
  protected dueDate = '';

  ngOnInit(): void {
    void this.reload();
  }

  /** También la llama «Cuotas» cuando aprobar o desactivar cambia quién ha pagado. */
  reload(): Promise<void> {
    return this.run(async () => this.fees.set(await this.finance.extraFees()));
  }

  protected open(): void {
    this.name = '';
    this.amount = null;
    this.dueDate = '';
    this.confirming.set(null);
    this.notice.set('');
    this.error.set('');
    this.adding.set(true);
  }

  protected async save(): Promise<void> {
    const confirmed = this.confirming();
    if (!confirmed) {
      const parsed = extraFeeSchema.safeParse({ name: this.name, amount: this.amount, dueDate: this.dueDate });
      this.error.set(parsed.success ? '' : parsed.error.issues[0].message);
      this.confirming.set(parsed.success ? parsed.data : null);
      return;
    }
    await this.change(async () => {
      await this.finance.addExtraFee(confirmed);
      this.adding.set(false);
      this.notice.set(`«${confirmed.name}» quedó abierta.`);
    });
  }

  protected cancel(fee: ExtraFee) {
    return this.change(async () => {
      await this.finance.cancelExtraFee(fee.id);
      this.notice.set(`«${fee.name}» se cerró.`);
    });
  }

  /** Vuelve a leer la lista y avisa a la pantalla, también si falla. */
  private async change(action: () => Promise<void>): Promise<void> {
    this.notice.set('');
    await this.run(async () => {
      try {
        await action();
      } finally {
        this.confirming.set(null);
        this.cancelling.set('');
        this.fees.set(await this.finance.extraFees());
        this.changed.emit();
      }
    });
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
