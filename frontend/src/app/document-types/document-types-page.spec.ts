import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { AuthService } from '../auth/auth.service';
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
  createdByName: 'Ana García',
  updatedByName: 'Luis Pérez',
  hasPublishedForm: true,
  ...over,
});
const invoice = type({});
const contracts = type({
  id: 't2',
  name: 'Contracts',
  documentType: 'record_set',
  enabled: false,
  createdByName: null,
  updatedByName: null,
});

async function setup(list: () => Promise<DocumentType[]>, canManageDocTypes = true) {
  const api = {
    list: vi.fn(list),
    setEnabled: vi.fn(async (id: string, enabled: boolean) => ({
      ...(id === 't1' ? invoice : contracts),
      enabled,
    })),
    archive: vi.fn(async () => undefined),
  };
  await render(DocumentTypesPage, {
    providers: [
      provideRouter([]),
      { provide: DocumentTypesApi, useValue: api },
      {
        provide: AuthService,
        useValue: { currentUser: signal({ canAddDocuments: true, canManageDocTypes }) },
      },
    ],
  });
  return { api };
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('DocumentTypesPage', () => {
  it('has an Add document link per enabled type with a published form', async () => {
    await setup(async () => [invoice]);

    const link = await screen.findByRole('link', { name: 'Add document of type Invoice' });
    expect(link.getAttribute('href')).toBe('/document-types/t1/documents/new');
  });

  it('has no Add document for a disabled type', async () => {
    await setup(async () => [contracts]);

    await screen.findByRole('table');
    expect(screen.queryByRole('link', { name: /add document of type/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /add document of type/i })).toBeNull();
  });

  it('greys out Add document for a type with no published form, saying why', async () => {
    await setup(async () => [type({ hasPublishedForm: false })]);

    const add = (await screen.findByRole('button', {
      name: 'Add document of type Invoice: publish the form first',
    })) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
  });

  it('shows an editor the list without the admin actions', async () => {
    await setup(async () => [invoice], false);

    await screen.findByRole('table');
    expect(screen.queryByRole('link', { name: /add document type/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /design form/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /^edit/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(disable|enable)/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^archive/i })).toBeNull();
    expect(screen.getByRole('link', { name: 'Add document of type Invoice' })).toBeTruthy();
  });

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

  it('shows who created and who last updated each type, a dash when nobody is recorded', async () => {
    await setup(async () => [invoice, contracts]);

    const table = await screen.findByRole('table');
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent?.trim());
    expect(headers).toContain('Created by');
    expect(headers).toContain('Updated by');
    const rows = within(table).getAllByRole('row');
    expect(rows[1].textContent).toContain('Ana García');
    expect(rows[1].textContent).toContain('Luis Pérez');
    expect(rows[2].textContent).toContain('—');
  });

  it('has a "Design form" link per row', async () => {
    await setup(async () => [invoice]);
    await screen.findByRole('table');

    expect(screen.getByRole('link', { name: 'Design form for Invoice' }).getAttribute('href')).toBe(
      '/document-types/t1/form',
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
