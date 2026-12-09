import { TestBed } from '@angular/core/testing';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/angular';
import { CustomListsApi } from '../../custom-lists/custom-lists-api';
import type { CustomList } from '../../custom-lists/custom-list.model';
import { FieldSettings } from './field-settings';
import { FormDesignerStore, SAVE_DELAY } from './form-designer.store';
import { FormsApi } from './forms-api';
import type { Form, FormField, FormState } from './form.model';
import { newField } from './form-rules';

const invoice = { ...newField('text', new Set(), 'Invoice number'), id: 'f_inv' };
const suppliers: CustomList = {
  id: '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d',
  name: 'Suppliers',
  itemCount: 2,
  createdAt: '2026-12-09T12:00:00.000Z',
  updatedAt: '2026-12-09T12:00:00.000Z',
  createdByName: null,
  updatedByName: null,
};
const published: Form = {
  id: 'r1',
  version: 1,
  status: 'published',
  definition: {
    schemaVersion: 1,
    tabs: [{ id: 't_a', label: 'General', fields: [invoice] }],
    conditions: [],
  },
  updatedAt: '2026-11-30T10:00:00.000Z',
  updatedByName: 'Ana',
  publishedAt: '2026-11-30T10:00:01.000Z',
  publishedByName: 'Ana',
};

/** Renders the settings of one field: the published invoice field, or a new one of `type` added to the draft. */
async function setup(type?: FormField['type']) {
  const api = {
    get: vi.fn(async (): Promise<FormState> => ({
      draft: null,
      published,
      usedKeys: ['invoice_number'],
    })),
    saveDraft: vi.fn(async () => ({ ...published, status: 'draft' as const, version: null })),
    publish: vi.fn(),
  };
  await render(FieldSettings, {
    providers: [
      FormDesignerStore,
      { provide: FormsApi, useValue: api },
      { provide: CustomListsApi, useValue: { list: vi.fn(async () => [suppliers]) } },
      { provide: SAVE_DELAY, useValue: 60_000 },
    ],
    configureTestBed: () => undefined,
  });
  const store = TestBed.inject(FormDesignerStore);
  await store.load('type-1');
  if (type) store.addField(type, 'New field', 't_a');
  else store.select('f_inv');
  await screen.findByRole('region', { name: /field settings/i });
  return { store };
}

const field = (store: FormDesignerStore) => store.selectedField()!;
const input = (name: RegExp) => screen.getByRole('textbox', { name }) as HTMLInputElement;

// Opening a select of hundreds of countries is slow on a busy machine; the default 5 s timed out now and then.
vi.setConfig({ testTimeout: 15_000 });

describe('FieldSettings', () => {
  it('edits the label without changing the key, which is shown read-only', async () => {
    const { store } = await setup();

    await fireEvent.input(input(/^label/i), { target: { value: 'Invoice no.' } });

    expect(field(store)).toMatchObject({ label: 'Invoice no.', key: 'invoice_number' });
    expect(input(/^key/i).readOnly).toBe(true);
  });

  it('edits help text and required', async () => {
    const { store } = await setup();

    await fireEvent.input(input(/help text/i), { target: { value: 'As printed' } });
    await fireEvent.click(screen.getByRole('switch', { name: /required/i }));

    expect(field(store)).toMatchObject({ helpText: 'As printed', required: true });
  });

  it('sets the text lengths, and shows the problem when min is above max', async () => {
    const { store } = await setup();

    await fireEvent.input(screen.getByRole('spinbutton', { name: /min length/i }), {
      target: { value: '10' },
    });
    await fireEvent.input(screen.getByRole('spinbutton', { name: /max length/i }), {
      target: { value: '5' },
    });

    expect(field(store).settings).toMatchObject({ minLength: 10, maxLength: 5 });
    expect(screen.getByRole('region', { name: /field settings/i }).textContent).toContain(
      'The minimum is greater than the maximum',
    );
  });

  it('adds, renames and removes options; a renamed option keeps its value', async () => {
    const { store } = await setup('select');

    await fireEvent.click(screen.getByRole('button', { name: /add option/i }));
    const second = screen.getByRole('textbox', { name: 'Option 2' });
    await fireEvent.input(second, { target: { value: 'Paid' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Remove option Option 1' }));

    const options = field(store).settings['options'] as { value: string; label: string }[];
    expect(options.map((o) => o.label)).toEqual(['Paid']);
    // A new option gets a value no option ever had, so it can never take over a removed published option's value.
    expect(options[0].value).toMatch(/^opt_[a-z0-9]+$/);
  });

  it('shows "Apply to created records" only for a field added since the last publish', async () => {
    await setup();
    expect(screen.queryByRole('checkbox', { name: /apply to created records/i })).toBeNull();
    expect(screen.getByText(/documents filled in before keep this field/i)).toBeTruthy();
  });

  it('offers "Apply to created records" on a new field', async () => {
    const { store } = await setup('boolean');

    await fireEvent.click(screen.getByRole('checkbox', { name: /apply to created records/i }));

    expect(field(store).applyToCreated).toBe(true);
  });

  it('asks before removing a field', async () => {
    const { store } = await setup();

    await fireEvent.click(screen.getByRole('button', { name: /remove field/i }));
    const dialog = await screen.findByRole('dialog');
    await fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(store.definition().tabs[0].fields).toEqual([]));
  });

  it('edits a heading text, with no key, help, required or default', async () => {
    const { store } = await setup('heading');

    await fireEvent.input(input(/^text/i), { target: { value: 'Payment' } });

    expect(field(store).settings['text']).toBe('Payment');
    expect(screen.queryByRole('textbox', { name: /^key/i })).toBeNull();
    expect(screen.queryByRole('switch', { name: /required/i })).toBeNull();
  });

  it('keeps lengths within what the backend accepts', async () => {
    const { store } = await setup();

    await fireEvent.input(screen.getByRole('spinbutton', { name: /max length/i }), {
      target: { value: '5000' },
    });
    await fireEvent.input(screen.getByRole('spinbutton', { name: /min length/i }), {
      target: { value: '-3' },
    });

    expect(field(store).settings).toMatchObject({ maxLength: 1000, minLength: 0 });
  });

  it('sets a money currency in capitals', async () => {
    const { store } = await setup('money');

    await fireEvent.input(input(/currency/i), { target: { value: 'bob' } });

    expect(field(store).settings['currency']).toBe('BOB');
  });

  it('sets a number default, and clears it when emptied', async () => {
    const { store } = await setup('integer');
    const defaultInput = screen.getByRole('spinbutton', { name: /default/i });

    await fireEvent.input(defaultInput, { target: { value: '7' } });
    expect(field(store).default).toBe(7);
    await fireEvent.input(defaultInput, { target: { value: '' } });
    expect(field(store).default).toBeNull();
  });

  it('sets a default from a predefined list, with no options to design', async () => {
    const { store } = await setup('country');

    expect(screen.queryByRole('button', { name: /add option/i })).toBeNull();
    await fireEvent.click(screen.getByRole('combobox', { name: /default value/i }));
    await fireEvent.click(await screen.findByRole('option', { name: 'Bolivia' }));

    expect(field(store).default).toBe('BO');
  });

  it('sets how many stars a rating has, within 2 and 10', async () => {
    const { store } = await setup('rating');
    const stars = screen.getByRole('spinbutton', { name: /stars/i });

    await fireEvent.input(stars, { target: { value: '7' } });
    expect(field(store).settings['max']).toBe(7);
    await fireEvent.input(stars, { target: { value: '99' } });
    expect(field(store).settings['max']).toBe(10);
  });

  it('has no default value for a user field', async () => {
    await setup('user');

    expect(screen.queryByRole('combobox', { name: /default/i })).toBeNull();
  });

  it("chooses which custom list a list field uses, from the client's lists, with no default value", async () => {
    const { store } = await setup('list');

    expect(screen.queryByRole('combobox', { name: /default/i })).toBeNull();
    await fireEvent.click(await screen.findByRole('combobox', { name: /^custom field/i }));
    await fireEvent.click(await screen.findByRole('option', { name: 'Suppliers' }));

    expect(field(store).settings['listId']).toBe(suppliers.id);
    expect(store.problems().map((p) => p.code)).not.toContain('no-list');
  });

  it('shows the no-list problem until a list is chosen', async () => {
    await setup('list');

    expect(await screen.findByText('Choose a list')).toBeTruthy();
  });
});
