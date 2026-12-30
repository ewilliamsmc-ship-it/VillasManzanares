import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Collections } from './finance/collections';
import { Statement } from './finance/statement';
import { TransferForm } from './finance/transfer-form';

describe('cuotas opcionales en pantalla', () => {
  beforeEach(() => {
    window.scrollTo = () => {};
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  const http = () => TestBed.inject(HttpTestingController);
  const period = { id: 'c1', houseId: 'h1', houseLabel: 'A-1', periodStart: '2026-11-01', periodEnd: '2026-11-30',
    amount: 200, status: 'pending', overdue: false, previous: false, concept: null };
  const extra = { ...period, id: 'e1', amount: 500, concept: 'Bombas' };
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
  const text = (fixture: ComponentFixture<unknown>) => element(fixture).textContent!;
  const button = (fixture: ComponentFixture<unknown>, label: string) =>
    [...element(fixture).querySelectorAll('button')].find((b) => b.textContent!.includes(label))!;
  const tick = (fixture: ComponentFixture<unknown>) =>
    element(fixture).querySelector<HTMLInputElement>('input[type=checkbox]')!.click();

  it('en caseta, sin adeudos no cobra nada hasta marcarla', async () => {
    const fixture = TestBed.createComponent(Collections);
    await settle(fixture);
    http().expectOne('/api/finance/houses').flush([{ id: 'h1', label: 'A-1', pendingCount: 0, pendingTotal: 0,
      overdueCount: 0, overdueTotal: 0, inReviewCount: 0, residents: 'Ana' }]);
    await settle(fixture);
    button(fixture, 'A-1').click();
    http().expectOne('/api/finance/houses/h1/charges').flush([extra]);
    http().expectOne('/api/finance/houses/h1/advance').flush([{ periodStart: '2026-12-01', periodEnd: '2026-12-31', amount: 200 }]);
    await settle(fixture);
    expect(button(fixture, 'Registrar cobro').disabled).toBe(true);

    tick(fixture);
    await settle(fixture);
    button(fixture, 'Registrar cobro').click();
    await settle(fixture);
    expect(http().expectOne('/api/finance/payments').request.body).toMatchObject({ chargeIds: ['e1'], advance: 0, total: 500 });
  });

  it('en la transferencia va aparte de los periodos y se suma al marcarla', async () => {
    const fixture = TestBed.createComponent(TransferForm);
    fixture.componentRef.setInput('charges', [period, extra]);
    await settle(fixture);
    http().expectOne('/api/finance/account').flush({ account: null });
    await settle(fixture);
    expect(text(fixture)).toContain('$200.00');
    expect(text(fixture)).not.toContain('$700.00');

    tick(fixture);
    await settle(fixture);
    expect(text(fixture)).toContain('$700.00');
  });

  it('no entra en el saldo del vecino y, cerrada sin pagar, deja de mostrarse', async () => {
    const fixture = TestBed.createComponent(Statement);
    await settle(fixture);
    http().expectOne('/api/finance/statement').flush([period, extra, { ...extra, id: 'e2', concept: 'Pintura', status: 'cancelled' }]);
    http().expectOne('/api/finance/payments/mine').flush([]);
    await settle(fixture);

    expect(element(fixture).querySelector('.text-3xl')!.textContent).toContain('$200.00');
    expect(text(fixture)).toContain('Opcional');
    expect(text(fixture)).not.toContain('Pintura');
  });
});
