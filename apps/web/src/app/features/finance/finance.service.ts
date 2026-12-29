import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CashReport, Charge, ExpenseRequest, Fee, FeeRequest, HouseBalance, OpeningRequest, Payment } from '@vm/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class FinanceService {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/finance';

  statement() {
    return firstValueFrom(this.http.get<Charge[]>(`${this.base}/statement`));
  }
  fee() {
    return firstValueFrom(this.http.get<{ fee: Fee | null }>(`${this.base}/fee`));
  }
  saveFee(fee: FeeRequest) {
    return firstValueFrom(this.http.put<{ fee: Fee }>(`${this.base}/fee`, fee));
  }
  houses() {
    return firstValueFrom(this.http.get<HouseBalance[]>(`${this.base}/houses`));
  }
  openCharges(houseId: string) {
    return firstValueFrom(this.http.get<Charge[]>(`${this.base}/houses/${houseId}/charges`));
  }
  addPreviousDebt(houseId: string, amount: number, date: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/houses/${houseId}/previous-debt`, { amount, date }));
  }
  deactivateHouse(houseId: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/houses/${houseId}/deactivate`, {}));
  }
  pay(houseId: string, chargeIds: string[]) {
    return firstValueFrom(this.http.post<{ id: string }>(`${this.base}/payments`, { houseId, chargeIds }));
  }
  payments() {
    return firstValueFrom(this.http.get<Payment[]>(`${this.base}/payments`));
  }
  approve(id: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/payments/${id}/approve`, {}));
  }
  reject(id: string, reason: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/payments/${id}/reject`, { reason }));
  }
  report(month: string) {
    return firstValueFrom(this.http.get<CashReport>(`${this.base}/report`, { params: { month } }));
  }
  saveOpening(opening: OpeningRequest) {
    return firstValueFrom(this.http.post<void>(`${this.base}/opening`, opening));
  }
  addExpense(expense: ExpenseRequest) {
    return firstValueFrom(this.http.post<{ id: string }>(`${this.base}/expenses`, expense));
  }
  receipt(id: string) {
    return firstValueFrom(this.http.get(`${this.base}/expenses/${id}/receipt`, { responseType: 'blob' }));
  }
  cancelExpense(id: string, reason: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/expenses/${id}/cancel`, { reason }));
  }
  cancelCharge(id: string) {
    return firstValueFrom(this.http.post<void>(`${this.base}/charges/${id}/cancel`, {}));
  }
}
