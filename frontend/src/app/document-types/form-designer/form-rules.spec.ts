import {
  cleanValues,
  isMissing,
  keyFromLabel,
  newField,
  publishProblems,
  valueIsValid,
  valueProblems,
} from './form-rules';
import type { FieldType, FormDefinition, FormField } from './form.model';

// Copied from backend/src/document-types/forms/form-definition.spec.ts: keep both lists equal.
const SETTINGS: Record<FieldType, Record<string, unknown>> = {
  boolean: {},
  integer: { min: null, max: null },
  decimal: { min: null, max: null, decimals: 2 },
  money: { currency: 'USD', min: null, max: null },
  text: { minLength: null, maxLength: 255 },
  textarea: { minLength: null, maxLength: 2000 },
  email: {},
  url: {},
  phone: {},
  date: { min: null, max: null },
  time: { min: null, max: null },
  datetime: { min: null, max: null },
  daterange: { min: null, max: null },
  select: { options: [{ value: 'a', label: 'A' }] },
  radio: { options: [{ value: 'a', label: 'A' }] },
  multiselect: {
    options: [{ value: 'a', label: 'A' }],
    minSelected: null,
    maxSelected: null,
  },
  checkboxes: {
    options: [{ value: 'a', label: 'A' }],
    minSelected: null,
    maxSelected: null,
  },
  file: { accept: ['any'], maxSizeMb: 10, maxFiles: 1 },
  heading: { text: 'Section' },
  country: {},
  timezone: {},
  language: {},
  currency: {},
  user: {},
  rating: { max: 5 },
  list: { listId: null },
};
const LIST_ID = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d';

let n = 0;
function field(type: FieldType, over: Partial<FormField> = {}): FormField {
  n += 1;
  const heading = type === 'heading';
  return {
    id: `f_${n}`,
    key: heading ? null : `field_${n}`,
    type,
    label: heading ? '' : `Field ${n}`,
    helpText: null,
    required: false,
    default: null,
    applyToCreated: false,
    ...over,
    settings: { ...SETTINGS[type], ...over.settings },
  };
}

const form = (...fields: FormField[]): FormDefinition => ({
  schemaVersion: 1,
  tabs: [{ id: 't_1', label: 'General', fields }],
  conditions: [],
});

const codes = (def: FormDefinition) => publishProblems(def).map((p) => p.code);

describe('publishProblems', () => {
  it('finds nothing in a valid form', () => {
    expect(codes(form(field('text'), field('heading'), field('select', { default: 'a' })))).toEqual(
      [],
    );
  });

  // [name, field, expected code]
  it.each([
    ['an empty label', field('text', { label: '  ' }), 'label-empty'],
    ['an empty heading', field('heading', { settings: { text: '' } }), 'label-empty'],
    ['a select with no options', field('select', { settings: { options: [] } }), 'no-options'],
    [
      'an option with no label',
      field('radio', { settings: { options: [{ value: 'a', label: '' }] } }),
      'label-empty',
    ],
    [
      'two options with the same label',
      field('checkboxes', {
        settings: {
          options: [
            { value: 'a', label: 'Yes' },
            { value: 'b', label: 'yes' },
          ],
        },
      }),
      'duplicate-option',
    ],
    ['money with no currency', field('money', { settings: { currency: null } }), 'no-currency'],
    [
      'money with a half-typed currency',
      field('money', { settings: { currency: 'BO' } }),
      'no-currency',
    ],
    ['a whole-number default with decimals', field('integer', { default: 1.5 }), 'bad-default'],
    ['min above max', field('integer', { settings: { min: 5, max: 3 } }), 'min-max'],
    [
      'min length above max length',
      field('text', { settings: { minLength: 10, maxLength: 5 } }),
      'min-max',
    ],
    [
      'an earliest date after the latest',
      field('date', { settings: { min: '2026-12-01', max: '2026-01-01' } }),
      'min-max',
    ],
    [
      'an integer default above max',
      field('integer', { default: 5, settings: { max: 3 } }),
      'bad-default',
    ],
    [
      'a decimal default with too many decimals',
      field('decimal', { default: 1.234, settings: { decimals: 2 } }),
      'bad-default',
    ],
    ['a money default with 3 decimals', field('money', { default: 1.005 }), 'bad-default'],
    [
      'a text default longer than max',
      field('text', { default: 'abcdef', settings: { maxLength: 3 } }),
      'bad-default',
    ],
    ['a bad email default', field('email', { default: 'ana@' }), 'bad-default'],
    ['a non-http url default', field('url', { default: 'ftp://x.org' }), 'bad-default'],
    ['a phone default with letters', field('phone', { default: '555-ABCD' }), 'bad-default'],
    ['a phone default with too few digits', field('phone', { default: '(+1) 2' }), 'bad-default'],
    ['an impossible date default', field('date', { default: '2026-02-30' }), 'bad-default'],
    ['an unknown country default', field('country', { default: 'ZZZ' }), 'bad-default'],
    ['a lowercase country default', field('country', { default: 'bo' }), 'bad-default'],
    ['an unknown timezone default', field('timezone', { default: 'Mars/Base' }), 'bad-default'],
    ['an unknown language default', field('language', { default: 'xx' }), 'bad-default'],
    ['an unknown currency default', field('currency', { default: 'XXQ' }), 'bad-default'],
    ['a rating default above max', field('rating', { default: 6 }), 'bad-default'],
    ['a rating default of zero', field('rating', { default: 0 }), 'bad-default'],
    ['a fractional rating default', field('rating', { default: 3.5 }), 'bad-default'],
    ['a list field with no list chosen', field('list'), 'no-list'],
    ['a time default out of range', field('time', { default: '24:00' }), 'bad-default'],
    [
      'a datetime default without Z',
      field('datetime', { default: '2026-11-30T10:00' }),
      'bad-default',
    ],
    [
      'a date range default from after to',
      field('daterange', { default: { from: '2026-02-01', to: '2026-01-01' } }),
      'bad-default',
    ],
    ['a select default not in its options', field('select', { default: 'zz' }), 'bad-default'],
    [
      'a multiselect default with more items than allowed',
      field('multiselect', {
        default: ['a', 'b'],
        settings: {
          options: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
          maxSelected: 1,
        },
      }),
      'bad-default',
    ],
  ])('blocks %s', (_name, f, code) => {
    expect(codes(form(f))).toContain(code);
    expect(publishProblems(form(f)).find((p) => p.code === code)?.fieldId).toBe(f.id);
  });

  it('accepts valid defaults of every kind', () => {
    const ok = [
      field('boolean', { default: true }),
      field('integer', { default: 3, settings: { min: 0, max: 3 } }),
      field('decimal', { default: 1.25 }),
      field('money', { default: 10.5 }),
      field('email', { default: 'ana@example.com' }),
      field('url', { default: 'https://example.com/a' }),
      field('phone', { default: '+591 (2) 123-4567' }),
      field('date', { default: '2026-11-30' }),
      field('time', { default: '23:59' }),
      field('datetime', { default: '2026-11-30T14:05:00Z' }),
      field('daterange', { default: { from: '2026-01-01', to: '2026-01-01' } }),
      field('checkboxes', { default: ['a'] }),
      field('country', { default: 'BO' }),
      field('timezone', { default: 'America/La_Paz' }),
      field('language', { default: 'es' }),
      field('currency', { default: 'BOB' }),
      field('rating', { default: 5 }),
      field('user'),
      field('list', { settings: { listId: LIST_ID } }),
    ];

    expect(codes(form(...ok))).toEqual([]);
  });

  it('blocks a tab with no label and a form with only headings', () => {
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [{ id: 't_x', label: ' ', fields: [field('heading')] }],
      conditions: [],
    };

    expect(codes(def)).toEqual(expect.arrayContaining(['tab-label-empty', 'no-fields']));
  });

  it('blocks two fields with the same key, even in different tabs', () => {
    const def: FormDefinition = {
      schemaVersion: 1,
      tabs: [
        { id: 't_a', label: 'A', fields: [field('text', { key: 'same' })] },
        { id: 't_b', label: 'B', fields: [field('text', { key: 'same' })] },
      ],
      conditions: [],
    };

    expect(codes(def)).toContain('duplicate-key');
  });
});

describe('valueIsValid', () => {
  it('rejects a value of the wrong kind', () => {
    expect(valueIsValid(field('integer'), 1.5)).toBe(false);
    expect(valueIsValid(field('boolean'), 'yes')).toBe(false);
    expect(valueIsValid(field('country'), ['BO'])).toBe(false);
    expect(valueIsValid(field('list'), 'acme')).toBe(false);
    expect(valueIsValid(field('list'), LIST_ID)).toBe(true);
    expect(valueIsValid(field('user'), 'ana')).toBe(false);
    expect(valueIsValid(field('user'), '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d')).toBe(true);
    expect(valueIsValid(field('rating', { settings: { max: 3 } }), 4)).toBe(false);
    expect(valueIsValid(field('rating', { settings: { max: 3 } }), 3)).toBe(true);
  });
});

describe('keyFromLabel', () => {
  it('makes lowercase ASCII with underscores, without accents', () => {
    expect(keyFromLabel('Número de factura', new Set())).toBe('numero_de_factura');
  });

  it('starts with a letter and has a fallback for a label with no letters', () => {
    expect(keyFromLabel('1st copy', new Set())).toBe('f_1st_copy');
    expect(keyFromLabel('¿?', new Set())).toBe('field');
  });

  it('adds a numeric suffix when the key is taken', () => {
    expect(keyFromLabel('Paid', new Set(['paid', 'paid_2']))).toBe('paid_3');
  });
});

describe('newField', () => {
  it('makes a field with its type defaults and a key from the label', () => {
    const f = newField('select', new Set(), 'Status');

    expect(f).toMatchObject({
      key: 'status',
      type: 'select',
      label: 'Status',
      required: false,
      default: null,
    });
    expect(f.settings['options']).toEqual([{ value: 'option_1', label: 'Option 1' }]);
    expect(publishProblems(form(f))).toEqual([]);
  });

  it('makes a heading with no key, its text in the settings', () => {
    const h = newField('heading', new Set(), 'Details');

    expect(h).toMatchObject({ key: null, label: '', settings: { text: 'Details' } });
  });

  it('gives every new field a different id', () => {
    expect(newField('text', new Set(), 'A').id).not.toBe(newField('text', new Set(), 'A').id);
  });
});

// ---- Filling in: the same cases are in both specs (backend form-definition.spec.ts, frontend form-rules.spec.ts). ----

describe('isMissing', () => {
  it.each([[null], [undefined], [''], ['  '], [[]]])('%j is missing', (v) => {
    expect(isMissing(v)).toBe(true);
  });

  it.each([[false], [0], ['a'], [['x']], [{ from: '2026-01-01' }]])('%j is a value', (v) => {
    expect(isMissing(v)).toBe(false);
  });
});

describe('valueProblems', () => {
  it('a required text left empty is required', () => {
    const f = field('text', { required: true });

    expect(valueProblems(form(f), { [f.key!]: '' })).toEqual([
      { fieldKey: f.key, code: 'required' },
    ]);
  });

  it('a required boolean answered No is fine', () => {
    const f = field('boolean', { required: true });

    expect(valueProblems(form(f), { [f.key!]: false })).toEqual([]);
  });

  it('a required multiselect with nothing chosen is required', () => {
    const f = field('multiselect', { required: true });

    expect(valueProblems(form(f), { [f.key!]: [] })).toEqual([
      { fieldKey: f.key, code: 'required' },
    ]);
  });

  it('a date range with only one end is invalid', () => {
    const f = field('daterange');

    expect(valueProblems(form(f), { [f.key!]: { from: '2026-01-02' } })).toEqual([
      { fieldKey: f.key, code: 'invalid' },
    ]);
  });

  it('a text over its max length and an unknown option are invalid', () => {
    const t = field('text', { settings: { maxLength: 3 } });
    const s = field('select');

    expect(valueProblems(form(t, s), { [t.key!]: 'abcd', [s.key!]: 'zz' })).toEqual([
      { fieldKey: t.key, code: 'invalid' },
      { fieldKey: s.key, code: 'invalid' },
    ]);
  });

  it('a key the form does not have is unknown', () => {
    expect(valueProblems(form(field('text')), { old_key: 'x' })).toEqual([
      { fieldKey: 'old_key', code: 'unknown-key' },
    ]);
  });

  it('a value for a file field is not fillable', () => {
    const f = field('file');

    expect(valueProblems(form(f), { [f.key!]: 'x' })).toEqual([
      { fieldKey: f.key, code: 'not-fillable' },
    ]);
  });

  it('a required file field left empty does not block saving', () => {
    expect(valueProblems(form(field('file', { required: true })), {})).toEqual([]);
  });
});

describe('cleanValues', () => {
  it('drops missing values and keeps false', () => {
    const a = field('text');
    const b = field('multiselect');
    const c = field('boolean');
    const d = field('select');

    expect(
      cleanValues(form(a, b, c, d), {
        [a.key!]: '',
        [b.key!]: [],
        [c.key!]: false,
        [d.key!]: null,
      }),
    ).toEqual({ [c.key!]: false });
  });
});
