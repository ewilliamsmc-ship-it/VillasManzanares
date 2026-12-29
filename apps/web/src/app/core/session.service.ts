import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { LoginRequest, LoginResponse, Role, SessionUser } from '@vm/shared';
import { firstValueFrom } from 'rxjs';
import { errorMessage } from './error-message';

const TOKEN_KEY = 'vm.token';

export const homeFor: Record<Role, string> = { resident: '/pases', guard: '/caseta', admin: '/admin' };

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly current = signal<SessionUser | null>(null);
  readonly user = this.current.asReadonly();
  private readonly failure = signal('');
  /** Por qué no se pudo recuperar una sesión guardada. */
  readonly restoreError = this.failure.asReadonly();

  get token(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  async login(credentials: LoginRequest): Promise<void> {
    const { token, user } = await firstValueFrom(this.http.post<LoginResponse>('/api/auth/login', credentials));
    localStorage.setItem(TOKEN_KEY, token);
    this.current.set(user);
    await this.router.navigateByUrl(homeFor[user.role]);
  }

  /** Sustituye el token tras cambiar la contraseña. */
  renew(token: string): void {
    localStorage.setItem(TOKEN_KEY, token);
  }

  /** Recupera la sesión guardada al recargar la página. */
  async restore(): Promise<SessionUser | null> {
    if (this.current() || !this.token) return this.current();
    this.failure.set('');
    try {
      this.current.set(await firstValueFrom(this.http.get<SessionUser>('/api/auth/me')));
    } catch (error) {
      // Con 401 el interceptor ya cerró la sesión; cualquier otra falla la conserva.
      if (this.token) this.failure.set(errorMessage(error));
      return null;
    }
    return this.current();
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    this.current.set(null);
    void this.router.navigateByUrl('/entrar');
  }
}
