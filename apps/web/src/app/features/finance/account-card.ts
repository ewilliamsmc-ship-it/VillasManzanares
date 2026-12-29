import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { bankAccountSchema, type BankAccount } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { formatDay, localInput } from '../../core/format';
import { FinanceService } from './finance.service';

/** El administrador captura a qué cuenta transfieren los vecinos. */
@Component({
  selector: 'app-account-card',
  imports: [FormsModule, MatButtonModule, MatInputModule],
  host: { class: 'block' },
  template: `
    @if (editing()) {
      <form class="card space-y-3" (ngSubmit)="save()">
        <h2 class="text-lg font-bold text-brand-green">Cuenta para transferencias</h2>
        <mat-form-field>
          <mat-label>Banco</mat-label>
          <input matInput name="bank" maxlength="60" autocomplete="off" [(ngModel)]="form.bank" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Titular</mat-label>
          <input matInput name="holder" maxlength="120" autocomplete="off" [(ngModel)]="form.holder" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>CLABE (18 dígitos)</mat-label>
          <input matInput name="clabe" inputmode="numeric" maxlength="22" autocomplete="off" [(ngModel)]="form.clabe" />
        </mat-form-field>
        <p class="text-sm">Revísala bien: los vecinos transferirán a esta cuenta.</p>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <div class="grid grid-cols-2 gap-2">
          <button type="button" matButton="outlined" (click)="editing.set(false)">Cancelar</button>
          <button matButton="filled" [disabled]="busy()">Guardar</button>
        </div>
      </form>
    } @else if (loaded()) {
      <section class="card flex items-center justify-between gap-3">
        <div class="min-w-0">
          <h2 class="font-bold">Cuenta para transferencias</h2>
          @if (account(); as current) {
            <p>{{ current.bank }} · {{ current.holder }}</p>
            <p class="font-mono break-all">{{ current.clabe }}</p>
            @if (current.updatedAt) { <p class="text-sm">Cambiada el {{ when(current.updatedAt) }} por {{ current.updatedBy }}</p> }
          } @else {
            <p>Sin capturar</p>
          }
        </div>
        <button type="button" matButton="outlined" (click)="open()">{{ account() ? 'Cambiar' : 'Capturar' }}</button>
      </section>
    } @else if (error()) {
      <p class="error" role="alert">{{ error() }}</p>
    }
  `,
})
export class AccountCard implements OnInit {
  private readonly finance = inject(FinanceService);
  protected readonly account = signal<BankAccount | null>(null);
  protected readonly loaded = signal(false);
  protected readonly editing = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly when = (instant: string) => formatDay(localInput(new Date(instant)).slice(0, 10));
  protected form: BankAccount = { bank: '', holder: '', clabe: '' };

  async ngOnInit(): Promise<void> {
    try {
      this.account.set((await this.finance.account()).account);
      this.loaded.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  protected open(): void {
    this.form = { ...(this.account() ?? { bank: '', holder: '', clabe: '' }) };
    this.error.set('');
    this.editing.set(true);
  }

  protected async save(): Promise<void> {
    const parsed = bankAccountSchema.safeParse(this.form);
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      this.account.set((await this.finance.saveAccount(parsed.data)).account);
      this.editing.set(false);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
