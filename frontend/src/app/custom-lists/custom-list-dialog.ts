import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import type { CustomListDialogData } from './custom-list.model';

/** Errors show as soon as the user has typed in the field, not only after leaving it. */
const showWhenTyped: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && (control.dirty || control.touched),
};

/** Asks for a name (and a code, for an item) and saves it through `data.save`; closes with true once saved. */
@Component({
  selector: 'dms-custom-list-dialog',
  imports: [
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatDialogTitle,
    MatError,
    MatFormField,
    MatInput,
    MatLabel,
    ReactiveFormsModule,
  ],
  templateUrl: './custom-list-dialog.html',
})
export class CustomListDialog {
  protected readonly data = inject<CustomListDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<CustomListDialog, boolean>>(MatDialogRef);

  protected readonly showWhenTyped = showWhenTyped;
  protected readonly busy = signal(false);
  /** Set when saving failed for a reason other than a name or code that is taken. */
  protected readonly problem = signal<'unavailable' | null>(null);

  // The same bounds as the API, which has the final word; whitespace alone is not a name.
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: [
      this.data.name,
      [Validators.required, Validators.pattern(/\S/), Validators.maxLength(120)],
    ],
    code: [this.data.code ?? '', [Validators.maxLength(40)]],
  });

  protected async onSubmit(): Promise<void> {
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.problem.set(null);
    const { name, code } = this.form.getRawValue();
    try {
      await this.data.save({
        name: name.trim(),
        code: this.data.withCode ? code.trim() || null : null,
      });
      this.ref.close(true);
    } catch (error) {
      const field: unknown = (error as HttpErrorResponse).error?.field;
      if (
        error instanceof HttpErrorResponse &&
        error.status === 409 &&
        (field === 'name' || field === 'code')
      ) {
        // The control shows the error until the user types again.
        this.form.controls[field].setErrors({ taken: true });
        this.form.controls[field].markAsTouched();
      } else {
        this.problem.set('unavailable');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
