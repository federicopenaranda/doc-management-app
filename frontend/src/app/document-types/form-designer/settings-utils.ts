import type { FormProblemCode } from './form.model';

/** A number input's value: empty is null. */
export const numberOrNull = (value: string): number | null =>
  value.trim() === '' || Number.isNaN(Number(value)) ? null : Number(value);

/** A whole number kept within [min, max]; empty is null. */
export function clampInt(value: string, min: number, max: number): number | null {
  const n = numberOrNull(value);
  return n === null ? null : Math.min(max, Math.max(min, Math.round(n)));
}

/** A text input's value: empty (or only spaces) is null. */
export const textOrNull = (value: string): string | null => (value.trim() === '' ? null : value);

/** UTC ISO ("…Z") to the value of an `<input type="datetime-local">`, in the user's time zone. */
export function toLocalInput(iso: unknown): string {
  if (typeof iso !== 'string' || Number.isNaN(Date.parse(iso))) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The value of an `<input type="datetime-local">` (local time) to UTC ISO, the stored format; empty is null. */
export const fromLocalInput = (value: string): string | null =>
  value ? new Date(value).toISOString().replace('.000Z', 'Z') : null;

/** What a problem means, in the user's language. */
export function problemText(code: FormProblemCode): string {
  switch (code) {
    case 'label-empty':
      return $localize`:@@form-problem.label-empty:A label is empty`;
    case 'tab-label-empty':
      return $localize`:@@form-problem.tab-label-empty:A tab has no name`;
    case 'no-fields':
      return $localize`:@@form-problem.no-fields:The form has no fields`;
    case 'no-options':
      return $localize`:@@form-problem.no-options:Add at least one option`;
    case 'duplicate-option':
      return $localize`:@@form-problem.duplicate-option:Two options are the same`;
    case 'min-max':
      return $localize`:@@form-problem.min-max:The minimum is greater than the maximum`;
    case 'bad-default':
      return $localize`:@@form-problem.bad-default:The default value breaks the field rules`;
    case 'no-currency':
      return $localize`:@@form-problem.no-currency:Choose a currency`;
    case 'duplicate-key':
      return $localize`:@@form-problem.duplicate-key:Two fields have the same key`;
    case 'no-list':
      return $localize`:@@form-problem.no-list:Choose a list`;
    case 'list-unavailable':
      return $localize`:@@form-problem.list-unavailable:The list is no longer available`;
    case 'key-changed':
    case 'key-reused':
      return $localize`:@@form-problem.key:The key of a published field cannot change or be reused`;
  }
}
