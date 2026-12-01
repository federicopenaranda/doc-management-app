import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CanMatchFn, Route, Router, UrlSegment, UrlTree } from '@angular/router';
import { addDocumentsGuard, authGuard, docTypesGuard, docTypesListGuard } from './auth.guard';
import { AuthService } from './auth.service';

function run(authenticated: boolean) {
  TestBed.configureTestingModule({
    providers: [{ provide: AuthService, useValue: { isAuthenticated: () => authenticated } }],
  });
  return TestBed.runInInjectionContext(() =>
    authGuard({} as Route, [] as UrlSegment[], {} as Parameters<CanMatchFn>[2]),
  );
}

describe('authGuard', () => {
  it('lets a logged-in user through', () => {
    expect(run(true)).toBe(true);
  });

  it('sends a logged-out user to /login', () => {
    const result = run(false);

    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/login');
  });
});

describe('addDocumentsGuard', () => {
  function runAdd(
    initial: { canAddDocuments: boolean } | null,
    loaded?: { canAddDocuments: boolean },
  ) {
    const currentUser = signal(initial);
    const loadCurrentUser = vi.fn(() => {
      if (loaded) currentUser.set(loaded);
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser, loadCurrentUser } }],
    });
    const result = TestBed.runInInjectionContext(() =>
      addDocumentsGuard({} as Route, [] as UrlSegment[], {} as Parameters<CanMatchFn>[2]),
    );
    return { result: Promise.resolve(result), loadCurrentUser };
  }

  it('lets a user who can add documents through, without asking the API again', async () => {
    const { result, loadCurrentUser } = runAdd({ canAddDocuments: true });

    expect(await result).toBe(true);
    expect(loadCurrentUser).not.toHaveBeenCalled();
  });

  it('sends a user who cannot add documents to the home page', async () => {
    const { result } = runAdd({ canAddDocuments: false });

    const url = (await result) as UrlTree;
    expect(url).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(url)).toBe('/');
  });

  it('loads the user first when the page was opened directly and nobody is loaded yet', async () => {
    const { result, loadCurrentUser } = runAdd(null, { canAddDocuments: true });

    expect(await result).toBe(true);
    expect(loadCurrentUser).toHaveBeenCalledTimes(1);
  });

  it('sends the user home when the profile cannot be loaded', async () => {
    const { result } = runAdd(null);

    expect(await result).toBeInstanceOf(UrlTree);
  });
});

describe('docTypesGuard', () => {
  function runDocTypes(
    initial: { canManageDocTypes: boolean } | null,
    loaded?: { canManageDocTypes: boolean },
  ) {
    const currentUser = signal(initial);
    const loadCurrentUser = vi.fn(() => {
      if (loaded) currentUser.set(loaded);
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { currentUser, loadCurrentUser } }],
    });
    return Promise.resolve(
      TestBed.runInInjectionContext(() =>
        docTypesGuard({} as Route, [] as UrlSegment[], {} as Parameters<CanMatchFn>[2]),
      ),
    );
  }

  it('lets a client admin through', async () => {
    expect(await runDocTypes({ canManageDocTypes: true })).toBe(true);
  });

  it('loads the user first when nobody is loaded yet', async () => {
    expect(await runDocTypes(null, { canManageDocTypes: true })).toBe(true);
  });

  it('sends anyone else to the home page', async () => {
    const url = (await runDocTypes({ canManageDocTypes: false })) as UrlTree;

    expect(TestBed.inject(Router).serializeUrl(url)).toBe('/');
  });
});

describe('docTypesListGuard', () => {
  function runList(user: { canAddDocuments: boolean; canManageDocTypes: boolean }) {
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal(user), loadCurrentUser: vi.fn() } },
      ],
    });
    return Promise.resolve(
      TestBed.runInInjectionContext(() =>
        docTypesListGuard({} as Route, [] as UrlSegment[], {} as Parameters<CanMatchFn>[2]),
      ),
    );
  }

  it.each([
    ['an admin', { canAddDocuments: true, canManageDocTypes: true }],
    ['an editor', { canAddDocuments: true, canManageDocTypes: false }],
  ])('lets %s see the list', async (_, user) => {
    expect(await runList(user)).toBe(true);
  });

  it('sends a viewer home', async () => {
    expect(await runList({ canAddDocuments: false, canManageDocTypes: false })).toBeInstanceOf(
      UrlTree,
    );
  });
});
