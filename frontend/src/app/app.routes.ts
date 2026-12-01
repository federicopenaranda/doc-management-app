import { Routes } from '@angular/router';
import { authGuard, docTypesGuard, uploadGuard } from './auth/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./auth/login-page').then((m) => m.LoginPage),
  },
  {
    path: '',
    canMatch: [authGuard],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./home/home-page').then((m) => m.HomePage),
      },
      {
        path: 'documents',
        loadComponent: () => import('./documents/documents-page').then((m) => m.DocumentsPage),
      },
      {
        path: 'upload',
        canMatch: [uploadGuard],
        loadComponent: () => import('./uploads/upload-page').then((m) => m.UploadPage),
      },
      {
        path: 'document-types',
        canMatch: [docTypesGuard],
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () =>
              import('./document-types/document-types-page').then((m) => m.DocumentTypesPage),
          },
          {
            path: 'new',
            loadComponent: () =>
              import('./document-types/document-type-form-page').then(
                (m) => m.DocumentTypeFormPage,
              ),
          },
          {
            path: ':id/form',
            loadComponent: () =>
              import('./document-types/form-designer/form-designer-page').then(
                (m) => m.FormDesignerPage,
              ),
          },
          {
            path: ':id/edit',
            loadComponent: () =>
              import('./document-types/document-type-form-page').then(
                (m) => m.DocumentTypeFormPage,
              ),
          },
        ],
      },
      {
        path: 'clients',
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./clients/clients-page').then((m) => m.ClientsPage),
          },
          {
            path: 'new',
            loadComponent: () => import('./clients/client-form-page').then((m) => m.ClientFormPage),
          },
          {
            path: ':id/edit',
            loadComponent: () => import('./clients/client-form-page').then((m) => m.ClientFormPage),
          },
        ],
      },
      {
        path: 'users',
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () => import('./users/users-page').then((m) => m.UsersPage),
          },
          {
            path: 'new',
            loadComponent: () => import('./users/user-form-page').then((m) => m.UserFormPage),
          },
          {
            path: ':id/edit',
            loadComponent: () => import('./users/user-form-page').then((m) => m.UserFormPage),
          },
        ],
      },
    ],
  },
];
