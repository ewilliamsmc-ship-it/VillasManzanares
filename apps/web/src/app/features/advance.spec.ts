import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionService } from '../core/session.service';
import { Collections } from './finance/collections';

describe('cobro por adelantado', () => {
  beforeEach(() => {
    window.scrollTo = () => {};
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  const http = () => TestBed.inject(HttpTestingController);
  const next = { periodStart: '2026-12-01', periodEnd: '2026-12-31', amount: 200 };
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    // Las promesas encadenadas tras la última respuesta terminan en la siguiente vuelta.
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
  const button = (fixture: ComponentFixture<unknown>, text: string) =>
    [...element(fixture).querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;

  async function select() {
    const fixture = TestBed.createComponent(Collections);
    await settle(fixture);
    http().expectOne('/api/finance/houses').flush([{ id: 'h1', label: 'A-1', pendingCount: 0, pendingTotal: 0,
      overdueCount: 0, overdueTotal: 0, inReviewCount: 0, residents: 'Ana' }]);
    await settle(fixture);
    button(fixture, 'A-1').click();
    http().expectOne('/api/finance/houses/h1/charges').flush([]);
    http().expectOne('/api/finance/houses/h1/advance').flush([next]);
    await settle(fixture);
    return fixture;
  }

  it('sin adeudos ofrece adelantar y envía cuántos periodos son', async () => {
    const fixture = await select();
    expect(element(fixture).textContent).toContain('Puede pagar por adelantado');
    expect(element(fixture).textContent).toContain('Adelantado');

    button(fixture, 'Registrar cobro').click();
    await settle(fixture);
    const request = http().expectOne('/api/finance/payments');
    expect(request.request.body).toMatchObject({ houseId: 'h1', chargeIds: [], advance: 1, advanceFrom: '2026-12-01', total: 200 });
  });

  it('el reintento tras perder la respuesta lleva el mismo identificador', async () => {
    const fixture = await select();
    const send = async () => {
      button(fixture, 'Registrar cobro').click();
      await settle(fixture);
      return http().expectOne('/api/finance/payments');
    };
    const first = await send();
    first.error(new ProgressEvent('error'));
    await settle(fixture);
    http().expectOne('/api/finance/houses/h1/charges').flush([]);
    http().expectOne('/api/finance/houses/h1/advance').flush([next]);
    await settle(fixture);

    expect((await send()).request.body.requestId).toBe(first.request.body.requestId);
  });

  it('a la mesa directiva le avisa que quedó aprobado', async () => {
    const session = TestBed.inject(SessionService);
    vi.spyOn(session, 'user').mockReturnValue({ id: 'u1', fullName: 'Mesa', role: 'admin' } as never);
    const fixture = await select();

    button(fixture, 'Registrar pago').click();
    await settle(fixture);
    http().expectOne('/api/finance/payments').flush({ id: 'p1' });
    await settle(fixture);
    http().expectOne('/api/finance/houses').flush([]);
    await settle(fixture);

    expect(element(fixture).textContent).toContain('registrado y aprobado');
  });
});
