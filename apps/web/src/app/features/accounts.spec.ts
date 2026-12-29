import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { signedInGuard } from '../core/guards';
import { ChangePassword } from './account/password';
import { Residents } from './admin/residents';
import { Team } from './admin/team';

describe('cuentas', () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = () => {};
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  const http = () => TestBed.inject(HttpTestingController);
  async function render<T>(component: Type<T>) {
    const fixture = TestBed.createComponent(component);
    await settle(fixture);
    return fixture;
  }
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const all = <E extends Element>(fixture: ComponentFixture<unknown>, selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<E>(selector)];
  const button = (fixture: ComponentFixture<unknown>, text: string) =>
    all<HTMLButtonElement>(fixture, 'button').find((b) => b.textContent!.includes(text))!;
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('no pasa la contraseña escrita de un residente a otro', async () => {
    const fixture = await render(Residents);
    const resident = (id: string, fullName: string) =>
      ({ id, fullName, building: 'A', apartment: id, relationship: 'owner', phone: id, email: null, isActive: true });
    http().expectOne('/api/residents').flush([resident('1', 'Ana'), resident('2', 'Beto')]);
    await settle(fixture);
    const component = fixture.componentInstance as unknown as { openEdit(r: unknown): void };
    const reset = () => all<HTMLInputElement>(fixture, 'app-reset-password input')[0];

    component.openEdit(resident('1', 'Ana'));
    await settle(fixture);
    type(reset(), 'clave-de-ana');
    component.openEdit(resident('2', 'Beto'));
    await settle(fixture);

    expect(reset().value).toBe('');
  });

  it('guarda el token nuevo al cambiar la contraseña', async () => {
    localStorage.setItem('vm.token', 'anterior');
    const fixture = await render(ChangePassword);
    const [current, next, repeat] = all<HTMLInputElement>(fixture, 'input');
    type(current, 'actual-123');
    type(next, 'nueva-clave-1');
    type(repeat, 'nueva-clave-1');
    button(fixture, 'Cambiar contraseña').click();
    http().expectOne('/api/auth/password').flush({ token: 'nuevo' });
    await settle(fixture);

    expect(localStorage.getItem('vm.token')).toBe('nuevo');
  });

  it('al cancelar el alta del equipo quita el error', async () => {
    const fixture = await render(Team);
    http().expectOne('/api/accounts/staff').flush([]);
    await settle(fixture);
    button(fixture, 'Agregar').click();
    await settle(fixture);
    button(fixture, 'Guardar').click();
    await settle(fixture);
    expect(all(fixture, '[role=alert]')).toHaveLength(1);

    button(fixture, 'Cancelar').click();
    await settle(fixture);

    expect(all(fixture, '[role=alert]')).toHaveLength(0);
  });

  it('«Cambiar contraseña» exige haber iniciado sesión', async () => {
    const result = await TestBed.runInInjectionContext(
      () => signedInGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot) as Promise<boolean | UrlTree>,
    );
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/entrar');
  });
});
