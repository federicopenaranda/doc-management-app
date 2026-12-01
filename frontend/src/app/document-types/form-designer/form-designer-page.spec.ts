import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { DocumentTypesApi } from '../document-types-api';
import { FormDesignerPage } from './form-designer-page';
import { SAVE_DELAY } from './form-designer.store';
import { FormsApi } from './forms-api';
import type { Form, FormState } from './form.model';
import { newField } from './form-rules';

const invoice = { ...newField('text', new Set(), 'Invoice number'), id: 'f_inv' };
const paid = { ...newField('boolean', new Set(['invoice_number']), 'Paid'), id: 'f_paid' };
const published: Form = {
  id: 'r1',
  version: 2,
  status: 'published',
  definition: {
    schemaVersion: 1,
    tabs: [
      { id: 't_a', label: 'General', fields: [invoice, paid] },
      { id: 't_b', label: 'Amounts', fields: [] },
    ],
    conditions: [],
  },
  updatedAt: '2026-11-30T10:00:00.000Z',
  updatedByName: 'Ana',
  publishedAt: '2026-11-30T10:00:01.000Z',
  publishedByName: 'Ana',
};

async function setup(state: Partial<FormState> = {}) {
  const forms = {
    get: vi.fn(async (): Promise<FormState> => ({
      draft: null,
      published: null,
      usedKeys: [],
      ...state,
    })),
    saveDraft: vi.fn<FormsApi['saveDraft']>(async (_t, definition) => ({
      ...published,
      status: 'draft',
      version: null,
      definition,
      updatedAt: '2026-11-30T12:00:00.000Z',
    })),
    publish: vi.fn(async () => ({ ...published, version: 3 })),
  };
  const types = {
    get: vi.fn(async () => ({
      id: 'type-1',
      name: 'Invoice',
      documentType: 'record',
      enabled: true,
    })),
  };
  await render(FormDesignerPage, {
    providers: [
      provideRouter([]),
      { provide: FormsApi, useValue: forms },
      { provide: DocumentTypesApi, useValue: types },
      { provide: SAVE_DELAY, useValue: 0 },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { paramMap: convertToParamMap({ id: 'type-1' }) } },
      },
    ],
  });
  await screen.findByRole('heading', { name: /invoice/i });
  return { forms };
}

const canvas = () => screen.getByRole('region', { name: /form canvas/i });
const fieldCards = () =>
  within(canvas())
    .queryAllByTestId('field-card')
    .map((c) => c.textContent ?? '');

describe('FormDesignerPage', () => {
  it('shows the type name and that nothing is published yet, with one tab and no fields', async () => {
    await setup();

    expect(screen.getByText('No version published yet')).toBeTruthy();
    expect(within(canvas()).getByRole('tab', { name: 'General' })).toBeTruthy();
    expect(within(canvas()).getByText('Drop a field here')).toBeTruthy();
  });

  it('starts from the published version and says so', async () => {
    await setup({ published });

    expect(screen.getByText('Published v2')).toBeTruthy();
    // Nothing changed since that version: nothing to publish.
    expect((screen.getByRole('button', { name: /^publish$/i }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(fieldCards()[0]).toContain('Invoice number');
    expect(fieldCards()[1]).toContain('Paid');
  });

  it('adds a field when a field panel entry is clicked (keyboard path), and autosaves', async () => {
    const { forms } = await setup();
    const panel = screen.getByRole('region', { name: /fields/i });

    await fireEvent.click(within(panel).getByRole('button', { name: /^add text$/i }));

    expect(fieldCards()).toHaveLength(1);
    expect(fieldCards()[0]).toContain('Text');
    expect(screen.getByRole('region', { name: /field settings/i })).toBeTruthy();
    await waitFor(() => expect(forms.saveDraft).toHaveBeenCalled());
    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('moves a field down with its button', async () => {
    await setup({ published });

    await fireEvent.click(screen.getByRole('button', { name: 'Move Invoice number down' }));

    expect(fieldCards()[0]).toContain('Paid');
    expect(fieldCards()[1]).toContain('Invoice number');
  });

  it('switches tabs', async () => {
    await setup({ published });

    await fireEvent.click(within(canvas()).getByRole('tab', { name: 'Amounts' }));

    expect(fieldCards()).toEqual([]);
  });

  it('disables Publish while there are problems and says how many', async () => {
    await setup();

    const publish = screen.getByRole('button', { name: /publish/i }) as HTMLButtonElement;
    expect(publish.disabled).toBe(true);
    expect(screen.getByText('1 problem to fix')).toBeTruthy();
  });

  it('offers a reload when the form was changed elsewhere', async () => {
    const { forms } = await setup();
    forms.saveDraft.mockRejectedValue(
      new HttpErrorResponse({
        status: 409,
        error: { errors: [{ errorCode: 'changed-elsewhere', message: 'x' }] },
      }),
    );

    await fireEvent.click(screen.getByRole('button', { name: /^add text$/i }));

    expect(await screen.findByText(/changed elsewhere/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('collapses and opens the field panel', async () => {
    await setup();

    await fireEvent.click(screen.getByRole('button', { name: 'Hide fields' }));
    expect(screen.queryByRole('button', { name: /^add text$/i })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show fields' }));
    expect(screen.getByRole('button', { name: /^add text$/i })).toBeTruthy();
  });

  it('publishes after a confirmation that lists the removed fields, then says which version it made', async () => {
    const draft: Form = {
      ...published,
      status: 'draft',
      version: null,
      definition: {
        ...published.definition,
        tabs: [{ id: 't_a', label: 'General', fields: [paid] }, published.definition.tabs[1]],
      },
      updatedAt: '2026-11-30T11:00:00.000Z',
    };
    const { forms } = await setup({ draft, published });

    await fireEvent.click(screen.getByRole('button', { name: /^publish$/i }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Invoice number');
    await fireEvent.click(within(dialog).getByRole('button', { name: /^publish$/i }));

    await waitFor(() => expect(forms.publish).toHaveBeenCalledWith('type-1'));
    expect(await screen.findByText('Published as v3')).toBeTruthy();
  });

  it('shows the preview instead of the canvas', async () => {
    await setup({ published });

    await fireEvent.click(screen.getByRole('button', { name: /preview/i }));

    expect(screen.queryByRole('region', { name: /form canvas/i })).toBeNull();
    expect(screen.getByRole('region', { name: /preview/i })).toBeTruthy();
  });
});
