import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { Direction, RegisterResponse, ValidationResponse } from '@vm/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class AccessService {
  private readonly http = inject(HttpClient);

  validate(code: string) {
    return firstValueFrom(this.http.post<ValidationResponse>('/api/access/validate', { code }));
  }
  register(passId: string, direction: Direction) {
    return firstValueFrom(this.http.post<RegisterResponse>('/api/access/register', { passId, direction }));
  }
}
