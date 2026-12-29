import { HttpClient } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatInputModule } from '@angular/material/input';
import { resetPasswordSchema } from '@vm/shared';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/error-message';

@Component({
  selector: 'app-reset-password',
  imports: [MatButtonModule, MatInputModule],
  template: `
    <div class="space-y-2 border-t border-stone-200 pt-4">
      <mat-form-field appearance="outline" class="w-full" subscriptSizing="dynamic">
        <mat-label>Nueva contraseña (si la olvidó)</mat-label>
        <input matInput type="text" autocomplete="off" [value]="password()"
          (input)="password.set($any($event.target).value)" (keydown.enter)="$event.preventDefault(); save()" />
      </mat-form-field>
      @if (message()) { <p role="status" class="font-semibold">{{ message() }}</p> }
      <button matButton="outlined" type="button" class="w-full" [disabled]="busy() || !password()" (click)="save()">
        Restablecer contraseña
      </button>
    </div>
  `,
})
export class ResetPassword {
  readonly userId = input.required<string>();
  private readonly http = inject(HttpClient);
  protected readonly password = signal('');
  protected readonly message = signal('');
  protected readonly busy = signal(false);

  protected async save(): Promise<void> {
    const parsed = resetPasswordSchema.safeParse({ password: this.password() });
    if (!parsed.success) {
      this.message.set(parsed.error.issues[0].message);
      return;
    }
    this.busy.set(true);
    try {
      await firstValueFrom(this.http.post(`/api/accounts/${this.userId()}/password`, parsed.data));
      this.password.set('');
      this.message.set('Contraseña restablecida. Compártela con la persona.');
    } catch (error) {
      this.message.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
