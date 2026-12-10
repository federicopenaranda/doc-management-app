import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { afterNextRender, Component, ElementRef, inject, Injector, signal } from '@angular/core';
import type { AbstractControl, FormGroup } from '@angular/forms';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AttachmentsApi } from '../attachments/attachments-api';
import { AttachmentsState, missingRequiredFiles } from '../attachments/attachments-state';
import { uploadAttachments } from '../attachments/upload-attachments';
import { buildFillForm, fillFormValues } from '../document-types/form-designer/fill-form';
import { FormPreview } from '../document-types/form-designer/form-preview';
import type { LoadState } from '../shared/load-state.model';
import { DocumentEntryApi } from './document-entry-api';
import type { NewDocumentForm } from './document.model';
import { sha256Hex } from './file-hash';
import { PUT_FILE } from './put-file';

type Phase = 'editing' | 'hashing' | 'saving' | 'uploading' | 'attaching';
type Problem =
  | { kind: 'duplicate'; typeName: string; createdAt: string }
  | { kind: 'form-changed' }
  | { kind: 'error' };

interface ApiError {
  errorCode?: string;
  field?: string;
  details?: Record<string, string>;
}

const errorsOf = (error: unknown): ApiError[] =>
  error instanceof HttpErrorResponse
    ? ((error.error as { errors?: ApiError[] } | null)?.errors ?? [])
    : [];

/** Adds a document of one type: its latest published form, plus an optional digital document (one file). */
@Component({
  selector: 'dms-document-entry-page',
  imports: [DatePipe, FormPreview, MatButton, MatIcon, MatIconButton, MatProgressBar, RouterLink],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
  templateUrl: './document-entry-page.html',
})
export class DocumentEntryPage {
  private readonly api = inject(DocumentEntryApi);
  private readonly put = inject(PUT_FILE);
  private readonly attachmentsApi = inject(AttachmentsApi);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly injector = inject(Injector);
  private readonly typeId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly state = signal<LoadState>('loading');
  protected readonly loaded = signal<NewDocumentForm | null>(null);
  protected readonly form = signal<FormGroup<Record<string, AbstractControl>> | null>(null);
  protected readonly file = signal<File | null>(null);
  /** The files picked for the `file` fields. */
  protected readonly attachments = new AttachmentsState();
  protected readonly phase = signal<Phase>('editing');
  protected readonly progress = signal(0);
  protected readonly problem = signal<Problem | null>(null);
  private done = false;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const loaded = await this.api.newForm(this.typeId);
      this.loaded.set(loaded);
      this.form.set(buildFillForm(loaded.form.definition));
      this.problem.set(null);
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected choose(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
    this.problem.set(null);
  }

  protected removeFile(input: HTMLInputElement): void {
    input.value = '';
    this.file.set(null);
    this.problem.set(null);
  }

  protected removeLabel(file: File): string {
    return $localize`:@@entry.remove-file-aria:Remove ${file.name}:name:`;
  }

  protected async save(): Promise<void> {
    const loaded = this.loaded();
    const form = this.form();
    if (!loaded || !form || this.phase() !== 'editing') return;
    this.problem.set(null);
    form.markAllAsTouched();
    this.attachments.submitted.set(true);
    if (form.invalid || missingRequiredFiles(loaded.form.definition, this.attachments).length > 0) {
      this.focusFirstProblem();
      return;
    }
    const file = this.file();
    try {
      this.phase.set('hashing');
      const sha256 = file ? await sha256Hex(file) : null;
      this.phase.set('saving');
      const created = await this.api.create({
        typeId: loaded.type.id,
        formId: loaded.form.id,
        values: fillFormValues(loaded.form.definition, form),
        file:
          file && sha256
            ? { name: file.name, contentType: file.type || 'application/octet-stream', sha256 }
            : null,
      });
      let uploaded = true;
      if (file && created.upload) {
        this.phase.set('uploading');
        uploaded = await this.put(created.upload.url, created.upload.headers, file, (p) =>
          this.progress.set(p),
        )
          .then((status) => status >= 200 && status < 300)
          .catch(() => false);
      }
      this.phase.set('attaching');
      const failedFiles = await uploadAttachments(
        this.attachmentsApi,
        this.put,
        created.id,
        this.attachments,
      );
      this.done = true;
      // The record is saved either way: never back to the form, so a second Save cannot add it twice.
      this.snack.open(
        !uploaded
          ? $localize`:@@entry.saved-no-file:Document saved, but the file could not be uploaded`
          : failedFiles > 0
            ? $localize`:@@entry.saved-no-files:Document saved, but some files could not be uploaded`
            : $localize`:@@entry.saved:Document saved`,
        undefined,
        { duration: 6000 },
      );
      await this.router.navigateByUrl('/documents');
    } catch (error) {
      this.phase.set('editing');
      this.showError(error, form);
    }
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (!this.done && (this.form()?.dirty || this.file() || this.attachments.hasChanges()))
      event.preventDefault();
  }

  private showError(error: unknown, form: FormGroup<Record<string, AbstractControl>>): void {
    const errors = errorsOf(error);
    const duplicate = errors.find((e) => e.errorCode === 'duplicate-file');
    if (duplicate) {
      this.problem.set({
        kind: 'duplicate',
        typeName: duplicate.details?.['typeName'] ?? '',
        createdAt: duplicate.details?.['createdAt'] ?? '',
      });
      return;
    }
    if (errors.some((e) => e.errorCode === 'form-changed')) {
      this.problem.set({ kind: 'form-changed' });
      return;
    }
    const onFields = errors.filter((e) => e.field && form.controls[e.field]);
    if (onFields.length > 0) {
      for (const e of onFields) {
        const control = form.controls[e.field!]!;
        control.setErrors({ [e.errorCode === 'required' ? 'required' : 'invalid']: true });
        control.markAsTouched();
      }
      this.focusFirstProblem();
      return;
    }
    this.problem.set({ kind: 'error' });
  }

  private focusFirstProblem(): void {
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLElement>(
            // The form directives mark the input itself; Material's aria-invalid may not be set yet.
            'input.ng-invalid, textarea.ng-invalid, mat-select.ng-invalid, mat-radio-group.ng-invalid',
          )
          ?.focus(),
      { injector: this.injector },
    );
  }
}
