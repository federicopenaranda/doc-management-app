import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, inject, Injector, signal } from '@angular/core';
import type { AbstractControl, FormGroup } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AttachmentsApi } from '../attachments/attachments-api';
import { AttachmentsState, missingRequiredFiles } from '../attachments/attachments-state';
import { uploadAttachments } from '../attachments/upload-attachments';
import {
  buildFillForm,
  fillFormPatch,
  fillFormValues,
} from '../document-types/form-designer/fill-form';
import { FormPreview } from '../document-types/form-designer/form-preview';
import type { LoadState } from '../shared/load-state.model';
import { DocumentEntryApi } from './document-entry-api';
import type { EditDocumentForm } from './document.model';
import { PUT_FILE } from './put-file';

type EditState = LoadState | 'not-found';

interface ApiError {
  errorCode?: string;
  field?: string;
}

const errorsOf = (error: unknown): ApiError[] =>
  error instanceof HttpErrorResponse
    ? ((error.error as { errors?: ApiError[] } | null)?.errors ?? [])
    : [];

/** Edits the values of a saved document with the form version it was created with (the original file is not touched). */
@Component({
  selector: 'dms-document-edit-page',
  imports: [FormPreview, MatButton, RouterLink],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
  templateUrl: './document-edit-page.html',
})
export class DocumentEditPage {
  private readonly api = inject(DocumentEntryApi);
  private readonly attachmentsApi = inject(AttachmentsApi);
  private readonly put = inject(PUT_FILE);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly state = signal<EditState>('loading');
  protected readonly loaded = signal<EditDocumentForm | null>(null);
  protected readonly form = signal<FormGroup<Record<string, AbstractControl>> | null>(null);
  protected readonly attachments = new AttachmentsState();
  protected readonly saving = signal(false);
  protected readonly failed = signal(false);
  private done = false;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const loaded = await this.api.editForm(this.id);
      const form = buildFillForm(loaded.definition);
      fillFormPatch(loaded.definition, form, loaded.document.values);
      this.attachments.existing.set(loaded.attachments);
      this.loaded.set(loaded);
      this.form.set(form);
      this.failed.set(false);
      this.state.set('ready');
    } catch (error) {
      this.state.set(
        error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  protected async save(): Promise<void> {
    const loaded = this.loaded();
    const form = this.form();
    if (!loaded || !form || this.saving()) return;
    this.failed.set(false);
    form.markAllAsTouched();
    this.attachments.submitted.set(true);
    if (form.invalid || missingRequiredFiles(loaded.definition, this.attachments).length > 0) {
      this.focusFirstProblem();
      return;
    }
    this.saving.set(true);
    try {
      await this.api.update(this.id, fillFormValues(loaded.definition, form));
      const failedFiles = await uploadAttachments(
        this.attachmentsApi,
        this.put,
        this.id,
        this.attachments,
      );
      this.done = true;
      this.snack.open(
        failedFiles > 0
          ? $localize`:@@entry.saved-no-files:Document saved, but some files could not be uploaded`
          : $localize`:@@entry.saved:Document saved`,
        undefined,
        { duration: 6000 },
      );
      await this.router.navigateByUrl('/documents');
    } catch (error) {
      this.saving.set(false);
      this.showError(error, form);
    }
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.done && (this.form()?.dirty || this.attachments.hasChanges())) event.preventDefault();
  }

  private showError(error: unknown, form: FormGroup<Record<string, AbstractControl>>): void {
    const onFields = errorsOf(error).filter((e) => e.field && form.controls[e.field]);
    if (onFields.length === 0) {
      this.failed.set(true);
      return;
    }
    for (const e of onFields) {
      const control = form.controls[e.field!]!;
      control.setErrors({ [e.errorCode === 'required' ? 'required' : 'invalid']: true });
      control.markAsTouched();
    }
    this.focusFirstProblem();
  }

  private focusFirstProblem(): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(
            'input.ng-invalid, textarea.ng-invalid, mat-select.ng-invalid, mat-radio-group.ng-invalid',
          )
          ?.focus(),
      { injector: this.injector },
    );
  }
}
