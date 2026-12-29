import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { changePasswordSchema } from '@vm/shared';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/error-message';
import { SessionService } from '../../core/session.service';
import { Page } from '../../shared/page';

@Component({
  selector: 'app-change-password',
  imports: [Page, FormsModule, RouterLink],
  template: `
    <app-page title="Contraseña">
      @if (done()) {
        <p class="card font-semibold text-brand-green" role="status">Tu contraseña cambió. Las demás sesiones se cerraron.</p>
        <a class="btn-primary w-full" routerLink="/">Volver al inicio</a>
      } @else {
        <form class="card space-y-3" (ngSubmit)="save()">
          <label class="label">Contraseña actual
            <input class="field" type="password" name="current" autocomplete="current-password" [(ngModel)]="current" />
          </label>
          <label class="label">Contraseña nueva (8 caracteres o más)
            <input class="field" type="password" name="next" autocomplete="new-password" [(ngModel)]="next" />
          </label>
          <label class="label">Repite la nueva
            <input class="field" type="password" name="repeat" autocomplete="new-password" [(ngModel)]="repeat" />
          </label>
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <button class="btn-primary w-full" [disabled]="busy()">Cambiar contraseña</button>
        </form>
      }
    </app-page>
  `,
})
export class ChangePassword {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);
  protected current = '';
  protected next = '';
  protected repeat = '';
  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal('');

  protected async save(): Promise<void> {
    const parsed = changePasswordSchema.safeParse({ currentPassword: this.current, newPassword: this.next });
    const problem = !parsed.success
      ? parsed.error.issues[0].message
      : this.next !== this.repeat
        ? 'Las contraseñas nuevas no coinciden'
        : '';
    this.error.set(problem);
    if (problem) return;

    this.busy.set(true);
    try {
      const { token } = await firstValueFrom(this.http.post<{ token: string }>('/api/auth/password', parsed.data));
      this.session.renew(token);
      this.done.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
