import { Routes } from '@angular/router';
import { addDocumentsGuard, authGuard, docTypesGuard, docTypesListGuard } from './auth/auth.guard';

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
        children: [
          {
            path: '',
            loadComponent: () => import('./documents/documents-page').then((m) => m.DocumentsPage),
          },
          {
            path: ':id/edit',
            loadComponent: () =>
              import('./documents/document-edit-page').then((m) => m.DocumentEditPage),
          },
        ],
      },
      {
        path: 'document-types',
        canMatch: [docTypesListGuard],
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () =>
              import('./document-types/document-types-page').then((m) => m.DocumentTypesPage),
          },
          {
            path: 'custom-fields',
            canMatch: [docTypesGuard],
            loadComponent: () =>
              import('./custom-lists/custom-lists-page').then((m) => m.CustomListsPage),
          },
          {
            path: 'custom-fields/:id',
            canMatch: [docTypesGuard],
            loadComponent: () =>
              import('./custom-lists/custom-list-items-page').then((m) => m.CustomListItemsPage),
          },
          {
            path: 'new',
            canMatch: [docTypesGuard],
            loadComponent: () =>
              import('./document-types/document-type-form-page').then(
                (m) => m.DocumentTypeFormPage,
              ),
          },
          {
            path: ':id/documents/new',
            canMatch: [addDocumentsGuard],
            loadComponent: () =>
              import('./documents/document-entry-page').then((m) => m.DocumentEntryPage),
          },
          {
            path: ':id/form',
            canMatch: [docTypesGuard],
            loadComponent: () =>
              import('./document-types/form-designer/form-designer-page').then(
                (m) => m.FormDesignerPage,
              ),
          },
          {
            path: ':id/edit',
            canMatch: [docTypesGuard],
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
