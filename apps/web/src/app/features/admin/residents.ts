import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createResidentSchema, updateResidentSchema, type CreateResidentRequest, type Resident } from '@vm/shared';
import { firstValueFrom, Observable } from 'rxjs';
import { errorMessage } from '../../core/error-message';
import { Page } from '../../shared/page';
import { ResetPassword } from './reset-password';

const emptyForm = (): CreateResidentRequest => ({
  fullName: '',
  building: '',
  apartment: '',
  relationship: 'owner',
  phone: '',
  email: '',
  password: '',
});

@Component({
  selector: 'app-residents',
  imports: [Page, FormsModule, ResetPassword],
  template: `
    <app-page title="Residentes">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }

      @if (formOpen()) {
        <form class="card space-y-4" (ngSubmit)="save()">
          <h2 class="text-lg font-bold text-brand-green">{{ editing() ? 'Editar residente' : 'Registrar residente' }}</h2>
          <label class="label">Nombre completo
            <input class="field" name="fullName" maxlength="80" autocomplete="off" [(ngModel)]="form.fullName" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="label">Edificio
              <input class="field uppercase" name="building" maxlength="10" autocomplete="off" [(ngModel)]="form.building" />
            </label>
            <label class="label">Departamento
              <input class="field uppercase" name="apartment" maxlength="10" autocomplete="off" [(ngModel)]="form.apartment" />
            </label>
          </div>
          <label class="label">Relación
            <select class="field" name="relationship" [(ngModel)]="form.relationship">
              <option value="owner">Propietario</option>
              <option value="tenant">Inquilino</option>
              <option value="family">Familiar</option>
            </select>
          </label>
          <label class="label">Teléfono
            <input class="field" type="tel" name="phone" autocomplete="off" [(ngModel)]="form.phone" />
          </label>
          <label class="label">Correo (opcional si hay teléfono)
            <input class="field" type="email" name="email" autocomplete="off" [(ngModel)]="form.email" />
          </label>
          @if (editing()) {
            <p class="text-sm">Si cambias de edificio o departamento, se revocan los pases que haya creado.</p>
          } @else {
            <label class="label">Contraseña inicial (8 caracteres o más)
              <input class="field" type="text" name="password" autocomplete="off" [(ngModel)]="form.password" />
            </label>
          }
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="btn-secondary" (click)="close()">Cancelar</button>
            <button class="btn-primary" [disabled]="busy()">Guardar</button>
          </div>
          @if (editing(); as resident) {
            @if (resident.isActive) {
              <!-- Uno por residente: lo escrito para alguien no pasa a otra persona. -->
              @for (id of [resident.id]; track id) {
                <app-reset-password [userId]="id" />
              }
            }
            <div class="space-y-2 border-t border-stone-200 pt-4">
              @if (!resident.isActive) {
                <p>Está dado de baja. Al reactivarlo podrá volver a entrar; sus pases anteriores siguen revocados.</p>
                <button type="button" class="btn-secondary w-full" [disabled]="busy()" (click)="setActive(true)">Reactivar</button>
              } @else if (confirming()) {
                <p class="font-semibold">¿Dar de baja a {{ resident.fullName }}? No podrá entrar y se revocarán sus pases.</p>
                <div class="grid grid-cols-2 gap-2">
                  <button type="button" class="btn-secondary" (click)="confirming.set(false)">Conservar</button>
                  <button type="button" class="btn-danger" [disabled]="busy()" (click)="setActive(false)">Sí, dar de baja</button>
                </div>
              } @else {
                <button type="button" class="btn-danger w-full" (click)="confirming.set(true)">Dar de baja</button>
              }
            </div>
          }
        </form>
      } @else {
        <button type="button" class="btn-primary w-full" (click)="open()">+ Registrar residente</button>
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (loaded()) {
        <div class="grid grid-cols-2 gap-2" role="group" aria-label="Estado">
          <button type="button" [class]="showActive() ? 'btn-primary' : 'btn-secondary'"
            [attr.aria-pressed]="showActive()" (click)="showActive.set(true)">Activos</button>
          <button type="button" [class]="showActive() ? 'btn-secondary' : 'btn-primary'"
            [attr.aria-pressed]="!showActive()" (click)="showActive.set(false)">Dados de baja</button>
        </div>
        <label class="label">Buscar
          <input class="field" type="search" placeholder="Nombre, edificio o departamento"
            [value]="search()" (input)="search.set($any($event.target).value)" />
        </label>
        <div class="card overflow-x-auto">
          <table class="w-full text-left">
            <caption class="pb-2 text-left text-sm">{{ visible().length }} residentes. Toca un nombre para editar.</caption>
            <thead>
              <tr class="border-b-2 border-brand-green">
                <th scope="col" class="py-2 pr-2">Nombre</th>
                <th scope="col" class="py-2 pr-2">Edificio</th>
                <th scope="col" class="py-2">Departamento</th>
              </tr>
            </thead>
            <tbody>
              @for (resident of visible(); track resident.id) {
                <tr class="border-b border-stone-200">
                  <td class="pr-2">
                    <button type="button" class="min-h-12 cursor-pointer text-left font-semibold text-brand-green underline"
                      (click)="openEdit(resident)">{{ resident.fullName }}</button>
                  </td>
                  <td class="py-3 pr-2">{{ resident.building ?? '—' }}</td>
                  <td class="py-3">{{ resident.apartment ?? '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="3" class="py-3">No hay residentes que mostrar.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </app-page>
  `,
})
export class Residents implements OnInit {
  private readonly http = inject(HttpClient);

  protected form = emptyForm();
  protected readonly list = signal<Resident[]>([]);
  protected readonly search = signal('');
  protected readonly loaded = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Resident | null>(null);
  protected readonly confirming = signal(false);
  protected readonly showActive = signal(true);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.list().filter(
      (r) => r.isActive === this.showActive() && `${r.fullName} ${r.building} ${r.apartment}`.toLowerCase().includes(text),
    );
  });

  ngOnInit(): void {
    void this.refresh();
  }

  protected open(): void {
    this.start(null, emptyForm());
  }

  protected openEdit(resident: Resident): void {
    this.start(resident, {
      fullName: resident.fullName,
      building: resident.building ?? '',
      apartment: resident.apartment ?? '',
      relationship: resident.relationship ?? 'owner',
      phone: resident.phone ?? '',
      email: resident.email ?? '',
      password: '',
    });
  }

  protected close(): void {
    this.formOpen.set(false);
    this.editing.set(null);
  }

  protected async save(): Promise<void> {
    const id = this.editing()?.id;
    const parsed = (id ? updateResidentSchema : createResidentSchema).safeParse(this.form);
    if (!parsed.success) {
      this.formError.set(parsed.error.issues[0].message);
      return;
    }
    await this.submit(
      id
        ? this.http.put<Resident>(`/api/residents/${id}`, this.form)
        : this.http.post<Resident>('/api/residents', this.form),
      (resident) => `${resident.fullName} quedó ${id ? 'actualizado' : 'registrado'}.`,
    );
  }

  protected async setActive(active: boolean): Promise<void> {
    const id = this.editing()!.id;
    await this.submit(
      this.http.post<Resident>(`/api/residents/${id}/${active ? 'reactivate' : 'deactivate'}`, {}),
      (resident) => `${resident.fullName} quedó ${active ? 'reactivado' : 'dado de baja'}.`,
    );
  }

  private start(resident: Resident | null, form: CreateResidentRequest): void {
    this.form = form;
    this.editing.set(resident);
    this.confirming.set(false);
    this.formError.set('');
    this.notice.set('');
    this.formOpen.set(true);
    // El formulario está arriba de la tabla.
    window.scrollTo({ top: 0 });
  }

  private async submit(request: Observable<Resident>, message: (resident: Resident) => string): Promise<void> {
    this.busy.set(true);
    this.formError.set('');
    try {
      const resident = await firstValueFrom(request);
      this.close();
      this.search.set('');
      this.showActive.set(resident.isActive);
      this.notice.set(message(resident));
      await this.refresh();
    } catch (error) {
      this.formError.set(errorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  private async refresh(): Promise<void> {
    this.error.set('');
    try {
      this.list.set(await firstValueFrom(this.http.get<Resident[]>('/api/residents')));
      this.loaded.set(true);
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
