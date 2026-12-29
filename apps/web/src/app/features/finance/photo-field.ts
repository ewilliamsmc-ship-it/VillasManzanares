import { Component, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';

/** Botón para tomar o elegir la foto de un comprobante. */
@Component({
  selector: 'app-photo-field',
  imports: [MatButtonModule],
  host: { class: 'block space-y-2' },
  template: `
    <input #file type="file" accept="image/*" hidden [attr.aria-label]="label()" (change)="choose($event)" />
    <button type="button" matButton="outlined" class="w-full" (click)="file.click()">
      {{ name() ? 'Cambiar foto' : 'Agregar ' + label().toLowerCase() }}
    </button>
    @if (name()) { <p class="text-sm">✓ {{ name() }}</p> }
  `,
})
export class PhotoField {
  readonly label = input('Foto del comprobante');
  readonly picked = output<File | null>();
  protected readonly name = signal('');

  protected choose(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.name.set(file?.name ?? '');
    this.picked.emit(file);
  }
}
