import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_URL } from './api-url';
import { routes } from './app.routes';
import { addDocumentsGuard, docTypesGuard, docTypesListGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { ClientsApi } from './clients/clients-api';
import { DocumentsApi } from './documents/documents-api';
import { DocumentTypesApi } from './document-types/document-types-api';
import { UsersApi } from './users/users-api';

function setup(canAddDocuments = true, canManageDocTypes = true) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes),
      provideHttpClient(),
      { provide: API_URL, useValue: 'http://localhost:3000' },
      {
        provide: AuthService,
        useValue: {
          isAuthenticated: () => true,
          currentUser: signal({ canAddDocuments, canManageDocTypes }),
          loadCurrentUser: vi.fn(),
          logout: vi.fn(),
        },
      },
      { provide: DocumentTypesApi, useValue: { list: vi.fn().mockResolvedValue([]) } },
      {
        provide: DocumentsApi,
        useValue: { list: vi.fn().mockResolvedValue([]), viewUrl: vi.fn() },
      },
      { provide: ClientsApi, useValue: { list: vi.fn().mockResolvedValue([]) } },
      { provide: UsersApi, useValue: { list: vi.fn().mockResolvedValue([]), create: vi.fn() } },
    ],
  });
  return RouterTestingHarness.create();
}

// The first navigation of the file imports the shell and a page for the first time (cold, several seconds on a busy machine).
vi.setConfig({ testTimeout: 20_000 });

describe('routes', () => {
  it('has no upload page any more', async () => {
    const harness = await setup();

    await expect(harness.navigateByUrl('/upload')).rejects.toThrow(/Cannot match any routes/);
  });

  // The guards themselves are tested in auth.guard.spec.ts; here, which guard keeps which page (no page is loaded).
  it('keeps the types list for editors and admins, its admin pages for admins, and new documents for editors and admins', () => {
    const shell = routes.find((r) => r.children?.some((c) => c.path === 'document-types'));
    const types = shell!.children!.find((r) => r.path === 'document-types')!;
    const child = (path: string) => types.children!.find((r) => r.path === path)!;

    expect(types.canMatch).toEqual([docTypesListGuard]);
    expect(child('').canMatch).toBeUndefined();
    expect(child('new').canMatch).toEqual([docTypesGuard]);
    expect(child(':id/edit').canMatch).toEqual([docTypesGuard]);
    expect(child(':id/form').canMatch).toEqual([docTypesGuard]);
    expect(child(':id/documents/new').canMatch).toEqual([addDocumentsGuard]);
  });

  it('keeps the custom fields pages for admins, and loads them lazily', () => {
    const shell = routes.find((r) => r.children?.some((c) => c.path === 'document-types'));
    const types = shell!.children!.find((r) => r.path === 'document-types')!;
    const child = (path: string) => types.children!.find((r) => r.path === path)!;

    for (const path of ['custom-fields', 'custom-fields/:id']) {
      expect(child(path).canMatch).toEqual([docTypesGuard]);
      expect(child(path).loadComponent).toBeTypeOf('function');
    }
  });

  it('loads the edit page of a document lazily', () => {
    const shell = routes.find((r) => r.children?.some((c) => c.path === 'documents'));
    const documents = shell!.children!.find((r) => r.path === 'documents')!;
    const edit = (documents.children ?? []).find((r) => r.path === ':id/edit');

    expect(edit?.loadComponent).toBeTypeOf('function');
  });

  it('lazy loads the home page at the root, the page after login', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/');

    expect(TestBed.inject(Router).url).toBe('/');
    expect(harness.routeNativeElement?.querySelector('main h1')?.textContent).toContain('Home');
  });
  it('renders pages inside the shell main landmark', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/documents');

    expect(harness.routeNativeElement?.querySelector('main section h2')).not.toBeNull();
  });

  it('lazy loads the documents list', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/documents');

    expect(harness.routeNativeElement?.querySelector('main section h2')?.textContent).toContain(
      'Documents',
    );
  });

  it('lazy loads the users list', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/users');

    expect(harness.routeNativeElement?.querySelector('main section h2')?.textContent).toContain(
      'Users',
    );
  });

  it('lazy loads the new user form', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/users/new');
    // The form shows once the clients have loaded.
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelector('main form')).not.toBeNull();
  });

  it('lazy loads the edit user form', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/users/u1/edit');

    expect(harness.routeNativeElement?.querySelector('main section')).not.toBeNull();
  });

  it('lazy loads the clients list and the client forms', async () => {
    const harness = await setup();

    await harness.navigateByUrl('/clients');
    expect(harness.routeNativeElement?.querySelector('main h2')?.textContent).toContain('Clients');

    await harness.navigateByUrl('/clients/new');
    expect(harness.routeNativeElement?.querySelector('main form')).not.toBeNull();

    await harness.navigateByUrl('/clients/c1/edit');
    expect(harness.routeNativeElement?.querySelector('main section')).not.toBeNull();
  });
});
