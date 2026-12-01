import { Component, computed, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel, MatSuffix } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { FormDesignerStore } from './form-designer.store';
import type { FormField, FormOption } from './form.model';

/** The draft as someone filling it in will see it: read-only, not saved. */
@Component({
  selector: 'dms-form-preview',
  imports: [
    MatButton,
    MatCheckbox,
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
  ],
  templateUrl: './form-preview.html',
})
export class FormPreview {
  protected readonly store = inject(FormDesignerStore);

  private readonly chosenTab = signal<string | null>(null);
  protected readonly tabs = computed(() => this.store.definition().tabs);
  protected readonly tab = computed(
    () => this.tabs().find((t) => t.id === this.chosenTab()) ?? this.tabs()[0],
  );

  protected show(tabId: string): void {
    this.chosenTab.set(tabId);
  }

  protected options(field: FormField): FormOption[] {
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
      case 'date':
        return 'date';
      case 'time':
        return 'time';
      case 'datetime':
        return 'datetime-local';
      default:
        return 'text';
    }
  }

  protected helpLabel(field: FormField): string {
    return $localize`:@@preview.help-aria:Help: ${field.helpText ?? ''}:text:`;
  }
}
