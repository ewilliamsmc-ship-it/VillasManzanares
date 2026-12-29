import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { Direction, ValidationResponse } from '@vm/shared';
import { errorMessage } from '../../core/error-message';
import { Page } from '../../shared/page';
import { AccessService } from './access.service';
import { Camera } from './camera';
import { Result } from './result';

@Component({
  selector: 'app-scanner',
  imports: [Page, FormsModule, Camera, Result, MatButtonModule, MatInputModule],
  template: `
    <app-page title="Caseta">
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (scanning()) {
        <app-camera (scanned)="validate($event)" (failed)="cameraFailed()" />
        <button type="button" matButton="outlined" class="w-full" (click)="scanning.set(false)">Detener cámara</button>
      } @else {
        <button type="button" matButton="filled" class="w-full text-lg" [disabled]="busy()" (click)="scan()">Escanear QR</button>
      }
      <form class="card space-y-3" (ngSubmit)="validate(code)">
        <mat-form-field>
          <mat-label>O teclea el código</mat-label>
          <input matInput class="font-mono uppercase" name="code" placeholder="XXXX-XXXX-XXXX-XXXX"
            autocomplete="off" autocapitalize="characters" spellcheck="false" [(ngModel)]="code" />
        </mat-form-field>
        <button matButton="outlined" class="w-full" [disabled]="busy() || !code.trim()">Validar código</button>
      </form>

      @if (response(); as current) {
        <app-result [response]="current" [message]="message()" [busy]="busy()"
          (register)="register($event)" (closed)="close()" />
      }
    </app-page>
  `,
})
export class Scanner {
  private readonly access = inject(AccessService);

  protected code = '';
  protected readonly scanning = signal(false);
  protected readonly busy = signal(false);
  protected readonly response = signal<ValidationResponse | null>(null);
  protected readonly message = signal('');
  protected readonly error = signal('');

  protected scan(): void {
    this.error.set('');
    this.scanning.set(true);
  }

  protected cameraFailed(): void {
    this.scanning.set(false);
    this.error.set('No se pudo usar la cámara. Revisa el permiso o teclea el código.');
  }

  protected async validate(code: string): Promise<void> {
    this.scanning.set(false);
    if (!code.trim() || this.busy()) return;
    await this.run(async () => {
      this.response.set(await this.access.validate(code.trim().slice(0, 64)));
    });
  }

  protected async register(direction: Direction): Promise<void> {
    const passId = this.response()?.pass?.id;
    if (!passId) return;
    await this.run(async () => {
      const response = await this.access.register(passId, direction);
      this.response.set(response);
      if (response.registered) this.message.set(direction === 'entry' ? 'Entrada registrada' : 'Salida registrada');
    });
  }

  protected close(): void {
    this.response.set(null);
    this.message.set('');
    this.error.set('');
    this.code = '';
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      // El resultado anterior ya no es confiable.
      this.response.set(null);
      this.message.set('');
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
