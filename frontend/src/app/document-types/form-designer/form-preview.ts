import { Component, LOCALE_ID, computed, inject, input, signal } from '@angular/core';
import {
  ReactiveFormsModule,
  type AbstractControl,
  type FormControl,
  type FormGroup,
} from '@angular/forms';
import {
  MatDatepicker,
  MatDatepickerInput,
  MatDatepickerToggle,
} from '@angular/material/datepicker';
import { provideNativeDateAdapter } from '@angular/material/core';
import { MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatError, MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { NgTemplateOutlet } from '@angular/common';
import { AttachmentField } from '../../attachments/attachment-field';
import type { AttachmentsState } from '../../attachments/attachments-state';
import { buildFillForm } from './fill-form';
import type { FormDefinition, FormField, FormOption, ListChoice, UserOption } from './form.model';
import { isPredefined, predefinedOptions } from './predefined-lists';

/**
 * A form as someone filling it in sees it. Without `form` it is the designer's read-only preview; with one (from
 * `buildFillForm`) the inputs write into it.
 */
@Component({
  selector: 'dms-form-preview',
  imports: [
    AttachmentField,
    MatCheckbox,
    MatDatepicker,
    MatDatepickerInput,
    MatDatepickerToggle,
    MatError,
    MatFormField,
    MatIcon,
    MatIconButton,
    MatInput,
    MatLabel,
    MatOption,
    MatRadioButton,
    MatRadioGroup,
    MatSelect,
    MatSlideToggle,
    MatSuffix,
    MatTooltip,
    NgTemplateOutlet,
    ReactiveFormsModule,
  ],
  providers: [provideNativeDateAdapter()],
  templateUrl: './form-preview.html',
})
export class FormPreview {
  readonly definition = input.required<FormDefinition>();
  readonly form = input<FormGroup<Record<string, AbstractControl>> | null>(null);
  /** Who a user field can pick (the client's enabled users); the designer has none. */
  readonly users = input<UserOption[]>([]);
  /** What a list field can pick, by list id (the items of the client's custom lists); the designer has none. */
  readonly lists = input<Record<string, ListChoice[]>>({});
  /** The files of the `file` fields while filling in; without it (the designer) they are not available. */
  readonly attachments = input<AttachmentsState | null>(null);
  /** The saved document, to open its files; null while adding. */
  readonly documentId = input<string | null>(null);
  private readonly locale = inject(LOCALE_ID);
  private readonly predefined = new Map<string, FormOption[]>();

  /** The preview draws from a disabled copy, so both modes share one template. */
  protected readonly group = computed(() => {
    const given = this.form();
    if (given) return given;
    const preview = buildFillForm(this.definition());
    preview.disable();
    return preview;
  });

  private readonly chosenTab = signal<string | null>(null);
  protected readonly tabs = computed(() => this.definition().tabs);
  protected readonly tab = computed(
    () => this.tabs().find((t) => t.id === this.chosenTab()) ?? this.tabs()[0],
  );

  protected show(tabId: string): void {
    this.chosenTab.set(tabId);
  }

  protected control(field: FormField): FormControl {
    return this.group().controls[field.key!] as FormControl;
  }

  protected part(field: FormField, end: 'from' | 'to'): FormControl {
    return this.group().controls[field.key!]!.get(end) as FormControl;
  }

  /** A problem to show: only once the user has been in the field (or pressed Save, which touches all). */
  protected problem(field: FormField): 'required' | 'invalid' | null {
    const c = this.group().controls[field.key!];
    if (!c?.touched) return null;
    if (c.hasError('required')) return 'required';
    return c.hasError('invalid') ? 'invalid' : null;
  }

  /** Fields drawn without a mat-form-field show their problem below themselves. */
  protected outsideFormField(field: FormField): boolean {
    return ['boolean', 'radio', 'checkboxes', 'daterange', 'rating'].includes(field.type);
  }

  protected tabHasProblems(tabId: string): boolean {
    const tab = this.tabs().find((t) => t.id === tabId);
    return !!tab?.fields.some((f) => f.key !== null && this.problem(f) !== null);
  }

  protected isChecked(field: FormField, value: string): boolean {
    return ((this.control(field).value ?? []) as string[]).includes(value);
  }

  protected toggle(field: FormField, value: string, checked: boolean): void {
    const c = this.control(field);
    const now = ((c.value ?? []) as string[]).filter((v) => v !== value);
    c.setValue(checked ? [...now, value] : now);
    c.markAsTouched();
  }

  protected options(field: FormField): FormOption[] {
    if (field.type === 'list') {
      return (this.lists()[String(field.settings['listId'])] ?? []).map((c) => ({
        value: c.id,
        label: c.code ? `${c.name} (${c.code})` : c.name,
      }));
    }
    if (field.type === 'user') {
      return this.users().map((u) => ({ value: u.id, label: u.name }));
    }
    if (isPredefined(field.type)) {
      // Built once per type: a list has hundreds of names.
      const cached = this.predefined.get(field.type) ?? predefinedOptions(field.type, this.locale);
      this.predefined.set(field.type, cached);
      return cached;
    }
    return (field.settings['options'] ?? []) as FormOption[];
  }

  protected inputType(field: FormField): string {
    switch (field.type) {
      case 'integer':
      case 'decimal':
      case 'money':
        return 'number';
      case 'email':
        return 'email';
      case 'url':
        return 'url';
      case 'phone':
        return 'tel';
      case 'time':
        return 'time';
      case 'datetime':
        return 'datetime-local';
      default:
        return 'text';
    }
  }

  protected stars(field: FormField): number[] {
    return Array.from({ length: Number(field.settings['max'] ?? 5) }, (_, i) => i + 1);
  }

  protected starLabel(n: number, field: FormField): string {
    return $localize`:@@preview.star-aria:${n}:n: of ${Number(field.settings['max'] ?? 5)}:max:`;
  }

  /** Picking the star that is already picked clears the rating. */
  protected rate(field: FormField, n: number): void {
    const c = this.control(field);
    c.setValue(c.value === n ? null : n);
    c.markAsTouched();
  }

  protected helpLabel(field: FormField): string {
    return $localize`:@@preview.help-aria:Help: ${field.helpText ?? ''}:text:`;
  }
}
