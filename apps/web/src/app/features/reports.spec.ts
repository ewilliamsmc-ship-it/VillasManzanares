import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { toCsv } from '../core/csv';
import { SessionService } from '../core/session.service';
import { Cash } from './finance/cash';
import { debtRows } from './finance/reports';

describe('reportes', () => {
  const month = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Mexico_City' }).format(new Date()).slice(0, 7);

  async function screen(role: 'admin' | 'resident') {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(SessionService), 'user').mockReturnValue({ id: 'u1', fullName: 'X', role } as never);
    const fixture = TestBed.createComponent(Cash);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url === '/api/finance/report').flush({ month, opening: null,
      captured: null, balanceStart: null, balanceEnd: null, incomeTotal: 0, expenseTotal: 0, income: [], expenses: [] });
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent!;
  }

  it('la mesa directiva puede generarlos', async () => {
    expect(await screen('admin')).toContain('Descargar para Excel');
  });

  it('el vecino ve las cifras pero no genera reportes', async () => {
    const text = await screen('resident');
    expect(text).toContain('Ingresos');
    expect(text).not.toContain('Descargar para Excel');
    expect(text).not.toContain('Reporte de caja');
  });

  it('el archivo no ejecuta como fórmula lo tecleado y suma los adeudos', () => {
    expect(toCsv([['=1+1', 'a "b"', -5]])).toBe('\uFEFF"\'=1+1","a ""b""",-5');
    const house = { id: 'h', label: 'A-1', residents: null, pendingCount: 1, pendingTotal: 0.1, overdueCount: 1,
      overdueTotal: 0.1, inReviewCount: 0 };
    const rows = debtRows([house, { ...house, pendingTotal: 0.2, overdueTotal: 0.2 }, { ...house, pendingCount: 0 }]);
    expect(rows).toHaveLength(4);
    expect(rows.at(-1)).toEqual(['Total', '', '', '', 0.3, 0.3]);
  });
});
