import { FormControl, FormGroup, type AbstractControl, type ValidatorFn } from '@angular/forms';
import { cleanValues, isMissing, valueIsValid } from './form-rules';
import { toLocalInput } from './settings-utils';
import type { FormDefinition, FormField } from './form.model';

/** Headings hold no value, and file fields are not available for filling in yet (the same rule as form-rules). */
const fillable = (f: FormField) => f.type !== 'heading' && f.type !== 'file';

const fieldsOf = (def: FormDefinition) => def.tabs.flatMap((t) => t.fields).filter(fillable);

const pad = (n: number) => String(n).padStart(2, '0');

/** The day a date picker holds, as the API stores it (YYYY-MM-DD, the day shown, no time zone). */
const dayText = (d: unknown): unknown =>
  d instanceof Date ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : d;

/** A stored YYYY-MM-DD as the picker's Date (local midnight); anything else is no date. */
function dayDate(text: unknown): Date | null {
  const m = typeof text === 'string' ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(text) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** The value a field's input holds, in the shape the API stores (numbers, UTC date-times, from/to ranges). */
function toValue(field: FormField, raw: unknown): unknown {
  switch (field.type) {
    case 'integer':
    case 'decimal':
    case 'money':
      if (raw === null || raw === '') return null;
      return typeof raw === 'number' ? raw : Number(raw);
    case 'datetime':
      // The input gives local time without a zone; the API stores UTC.
      return typeof raw === 'string' && raw !== '' && !Number.isNaN(Date.parse(raw))
        ? new Date(raw).toISOString()
        : raw;
    case 'date':
      return dayText(raw);
    case 'daterange': {
      const { from, to } = (raw ?? {}) as { from?: Date | null; to?: Date | null };
      if (!from && !to) return null;
      return { from: dayText(from) || undefined, to: dayText(to) || undefined };
    }
    default:
      return raw;
  }
}

/** `required` for a missing value of a required field, `invalid` for a value that breaks its rules. */
const fieldValidator =
  (field: FormField): ValidatorFn =>
  (control) => {
    const value = toValue(field, control.value);
    if (isMissing(value)) return field.required ? { required: true } : null;
    return valueIsValid(field, value) ? null : { invalid: true };
  };

function controlFor(field: FormField): AbstractControl {
  const validator = fieldValidator(field);
  if (field.type === 'daterange') {
    const start = (field.default ?? {}) as { from?: string; to?: string };
    return new FormGroup(
      {
        from: new FormControl<Date | null>(dayDate(start.from)),
        to: new FormControl<Date | null>(dayDate(start.to)),
      },
      { validators: validator },
    );
  }
  const multi = field.type === 'multiselect' || field.type === 'checkboxes';
  if (field.type === 'date')
    return new FormControl(dayDate(field.default), { validators: validator });
  return new FormControl(field.default ?? (multi ? [] : null), { validators: validator });
}

/** One control per fillable field of the form, keyed by the field's key, starting at its default. */
export function buildFillForm(def: FormDefinition): FormGroup<Record<string, AbstractControl>> {
  // A fillable field always has a key.
  return new FormGroup(Object.fromEntries(fieldsOf(def).map((f) => [f.key!, controlFor(f)])));
}

/** The values to send: converted to the API's shapes, missing ones dropped. */
export function fillFormValues(
  def: FormDefinition,
  form: FormGroup<Record<string, AbstractControl>>,
): Record<string, unknown> {
  const raw = form.getRawValue() as Record<string, unknown>;
  return cleanValues(
    def,
    Object.fromEntries(fieldsOf(def).map((f) => [f.key!, toValue(f, raw[f.key!])])),
  );
}

/** Fills the form from stored values (the shapes `fillFormValues` sends), then marks it pristine. Unknown keys are ignored. */
export function fillFormPatch(
  def: FormDefinition,
  form: FormGroup<Record<string, AbstractControl>>,
  values: Record<string, unknown>,
): void {
  for (const f of fieldsOf(def)) {
    const key = f.key!;
    const control = form.controls[key];
    if (!control || !(key in values)) continue;
    const stored = values[key];
    // The date-time input works in local time (the API stores UTC); the pickers hold Dates.
    if (f.type === 'datetime') control.setValue(toLocalInput(stored));
    else if (f.type === 'date') control.setValue(dayDate(stored));
    else if (f.type === 'daterange') {
      const { from, to } = (stored ?? {}) as { from?: unknown; to?: unknown };
      control.setValue({ from: dayDate(from), to: dayDate(to) });
    } else control.setValue(stored);
  }
  form.markAsPristine();
}
