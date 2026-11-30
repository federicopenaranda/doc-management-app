import { provideRouter } from '@angular/router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { DocumentTypesApi } from './document-types-api';
import type { DocumentType } from './document-type.model';
import { DocumentTypesPage } from './document-types-page';

const type = (over: Partial<DocumentType>): DocumentType => ({
  id: 't1',
  name: 'Invoice',
  documentType: 'record',
  enabled: true,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  ...over,
});
const invoice = type({});
const contracts = type({ id: 't2', name: 'Contracts', documentType: 'record_set', enabled: false });

async function setup(list: () => Promise<DocumentType[]>) {
  const api = {
    list: vi.fn(list),
    setEnabled: vi.fn(async (id: string, enabled: boolean) => ({
      ...(id === 't1' ? invoice : contracts),
      enabled,
    })),
    archive: vi.fn(async () => undefined),
  };
  await render(DocumentTypesPage, {
    providers: [provideRouter([]), { provide: DocumentTypesApi, useValue: api }],
  });
  return { api };
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('DocumentTypesPage', () => {
  it('shows a heading and an "Add document type" link to the form', async () => {
    await setup(async () => []);

    expect(screen.getByRole('heading', { name: 'Document Types' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /add document type/i }).getAttribute('href')).toBe(
      '/document-types/new',
    );
    expect(await screen.findByText('No document types yet')).toBeTruthy();
  });

  it('lists name, kind (in English) and status, with an edit link per row', async () => {
    await setup(async () => [invoice, contracts]);

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows[1].textContent).toContain('Invoice');
    expect(rows[1].textContent).toContain('Record');
    expect(rows[1].textContent).toContain('Enabled');
    expect(rows[2].textContent).toContain('Record Set');
    expect(rows[2].textContent).toContain('Disabled');
    expect(screen.getByRole('link', { name: 'Edit Invoice' }).getAttribute('href')).toBe(
      '/document-types/t1/edit',
    );
  });

  it('disables and enables a type, updating its row', async () => {
    const { api } = await setup(async () => [invoice]);
    await screen.findByRole('table');

    await fireEvent.click(button('Disable Invoice'));

    expect(api.setEnabled).toHaveBeenCalledWith('t1', false);
    await screen.findByRole('button', { name: 'Enable Invoice' });
    expect(screen.getByRole('table').textContent).toContain('Disabled');
  });

  it('shows an error when the list cannot be loaded', async () => {
    await setup(async () => {
      throw new Error('down');
    });

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Could not load the document types',
    );
  });

  it('does not archive when the confirmation is cancelled', async () => {
    const { api } = await setup(async () => [invoice]);
    await screen.findByRole('table');
    await fireEvent.click(button('Archive Invoice'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading').textContent).toContain('Archive Invoice?');
    expect(dialog.textContent).toContain('history is kept');

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(api.archive).not.toHaveBeenCalled();
  });

  it('archives when confirmed, and the row leaves the table', async () => {
    const { api } = await setup(async () => [invoice, contracts]);
    await screen.findByRole('table');
    await fireEvent.click(button('Archive Invoice'));
    const dialog = await screen.findByRole('dialog');

    await fireEvent.click(within(dialog).getByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(api.archive).toHaveBeenCalledWith('t1'));
    await waitFor(() => expect(screen.getByRole('table').textContent).not.toContain('Invoice'));
  });
});
