import { fireEvent, render, screen, waitFor } from '@testing-library/angular';
import { newField } from '../document-types/form-designer/form-rules';
import type { FormField } from '../document-types/form-designer/form.model';
import { AttachmentField } from './attachment-field';
import { AttachmentsApi } from './attachments-api';
import { AttachmentsState } from './attachments-state';

const contract: FormField = {
  ...newField('file', new Set(), 'Contract'),
  settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 2 },
};
const key = contract.key!;
const existing = {
  id: 'a1',
  fieldKey: key,
  name: 'signed.pdf',
  sizeBytes: 2048,
  confirmed: true,
};
const pdf = (name: string) => new File(['x'], name, { type: 'application/pdf' });

async function setup(documentId: string | null = 'd1', field = contract) {
  const state = new AttachmentsState();
  state.existing.set([existing, { ...existing, id: 'a2', name: 'lost.pdf', confirmed: false }]);
  const api = { viewUrl: vi.fn(async () => 'https://read') };
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  await render(AttachmentField, {
    inputs: { field, state, documentId },
    providers: [{ provide: AttachmentsApi, useValue: api }],
  });
  return { state, api, open };
}

describe('AttachmentField', () => {
  afterEach(() => vi.restoreAllMocks());

  it('shows the label, what the field accepts and its limits', async () => {
    await setup();

    expect(screen.getByText('Contract')).toBeTruthy();
    expect(screen.getByText(/PDF/)).toBeTruthy();
    expect(screen.getByText(/1 MB/)).toBeTruthy();
    expect(screen.getByText(/2 files/i)).toBeTruthy();
  });

  it('lists the existing files, with a View for confirmed ones and "not received" for the others', async () => {
    await setup();

    expect(screen.getByText('signed.pdf')).toBeTruthy();
    expect(screen.getByText('2.0 KB')).toBeTruthy();
    expect(screen.getByText(/not received/i)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^view/i })).toHaveLength(1);
  });

  it('opens a file through its signed link', async () => {
    const { api, open } = await setup();

    await fireEvent.click(screen.getByRole('button', { name: 'View signed.pdf' }));

    await waitFor(() => expect(api.viewUrl).toHaveBeenCalledWith('d1', 'a1'));
    expect(open).toHaveBeenCalledWith('https://read', '_blank', 'noopener');
  });

  it('has no View while the document does not exist yet', async () => {
    await setup(null);

    expect(screen.queryByRole('button', { name: /^view/i })).toBeNull();
  });

  it('hides a removed existing file', async () => {
    const { state } = await setup();

    await fireEvent.click(screen.getByRole('button', { name: 'Remove signed.pdf' }));

    expect(state.activeOf(key).map((a) => a.id)).toEqual(['a2']);
    await waitFor(() => expect(screen.queryByText('signed.pdf')).toBeNull());
  });

  it('adds a picked file and lets it be taken back', async () => {
    const { state } = await setup(null, {
      ...contract,
      settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 5 },
    });
    const input = screen.getByLabelText('Contract') as HTMLInputElement;

    await fireEvent.change(input, { target: { files: [pdf('new.pdf')] } });

    expect(state.addedOf(key).map((f) => f.name)).toEqual(['new.pdf']);
    expect(await screen.findByText('new.pdf')).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Remove new.pdf' }));
    expect(state.addedOf(key)).toEqual([]);
  });

  it('refuses a file the field does not accept and says why', async () => {
    const { state } = await setup(null, {
      ...contract,
      settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 5 },
    });
    const input = screen.getByLabelText('Contract') as HTMLInputElement;

    await fireEvent.change(input, {
      target: { files: [new File(['x'], 'p.png', { type: 'image/png' })] },
    });

    expect(await screen.findByText(/p\.png.*not accepted/i)).toBeTruthy();
    expect(state.addedOf(key)).toEqual([]);
  });

  it('refuses a file when the field is full', async () => {
    const { state } = await setup(null);
    const input = screen.getByLabelText('Contract') as HTMLInputElement;

    await fireEvent.change(input, { target: { files: [pdf('c.pdf')] } });

    expect(await screen.findByText(/c\.pdf.*no more files/i)).toBeTruthy();
    expect(state.addedOf(key)).toEqual([]);
  });

  it('asks for at least one file when it is required, empty and the form was submitted', async () => {
    const state = new AttachmentsState();
    await render(AttachmentField, {
      inputs: { field: { ...contract, required: true }, state, documentId: null },
      providers: [{ provide: AttachmentsApi, useValue: {} }],
    });
    expect(screen.queryByText('Add at least one file')).toBeNull();

    state.submitted.set(true);

    expect(await screen.findByText('Add at least one file')).toBeTruthy();
  });
});
