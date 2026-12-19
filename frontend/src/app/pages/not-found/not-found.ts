import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `<h1>Sorry, the page you tried to view does not exist</h1><a routerLink="/">Home</a>`,
})
export class NotFound {}
