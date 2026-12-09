// The frontend copy of the backend rules (backend/src/document-types/forms/form-definition.ts), so the designer can mark each
// problem on its field. The backend has the final word. Keep both in step: the specs of both sides share the same cases.
import type {
  FieldType,
  FormDefinition,
  FormField,
  FormProblem,
  FormProblemCode,
  ValueProblem,
} from './form.model';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

// ---- Values: whether a value obeys a field's rules (used for defaults now, for filled-in documents later). ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-(). ]{6,20}$/;

type Settings = Record<string, unknown>;
const num = (s: Settings, k: string) => (typeof s[k] === 'number' ? (s[k] as number) : null);
const str = (s: Settings, k: string) => (typeof s[k] === 'string' ? (s[k] as string) : null);

const within = (value: number, s: Settings, minKey = 'min', maxKey = 'max') => {
  const min = num(s, minKey);
  const max = num(s, maxKey);
  return (min === null || value >= min) && (max === null || value <= max);
};
const withinText = (value: string, s: Settings) => {
  const min = str(s, 'min');
  const max = str(s, 'max');
  return (min === null || value >= min) && (max === null || value <= max);
};
const decimalsOf = (n: number) => (String(n).split('.')[1] ?? '').length;
const validDate = (v: string) =>
  DATE.test(v) &&
  !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) &&
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);
const validUrl = (v: string) => {
  try {
    return ['http:', 'https:'].includes(new URL(v).protocol);
  } catch {
    return false;
  }
};
const optionValues = (s: Settings) =>
  Array.isArray(s['options']) ? (s['options'] as { value: string }[]).map((o) => o.value) : [];

// The same checks as the backend: codes are validated against the runtime's own CLDR/ICU data.
const known = (type: 'region' | 'language', code: string) =>
  new Intl.DisplayNames('en', { type, fallback: 'none' }).of(code) !== undefined;
const validTimezone = (v: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: v });
    return true;
  } catch {
    return false;
  }
};

/** True when a (non-null) value obeys the field's type and settings. */
export function valueIsValid(field: FormField, value: unknown): boolean {
  const s = field.settings;
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean';
    case 'integer':
      return Number.isInteger(value) && within(value as number, s);
    case 'decimal':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        decimalsOf(value) <= (num(s, 'decimals') ?? 2) &&
        within(value, s)
      );
    case 'money':
      return (
        typeof value === 'number' &&
        Number.isFinite(value) &&
        decimalsOf(value) <= 2 &&
        within(value, s)
      );
    case 'text':
    case 'textarea':
      return (
        typeof value === 'string' &&
        value.length >= (num(s, 'minLength') ?? 0) &&
        value.length <= (num(s, 'maxLength') ?? Infinity)
      );
    case 'email':
      return typeof value === 'string' && EMAIL.test(value);
    case 'url':
      return typeof value === 'string' && validUrl(value);
    case 'phone':
      return (
        typeof value === 'string' && PHONE.test(value) && (value.match(/\d/g) ?? []).length >= 6
      );
    case 'date':
      return typeof value === 'string' && validDate(value) && withinText(value, s);
    case 'time':
      return typeof value === 'string' && TIME.test(value) && withinText(value, s);
    case 'datetime':
      return (
        typeof value === 'string' &&
        DATETIME.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        (str(s, 'min') === null || Date.parse(value) >= Date.parse(str(s, 'min')!)) &&
        (str(s, 'max') === null || Date.parse(value) <= Date.parse(str(s, 'max')!))
      );
    case 'daterange': {
      const { from, to } = (value ?? {}) as { from?: unknown; to?: unknown };
      return (
        typeof from === 'string' &&
        typeof to === 'string' &&
        validDate(from) &&
        validDate(to) &&
        from <= to &&
        withinText(from, s) &&
        withinText(to, s)
      );
    }
    case 'select':
    case 'radio':
      return typeof value === 'string' && optionValues(s).includes(value);
    case 'multiselect':
    case 'checkboxes': {
      if (!Array.isArray(value)) return false;
      const known = optionValues(s);
      return (
        value.every((v) => typeof v === 'string' && known.includes(v)) &&
        new Set(value).size === value.length &&
        within(value.length, s, 'minSelected', 'maxSelected')
      );
    }
    case 'country':
      return typeof value === 'string' && /^[A-Z]{2}$/.test(value) && known('region', value);
    case 'language':
      return typeof value === 'string' && /^[a-z]{2}$/.test(value) && known('language', value);
    case 'timezone':
      return typeof value === 'string' && validTimezone(value);
    case 'currency':
      return typeof value === 'string' && Intl.supportedValuesOf('currency').includes(value);
    case 'user':
    case 'list':
      return typeof value === 'string' && UUID.test(value);
    case 'rating':
      return Number.isInteger(value) && within(value as number, { min: 1, max: num(s, 'max') });
    default:
      return false;
  }
}

// ---- Publish problems. ----

const SELECT_LIKE = new Set(['select', 'radio', 'multiselect', 'checkboxes']);
const RANGES: [string, string][] = [
  ['min', 'max'],
  ['minLength', 'maxLength'],
  ['minSelected', 'maxSelected'],
];

const problem = (
  code: FormProblemCode,
  message: string,
  at: { tabId?: string; fieldId?: string },
): FormProblem => ({
  ...at,
  code,
  message,
});

function fieldProblems(field: FormField): FormProblem[] {
  const at = { fieldId: field.id };
  const out: FormProblem[] = [];
  const s = field.settings;
  if (field.type === 'heading') {
    if (!str(s, 'text')?.trim()) out.push(problem('label-empty', 'The heading has no text', at));
    return out;
  }
  if (!field.label.trim()) out.push(problem('label-empty', 'The field has no label', at));
  if (SELECT_LIKE.has(field.type)) {
    const opts = (s['options'] ?? []) as { value: string; label: string }[];
    if (opts.length === 0) out.push(problem('no-options', 'The field has no options', at));
    if (opts.some((o) => !o.label.trim()))
      out.push(problem('label-empty', 'An option has no label', at));
    const labels = opts.map((o) => o.label.trim().toLowerCase());
    if (
      new Set(opts.map((o) => o.value)).size !== opts.length ||
      new Set(labels).size !== labels.length
    ) {
      out.push(problem('duplicate-option', 'Two options are the same', at));
    }
  }
  if (field.type === 'list' && str(s, 'listId') === null)
    out.push(problem('no-list', 'The field has no list', at));
  if (field.type === 'money' && !/^[A-Z]{3}$/.test(str(s, 'currency') ?? ''))
    out.push(problem('no-currency', 'The field has no currency', at));
  for (const [lo, hi] of RANGES) {
    const a = s[lo];
    const b = s[hi];
    if (
      a !== null &&
      a !== undefined &&
      b !== null &&
      b !== undefined &&
      (a as number | string) > (b as number | string)
    ) {
      out.push(problem('min-max', `${lo} is greater than ${hi}`, at));
    }
  }
  if (field.default !== null && !valueIsValid(field, field.default)) {
    out.push(problem('bad-default', 'The default value breaks the field rules', at));
  }
  return out;
}

/** Everything that blocks Publish. A valid form returns []. */
export function publishProblems(def: FormDefinition): FormProblem[] {
  const out: FormProblem[] = [];
  const fields = def.tabs.flatMap((t) => t.fields);
  for (const tab of def.tabs) {
    if (!tab.label.trim())
      out.push(problem('tab-label-empty', 'A tab has no label', { tabId: tab.id }));
  }
  if (!fields.some((f) => f.type !== 'heading')) {
    out.push(problem('no-fields', 'The form has no fields', {}));
  }
  const seen = new Set<string>();
  for (const field of fields) {
    if (field.key !== null) {
      if (seen.has(field.key)) {
        out.push(
          problem('duplicate-key', `Two fields use the key ${field.key}`, {
            fieldId: field.id,
          }),
        );
      }
      seen.add(field.key);
    }
    out.push(...fieldProblems(field));
  }
  return out;
}

// ---- Making new things. ----

/** A key or option value made from a label: lowercase ASCII and `_`, starting with a letter, `_2`, `_3`… when taken. */
export function keyFromLabel(label: string, taken: ReadonlySet<string>): string {
  let base = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50);
  if (!base) base = 'field';
  if (!/^[a-z]/.test(base)) base = `f_${base}`;
  let key = base;
  for (let i = 2; taken.has(key); i++) key = `${base}_${i}`;
  return key;
}

/** A random id for a tab or a field. */
export function newId(prefix: 't' | 'f'): string {
  return `${prefix}_${crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;
}

const DEFAULT_SETTINGS: Record<FieldType, () => Record<string, unknown>> = {
  boolean: () => ({}),
  integer: () => ({ min: null, max: null }),
  decimal: () => ({ min: null, max: null, decimals: 2 }),
  money: () => ({ currency: null, min: null, max: null }),
  text: () => ({ minLength: null, maxLength: 255 }),
  textarea: () => ({ minLength: null, maxLength: 2000 }),
  email: () => ({}),
  url: () => ({}),
  phone: () => ({}),
  date: () => ({ min: null, max: null }),
  time: () => ({ min: null, max: null }),
  datetime: () => ({ min: null, max: null }),
  daterange: () => ({ min: null, max: null }),
  select: () => ({ options: [{ value: 'option_1', label: 'Option 1' }] }),
  radio: () => ({ options: [{ value: 'option_1', label: 'Option 1' }] }),
  multiselect: () => ({
    options: [{ value: 'option_1', label: 'Option 1' }],
    minSelected: null,
    maxSelected: null,
  }),
  checkboxes: () => ({
    options: [{ value: 'option_1', label: 'Option 1' }],
    minSelected: null,
    maxSelected: null,
  }),
  file: () => ({ accept: ['any'], maxSizeMb: 10, maxFiles: 1 }),
  heading: () => ({ text: '' }),
  country: () => ({}),
  timezone: () => ({}),
  language: () => ({}),
  currency: () => ({}),
  user: () => ({}),
  rating: () => ({ max: 5 }),
  list: () => ({ listId: null }),
};

/** A new field of a type with the given label, its key made from the label avoiding `taken`. */
export function newField(
  type: FieldType,
  taken: ReadonlySet<string>,
  fieldLabel: string,
): FormField {
  const heading = type === 'heading';
  return {
    id: newId('f'),
    key: heading ? null : keyFromLabel(fieldLabel, taken),
    type,
    label: heading ? '' : fieldLabel,
    helpText: null,
    required: false,
    default: null,
    applyToCreated: false,
    settings: heading ? { text: fieldLabel } : DEFAULT_SETTINGS[type](),
  };
}

// ---- Filling in a document: the same rules are in the frontend's form-rules.ts. ----

/** Empty means missing: null, blank text and an empty list are "no value". */
export function isMissing(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (typeof value === 'string' && value.trim() === '') ||
    (Array.isArray(value) && value.length === 0)
  );
}

/** Headings hold no value, and file fields are not available for filling in yet. */
const fillable = (f: FormField) => f.type !== 'heading' && f.type !== 'file';

/** What stops these values being saved for this version of the form. */
export function valueProblems(
  def: FormDefinition,
  values: Record<string, unknown>,
): ValueProblem[] {
  const fields = def.tabs.flatMap((t) => t.fields);
  const problems: ValueProblem[] = [];
  for (const f of fields.filter(fillable)) {
    const value = values[f.key!];
    if (isMissing(value)) {
      if (f.required) problems.push({ fieldKey: f.key!, code: 'required' });
    } else if (!valueIsValid(f, value)) {
      problems.push({ fieldKey: f.key!, code: 'invalid' });
    }
  }
  for (const key of Object.keys(values)) {
    const f = fields.find((x) => x.key === key);
    if (!f) problems.push({ fieldKey: key, code: 'unknown-key' });
    else if (!fillable(f) && !isMissing(values[key]))
      problems.push({ fieldKey: key, code: 'not-fillable' });
  }
  return problems;
}

/** The values as they are stored: only fillable fields of this version, missing ones dropped. */
export function cleanValues(
  def: FormDefinition,
  values: Record<string, unknown>,
): Record<string, unknown> {
  const keys = new Set(def.tabs.flatMap((t) => t.fields.filter(fillable).map((f) => f.key)));
  return Object.fromEntries(
    Object.entries(values).filter(([k, v]) => keys.has(k) && !isMissing(v)),
  );
}
