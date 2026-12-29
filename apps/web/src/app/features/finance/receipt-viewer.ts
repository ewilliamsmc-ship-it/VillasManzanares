import { Component, input, OnDestroy, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { errorMessage } from '../../core/error-message';

/** Botón que muestra la foto de un comprobante; se pide con la sesión, no por URL. */
@Component({
  selector: 'app-receipt-viewer',
  imports: [MatButtonModule],
  host: { class: 'block space-y-2' },
  template: `
    <button type="button" matButton="outlined" class="w-full" [disabled]="busy()" (click)="toggle()">
      {{ url() ? 'Ocultar comprobante' : 'Ver comprobante' }}
    </button>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (url()) { <img [src]="url()" [alt]="alt()" class="w-full rounded-lg" /> }
  `,
})
export class ReceiptViewer implements OnDestroy {
  readonly load = input.required<() => Promise<Blob>>();
  readonly alt = input.required<string>();
  protected readonly url = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  private destroyed = false;

  protected async toggle(): Promise<void> {
    this.error.set('');
    if (this.url()) {
      this.release();
      return;
    }
    this.busy.set(true);
    try {
      const file = await this.load()();
      if (!this.destroyed) this.url.set(URL.createObjectURL(file));
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.release();
  }

  private release(): void {
    if (this.url()) URL.revokeObjectURL(this.url());
    this.url.set('');
  }
}
