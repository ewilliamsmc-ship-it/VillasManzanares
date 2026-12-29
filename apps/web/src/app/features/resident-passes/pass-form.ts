import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createPassSchema, type House, type Pass, type PassKind } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { DAY_NAMES, localInput } from '../../core/format';
import { PassService } from './pass.service';

@Component({
  selector: 'app-pass-form',
  imports: [FormsModule],
  template: `
    <form class="card space-y-4" (ngSubmit)="submit()">
      <h2 class="text-lg font-bold text-brand-green">Nuevo pase</h2>

      <div class="grid grid-cols-2 gap-2" role="group" aria-label="Tipo de pase">
        <button type="button" [class]="kind() === 'temporary' ? 'btn-primary' : 'btn-secondary'"
          [attr.aria-pressed]="kind() === 'temporary'" (click)="kind.set('temporary')">Una visita</button>
        <button type="button" [class]="kind() === 'recurring' ? 'btn-primary' : 'btn-secondary'"
          [attr.aria-pressed]="kind() === 'recurring'" (click)="kind.set('recurring')">Recurrente</button>
      </div>

      @if (houses().length > 1) {
        <label class="label">Casa
          <select class="field" name="house" [(ngModel)]="houseId">
            @for (house of houses(); track house.id) { <option [value]="house.id">{{ house.label }}</option> }
          </select>
        </label>
      }
      <label class="label">Nombre del visitante
        <input class="field" name="visitorName" maxlength="80" [(ngModel)]="visitorName" />
      </label>
      <label class="label">Placas (opcional)
        <input class="field uppercase" name="visitorPlate" maxlength="15" [(ngModel)]="visitorPlate" />
      </label>

      @if (kind() === 'temporary') {
        <label class="label">Válido desde
          <input class="field" type="datetime-local" name="validFrom" [(ngModel)]="validFrom" />
        </label>
        <label class="label">Vence
          <input class="field" type="datetime-local" name="validUntil" [(ngModel)]="validUntil" />
        </label>
      } @else {
        <fieldset>
          <legend class="label">Días</legend>
          <div class="mt-1 grid grid-cols-4 gap-2">
            @for (name of dayNames; track name; let i = $index) {
              <button type="button" [class]="weekdays().includes(i + 1) ? 'btn-primary' : 'btn-secondary'"
                [attr.aria-pressed]="weekdays().includes(i + 1)" (click)="toggle(i + 1)">{{ name }}</button>
            }
          </div>
        </fieldset>
        <div class="grid grid-cols-2 gap-2">
          <label class="label">De <input class="field" type="time" name="dailyStart" [(ngModel)]="dailyStart" /></label>
          <label class="label">A <input class="field" type="time" name="dailyEnd" [(ngModel)]="dailyEnd" /></label>
          <label class="label">Desde el día <input class="field" type="date" name="fromDate" [(ngModel)]="fromDate" /></label>
          <label class="label">Hasta el día <input class="field" type="date" name="untilDate" [(ngModel)]="untilDate" /></label>
        </div>
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="grid grid-cols-2 gap-2">
        <button type="button" class="btn-secondary" (click)="cancelled.emit()">Cancelar</button>
        <button class="btn-primary" [disabled]="busy()">Generar QR</button>
      </div>
    </form>
  `,
})
export class PassForm implements OnInit {
  readonly houses = input.required<House[]>();
  readonly created = output<Pass>();
  readonly cancelled = output<void>();
  private readonly passes = inject(PassService);

  protected readonly dayNames = DAY_NAMES;
  protected readonly kind = signal<PassKind>('temporary');
  protected readonly weekdays = signal<number[]>([]);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected houseId = '';
  protected visitorName = '';
  protected visitorPlate = '';
  protected validFrom = localInput(new Date());
  protected validUntil = localInput(new Date(Date.now() + 4 * 3_600_000));
  protected fromDate = this.validFrom.slice(0, 10);
  protected untilDate = localInput(new Date(Date.now() + 30 * 86_400_000)).slice(0, 10);
  protected dailyStart = '08:00';
  protected dailyEnd = '18:00';

  ngOnInit(): void {
    this.houseId = this.houses()[0]?.id ?? '';
  }

  protected toggle(day: number): void {
    this.weekdays.update((days) => (days.includes(day) ? days.filter((d) => d !== day) : [...days, day]));
  }

  protected async submit(): Promise<void> {
    const common = {
      houseId: this.houseId,
      visitorName: this.visitorName,
      visitorPlate: this.visitorPlate.toUpperCase() || undefined,
    };
    const parsed = createPassSchema.safeParse(
      this.kind() === 'temporary'
        ? { ...common, kind: 'temporary', validFrom: this.validFrom, validUntil: this.validUntil }
        : {
            ...common,
            kind: 'recurring',
            weekdays: this.weekdays(),
            dailyStart: this.dailyStart,
            dailyEnd: this.dailyEnd,
            fromDate: this.fromDate,
            untilDate: this.untilDate,
          },
    );
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    try {
      this.created.emit(await this.passes.create(parsed.data));
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
