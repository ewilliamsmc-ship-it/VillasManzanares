import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Collections } from './finance/collections';
import { TransferForm } from './finance/transfer-form';

describe('transferencias', () => {
  beforeEach(() => {
    window.scrollTo = () => {};
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
  });

  const http = () => TestBed.inject(HttpTestingController);
  const charge = { id: 'c1', houseId: 'h1', houseLabel: 'A-1', periodStart: '2026-11-01', periodEnd: '2026-11-30',
    amount: 200, status: 'pending', overdue: true, previous: false };
  async function settle(fixture: ComponentFixture<unknown>) {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const element = (fixture: ComponentFixture<unknown>) => fixture.nativeElement as HTMLElement;
  const button = (fixture: ComponentFixture<unknown>, text: string) =>
    [...element(fixture).querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;

  async function collecting() {
    const fixture = TestBed.createComponent(Collections);
    await settle(fixture);
    http().expectOne('/api/finance/houses').flush([{ id: 'h1', label: 'A-1', pendingCount: 1, pendingTotal: 200,
      overdueCount: 1, overdueTotal: 200, inReviewCount: 0, residents: 'Ana' }]);
    await settle(fixture);
    button(fixture, 'A-1').click();
    http().expectOne('/api/finance/houses/h1/charges').flush([charge]);
    http().expectOne('/api/finance/houses/h1/advance').flush([]);
    await settle(fixture);
    return fixture;
  }
  const component = (fixture: ComponentFixture<unknown>) =>
    fixture.componentInstance as unknown as { photo: File | null; setMethod(t: boolean): void; transfer(): boolean };

  it('tras un envío fallido sigue en transferencia, no en efectivo', async () => {
    const fixture = await collecting();
    component(fixture).setMethod(true);
    component(fixture).photo = new File(['x'], 'spei.jpg');
    // jsdom no dibuja imágenes: la reducción falla antes de enviar, así que se simula.
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} }) as ImageBitmap;
    HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {}, drawImage() {} })) as never;
    HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,AAAA';
    await settle(fixture);
    button(fixture, 'Enviar comprobante').click();
    await settle(fixture);
    http().expectOne('/api/finance/payments').flush({ message: 'Falló' }, { status: 500, statusText: 'x' });
    await settle(fixture);
    http().expectOne('/api/finance/houses/h1/charges').flush([charge]);
    http().expectOne('/api/finance/houses/h1/advance').flush([]);
    await settle(fixture);

    expect(component(fixture).transfer()).toBe(true);
    expect(component(fixture).photo).not.toBeNull();
    expect(button(fixture, 'Registrar cobro')).toBeUndefined();
  });

  it('al volver a efectivo descarta la foto elegida', async () => {
    const fixture = await collecting();
    component(fixture).setMethod(true);
    component(fixture).photo = new File(['x'], 'spei.jpg');
    component(fixture).setMethod(false);
    component(fixture).setMethod(true);

    expect(component(fixture).photo).toBeNull();
  });

  it('el vecino conserva el departamento elegido cuando falla el envío', async () => {
    const other = { ...charge, id: 'c2', houseId: 'h2', houseLabel: 'B-2' };
    const fixture = TestBed.createComponent(TransferForm);
    fixture.componentRef.setInput('charges', [charge, other]);
    await settle(fixture);
    http().expectOne('/api/finance/account').flush({ account: null });
    const form = fixture.componentInstance as unknown as { houseId: { set(id: string): void }; photo: File | null };
    form.houseId.set('h2');
    form.photo = new File(['x'], 'spei.jpg');
    globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} }) as ImageBitmap;
    HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {}, drawImage() {} })) as never;
    HTMLCanvasElement.prototype.toDataURL = () => 'data:image/jpeg;base64,AAAA';
    await settle(fixture);
    button(fixture, 'Enviar').click();
    // Cambiar la selección mientras se procesa la foto no altera lo enviado.
    form.houseId.set('h1');
    await settle(fixture);
    const sent = http().expectOne('/api/finance/payments');
    expect(sent.request.body).toEqual({ houseId: 'h2', chargeIds: ['c2'], receipt: 'AAAA' });

    form.houseId.set('h2');
    sent.flush({ message: 'El adeudo cambió' }, { status: 409, statusText: 'x' });
    fixture.componentRef.setInput('charges', [{ ...charge }, { ...other }]);
    await settle(fixture);
    expect(element(fixture).textContent).toContain('El adeudo cambió');
    button(fixture, 'Enviar').click();
    await settle(fixture);
    expect(http().expectOne('/api/finance/payments').request.body.houseId).toBe('h2');
  });

  it('si no se consulta la cuenta, el aviso no se borra al elegir la foto', async () => {
    const fixture = TestBed.createComponent(TransferForm);
    fixture.componentRef.setInput('charges', [charge]);
    await settle(fixture);
    http().expectOne('/api/finance/account').flush({}, { status: 500, statusText: 'x' });
    await settle(fixture);
    element(fixture).querySelector('input[type=file]')!.dispatchEvent(new Event('change'));
    await settle(fixture);

    expect(element(fixture).textContent).toContain('No se pudo consultar la cuenta');
    expect(button(fixture, 'Reintentar')).toBeDefined();
  });
});
