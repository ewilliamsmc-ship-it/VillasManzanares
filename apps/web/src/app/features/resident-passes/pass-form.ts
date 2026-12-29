import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createPassSchema, type House, type Pass, type PassKind } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { DAY_NAMES, localInput } from '../../core/format';
import { PassService } from './pass.service';

@Component({
  selector: 'app-pass-form',
  imports: [FormsModule, MatButtonModule, MatButtonToggleModule, MatInputModule, MatSelectModule],
  template: `
    <form class="card space-y-4" (ngSubmit)="submit()">
      <h2 class="text-lg font-bold text-brand-green">Nuevo pase</h2>

      <mat-button-toggle-group class="w-full" aria-label="Tipo de pase" hideSingleSelectionIndicator
        [value]="kind()" (change)="kind.set($event.value)">
        <mat-button-toggle class="flex-1" value="temporary">Una visita</mat-button-toggle>
        <mat-button-toggle class="flex-1" value="recurring">Recurrente</mat-button-toggle>
      </mat-button-toggle-group>

      @if (houses().length > 1) {
        <mat-form-field>
          <mat-label>Casa</mat-label>
          <mat-select name="house" [(ngModel)]="houseId">
            @for (house of houses(); track house.id) { <mat-option [value]="house.id">{{ house.label }}</mat-option> }
          </mat-select>
        </mat-form-field>
      }
      <mat-form-field>
        <mat-label>Nombre del visitante</mat-label>
        <input matInput name="visitorName" maxlength="80" [(ngModel)]="visitorName" />
      </mat-form-field>
      <mat-form-field>
        <mat-label>Placas (opcional)</mat-label>
        <input matInput class="uppercase" name="visitorPlate" maxlength="15" [(ngModel)]="visitorPlate" />
      </mat-form-field>

      @if (kind() === 'temporary') {
        <mat-form-field>
          <mat-label>Válido desde</mat-label>
          <input matInput type="datetime-local" name="validFrom" [(ngModel)]="validFrom" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Vence</mat-label>
          <input matInput type="datetime-local" name="validUntil" [(ngModel)]="validUntil" />
        </mat-form-field>
      } @else {
        <fieldset>
          <legend class="text-sm font-semibold">Días</legend>
          <div class="mt-1 grid grid-cols-4 gap-2">
            @for (name of dayNames; track name; let i = $index) {
              <button type="button" [matButton]="weekdays().includes(i + 1) ? 'filled' : 'outlined'"
                [attr.aria-pressed]="weekdays().includes(i + 1)" (click)="toggle(i + 1)">{{ name }}</button>
            }
          </div>
        </fieldset>
        <div class="grid grid-cols-2 gap-2">
          <mat-form-field>
            <mat-label>De</mat-label>
            <input matInput type="time" name="dailyStart" [(ngModel)]="dailyStart" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>A</mat-label>
            <input matInput type="time" name="dailyEnd" [(ngModel)]="dailyEnd" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Desde el día</mat-label>
            <input matInput type="date" name="fromDate" [(ngModel)]="fromDate" />
          </mat-form-field>
          <mat-form-field>
            <mat-label>Hasta el día</mat-label>
            <input matInput type="date" name="untilDate" [(ngModel)]="untilDate" />
          </mat-form-field>
        </div>
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="grid grid-cols-2 gap-2">
        <button type="button" matButton="outlined" (click)="cancelled.emit()">Cancelar</button>
        <button matButton="filled" [disabled]="busy()">Generar QR</button>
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
