import { Component, OnInit, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
    selector: 'app-check-email',
    imports: [RouterLink],
    styleUrls: ['./check-email.css'],
    template: `
    <h1>Please confirm your email</h1>
    <p>We've send you a confirmation link to your email inbox.</p>

    <button (click)="resend()" [disabled]="busy()">Send again...</button>

    @if (debug()) {
      <p class="hint">Skipping confirmation in <code>debug</code>.</p>
      <button (click)="simulate()" [disabled]="busy()">Simulate email verification</button>
    }

    @if (info()) {
      <p class="ok">{{ info() }}</p>
    }
    @if (error()) {
      <p class="error">{{ error() }}</p>
    }

    <p><a routerLink="/login">Login</a></p>
  `
})
export class CheckEmail implements OnInit {
    private auth = inject(AuthService);
    private router = inject(Router);

    debug = signal(false);
    busy = signal(false);
    info = signal('');
    error = signal('');

    async ngOnInit() {
        this.debug.set(await this.auth.isDebug());
    }

    async resend() {
        this.busy.set(true);
        this.info.set('');
        this.error.set('');
        const result = await this.auth.resendVerification();
        this.busy.set(false);

        switch (result) {
            case 'ok':   this.info.set('We\'ve send you a new link.'); break;
            case 'wait': this.error.set('Please wait another minute before requesting a new link.'); break;
            default:     this.error.set('That didnt work out. Please try again later.'); break;
        }
    }

    async simulate() {
        this.busy.set(true);
        this.info.set('');
        this.error.set('');
        const ok = await this.auth.simulateVerification();
        this.busy.set(false);

        if (ok) {
            this.router.navigate(['/login'], { queryParams: { verified: 1 } });
        } else {
            this.error.set('server refused');
        }
    }
}
