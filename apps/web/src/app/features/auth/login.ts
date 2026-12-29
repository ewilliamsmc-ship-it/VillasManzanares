import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { errorMessage } from '../../core/error-message';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, MatButtonModule, MatInputModule],
  template: `
    <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-4">
      <img src="logo.png" alt="Villas Manzanares" class="mx-auto w-44 rounded-xl" />
      @if (session.restoreError()) {
        <div class="error space-y-2" role="alert">
          <p>{{ session.restoreError() }} Tu sesión sigue guardada.</p>
          <button type="button" matButton="outlined" class="w-full" (click)="retry()">Reintentar</button>
        </div>
      }
      <form class="card space-y-4" (ngSubmit)="submit()">
        <h1 class="text-xl font-bold text-brand-green">Iniciar sesión</h1>
        <mat-form-field>
          <mat-label>Correo o teléfono</mat-label>
          <input matInput name="identifier" autocomplete="username" required [(ngModel)]="identifier" />
        </mat-form-field>
        <mat-form-field>
          <mat-label>Contraseña</mat-label>
          <input matInput name="password" type="password" autocomplete="current-password" required [(ngModel)]="password" />
        </mat-form-field>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button matButton="filled" class="w-full" [disabled]="busy() || !identifier || !password">Entrar</button>
      </form>
      <p class="text-center text-sm">Unidos cuidamos nuestro hogar</p>
    </main>
  `,
})
export class Login {
  protected readonly session = inject(SessionService);
  private readonly router = inject(Router);
  protected identifier = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected retry(): void {
    void this.router.navigateByUrl('/');
  }

  protected async submit(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login({ identifier: this.identifier, password: this.password });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
