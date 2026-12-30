import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SessionService } from '../core/session.service';
import { Cash } from './finance/cash';

describe('saldo de caja del mes', () => {
  const http = () => TestBed.inject(HttpTestingController);
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(new Date()).slice(0, 7);
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;

  it('permite corregirlo y muestra la diferencia con los movimientos', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(SessionService), 'user').mockReturnValue({ id: 'u1', fullName: 'Mesa', role: 'admin' } as never);
    const fixture = TestBed.createComponent(Cash);
    await settle(fixture);
    const balance = { amount: 1250, date: `${month}-01` };
    http().expectOne((request) => request.url === '/api/finance/report').flush({ month, opening: balance,
      captured: { ...balance, calculated: 1300 }, balanceStart: 1250, balanceEnd: 1250, incomeTotal: 0, expenseTotal: 0,
      income: [], expenses: [] });
    await settle(fixture);

    expect(element(fixture).textContent).toContain('faltan $50.00');
    expect(element(fixture).textContent).toContain('Corregir el saldo del mes');
  });
});
