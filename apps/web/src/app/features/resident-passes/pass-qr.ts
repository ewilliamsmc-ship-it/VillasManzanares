import { MatButtonModule } from '@angular/material/button';
import { Component, effect, inject, input, output, signal } from '@angular/core';
import type { Pass } from '@vm/shared';
import { toDataURL } from 'qrcode';
import { errorMessage } from '../../core/error-message';
import { describeSchedule } from '../../core/format';
import { PassService } from './pass.service';

@Component({
  selector: 'app-pass-qr',
  imports: [MatButtonModule],
  template: `
    <section class="card space-y-3 text-center">
      <h2 class="text-lg font-bold">{{ pass().visitorName }}</h2>
      <p class="text-sm">{{ schedule() }}</p>
      @if (image()) {
        <img [src]="image()" alt="Código QR del pase" class="mx-auto w-full max-w-72" />
        <p class="font-mono text-xl font-bold tracking-wide">{{ code() }}</p>
        <button type="button" matButton="filled" class="w-full" (click)="share()">Compartir</button>
      } @else if (!error()) {
        <p>Generando código…</p>
      }
      @if (notice()) { <p role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <button type="button" matButton="outlined" class="w-full" (click)="closed.emit()">Volver a mis pases</button>
    </section>
  `,
})
export class PassQr {
  readonly pass = input.required<Pass>();
  readonly closed = output<void>();
  private readonly passes = inject(PassService);

  protected readonly code = signal('');
  protected readonly image = signal('');
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly schedule = () => describeSchedule(this.pass());

  constructor() {
    effect(() => void this.load(this.pass().id));
  }

  private async load(id: string): Promise<void> {
    try {
      const { code } = await this.passes.code(id);
      this.image.set(await toDataURL(code, { width: 576, margin: 2, errorCorrectionLevel: 'M' }));
      this.code.set(code);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  protected async share(): Promise<void> {
    const text = `Pase de acceso a Villas Manzanares para ${this.pass().visitorName}. ${this.schedule()}. Código: ${this.code()}`;
    const blob = await (await fetch(this.image())).blob();
    const files = [new File([blob], 'pase-villas-manzanares.png', { type: 'image/png' })];
    try {
      if (navigator.canShare?.({ files })) await navigator.share({ files, text });
      else if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        this.notice.set('Datos del pase copiados.');
      }
    } catch (error) {
      // Cerrar el diálogo de compartir no es un error.
      if ((error as Error).name !== 'AbortError') this.notice.set('No se pudo compartir. Toma una captura de pantalla.');
    }
  }
}
