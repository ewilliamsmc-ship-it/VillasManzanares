import { HttpClient } from '@angular/common/http';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { createResidentSchema, type CreateResidentRequest, type Resident } from '@vm/shared';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from '../../core/error-message';
import { Page } from '../../shared/page';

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
  imports: [Page, FormsModule],
  template: `
    <app-page title="Residentes">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }

      @if (adding()) {
        <form class="card space-y-4" (ngSubmit)="save()">
          <h2 class="text-lg font-bold text-brand-green">Registrar residente</h2>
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
          <label class="label">Contraseña inicial (8 caracteres o más)
            <input class="field" type="text" name="password" autocomplete="off" [(ngModel)]="form.password" />
          </label>
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="btn-secondary" (click)="adding.set(false)">Cancelar</button>
            <button class="btn-primary" [disabled]="busy()">Guardar</button>
          </div>
        </form>
      } @else {
        <button type="button" class="btn-primary w-full" (click)="open()">+ Registrar residente</button>
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (loaded()) {
        <label class="label">Buscar
          <input class="field" type="search" placeholder="Nombre, edificio o departamento"
            [value]="search()" (input)="search.set($any($event.target).value)" />
        </label>
        <div class="card overflow-x-auto">
          <table class="w-full text-left">
            <caption class="pb-2 text-left text-sm">{{ visible().length }} residentes</caption>
            <thead>
              <tr class="border-b-2 border-brand-green">
                <th scope="col" class="py-2 pr-2">Nombre</th>
                <th scope="col" class="py-2 pr-2">Edificio</th>
                <th scope="col" class="py-2">Departamento</th>
              </tr>
            </thead>
            <tbody>
              @for (resident of visible(); track $index) {
                <tr class="border-b border-stone-200">
                  <td class="py-3 pr-2">{{ resident.fullName }}</td>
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
  protected readonly adding = signal(false);
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly error = signal('');
  protected readonly formError = signal('');
  protected readonly visible = computed(() => {
    const text = this.search().trim().toLowerCase();
    return this.list().filter((r) => `${r.fullName} ${r.building} ${r.apartment}`.toLowerCase().includes(text));
  });

  ngOnInit(): void {
    void this.refresh();
  }

  protected open(): void {
    this.form = emptyForm();
    this.formError.set('');
    this.notice.set('');
    this.adding.set(true);
  }

  protected async save(): Promise<void> {
    const parsed = createResidentSchema.safeParse(this.form);
    if (!parsed.success) {
      this.formError.set(parsed.error.issues[0].message);
      return;
    }
    this.busy.set(true);
    this.formError.set('');
    try {
      const resident = await firstValueFrom(this.http.post<Resident>('/api/residents', this.form));
      this.adding.set(false);
      this.search.set('');
      this.notice.set(`${resident.fullName} quedó registrado.`);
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
