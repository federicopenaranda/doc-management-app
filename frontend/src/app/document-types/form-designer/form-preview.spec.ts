import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen } from '@testing-library/angular';
import { FormDesignerStore } from './form-designer.store';
import { FormPreview } from './form-preview';
import { FormsApi } from './forms-api';
import type { FormField, FormState } from './form.model';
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

async function setup() {
  const state: FormState = {
    draft: {
      id: 'r1',
      version: null,
      status: 'draft',
      definition: {
        schemaVersion: 1,
        tabs: [
          { id: 't_a', label: 'General', fields: [invoice, section, status] },
          { id: 't_b', label: 'Amounts', fields: [newField('money', new Set(), 'Total')] },
        ],
        conditions: [],
      },
      updatedAt: '2026-11-30T12:00:00.000Z',
      updatedByName: 'Ana',
      publishedAt: null,
      publishedByName: null,
    },
    published: null,
    usedKeys: [],
  };
  await render(FormPreview, {
    providers: [
      FormDesignerStore,
      { provide: FormsApi, useValue: { get: vi.fn(async () => state) } },
    ],
  });
  await TestBed.inject(FormDesignerStore).load('type-1');
  await screen.findByRole('region', { name: /preview/i });
}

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
});
