import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  template: `
    <h1>Login</h1>

    @if (verified()) {
      <p class="ok">E-Mail bestätigt. Du kannst dich jetzt anmelden.</p>
    }

    <form (ngSubmit)="submit()">
      <label>
        Username
        <input name="username" [(ngModel)]="username" autocomplete="username" required>
      </label>
      <label>
        Password
        <input name="password" type="password" [(ngModel)]="password" autocomplete="current-password" required>
      </label>
      @if (error()) {
        <p class="error">{{ error() }}</p>
      }
      <button type="submit" [disabled]="busy()">Login</button>
    </form>
    <p>No account? <a routerLink="/register">Register</a></p>
  `,
  styles: `
    form { display: grid; gap: 0.75rem; max-width: 20rem; }
    label { display: grid; gap: 0.25rem; }
    .error { color: #c00; margin: 0; }
    .ok { color: #070; }
  `,
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  // Query-Parameter ?verified=1 (durch withComponentInputBinding)
  verified = input<string>();

  username = '';
  password = '';
  error = signal('');
  busy = signal(false);

  async submit() {
    this.busy.set(true);
    this.error.set('');
    const result = await this.auth.login(this.username, this.password);
    this.busy.set(false);

    switch (result) {
      case 'ok':
        this.router.navigateByUrl('/');
        break;
      case 'invalid':
        this.error.set('Username or password is incorrect');
        break;
      case 'unverified':
        this.auth.pendingUsername.set(this.username);
        this.router.navigateByUrl('/check-email');
        break;
      default:
        this.error.set('Login failed. Please try again later.');
    }
  }
}
