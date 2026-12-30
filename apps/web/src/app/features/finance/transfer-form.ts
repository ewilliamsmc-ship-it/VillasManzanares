import { Component, computed, inject, input, linkedSignal, OnInit, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { BankAccount, Charge } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, formatMoney } from '../../core/format';
import { FinanceService } from './finance.service';
import { toJpeg, UNREADABLE_PHOTO } from './photo';
import { OptionalPicker } from './optional-picker';
import { PhotoField } from './photo-field';

/** El vecino elige cuántos periodos pagó y sube la foto de su transferencia. */
@Component({
  selector: 'app-transfer-form',
  imports: [MatButtonModule, MatInputModule, MatSelectModule, PhotoField, OptionalPicker],
  template: `
    <section class="card space-y-3">
      <h2 class="text-lg font-bold text-brand-green">Pago por transferencia</h2>
      @if (account(); as current) {
        <div class="rounded-lg bg-brand-green-light p-3">
          <p class="text-sm">Transfiere a</p>
          <p class="font-semibold">{{ current.bank }} · {{ current.holder }}</p>
          <p class="font-mono text-lg font-bold break-all">{{ current.clabe }}</p>
          <button type="button" matButton="outlined" class="w-full" (click)="copy(current.clabe)">
            {{ copied() ? '✓ CLABE copiada' : 'Copiar CLABE' }}
          </button>
        </div>
      } @else if (account() === null) {
        <p>La mesa directiva aún no publica la cuenta. Pídesela antes de transferir.</p>
      } @else if (accountError()) {
        <div class="error space-y-2" role="alert">
          <p>No se pudo consultar la cuenta. {{ accountError() }}</p>
          <button type="button" matButton="outlined" class="w-full" (click)="loadAccount()">Reintentar</button>
        </div>
      }
      @if (houses().length > 1) {
        <mat-form-field>
          <mat-label>Departamento</mat-label>
          <mat-select [value]="houseId()" (selectionChange)="houseId.set($event.value)">
            @for (house of houses(); track house.id) { <mat-option [value]="house.id">{{ house.label }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }
      @if (open().length) {
        <mat-form-field>
          <mat-label>Periodos que pagaste</mat-label>
          <mat-select [value]="count()" (selectionChange)="count.set($event.value)">
            @if (extras().length) { <mat-option [value]="0">0</mat-option> }
            @for (charge of open(); track charge.id; let i = $index) { <mat-option [value]="i + 1">{{ i + 1 }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }
      @if (extras().length) { <app-optional-picker [charges]="extras()" [(selected)]="selected" /> }
      <ul class="divide-y divide-stone-200">
        @for (charge of chosen(); track charge.id) {
          <li class="flex justify-between gap-2 py-2">
            <span>{{ describe(charge) }}</span><span class="font-semibold">{{ money(charge.amount) }}</span>
          </li>
        }
      </ul>
      <p class="flex justify-between text-xl font-bold"><span>Total</span><span>{{ money(total()) }}</span></p>
      <app-photo-field (picked)="photo = $event; error.set('')" />
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="grid grid-cols-2 gap-2">
        <button type="button" matButton="outlined" [disabled]="busy()" (click)="closed.emit()">Cancelar</button>
        <button type="button" matButton="filled" [disabled]="busy() || !chosen().length" (click)="send()">Enviar</button>
      </div>
    </section>
  `,
})
export class TransferForm implements OnInit {
  /** Cargos por pagar de todos sus departamentos. */
  readonly charges = input.required<Charge[]>();
  readonly sent = output<void>();
  readonly closed = output<void>();
  /** El envío falló: el adeudo pudo cambiar o el pago sí llegó. */
  readonly failed = output<void>();
  private readonly finance = inject(FinanceService);

  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;
  protected readonly houses = computed(() => [
    ...new Map(this.charges().map((c) => [c.houseId, { id: c.houseId, label: c.houseLabel }])).values(),
  ]);
  /** Se conserva el elegido aunque el adeudo se vuelva a leer. */
  protected readonly houseId = linkedSignal<{ id: string }[], string>({
    source: this.houses,
    computation: (houses, previous) =>
      houses.some((h) => h.id === previous?.value) ? previous!.value : (houses[0]?.id ?? ''),
  });
  /** Del más antiguo al más reciente: solo se paga en ese orden. */
  protected readonly open = computed(() =>
    this.charges()
      .filter((c) => c.houseId === this.houseId() && !c.concept)
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart) || a.id.localeCompare(b.id))
      .slice(0, 120),
  );
  protected readonly count = linkedSignal(() => (this.open().length ? 1 : 0));
  protected readonly extras = computed(() => this.charges().filter((c) => c.houseId === this.houseId() && c.concept));
  /** Se desmarcan al cambiar de departamento. */
  protected readonly selected = linkedSignal<string, string[]>({ source: this.houseId, computation: () => [] });
  protected readonly chosen = computed(() => [
    ...this.open().slice(0, this.count()),
    ...this.extras().filter((c) => this.selected().includes(c.id)),
  ]);
  protected readonly total = computed(
    () => this.chosen().reduce((cents, c) => cents + Math.round(c.amount * 100), 0) / 100,
  );
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected photo: File | null = null;
  /** `undefined` mientras se consulta; `null` si no hay cuenta capturada. */
  protected readonly account = signal<BankAccount | null | undefined>(undefined);
  protected readonly copied = signal(false);

  protected readonly accountError = signal('');

  ngOnInit(): void {
    void this.loadAccount();
  }

  protected async loadAccount(): Promise<void> {
    this.accountError.set('');
    try {
      this.account.set((await this.finance.account()).account);
    } catch (error) {
      this.accountError.set(errorMessage(error));
    }
  }

  protected async copy(clabe: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(clabe);
      this.copied.set(true);
    } catch {
      this.error.set('No se pudo copiar. Mantén presionada la CLABE para seleccionarla.');
    }
  }

  protected async send(): Promise<void> {
    if (!this.photo) {
      this.error.set('Agrega la foto del comprobante');
      return;
    }
    this.busy.set(true);
    this.error.set('');
    // Lo que está en pantalla al tocar; puede cambiar mientras se procesa la foto.
    const houseId = this.houseId();
    const ids = this.chosen().map((c) => c.id);
    try {
      let receipt: string;
      try {
        receipt = await toJpeg(this.photo);
      } catch {
        this.error.set(UNREADABLE_PHOTO);
        return;
      }
      await this.finance.pay(houseId, ids, receipt);
      this.sent.emit();
    } catch (error) {
      this.error.set(errorMessage(error));
      this.failed.emit();
    } finally {
      this.busy.set(false);
    }
  }
}
