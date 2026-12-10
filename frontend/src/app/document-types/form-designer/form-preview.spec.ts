import { fireEvent, render, screen } from '@testing-library/angular';
import type { FormGroup } from '@angular/forms';
import { AttachmentsApi } from '../../attachments/attachments-api';
import { AttachmentsState } from '../../attachments/attachments-state';
import { buildFillForm } from './fill-form';
import { FormPreview } from './form-preview';
import type { FormDefinition, FormField } from './form.model';
import { newField } from './form-rules';

const invoice: FormField = {
  ...newField('text', new Set(), 'Invoice number'),
  required: true,
  helpText: 'As printed on the invoice',
};
const status: FormField = {
  ...newField('radio', new Set(), 'Status'),
  settings: {
    options: [
      { value: 'open', label: 'Open' },
      { value: 'paid', label: 'Paid' },
    ],
  },
};
const section: FormField = { ...newField('heading', new Set(), 'Payment') };

const definition: FormDefinition = {
  schemaVersion: 1,
  tabs: [
    { id: 't_a', label: 'General', fields: [invoice, section, status] },
    {
      id: 't_b',
      label: 'Amounts',
      fields: [newField('money', new Set(), 'Total'), newField('file', new Set(), 'Scans')],
    },
  ],
  conditions: [],
};

async function setup(form: FormGroup | null = null) {
  await render(FormPreview, { inputs: { definition, form } });
  await screen.findByRole('region', { name: /preview/i });
}

// Opening a select of hundreds of countries is slow on a busy machine; the default 5 s timed out now and then.
vi.setConfig({ testTimeout: 15_000 });

describe('FormPreview', () => {
  it('shows the fields as someone filling in the form would, disabled, with the required mark', async () => {
    await setup();

    const input = screen.getByRole('textbox', { name: /invoice number/i }) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    // Material draws the required asterisk from the input's `required` (with CSS, so it is not in the text).
    expect(input.required).toBe(true);
    expect(screen.getByRole('heading', { name: 'Payment' })).toBeTruthy();
    expect(screen.getAllByRole('radio').length).toBe(2);
  });

  it('draws date fields with the Material calendar', async () => {
    const dates: FormDefinition = {
      ...definition,
      tabs: [
        {
          id: 't',
          label: 'T',
          fields: [
            newField('date', new Set(), 'Issued'),
            newField('daterange', new Set(), 'Period'),
          ],
        },
      ],
    };
    await render(FormPreview, { inputs: { definition: dates, form: buildFillForm(dates) } });

    // One calendar button for the date and one for each end of the range.
    expect((await screen.findAllByRole('button', { name: /open calendar/i })).length).toBe(3);
  });

  it('shows the help text behind a help icon', async () => {
    await setup();

    expect(screen.getByRole('button', { name: /help: as printed on the invoice/i })).toBeTruthy();
  });

  it('switches tabs', async () => {
    await setup();

    await fireEvent.click(screen.getByRole('tab', { name: 'Amounts' }));

    expect(screen.getByRole('spinbutton', { name: /total/i })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: /invoice number/i })).toBeNull();
  });

  it('shows a designed file field as not available yet', async () => {
    await setup();

    await fireEvent.click(screen.getByRole('tab', { name: 'Amounts' }));

    expect(screen.getByText(/not available yet/i)).toBeTruthy();
  });

  it('draws a predefined list as a select with the list as options and stores the code', async () => {
    const country = newField('country', new Set(), 'Country of issue');
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [{ id: 't_a', label: 'General', fields: [country] }],
      conditions: [],
    };
    const form = buildFillForm(def);
    await render(FormPreview, { inputs: { definition: def, form } });

    await fireEvent.click(await screen.findByRole('combobox', { name: /country of issue/i }));
    await fireEvent.click(await screen.findByRole('option', { name: 'Bolivia' }));

    expect(form.value[country.key!]).toBe('BO');
  });

  it('draws a rating as stars: picking one stores it, picking it again clears it', async () => {
    const rating = newField('rating', new Set(), 'Quality');
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [{ id: 't_a', label: 'General', fields: [rating] }],
      conditions: [],
    };
    const form = buildFillForm(def);
    await render(FormPreview, { inputs: { definition: def, form } });

    expect(screen.getAllByRole('radio').length).toBe(5);
    await fireEvent.click(screen.getByRole('radio', { name: /^3 of 5$/ }));
    expect(form.value[rating.key!]).toBe(3);
    await fireEvent.click(screen.getByRole('radio', { name: /^3 of 5$/ }));
    expect(form.value[rating.key!]).toBeNull();
  });

  it('offers the given users in a user field and stores the id', async () => {
    const reviewer = newField('user', new Set(), 'Reviewer');
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [{ id: 't_a', label: 'General', fields: [reviewer] }],
      conditions: [],
    };
    const form = buildFillForm(def);
    await render(FormPreview, {
      inputs: { definition: def, form, users: [{ id: 'u-1', name: 'Ana Pérez' }] },
    });

    await fireEvent.click(await screen.findByRole('combobox', { name: /reviewer/i }));
    await fireEvent.click(await screen.findByRole('option', { name: 'Ana Pérez' }));

    expect(form.value[reviewer.key!]).toBe('u-1');
  });

  describe('a file field', () => {
    const files: FormField = {
      ...newField('file', new Set(), 'Contract'),
      settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 2 },
    };
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [{ id: 't_a', label: 'General', fields: [files] }],
      conditions: [],
    };

    it('is not available in the designer preview (no attachments)', async () => {
      await render(FormPreview, { inputs: { definition: def } });

      expect(await screen.findByText('Not available yet')).toBeTruthy();
    });

    it('draws the attachment field when it is given the attachments', async () => {
      await render(FormPreview, {
        inputs: { definition: def, form: buildFillForm(def), attachments: new AttachmentsState() },
        providers: [{ provide: AttachmentsApi, useValue: {} }],
      });

      expect(await screen.findByLabelText('Contract')).toBeTruthy();
      expect(screen.queryByText('Not available yet')).toBeNull();
    });
  });

  describe('a list field', () => {
    const LIST_ID = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d';
    const supplier = {
      ...newField('list', new Set(), 'Supplier'),
      settings: { listId: LIST_ID },
    };
    const def = (required: boolean): FormDefinition => ({
      schemaVersion: 1,
      tabs: [{ id: 't_a', label: 'General', fields: [{ ...supplier, required }] }],
      conditions: [],
    });

    it('offers the active items of its list, with their codes, and stores the item id', async () => {
      const form = buildFillForm(def(false));
      await render(FormPreview, {
        inputs: {
          definition: def(false),
          form,
          lists: {
            [LIST_ID]: [
              { id: 'i-1', name: 'Acme', code: 'A-1' },
              { id: 'i-2', name: 'Beta', code: null },
            ],
          },
        },
      });

      await fireEvent.click(await screen.findByRole('combobox', { name: /supplier/i }));
      expect(await screen.findByRole('option', { name: 'Beta' })).toBeTruthy();
      await fireEvent.click(await screen.findByRole('option', { name: 'Acme (A-1)' }));

      expect(form.value[supplier.key!]).toBe('i-1');
    });

    it('renders an empty select, with no error, when the list has no items', async () => {
      const form = buildFillForm(def(false));
      await render(FormPreview, {
        inputs: { definition: def(false), form, lists: { [LIST_ID]: [] } },
      });

      await fireEvent.click(await screen.findByRole('combobox', { name: /supplier/i }));

      expect(screen.queryAllByRole('option')).toEqual([]);
    });

    it('asks for a value when it is required and the list has nothing to pick', async () => {
      const form = buildFillForm(def(true));
      form.markAllAsTouched();
      await render(FormPreview, { inputs: { definition: def(true), form } });

      expect(await screen.findByText(/this field is required/i)).toBeTruthy();
    });
  });

  describe('filling in (with a form)', () => {
    it('enables the inputs and writes what is typed into the form, by key', async () => {
      const form = buildFillForm(definition);
      await setup(form);

      const input = screen.getByRole('textbox', { name: /invoice number/i }) as HTMLInputElement;
      expect(input.disabled).toBe(false);
      await fireEvent.input(input, { target: { value: 'A-17' } });

      expect(form.value[invoice.key!]).toBe('A-17');
    });

    it('marks a tab holding a touched field with a problem', async () => {
      const form = buildFillForm(definition);
      form.markAllAsTouched();
      await setup(form);

      expect(
        screen.getByRole('tab', { name: /general/i }).querySelector('[aria-label="Has errors"]'),
      ).toBeTruthy();
      expect(
        screen.getByRole('tab', { name: 'Amounts' }).querySelector('[aria-label="Has errors"]'),
      ).toBeNull();
      expect(screen.getByText(/this field is required/i)).toBeTruthy();
    });
  });
});
