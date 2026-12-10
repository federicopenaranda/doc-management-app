import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { newField } from '../document-types/form-designer/form-rules';
import type { FormField } from '../document-types/form-designer/form.model';
import { AttachmentsApi } from '../attachments/attachments-api';
import { DocumentEntryApi } from './document-entry-api';
import { DocumentEntryPage } from './document-entry-page';
import type { CreatedDocument, NewDocumentBody, NewDocumentForm } from './document.model';
import { PUT_FILE } from './put-file';

const number: FormField = { ...newField('text', new Set(), 'Invoice number'), required: true };
const amount: FormField = newField('integer', new Set(), 'Amount');
const loaded: NewDocumentForm = {
  type: { id: 't1', name: 'Invoice' },
  form: {
    id: 'f2',
    version: 2,
    definition: {
      schemaVersion: 1,
      tabs: [
        { id: 't_a', label: 'General', fields: [number] },
        { id: 't_b', label: 'Amounts', fields: [amount] },
      ],
      conditions: [],
    },
  },
  users: [],
  lists: {},
};
const conflict = (errorCode: string, details?: Record<string, string>) =>
  new HttpErrorResponse({
    status: 409,
    error: { errors: [{ errorCode, message: 'x', field: 'file', details }] },
  });

async function setup(form: NewDocumentForm = loaded) {
  const api = {
    newForm: vi.fn(async () => form),
    create: vi.fn<(body: NewDocumentBody) => Promise<CreatedDocument>>(async () => ({
      id: 'd1',
      upload: null,
    })),
  };
  const put = vi.fn(
    async (_u: string, _h: Record<string, string>, _f: Blob, progress: (p: number) => void) => {
      progress(50);
      return 200;
    },
  );
  const attachments = {
    announce: vi.fn(async (_d: string, input: { name: string }) => ({
      id: `att-${input.name}`,
      upload: { url: `https://att/${input.name}`, headers: { 'Content-Type': 'application/pdf' } },
    })),
    confirm: vi.fn(async () => undefined),
  };
  const snack = { open: vi.fn() };
  await render(DocumentEntryPage, {
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: 't1' }) } },
      },
      { provide: DocumentEntryApi, useValue: api },
      { provide: PUT_FILE, useValue: put },
      { provide: AttachmentsApi, useValue: attachments },
      { provide: MatSnackBar, useValue: snack },
    ],
  });
  await screen.findByRole('heading', { name: 'New Invoice' });
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return { api, put, snack, router, attachments };
}

const fill = async (label: RegExp, value: string) =>
  fireEvent.input(screen.getByRole('textbox', { name: label }), { target: { value } });
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));
const attach = async (file: File) =>
  fireEvent.change(screen.getByLabelText(/digital document/i), { target: { files: [file] } });

describe('DocumentEntryPage', () => {
  it('shows the type name and its form, loaded for the type in the address', async () => {
    const { api } = await setup();

    expect(api.newForm).toHaveBeenCalledWith('t1');
    expect(screen.getByRole('textbox', { name: /invoice number/i })).toBeTruthy();
  });

  it('saves nothing while a value is missing, marks the problems and focuses the first one', async () => {
    const { api } = await setup();

    await save();

    expect(api.create).not.toHaveBeenCalled();
    expect(await screen.findByText(/this field is required/i)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('textbox', { name: /invoice number/i })),
    );
  });

  it('saves the values without a file, then goes to the documents list saying so', async () => {
    const { api, snack, router } = await setup();
    await fill(/invoice number/i, 'A-17');

    await save();

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith({
        typeId: 't1',
        formId: 'f2',
        values: { [number.key!]: 'A-17' },
        file: null,
      }),
    );
    await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
    expect(snack.open).toHaveBeenCalledWith('Document saved', undefined, expect.anything());
  });

  it('with a file, sends its sha256, then PUTs it with the signed headers', async () => {
    const { api, put, router } = await setup();
    api.create.mockResolvedValue({
      id: 'd1',
      upload: { url: 'https://signed', headers: { a: 'b' } },
    });
    await fill(/invoice number/i, 'A-17');
    const file = new File(['abc'], 'Factura.pdf', { type: 'application/pdf' });
    await attach(file);

    await save();

    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(api.create.mock.calls[0]![0].file).toEqual({
      name: 'Factura.pdf',
      contentType: 'application/pdf',
      sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    });
    expect(put.mock.calls[0]!.slice(0, 3)).toEqual(['https://signed', { a: 'b' }, file]);
    await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
  });

  it('still goes to the list when the file could not be uploaded, saying the document was saved without it', async () => {
    const { api, put, snack, router } = await setup();
    api.create.mockResolvedValue({ id: 'd1', upload: { url: 'https://signed', headers: {} } });
    put.mockResolvedValue(403);
    await fill(/invoice number/i, 'A-17');
    await attach(new File(['abc'], 'a.pdf'));

    await save();

    await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
    expect(snack.open).toHaveBeenCalledWith(
      'Document saved, but the file could not be uploaded',
      undefined,
      expect.anything(),
    );
  });

  it('can remove the chosen file before saving', async () => {
    const { api } = await setup();
    await fill(/invoice number/i, 'A-17');
    await attach(new File(['abc'], 'a.pdf'));

    await fireEvent.click(screen.getByRole('button', { name: /remove a\.pdf/i }));
    await save();

    await waitFor(() => expect(api.create).toHaveBeenCalled());
    expect(api.create.mock.calls[0]![0].file).toBeNull();
  });

  it('stays on the page and names the document that already holds the file', async () => {
    const { api, put, router } = await setup();
    api.create.mockRejectedValue(
      conflict('duplicate-file', {
        documentId: 'd9',
        typeName: 'Contract',
        createdAt: '2026-11-20T09:00:00.000Z',
      }),
    );
    await fill(/invoice number/i, 'A-17');
    await attach(new File(['abc'], 'a.pdf'));

    await save();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This file is already in a Contract document');
    expect(alert.querySelector('a')?.getAttribute('href')).toBe('/documents');
    expect(put).not.toHaveBeenCalled();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('says the form changed when a newer version was published meanwhile', async () => {
    const { api } = await setup();
    api.create.mockRejectedValue(conflict('form-changed'));
    await fill(/invoice number/i, 'A-17');

    await save();

    expect((await screen.findByRole('alert')).textContent).toContain('This form changed');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('puts the problems the API finds on their fields', async () => {
    const { api } = await setup();
    api.create.mockRejectedValue(
      new HttpErrorResponse({
        status: 400,
        error: { errors: [{ errorCode: 'invalid', message: 'x', field: number.key }] },
      }),
    );
    await fill(/invoice number/i, 'A-17');

    await save();

    expect(await screen.findByText(/this value is not valid/i)).toBeTruthy();
  });

  it('offers the items of a custom list in a list field and sends the picked item id', async () => {
    const LIST_ID = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d';
    const ITEM_ID = 'a1111111-1111-4111-8111-111111111111';
    const supplier = { ...newField('list', new Set(), 'Supplier'), settings: { listId: LIST_ID } };
    const { api } = await setup({
      ...loaded,
      form: {
        ...loaded.form,
        definition: {
          ...loaded.form.definition,
          tabs: [{ id: 't_a', label: 'General', fields: [number, supplier] }],
        },
      },
      lists: { [LIST_ID]: [{ id: ITEM_ID, name: 'Acme', code: null }] },
    });

    await fill(/invoice number/i, 'A-1');
    await fireEvent.click(screen.getByRole('combobox', { name: /supplier/i }));
    await fireEvent.click(await screen.findByRole('option', { name: 'Acme' }));
    await save();

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({ values: { [number.key!]: 'A-1', [supplier.key!]: ITEM_ID } }),
      ),
    );
  });

  describe('file fields', () => {
    const contract: FormField = {
      ...newField('file', new Set(), 'Contract'),
      settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 3 },
    };
    const withFile = (required: boolean): NewDocumentForm => ({
      ...loaded,
      form: {
        ...loaded.form,
        definition: {
          ...loaded.form.definition,
          tabs: [{ id: 't_a', label: 'General', fields: [number, { ...contract, required }] }],
        },
      },
    });
    const pick = (file: File) =>
      fireEvent.change(screen.getByLabelText('Contract'), { target: { files: [file] } });
    const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });

    it('draws the field and no longer says it is not available', async () => {
      await setup(withFile(false));

      expect(screen.getByLabelText('Contract')).toBeTruthy();
      expect(screen.queryByText('Not available yet')).toBeNull();
    });

    it('saves nothing while a required file field has no file, and says so', async () => {
      const { api } = await setup(withFile(true));
      await fill(/invoice number/i, 'A-1');

      await save();

      expect(api.create).not.toHaveBeenCalled();
      expect(await screen.findByText('Add at least one file')).toBeTruthy();
    });

    it('saves the document first, then announces, uploads and confirms each file with the new document id', async () => {
      const { api, put, attachments, router } = await setup(withFile(true));
      await fill(/invoice number/i, 'A-1');
      await pick(pdf('c.pdf'));

      await save();

      await waitFor(() => expect(attachments.confirm).toHaveBeenCalledWith('d1', 'att-c.pdf'));
      expect(api.create.mock.calls[0]![0]).toMatchObject({ values: { [number.key!]: 'A-1' } });
      expect(attachments.announce).toHaveBeenCalledWith('d1', {
        fieldKey: contract.key,
        name: 'c.pdf',
        contentType: 'application/pdf',
        size: 1,
      });
      expect(put.mock.calls[0]![0]).toBe('https://att/c.pdf');
      await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
    });

    it('keeps the document and says some files could not be uploaded when an upload fails', async () => {
      const { put, snack, router } = await setup(withFile(false));
      put.mockResolvedValue(500);
      await fill(/invoice number/i, 'A-1');
      await pick(pdf('c.pdf'));

      await save();

      await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
      expect(snack.open).toHaveBeenCalledWith(
        'Document saved, but some files could not be uploaded',
        undefined,
        expect.anything(),
      );
    });
  });
});
