import { z } from 'zod';
import {
  FILE_KINDS,
  type FormDefinition,
  type FormField,
  type FormProblem,
  type FormProblemCode,
  type ValueProblem,
} from './form.model.js';

// ---- Structure: what a draft must look like to be saved at all (it may still be incomplete). ----

const MAX_TABS = 20;
const MAX_FIELDS = 200;
const MAX_OPTIONS = 200;

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const KEY = /^[a-z][a-z0-9_]{0,62}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z$/;

const label = z.string().max(255);
const bound = z.number().finite().nullish();
const count = (max: number) => z.number().int().min(0).max(max).nullish();
const matching = (pattern: RegExp) => z.string().regex(pattern).nullish();
const options = z
  .array(z.strictObject({ value: z.string().regex(KEY), label }))
  .max(MAX_OPTIONS);

const common = {
  id: z.string().regex(ID),
  key: z.string().regex(KEY),
  label,
  helpText: z.string().max(1000).nullable(),
  required: z.boolean(),
  applyToCreated: z.boolean(),
};

const valueField = <T extends string, S extends z.ZodType, D extends z.ZodType>(
  type: T,
  settings: S,
  defaultValue: D,
) =>
  z.strictObject({
    ...common,
    type: z.literal(type),
    settings,
    default: defaultValue.nullable(),
  });

const noSettings = z.strictObject({});
const numberBounds = z.strictObject({ min: bound, max: bound });
const lengths = (max: number) =>
  z.strictObject({
    minLength: count(max),
    maxLength: z.number().int().min(1).max(max),
  });
const dateBounds = (pattern: RegExp) =>
  z.strictObject({ min: matching(pattern), max: matching(pattern) });
const choice = z.strictObject({ options });
const multiChoice = z.strictObject({
  options,
  minSelected: count(MAX_OPTIONS),
  maxSelected: count(MAX_OPTIONS),
});

const fieldSchema = z.discriminatedUnion('type', [
  valueField('boolean', noSettings, z.boolean()),
  // A decimal default is kept in a draft; Publish reports it (bad-default).
  valueField('integer', numberBounds, z.number().finite()),
  valueField(
    'decimal',
    z.strictObject({
      min: bound,
      max: bound,
      decimals: z.number().int().min(0).max(6),
    }),
    z.number().finite(),
  ),
  valueField(
    'money',
    // The currency may be missing in a draft; Publish asks for it.
    z.strictObject({
      currency: matching(/^[A-Z]{1,3}$/),
      min: bound,
      max: bound,
    }),
    z.number().finite(),
  ),
  valueField('text', lengths(1000), z.string()),
  valueField('textarea', lengths(10000), z.string()),
  valueField('email', noSettings, z.string()),
  valueField('url', noSettings, z.string()),
  valueField('phone', noSettings, z.string()),
  valueField('date', dateBounds(DATE), z.string()),
  valueField('time', dateBounds(TIME), z.string()),
  valueField('datetime', dateBounds(DATETIME), z.string()),
  valueField(
    'daterange',
    dateBounds(DATE),
    z.strictObject({ from: z.string(), to: z.string() }),
  ),
  valueField('select', choice, z.string()),
  valueField('radio', choice, z.string()),
  valueField('multiselect', multiChoice, z.array(z.string())),
  valueField('checkboxes', multiChoice, z.array(z.string())),
  valueField(
    'file',
    z.strictObject({
      accept: z.array(z.enum(FILE_KINDS)).min(1),
      maxSizeMb: z.number().int().min(1).max(100),
      maxFiles: z.number().int().min(1).max(20),
    }),
    z.null(),
  ),
  // Predefined lists: the value is a code (ISO 3166 / IANA / ISO 639-1 / ISO 4217); the frontend draws the list.
  valueField('country', noSettings, z.string()),
  valueField('timezone', noSettings, z.string()),
  valueField('language', noSettings, z.string()),
  valueField('currency', noSettings, z.string()),
  // A user of the document's client, by id: who can be picked is checked when a document is saved.
  valueField('user', noSettings, z.null()),
  valueField(
    'rating',
    z.strictObject({ max: z.number().int().min(2).max(10) }),
    z.number().int(),
  ),
  // An item of one of the client's custom lists, by id: the list is checked at Publish, the item when a document is saved.
  valueField('list', z.strictObject({ listId: z.uuid().nullable() }), z.null()),
  // Layout only: no key, help, required or default; its text lives in settings.
  z.strictObject({
    id: z.string().regex(ID),
    type: z.literal('heading'),
    key: z.null(),
    label: z.literal(''),
    helpText: z.null(),
    required: z.literal(false),
    default: z.null(),
    applyToCreated: z.literal(false),
    settings: z.strictObject({ text: z.string().max(255) }),
  }),
]);

const tabSchema = z.strictObject({
  id: z.string().regex(ID),
  label,
  fields: z.array(fieldSchema),
});

/** The structure of a definition. Publish problems (empty labels, missing options…) are allowed here: a draft can be incomplete. */
export const definitionSchema: z.ZodType<FormDefinition> = z
  .strictObject({
    schemaVersion: z.literal(1),
    tabs: z.array(tabSchema).min(1).max(MAX_TABS),
    conditions: z.array(z.unknown()).max(0),
  })
  .superRefine((def, ctx) => {
    const fields = def.tabs.flatMap((t) => t.fields);
    if (fields.length > MAX_FIELDS) {
      ctx.addIssue({
        code: 'custom',
        message: `At most ${MAX_FIELDS} fields`,
        path: ['tabs'],
      });
    }
    const ids = [...def.tabs.map((t) => t.id), ...fields.map((f) => f.id)];
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({
        code: 'custom',
        message: 'Tab and field ids must be unique',
        path: ['tabs'],
      });
    }
  }) as z.ZodType<FormDefinition>;

// ---- Values: whether a value obeys a field's rules (used for defaults now, for filled-in documents later). ----

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[0-9+\-(). ]{6,20}$/;

type Settings = Record<string, unknown>;
const num = (s: Settings, k: string) =>
  typeof s[k] === 'number' ? (s[k] as number) : null;
const str = (s: Settings, k: string) =>
  typeof s[k] === 'string' ? (s[k] as string) : null;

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
  Array.isArray(s.options)
    ? (s.options as { value: string }[]).map((o) => o.value)
    : [];

// shortcut: codes are checked against the runtime's CLDR/ICU data (no code lists shipped), upgrade to explicit lists if a runtime's data differs from the browser's.
const known = (type: 'region' | 'language', code: string) =>
  new Intl.DisplayNames('en', { type, fallback: 'none' }).of(code) !==
  undefined;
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
        typeof value === 'string' &&
        PHONE.test(value) &&
        (value.match(/\d/g) ?? []).length >= 6
      );
    case 'date':
      return (
        typeof value === 'string' && validDate(value) && withinText(value, s)
      );
    case 'time':
      return (
        typeof value === 'string' && TIME.test(value) && withinText(value, s)
      );
    case 'datetime':
      return (
        typeof value === 'string' &&
        DATETIME.test(value) &&
        !Number.isNaN(Date.parse(value)) &&
        (str(s, 'min') === null ||
          Date.parse(value) >= Date.parse(str(s, 'min')!)) &&
        (str(s, 'max') === null ||
          Date.parse(value) <= Date.parse(str(s, 'max')!))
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
      return (
        typeof value === 'string' &&
        /^[A-Z]{2}$/.test(value) &&
        known('region', value)
      );
    case 'language':
      return (
        typeof value === 'string' &&
        /^[a-z]{2}$/.test(value) &&
        known('language', value)
      );
    case 'timezone':
      return typeof value === 'string' && validTimezone(value);
    case 'currency':
      return (
        typeof value === 'string' &&
        Intl.supportedValuesOf('currency').includes(value)
      );
    case 'user':
    case 'list':
      return typeof value === 'string' && UUID.test(value);
    case 'rating':
      return (
        Number.isInteger(value) &&
        within(value as number, { min: 1, max: num(s, 'max') })
      );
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
    if (!str(s, 'text')?.trim())
      out.push(problem('label-empty', 'The heading has no text', at));
    return out;
  }
  if (!field.label.trim())
    out.push(problem('label-empty', 'The field has no label', at));
  if (SELECT_LIKE.has(field.type)) {
    const opts = (s.options ?? []) as { value: string; label: string }[];
    if (opts.length === 0)
      out.push(problem('no-options', 'The field has no options', at));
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
    out.push(
      problem('bad-default', 'The default value breaks the field rules', at),
    );
  }
  return out;
}

/** Everything that blocks Publish. A valid form returns []. */
export function publishProblems(def: FormDefinition): FormProblem[] {
  const out: FormProblem[] = [];
  const fields = def.tabs.flatMap((t) => t.fields);
  for (const tab of def.tabs) {
    if (!tab.label.trim())
      out.push(
        problem('tab-label-empty', 'A tab has no label', { tabId: tab.id }),
      );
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

/** The ids of the custom lists the fields of a form point at (a field with no list chosen has none). */
export function listIdsOf(def: FormDefinition): string[] {
  return [
    ...new Set(
      def.tabs
        .flatMap((t) => t.fields)
        .flatMap((f) => (f.type === 'list' ? [str(f.settings, 'listId')] : []))
        .filter((id): id is string => id !== null),
    ),
  ];
}

/** Fields whose list is not among `available` (archived, or not the client's). Choosing no list is `no-list`, not this. */
export function listProblems(
  def: FormDefinition,
  available: ReadonlySet<string>,
): FormProblem[] {
  return def.tabs
    .flatMap((t) => t.fields)
    .filter((f) => {
      const id = f.type === 'list' ? str(f.settings, 'listId') : null;
      return id !== null && !available.has(id);
    })
    .map((f) =>
      problem('list-unavailable', 'The list of the field is not available', {
        fieldId: f.id,
      }),
    );
}

/**
 * Keys never change once published and are never reused by another field: documents filled in before hold values under them.
 * Option values need no check: a value is made once from its label and is the option's identity.
 */
export function historyProblems(
  def: FormDefinition,
  published: FormDefinition[],
): FormProblem[] {
  const keyOfId = new Map<string, string>();
  const idOfKey = new Map<string, string>();
  for (const version of published) {
    for (const field of version.tabs.flatMap((t) => t.fields)) {
      if (field.key === null) continue;
      keyOfId.set(field.id, field.key);
      idOfKey.set(field.key, field.id);
    }
  }
  const out: FormProblem[] = [];
  for (const field of def.tabs.flatMap((t) => t.fields)) {
    if (field.key === null) continue;
    const publishedKey = keyOfId.get(field.id);
    if (publishedKey !== undefined && publishedKey !== field.key) {
      out.push(
        problem(
          'key-changed',
          `The key of a published field cannot change (was ${publishedKey})`,
          { fieldId: field.id },
        ),
      );
      continue;
    }
    const owner = idOfKey.get(field.key);
    if (owner !== undefined && owner !== field.id) {
      out.push(
        problem(
          'key-reused',
          `The key ${field.key} belonged to another published field`,
          { fieldId: field.id },
        ),
      );
    }
  }
  return out;
}

/** Every key any published version used: the frontend avoids them when making new keys. */
export function usedKeys(published: FormDefinition[]): string[] {
  return [
    ...new Set(
      published.flatMap((d) =>
        d.tabs.flatMap((t) => t.fields.map((f) => f.key)),
      ),
    ),
  ].filter((k): k is string => k !== null);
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
  const keys = new Set(
    def.tabs.flatMap((t) => t.fields.filter(fillable).map((f) => f.key)),
  );
  return Object.fromEntries(
    Object.entries(values).filter(([k, v]) => keys.has(k) && !isMissing(v)),
  );
}
