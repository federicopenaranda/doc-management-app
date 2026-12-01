import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { FormDesignerStore, SAVE_DELAY } from './form-designer.store';
import { FormsApi } from './forms-api';
import type { Form, FormState } from './form.model';
import { newField } from './form-rules';

const DELAY = 800;
const invoice = { ...newField('text', new Set(), 'Invoice number'), id: 'f_inv' };
const published: Form = {
  id: 'r1',
  version: 2,
  status: 'published',
  definition: {
    schemaVersion: 1,
    tabs: [
      { id: 't_a', label: 'General', fields: [invoice] },
      { id: 't_b', label: 'Amounts', fields: [] },
    ],
    conditions: [],
  },
  updatedAt: '2026-11-30T10:00:00.000Z',
  updatedByName: 'Ana',
  publishedAt: '2026-11-30T10:00:01.000Z',
  publishedByName: 'Ana',
};

const conflict = () =>
  new HttpErrorResponse({
    status: 409,
    error: { errors: [{ errorCode: 'changed-elsewhere', message: 'x' }] },
  });

async function setup(state: Partial<FormState> = {}) {
  let n = 0;
  const api = {
    get: vi.fn(async (): Promise<FormState> => ({
      draft: null,
      published: null,
      usedKeys: [],
      ...state,
    })),
    saveDraft: vi.fn<FormsApi['saveDraft']>(async (_t, definition) => ({
      ...published,
      status: 'draft' as const,
      version: null,
      definition,
      updatedAt: `2026-11-30T12:00:0${++n}.000Z`,
    })),
    publish: vi.fn(async () => ({ ...published, version: 3 })),
  };
  TestBed.configureTestingModule({
    providers: [
      FormDesignerStore,
      { provide: FormsApi, useValue: api },
      { provide: SAVE_DELAY, useValue: DELAY },
    ],
  });
  const store = TestBed.inject(FormDesignerStore);
  await store.load('type-1');
  return { store, api };
}

describe('FormDesignerStore loading', () => {
  it('starts a type with no form with one tab "General" and nothing to save', async () => {
    const { store, api } = await setup();

    expect(store.state()).toBe('ready');
    expect(store.definition().tabs.map((t) => t.label)).toEqual(['General']);
    expect(store.currentTabId()).toBe(store.definition().tabs[0].id);
    expect(api.saveDraft).not.toHaveBeenCalled();
  });

  it('starts from the published version when there is no draft', async () => {
    const { store } = await setup({ published });

    expect(store.definition().tabs.map((t) => t.id)).toEqual(['t_a', 't_b']);
    expect(store.publishedVersion()).toBe(2);
    expect(store.hasDraft()).toBe(false);
  });

  it('shows not-found for a type that does not exist', async () => {
    const { store, api } = await setup();
    api.get.mockRejectedValue(new HttpErrorResponse({ status: 404 }));

    await store.load('nope');

    expect(store.state()).toBe('not-found');
  });
});

describe('FormDesignerStore editing', () => {
  it('adds a field at the end of a tab and selects it; keys avoid used and present keys', async () => {
    const { store } = await setup({ published, usedKeys: ['invoice_number', 'paid'] });

    const added = store.addField('boolean', 'Paid', 't_b');

    expect(added.key).toBe('paid_2');
    expect(store.definition().tabs[1].fields.map((f) => f.id)).toEqual([added.id]);
    expect(store.selectedFieldId()).toBe(added.id);
  });

  it('adds a field at a given position', async () => {
    const { store } = await setup({ published });

    const added = store.addField('text', 'Reference', 't_a', 0);

    expect(store.definition().tabs[0].fields.map((f) => f.id)).toEqual([added.id, 'f_inv']);
  });

  it('moves a field to another tab keeping the same field (id, key, settings)', async () => {
    const { store } = await setup({ published });

    store.moveField('f_inv', 't_b', 0);

    expect(store.definition().tabs[0].fields).toEqual([]);
    expect(store.definition().tabs[1].fields[0]).toEqual(invoice);
  });

  it('keeps the key when the label changes', async () => {
    const { store } = await setup({ published });

    store.updateField('f_inv', { label: 'Invoice no.' });

    expect(store.definition().tabs[0].fields[0]).toMatchObject({
      label: 'Invoice no.',
      key: 'invoice_number',
    });
  });

  it('removes a field and clears the selection', async () => {
    const { store } = await setup({ published });
    store.select('f_inv');

    store.removeField('f_inv');

    expect(store.definition().tabs[0].fields).toEqual([]);
    expect(store.selectedFieldId()).toBeNull();
  });

  it('adds, renames, reorders and removes tabs, but never the last one', async () => {
    const { store } = await setup();

    const second = store.addTab('Second');
    store.renameTab(second, 'Amounts');
    store.moveTab(1, 0);
    expect(store.definition().tabs.map((t) => t.label)).toEqual(['Amounts', 'General']);

    store.removeTab(second);
    expect(store.definition().tabs.map((t) => t.label)).toEqual(['General']);
    expect(store.removeTab(store.definition().tabs[0].id)).toBe(false);
    expect(store.definition().tabs).toHaveLength(1);
  });

  it('marks fields that are not in the last published version as new', async () => {
    const { store } = await setup({ published });

    const added = store.addField('text', 'Notes', 't_a');

    expect(store.isNew('f_inv')).toBe(false);
    expect(store.isNew(added.id)).toBe(true);
  });

  it('lists the problems of the draft', async () => {
    const { store } = await setup({ published });

    store.updateField('f_inv', { label: '' });

    expect(store.problems().map((p) => p.code)).toEqual(['label-empty']);
  });
});

describe('FormDesignerStore autosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('saves once, a moment after the last of several quick changes, with the time of the version it edits', async () => {
    const { store, api } = await setup({ published });

    store.updateField('f_inv', { label: 'A' });
    store.updateField('f_inv', { label: 'B' });
    expect(store.saveState()).toBe('unsaved');
    await vi.advanceTimersByTimeAsync(DELAY);

    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.saveDraft.mock.calls[0][2]).toBe(published.updatedAt);
    expect(store.saveState()).toBe('saved');
    expect(store.hasDraft()).toBe(true);
  });

  it('saves exactly once more when something changes during a save, with the new base time', async () => {
    const { store, api } = await setup({ published });
    let release!: () => void;
    api.saveDraft.mockImplementationOnce(
      (_t, definition) =>
        new Promise((resolve) => {
          release = () =>
            resolve({
              ...published,
              status: 'draft',
              version: null,
              definition,
              updatedAt: '2026-11-30T12:30:00.000Z',
            });
        }),
    );

    store.updateField('f_inv', { label: 'A' });
    await vi.advanceTimersByTimeAsync(DELAY);
    store.updateField('f_inv', { label: 'B' });
    store.updateField('f_inv', { label: 'C' });
    await vi.advanceTimersByTimeAsync(DELAY);
    release();
    await vi.advanceTimersByTimeAsync(DELAY);

    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    expect(api.saveDraft.mock.calls[1][1].tabs[0].fields[0].label).toBe('C');
    expect(api.saveDraft.mock.calls[1][2]).toBe('2026-11-30T12:30:00.000Z');
  });

  it('stops saving after a "changed elsewhere" conflict', async () => {
    const { store, api } = await setup({ published });
    api.saveDraft.mockRejectedValueOnce(conflict());

    store.updateField('f_inv', { label: 'A' });
    await vi.advanceTimersByTimeAsync(DELAY);
    store.updateField('f_inv', { label: 'B' });
    await vi.advanceTimersByTimeAsync(DELAY * 10);

    expect(store.saveState()).toBe('conflict');
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
  });

  it('retries after another error', async () => {
    const { store, api } = await setup({ published });
    api.saveDraft.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    store.updateField('f_inv', { label: 'A' });
    await vi.advanceTimersByTimeAsync(DELAY);
    expect(store.saveState()).toBe('error');
    await vi.advanceTimersByTimeAsync(5000);

    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    expect(store.saveState()).toBe('saved');
  });

  it('publish() saves pending changes first, then publishes', async () => {
    const { store, api } = await setup({ published });
    store.updateField('f_inv', { label: 'Invoice no.' });

    const result = await store.publish();

    expect(result).toBe('ok');
    expect(api.saveDraft).toHaveBeenCalledTimes(1);
    expect(api.publish).toHaveBeenCalledWith('type-1');
    expect(store.publishedVersion()).toBe(3);
    expect(store.hasDraft()).toBe(false);
  });

  it('stops retrying when the backend refuses the change itself (400), and says so', async () => {
    const { store, api } = await setup({ published });
    api.saveDraft.mockRejectedValueOnce(new HttpErrorResponse({ status: 400 }));

    store.updateField('f_inv', { label: 'A' });
    await vi.advanceTimersByTimeAsync(DELAY);
    await vi.advanceTimersByTimeAsync(30_000);

    expect(store.saveState()).toBe('invalid');
    expect(api.saveDraft).toHaveBeenCalledTimes(1);

    store.updateField('f_inv', { label: 'B' });
    await vi.advanceTimersByTimeAsync(DELAY);
    expect(api.saveDraft).toHaveBeenCalledTimes(2);
    expect(store.saveState()).toBe('saved');
  });
});
