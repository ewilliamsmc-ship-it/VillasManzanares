import { HttpClient } from '@angular/common/http';
import { Component, computed, effect, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatInputModule } from '@angular/material/input';
import { MatPaginator, MatPaginatorIntl, MatPaginatorModule } from '@angular/material/paginator';
import { MatSelectModule } from '@angular/material/select';
import { MatSort, MatSortModule } from '@angular/material/sort';
import { MatTableDataSource, MatTableModule } from '@angular/material/table';
import { createResidentSchema, updateResidentSchema, type CreateResidentRequest, type Resident } from '@vm/shared';
import { firstValueFrom, Observable } from 'rxjs';
import { errorMessage } from '../../core/error-message';
import { Confirm, type ConfirmData } from '../../shared/confirm';
import { Page } from '../../shared/page';
import { PaginatorEs } from '../../shared/paginator-es';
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
  imports: [
    Page,
    FormsModule,
    ResetPassword,
    MatButtonModule,
    MatButtonToggleModule,
    MatInputModule,
    MatPaginatorModule,
    MatSelectModule,
    MatSortModule,
    MatTableModule,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PaginatorEs }],
  styles: `
    .danger {
      --mat-button-outlined-label-text-color: var(--color-brand-red);
      --mat-button-outlined-outline-color: var(--color-brand-red);
    }
  `,
  template: `
    <app-page title="Residentes">
      @if (notice()) { <p class="card font-semibold text-brand-green" role="status">{{ notice() }}</p> }

      @if (formOpen()) {
        <form class="card flex flex-col gap-2" (ngSubmit)="save()">
          <h2 class="pb-2 text-lg font-bold text-brand-green">{{ editing() ? 'Editar residente' : 'Registrar residente' }}</h2>
          <mat-form-field appearance="outline">
            <mat-label>Nombre completo</mat-label>
            <input matInput name="fullName" maxlength="80" autocomplete="off" [(ngModel)]="form.fullName" />
          </mat-form-field>
          <div class="grid grid-cols-2 gap-2">
            <mat-form-field appearance="outline">
              <mat-label>Edificio</mat-label>
              <input matInput class="uppercase" name="building" maxlength="10" autocomplete="off" [(ngModel)]="form.building" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>Departamento</mat-label>
              <input matInput class="uppercase" name="apartment" maxlength="10" autocomplete="off" [(ngModel)]="form.apartment" />
            </mat-form-field>
          </div>
          <mat-form-field appearance="outline">
            <mat-label>Relación</mat-label>
            <mat-select name="relationship" [(ngModel)]="form.relationship">
              <mat-option value="owner">Propietario</mat-option>
              <mat-option value="tenant">Inquilino</mat-option>
              <mat-option value="family">Familiar</mat-option>
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Teléfono</mat-label>
            <input matInput type="tel" name="phone" autocomplete="off" [(ngModel)]="form.phone" />
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Correo</mat-label>
            <input matInput type="email" name="email" autocomplete="off" [(ngModel)]="form.email" />
            <mat-hint>Opcional si hay teléfono</mat-hint>
          </mat-form-field>
          @if (editing()) {
            <p class="py-2 text-sm">Si cambias de edificio o departamento, se revocan los pases que haya creado.</p>
          } @else {
            <mat-form-field appearance="outline">
              <mat-label>Contraseña inicial</mat-label>
              <input matInput type="text" name="password" autocomplete="off" [(ngModel)]="form.password" />
              <mat-hint>8 caracteres o más</mat-hint>
            </mat-form-field>
          }
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <div class="grid grid-cols-2 gap-2 pt-3">
            <button matButton="outlined" type="button" (click)="close()">Cancelar</button>
            <button matButton="filled" type="submit" [disabled]="busy()">Guardar</button>
          </div>
          @if (editing(); as resident) {
            @if (resident.isActive) {
              <!-- Uno por residente: lo escrito para alguien no pasa a otra persona. -->
              @for (id of [resident.id]; track id) {
                <app-reset-password class="mt-4 block" [userId]="id" />
              }
              <button matButton="outlined" type="button" class="danger mt-4" [disabled]="busy()"
                (click)="deactivate(resident)">Dar de baja</button>
            } @else {
              <p class="mt-4">Está dado de baja. Al reactivarlo podrá volver a entrar; sus pases anteriores siguen revocados.</p>
              <button matButton="outlined" type="button" [disabled]="busy()" (click)="setActive(true)">Reactivar</button>
            }
          }
        </form>
      } @else {
        <button matButton="filled" type="button" class="w-full" (click)="open()">+ Registrar residente</button>
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <!-- La tabla se oculta hasta tener datos, pero existe para conectar el orden y las páginas. -->
      <div class="space-y-4" [hidden]="!loaded()">
        <mat-button-toggle-group class="w-full" aria-label="Estado" hideSingleSelectionIndicator
          [value]="showActive()" (change)="showActive.set($event.value)">
          <mat-button-toggle class="flex-1" [value]="true">Activos</mat-button-toggle>
          <mat-button-toggle class="flex-1" [value]="false">Dados de baja</mat-button-toggle>
        </mat-button-toggle-group>
        <mat-form-field appearance="outline" class="w-full" subscriptSizing="dynamic">
          <mat-label>Buscar</mat-label>
          <input matInput type="search" placeholder="Nombre, edificio o departamento"
            [value]="search()" (input)="search.set($any($event.target).value)" />
        </mat-form-field>
        <div class="card overflow-x-auto">
          <p class="pb-2 text-sm">{{ visible().length }} residentes. Toca un nombre para editar.</p>
          <table mat-table matSort [dataSource]="rows" class="w-full">
            <ng-container matColumnDef="fullName">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Nombre</th>
              <td mat-cell *matCellDef="let resident">
                <button type="button" class="min-h-12 cursor-pointer text-left font-semibold text-brand-green underline"
                  (click)="openEdit(resident)">{{ resident.fullName }}</button>
              </td>
            </ng-container>
            <ng-container matColumnDef="building">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Edificio</th>
              <td mat-cell *matCellDef="let resident">{{ resident.building ?? '—' }}</td>
            </ng-container>
            <ng-container matColumnDef="apartment">
              <th mat-header-cell *matHeaderCellDef mat-sort-header>Depto.</th>
              <td mat-cell *matCellDef="let resident">{{ resident.apartment ?? '—' }}</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns"></tr>
            <tr class="mat-mdc-row" *matNoDataRow>
              <td class="mat-mdc-cell py-3" colspan="3">No hay residentes que mostrar.</td>
            </tr>
          </table>
          <mat-paginator [pageSize]="25" [pageSizeOptions]="[10, 25, 50]" />
        </div>
      </div>
    </app-page>
  `,
})
export class Residents implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly dialog = inject(MatDialog);
  private readonly sort = viewChild.required(MatSort);
  private readonly paginator = viewChild.required(MatPaginator);
  protected readonly columns = ['fullName', 'building', 'apartment'];
  protected readonly rows = new MatTableDataSource<Resident>([]);

  protected form = emptyForm();
  protected readonly list = signal<Resident[]>([]);
  protected readonly search = signal('');
  protected readonly loaded = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Resident | null>(null);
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

  constructor() {
    effect(() => {
      this.rows.sort = this.sort();
      this.rows.paginator = this.paginator();
      this.rows.data = this.visible();
    });
  }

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

  protected async deactivate(resident: Resident): Promise<void> {
    const data: ConfirmData = {
      title: `¿Dar de baja a ${resident.fullName}?`,
      message: 'No podrá entrar y se revocarán sus pases.',
      accept: 'Sí, dar de baja',
      cancel: 'Conservar',
    };
    if (await firstValueFrom(this.dialog.open(Confirm, { data }).afterClosed())) await this.setActive(false);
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
