import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ExtraFees } from './finance/extra-fees';

describe('cuota extraordinaria', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] }));

  const http = () => TestBed.inject(HttpTestingController);
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
  const button = (fixture: ComponentFixture<unknown>, text: string) =>
    [...element(fixture).querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;

  it('pide confirmación antes de cargar a todos', async () => {
    const fixture = TestBed.createComponent(ExtraFees);
    await settle(fixture);
    http().expectOne('/api/finance/extra-fees').flush([]);
    await settle(fixture);
    button(fixture, 'Nueva cuota extraordinaria').click();
    await settle(fixture);
    const form = fixture.componentInstance as unknown as { name: string; amount: number; dueDate: string };
    Object.assign(form, { name: 'Bombas', amount: 500, dueDate: '2099-01-01' });

    button(fixture, 'Revisar').click();
    await settle(fixture);
    http().expectNone('/api/finance/extra-fees');
    expect(element(fixture).textContent).toContain('a todos los departamentos activos');

    button(fixture, 'Sí, abrir cuota').click();
    await settle(fixture);
    const sent = http().expectOne('/api/finance/extra-fees');
    expect(sent.request.body).toEqual({ name: 'Bombas', amount: 500, dueDate: '2099-01-01' });
  });
});
