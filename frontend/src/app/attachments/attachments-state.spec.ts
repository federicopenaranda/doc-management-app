import { newField } from '../document-types/form-designer/form-rules';
import type { FormDefinition, FormField } from '../document-types/form-designer/form.model';
import type { Attachment } from './attachment.model';
import { AttachmentsState, fileProblem, missingRequiredFiles } from './attachments-state';

const MB = 1024 * 1024;
const contract: FormField = {
  ...newField('file', new Set(), 'Contract'),
  settings: { accept: ['pdf'], maxSizeMb: 1, maxFiles: 2 },
};
const key = contract.key!;
const att = (id: string, over: Partial<Attachment> = {}): Attachment => ({
  id,
  fieldKey: key,
  name: `${id}.pdf`,
  sizeBytes: 100,
  confirmed: true,
  ...over,
});
const file = (name = 'x.pdf', type = 'application/pdf', size = 10) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('AttachmentsState', () => {
  it('lists the existing files of a field, without the removed ones', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1'), att('a2'), att('a3', { fieldKey: 'other' })]);

    state.remove('a1');

    expect(state.activeOf(key).map((a) => a.id)).toEqual(['a2']);
  });

  it('adds and takes back picked files, and counts existing plus picked', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1')]);
    const one = file('one.pdf');
    const two = file('two.pdf');

    state.add(key, [one, two]);
    expect(state.addedOf(key)).toEqual([one, two]);
    expect(state.count(key)).toBe(3);
    state.unadd(key, one);

    expect(state.addedOf(key)).toEqual([two]);
    expect(state.count(key)).toBe(2);
  });

  it('knows whether anything was changed', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1')]);
    expect(state.hasChanges()).toBe(false);

    state.add(key, [file()]);
    expect(state.hasChanges()).toBe(true);
  });

  it('counts a removal as a change', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1')]);

    state.remove('a1');

    expect(state.hasChanges()).toBe(true);
  });
});

describe('missingRequiredFiles', () => {
  const def = (field: FormField): FormDefinition => ({
    schemaVersion: 1,
    tabs: [{ id: 't', label: 'General', fields: [field] }],
    conditions: [],
  });

  it('names the required file fields that have no file', () => {
    const state = new AttachmentsState();

    expect(missingRequiredFiles(def({ ...contract, required: true }), state)).toEqual([
      { ...contract, required: true },
    ]);
  });

  it('is empty when a file exists, was picked, or the field is optional', () => {
    const required = { ...contract, required: true };
    const withExisting = new AttachmentsState();
    withExisting.existing.set([att('a1')]);
    const withPicked = new AttachmentsState();
    withPicked.add(key, [file()]);

    expect(missingRequiredFiles(def(required), withExisting)).toEqual([]);
    expect(missingRequiredFiles(def(required), withPicked)).toEqual([]);
    expect(missingRequiredFiles(def(contract), new AttachmentsState())).toEqual([]);
  });

  it('asks again when the only existing file was removed', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1')]);
    state.remove('a1');

    expect(missingRequiredFiles(def({ ...contract, required: true }), state)).toHaveLength(1);
  });
});

describe('fileProblem', () => {
  it.each([
    ['a kind the field does not accept', file('p.png', 'image/png'), 'invalid-type'],
    ['a file over the size of the field', file('big.pdf', 'application/pdf', MB + 1), 'too-large'],
    ['a file exactly at the size', file('ok.pdf', 'application/pdf', MB), null],
    ['an accepted file', file(), null],
  ])('%s', (_name, f, expected) => {
    expect(fileProblem(contract, new AttachmentsState(), f)).toBe(expected);
  });

  it('refuses one more file when the field is full (existing and picked count)', () => {
    const state = new AttachmentsState();
    state.existing.set([att('a1')]);
    state.add(key, [file('b.pdf')]);

    expect(fileProblem(contract, state, file('c.pdf'))).toBe('too-many');
  });

  it.each([
    ['any', 'application/zip', true],
    ['image', 'image/jpeg', true],
    ['word', 'application/msword', true],
    ['excel', 'application/vnd.ms-excel', true],
    ['word', 'application/pdf', false],
  ])('accept %s with %s: %s', (kind, type, ok) => {
    const field = { ...contract, settings: { accept: [kind], maxSizeMb: 5, maxFiles: 5 } };

    expect(fileProblem(field, new AttachmentsState(), file('f', type))).toBe(
      ok ? null : 'invalid-type',
    );
  });
});
