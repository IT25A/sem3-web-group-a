import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export type LoginResult = 'ok' | 'invalid' | 'unverified' | 'error';
export type RegisterResult = 'ok' | 'taken' | 'invalid' | 'error';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  readonly user = signal<string | null>(null);

  readonly pendingUsername = signal<string | null>(null);

  async login(username: string, password: string): Promise<LoginResult> {
    try {
      await firstValueFrom(this.http.post('/api/login', { username, password }));
      this.user.set(username);
      return 'ok';
    } catch (e) {
      if (e instanceof HttpErrorResponse) {
        if (e.status === 401) return 'invalid';
        if (e.status === 403) return 'unverified';
      }
      return 'error';
    }
  }

  async register(username: string, email: string, password: string): Promise<RegisterResult> {
    try {
      await firstValueFrom(this.http.post('/api/register', { username, email, password }));
      this.pendingUsername.set(username);
      return 'ok';
    } catch (e) {
      if (e instanceof HttpErrorResponse) {
        if (e.status === 409) return 'taken';
        if (e.status === 400) return 'invalid';
      }
      return 'error';
    }
  }

  async verifyEmail(token: string): Promise<boolean> {
    try {
      await firstValueFrom(this.http.post('/api/verify-email', { token }));
      return true;
    } catch {
      return false;
    }
  }

  async resendVerification(): Promise<'ok' | 'wait' | 'error'> {
    const username = this.pendingUsername();
    if (!username) return 'error';
    try {
      await firstValueFrom(this.http.post('/api/resend-verification', { username }));
      return 'ok';
    } catch (e) {
      return e instanceof HttpErrorResponse && e.status === 429 ? 'wait' : 'error';
    }
  }

  async isDebug(): Promise<boolean> {
    try {
      const config = await firstValueFrom(this.http.get<{ debug: boolean }>('/api/config'));
      return config.debug;
    } catch {
      return false;
    }
  }

  async simulateVerification(): Promise<boolean> {
    const username = this.pendingUsername();
    if (!username) return false;
    try {
      await firstValueFrom(this.http.post('/api/debug/verify-email', { username }));
      this.pendingUsername.set(null);
      return true;
    } catch {
      return false;
    }
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post('/api/logout', {})).catch(() => {});
    this.user.set(null);
  }

  async checkSession(): Promise<boolean> {
    try {
      const me = await firstValueFrom(this.http.get<{ username: string }>('/api/me'));
      this.user.set(me.username);
      return true;
    } catch {
      this.user.set(null);
      return false;
    }
  }
}
