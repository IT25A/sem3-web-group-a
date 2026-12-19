import { Routes } from '@angular/router';
import { authGuard } from './auth/auth.guard';
import { unsavedChangesGuard } from './pages/editor/unsaved-changes.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login/login').then(m => m.Login) },
  { path: 'register', loadComponent: () => import('./pages/register/register').then(m => m.Register) },
  { path: 'check-email', loadComponent: () => import('./pages/check-email/check-email').then(m => m.CheckEmail) },
  { path: 'verify', loadComponent: () => import('./pages/verify/verify').then(m => m.Verify) },
  {
    path: '',
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', loadComponent: () => import('./pages/home/home').then(m => m.Home) },
      { path: 'workspace', loadComponent: () => import('./pages/workspace/workspace').then(m => m.Workspace) },
      {
        path: 'editor',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () => import('./pages/editor/editor').then(m => m.Editor),
      },
      { path: 'about', loadComponent: () => import('./pages/about/about').then(m => m.About) },
    ],
  },
  { path: '**', loadComponent: () => import('./pages/not-found/not-found').then(m => m.NotFound) },
];
