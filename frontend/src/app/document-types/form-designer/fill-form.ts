import { FormControl, FormGroup, type AbstractControl, type ValidatorFn } from '@angular/forms';
import { cleanValues, isMissing, valueIsValid } from './form-rules';
import { toLocalInput } from './settings-utils';
import type { FormDefinition, FormField } from './form.model';

/** Headings hold no value, and file fields are not available for filling in yet (the same rule as form-rules). */
const fillable = (f: FormField) => f.type !== 'heading' && f.type !== 'file';

const fieldsOf = (def: FormDefinition) => def.tabs.flatMap((t) => t.fields).filter(fillable);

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
    case 'daterange': {
      const { from, to } = (raw ?? {}) as { from?: string | null; to?: string | null };
      if (!from && !to) return null;
      return { from: from || undefined, to: to || undefined };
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
        from: new FormControl<string | null>(start.from ?? null),
        to: new FormControl<string | null>(start.to ?? null),
      },
      { validators: validator },
    );
  }
  const multi = field.type === 'multiselect' || field.type === 'checkboxes';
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
    // The date-time input works in local time; the API stores UTC.
    control.setValue(f.type === 'datetime' ? toLocalInput(stored) : stored);
  }
  form.markAsPristine();
}
