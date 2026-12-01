import { provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { API_URL } from './api-url';
import { routes } from './app.routes';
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

describe('routes', () => {
  it('has no upload page any more', async () => {
    const harness = await setup();

    await expect(harness.navigateByUrl('/upload')).rejects.toThrow(/Cannot match any routes/);
  });

  it('lets an editor open the document types list but not the form designer', async () => {
    const harness = await setup(true, false);

    await harness.navigateByUrl('/document-types');
    expect(TestBed.inject(Router).url).toBe('/document-types');

    await harness.navigateByUrl('/document-types/t1/form');
    expect(TestBed.inject(Router).url).toBe('/');
  });

  it('sends a viewer from a new document page to the home page', async () => {
    const harness = await setup(false, false);

    await harness.navigateByUrl('/document-types/t1/documents/new');

    expect(TestBed.inject(Router).url).toBe('/');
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
