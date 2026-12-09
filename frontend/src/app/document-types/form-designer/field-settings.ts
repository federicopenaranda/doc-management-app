import { Component, computed, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatSlideToggle } from '@angular/material/slide-toggle';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { DefaultValueInput } from './default-value-input';
import { fieldTypeInfo } from './field-type-info';
import { FormDesignerStore } from './form-designer.store';
import type { FormField } from './form.model';
import {
  DateSettings,
  FileSettings,
  ListSettings,
  NumberSettings,
  RatingSettings,
  OptionsSettings,
  TextSettings,
} from './type-settings';
import { problemText, textOrNull } from './settings-utils';

/** The settings of the selected field: the common ones, the default value, and its type's own settings. */
@Component({
  selector: 'dms-field-settings',
  imports: [
    DateSettings,
    DefaultValueInput,
    FileSettings,
    ListSettings,
    MatButton,
    MatCheckbox,
    MatFormField,
    MatHint,
    MatInput,
    MatLabel,
    MatSlideToggle,
    NumberSettings,
    RatingSettings,
    OptionsSettings,
    TextSettings,
  ],
  templateUrl: './field-settings.html',
})
export class FieldSettings {
  protected readonly store = inject(FormDesignerStore);
  private readonly dialog = inject(MatDialog);

  protected readonly field = this.store.selectedField;
  protected readonly typeLabel = computed(() => {
    const field = this.field();
    return field ? fieldTypeInfo(field.type).label : '';
  });
  protected readonly problems = computed(() => {
    const id = this.field()?.id;
    return [
      ...new Set(
        this.store
          .problems()
          .filter((p) => p.fieldId === id)
          .map((p) => problemText(p.code)),
      ),
    ];
  });
  protected readonly isPublished = computed(() => {
    const field = this.field();
    return field !== null && !this.store.isNew(field.id);
  });
  protected readonly canApplyToCreated = computed(() => {
    const field = this.field();
    return (
      field !== null &&
      field.type !== 'heading' &&
      this.store.publishedVersion() !== null &&
      this.store.isNew(field.id)
    );
  });

  protected update(field: FormField, patch: Partial<Omit<FormField, 'id' | 'key' | 'type'>>): void {
    this.store.updateField(field.id, patch);
  }

  protected setHelp(field: FormField, value: string): void {
    this.update(field, { helpText: textOrNull(value) });
  }

  protected setHeading(field: FormField, value: string): void {
    this.update(field, { settings: { ...field.settings, text: value } });
  }

  protected async remove(field: FormField): Promise<void> {
    const name = field.type === 'heading' ? String(field.settings['text'] ?? '') : field.label;
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
          data: {
            title: $localize`:@@field-settings.remove-title:Remove ${name}:name:?`,
            message: this.isPublished()
              ? $localize`:@@field-settings.remove-published:It leaves the next version. Documents filled in before keep this field and its values.`
              : $localize`:@@field-settings.remove-new:It was never published, so nothing else changes.`,
            confirm: $localize`:@@form-designer.remove:Remove`,
          },
        })
        .afterClosed(),
    );
    if (confirmed) this.store.removeField(field.id);
  }
}
