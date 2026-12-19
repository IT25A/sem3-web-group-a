import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';

@Component({
    selector: 'app-verify',
    imports: [RouterLink],
    template: `
    <h1>EMail verification</h1>
    @switch (state()) {
      @case ('loading') { <p>Pending...</p> }
      @case ('ok') {
        <p>Email verified!</p>
        <a routerLink="/login">Login now</a>
      }
      @case ('failed') {
        <p>Link invalid or expired.</p>
        <a routerLink="/login">Go back</a>
      }
    }
  `,
})
export class Verify implements OnInit {
    private auth = inject(AuthService);

    token = input<string>();
    state = signal<'loading' | 'ok' | 'failed'>('loading');

    async ngOnInit() {
        const token = this.token();
        const ok = token ? await this.auth.verifyEmail(token) : false;
        this.state.set(ok ? 'ok' : 'failed');
    }
}
