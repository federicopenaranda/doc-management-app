import { CdkDropListGroup } from '@angular/cdk/drag-drop';
import { Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { FormPreview } from './form-preview';
import { ActivatedRoute } from '@angular/router';
import { DocumentTypesApi } from '../document-types-api';
import { FieldPanel } from './field-panel';
import { FieldSettings } from './field-settings';
import { FormCanvas } from './form-canvas';
import { FormDesignerStore } from './form-designer.store';
import { FormTopBar } from './form-top-bar';

/** The form designer of one document type (/document-types/:id/form). */
@Component({
  selector: 'dms-form-designer-page',
  imports: [
    CdkDropListGroup,
    FieldPanel,
    FieldSettings,
    FormCanvas,
    FormPreview,
    FormTopBar,
    MatButton,
  ],
  providers: [FormDesignerStore],
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
  templateUrl: './form-designer-page.html',
})
export class FormDesignerPage {
  protected readonly store = inject(FormDesignerStore);
  private readonly typesApi = inject(DocumentTypesApi);
  private readonly typeId = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly typeName = signal('');
  protected readonly preview = signal(false);
  /** Tells the result of the last publish. */
  protected readonly notice = signal('');
  private readonly dialog = inject(MatDialog);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    await this.store.load(this.typeId);
    try {
      this.typeName.set((await this.typesApi.get(this.typeId)).name);
    } catch {
      // The name is only a label: the designer works without it.
    }
  }

  /** Asks first (listing the published fields that leave the next version), then publishes. */
  protected async publish(): Promise<void> {
    const removed = this.store.removedFields();
    const next = (this.store.publishedVersion() ?? 0) + 1;
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
          data: {
            title: $localize`:@@form-designer.publish-title:Publish version ${next}:version:?`,
            message: removed.length
              ? $localize`:@@form-designer.publish-removed:These fields leave the form. Documents filled in before keep them and their values:`
              : $localize`:@@form-designer.publish-message:People filling in documents of this type will use this version.`,
            details: removed.map((f) => f.label || String(f.settings['text'] ?? '')),
            confirm: $localize`:@@form-designer.publish:Publish`,
          },
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    this.notice.set('');
    switch (await this.store.publish()) {
      case 'ok':
        this.notice.set(
          $localize`:@@form-designer.published:Published as v${this.store.publishedVersion()}:version:`,
        );
        break;
      case 'problems':
        this.notice.set(
          $localize`:@@form-designer.publish-problems:Fix the problems marked on the fields first.`,
        );
        break;
      case 'error':
        this.notice.set(
          $localize`:@@form-designer.publish-error:Could not publish, please try again.`,
        );
        break;
      // A conflict shows its own message and Reload button in the top bar.
    }
  }

  /** Asks the browser to warn before leaving while a change is not saved yet. */
  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.store.hasUnsavedChanges()) event.preventDefault();
  }
}
