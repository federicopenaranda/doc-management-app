import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { ErrorStateMatcher } from '@angular/material/core';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { DOCUMENT_TYPE_KINDS } from './document-type-label';
import { DocumentTypesApi } from './document-types-api';
import type { DocumentTypeInput, DocumentTypeKind } from './document-type.model';
import type { LoadState } from '../shared/load-state.model';

/** Errors show as soon as the user has typed in the field, not only after leaving it. */
const showWhenTyped: ErrorStateMatcher = {
  isErrorState: (control) => !!control && control.invalid && (control.dirty || control.touched),
};

/** Adds a document type, or (on /document-types/:id/edit) changes one. */
@Component({
  selector: 'dms-document-type-form-page',
  imports: [
    MatButton,
    MatError,
    MatFormField,
    MatLabel,
    MatInput,
    MatOption,
    MatSelect,
    ReactiveFormsModule,
    RouterLink,
  ],
  templateUrl: './document-type-form-page.html',
})
export class DocumentTypeFormPage {
  private readonly api = inject(DocumentTypesApi);
  private readonly router = inject(Router);

  /** The type being edited, or null when adding one. */
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id');
  protected readonly editing = this.id !== null;

  protected readonly kinds = DOCUMENT_TYPE_KINDS;
  protected readonly showWhenTyped = showWhenTyped;
  protected readonly error = signal<'taken' | 'unavailable' | null>(null);
  protected readonly busy = signal(false);
  protected readonly loadState = signal<LoadState>(this.editing ? 'loading' : 'ready');

  // The same bounds as the API, which has the final word; whitespace alone is not a name.
  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(255)]],
    documentType: ['record' as DocumentTypeKind, Validators.required],
  });

  constructor() {
    if (this.editing) void this.load();
  }

  protected async load(): Promise<void> {
    if (this.id === null) return;
    this.loadState.set('loading');
    try {
      const type = await this.api.get(this.id);
      this.form.setValue({ name: type.name, documentType: type.documentType });
      this.loadState.set('ready');
    } catch (error) {
      this.loadState.set(
        error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  protected async onSubmit(): Promise<void> {
    if (this.form.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const value = this.form.getRawValue();
    const input: DocumentTypeInput = { name: value.name.trim(), documentType: value.documentType };
    try {
      await (this.id === null ? this.api.create(input) : this.api.update(this.id, input));
      await this.router.navigateByUrl('/document-types');
    } catch (error) {
      this.error.set(
        error instanceof HttpErrorResponse && error.status === 409 ? 'taken' : 'unavailable',
      );
    } finally {
      this.busy.set(false);
    }
  }
}
