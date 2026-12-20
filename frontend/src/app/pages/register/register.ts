import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
    selector: 'app-register',
    imports: [FormsModule, RouterLink],
    template: `
    <h1>Create an account</h1>
    <form (ngSubmit)="submit()">
      <label>
        Username
        <input name="username" [(ngModel)]="username" autocomplete="username" required>
      </label>
      <label>
        E-Mail
        <input name="email" type="email" [(ngModel)]="email" autocomplete="email" required>
      </label>
      <label>
        Password
        <input name="password" type="password" [(ngModel)]="password" autocomplete="new-password" required>
      </label>
      <label>
        Repeat Password
        <input name="password2" type="password" [(ngModel)]="password2" autocomplete="new-password" required>
      </label>
      @if (error()) {
        <p class="error">{{ error() }}</p>
      }
      <button type="submit" [disabled]="busy()">Register</button>
    </form>
    <p>Already registered? <a routerLink="/login">Login</a></p>
  `,
    styles: `
    form { display: grid; gap: 0.75rem; max-width: 20rem; }
    label { display: grid; gap: 0.25rem; }
    .error { color: #c00; margin: 0; }
  `,
})
export class Register {
    private auth = inject(AuthService);
    private router = inject(Router);

    username = '';
    email = '';
    password = '';
    password2 = '';
    error = signal('');
    busy = signal(false);

    async submit() {
        this.error.set('');

        if (!/^[A-Za-z0-9_.-]{3,32}$/.test(this.username)) {
            this.error.set('Invalid name.');
            return;
        }
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(this.email)) {
            this.error.set('Invaliud email.');
            return;
        }
        if (this.password.length < 8 || this.password.length > 128) {
            this.error.set('Password must be at least 8 characters.');
            return;
        }
        if (this.password !== this.password2) {
            this.error.set('Passwords dont match.');
            return;
        }

        this.busy.set(true);
        const result = await this.auth.register(this.username, this.email, this.password);
        this.busy.set(false);

        switch (result) {
            case 'ok':      this.router.navigateByUrl('/check-email'); break;
            case 'taken':   this.error.set('username or email are taken'); break;
            case 'invalid': this.error.set(''); break;
            default:        this.error.set('Try again later.');
        }
    }
}
