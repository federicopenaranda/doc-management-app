import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { CustomListsApi } from './custom-lists-api';
import { CustomListItemsPage } from './custom-list-items-page';
import type { CustomList, CustomListItem, CustomListItemInput } from './custom-list.model';

const suppliers: CustomList = {
  id: 'l1',
  name: 'Suppliers',
  itemCount: 2,
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
  createdByName: null,
  updatedByName: null,
};
const item = (over: Partial<CustomListItem>): CustomListItem => ({
  id: 'i1',
  name: 'Acme',
  code: 'A-1',
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
  ...over,
});
const acme = item({});
const beta = item({ id: 'i2', name: 'Beta', code: null });

async function setup(items: () => Promise<CustomListItem[]>) {
  const api = {
    get: vi.fn(async () => suppliers),
    items: vi.fn(items),
    createItem: vi.fn(async (_l: string, input: CustomListItemInput) =>
      item({ id: 'i9', ...input }),
    ),
    updateItem: vi.fn(async (_l: string, id: string, input: CustomListItemInput) =>
      item({ id, ...input }),
    ),
    archiveItem: vi.fn(async () => undefined),
  };
  await render(CustomListItemsPage, {
    providers: [
      provideRouter([]),
      { provide: CustomListsApi, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: 'l1' }) } },
      },
    ],
  });
  return { api };
}

const conflict = (field: string) =>
  new HttpErrorResponse({ status: 409, error: { message: 'taken', field } });

describe('CustomListItemsPage', () => {
  it('shows the list name and its items with their codes', async () => {
    await setup(async () => [acme, beta]);

    expect(await screen.findByRole('heading', { name: 'Suppliers' })).toBeTruthy();
    const row = screen.getByRole('row', { name: /acme/i });
    expect(within(row).getByText('A-1')).toBeTruthy();
    expect(within(screen.getByRole('row', { name: /beta/i })).getByText('—')).toBeTruthy();
  });

  it('says so when the list has no items', async () => {
    await setup(async () => []);

    expect(await screen.findByText('No items yet')).toBeTruthy();
  });

  it("says the list was not found when it is not one of the client's", async () => {
    await setup(async () => {
      throw new HttpErrorResponse({ status: 404 });
    });

    expect(await screen.findByText('Custom field not found')).toBeTruthy();
  });

  it('adds an item with a code, trimmed, and shows it', async () => {
    const { api } = await setup(async () => [acme]);

    await fireEvent.click(await screen.findByRole('button', { name: /add item/i }));
    await fireEvent.input(await screen.findByRole('textbox', { name: /^name/i }), {
      target: { value: ' Gamma ' },
    });
    await fireEvent.input(screen.getByRole('textbox', { name: /code/i }), {
      target: { value: ' G-7 ' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.createItem).toHaveBeenCalledWith('l1', { name: 'Gamma', code: 'G-7' }),
    );
    expect(await screen.findByRole('row', { name: /gamma/i })).toBeTruthy();
  });

  it('sends no code when it is left blank', async () => {
    const { api } = await setup(async () => []);

    await fireEvent.click(await screen.findByRole('button', { name: /add item/i }));
    await fireEvent.input(await screen.findByRole('textbox', { name: /^name/i }), {
      target: { value: 'Gamma' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.createItem).toHaveBeenCalledWith('l1', { name: 'Gamma', code: null }),
    );
  });

  it('shows the error on the code field when the code is taken, keeping the dialog open', async () => {
    const { api } = await setup(async () => [acme]);
    api.createItem.mockRejectedValueOnce(conflict('code'));

    await fireEvent.click(await screen.findByRole('button', { name: /add item/i }));
    await fireEvent.input(await screen.findByRole('textbox', { name: /^name/i }), {
      target: { value: 'Gamma' },
    });
    await fireEvent.input(screen.getByRole('textbox', { name: /code/i }), {
      target: { value: 'A-1' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Another item of this list already has this code')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('edits an item', async () => {
    const { api } = await setup(async () => [acme]);

    await fireEvent.click(await screen.findByRole('button', { name: 'Edit Acme' }));
    const code = (await screen.findByRole('textbox', { name: /code/i })) as HTMLInputElement;
    expect(code.value).toBe('A-1');
    await fireEvent.input(code, { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.updateItem).toHaveBeenCalledWith('l1', 'i1', { name: 'Acme', code: null }),
    );
  });

  it('asks before archiving an item and then removes the row', async () => {
    const { api } = await setup(async () => [acme, beta]);

    await fireEvent.click(await screen.findByRole('button', { name: 'Archive Acme' }));
    expect(api.archiveItem).not.toHaveBeenCalled();
    await fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(api.archiveItem).toHaveBeenCalledWith('l1', 'i1'));
    await waitFor(() => expect(screen.queryByRole('row', { name: /acme/i })).toBeNull());
  });
});
