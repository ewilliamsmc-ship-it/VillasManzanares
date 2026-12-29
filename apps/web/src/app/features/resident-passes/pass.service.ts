import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreatePassRequest, Pass, PassCode } from '@vm/shared';
import { firstValueFrom } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class PassService {
  private readonly http = inject(HttpClient);

  list() {
    return firstValueFrom(this.http.get<Pass[]>('/api/passes'));
  }
  create(body: CreatePassRequest) {
    return firstValueFrom(this.http.post<Pass>('/api/passes', body));
  }
  code(id: string) {
    return firstValueFrom(this.http.get<PassCode>(`/api/passes/${id}/code`));
  }
  revoke(id: string) {
    return firstValueFrom(this.http.post<Pass>(`/api/passes/${id}/revoke`, {}));
  }
}
