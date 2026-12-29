import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import type { Charge, HouseBalance } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { describeCharge, formatMoney } from '../../core/format';
import { Page } from '../../shared/page';
import { FinanceService } from './finance.service';

@Component({
  selector: 'app-collections',
  imports: [Page, MatButtonModule, MatInputModule, MatSelectModule],
  template: `
    <app-page title="Cobros">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (house(); as current) {
        <section class="card space-y-3">
          <h2 class="text-lg font-bold">{{ current.label }}</h2>
          @if (open().length) {
            <mat-form-field>
              <mat-label>Periodos a cobrar</mat-label>
              <mat-select [value]="count()" (selectionChange)="count.set($event.value)">
                @for (charge of open().slice(0, 120); track charge.id; let i = $index) {
                  <mat-option [value]="i + 1">{{ i + 1 }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <ul class="divide-y divide-stone-200">
              @for (charge of chosen(); track charge.id) {
                <li class="flex justify-between gap-2 py-2">
                  <span>{{ describe(charge) }}</span>
                  <span class="font-semibold">{{ money(charge.amount) }}</span>
                </li>
              }
            </ul>
            <p class="flex justify-between text-xl font-bold"><span>Total en efectivo</span><span>{{ money(total()) }}</span></p>
            <button type="button" matButton="filled" class="w-full" [disabled]="busy()" (click)="pay()">Registrar cobro</button>
          } @else {
            <p>No tiene periodos por cobrar.</p>
          }
          @if (inReview().length) {
            <div class="rounded-lg bg-amber-100 p-3 text-amber-900">
              <p class="font-semibold">Ya cobrados, en revisión. No los cobres de nuevo:</p>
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
  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;

  protected readonly houses = signal<HouseBalance[]>([]);
  protected readonly house = signal<HouseBalance | null>(null);
  protected readonly open = signal<Charge[]>([]);
  protected readonly inReview = signal<Charge[]>([]);
  protected readonly count = signal(1);
  protected readonly search = signal('');
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.houses().filter((h) => h.label.toLowerCase().includes(text));
  });
  protected readonly chosen = computed(() => this.open().slice(0, this.count()));
  protected readonly total = computed(
    () => this.chosen().reduce((cents, c) => cents + Math.round(c.amount * 100), 0) / 100,
  );

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  protected async select(house: HouseBalance): Promise<void> {
    this.notice.set('');
    await this.run(async () => {
      await this.load(house.id);
      this.house.set(house);
      window.scrollTo({ top: 0 });
    });
  }

  protected async pay(): Promise<void> {
    const house = this.house()!;
    const amount = this.total();
    await this.run(async () => {
      try {
        await this.finance.pay(house.id, this.chosen().map((c) => c.id));
      } catch (error) {
        await this.load(house.id);
        throw error;
      }
      this.house.set(null);
      this.notice.set(`Cobro de ${formatMoney(amount)} de ${house.label} enviado a revisión.`);
      await this.refresh();
    });
  }

  private async load(houseId: string): Promise<void> {
    const charges = await this.finance.openCharges(houseId);
    this.open.set(charges.filter((c) => c.status === 'pending'));
    this.inReview.set(charges.filter((c) => c.status === 'in_review'));
    this.count.set(1);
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
