import { inject } from '@angular/core';
import { CanMatchFn, Router, UrlTree } from '@angular/router';
import { AuthService } from './auth.service';

/** Sends anyone without a login to /login. */
export const authGuard: CanMatchFn = () =>
  inject(AuthService).isAuthenticated() || inject(Router).createUrlTree(['/login']);

/**
 * Keeps the upload page for users who may upload (the API says so with canUpload; it refuses everyone else anyway).
 * Opened directly, nobody is loaded yet, so the profile is asked for first.
 */
export const uploadGuard: CanMatchFn = () => allowedBy('canUpload');

/** Keeps the document types pages for admins of an active client (canManageDocTypes); the API refuses everyone else. */
export const docTypesGuard: CanMatchFn = () => allowedBy('canManageDocTypes');

async function allowedBy(flag: 'canUpload' | 'canManageDocTypes'): Promise<true | UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.currentUser()) await auth.loadCurrentUser();
  return auth.currentUser()?.[flag] === true || router.createUrlTree(['/']);
}
