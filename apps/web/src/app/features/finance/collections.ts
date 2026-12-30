import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import type { Charge, HouseBalance, UpcomingPeriod } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, formatMoney } from '../../core/format';
import { SessionService } from '../../core/session.service';
import { Page } from '../../shared/page';
import { FinanceService } from './finance.service';
import { toJpeg, UNREADABLE_PHOTO } from './photo';
import { newRequestId } from './request-id';
import { PhotoField } from './photo-field';
import { OptionalPicker } from './optional-picker';

@Component({
  selector: 'app-collections',
  imports: [Page, PhotoField, OptionalPicker, RouterLink, MatButtonToggleModule, MatButtonModule, MatInputModule, MatSelectModule],
  template: `
    <app-page [title]="admin() ? 'Registrar pago' : 'Cobros'">
      @if (admin()) { <a matButton="outlined" routerLink="/cuotas" class="w-full">Volver a Cuotas</a> }
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (house(); as current) {
        <section class="card space-y-3">
          <h2 class="text-lg font-bold">{{ current.label }}</h2>
          @if (periods().length || extras().length) {
            @if (!open().length && periods().length) { <p>No debe nada. Puede pagar por adelantado.</p> }
            @if (periods().length) {
              <mat-form-field>
                <mat-label>Periodos a cobrar</mat-label>
                <mat-select [value]="count()" (selectionChange)="count.set($event.value)">
                  @if (extras().length) { <mat-option [value]="0">0</mat-option> }
                  @for (period of periods(); track period.periodStart + period.id; let i = $index) {
                    <mat-option [value]="i + 1">{{ i + 1 }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
            }
            @if (extras().length) { <app-optional-picker [charges]="extras()" [(selected)]="selected" /> }
            <ul class="divide-y divide-stone-200">
              @for (charge of chosen(); track charge.periodStart + charge.id) {
                <li class="flex justify-between gap-2 py-2">
                  <span>{{ describe(charge) }}@if (!charge.id) { <strong> · Adelantado</strong> }</span>
                  <span class="font-semibold">{{ money(charge.amount) }}</span>
                </li>
              }
            </ul>
            <p class="flex justify-between text-xl font-bold"><span>Total</span><span>{{ money(total()) }}</span></p>
            <mat-button-toggle-group class="w-full" aria-label="Forma de pago" hideSingleSelectionIndicator
              [value]="transfer()" (change)="setMethod($event.value)">
              <mat-button-toggle class="flex-1" [value]="false">Efectivo</mat-button-toggle>
              <mat-button-toggle class="flex-1" [value]="true">Transferencia</mat-button-toggle>
            </mat-button-toggle-group>
            @if (transfer()) { <app-photo-field (picked)="photo = $event; error.set('')" /> }
            <button type="button" matButton="filled" class="w-full" [disabled]="busy() || !chosen().length" (click)="pay()">
              {{ admin() ? 'Registrar pago' : transfer() ? 'Enviar comprobante' : 'Registrar cobro' }}
            </button>
          } @else {
            <p>No tiene periodos por cobrar.</p>
          }
          @if (inReview().length) {
            <div class="rounded-lg bg-amber-100 p-3 text-amber-900">
              <p class="font-semibold">Ya pagados, en revisión. No los cobres de nuevo:</p>
              @for (charge of inReview(); track charge.id) {
                <p class="text-sm">{{ describe(charge) }} · {{ money(charge.amount) }}</p>
              }
            </div>
          }
          <button type="button" matButton="outlined" class="w-full" [disabled]="busy()" (click)="house.set(null)">Volver</button>
        </section>
      } @else {
        <mat-form-field>
          <mat-label>Buscar departamento</mat-label>
          <input matInput type="search" placeholder="Edificio o departamento"
            [value]="search()" (input)="search.set($any($event.target).value)" />
        </mat-form-field>
        @for (item of visible(); track item.id) {
          <button type="button" class="card flex w-full cursor-pointer items-center justify-between gap-3 text-left"
            (click)="select(item)">
            <span>
              <span class="block font-bold">{{ item.label }}</span>
              <span class="block text-sm">
                {{ item.pendingCount }} por cobrar
                @if (item.overdueCount) { · ✕ vencidos: {{ item.overdueCount }} }
                @if (item.inReviewCount) { · {{ item.inReviewCount }} en revisión }
              </span>
            </span>
            <span class="font-bold" [class.text-brand-red]="item.overdueCount">{{ money(item.pendingTotal) }}</span>
          </button>
        } @empty {
          @if (loaded()) { <p class="card">No hay departamentos que mostrar.</p> }
        }
      }
    </app-page>
  `,
})
export class Collections implements OnInit {
  private readonly finance = inject(FinanceService);
  private readonly session = inject(SessionService);
  /** La mesa directiva usa la misma pantalla; lo que registra queda aprobado. */
  protected readonly admin = computed(() => this.session.user()?.role === 'admin');
  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;

  protected readonly houses = signal<HouseBalance[]>([]);
  protected readonly house = signal<HouseBalance | null>(null);
  protected readonly open = signal<Charge[]>([]);
  protected readonly extras = signal<Charge[]>([]);
  protected readonly selected = signal<string[]>([]);
  protected readonly inReview = signal<Charge[]>([]);
  private readonly upcoming = signal<UpcomingPeriod[]>([]);
  protected readonly count = signal(1);
  protected readonly transfer = signal(false);
  protected photo: File | null = null;
  /** Por departamento, hasta saber que el cobro entró o que el servidor lo rechazó. */
  private readonly requests = new Map<string, string>();
  protected readonly search = signal('');
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.houses().filter((h) => h.label.toLowerCase().includes(text));
  });
  /** Primero lo que se debe y después los adelantos, que todavía no tienen cargo (`id` vacío). */
  protected readonly periods = computed(() => {
    const open = this.open();
    // Para adelantar hay que cubrir antes todo lo que se debe, y un cobro admite hasta 120 cargos.
    const ahead = open.length <= 120 ? this.upcoming() : [];
    return [...open.slice(0, 120), ...ahead.map((p) => ({ ...p, id: '', previous: false, concept: null }))];
  });
  protected readonly chosen = computed(() => [
    ...this.periods().slice(0, this.count()),
    ...this.extras().filter((c) => this.selected().includes(c.id)),
  ]);
  protected readonly total = computed(
    () => this.chosen().reduce((cents, c) => cents + Math.round(c.amount * 100), 0) / 100,
  );

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  protected async select(house: HouseBalance): Promise<void> {
    this.notice.set('');
    this.setMethod(false);
    await this.run(async () => {
      await this.load(house.id);
      this.house.set(house);
      window.scrollTo({ top: 0 });
    });
  }

  /** El campo de la foto se crea de nuevo vacío, así que la elegida antes se descarta. */
  protected setMethod(transfer: boolean): void {
    this.transfer.set(transfer);
    this.photo = null;
    this.error.set('');
  }

  protected async pay(): Promise<void> {
    const house = this.house()!;
    const amount = this.total();
    const photo = this.transfer() ? this.photo : null;
    // Lo que está en pantalla al tocar; puede cambiar mientras se procesa la foto.
    const chosen = this.chosen();
    if (this.transfer() && !photo) {
      this.error.set('Agrega la foto del comprobante');
      return;
    }
    await this.run(async () => {
      let receipt: string | undefined;
      if (photo) {
        try {
          receipt = await toJpeg(photo);
        } catch {
          this.error.set(UNREADABLE_PHOTO);
          return;
        }
      }
      const ids = chosen.flatMap((c) => (c.id ? [c.id] : []));
      const requestId = this.requests.get(house.id) ?? newRequestId();
      this.requests.set(house.id, requestId);
      try {
        await this.finance.pay(house.id, ids, receipt, {
          advance: chosen.length - ids.length,
          advanceFrom: chosen.find((c) => !c.id)?.periodStart,
          total: amount,
          requestId,
        });
        this.requests.delete(house.id);
      } catch (error) {
        // Sin respuesta no se sabe si entró: el reintento lleva el mismo identificador.
        if (error instanceof HttpErrorResponse && error.status >= 400 && error.status < 500) this.requests.delete(house.id);
        await this.load(house.id);
        throw error;
      }
      this.house.set(null);
      const result = this.admin() ? 'registrado y aprobado' : 'enviado a revisión';
      this.notice.set(`Cobro de ${formatMoney(amount)} de ${house.label} ${result}.`);
      await this.refresh();
    });
  }

  private async load(houseId: string): Promise<void> {
    const [charges, upcoming] = await Promise.all([this.finance.openCharges(houseId), this.finance.upcoming(houseId)]);
    this.upcoming.set(upcoming);
    const pending = charges.filter((c) => c.status === 'pending');
    this.open.set(pending.filter((c) => !c.concept));
    this.extras.set(pending.filter((c) => c.concept));
    this.selected.set([]);
    this.inReview.set(charges.filter((c) => c.status === 'in_review'));
    // Sin adeudos, no se preselecciona un adelanto si hay algo opcional que cobrar.
    this.count.set(!this.open().length && this.extras().length ? 0 : 1);
  }

  private async refresh(): Promise<void> {
    this.houses.set(await this.finance.houses());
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
