import { buildFillForm, fillFormPatch, fillFormValues } from './fill-form';
import { newField } from './form-rules';
import type { FieldType, FormDefinition, FormField } from './form.model';

const field = (type: FieldType, over: Partial<FormField> = {}): FormField => ({
  ...newField(type, new Set(), `A ${type}`),
  ...over,
});
const form = (...fields: FormField[]): FormDefinition => ({
  schemaVersion: 1,
  tabs: [{ id: 't_1', label: 'General', fields }],
  conditions: [],
});

describe('buildFillForm', () => {
  it('has one control per fillable field, keyed by key, starting at the default; none for headings or file fields', () => {
    const text = field('text', { default: 'hello' });
    const def = form(text, field('heading'), field('file'));

    const group = buildFillForm(def);

    expect(Object.keys(group.controls)).toEqual([text.key]);
    expect(group.value[text.key!]).toBe('hello');
  });

  it('fails a required field left empty and passes it once filled', () => {
    const text = field('text', { required: true });
    const group = buildFillForm(form(text));
    const control = group.controls[text.key!]!;

    expect(control.hasError('required')).toBe(true);
    control.setValue('x');
    expect(control.valid).toBe(true);
  });

  it('a required Yes/No starts empty and fails, and passes with No', () => {
    const yes = field('boolean', { required: true });
    const group = buildFillForm(form(yes));
    const control = group.controls[yes.key!]!;

    expect(control.value).toBeNull();
    expect(control.hasError('required')).toBe(true);
    control.setValue(false);
    expect(control.valid).toBe(true);
  });

  it('marks a value that breaks the field rules as invalid', () => {
    const text = field('text', { settings: { minLength: null, maxLength: 3 } });
    const group = buildFillForm(form(text));
    const control = group.controls[text.key!]!;

    control.setValue('abcd');
    expect(control.hasError('invalid')).toBe(true);
  });
});

describe('fillFormValues', () => {
  it('turns number inputs into numbers and drops empty values', () => {
    const count = field('integer');
    const note = field('text');
    const def = form(count, note);
    const group = buildFillForm(def);
    group.setValue({ [count.key!]: '12', [note.key!]: '' });

    expect(fillFormValues(def, group)).toEqual({ [count.key!]: 12 });
  });

  it('sends a date and time as UTC ISO with Z, and a date range as from/to, an empty range as nothing', () => {
    const when = field('datetime');
    const range = field('daterange');
    const empty = field('daterange');
    const def = form(when, range, empty);
    const group = buildFillForm(def);
    group.patchValue({
      [when.key!]: '2026-12-01T10:30',
      [range.key!]: { from: new Date(2026, 0, 1), to: new Date(2026, 0, 31) },
    });

    expect(fillFormValues(def, group)).toEqual({
      [when.key!]: new Date('2026-12-01T10:30').toISOString(),
      [range.key!]: { from: '2026-01-01', to: '2026-01-31' },
    });
  });

  it('sends a picked date as YYYY-MM-DD of the day picked, whatever the time zone', () => {
    const day = field('date');
    const def = form(day);
    const group = buildFillForm(def);
    group.patchValue({ [day.key!]: new Date(2026, 11, 1, 23, 59) });

    expect(fillFormValues(def, group)).toEqual({ [day.key!]: '2026-12-01' });
  });

  it('keeps No for a Yes/No and the chosen options of checkboxes', () => {
    const yes = field('boolean');
    const boxes = field('checkboxes', {
      settings: {
        options: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
        minSelected: null,
        maxSelected: null,
      },
    });
    const def = form(yes, boxes);
    const group = buildFillForm(def);
    group.setValue({ [yes.key!]: false, [boxes.key!]: ['b'] });

    expect(fillFormValues(def, group)).toEqual({ [yes.key!]: false, [boxes.key!]: ['b'] });
  });
});

describe('fillFormPatch', () => {
  it('fills each control from the stored values, ignores unknown keys and leaves the form pristine', () => {
    const text = field('text');
    const note = field('text', { key: 'note' });
    const def = form(text, note);
    const group = buildFillForm(def);

    fillFormPatch(def, group, { [text.key!]: 'hello', zzz: 'x' });

    expect(group.value[text.key!]).toBe('hello');
    expect(group.value[note.key!]).toBeNull();
    expect(group.pristine).toBe(true);
  });

  it('shows a stored date-time in the local input format and sends it back unchanged', () => {
    const when = field('datetime');
    const def = form(when);
    const group = buildFillForm(def);
    // The format the form sends when it creates a document.
    const iso = '2026-12-01T10:30:00.000Z';

    fillFormPatch(def, group, { [when.key!]: iso });

    expect(group.value[when.key!]).toMatch(/^2026-12-01T\d\d:30$/);
    expect(fillFormValues(def, group)).toEqual({ [when.key!]: iso });
  });

  it('shows a stored date and a default date as the picker needs them and sends them back unchanged', () => {
    const day = field('date');
    const set = field('date', { key: 'set_day', default: '2026-02-03' });
    const def = form(day, set);
    const group = buildFillForm(def);
    expect(group.value[set.key!]).toEqual(new Date(2026, 1, 3));

    fillFormPatch(def, group, { [day.key!]: '2026-12-01' });

    expect(group.value[day.key!]).toEqual(new Date(2026, 11, 1));
    expect(fillFormValues(def, group)).toEqual({
      [day.key!]: '2026-12-01',
      [set.key!]: '2026-02-03',
    });
  });

  it('fills a date range and a multiple choice', () => {
    const range = field('daterange');
    const many = field('checkboxes', {
      settings: { options: [{ value: 'a', label: 'A' }], minSelected: null, maxSelected: null },
    });
    const def = form(range, many);
    const group = buildFillForm(def);

    fillFormPatch(def, group, {
      [range.key!]: { from: '2026-01-01', to: '2026-01-31' },
      [many.key!]: ['a'],
    });

    expect(fillFormValues(def, group)).toEqual({
      [range.key!]: { from: '2026-01-01', to: '2026-01-31' },
      [many.key!]: ['a'],
    });
  });
});
