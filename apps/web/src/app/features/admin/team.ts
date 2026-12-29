import { HttpClient } from '@angular/common/http';
import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createStaffSchema, type CreateStaffRequest, type Staff } from '@vm/shared';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/error-message';
import { SessionService } from '../../core/session.service';
import { Page } from '../../shared/page';
import { ResetPassword } from './reset-password';

const ROLES = { admin: 'Mesa directiva', guard: 'Guardia' };
const emptyForm = (): CreateStaffRequest => ({ fullName: '', role: 'guard', phone: '', email: '', password: '' });

@Component({
  selector: 'app-team',
  imports: [Page, FormsModule, ResetPassword],
  template: `
    <app-page title="Equipo">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (adding()) {
        <form class="card space-y-3" (ngSubmit)="save()">
          <h2 class="text-lg font-bold text-brand-green">Nueva cuenta del equipo</h2>
          <label class="label">Nombre completo
            <input class="field" name="fullName" maxlength="80" autocomplete="off" [(ngModel)]="form.fullName" />
          </label>
          <label class="label">Función
            <select class="field" name="role" [(ngModel)]="form.role">
              <option value="guard">Guardia</option>
              <option value="admin">Mesa directiva (control total)</option>
            </select>
          </label>
          <label class="label">Teléfono
            <input class="field" type="tel" name="phone" autocomplete="off" [(ngModel)]="form.phone" />
          </label>
          <label class="label">Correo (opcional si hay teléfono)
            <input class="field" type="email" name="email" autocomplete="off" [(ngModel)]="form.email" />
          </label>
          <label class="label">Contraseña inicial (8 caracteres o más)
            <input class="field" type="text" name="password" autocomplete="off" [(ngModel)]="form.password" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="btn-secondary" (click)="cancel()">Cancelar</button>
            <button class="btn-primary" [disabled]="busy()">Guardar</button>
          </div>
        </form>
      } @else {
        <button type="button" class="btn-primary w-full" (click)="open()">+ Agregar guardia o administrador</button>
      }

      @for (person of list(); track person.id) {
        <article class="card space-y-2">
          <h2 class="font-bold">{{ person.fullName }}</h2>
          <p class="text-sm">{{ roles[person.role] }} · {{ person.phone ?? person.email }}</p>
          @if (!person.isActive) { <p class="text-sm font-semibold text-brand-red">⊘ Dado de baja</p> }
          @if (person.id === session.user()?.id) {
            <p class="text-sm">Es tu cuenta.</p>
          } @else {
            <button type="button" class="btn-secondary w-full" [attr.aria-expanded]="managing() === person.id"
              (click)="manage(person.id)">{{ managing() === person.id ? 'Cerrar' : 'Administrar' }}</button>
          }
          @if (managing() === person.id) {
            @if (person.isActive) {
              <app-reset-password [userId]="person.id" />
              <button type="button" class="btn-danger w-full" [disabled]="busy()" (click)="setActive(person, false)">
                {{ confirming() ? 'Confirmar baja de ' + person.fullName : 'Dar de baja' }}
              </button>
            } @else {
              <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="setActive(person, true)">
                Reactivar
              </button>
            }
          }
        </article>
      }
    </app-page>
  `,
})
export class Team implements OnInit {
  private readonly http = inject(HttpClient);
  protected readonly session = inject(SessionService);
  protected readonly roles = ROLES;
  protected form = emptyForm();
  protected readonly list = signal<Staff[]>([]);
  protected readonly adding = signal(false);
  protected readonly managing = signal('');
  protected readonly confirming = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');

  ngOnInit(): void {
    void this.run(() => this.refresh());
  }

  protected open(): void {
    this.form = emptyForm();
    this.notice.set('');
    this.error.set('');
    this.adding.set(true);
    window.scrollTo({ top: 0 });
  }

  protected cancel(): void {
    this.adding.set(false);
    this.error.set('');
  }

  protected manage(id: string): void {
    this.confirming.set(false);
    this.managing.set(this.managing() === id ? '' : id);
  }

  protected async save(): Promise<void> {
    const parsed = createStaffSchema.safeParse(this.form);
    if (!parsed.success) {
      this.error.set(parsed.error.issues[0].message);
      return;
    }
    await this.run(async () => {
      const staff = await firstValueFrom(this.http.post<Staff>('/api/accounts/staff', this.form));
      this.adding.set(false);
      this.notice.set(`${staff.fullName} quedó registrado.`);
      await this.refresh();
    });
  }

  protected async setActive(person: Staff, active: boolean): Promise<void> {
    if (!active && !this.confirming()) {
      this.confirming.set(true);
      return;
    }
    await this.run(async () => {
      const action = active ? 'reactivate' : 'deactivate';
      await firstValueFrom(this.http.post(`/api/accounts/staff/${person.id}/${action}`, {}));
      this.managing.set('');
      this.notice.set(`${person.fullName} quedó ${active ? 'reactivado' : 'dado de baja'}.`);
      await this.refresh();
    });
  }

  private async refresh(): Promise<void> {
    this.list.set(await firstValueFrom(this.http.get<Staff[]>('/api/accounts/staff')));
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await action();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }
}
