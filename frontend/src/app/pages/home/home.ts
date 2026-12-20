import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { RecentFilesService } from '../../workspace/recent-files.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink, DatePipe],
  styleUrls: ['./home.css'],
  template: `
    <h1>Hi, {{ auth.user() }}!</h1>

    <h2>Latest projects...</h2>

    @if (latest().length) {
      <ul class="recent">
        @for (file of latest(); track file.path) {
          <li>
            <a routerLink="/editor" [queryParams]="{ path: file.path }">📄 {{ file.name }}</a>
            <span class="meta">{{ folderOf(file.path) }} · {{ file.openedAt | date: 'dd.MM.yyyy HH:mm' }}</span>
            <button (click)="recent.remove(file.path)" aria-label="Remove from list" title="Remove from list">✕</button>
          </li>
        }
      </ul>
      <button (click)="recent.clear()">Clear list</button>
    } @else {
      <p>
        Nothing here yet. Put your first items here <a routerLink="/workspace">Workspace</a>
      </p>
    }
  `
})
export class Home implements OnInit {
  protected auth = inject(AuthService);
  protected recent = inject(RecentFilesService);

  protected latest = computed(() => this.recent.files().slice(0, 3));

  ngOnInit(): void {
    this.recent.load();
  }

  folderOf(path: string): string {
    const index = path.lastIndexOf('/');
    return index < 0 ? '/' : '/' + path.slice(0, index);
  }
}
