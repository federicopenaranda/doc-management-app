import { Component, LOCALE_ID, computed, inject, input } from '@angular/core';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { NgTemplateOutlet } from '@angular/common';
import { FormDesignerStore } from './form-designer.store';
import type { FormField, FormOption } from './form.model';
import { isPredefined, predefinedOptions } from './predefined-lists';
import { fromLocalInput, numberOrNull, textOrNull, toLocalInput } from './settings-utils';

/** The default value of a field, edited with the same kind of input the field will have. Empty means no default. */
@Component({
  selector: 'dms-default-value-input',
  imports: [MatFormField, MatInput, MatLabel, MatOption, MatSelect, NgTemplateOutlet],
  templateUrl: './default-value-input.html',
})
export class DefaultValueInput {
  readonly field = input.required<FormField>();
  private readonly store = inject(FormDesignerStore);

  private readonly locale = inject(LOCALE_ID);

  protected readonly options = computed(() => {
    const type = this.field().type;
    return isPredefined(type)
      ? predefinedOptions(type, this.locale)
      : ((this.field().settings['options'] ?? []) as FormOption[]);
  });
  protected readonly kind = computed(() => {
    switch (this.field().type) {
      case 'integer':
      case 'decimal':
      case 'money':
      case 'rating':
        return 'number';
      case 'textarea':
        return 'textarea';
      case 'email':
      case 'url':
      case 'phone':
      case 'text':
        return 'text';
      case 'date':
      case 'time':
      case 'datetime':
        return 'date';
      case 'country':
      case 'timezone':
      case 'language':
      case 'currency':
        return 'select';
      default:
        return this.field().type;
    }
  });
  protected readonly dateInputType = computed(() =>
    this.field().type === 'time'
      ? 'time'
      : this.field().type === 'datetime'
        ? 'datetime-local'
        : 'date',
  );
  protected readonly range = computed(
    () => (this.field().default ?? { from: '', to: '' }) as { from: string; to: string },
  );

  protected set(value: unknown): void {
    this.store.updateField(this.field().id, { default: value });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected setNumber(event: Event): void {
    this.set(numberOrNull(this.value(event)));
  }

  protected setText(event: Event): void {
    this.set(textOrNull(this.value(event)));
  }

  protected shownDate(): string {
    const value = this.field().default;
    return this.field().type === 'datetime' ? toLocalInput(value) : String(value ?? '');
  }

  protected setDate(event: Event): void {
    const raw = this.value(event);
    this.set(this.field().type === 'datetime' ? fromLocalInput(raw) : textOrNull(raw));
  }

  /** Both ends empty is no default; one end alone is kept so the problem shows until the other is set. */
  protected setRange(end: 'from' | 'to', event: Event): void {
    const next = { ...this.range(), [end]: this.value(event) };
    this.set(next.from || next.to ? next : null);
  }

  protected setChoice(value: unknown): void {
    this.set(Array.isArray(value) && value.length === 0 ? null : (value ?? null));
  }
}
