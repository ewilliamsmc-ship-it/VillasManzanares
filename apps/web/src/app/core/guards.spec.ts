import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { roleGuard } from './guards';
import { SessionService } from './session.service';

describe('roleGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  const run = () =>
    TestBed.runInInjectionContext(
      () => roleGuard('guard')({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot) as Promise<boolean | UrlTree>,
    );
  const url = (result: boolean | UrlTree) => TestBed.inject(Router).serializeUrl(result as UrlTree);

  it('envía a iniciar sesión cuando no hay token', async () => {
    expect(url(await run())).toBe('/entrar');
  });

  it('conserva la sesión y avisa cuando no hay conexión', async () => {
    localStorage.setItem('vm.token', 't');
    const result = run();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/me').error(new ProgressEvent('error'));
    expect(url(await result)).toBe('/entrar');
    expect(localStorage.getItem('vm.token')).toBe('t');
    expect(TestBed.inject(SessionService).restoreError()).toContain('Sin conexión');
  });

  it('envía a cada rol a su propia pantalla', async () => {
    localStorage.setItem('vm.token', 't');
    const result = run();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/auth/me')
      .flush({ id: '1', fullName: 'Vecino', role: 'resident', houses: [] });
    expect(url(await result)).toBe('/pases');
  });
});
