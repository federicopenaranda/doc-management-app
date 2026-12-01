import { inject } from '@angular/core';
import { CanMatchFn, Router, UrlTree } from '@angular/router';
import { AuthService } from './auth.service';

/** Sends anyone without a login to /login. */
export const authGuard: CanMatchFn = () =>
  inject(AuthService).isAuthenticated() || inject(Router).createUrlTree(['/login']);

/**
 * Keeps the new-document page for users who may add documents (canAddDocuments; the API refuses everyone else anyway).
 * Opened directly, nobody is loaded yet, so the profile is asked for first.
 */
export const addDocumentsGuard: CanMatchFn = () => allowedBy('canAddDocuments');

/** Keeps the document types pages for admins of an active client (canManageDocTypes); the API refuses everyone else. */
export const docTypesGuard: CanMatchFn = () => allowedBy('canManageDocTypes');

/** The document types list: admins manage types there, editors add documents from it. */
export const docTypesListGuard: CanMatchFn = () =>
  allowedBy('canAddDocuments', 'canManageDocTypes');

async function allowedBy(
  ...flags: ('canAddDocuments' | 'canManageDocTypes')[]
): Promise<true | UrlTree> {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.currentUser()) await auth.loadCurrentUser();
  const user = auth.currentUser();
  return flags.some((flag) => user?.[flag] === true) || router.createUrlTree(['/']);
}
