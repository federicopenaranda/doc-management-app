import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { newField } from '../document-types/form-designer/form-rules';
import type { FormField } from '../document-types/form-designer/form.model';
import { AttachmentsApi } from '../attachments/attachments-api';
import { DocumentEditPage } from './document-edit-page';
import { DocumentEntryApi } from './document-entry-api';
import { PUT_FILE } from './put-file';
import type { EditDocumentForm } from './document.model';

const number: FormField = { ...newField('text', new Set(), 'Invoice number'), required: true };
const note: FormField = newField('text', new Set(), 'Note');
const loaded: EditDocumentForm = {
  document: {
    id: 'd1',
    typeName: 'Invoice',
    formVersion: 1,
    values: { [number.key!]: 'A-1', [note.key!]: 'old' },
  },
  definition: {
    schemaVersion: 1,
    tabs: [{ id: 't_a', label: 'General', fields: [number, note] }],
    conditions: [],
  },
  users: [],
  lists: {},
  attachments: [],
};

async function setup(editForm: () => Promise<EditDocumentForm> = async () => loaded) {
  const api = {
    editForm: vi.fn(editForm),
    update: vi.fn<(id: string, values: Record<string, unknown>) => Promise<void>>(
      async () => undefined,
    ),
  };
  const calls: string[] = [];
  api.update.mockImplementation(async () => void calls.push('update'));
  const attachments = {
    announce: vi.fn(async (_d: string, input: { name: string }) => {
      calls.push(`announce ${input.name}`);
      return { id: `att-${input.name}`, upload: { url: `https://att/${input.name}`, headers: {} } };
    }),
    confirm: vi.fn(async (_d: string, id: string) => void calls.push(`confirm ${id}`)),
    remove: vi.fn(async (_d: string, id: string) => void calls.push(`remove ${id}`)),
    viewUrl: vi.fn(async () => 'https://read'),
  };
  const put = vi.fn(async (url: string) => {
    calls.push(`put ${url}`);
    return 200;
  });
  const snack = { open: vi.fn() };
  await render(DocumentEditPage, {
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: 'd1' }) } },
      },
      { provide: DocumentEntryApi, useValue: api },
      { provide: AttachmentsApi, useValue: attachments },
      { provide: PUT_FILE, useValue: put },
      { provide: MatSnackBar, useValue: snack },
    ],
  });
  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
  return { api, snack, router, attachments, put, calls };
}

const field = (label: RegExp) => screen.findByRole('textbox', { name: label });

describe('DocumentEditPage', () => {
  it('shows the type in the heading and the saved values in the form of the document', async () => {
    await setup();

    expect(await screen.findByRole('heading', { name: 'Edit Invoice' })).toBeTruthy();
    expect(((await field(/invoice number/i)) as HTMLInputElement).value).toBe('A-1');
    expect(((await field(/note/i)) as HTMLInputElement).value).toBe('old');
  });

  it('has no file picker: the original file is not edited here', async () => {
    await setup();

    await field(/invoice number/i);
    expect(screen.queryByLabelText(/digital document/i)).toBeNull();
  });

  it('saves the values, nothing else, then goes back to the documents with a message', async () => {
    const { api, snack, router } = await setup();

    await fireEvent.input(await field(/note/i), { target: { value: 'new' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('d1', {
        [number.key!]: 'A-1',
        [note.key!]: 'new',
      }),
    );
    await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
    expect(snack.open).toHaveBeenCalledWith('Document saved', undefined, expect.anything());
  });

  it('does not send anything while a required field is empty', async () => {
    const { api } = await setup();

    await fireEvent.input(await field(/invoice number/i), { target: { value: '' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(api.update).not.toHaveBeenCalled();
    expect(await screen.findByText(/required/i)).toBeTruthy();
  });

  it('shows the error on the field the API refuses', async () => {
    const { api } = await setup();
    api.update.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { errors: [{ errorCode: 'invalid', message: 'x', field: note.key }] },
      }),
    );

    await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.update).toHaveBeenCalled());
    expect(((await field(/note/i)) as HTMLInputElement).getAttribute('aria-invalid')).toBe('true');
  });

  it('says it could not save on any other failure, and stays on the page', async () => {
    const { api, router } = await setup();
    api.update.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));

    await fireEvent.click(await screen.findByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Could not save the document. Try again.')).toBeTruthy();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it('says the document was not found on a 404', async () => {
    await setup(async () => {
      throw new HttpErrorResponse({ status: 404 });
    });

    expect(await screen.findByText('Document not found')).toBeTruthy();
  });

  it('offers to try again when the load fails', async () => {
    const { api } = await setup(async () => {
      throw new HttpErrorResponse({ status: 500 });
    });
    api.editForm.mockResolvedValueOnce(loaded);

    await fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('heading', { name: 'Edit Invoice' })).toBeTruthy();
  });

  describe('file fields', () => {
    const contract: FormField = {
      ...newField('file', new Set(), 'Contract'),
      settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 3 },
    };
    const withFile = (required: boolean): EditDocumentForm => ({
      ...loaded,
      definition: {
        ...loaded.definition,
        tabs: [{ id: 't_a', label: 'General', fields: [number, { ...contract, required }] }],
      },
      attachments: [
        { id: 'old1', fieldKey: contract.key!, name: 'old.pdf', sizeBytes: 100, confirmed: true },
      ],
    });
    const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });

    it('lists the saved files of the field and opens one with its signed link', async () => {
      const { attachments } = await setup(async () => withFile(false));
      vi.spyOn(window, 'open').mockReturnValue(null);

      await fireEvent.click(await screen.findByRole('button', { name: 'View old.pdf' }));

      await waitFor(() => expect(attachments.viewUrl).toHaveBeenCalledWith('d1', 'old1'));
    });

    it('saves the values, then adds the new files, then removes the removed ones (in that order)', async () => {
      const { calls, router } = await setup(async () => withFile(true));
      await fireEvent.click(await screen.findByRole('button', { name: 'Remove old.pdf' }));
      await fireEvent.change(screen.getByLabelText('Contract'), {
        target: { files: [pdf('new.pdf')] },
      });

      await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
      expect(calls).toEqual([
        'update',
        'announce new.pdf',
        'put https://att/new.pdf',
        'confirm att-new.pdf',
        'remove old1',
      ]);
    });

    it('does not save when a required field is left with no file', async () => {
      const { api } = await setup(async () => withFile(true));
      await fireEvent.click(await screen.findByRole('button', { name: 'Remove old.pdf' }));

      await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      expect(api.update).not.toHaveBeenCalled();
      expect(await screen.findByText('Add at least one file')).toBeTruthy();
    });

    it('keeps the saved values and says some files could not be uploaded when one fails', async () => {
      const { put, snack, router } = await setup(async () => withFile(false));
      put.mockResolvedValue(500);
      await fireEvent.change(await screen.findByLabelText('Contract'), {
        target: { files: [pdf('new.pdf')] },
      });

      await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      await waitFor(() => expect(router.navigateByUrl).toHaveBeenCalledWith('/documents'));
      expect(snack.open).toHaveBeenCalledWith(
        'Document saved, but some files could not be uploaded',
        undefined,
        expect.anything(),
      );
    });
  });
});
