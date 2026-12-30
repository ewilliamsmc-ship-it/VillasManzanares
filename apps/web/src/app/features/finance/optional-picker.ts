import { Component, input, model } from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import type { Charge } from '@vm/shared';
import { describeCharge, formatMoney } from '../../core/format';

/** Cuotas extraordinarias: se marcan una a una porque no son obligatorias. */
@Component({
  selector: 'app-optional-picker',
  imports: [MatCheckboxModule],
  template: `
    <fieldset>
      <legend class="text-sm font-semibold">Cuotas extraordinarias (opcionales)</legend>
      @for (charge of charges(); track charge.id) {
        <mat-checkbox class="block" [checked]="selected().includes(charge.id)" (change)="toggle(charge.id, $event.checked)">
          {{ describe(charge) }} · {{ money(charge.amount) }}
        </mat-checkbox>
      }
    </fieldset>
  `,
})
export class OptionalPicker {
  readonly charges = input.required<Charge[]>();
  readonly selected = model.required<string[]>();
  protected readonly money = formatMoney;
  protected readonly describe = describeCharge;

  protected toggle(id: string, checked: boolean): void {
    this.selected.update((ids) => (checked ? [...ids, id] : ids.filter((other) => other !== id)));
  }
}
