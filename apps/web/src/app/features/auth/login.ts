import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorMessage } from '../../core/error-message';
import { SessionService } from '../../core/session.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <main class="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-4">
      <img src="logo.png" alt="Villas Manzanares" class="mx-auto w-44 rounded-xl" />
      <form class="card space-y-4" (ngSubmit)="submit()">
        <h1 class="text-xl font-bold text-brand-green">Iniciar sesión</h1>
        <label class="label">
          Correo o teléfono
          <input class="field" name="identifier" autocomplete="username" required [(ngModel)]="identifier" />
        </label>
        <label class="label">
          Contraseña
          <input class="field" name="password" type="password" autocomplete="current-password" required [(ngModel)]="password" />
        </label>
        @if (error()) {
          <p class="error" role="alert">{{ error() }}</p>
        }
        <button class="btn-primary w-full" [disabled]="busy() || !identifier || !password">Entrar</button>
      </form>
      <p class="text-center text-sm">Unidos cuidamos nuestro hogar</p>
    </main>
  `,
})
export class Login {
  private readonly session = inject(SessionService);
  protected identifier = '';
  protected password = '';
  protected readonly busy = signal(false);
  protected readonly error = signal('');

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
