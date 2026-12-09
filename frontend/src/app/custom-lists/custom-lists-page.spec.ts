import { HttpErrorResponse } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { CustomListsApi } from './custom-lists-api';
import { CustomListsPage } from './custom-lists-page';
import type { CustomList } from './custom-list.model';

const list = (over: Partial<CustomList>): CustomList => ({
  id: 'l1',
  name: 'Suppliers',
  itemCount: 3,
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
  createdByName: 'Ana García',
  updatedByName: 'Ana García',
  ...over,
});
const suppliers = list({});
const partners = list({ id: 'l2', name: 'Partners', itemCount: 0, createdByName: null });

async function setup(listFn: () => Promise<CustomList[]>) {
  const api = {
    list: vi.fn(listFn),
    create: vi.fn(async (input: { name: string }) =>
      list({ id: 'l9', name: input.name, itemCount: 0 }),
    ),
    update: vi.fn(async (id: string, input: { name: string }) => list({ id, name: input.name })),
    archive: vi.fn(async () => undefined),
  };
  await render(CustomListsPage, {
    providers: [provideRouter([]), { provide: CustomListsApi, useValue: api }],
  });
  return { api };
}

const conflict = (field: string) =>
  new HttpErrorResponse({ status: 409, error: { message: 'taken', field } });

describe('CustomListsPage', () => {
  it('shows each list with its item count and a link to its items', async () => {
    await setup(async () => [suppliers, partners]);

    const row = (await screen.findByRole('row', { name: /suppliers/i })) as HTMLElement;
    expect(within(row).getByText('3')).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'Items of Suppliers' }).getAttribute('href')).toBe(
      '/document-types/custom-fields/l1',
    );
    expect(within(screen.getByRole('row', { name: /partners/i })).getByText('—')).toBeTruthy();
  });

  it('says so when there are no lists yet', async () => {
    await setup(async () => []);

    expect(await screen.findByText('No custom fields yet')).toBeTruthy();
  });

  it('offers to try again when the lists cannot be loaded', async () => {
    const { api } = await setup(async () => {
      throw new Error('down');
    });
    api.list.mockResolvedValueOnce([suppliers]);

    await fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('row', { name: /suppliers/i })).toBeTruthy();
  });

  it('adds a list from the dialog and shows it', async () => {
    const { api } = await setup(async () => [suppliers]);

    await fireEvent.click(await screen.findByRole('button', { name: /add custom field/i }));
    await fireEvent.input(await screen.findByRole('textbox', { name: /name/i }), {
      target: { value: '  Branches ' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.create).toHaveBeenCalledWith({ name: 'Branches' }));
    expect(await screen.findByRole('row', { name: /branches/i })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('keeps the dialog open and names the problem when the name is taken', async () => {
    const { api } = await setup(async () => [suppliers]);
    api.create.mockRejectedValueOnce(conflict('name'));

    await fireEvent.click(await screen.findByRole('button', { name: /add custom field/i }));
    await fireEvent.input(await screen.findByRole('textbox', { name: /name/i }), {
      target: { value: 'Suppliers' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('A custom field with this name already exists')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('renames a list from the dialog', async () => {
    const { api } = await setup(async () => [suppliers]);

    await fireEvent.click(await screen.findByRole('button', { name: 'Edit Suppliers' }));
    const name = (await screen.findByRole('textbox', { name: /name/i })) as HTMLInputElement;
    expect(name.value).toBe('Suppliers');
    await fireEvent.input(name, { target: { value: 'Vendors' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.update).toHaveBeenCalledWith('l1', { name: 'Vendors' }));
    expect(await screen.findByRole('row', { name: /vendors/i })).toBeTruthy();
  });

  it('asks before archiving and then removes the row', async () => {
    const { api } = await setup(async () => [suppliers, partners]);

    await fireEvent.click(await screen.findByRole('button', { name: 'Archive Suppliers' }));
    expect(api.archive).not.toHaveBeenCalled();
    await fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(api.archive).toHaveBeenCalledWith('l1'));
    await waitFor(() => expect(screen.queryByRole('row', { name: /suppliers/i })).toBeNull());
    expect(screen.getByRole('row', { name: /partners/i })).toBeTruthy();
  });
});
